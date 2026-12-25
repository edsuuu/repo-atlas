import { expect, type Page, test } from '@playwright/test';
import { type FixtureCommit, makeRepo } from '../test/fixtures.ts';
import { makeMap, openMap, pressTab } from './helpers.ts';

const commits: FixtureCommit[] = [
  { author: 'Ana', date: '2024-01-01T10:00:00Z', files: { 'a/x.ts': '1\n2\n3\n', 'a/y.ts': '1\n2\n', 'b/z.ts': '1\n2\n', 'c/k.ts': '1\n2\n3\n' } },
];
const WALK = '#w=a%2Fx.ts&w=b%2Fz.ts&w=c';

const signs = (page: Page) => page.locator('#labels .stop:not([hidden])');

async function visit(page: Page, name: string): Promise<void> {
  await page.keyboard.press('/');
  await page.keyboard.type(name);
  await page.keyboard.press('Enter');
}

test('each new place becomes a numbered stop, and the strip goes back and restarts', async ({ page }) => {
  const problems = await openMap(page, makeMap(makeRepo(commits)));
  const strip = page.getByRole('navigation', { name: 'Passeio' });
  await visit(page, 'x.ts');
  await expect(strip, 'uma parada só não é caminho').toBeHidden();

  await visit(page, 'z.ts');
  await expect(strip.locator('li')).toHaveText(['x.ts', 'z.ts']);
  await expect(signs(page).filter({ hasText: '2' }), 'a placa da parada nova está no quadro').toHaveCount(1);
  await expect(strip.locator('[aria-current]')).toHaveText('z.ts');

  await page.keyboard.press('Escape');
  await expect(strip.locator('li'), 'subir não é parada').toHaveCount(2);
  await strip.getByRole('button', { name: 'x.ts' }).click();
  await expect(page.locator('#panel h2')).toHaveText('x.ts');
  await expect(strip.locator('li'), 'voltar não corta o caminho').toHaveCount(2);

  await strip.getByRole('button', { name: 'Recomeçar' }).click();
  await expect(strip).toBeHidden();
  await expect(signs(page)).toHaveCount(0);
  await expect(page.locator('#city')).toBeFocused();
  expect(problems).toEqual([]);
});

test('past the limit only the new stretch is drawn, and the sign where the person is shows up right away', async ({ page }) => {
  const files = Object.fromEntries(Array.from({ length: 9 }, (_, index) => [`d${index + 1}/p${index + 1}.ts`, '1\n2\n3\n']));
  await openMap(page, makeMap(makeRepo([{ ...commits[0], files }])));
  for (let place = 1; place <= 9; place += 1) {
    await visit(page, `p${place}.ts`);
  }
  await expect(page.locator('#walk li')).toHaveText(['p2.ts', 'p3.ts', 'p4.ts', 'p5.ts', 'p6.ts', 'p7.ts', 'p8.ts', 'p9.ts']);
  await expect(signs(page).filter({ hasText: '8' }), 'o caminho inteiro de novo levaria 7,7 s').toHaveCount(1, { timeout: 2500 });
});

for (const [width, height] of [[375, 812], [768, 1024], [1024, 768], [1440, 900]]) {
  test(`the strip and the legend leave every stop of a shared walk in sight at ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openMap(page, makeMap(makeRepo(commits)) + WALK);
    await expect(signs(page)).toHaveText(['1', '2', '3']);
    const covers = [(await page.locator('#walk').boundingBox())!, (await page.locator('#legend').boundingBox())!];
    for (const sign of await signs(page).all()) {
      const box = (await sign.boundingBox())!;
      const isCovered = covers.some((cover) => box.x < cover.x + cover.width && cover.x < box.x + box.width && box.y < cover.y + cover.height && cover.y < box.y + box.height);
      expect(isCovered, `parada ${await sign.textContent()}`).toBe(false);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

for (const width of [320, 375, 768]) {
  test(`every stop is whole, clear of the fade, when it has the focus or is the current one at ${width}px`, async ({ page }) => {
    const names = ['main.ts', 'a_name_longer_than_the_strip_allows.ts', 'project.ts', 'util.ts', 'another_name_that_gets_an_ellipsis.ts'];
    const files = Object.fromEntries(names.map((name, index) => [`d${index}/${name}`, '1\n2\n3\n']));
    const hash = names.map((name, index) => `w=${encodeURIComponent(`d${index}/${name}`)}`).join('&');
    await page.setViewportSize({ width, height: 812 });
    await openMap(page, `${makeMap(makeRepo([{ ...commits[0], files }]))}#${hash}`);
    const edges = () => page.locator('#walk ol').evaluate((list) => {
      const { left, right } = list.getBoundingClientRect();
      const fade = parseFloat(getComputedStyle(list).paddingRight);
      return [...list.querySelectorAll('li')].filter((item) => item.contains(document.activeElement) || item.querySelector('[aria-current]')).map((item) => {
        const box = item.getBoundingClientRect();
        return { text: item.textContent, isFocused: item.contains(document.activeElement), left: Math.round(box.left - left), right: Math.round(right - fade - box.right) };
      });
    });
    // O WebKit arredonda o fim da rolagem para um pixel inteiro.
    const ROUNDING = -1;
    const stops = page.locator('#walk li button');
    await stops.first().focus();
    for (const name of names) {
      await expect(stops.filter({ hasText: name })).toBeFocused();
      const focused = (await edges()).find(({ isFocused }) => isFocused)!;
      expect(Math.min(focused.left, focused.right), `foco: ${JSON.stringify(focused)}`).toBeGreaterThanOrEqual(ROUNDING);
      await page.keyboard.press('Enter');
      await expect(page.locator('#panel h2')).toHaveText(name);
      const [current] = await edges();
      expect(Math.min(current.left, current.right), `atual: ${JSON.stringify(current)}`).toBeGreaterThanOrEqual(ROUNDING);
      await pressTab(page);
    }
    await expect(page.getByRole('button', { name: 'Recomeçar' })).toBeFocused();
  });
}

test('a click on a stop cut by the edge still goes to it', async ({ page }) => {
  const names = ['first.ts', 'second.ts', 'third.ts', 'fourth.ts', 'fifth.ts'];
  const files = Object.fromEntries(names.map((name) => [`d/${name}`, '1\n2\n3\n']));
  await page.setViewportSize({ width: 375, height: 812 });
  await openMap(page, `${makeMap(makeRepo([{ ...commits[0], files }]))}#${names.map((name) => `w=d%2F${name}`).join('&')}`);
  const strip = page.locator('#walk ol');
  const { x, y } = await strip.evaluate((list) => {
    const button = list.querySelectorAll('button')[2];
    list.scrollLeft = button.offsetLeft + button.offsetWidth / 2 - list.clientWidth;
    const { left, top, width, height } = button.getBoundingClientRect();
    return { x: left + width / 4, y: top + height / 2 };
  });
  await page.mouse.click(x, y);
  await expect(page.locator('#panel h2')).toHaveText(names[2]);
});

test('with reduced motion the whole path is there at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openMap(page, makeMap(makeRepo(commits)) + WALK);
  expect(await signs(page).count()).toBe(3);
});
