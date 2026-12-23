import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutCity } from '../src/viewer/layout.ts';
import type { Model } from '../src/viewer/model.ts';
import { modelOf } from './models.ts';

function rectOf(model: Model, rects: Float32Array, path: string): number[] {
  const node = model.paths.indexOf(path);
  assert.notEqual(node, -1, path);
  return [...rects.subarray(node * 5, node * 5 + 5)];
}

const model = modelOf({ 'a/x.ts': 300, 'a/y.ts': 120, 'a/b/z.ts': 40, 'a/b/w.ts': 10, 'c/k.ts': 500, 'c/l.ts': 77, 'm.ts': 9, 'vazio.ts': 0 });

test('buildModel indexes paths, children and the last descendant', () => {
  const folder = model.paths.indexOf('a');
  assert.equal(model.paths[0], '');
  assert.ok(model.paths.includes('a/b/z.ts'));
  assert.equal(model.end[0], model.paths.length - 1);
  model.paths.forEach((path, node) => {
    assert.equal(node >= folder && node <= model.end[folder], path === 'a' || path.startsWith('a/'), path);
  });
  assert.deepEqual(model.children[folder].map((child) => model.paths[child]).sort(), ['a/b', 'a/x.ts', 'a/y.ts']);
});

test('layoutCity gives area proportional to lines', () => {
  const rects = layoutCity(model);
  const { nodes } = model.repoMap;
  const box = (node: number) => {
    const [x, z, width, depth] = rects.subarray(node * 5, node * 5 + 4);
    return { x, z, right: x + width, bottom: z + depth, area: width * depth };
  };
  assert.deepEqual([...rects.subarray(0, 4)], [-500, -500, 1000, 1000]);
  assert.ok(rects.every(Number.isFinite));

  const perLine = box(model.paths.indexOf('c/k.ts')).area / 500;
  nodes.forEach((node, index) => {
    assert.ok(box(index).area > 0, model.paths[index]);
    if (!node.dir && node.lines > 0) {
      assert.ok(Math.abs(box(index).area / node.lines / perLine - 1) < 0.03, model.paths[index]);
    }
  });

  const slack = 0.01;
  model.children.forEach((children, parent) => {
    for (const child of children) {
      const inner = box(child);
      const outer = box(parent);
      assert.ok(inner.x >= outer.x - slack && inner.z >= outer.z - slack && inner.right <= outer.right + slack && inner.bottom <= outer.bottom + slack);
      for (const sibling of children) {
        const other = box(sibling);
        const apart = inner.right <= other.x + slack || other.right <= inner.x + slack || inner.bottom <= other.z + slack || other.bottom <= inner.z + slack;
        assert.ok(sibling === child || apart, `${model.paths[child]} cruza ${model.paths[sibling]}`);
      }
    }
  });
});

test('single-file repo fills the city', () => {
  const single = modelOf({ 'vazio.ts': 0 });
  assert.deepEqual(rectOf(single, layoutCity(single), 'vazio.ts'), [-500, -500, 1000, 1000, 0]);
});

test('zero-line file still has area', () => {
  const [, , width, depth] = rectOf(model, layoutCity(model), 'vazio.ts');
  assert.ok(width > 0 && depth > 0);
});

test('single-child folder chains share one rect', () => {
  const chain = modelOf({ 'a/b/c/f.ts': 10, 'a/b/c/g.ts': 10, 'z/h.ts': 10 });
  const rects = layoutCity(chain);
  assert.deepEqual(rectOf(chain, rects, 'a/b'), rectOf(chain, rects, 'a'));
  assert.deepEqual(rectOf(chain, rects, 'a/b/c'), rectOf(chain, rects, 'a'));
  assert.notDeepEqual(rectOf(chain, rects, 'a/b/c/f.ts'), rectOf(chain, rects, 'a'));
});

test('top-level streets are wider than inner streets', () => {
  const twins = modelOf({ 'a/x/1.ts': 100, 'a/y/1.ts': 100, 'b/x/1.ts': 100, 'b/y/1.ts': 100 });
  const rects = layoutCity(twins);
  const street = (first: string, second: string) => {
    const [x, z, width, depth] = rectOf(twins, rects, first);
    const [otherX, otherZ, otherWidth, otherDepth] = rectOf(twins, rects, second);
    return Math.max(otherX - x - width, x - otherX - otherWidth, otherZ - z - depth, z - otherZ - otherDepth);
  };
  assert.ok(street('a/x', 'a/y') > 0);
  assert.ok(street('a', 'b') > street('a/x', 'a/y') * 1.5);
});

// Limite de tempo depende da carga da máquina e fica fora do `npm run check` comum. 1 s aguenta a carga e reprova um layout quadrático.
test('@escala 100k nodes lay out under 1 s', { skip: process.env.ESCALA !== '1' && 'defina ESCALA=1' }, () => {
  const files: Record<string, number> = {};
  for (let index = 0; index < 100_000; index += 1) {
    files[`d${index % 40}/s${index % 1000}/f${index}.ts`] = (index * 7919) % 900;
  }
  const big = modelOf(files);
  layoutCity(big);
  // A melhor de cinco: com a máquina carregada uma medida só conta a espera pelo processador, não o layout.
  const times = Array.from({ length: 5 }, () => {
    const start = performance.now();
    layoutCity(big);
    return performance.now() - start;
  });
  assert.ok(Math.min(...times) < 1000, `${Math.min(...times)} ms`);
});
