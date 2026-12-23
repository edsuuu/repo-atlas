import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Activity, type BuildInput, buildAtlas, type ScannedFile } from '../src/atlas.ts';

const file = (path: string, lines: number, lang = 'TypeScript'): ScannedFile => ({ path, lines, bytes: lines * 10, lang, text: null });
const activity: Activity = {
  commits: 9, recentSince: 20, partial: false, error: null, authors: ['Ana', 'Bia', 'Caio', 'Davi'],
  byPath: new Map([
    ['', { commits: 9, recent: 9, last: 50, authors: new Map([[0, 1], [1, 4], [2, 2], [3, 2]]) }],
    ['src', { commits: 3, recent: 3, last: 40, authors: new Map([[1, 3]]) }],
    ['src/a.ts', { commits: 2, recent: 2, last: 30, authors: new Map([[1, 2]]) }],
    ['apagado.ts', { commits: 1, recent: 1, last: 10, authors: new Map([[0, 1]]) }],
  ]),
};
const input: BuildInput = {
  name: 'repo', head: 'abc', branch: 'ramo-da-ana', root: '/casa/repo', editor: 'vscode', since: null, share: false,
  files: [file('z.txt', 1, 'outros'), file('src/a.ts', 10), file('src/dir/b.rs', 5, 'Rust'), file('__proto__/c.ts', 2)],
  activity, deps: [['src/a.ts', 'src/dir/b.rs'], ['src/a.ts', 'nao/existe.ts']],
};

test('buildAtlas keeps parents before children and sums lines', () => {
  const atlas = buildAtlas(input);
  const { nodes } = atlas;
  assert.equal(nodes[0].parent, -1);
  assert.ok(nodes.every((node, index) => node.parent < index));
  assert.equal(nodes.filter((node) => !node.dir).length, input.files.length);
  assert.equal(nodes[0].lines, 18);
  assert.equal(nodes[0].bytes, 180);
  assert.equal(nodes.find((node) => node.name === 'src')?.lines, 15);
  assert.deepEqual(nodes.map((node) => node.name), ['repo', 'src', 'dir', 'b.rs', 'a.ts', '__proto__', 'c.ts', 'z.txt']);
  assert.equal(atlas.langs[0], 'outros');
  assert.equal(atlas.langs[nodes[3].lang], 'Rust');
  assert.deepEqual(atlas.edges, [[4, 3]]);
});

test('buildAtlas copies activity and keeps the three top authors', () => {
  const { nodes, repo } = buildAtlas(input);
  assert.equal(repo.commits, 9);
  assert.deepEqual([nodes[0].commits, nodes[0].last], [9, 50]);
  assert.deepEqual([repo.recentSince, nodes[0].recent], [20, 9]);
  assert.deepEqual(nodes[0].authors, [[1, 4], [2, 2], [3, 2]]);
  assert.deepEqual([nodes[7].commits, nodes[7].last, nodes[7].authors], [0, 0, []]);
});

test('share removes path, authors and branch', () => {
  const atlas = buildAtlas({ ...input, share: true });
  assert.equal(atlas.repo.root, null);
  assert.equal(atlas.repo.branch, '');
  assert.deepEqual(atlas.authors, []);
  assert.ok(atlas.nodes.every((node) => node.authors.length === 0));
  assert.equal(atlas.nodes[0].commits, 9);
  assert.doesNotMatch(JSON.stringify(atlas), /casa|ramo-da-ana|Bia/);
});
