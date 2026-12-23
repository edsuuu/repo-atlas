import { once } from 'node:events';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, type Page, test } from '@playwright/test';
import { cloneRepo, type FixtureCommit, makeRepo, tempFolder } from '../test/fixtures.ts';
import { makeMap, nextFrames, openMap } from './helpers.ts';

const IMG = '<img src=x onerror=alert(1)>.js';
const QUOTED = '"aspas".ts';
// Pasta com marcação também: o nome dela vai para a árvore, as migalhas, os rankings e os bairros.
const FOLDER = '<svg onload=alert(1)>';
const hostile: FixtureCommit[] = [{
  // O git tira < e > do nome de autor, e o ; do fim; a entidade mostra se alguém interpretar o nome como HTML.
  author: '&lt;b&gt; x', date: '2024-01-01T10:00:00Z',
  files: { [IMG]: '1\n2\n3\n4\n5\n6\n', [QUOTED]: '1\n2\n3\n4\n', [`${FOLDER}/x.ts`]: "import '../\"aspas\"';\n2\n3\n" },
}];

function watch(page: Page): { dialogs: string[]; requests: string[] } {
  const seen = { dialogs: [] as string[], requests: [] as string[] };
  page.on('dialog', (dialog) => {
    seen.dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  page.on('request', (request) => seen.requests.push(request.url()));
  return seen;
}

const offFile = (requests: string[]) => requests.filter((url) => !/^(file|data):/.test(url));
const select = (page: Page, path: string) => page.evaluate((wanted) => window.repostroll.state.select(window.repostroll.model.paths.indexOf(wanted)), path);

// Ponto da tela em que o ponteiro acerta o prédio deste caminho.
function pointOf(page: Page, path: string) {
  return page.evaluate((wanted) => {
    const { city, model } = window.repostroll;
    const { left, top, width, height } = document.querySelector('#city')!.getBoundingClientRect();
    for (let y = top + 2; y < top + height; y += 8) {
      for (let x = left + 2; x < left + width; x += 8) {
        if (model.paths[city!.pick(x, y)] === wanted && document.elementFromPoint(x, y)?.id === 'city') {
          return { x, y };
        }
      }
    }
    throw new Error(`nenhum ponto de ${wanted}`);
  }, path);
}

test('hostile names stay text everywhere they show up, and nothing leaves the file', async ({ page }) => {
  const seen = watch(page);
  const problems = await openMap(page, makeMap(makeRepo(hostile)));

  await expect(page.getByRole('treeitem')).toHaveText([FOLDER, QUOTED, IMG]);
  await expect(page.locator('#panel [data-list="ranking"]')).toContainText(QUOTED);
  await expect(page.locator('#labels')).toContainText(IMG);

  for (const name of [IMG, QUOTED, `${FOLDER}/x.ts`]) {
    await select(page, name);
    const title = name.slice(name.lastIndexOf('>.js') < 0 ? name.lastIndexOf('/') + 1 : 0);
    await expect(page.locator('#panel h2')).toHaveText(title);
    await expect(page.locator('#crumbs [aria-current]')).toHaveText(title);
  }
  await expect(page.locator('#panel [data-list="authors"]')).toContainText('&lt;b&gt; x');

  await page.locator('#search').fill('aspas');
  await expect(page.getByRole('option')).toContainText([QUOTED]);
  await page.keyboard.press('Escape');

  await select(page, '');
  await nextFrames(page);
  const point = await pointOf(page, IMG);
  await page.mouse.move(point.x, point.y);
  await expect(page.locator('#tip')).toContainText(IMG);

  await expect(page.locator('img, svg, b')).toHaveCount(0);
  expect(seen.dialogs).toEqual([]);
  expect(offFile(seen.requests)).toEqual([]);
  expect(problems).toEqual([]);
});

test('the content policy stops markup added by hand to the file', async ({ page }) => {
  const original = readFileSync(fileURLToPath(makeMap(makeRepo(hostile))), 'utf8');
  const policy = /<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-[A-Za-z0-9+/=]+'; style-src 'unsafe-inline'; img-src data:">\n/;
  expect(original).toMatch(policy);

  // Script solto, atributo de evento e imagem de fora, apontando para um servidor de verdade.
  const added = '<script>window.injected = ["script"]</script>'
    + '<img src="data:," onerror="(window.injected ||= []).push(\'onerror\')">'
    + '<img src="http://127.0.0.1:4149/rastreador.png">';
  const hits: string[] = [];
  const server = createServer((request, response) => {
    hits.push(request.url!);
    response.end();
  });
  server.listen(4149, '127.0.0.1');
  await once(server, 'listening');
  const open = async (html: string) => {
    const file = join(tempFolder(), 'mexido.html');
    writeFileSync(file, html.replace('<div id="stage">', () => `${added}<div id="stage">`));
    hits.length = 0;
    await page.goto(pathToFileURL(file).href);
    await page.waitForFunction(() => window.repostroll !== undefined);
    await page.waitForTimeout(500);
    return { injected: await page.evaluate(() => (window as unknown as { injected?: string[] }).injected ?? []), hits: [...hits] };
  };

  try {
    expect(await open(original)).toEqual({ injected: [], hits: [] });
    const unprotected = await open(original.replace(policy, ''));
    expect(unprotected, 'controle: sem a política o que foi inserido executa e sai para a rede')
      .toEqual({ injected: ['script', 'onerror'], hits: ['/rastreador.png'] });
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

const quiet: FixtureCommit[] = [{ author: 'Ana', date: '2024-01-01T10:00:00Z', files: { 'a/x.ts': "import './y';\n2\n", 'a/y.ts': '1\n', 'b.md': '1\n' } }];

// Tudo que a página tem escrito, inclusive o que está fechado (legenda, dica), menos o código e o JSON.
const allText = (page: Page) => page.evaluate(() => [...document.body.children]
  .filter((child) => child.tagName !== 'SCRIPT').map((child) => child.textContent).join('\n'));

async function assertNoActivity(page: Page, repo: string, instances: number, notice: string): Promise<void> {
  const problems = await openMap(page, makeMap(repo));
  const stats = await page.evaluate(() => window.repostroll.stats);
  expect(stats.instances).toBe(instances);
  expect(stats.heightRange).toEqual([1.5, 1.5]);
  await expect(page.locator('#notice')).toHaveText(notice);
  await page.locator('#legend summary').click();
  await expect(page.locator('#legend')).toContainText('sem histórico');

  const texts = [await allText(page)];
  await page.locator('#panel').getByText('Mais alterados').click();
  texts.push(await allText(page));
  for (const path of await page.evaluate(() => window.repostroll.model.paths.slice(1))) {
    await select(page, path);
    await page.getByText('Linguagem', { exact: true }).click();
    await page.getByText('Recência', { exact: true }).click();
    texts.push(await allText(page));
  }
  expect(texts.join('\n')).not.toMatch(/NaN|undefined|Infinity|Invalid Date/);
  expect(problems).toEqual([]);
}

test('a map with no activity at all shows every building and no broken number', async ({ page }) => {
  await assertNoActivity(page, cloneRepo(makeRepo(quiet), ['--filter=tree:0']), 3, 'Histórico parcial');
});

test('a repository with only a lock file has nothing to scale by', async ({ page }) => {
  const repo = makeRepo([{ author: 'Ana', date: '2024-01-01T10:00:00Z', files: { 'Cargo.lock': '1\n2\n' } }]);
  await assertNoActivity(page, repo, 1, '');
});
