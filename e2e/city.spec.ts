import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, type Page, test } from '@playwright/test';
import type { Atlas } from '../src/atlas.ts';
import { heatStop, quantileOf } from '../src/viewer/scales.ts';
import { cloneRepo, type FixtureCommit, makeRepo, tempFolder } from '../test/fixtures.ts';

const zed = process.env.ZED_REPO;
const commits: FixtureCommit[] = [
  { author: 'Ana', date: '2024-01-01T10:00:00Z', files: { 'a/x.ts': '1\n2\n3\n', 'a/y.py': '1\n2\n', 'b/c/z.ts': '1\n2\n3\n4\n' } },
  { author: 'Bia', date: '2024-02-01T10:00:00Z', files: { 'a/x.ts': '1\n' } },
];

function runCli(args: string[]) {
  return spawnSync(process.execPath, [join(import.meta.dirname, '../dist/cli.js'), ...args], {
    encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, GIT_NO_LAZY_FETCH: '1' },
  });
}

function makeMap(repo: string): string {
  const out = join(tempFolder(), 'mapa.html');
  expect(runCli([repo, '--no-open', '-o', out])).toMatchObject({ status: 0 });
  return pathToFileURL(out).href;
}

async function openMap(page: Page, url: string): Promise<string[]> {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      problems.push(message.text());
    }
  });
  await page.goto(url);
  await nextFrames(page);
  return problems;
}

function nextFrames(page: Page): Promise<void> {
  return page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))));
}

function visibleLabels(page: Page) {
  return page.locator('.place:not([hidden])').evaluateAll((elements) => elements.map((element) => {
    const { left, top, right, bottom } = element.getBoundingClientRect();
    return { text: element.textContent!, left, top, right, bottom };
  }));
}

function crossings(labels: Awaited<ReturnType<typeof visibleLabels>>): string[] {
  return labels.flatMap((first, index) => labels.slice(index + 1)
    .filter((second) => first.left < second.right && second.left < first.right && first.top < second.bottom && second.top < first.bottom)
    .map((second) => `${first.text} x ${second.text}`));
}

test('a clone without trees still shows every building at the minimum height', async ({ page }) => {
  const problems = await openMap(page, makeMap(cloneRepo(makeRepo(commits), ['--filter=tree:0'])));
  const stats = await page.evaluate(() => window.repoAtlas.stats);
  expect(stats.instances).toBe(3);
  expect(stats.heightRange).toEqual([1.5, 1.5]);
  await expect(page.locator('#notice')).toHaveText('Histórico parcial');
  await expect(page.locator('#legend')).toContainText('sem histórico');
  expect(problems).toEqual([]);
});

test('pick finds buildings, streets and nothing', async ({ page }) => {
  await openMap(page, makeMap(makeRepo(commits)));
  const picked = await page.evaluate(() => {
    const { city, model, rects } = window.repoAtlas;
    const { left, top, width, height } = document.querySelector('#city')!.getBoundingClientRect();
    const pickAt = (path: string, along: number) => {
      const [x, z, sizeX, sizeZ, ground] = rects.subarray(model.paths.indexOf(path) * 5);
      const point = city!.pinHead.clone().set(x + sizeX / 2, ground, z + sizeZ * along).project(city!.camera);
      return model.paths[city!.pick(left + (point.x + 1) * width / 2, top + (1 - point.y) * height / 2)];
    };
    return [pickAt('a/x.ts', 0.5), pickAt('b/c/z.ts', 0.5), pickAt('', 0.997), city!.pick(left + 1, top + 1)];
  });
  expect(picked).toEqual(['a/x.ts', 'b/c/z.ts', '', -1]);
});

test('without WebGL the page says why there is no map', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await openMap(page, makeMap(makeRepo(commits)));
  await expect(page.locator('#notice')).toContainText('sem WebGL 2');
  await expect(page.locator('#legend')).toBeHidden();
  await page.getByRole('button', { name: 'Tema escuro' }).click();
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(18, 22, 28)');
});

test('the controls work with the keyboard alone', async ({ page }) => {
  await openMap(page, makeMap(makeRepo(commits)));
  await page.keyboard.press('Tab');
  await expect(page.getByRole('radio', { name: 'Recência' })).toBeFocused();
  await expect(page.locator('.switch label').first()).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#legend')).toContainText('TypeScript');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Tema claro' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#city')).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.locator('#legend')).not.toHaveAttribute('open');
});

test.describe('@zed', () => {
  test.skip(zed === undefined, 'defina ZED_REPO');
  test.use({ viewport: { width: 1440, height: 900 } });

  let atlas: Atlas;
  let url: string;
  test.beforeAll(() => {
    atlas = JSON.parse(runCli([zed!, '--json']).stdout);
    url = makeMap(zed!);
  });

  test('activity reached the atlas and recency uses the whole ramp', () => {
    const files = atlas.nodes.filter((node) => !node.dir);
    expect(atlas.repo.commits).toBeGreaterThan(0);
    expect(files.filter((file) => file.commits > 0).length).toBeGreaterThan(1000);

    const sorted = Float64Array.from(files, (file) => file.last).sort();
    const bands = [0, 0, 0, 0, 0];
    for (const file of files) {
      bands[heatStop(quantileOf(sorted, file.last))] += 1;
    }
    expect(bands.filter((count) => count > files.length * 0.05).length).toBeGreaterThanOrEqual(4);
  });

  test('the overview names neighbourhoods without crossings', async ({ page }) => {
    const problems = await openMap(page, url);
    expect(await page.evaluate(() => window.repoAtlas.stats.instances)).toBe(atlas.nodes.filter((node) => !node.dir).length);
    const labels = await visibleLabels(page);
    expect(labels.length).toBeGreaterThanOrEqual(10);
    expect(crossings(labels)).toEqual([]);
    expect(labels.map((label) => label.text)).not.toContain('src');
    expect(problems).toEqual([]);
  });

  test('names stay clear of each other and of the legend up close', async ({ page }) => {
    await openMap(page, url);
    await page.mouse.move(420, 260);
    for (let step = 0; step < 12; step += 1) {
      await page.mouse.wheel(0, -240);
      await nextFrames(page);
    }
    const legend = (await page.locator('#legend').boundingBox())!;
    const cover = { text: 'legenda', left: legend.x, top: legend.y, right: legend.x + legend.width, bottom: legend.y + legend.height };
    const labels = await visibleLabels(page);
    expect(labels.length).toBeGreaterThanOrEqual(10);
    expect(crossings([...labels, cover])).toEqual([]);
    expect(labels.map((label) => label.text)).not.toContain('src');
  });

  test('the legend follows the color mode', async ({ page }) => {
    await openMap(page, url);
    const items = page.locator('#legend li');
    await expect(items).toHaveCount(5);
    await expect(items.first()).toContainText('mais recentes');
    const before = await page.locator('#city').screenshot();
    await page.getByText('Linguagem', { exact: true }).click();
    await expect(items.first()).toContainText('Rust');
    await expect(items.last()).toContainText('outras');
    await nextFrames(page);
    expect(before.equals(await page.locator('#city').screenshot())).toBe(false);
  });

  test('the theme follows the system and the button', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await openMap(page, url);
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(18, 22, 28)');
    await page.getByRole('button', { name: 'Tema claro' }).click();
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(244, 240, 230)');
  });

  test('the pin of a selected file stays on the screen', async ({ page }) => {
    await openMap(page, url);
    const pin = await page.evaluate(() => {
      const { city, model } = window.repoAtlas;
      city!.highlight(model.paths.indexOf('crates/editor/src/editor.rs'));
      const point = city!.pinHead.clone().project(city!.camera);
      const { left, top, width, height } = document.querySelector('#city')!.getBoundingClientRect();
      return { x: left + (point.x + 1) * width / 2, y: top + (1 - point.y) * height / 2, depth: point.z, top };
    });
    expect(pin.x).toBeGreaterThan(0);
    expect(pin.x).toBeLessThan(1440);
    expect(pin.y).toBeGreaterThan(pin.top);
    expect(pin.y).toBeLessThan(900);
    expect(pin.depth).toBeLessThan(1);

    const clip = { x: pin.x - 6, y: pin.y - 6, width: 12, height: 12 };
    await nextFrames(page);
    const marked = await page.screenshot({ clip });
    await page.evaluate(() => window.repoAtlas.city!.highlight(-1));
    await nextFrames(page);
    expect(marked.equals(await page.screenshot({ clip }))).toBe(false);
  });

  for (const width of [375, 768]) {
    test(`the page fits ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 812 });
      await openMap(page, url);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      expect(crossings(await visibleLabels(page))).toEqual([]);
    });
  }

  test('turning the camera stays fluid @gpu', async ({ page }) => {
    test.skip(process.env.GPU !== '1', 'defina GPU=1');
    await openMap(page, url);
    const frames = await page.evaluate(async () => {
      const { city, stats } = window.repoAtlas;
      const { x, z } = city!.camera.position;
      const radius = Math.hypot(x, z);
      for (let frame = 0; frame <= 120; frame += 1) {
        const angle = (frame / 120) * Math.PI;
        city!.camera.position.x = Math.sin(angle) * radius;
        city!.camera.position.z = Math.cos(angle) * radius;
        city!.requestRender();
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      return stats.frameMs.toSorted((first, second) => first - second);
    });
    expect(frames.length).toBeGreaterThan(100);
    const median = frames[Math.floor(frames.length / 2)];
    console.log(`mediana de ${median.toFixed(1)} ms em ${frames.length} quadros`);
    expect(median).toBeLessThanOrEqual(33);
  });
});
