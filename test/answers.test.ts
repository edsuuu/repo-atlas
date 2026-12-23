import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RepoMap } from '../src/repo-map.ts';
import { editorUrl, groupDeps, importers, liveFolders, rankings, topFolders } from '../src/viewer/answers.ts';
import type { Model } from '../src/viewer/model.ts';
import { type FakeFile, modelOf } from './models.ts';

function withEdges(files: Record<string, FakeFile | number>, edges: [string, string][]): Model {
  const model = modelOf(files);
  model.repoMap.edges = edges.map(([from, to]) => [model.paths.indexOf(from), model.paths.indexOf(to)]);
  return model;
}

const names = (model: Model, groups: [number, number][]) => groups.map(([node, count]) => [model.paths[node], count]);

test('groupDeps groups by the nearest branch outside the selection', () => {
  const model = withEdges({ 'a/x': 1, 'a/w': 1, 'b/y': 1, 'b/z': 1, 'c/q': 1 }, [
    ['a/x', 'b/y'], ['a/x', 'b/z'], ['a/w', 'c/q'], ['c/q', 'a/x'], ['a/x', 'a/w'], ['a/x', 'a/x'],
  ]);

  const folder = groupDeps(model, model.paths.indexOf('a'));
  assert.deepEqual(names(model, folder.out), [['b', 2], ['c', 1]]);
  assert.deepEqual(names(model, folder.in), [['c', 1]]);

  const file = groupDeps(model, model.paths.indexOf('a/x'));
  assert.deepEqual(names(model, file.out), [['b', 2], ['a/w', 1]]);
  assert.deepEqual(names(model, file.in), [['c', 1]]);

  assert.deepEqual(groupDeps(model, 0), { out: [], in: [] });
});

test('rankings count distinct importers and skip lockfiles', () => {
  const model = withEdges({
    'a/x.ts': { commits: 2, lines: 5 }, 'a/y.ts': { commits: 1, lines: 9 }, 'b/hub.ts': { commits: 3 }, 'Cargo.lock': { commits: 99, lines: 500 },
  }, [['a/x.ts', 'b/hub.ts'], ['a/y.ts', 'b/hub.ts'], ['a/x.ts', 'a/y.ts'], ['a/x.ts', 'Cargo.lock']]);
  const paths = (nodes: number[]) => nodes.map((node) => model.paths[node]);
  const { hubs, hot, big } = rankings(model);

  assert.deepEqual(paths(hubs), ['b/hub.ts', 'a/y.ts']);
  assert.equal(importers(model)[hubs[0]], 2);
  assert.deepEqual(paths(hot), ['b/hub.ts', 'a/x.ts', 'a/y.ts']);
  assert.deepEqual(paths(big), ['a/y.ts', 'a/x.ts', 'b/hub.ts']);
});

test('rankings stop at ten files and break ties by path', () => {
  const files = Object.fromEntries(Array.from({ length: 12 }, (_item, index) => [`f${String(index).padStart(2, '0')}`, 1]));
  const model = modelOf(files);
  assert.deepEqual(rankings(model).big.map((node) => model.paths[node]), Object.keys(files).slice(0, 10));
  assert.deepEqual(rankings(model).hot, []);
});

test('topFolders lists only folders of the root, biggest first', () => {
  const model = modelOf({ 'a/x': 2, 'b/c/y': 10, 'solto': 99 });
  assert.deepEqual(topFolders(model).map((node) => model.paths[node]), ['b', 'a']);
});

test('liveFolders opens the folder that holds most of the recent work and orders the rest', () => {
  const model = modelOf({
    'crates/a/x': { recent: 5 }, 'crates/b/y': { recent: 9 }, 'crates/c/z': { recent: 0, commits: 99 }, 'docs/d': { recent: 2 }, 'solto': { recent: 3 },
  });
  assert.deepEqual(liveFolders(model).map((node) => model.paths[node]), ['crates/b', 'crates/a', 'docs']);
  assert.deepEqual(liveFolders(modelOf({ 'a/x': 1, 'y': 1 })), []);
});

test('liveFolders keeps the busiest folder when its subfolders do not explain the work', () => {
  const live = (files: Record<string, FakeFile>) => {
    const model = modelOf(files);
    return liveFolders(model).map((node) => model.paths[node]);
  };
  assert.deepEqual(live({ 'src/main.ts': { recent: 30 }, 'src/assets/a': { recent: 1 }, 'docs/g': { recent: 3 } }), ['src', 'docs']);
  // Trabalho espalhado em subpastas pequenas: nenhuma delas passa na frente de docs.
  assert.deepEqual(live({ 'src/a/x': { recent: 2 }, 'src/b/y': { recent: 2 }, 'src/c/z': { recent: 2 }, 'docs/g': { recent: 3 } }), ['src', 'docs']);
  // A pasta de dentro segue a mesma regra.
  assert.deepEqual(live({ 'crates/a/x': { recent: 9 }, 'crates/a/src/y': { recent: 1 }, 'docs/g': { recent: 3 } }), ['crates/a', 'docs']);

  // Os 30 commits foram em arquivos que já não existem: só a contagem da pasta sabe deles.
  const moved = modelOf({ 'src/core/x': { recent: 1 }, 'docs/g': { recent: 1 } });
  moved.repoMap.nodes[0].recent = 31;
  moved.repoMap.nodes[moved.paths.indexOf('src')].recent = 30;
  assert.deepEqual(liveFolders(moved).map((node) => moved.paths[node]), ['src', 'docs']);
});

test('editorUrl links only to a known editor and a known root', () => {
  const repo = (root: string | null, editor = 'vscode') => ({ root, editor }) as RepoMap['repo'];
  assert.equal(editorUrl(repo(null), 'a/x.ts'), null);
  assert.equal(editorUrl(repo('/tmp/repo', 'javascript'), 'a/x.ts'), null);
  assert.equal(editorUrl(repo('/tmp/meu repo'), 'a/x#1?.ts'), 'vscode://file/tmp/meu%20repo/a/x%231%3F.ts');
  assert.equal(editorUrl(repo('/tmp/repo', 'zed'), 'x.ts'), 'zed://file/tmp/repo/x.ts');
  assert.equal(editorUrl(repo('C:\\code\\repo', 'cursor'), 'x.ts'), 'cursor://file/C:/code/repo/x.ts');
});
