import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createState, readHash, writeHash } from '../src/viewer/state.ts';
import { modelOf } from './models.ts';

const odd = 'pasta com espaço/a&b #1 + 50%.ts';
const model = modelOf({ [odd]: 1, 'src/x.ts': 1 });

test('the hash round-trips a path with space, ampersand and hash', () => {
  const state = createState(model);
  state.select(model.paths.indexOf(odd));
  state.setColorMode('linguagem');
  const hash = writeHash(state, model);
  assert.match(hash, /^#p=[^#& ]+&c=linguagem$/);
  assert.deepEqual(readHash(hash, model), { selected: model.paths.indexOf(odd), colorMode: 'linguagem' });
});

test('an unknown or empty hash selects the root without throwing', () => {
  const root = { selected: 0, colorMode: 'recencia' };
  for (const hash of ['', '#', '#p=nao/existe.ts', '#p=%E0%A4%A&c=nada', '#outra-coisa']) {
    assert.deepEqual(readHash(hash, model), root);
  }
});

test('select tells each listener once, and only when something changes', () => {
  const state = createState(model);
  let calls = 0;
  state.subscribe(() => {
    calls += 1;
  });
  state.select(1);
  assert.equal(calls, 1);
  state.select(1);
  state.select(-1);
  state.select(999);
  assert.equal(calls, 1);
  assert.equal(state.selected, 1);
  state.setColorMode('linguagem');
  assert.equal(calls, 2);
});
