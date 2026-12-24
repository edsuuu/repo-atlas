import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { cloneRepo, type FixtureCommit, makeRepo } from '../test/fixtures.ts';
import { audit } from './audit.ts';
import { makeMap, nextFrames } from './helpers.ts';

const SITE = 'http://repostroll.test/';
const SIZES = [[320, 640], [375, 812], [768, 1024], [1024, 768], [1440, 900], [1920, 1080]];
const COMBINATIONS = SIZES.flatMap(([width, height]) => (['light', 'dark'] as const)
  .flatMap((colorScheme) => (['no-preference', 'reduce'] as const).map((reducedMotion) => ({ width, height, colorScheme, reducedMotion }))));

const LONG_FOLDER = 'um_pacote_com_nome_bem_comprido_para_quebrar';
const LONG_FILE = `${LONG_FOLDER}/interno/${'nome_de_arquivo_que_nao_acaba_'.repeat(3)}.ts`;
const commits: FixtureCommit[] = [
  {
    author: 'Ana Beatriz de Albuquerque Vasconcelos', date: '2024-01-01T10:00:00Z',
    files: {
      ...Object.fromEntries(Array.from({ length: 60 }, (_item, index) => [`modulo_${index}/peca_${index}.ts`, `import '../nucleo/base';\n${'1\n'.repeat(index)}`])),
      'nucleo/base.ts': '1\n2\n3\n', 'LEIA.md': '1\n', [LONG_FILE]: "import '../../nucleo/base';\n",
    },
  },
  { author: 'Bia', date: '2024-02-01T10:00:00Z', files: { 'nucleo/base.ts': '1\n' } },
];

// O endereço não existe: a pasta site/ responde por ele, como no Pages, sem servidor nem porta.
async function serveSite(page: Page): Promise<string[]> {
  await page.route(`${SITE}**`, (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname);
    return route.fulfill({ path: join(import.meta.dirname, '../site', path === '/' ? 'index.html' : path) });
  });
  return watch(page);
}

function watch(page: Page): string[] {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('requestfailed', (request) => problems.push(`não carregou: ${request.url()}`));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      problems.push(message.text());
    }
  });
  return problems;
}

// Em motor sem WebGL 2 o mapa avisa e não desenha: só esse erro é esperado, e a tela em volta é cobrada igual.
async function unexpected(page: Page, problems: string[]): Promise<string[]> {
  const isFlat = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') === null);
  return isFlat ? problems.filter((problem) => !/WebGL/.test(problem)) : problems;
}

async function expectInside(page: Page, selector: string): Promise<void> {
  const box = (await page.locator(selector).boundingBox())!;
  const { width, height } = page.viewportSize()!;
  expect(box.x, selector).toBeGreaterThanOrEqual(0);
  expect(box.y, selector).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, selector).toBeLessThanOrEqual(width);
  expect(box.y + box.height, selector).toBeLessThanOrEqual(height);
}

let map: string;
let partialMap: string;
test.beforeAll(() => {
  const repo = makeRepo(commits);
  map = makeMap(repo);
  partialMap = makeMap(cloneRepo(repo, ['--depth', '1']));
});

for (const { width, height, colorScheme, reducedMotion } of COMBINATIONS) {
  test.describe(`${width} px, ${colorScheme}, ${reducedMotion}`, () => {
    test.use({ viewport: { width, height }, colorScheme, contextOptions: { reducedMotion } });

    test('the page', async ({ page }) => {
      const problems = await serveSite(page);
      await page.goto(SITE);
      await expect(page.frameLocator('iframe').locator('#walk')).toBeVisible();
      expect(await audit(page)).toEqual([]);
      expect(await unexpected(page, problems)).toEqual([]);
    });

    test('the design system', async ({ page }) => {
      const problems = await serveSite(page);
      await page.goto(`${SITE}design-system.html`);
      expect(await audit(page)).toEqual([]);
      expect(problems).toEqual([]);
    });

    test('the map, in every state', async ({ page }) => {
      const problems = watch(page);
      const check = async (state: string) => {
        await nextFrames(page);
        expect(await audit(page), state).toEqual([]);
      };
      const search = page.locator('#search');
      await page.goto(map);
      await check('abertura');

      await page.locator('#legend summary').click();
      await check('legenda trocada');
      await page.locator('#color').getByText('Linguagem').click();
      await check('cor por linguagem');

      await search.fill('peca');
      await expectInside(page, '#results');
      await check('busca cheia');
      await search.fill('não existe');
      await expectInside(page, '#results-status');
      await check('busca vazia');
      await search.fill('nome_de_arquivo');
      await page.keyboard.press('Enter');
      await expect(page.locator('#panel h2')).toContainText('nome_de_arquivo');
      await check('arquivo de nome comprido');
      await search.fill('modulo_7');
      await page.keyboard.press('Enter');
      await search.fill('base.ts');
      await page.keyboard.press('Enter');
      await expect(page.locator('#walk')).toBeVisible();
      await page.locator('#panel').getByRole('button', { name: /Mostrar todos/ }).click();
      await check('passeio e índice cheio');

      const sidebar = page.locator('#sidebar');
      if (await sidebar.isHidden()) {
        await page.locator('#tree-toggle').click();
      }
      await expectInside(page, '#sidebar');
      await check('árvore aberta');
      await page.locator('#tree-toggle').click();
      await expect(sidebar).toBeHidden();

      await page.locator('#help-button').click();
      await expectInside(page, '#help');
      await check('diálogo das teclas');
      await page.locator('#help').getByRole('button', { name: 'Fechar' }).click();
      await expect(page.locator('#help')).toBeHidden();

      await page.goto(partialMap);
      await check('histórico parcial');
      expect(await unexpected(page, problems)).toEqual([]);

      await page.addInitScript(() => {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string) {
          return kind === '2d' ? original.call(this, kind) : null;
        } as typeof original;
      });
      await page.reload();
      await expect(page.locator('#notice')).toContainText('sem WebGL 2');
      await check('sem WebGL');
    });
  });
}

test('on a touch screen the page asks before the map takes the finger', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true });
  const page = await context.newPage();
  const problems = await serveSite(page);
  await page.goto(SITE);
  test.skip(!await page.evaluate(() => matchMedia('(pointer: coarse)').matches), 'este motor não simula ponteiro grosso');
  await expect(page.locator('iframe')).toHaveCSS('pointer-events', 'none');
  await page.locator('.touch').tap();
  await expect(page.locator('iframe')).toHaveCSS('pointer-events', 'auto');
  expect(await audit(page)).toEqual([]);
  expect(await unexpected(page, problems)).toEqual([]);
  await context.close();
});

// A conferência só vale se reprovar página quebrada: cada linha estraga uma cópia da página e diz o defeito esperado.
const BREAKS: [name: string, css: string, problem: RegExp][] = [
  ['wider than the window', '.command { width: 900px }', /^rolagem lateral/],
  ['text over text', '.tour li:nth-child(2) { margin-top: -40px }', /^texto sobreposto: span .*editor\.rs/],
  ['a block over text', '.lead { position: relative; z-index: 1; margin-top: -60px; background: var(--paper) }', /^texto sobreposto: h2/],
  ['cut on the side', '.brand { width: 60px; overflow: hidden }', /^texto cortado: strong\.brand/],
  ['cut at the bottom', '.lead { height: 30px; overflow: hidden }', /^texto cortado: p\.lead .*na altura/],
  ['out of its box', '.tour strong { width: 40px; overflow-wrap: normal }', /^texto fora da caixa: strong/],
  ['small target', '.masthead a { display: block; height: 16px }', /^alvo menor que 24 px: a/],
  ['weak contrast', '.colophon { color: var(--line) }', /^contraste: p/],
];

for (const [name, css, problem] of BREAKS) {
  test(`the audit fails a page with ${name}`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await serveSite(page);
    await page.route('**/demo/zed.html', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
    await page.goto(SITE);
    expect(await audit(page)).toEqual([]);
    await page.addStyleTag({ content: css });
    expect(await audit(page)).toContainEqual(expect.stringMatching(problem));
  });
}

test('the audit fails a broken picture', async ({ page }) => {
  await serveSite(page);
  await page.route('**/media/2-bairro.png', (route) => route.abort());
  await page.goto(SITE);
  expect(await audit(page)).toContainEqual(expect.stringMatching(/^imagem quebrada: .*2-bairro/));
});
