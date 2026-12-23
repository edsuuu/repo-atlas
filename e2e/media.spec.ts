import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, type Page, test } from '@playwright/test';
import { tempFolder } from '../test/fixtures.ts';
import { nextFrames, openMap, runCli } from './helpers.ts';

const zed = process.env.ZED_REPO;
const media = join(import.meta.dirname, '../site/media');

// Grava os prints e o vídeo da página com o produto aberto, só com cliques e teclas. Precisa de ffmpeg no PATH.
test.describe('@midia', () => {
  test.skip(process.env.MIDIA !== '1' || zed === undefined, 'defina MIDIA=1 e ZED_REPO');
  test.describe.configure({ mode: 'serial', timeout: 5 * 60_000 });
  test.use({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });

  let url: string;
  test.beforeAll(() => {
    // --share: sem caminho local, nomes de autores nem ramo na imagem.
    const out = join(tempFolder(), 'zed.html');
    expect(runCli([zed!, '--share', '--no-open', '-o', out])).toMatchObject({ status: 0 });
    url = pathToFileURL(out).href;
    mkdirSync(media, { recursive: true });
  });

  test('six pictures', async ({ page, browser }) => {
    const problems = await openMap(page, url);
    await shoot(page, '1-visao-geral');

    await page.keyboard.press('/');
    await page.keyboard.type('editor.rs');
    await expect(page.getByRole('option').first()).toBeVisible();
    await shoot(page, '3-busca');

    await page.goto('about:blank');
    await page.goto(url);
    await page.keyboard.press('/');
    await page.keyboard.type('editor');
    await page.keyboard.press('Enter');
    await settle(page);
    await shoot(page, '2-bairro');

    await page.locator('#city').focus();
    for (let step = 0; step < 6; step += 1) {
      await page.keyboard.press('-');
      await settle(page);
    }
    // Arrasta a cidade para o meio do quadro.
    await page.mouse.move(960, 640);
    await page.mouse.down();
    await page.mouse.move(640, 440, { steps: 12 });
    await page.mouse.up();
    await page.mouse.move(700, 100);
    await settle(page);
    await shoot(page, '4-dependencias');

    await page.goto('about:blank');
    await page.goto(url);
    await page.getByRole('button', { name: 'Tema escuro' }).click();
    await shoot(page, '6-noite');
    expect(problems).toEqual([]);

    // Janela menor com mais pixels: o índice fica legível na página.
    const close = await browser.newPage({ viewport: { width: 960, height: 600 }, deviceScaleFactor: 1.5, colorScheme: 'light' });
    await openMap(close, url);
    await shoot(close, '5-por-onde-comecar');
    await close.close();
  });

  test('a walk on video', async ({ page }) => {
    const folder = tempFolder();
    const frames: { name: string; at: number }[] = [];
    const session = await page.context().newCDPSession(page);
    session.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      const name = `${String(frames.length).padStart(5, '0')}.jpg`;
      writeFileSync(join(folder, name), Buffer.from(data, 'base64'));
      frames.push({ name, at: metadata.timestamp! });
      session.send('Page.screencastFrameAck', { sessionId }).catch(() => undefined);
    });

    const problems = await openMap(page, url);
    await session.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1440, maxHeight: 900 });
    const started = Date.now();
    await page.waitForTimeout(2500);

    await page.mouse.move(760, 520);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(960, 520, { steps: 50 });
    await page.mouse.up({ button: 'right' });
    await page.waitForTimeout(1200);

    await page.keyboard.press('/');
    await page.keyboard.type('editor.rs', { delay: 130 });
    await page.waitForTimeout(1200);
    await page.keyboard.press('Enter');
    await settle(page);
    await page.waitForTimeout(2500);

    await page.locator('#crumbs').getByRole('button', { name: 'editor', exact: true }).click();
    await settle(page);
    await page.waitForTimeout(2500);
    await page.locator('#city').focus();
    for (let step = 0; step < 5; step += 1) {
      await page.keyboard.press('-');
      await page.waitForTimeout(350);
    }
    await page.waitForTimeout(2000);

    await page.locator('[data-list="out"] [data-path="crates/project"]').click();
    await settle(page);
    await page.waitForTimeout(2500);

    await page.locator('#crumbs button').first().click();
    await settle(page);
    await page.waitForTimeout(1500);
    await page.getByText('Linguagem', { exact: true }).click();
    await page.waitForTimeout(3000);
    const seconds = (Date.now() - started) / 1000;
    await session.send('Page.stopScreencast');
    expect(problems).toEqual([]);

    const end = frames[0].at + seconds;
    const list = frames.map(({ name, at }, index) => `file ${name}\nduration ${Math.max(0.001, (frames[index + 1]?.at ?? end) - at).toFixed(4)}`);
    writeFileSync(join(folder, 'lista.txt'), `${list.join('\n')}\nfile ${frames.at(-1)!.name}\n`);
    const video = join(folder, 'tour.mp4');
    execFileSync('ffmpeg', [
      '-loglevel', 'error', '-f', 'concat', '-i', join(folder, 'lista.txt'), '-r', '30', '-an',
      '-c:v', 'libx264', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', video,
    ]);
    // Copia ao lado e troca de nome: quem conferir a mídia ao mesmo tempo nunca vê o arquivo pela metade.
    copyFileSync(video, join(media, '.tour.mp4'));
    renameSync(join(media, '.tour.mp4'), join(media, 'tour.mp4'));
    console.log(`${frames.length} quadros em ${seconds.toFixed(1)} s`);
    expect(seconds).toBeGreaterThanOrEqual(20);
    expect(seconds).toBeLessThanOrEqual(40);
  });
});

// Espera o voo e a inércia da câmera acabarem.
async function settle(page: Page): Promise<void> {
  const position = () => page.evaluate(() => window.repostroll.city!.camera.position.toArray().map((value) => value.toFixed(1)).join());
  let before = await position();
  for (;;) {
    await page.waitForTimeout(150);
    const now = await position();
    if (now === before) {
      return;
    }
    before = now;
  }
}

async function shoot(page: Page, name: string): Promise<void> {
  await nextFrames(page);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(media, `${name}.png`) });
}
