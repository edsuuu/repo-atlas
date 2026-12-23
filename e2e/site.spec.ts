import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { openMap } from './helpers.ts';

const site = join(import.meta.dirname, '../site');
const pageUrl = pathToFileURL(join(site, 'index.html')).href;
const demoUrl = pathToFileURL(join(site, 'demo/zed.html')).href;
const MEDIA = ['1-visao-geral.png', '2-bairro.png', '3-busca.png', '4-dependencias.png', '5-por-onde-comecar.png', '6-noite.png', 'tour.mp4'];

// Os prints e o vídeo são gravados depois (teste @midia); só o erro de carregar media/ é tolerado aqui.
function watch(page: Page): string[] {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.location().url.includes('/media/')) {
      problems.push(message.text());
    }
  });
  return problems;
}

test('layout and links', async ({ page }) => {
  const problems = watch(page);
  for (const [width, height] of [[1440, 900], [768, 1024], [375, 812]]) {
    await page.setViewportSize({ width, height });
    await page.goto(pageUrl);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width} px`).toBeLessThanOrEqual(width);
    const frame = await page.locator('iframe').boundingBox();
    expect(height - frame!.y, `mapa na primeira dobra em ${width} px`).toBeGreaterThan(height / 4);
    const clipped = await page.locator('pre').evaluateAll((all) => all.filter((pre) => pre.scrollWidth > pre.clientWidth).length);
    expect(clipped, `comando cortado em ${width} px`).toBe(0);
    for (const plate of await page.locator('.plates img, .plates video').all()) {
      const box = (await plate.boundingBox())!;
      expect(box.width / box.height, `proporção da prancha em ${width} px`).toBeCloseTo(1.6, 1);
    }
  }

  const references = await page.evaluate(() => [...document.querySelectorAll('[href], [src], [poster]')]
    .flatMap((element) => ['href', 'src', 'poster'].map((name) => element.getAttribute(name) ?? '')));
  for (const reference of references) {
    const [path, anchor] = reference.split('#');
    if (/^([a-z]+:|media\/)/.test(path)) {
      continue;
    }
    if (path !== '') {
      expect(existsSync(join(site, path)), reference).toBe(true);
    } else if (anchor) {
      await expect(page.locator(`#${anchor}`), reference).toHaveCount(1);
    }
  }
  expect(await page.evaluate(() => document.fonts.load('700 40px Besley').then((fonts) => fonts.length))).toBe(1);
  expect(problems).toEqual([]);
});

test('the demo opens with one building per file', async ({ page }) => {
  const problems = await openMap(page, demoUrl);
  const repoMap = JSON.parse(readFileSync(join(site, 'demo/zed.html'), 'utf8').match(/id="repo-map">(.*?)<\/script>/)![1]);
  const files = repoMap.nodes.filter((node: { dir: unknown }) => !node.dir).length;
  expect(await page.evaluate(() => window.repostroll.stats.instances)).toBe(files);
  expect(problems).toEqual([]);

  // O texto da página não pode prometer números que o mapa não mostra.
  await page.goto(pageUrl);
  const format = (value: number) => value.toLocaleString('pt-BR');
  await expect(page.locator('[data-fact="arquivos"]')).toHaveText(format(files));
  await expect(page.locator('[data-fact="linhas"]')).toHaveText(format(repoMap.nodes[0].lines));
});

test('each place in the index takes the map there', async ({ page }) => {
  await page.goto(pageUrl);
  const map = page.frameLocator('iframe');
  const places = page.locator('[data-place]');
  await expect(places).not.toHaveCount(0);
  for (const place of await places.all()) {
    await place.click();
    const path = await place.getAttribute('data-place');
    const title = path!.slice(path!.lastIndexOf('/') + 1);
    await expect(map.locator('#crumbs [aria-current]'), path!).toHaveText(title);
  }
});

test('media exists @midia', () => {
  test.skip(process.env.MIDIA !== '1', 'só com MIDIA=1, depois de gravar');
  for (const name of MEDIA) {
    expect(statSync(join(site, 'media', name)).size, name).toBeGreaterThan(0);
  }
});
