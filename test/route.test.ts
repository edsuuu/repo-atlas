import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cellOf, layoutCity, RECT_SIZE } from '../src/viewer/layout.ts';
import type { Model } from '../src/viewer/model.ts';
import { doorOf, findRoute, type Point } from '../src/viewer/route.ts';
import { modelOf } from './models.ts';

const model = modelOf({
  'a/x.ts': 300, 'a/y.ts': 120, 'a/b/z.ts': 40, 'a/b/w.ts': 10, 'a/b/q.ts': 25, 'c/k.ts': 500, 'c/l.ts': 77, 'c/d/e/f.ts': 60, 'c/d/e/g.ts': 30, 'm.ts': 9,
});
const rects = layoutCity(model);
const at = (path: string) => model.paths.indexOf(path);

// Um trecho atravessa um prédio quando algum ponto dele cai dentro, longe da parede.
function crossesBuilding(points: Point[], city: Model, boxes: Float32Array): boolean {
  return points.slice(1).some(([x, z], index) => {
    const [fromX, fromZ] = points[index];
    return Array.from({ length: 50 }, (_item, step) => step / 49).some((along) => city.repoMap.nodes.some((node, building) => {
      if (node.dir) {
        return false;
      }
      const [left, top, width, depth] = boxes.subarray(building * RECT_SIZE);
      const pointX = fromX + (x - fromX) * along;
      const pointZ = fromZ + (z - fromZ) * along;
      return pointX > left + 0.1 && pointX < left + width - 0.1 && pointZ > top + 0.1 && pointZ < top + depth - 0.1;
    }));
  });
}

test('the route goes door to door along the streets, never through a building', () => {
  for (const from of model.paths.keys()) {
    for (const to of model.paths.keys()) {
      if (from === 0 || to === 0 || from === to) {
        continue;
      }
      const points = findRoute(model, rects, from, to);
      const name = `${model.paths[from]} -> ${model.paths[to]}`;
      assert.deepEqual(points[0], doorOf(model, rects, from), name);
      assert.deepEqual(points.at(-1), doorOf(model, rects, to), name);
      assert.ok(points.slice(1).every(([x, z], index) => Math.abs(x - points[index][0]) < 0.02 || Math.abs(z - points[index][1]) < 0.02), `${name} anda na diagonal`);
      assert.equal(crossesBuilding(points, model, rects), false, name);
    }
  }
});

test('the street around a folder is its cell before the inset', () => {
  const [x, z, width, depth] = cellOf(model, rects, at('a'));
  const [plateX, plateZ, plateWidth, plateDepth] = rects.subarray(at('a') * RECT_SIZE);
  assert.ok(x < plateX && z < plateZ && width > plateWidth && depth > plateDepth);
  const cells = model.children[0].map((child) => cellOf(model, rects, child));
  const area = cells.reduce((sum, [, , cellWidth, cellDepth]) => sum + cellWidth * cellDepth, 0);
  assert.ok(Math.abs(area / 1_000_000 - 1) < 1e-4, `as quadras cobrem a cidade: ${area}`);
});

test('a folder too crowded to search gets a straight line', () => {
  const crowd = modelOf(Object.fromEntries(Array.from({ length: 2000 }, (_item, index) => [`f${index}.ts`, 1])));
  assert.equal(findRoute(crowd, layoutCity(crowd), 1, 2000).length, 2);
});
