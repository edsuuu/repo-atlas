import { expect, type Page, test } from '@playwright/test';
import { type FixtureCommit, makeRepo } from '../test/fixtures.ts';
import { crossings, makeMap, nextFrames, openMap, visibleLabels } from './helpers.ts';

const zed = process.env.ZED_REPO;
const EDITOR = 'crates/editor/src/editor.rs';
const hostile = '<img src=x onerror=alert(1)>.js';
const commits: FixtureCommit[] = [
  { author: 'Ana', date: '2024-01-01T10:00:00Z', files: { 'a/x.ts': '1\n2\n3\n', 'a/b/y.ts': '1\n', 'c/x.ts': '1\n', [hostile]: '1\n' } },
  { author: 'Bia', date: '2024-02-01T10:00:00Z', files: { 'a/x.ts': '1\n' } },
];

function selectedPath(page: Page): Promise<string> {
  return page.evaluate(() => window.repostroll.model.paths[window.repostroll.state.selected]);
}

function pose(page: Page) {
  return page.evaluate(() => {
    const { camera, controls } = window.repostroll.city!;
    const { x, y, z } = camera.position;
    const { x: targetX, z: targetZ } = controls.target;
    return { x, y, z, targetX, targetZ, distance: camera.position.distanceTo(controls.target), azimuth: controls.getAzimuthalAngle() };
  });
}

// Espera o voo e a inércia acabarem: duas leituras iguais com 100 ms entre elas.
async function settled(page: Page) {
  let before = await pose(page);
  for (;;) {
    await page.waitForTimeout(100);
    const now = await pose(page);
    if (Math.hypot(now.x - before.x, now.y - before.y, now.z - before.z) < 0.01) {
      return now;
    }
    before = now;
  }
}

function isAimedAt(page: Page, path: string): Promise<boolean> {
  return page.evaluate((wanted) => {
    const { city, model, rects } = window.repostroll;
    const [x, z, width, depth] = rects.subarray(model.paths.indexOf(wanted) * 5);
    return Math.hypot(city!.controls.target.x - x - width / 2, city!.controls.target.z - z - depth / 2) < 0.5;
  }, path);
}

// Ponto da tela em que o clique acerta um prédio (ou uma placa de pasta), varrendo o canvas.
function findPoint(page: Page, kind: 'file' | 'folder') {
  return page.evaluate((wanted) => {
    const { city, model } = window.repostroll;
    const { left, top, width, height } = document.querySelector('#city')!.getBoundingClientRect();
    const covers = [document.querySelector('#legend')!.getBoundingClientRect()];
    for (let row = 0.45; row < 0.9; row += 0.02) {
      for (let column = 0.3; column < 0.8; column += 0.013) {
        const x = left + width * column;
        const y = top + height * row;
        const node = city!.pick(x, y);
        const isCovered = covers.some((cover) => x >= cover.left && x <= cover.right && y >= cover.top && y <= cover.bottom);
        if (node > 0 && !isCovered && model.repoMap.nodes[node].dir === (wanted === 'folder')) {
          return { x, y, path: model.paths[node] };
        }
      }
    }
    throw new Error(`nenhum ponto de ${wanted}`);
  }, kind);
}

async function searchFor(page: Page, query: string): Promise<void> {
  await page.keyboard.press('/');
  await page.keyboard.type(query);
  await page.keyboard.press('Enter');
}

// Anda pela árvore com a seta até a linha com este nome, dentro do nível pedido.
async function arrowTo(page: Page, name: string, level: number): Promise<void> {
  const row = page.locator(`#tree [aria-level="${level}"]:focus`).filter({ hasText: new RegExp(`^${name.replaceAll('.', '\\.')}$`) });
  for (let step = 0; step < 1000 && await row.count() === 0; step += 1) {
    await page.keyboard.press('ArrowDown');
  }
  await expect(row).toBeFocused();
}

test('the search says when nothing matches and follows the arrows', async ({ page }) => {
  const problems = await openMap(page, makeMap(makeRepo(commits)));
  await page.keyboard.press('/');
  await expect(page.locator('#search')).toBeFocused();
  await page.keyboard.type('nada-disso');
  await expect(page.locator('#results-status')).toHaveText('Nenhum arquivo ou pasta com esse nome');
  await expect(page.locator('#results')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('#search')).toHaveValue('');

  await page.keyboard.type('x.ts');
  await expect(page.getByRole('option')).toHaveText([/^a\/x\.ts2$/, /^c\/x\.ts1$/]);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  expect(await selectedPath(page)).toBe('c/x.ts');
  await expect(page.locator('#city')).toBeFocused();
  await expect(page.locator('#results')).toBeHidden();

  await searchFor(page, 'onerror');
  expect(await selectedPath(page)).toBe(hostile);
  await expect(page.locator('#crumbs [aria-current]')).toHaveText(hostile);
  await expect(page.locator('img')).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('the search list stays inside the window at every width', async ({ page }) => {
  await openMap(page, makeMap(makeRepo(commits)));
  // Nome curto e nome que quebra o cabeçalho: o campo muda de lugar conforme a linha em que cai.
  for (const name of ['zed', 'um-repositorio-com-nome-bem-comprido-de-verdade-mesmo']) {
    await page.locator('#title').evaluate((title, text) => {
      title.textContent = text;
    }, name);
    for (const width of [320, 375, 540, 640, 700, 768, 899, 900, 1024, 1200, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const [query, shown] of [['x.ts', '#results'], ['nada-disso', '#results-status']]) {
        await page.locator('#search').fill(query);
        const box = (await page.locator(shown).boundingBox())!;
        expect.soft(box.x, `${name} ${width}px ${shown} left`).toBeGreaterThanOrEqual(0);
        expect.soft(box.x + box.width, `${name} ${width}px ${shown} right`).toBeLessThanOrEqual(width);
      }
    }
  }
});

test('the tree opens, closes and selects with the keyboard', async ({ page }) => {
  await openMap(page, makeMap(makeRepo(commits)));
  const rows = page.getByRole('treeitem');
  await expect(rows).toHaveText(['a', 'c', hostile]);
  await rows.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(rows).toHaveText(['a', 'b', 'x.ts', 'c', hostile]);
  await page.keyboard.press('ArrowRight');
  await expect(rows.nth(1)).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(rows.first()).toBeFocused();
  await page.keyboard.press('End');
  await expect(rows.last()).toBeFocused();
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowLeft');
  await expect(rows).toHaveText(['a', 'c', hostile]);
  await page.keyboard.press('Enter');
  expect(await selectedPath(page)).toBe('a');
  await expect(page.locator('#tree [aria-selected="true"]')).toHaveText('a');
  await expect(page.locator('#tree [tabindex="0"]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  expect(await selectedPath(page)).toBe('');
});

test('the list of keys opens with ? and Esc closes it without moving the selection', async ({ page }) => {
  await openMap(page, `${makeMap(makeRepo(commits))}#p=a%2Fx.ts`);
  await page.keyboard.press('?');
  await expect(page.locator('#help')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#help')).toBeHidden();
  expect(await selectedPath(page)).toBe('a/x.ts');
  await page.getByRole('button', { name: 'Teclas' }).click();
  await page.getByRole('button', { name: 'Fechar' }).click();
  await expect(page.locator('#help')).toBeHidden();
});

test('an address with an unknown path opens at the root', async ({ page }) => {
  const problems = await openMap(page, `${makeMap(makeRepo(commits))}#p=nao%2Fexiste&c=linguagem`);
  expect(await selectedPath(page)).toBe('');
  await expect(page.getByRole('radio', { name: 'Linguagem' })).toBeChecked();
  expect(problems).toEqual([]);
});

test('on a narrow screen the tree opens on demand and gets out of the way', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openMap(page, makeMap(makeRepo(commits)));
  const toggle = page.getByRole('button', { name: 'Árvore' });
  await expect(page.locator('#sidebar')).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await page.getByRole('treeitem', { name: 'a', exact: true }).click();
  await expect(page.locator('#sidebar')).toBeVisible();
  await page.getByRole('treeitem', { name: 'x.ts' }).click();
  await expect(page.locator('#sidebar')).toBeHidden();
  expect(await selectedPath(page)).toBe('a/x.ts');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});

test('without WebGL the tree, the search and the address still work', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await openMap(page, makeMap(makeRepo(commits)));
  await page.getByRole('treeitem', { name: 'c', exact: true }).click();
  await page.getByRole('treeitem', { name: 'x.ts' }).click();
  expect(await selectedPath(page)).toBe('c/x.ts');
  await searchFor(page, 'y.ts');
  await expect(page).toHaveURL(/#p=a%2Fb%2Fy\.ts&c=recencia$/);
  await expect(page.locator('#facts')).toContainText('1 linha · 1 commit');
});

test.describe('@zed', () => {
  test.skip(zed === undefined, 'defina ZED_REPO');
  test.use({ viewport: { width: 1440, height: 900 } });

  let url: string;
  test.beforeAll(() => {
    url = makeMap(zed!);
  });

  test('7a: the mouse drags, zooms and turns', async ({ page }) => {
    const problems = await openMap(page, url);
    const start = await pose(page);
    await page.mouse.move(800, 500);
    await page.mouse.down();
    await page.mouse.move(950, 560, { steps: 8 });
    await page.mouse.up();
    const dragged = await settled(page);
    expect(Math.hypot(dragged.targetX - start.targetX, dragged.targetZ - start.targetZ)).toBeGreaterThan(20);
    expect(dragged.azimuth).toBeCloseTo(start.azimuth, 3);
    expect(await selectedPath(page)).toBe('');

    await page.mouse.wheel(0, -600);
    const zoomed = await settled(page);
    expect(zoomed.distance).toBeLessThan(dragged.distance * 0.95);

    await page.mouse.down({ button: 'right' });
    await page.mouse.move(1150, 560, { steps: 8 });
    await page.mouse.up({ button: 'right' });
    const turned = await settled(page);
    expect(Math.abs(turned.azimuth - zoomed.azimuth)).toBeGreaterThan(0.2);
    expect(problems).toEqual([]);
  });

  test('7b: WASD and arrows walk, Q and E turn, + and - zoom', async ({ page }) => {
    await openMap(page, url);
    await page.locator('#city').focus();
    const press = async (key: string) => {
      const before = await settled(page);
      await page.keyboard.press(key);
      const after = await settled(page);
      return { x: after.targetX - before.targetX, z: after.targetZ - before.targetZ, turn: after.azimuth - before.azimuth, zoom: after.distance / before.distance };
    };
    for (const [key, x, z] of [['w', 0, -1], ['ArrowUp', 0, -1], ['s', 0, 1], ['ArrowDown', 0, 1], ['a', -1, 0], ['ArrowLeft', -1, 0], ['d', 1, 0], ['ArrowRight', 1, 0]] as const) {
      const moved = await press(key);
      // Somar zero troca -0 por 0, que o toBe distingue.
      expect(Math.sign(Math.round(moved.x)) + 0, key).toBe(x);
      expect(Math.sign(Math.round(moved.z)) + 0, key).toBe(z);
    }
    expect((await press('q')).turn).toBeLessThan(-0.2);
    expect((await press('e')).turn).toBeGreaterThan(0.2);
    expect((await press('+')).zoom).toBeLessThan(0.9);
    expect((await press('-')).zoom).toBeGreaterThan(1.1);

    await page.keyboard.press('/');
    const before = await settled(page);
    await page.keyboard.type('wasd');
    expect(await settled(page)).toEqual(before);
  });

  test('7c: click selects, double click and Enter frame, Esc goes up', async ({ page }) => {
    await openMap(page, url);
    const folder = await findPoint(page, 'folder');
    await page.mouse.click(folder.x, folder.y);
    expect(await selectedPath(page)).toBe(folder.path);

    const file = await findPoint(page, 'file');
    const home = await settled(page);
    await page.mouse.click(file.x, file.y);
    expect(await selectedPath(page)).toBe(file.path);
    await expect(page.locator('#facts')).toContainText(/linhas? · .+ commits?/);
    expect((await settled(page)).distance).toBeCloseTo(home.distance, 1);

    await page.mouse.dblclick(file.x, file.y);
    await settled(page);
    expect(await selectedPath(page)).toBe(file.path);
    expect(await isAimedAt(page, file.path)).toBe(true);

    await page.keyboard.press('Escape');
    const parent = file.path.slice(0, file.path.lastIndexOf('/'));
    expect(await selectedPath(page)).toBe(parent);
    await page.keyboard.press('Enter');
    await settled(page);
    expect(await isAimedAt(page, parent)).toBe(true);
  });

  test('7d: / then editor.rs then Enter reaches the file within 2 s', async ({ page }) => {
    await openMap(page, url);
    const start = Date.now();
    await searchFor(page, 'editor.rs');
    expect(await selectedPath(page)).toBe(EDITOR);
    await expect.poll(() => isAimedAt(page, EDITOR), { intervals: [50] }).toBe(true);
    const elapsed = Date.now() - start;
    console.log(`busca até o arquivo: ${elapsed} ms`);
    expect(elapsed).toBeLessThanOrEqual(2000);
  });

  test('7e: the path shows as breadcrumbs that can be clicked', async ({ page }) => {
    await openMap(page, url);
    await searchFor(page, 'editor.rs');
    const crumbs = page.locator('#crumbs button');
    await expect(crumbs).toHaveText([/.+/, 'crates', 'editor', 'src', 'editor.rs']);
    await expect(crumbs.last()).toHaveAttribute('aria-current', 'location');
    await crumbs.nth(2).click();
    expect(await selectedPath(page)).toBe('crates/editor');
    await expect(crumbs).toHaveCount(3);
    await settled(page);
    expect(await isAimedAt(page, 'crates/editor')).toBe(true);
  });

  test('7f: reloading keeps the selection and the color mode', async ({ page }) => {
    const problems = await openMap(page, url);
    await searchFor(page, 'editor.rs');
    await page.getByText('Linguagem', { exact: true }).click();
    await expect(page).toHaveURL(/#p=crates%2Feditor%2Fsrc%2Feditor\.rs&c=linguagem$/);
    await page.reload();
    await nextFrames(page);
    expect(await selectedPath(page)).toBe(EDITOR);
    await expect(page.getByRole('radio', { name: 'Linguagem' })).toBeChecked();
    await expect(page.locator('#legend li').first()).toContainText('Rust');
    await expect(page.locator('#tree [aria-selected="true"]')).toHaveText('editor.rs');
    expect(await isAimedAt(page, EDITOR)).toBe(true);
    expect(problems).toEqual([]);
  });

  test('7g: the marker shows on a low building hidden behind tall ones', async ({ page }) => {
    await openMap(page, url);
    const spot = await page.evaluate(() => {
      const { city, model, rects, state } = window.repostroll;
      const { camera, controls } = city!;
      // Olhar quase rasante, para os vizinhos altos taparem os baixos.
      camera.position.set(controls.target.x, 90, controls.target.z + 900);
      controls.update();
      camera.updateMatrixWorld();
      const { left, top, width, height } = document.querySelector('#city')!.getBoundingClientRect();
      const screen = (x: number, y: number, z: number) => {
        const point = city!.pinHead.clone().set(x, y, z).project(camera);
        return { x: left + (point.x + 1) * width / 2, y: top + (1 - point.y) * height / 2 };
      };
      for (let node = 1; node < model.repoMap.nodes.length; node += 1) {
        const file = model.repoMap.nodes[node];
        if (file.dir || file.commits > 2) {
          continue;
        }
        const [x, z, sizeX, sizeZ, ground] = rects.subarray(node * 5);
        const roof = screen(x + sizeX / 2, ground + 3, z + sizeZ / 2);
        const front = city!.pick(roof.x, roof.y);
        if (front > 0 && front !== node && !model.repoMap.nodes[front].dir && model.repoMap.nodes[front].commits > 100) {
          state.select(node);
          const head = screen(x + sizeX / 2, ground + 125, z + sizeZ / 2);
          if (head.x > left && head.x < left + width && head.y > top && head.y < top + height) {
            return head;
          }
        }
      }
      throw new Error('nenhum prédio baixo escondido');
    });
    await nextFrames(page);
    const clip = { x: spot.x - 6, y: spot.y - 6, width: 12, height: 12 };
    const marked = await page.screenshot({ clip });
    await page.evaluate(() => window.repostroll.state.select(0));
    await nextFrames(page);
    expect(marked.equals(await page.screenshot({ clip }))).toBe(false);
  });

  test('the tree alone reaches editor.rs with the keyboard', async ({ page }) => {
    await openMap(page, url);
    const current = page.locator('#tree [tabindex="0"]');
    for (let step = 0; step < 20 && !await current.evaluate((row) => row === document.activeElement); step += 1) {
      await page.keyboard.press('Tab');
    }
    await expect(current).toBeFocused();
    await expect(current).toHaveCSS('outline-style', 'solid');
    for (const [name, level] of [['crates', 1], ['editor', 2], ['src', 3]] as const) {
      await arrowTo(page, name, level);
      await page.keyboard.press('ArrowRight');
    }
    await arrowTo(page, 'editor.rs', 4);
    await page.keyboard.press('Enter');
    expect(await selectedPath(page)).toBe(EDITOR);
    await settled(page);
    expect(await isAimedAt(page, EDITOR)).toBe(true);
    await expect(page.locator('#tree [aria-selected="true"]')).toBeFocused();
  });

  for (const reducedMotion of ['reduce', 'no-preference'] as const) {
    test(`with motion ${reducedMotion} Enter ${reducedMotion === 'reduce' ? 'jumps' : 'flies'} to the selection`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion });
      await openMap(page, url);
      await page.evaluate((path) => window.repostroll.state.select(window.repostroll.model.paths.indexOf(path)), EDITOR);
      await page.locator('#city').focus();
      const start = await settled(page);
      await page.evaluate(() => {
        document.querySelector('#city')!.addEventListener('keydown', () => requestAnimationFrame(() => {
          document.body.dataset.nextFrame = JSON.stringify(window.repostroll.city!.camera.position.toArray());
        }), { once: true });
      });
      await page.keyboard.press('Enter');
      const end = await settled(page);
      const nextFrame: number[] = JSON.parse((await page.locator('body').getAttribute('data-next-frame'))!);
      const left = Math.hypot(nextFrame[0] - end.x, nextFrame[1] - end.y, nextFrame[2] - end.z);
      const total = Math.hypot(start.x - end.x, start.y - end.y, start.z - end.z);
      expect(total).toBeGreaterThan(100);
      if (reducedMotion === 'reduce') {
        expect(left).toBeLessThan(0.01);
      } else {
        expect(left).toBeGreaterThan(total / 2);
      }
    });
  }

  test('framing crates/editor names its files without crossings', async ({ page }) => {
    await openMap(page, url);
    await searchFor(page, 'editor');
    expect(await selectedPath(page)).toBe('crates/editor');
    await settled(page);
    const files = await visibleLabels(page, '.place[data-kind="arquivo"]:not([hidden])');
    expect(files.length).toBeGreaterThanOrEqual(5);
    expect(crossings(await visibleLabels(page))).toEqual([]);
  });

  test('hovering a building shows its path and numbers, but not while the camera moves', async ({ page }) => {
    await openMap(page, url);
    await settled(page);
    const file = await findPoint(page, 'file');
    await page.mouse.move(file.x, file.y);
    const tip = page.locator('#tip');
    await expect(tip).toContainText(file.path);
    await expect(tip).toContainText(/commits?/);
    await page.mouse.down();
    await page.mouse.move(file.x + 120, file.y + 40, { steps: 5 });
    await expect(tip).toBeHidden();
    await page.mouse.up();
  });
});
