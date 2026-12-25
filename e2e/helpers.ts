import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, type Page, test } from '@playwright/test';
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

let isFlat: boolean | undefined;

// Firefox e WebKit podem não ter WebGL 2 onde não há placa de vídeo. O Chromium desenha por software: nele nada é pulado.
export async function skipWithoutWebgl(page: Page): Promise<void> {
  if (page.context().browser()!.browserType().name() === 'chromium') {
    return;
  }
  if (isFlat === undefined) {
    // Página à parte: há teste que desliga o WebGL na própria página, e esse tem que rodar.
    const probe = await page.context().newPage();
    isFlat = await probe.evaluate(() => document.createElement('canvas').getContext('webgl2') === null);
    await probe.close();
  }
  test.skip(isFlat, 'este motor está sem WebGL 2 nesta máquina');
}

// Em motor sem WebGL 2 o mapa avisa e não desenha: só esse erro é esperado, e a tela em volta é cobrada igual. O Firefox mostra só "Error".
export async function unexpected(page: Page, problems: string[]): Promise<string[]> {
  const isFlat = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') === null);
  return isFlat ? problems.filter((problem) => !/WebGL|^Error$/.test(problem)) : problems;
}

export async function openMap(page: Page, url: string): Promise<string[]> {
  await skipWithoutWebgl(page);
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

// No macOS o Safari só passa por botões e links com Option+Tab, a não ser que a pessoa mude os Ajustes do Sistema.
export function pressTab(page: Page): Promise<void> {
  const isMacWebkit = process.platform === 'darwin' && page.context().browser()!.browserType().name() === 'webkit';
  return page.keyboard.press(isMacWebkit ? 'Alt+Tab' : 'Tab');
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
