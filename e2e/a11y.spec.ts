import { expect, type Page, test } from '@playwright/test';
import { cloneRepo, type FixtureCommit, makeRepo } from '../test/fixtures.ts';
import { makeMap, openMap } from './helpers.ts';

const commits: FixtureCommit[] = [
  { author: 'Ana', date: '2024-01-01T10:00:00Z', files: { 'a/x.ts': "import '../b/hub';\n2\n", 'b/hub.ts': '1\n', 'LEIA.md': '1\n' } },
  { author: 'Bia', date: '2024-02-01T10:00:00Z', files: { 'a/x.ts': "import '../b/hub';\n" } },
];

type Stop = { name: string; visible: boolean };

// Onde o foco está e se dá para ver: contorno no próprio elemento ou no rótulo que o envolve.
function focused(page: Page): Promise<Stop> {
  return page.evaluate(() => {
    const active = document.activeElement as HTMLElement;
    const outlined = [active, active.closest('label')].some((element) => {
      const style = element === null ? null : getComputedStyle(element);
      return style !== null && style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2;
    });
    const box = active.getBoundingClientRect();
    const name = active.id || active.getAttribute('role') || active.dataset.path
      || (active.closest('[id]')?.id ?? '') + ' ' + active.tagName.toLowerCase();
    return { name: active === document.body ? 'body' : name, visible: outlined && box.width > 0 && box.height > 0 };
  });
}

// Tab até o foco sair da página ou voltar ao começo.
async function tabThrough(page: Page): Promise<Stop[]> {
  const stops: Stop[] = [];
  for (let step = 0; step < 80; step += 1) {
    await page.keyboard.press('Tab');
    const stop = await focused(page);
    if (stop.name === 'body' || (stops.length > 0 && stop.name === stops[0].name)) {
      return stops;
    }
    stops.push(stop);
  }
  throw new Error(`o Tab não chegou ao fim: ${stops.map((stop) => stop.name).join(', ')}`);
}

const invisible = (stops: Stop[]) => stops.filter((stop) => !stop.visible).map((stop) => stop.name);
const names = (stops: Stop[]) => stops.map((stop) => stop.name);
const selectedPath = (page: Page) => page.evaluate(() => window.repostroll.model.paths[window.repostroll.state.selected]);

async function assertVisibleFocus(page: Page): Promise<void> {
  const stop = await focused(page);
  expect(stop.visible, `foco sem contorno em ${stop.name}`).toBe(true);
}

// Busca, árvore e painel só com o teclado, conferindo o contorno em cada parada.
async function useSearchTreeAndPanel(page: Page): Promise<void> {
  await page.keyboard.press('/');
  await assertVisibleFocus(page);
  await page.keyboard.type('hub.ts');
  await expect(page.locator('#results [aria-selected="true"]')).toContainText('b/hub.ts');
  await page.keyboard.press('Enter');
  expect(await selectedPath(page)).toBe('b/hub.ts');
  await expect(page.locator('#panel h2')).toHaveText('hub.ts');

  const current = page.locator('#tree [tabindex="0"]');
  await current.focus();
  await page.keyboard.press('Home');
  await assertVisibleFocus(page);
  await page.keyboard.press('Enter');
  expect(await selectedPath(page)).toBe('a');
  await assertVisibleFocus(page);

  await page.locator('#panel [data-list="out"] .entry').first().focus();
  await assertVisibleFocus(page);
  await page.keyboard.press('Enter');
  expect(await selectedPath(page)).toBe('b');
  await expect(page.locator('#panel h2')).toBeFocused();
  await assertVisibleFocus(page);
}

test('every Tab stop shows the focus, and search, tree, map and panel work with the keyboard', async ({ page }) => {
  const problems = await openMap(page, makeMap(makeRepo(commits)));
  const stops = await tabThrough(page);
  expect(invisible(stops)).toEqual([]);
  expect(names(stops)).toEqual(expect.arrayContaining(['tree-toggle', 'search', 'theme', 'help-button', 'treeitem', 'city', 'b/hub.ts']));

  await useSearchTreeAndPanel(page);
  await page.locator('#city').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('?');
  await assertVisibleFocus(page);
  await page.keyboard.press('Escape');
  expect(problems).toEqual([]);
});

test('the partial history band is a status message', async ({ page }) => {
  await openMap(page, makeMap(cloneRepo(makeRepo(commits), ['--depth', '1'])));
  await expect(page.getByRole('status').filter({ hasText: 'Histórico parcial' })).toBeVisible();
});

// Um navegador à parte, com as APIs 3D desligadas de verdade.
const flat = test.extend<{ flatPage: Page }>({
  flatPage: async ({ playwright, channel }, use) => {
    const browser = await playwright.chromium.launch({ channel, args: ['--disable-3d-apis'] });
    try {
      await use(await browser.newPage());
    } finally {
      await browser.close();
    }
  },
});

flat.describe('without WebGL', () => {
  flat.skip(({ browserName }) => browserName !== 'chromium', '--disable-3d-apis é do Chromium; city.spec.ts cobre os outros');

  flat('a notice explains, and search, tree and panel work with no dead Tab stop', async ({ flatPage: page }) => {
    const problems = await openMap(page, makeMap(makeRepo(commits)));
    await expect(page.getByRole('status').filter({ hasText: 'sem WebGL 2' })).toBeVisible();
    expect(problems.filter((problem) => !/WebGL/.test(problem))).toEqual([]);

    const stops = await tabThrough(page);
    expect(invisible(stops)).toEqual([]);
    expect(names(stops), 'um mapa que não existe não recebe foco').not.toContain('city');
    await useSearchTreeAndPanel(page);
  });

  flat('on a narrow screen, choosing a file in the tree leaves the focus on its panel', async ({ flatPage: page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await openMap(page, makeMap(makeRepo(commits)));
    await page.locator('#tree-toggle').focus();
    await page.keyboard.press('Enter');
    await page.locator('#tree [tabindex="0"]').focus();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await expect(page.locator('#sidebar')).toBeHidden();
    await expect(page.locator('#panel h2')).toHaveText('LEIA.md');
    await expect(page.locator('#panel h2')).toBeFocused();
    await assertVisibleFocus(page);
  });
});
