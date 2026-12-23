import assert from 'node:assert/strict';
import { test } from 'node:test';
import { search } from '../src/viewer/model.ts';
import { modelOf } from './models.ts';

const model = modelOf({
  'crates/x/src/editor.rs': { commits: 10 },
  'crates/editor/src/editor.rs': { commits: 2710 },
  'crates/editor/src/editor_tests.rs': { commits: 900 },
  'crates/editor/src/my_editor.rs': { commits: 5000 },
  'b/mod.rs': { commits: 1 },
  'a/mod.rs': { commits: 1 },
  'a/deeper/mod.rs': { commits: 1 },
});
const paths = (query: string, limit?: number) => search(model, query, limit).map((node) => model.paths[node]);

test('search ranks exact basename and activity first', () => {
  assert.deepEqual(paths('editor.rs').slice(0, 3), ['crates/editor/src/editor.rs', 'crates/x/src/editor.rs', 'crates/editor/src/my_editor.rs']);
});

test('search ranks a name that starts with the query above one that only contains it, then the path', () => {
  const found = paths('editor');
  assert.equal(found[0], 'crates/editor');
  assert.ok(found.indexOf('crates/editor/src/editor_tests.rs') < found.indexOf('crates/editor/src/my_editor.rs'));
  assert.deepEqual(paths('editor/src').slice(0, 2), ['crates/editor/src/my_editor.rs', 'crates/editor/src/editor.rs']);
});

test('same names with the same activity come out shortest path first, then by path', () => {
  assert.deepEqual(paths('mod.rs'), ['a/mod.rs', 'b/mod.rs', 'a/deeper/mod.rs']);
});

test('search ignores case and surrounding spaces, and an empty query finds nothing', () => {
  assert.equal(paths('  EDITOR.RS ')[0], 'crates/editor/src/editor.rs');
  assert.deepEqual(paths(''), []);
  assert.deepEqual(paths('   '), []);
  assert.deepEqual(paths('nada-disso'), []);
  assert.equal(paths('rs', 2).length, 2);
});
