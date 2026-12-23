import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, type Locator, type Page, test } from '@playwright/test';
import type { RepoMap } from '../src/repo-map.ts';
import { cloneRepo, type FixtureCommit, makeRepo, rawGit, tempFolder } from '../test/fixtures.ts';
import { makeMap, nextFrames, openMap, runCli } from './helpers.ts';

const zed = process.env.ZED_REPO;
const EDITOR = 'crates/editor/src/editor.rs';
const hostile = '<img src=x onerror=alert(1)>.js';
const commits: FixtureCommit[] = [
  {
    author: 'Ana', date: '2024-01-01T10:00:00Z',
    files: {
      'a/x.ts': "import '../b/hub';\nimport './y';\n", 'a/y.ts': "import '../b/hub';\n", 'b/hub.ts': "import '../c/z';\n", 'c/z.ts': '1\n',
      'LEIA.md': '1\n', [hostile]: '1\n',
    },
  },
  { author: 'Bia', date: '2024-02-01T10:00:00Z', files: { 'b/hub.ts': "import '../c/z';\n2\n" } },
];

// Só web/x.ts é lido: Java e C não têm leitor de importação.
const unread: FixtureCommit[] = [{
  author: 'Ana', date: '2024-01-01T10:00:00Z',
  files: {
    'app/A.java': 'import lib.Hub;\n', 'app/a.c': '#include "../lib/h.h"\n', 'lib/Hub.java': 'class Hub {}\n', 'lib/h.h': '1\n',
    'web/x.ts': "import './x.css';\n", 'web/x.css': 'a {}\n',
  },
}];
// hub importa 6 pastas e 7 pastas importam hub: as duas listas passam do resumo.
const numbered = (count: number, file: (index: number) => [path: string, text: string]) => Object.fromEntries(Array.from({ length: count }, (_item, index) => file(index)));
const crowded: FixtureCommit[] = [{
  author: 'Ana', date: '2024-01-01T10:00:00Z',
  files: {
    'hub/h.ts': Array.from({ length: 6 }, (_item, index) => `import '../d${index}/o';\n`).join(''),
    ...numbered(6, (index) => [`d${index}/o.ts`, '1\n']),
    ...numbered(7, (index) => [`s${index}/i.ts`, "import '../hub/h';\n"]),
  },
}];

const panel = (page: Page) => page.locator('#panel');
const side = (page: Page, direction: 'out' | 'in') => page.locator(`#panel [data-side="${direction}"]`);
const select = (page: Page, path: string) => page.evaluate((wanted) => window.repostroll.state.select(window.repostroll.model.paths.indexOf(wanted)), path);
const list = (page: Page, name: string) => page.locator(`#panel [data-list="${name}"] .entry`);
const pathsOf = (entries: Locator) => entries.evaluateAll((elements) => elements.map((element) => (element as HTMLElement).dataset.path!));
const valuesOf = (entries: Locator) => entries.locator('.entry-value').allTextContents();
const selectedPath = (page: Page) => page.evaluate(() => window.repostroll.model.paths[window.repostroll.state.selected]);
const arcs = (page: Page) => page.evaluate(() => window.repostroll.stats.arcs);
const format = (value: number) => value.toLocaleString('pt-BR');

test('the root panel says where to start, and the ranking changes with one click', async ({ page }) => {
  const problems = await openMap(page, makeMap(makeRepo(commits)));
  await expect(panel(page).getByRole('heading', { level: 2 })).toHaveText('Por onde começar');
  expect(await pathsOf(list(page, 'folders'))).toEqual(['a', 'b', 'c']);
  expect(await pathsOf(list(page, 'ranking'))).toEqual(['b/hub.ts', 'a/y.ts', 'c/z.ts']);
  expect(await valuesOf(list(page, 'ranking'))).toEqual(['2', '1', '1']);
  await panel(page).getByText('Mais alterados').click();
  expect((await pathsOf(list(page, 'ranking')))[0]).toBe('b/hub.ts');
  await panel(page).getByText('Maiores').click();
  expect((await pathsOf(list(page, 'ranking'))).slice(0, 2)).toEqual(['a/x.ts', 'b/hub.ts']);
  await expect(panel(page)).toContainText('aproximação');
  expect(await arcs(page)).toBe(0);
  expect(problems).toEqual([]);
});

test('the page shows one total of commits, even with commits that touch no file', async ({ page }) => {
  const repo = makeRepo(commits);
  rawGit(repo, ['commit', '-q', '--allow-empty', '-m', 'vazio']);
  await openMap(page, makeMap(repo));
  await expect(page.locator('#summary')).toContainText('commits: 2');
  await expect(page.locator('#facts')).toContainText('2 commits');
});

test('the live folders are one click away', async ({ page }) => {
  const problems = await openMap(page, makeMap(makeRepo(commits)));
  await panel(page).getByText('Mais vivas').click();
  expect(await pathsOf(list(page, 'folders'))).toEqual(['b']);
  expect(await valuesOf(list(page, 'folders'))).toEqual(['1']);
  await expect(panel(page)).toContainText('Commits desde 02/01/2024');
  await panel(page).getByText('Mais linhas').click();
  expect(await pathsOf(list(page, 'folders'))).toEqual(['a', 'b', 'c']);
  expect(problems).toEqual([]);
});

test('a selection shows both directions, and each item selects its target with the keyboard', async ({ page }) => {
  const repo = makeRepo(commits);
  const problems = await openMap(page, `${makeMap(repo)}#p=b%2Fhub.ts`);
  await expect(panel(page).getByRole('heading', { level: 2 })).toHaveText('hub.ts');
  expect(await pathsOf(list(page, 'out'))).toEqual(['c']);
  expect(await pathsOf(list(page, 'in'))).toEqual(['a']);
  expect(await valuesOf(list(page, 'in'))).toEqual(['2']);
  await expect(list(page, 'authors')).toHaveText([/Ana.*1/, /Bia.*1/]);
  expect(await arcs(page)).toBe(2);
  const href = await panel(page).getByRole('link', { name: 'Abrir no editor' }).getAttribute('href');
  expect(href!.startsWith('vscode://file/')).toBe(true);
  expect(href!.endsWith(`${repo}/b/hub.ts`)).toBe(true);

  await list(page, 'in').first().focus();
  await expect(list(page, 'in').first()).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Enter');
  expect(await selectedPath(page)).toBe('a');
  await expect(panel(page).getByRole('heading', { level: 2 })).toBeFocused();
  expect(await pathsOf(list(page, 'out'))).toEqual(['b']);
  await expect(panel(page).getByRole('link', { name: 'Abrir no editor' })).toHaveCount(0);
  await expect(side(page, 'in')).toContainText('Nenhuma importação vinda de fora foi encontrada');

  await page.keyboard.press('Escape');
  expect(await selectedPath(page)).toBe('');
  await expect(panel(page).getByRole('heading', { level: 2 })).toHaveText('Por onde começar');
  expect(await arcs(page)).toBe(0);
  expect(problems).toEqual([]);
});

test('empty cases are said in words, and hostile names stay text', async ({ page }) => {
  const problems = await openMap(page, `${makeMap(makeRepo(commits))}#p=LEIA.md`);
  for (const direction of ['out', 'in'] as const) {
    await expect(side(page, direction)).toContainText('As dependências não são lidas em arquivos desta linguagem');
  }
  await page.evaluate((path) => window.repostroll.state.select(window.repostroll.model.paths.indexOf(path)), hostile);
  await expect(panel(page).getByRole('heading', { level: 2 })).toHaveText(hostile);
  await expect(page.locator('img')).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('a folder or a file in a language without a reader never claims there is no dependency', async ({ page }) => {
  const problems = await openMap(page, makeMap(makeRepo(unread)));
  const fact = panel(page).locator('.facts div').filter({ hasText: 'Importado por' }).locator('dd');
  for (const [path, reason] of [['app', 'nas linguagens desta pasta'], ['lib', 'nas linguagens desta pasta'], ['lib/h.h', 'em arquivos desta linguagem']]) {
    await select(page, path);
    for (const direction of ['out', 'in'] as const) {
      await expect(side(page, direction)).toContainText(`As dependências não são lidas ${reason}`);
      await expect(side(page, direction).locator('.count')).toHaveCount(0);
    }
  }
  await expect(fact).toHaveText('não lido');

  // Quem não tem leitor ainda pode ser importado por quem tem: o que foi achado aparece.
  await select(page, 'web/x.css');
  await expect(fact).toHaveText('1');
  expect(await pathsOf(list(page, 'in'))).toEqual(['web/x.ts']);
  await expect(side(page, 'out')).toContainText('não são lidas em arquivos desta linguagem');

  // Pasta mista: nada foi achado, o que não prova que não existe.
  await select(page, 'web');
  await expect(side(page, 'out')).toContainText('Nenhuma importação para fora daqui foi encontrada');
  await expect(side(page, 'in')).toContainText('Nenhuma importação vinda de fora foi encontrada');
  expect(problems).toEqual([]);
});

test('one button shows both lists whole', async ({ page }) => {
  const problems = await openMap(page, `${makeMap(makeRepo(crowded))}#p=hub`);
  await expect(list(page, 'out')).toHaveCount(5);
  await expect(list(page, 'in')).toHaveCount(5);
  const more = panel(page).getByRole('button', { name: /^Mostrar todos/ });
  await expect(more).toHaveText('Mostrar todos (6 e 7)');
  await more.focus();
  await page.keyboard.press('Enter');
  await expect(list(page, 'out')).toHaveCount(6);
  await expect(list(page, 'in')).toHaveCount(7);
  await expect(more).toHaveCount(0);
  await expect(list(page, 'out').nth(5)).toBeFocused();
  expect(problems).toEqual([]);
});

test('a shared map with partial history drops the link and the names and says why', async ({ page }) => {
  const out = join(tempFolder(), 'mapa.html');
  expect(runCli([cloneRepo(makeRepo(commits), ['--depth', '1']), '--share', '--no-open', '-o', out])).toMatchObject({ status: 0 });
  await openMap(page, `${pathToFileURL(out).href}#p=b%2Fhub.ts`);
  await expect(page.locator('#notice')).toHaveText('Histórico parcial');
  await expect(panel(page)).toContainText('contam só os commits lidos (1)');
  await expect(panel(page).getByRole('link', { name: 'Abrir no editor' })).toHaveCount(0);
  await expect(panel(page)).toContainText('gerado com --share');
});

test('the panel works without WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await openMap(page, makeMap(makeRepo(commits)));
  await list(page, 'ranking').first().click();
  expect(await selectedPath(page)).toBe('b/hub.ts');
  expect(await pathsOf(list(page, 'out'))).toEqual(['c']);
});

for (const [reducedMotion, drawn] of [['reduce', 40], ['no-preference', 0]] as const) {
  test(`with motion ${reducedMotion} the arcs ${drawn === 0 ? 'grow from nothing' : 'appear whole'}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await openMap(page, makeMap(makeRepo(commits)));
    const counts = await page.evaluate(() => {
      const { city, model, state } = window.repostroll;
      state.select(model.paths.indexOf('b/hub.ts'));
      const found: number[] = [];
      city!.scene.traverse((object) => {
        if ('isLine2' in object) {
          found.push((object as unknown as { geometry: { instanceCount: number } }).geometry.instanceCount);
        }
      });
      return found;
    });
    // Dois arcos, cada um com o halo, lidos no mesmo instante da seleção.
    expect(counts).toEqual([drawn, drawn, drawn, drawn]);
  });
}

test('on a narrow screen the panel sits under the map and closes', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openMap(page, makeMap(makeRepo(commits)));
  const map = (await page.locator('#map').boundingBox())!;
  const open = (await panel(page).boundingBox())!;
  expect(open.y).toBeGreaterThanOrEqual(map.y + map.height - 1);
  expect(map.height).toBeGreaterThan(200);
  await panel(page).locator('summary').click();
  expect((await panel(page).boundingBox())!.height).toBeLessThan(60);
  expect((await page.locator('#map').boundingBox())!.height).toBeGreaterThan(map.height);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});

test.describe('@zed', () => {
  test.skip(zed === undefined, 'defina ZED_REPO');
  test.use({ viewport: { width: 1440, height: 900 } });

  const git = (args: string[]) => execFileSync('git', ['-C', zed!, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, GIT_NO_LAZY_FETCH: '1' } });

  let repoMap: RepoMap;
  let url: string;
  let paths: string[];
  test.beforeAll(() => {
    repoMap = JSON.parse(runCli([zed!, '--json']).stdout);
    url = makeMap(zed!);
    paths = [];
    for (const node of repoMap.nodes) {
      paths.push(node.parent < 0 ? '' : [paths[node.parent], node.name].filter((part) => part !== '').join('/'));
    }
  });

  // Conta cada clique ou tecla da pessoa: nenhuma resposta pode custar mais que três.
  let interactions = 0;
  test.beforeEach(() => {
    interactions = 0;
  });
  test.afterEach(() => {
    expect(interactions).toBeLessThanOrEqual(3);
  });
  const act = async (interaction: () => Promise<void>) => {
    interactions += 1;
    await interaction();
  };
  const tree = (page: Page, name: string, level: number) => page.locator(`#tree [aria-level="${level}"]`).filter({ hasText: new RegExp(`^${name}$`) });

  // Recalcula a lista a partir do --json, sem usar o código do visualizador.
  const best = (values: [path: string, value: number][]) => values
    .filter(([path, value]) => value > 0 && !path.endsWith('Cargo.lock') && !path.endsWith('package-lock.json') && !path.endsWith('pnpm-lock.yaml'))
    .sort((first, second) => second[1] - first[1] || (first[0] < second[0] ? -1 : 1))
    .slice(0, 10);
  const groups = (folder: string, side: 'out' | 'in') => {
    const counts = new Map<string, number>();
    const depth = folder.split('/').length;
    for (const [from, to] of repoMap.edges) {
      const [inside, outside] = side === 'out' ? [paths[from], paths[to]] : [paths[to], paths[from]];
      if (!inside.startsWith(`${folder}/`) || outside.startsWith(`${folder}/`)) {
        continue;
      }
      const parts = outside.split('/');
      let shared = 0;
      while (shared < depth - 1 && parts[shared] === folder.split('/')[shared]) {
        shared += 1;
      }
      const group = parts.slice(0, shared + 1).join('/');
      counts.set(group, (counts.get(group) ?? 0) + 1);
    }
    return [...counts].sort((first, second) => second[1] - first[1] || (first[0] < second[0] ? -1 : 1));
  };

  test('8a: the biggest top folder is crates', async ({ page }) => {
    const problems = await openMap(page, url);
    const folders = list(page, 'folders');
    await expect(folders.first()).toHaveAttribute('data-path', 'crates');
    const biggest = repoMap.nodes.map((node, index) => ({ ...node, path: paths[index] }))
      .filter((node) => node.parent === 0 && node.dir)
      .sort((first, second) => second.lines - first.lines);
    expect(await pathsOf(folders)).toEqual(biggest.slice(0, 3).map((node) => node.path));
    await expect(folders.first()).toContainText(`${format(biggest[0].lines)} linhas`);
    expect(problems).toEqual([]);
  });

  test('the live folders match git, in one click', async ({ page }) => {
    await openMap(page, url);
    await act(() => panel(page).getByText('Mais vivas').click());
    const counts = new Map<string, number>();
    const log = git(['log', '--no-merges', '--no-renames', '--name-only', '--format=%x01%at', 'HEAD', '--']);
    for (const commit of log.split('\x01').slice(1)) {
      const [date, ...files] = commit.split('\n').filter((line) => line !== '');
      if (Number(date) < repoMap.repo.recentSince) {
        continue;
      }
      for (const folder of new Set(files.map((file) => file.split('/').slice(0, file.startsWith('crates/') ? 2 : 1).join('/')))) {
        counts.set(folder, (counts.get(folder) ?? 0) + 1);
      }
    }
    // O mapa só tem pastas que ainda existem.
    const wanted = best([...counts].filter(([path]) => repoMap.nodes[paths.indexOf(path)]?.dir));
    expect(await pathsOf(list(page, 'folders'))).toEqual(wanted.map(([path]) => path));
    expect(await valuesOf(list(page, 'folders'))).toEqual(wanted.map(([, value]) => format(value)));
  });

  test('8b: the ten most changed files, without lockfiles, match git', async ({ page }) => {
    await openMap(page, url);
    await act(() => panel(page).getByText('Mais alterados').click());
    const wanted = best(repoMap.nodes.flatMap((node, index) => (node.dir ? [] : [[paths[index], node.commits] as [string, number]])));
    expect(await pathsOf(list(page, 'ranking'))).toEqual(wanted.map(([path]) => path));
    expect(await valuesOf(list(page, 'ranking'))).toEqual(wanted.map(([, value]) => format(value)));
    for (const [path, value] of wanted.slice(0, 3)) {
      expect(Number(git(['rev-list', '--count', '--full-history', '--no-merges', 'HEAD', '--', path])), path).toBe(value);
    }
  });

  test('8c: crates/editor shows the whole list of what it depends on and who depends on it', async ({ page }) => {
    await openMap(page, url);
    await act(() => tree(page, 'crates', 1).click());
    await act(() => tree(page, 'editor', 2).click());
    await expect(panel(page).getByRole('heading', { level: 2 })).toHaveText('editor');
    await expect(panel(page).locator('[data-list="out"] [data-path="crates/project"]')).toBeInViewport();
    await expect(panel(page).locator('[data-list="in"] [data-path="crates/vim"]')).toBeInViewport();
    await expect(panel(page)).toContainText('aproximação');
    expect(await arcs(page)).toBe(40);

    await act(() => panel(page).getByRole('button', { name: /^Mostrar todos/ }).click());
    for (const direction of ['out', 'in'] as const) {
      const wanted = groups('crates/editor', direction);
      expect(await pathsOf(list(page, direction))).toEqual(wanted.map(([path]) => path));
      expect(await valuesOf(list(page, direction))).toEqual(wanted.map(([, value]) => format(value)));
    }
  });

  test('an item of the list of crates/editor takes the person to that crate', async ({ page }) => {
    await openMap(page, `${url}#p=crates%2Feditor`);
    await act(() => panel(page).locator('[data-list="out"] [data-path="crates/project"]').click());
    expect(await selectedPath(page)).toBe('crates/project');
  });

  test('8d: the ten most used files, none of them a test fixture', async ({ page }) => {
    await openMap(page, url);
    const used = new Map<number, Set<number>>();
    for (const [from, to] of repoMap.edges) {
      used.set(to, (used.get(to) ?? new Set()).add(from));
    }
    const wanted = best([...used].map(([node, importers]) => [paths[node], importers.size]));
    const shown = await pathsOf(list(page, 'ranking'));
    expect(shown).toHaveLength(10);
    expect(shown).toEqual(wanted.map(([path]) => path));
    expect(await valuesOf(list(page, 'ranking'))).toEqual(wanted.map(([, value]) => format(value)));
    expect(shown.filter((path) => path.startsWith('tooling/lints/test_fixture'))).toEqual([]);
  });

  test('8e: the three top authors of crates/editor match git shortlog', async ({ page }) => {
    await openMap(page, url);
    await act(() => tree(page, 'crates', 1).click());
    await act(() => tree(page, 'editor', 2).click());
    const wanted = git(['shortlog', '-sn', '--no-merges', '--full-history', 'HEAD', '--', 'crates/editor']).split('\n').slice(0, 3)
      .map((line) => line.trim().split('\t'));
    const rows = list(page, 'authors');
    await expect(rows).toHaveCount(3);
    for (const [index, [count, name]] of wanted.entries()) {
      await expect(rows.nth(index).locator('.entry-name')).toHaveText(name);
      await expect(rows.nth(index).locator('.entry-value')).toHaveText(format(Number(count)));
      await expect(rows.nth(index)).toBeInViewport();
    }
  });

  test('8f: editor.rs has a link that opens it in the editor', async ({ page }) => {
    await openMap(page, url);
    await act(() => panel(page).getByText('Mais alterados').click());
    await act(() => list(page, 'ranking').filter({ hasText: 'editor.rs' }).first().click());
    expect(await selectedPath(page)).toBe(EDITOR);
    const link = panel(page).getByRole('link', { name: 'Abrir no editor' });
    await expect(link).toBeInViewport();
    const href = (await link.getAttribute('href'))!;
    expect(href.startsWith('vscode://file/')).toBe(true);
    expect(href).toBe(`vscode://file${encodeURI(join(zed!, EDITOR))}`);
    await nextFrames(page);
  });
});
