import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, type Page } from '@playwright/test';
import { tempFolder } from '../test/fixtures.ts';

export function runCli(args: string[]) {
  return spawnSync(process.execPath, [join(import.meta.dirname, '../dist/cli.js'), ...args], {
    encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, GIT_NO_LAZY_FETCH: '1' },
  });
}

export function makeMap(repo: string): string {
  const out = join(tempFolder(), 'mapa.html');
  expect(runCli([repo, '--no-open', '-o', out])).toMatchObject({ status: 0 });
  return pathToFileURL(out).href;
}

export async function openMap(page: Page, url: string): Promise<string[]> {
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

export function nextFrames(page: Page): Promise<void> {
  return page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))));
}

export function visibleLabels(page: Page, selector = '.place:not([hidden])') {
  return page.locator(selector).evaluateAll((elements) => elements.map((element) => {
    const { left, top, right, bottom } = element.getBoundingClientRect();
    return { text: element.textContent!, left, top, right, bottom };
  }));
}

export function crossings(labels: Awaited<ReturnType<typeof visibleLabels>>): string[] {
  return labels.flatMap((first, index) => labels.slice(index + 1)
    .filter((second) => first.left < second.right && second.left < first.right && first.top < second.bottom && second.top < first.bottom)
    .map((second) => `${first.text} x ${second.text}`));
}
