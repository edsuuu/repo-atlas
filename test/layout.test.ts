import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAtlas } from '../src/atlas.ts';
import { layoutCity } from '../src/viewer/layout.ts';
import { buildModel } from '../src/viewer/model.ts';

function modelOf(files: Record<string, number>) {
  return buildModel(buildAtlas({
    name: 'repo', head: '', branch: '', root: null, editor: 'vscode', since: null, share: false, deps: [],
    files: Object.entries(files).map(([path, lines]) => ({ path, lines, bytes: 0, lang: 'outros', text: null })),
    activity: { commits: 0, partial: false, error: null, authors: [], byPath: new Map() },
  }));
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
  const { nodes } = model.atlas;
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
      assert.ok(Math.abs(box(index).area / node.lines / perLine - 1) < 0.01, model.paths[index]);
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

test('single empty file still fills the city', () => {
  assert.deepEqual([...layoutCity(modelOf({ 'vazio.ts': 0 })).subarray(5, 9)], [-500, -500, 1000, 1000]);
});
