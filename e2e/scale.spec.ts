import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, type Page, test } from '@playwright/test';
import { runCli } from './helpers.ts';

const FILES = 100_000;
const LIMIT = 60_000;
const root = join(import.meta.dirname, '..');
// Fica no TMPDIR para a fila da tela reaproveitar o que a fila pesada gerou.
const html = join(tmpdir(), 'repostroll-escala.html');

// Gera o repositório, mede só o repostroll e apaga o repositório mesmo se algo falhar.
function makeBigMap(): number {
  const repo = mkdtempSync(join(tmpdir(), 'repostroll-grande-'));
  try {
    execFileSync(process.execPath, [join(root, 'scripts/make-big-repo.mjs'), repo, String(FILES)]);
    const start = performance.now();
    const result = runCli([repo, '--no-open', '-o', html]);
    const elapsed = performance.now() - start;
    expect(result.status, result.stderr).toBe(0);
    return elapsed;
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
}

async function openBigMap(page: Page): Promise<string[]> {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      problems.push(message.text());
    }
  });
  const start = performance.now();
  await page.goto(pathToFileURL(html).href);
  await page.waitForFunction(() => window.repostroll?.stats.instances > 0, null, { timeout: 0 });
  console.log(`página pronta em ${((performance.now() - start) / 1000).toFixed(1)} s`);
  return problems;
}

test.describe('@escala', () => {
  test.skip(process.env.ESCALA !== '1', 'defina ESCALA=1');
  test.describe.configure({ timeout: 10 * 60_000 });

  test('100 thousand files become a map within 60 s that opens and answers', async ({ page }) => {
    const elapsed = makeBigMap();
    console.log(`HTML de ${FILES} arquivos em ${(elapsed / 1000).toFixed(1)} s, ${(statSync(html).size / 1e6).toFixed(1)} MB`);
    expect(elapsed).toBeLessThanOrEqual(LIMIT);

    const problems = await openBigMap(page);
    expect(await page.evaluate(() => window.repostroll.stats.instances)).toBe(FILES);
    await expect(page.locator('#summary')).toContainText('arquivos: 100.000');

    await page.locator('#search').fill('f99999.ts');
    await page.keyboard.press('Enter');
    await expect(page.locator('#panel h2')).toHaveText('f99999.ts');
    await expect(page.locator('#panel [data-side="out"] .entry')).toHaveCount(1);
    await expect(page.locator('#tree [aria-selected="true"]')).toHaveText('f99999.ts');
    expect(problems).toEqual([]);
  });

  test('turning the camera over 100 thousand buildings stays fluid @gpu', async ({ page }) => {
    test.skip(process.env.GPU !== '1', 'defina GPU=1');
    const made = statSync(html, { throwIfNoEntry: false })?.mtimeMs ?? 0;
    if (made < statSync(join(root, 'dist/cli.js')).mtimeMs) {
      makeBigMap();
    }
    const problems = await openBigMap(page);
    const { renderer, frames } = await page.evaluate(async () => {
      const gl = document.createElement('canvas').getContext('webgl2')!;
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      const { city, stats } = window.repostroll;
      const { x, z } = city!.camera.position;
      const radius = Math.hypot(x, z);
      for (let frame = 0; frame <= 120; frame += 1) {
        const angle = (frame / 120) * Math.PI;
        city!.camera.position.x = Math.sin(angle) * radius;
        city!.camera.position.z = Math.cos(angle) * radius;
        city!.requestRender();
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      return {
        renderer: String(gl.getParameter(info === null ? gl.RENDERER : info.UNMASKED_RENDERER_WEBGL)),
        frames: stats.frameMs.toSorted((first, second) => first - second),
      };
    });
    expect(frames.length).toBeGreaterThan(100);
    const median = frames[Math.floor(frames.length / 2)];
    console.log(`mediana de ${median.toFixed(1)} ms em ${frames.length} quadros; ${renderer}`);
    expect(median).toBeLessThanOrEqual(33);
    expect(problems).toEqual([]);
  });
});
