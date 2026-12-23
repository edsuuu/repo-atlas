import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createState, MAX_STOPS, readHash, writeHash } from '../src/viewer/state.ts';
import { modelOf } from './models.ts';

const odd = 'pasta com espaço/a&b #1 + 50%.ts';
const model = modelOf({ [odd]: 1, 'src/x.ts': 1 });

test('the hash round-trips a path with space, ampersand and hash', () => {
  const state = createState(model);
  state.select(model.paths.indexOf(odd));
  state.setColorMode('linguagem');
  const hash = writeHash(state, model);
  assert.match(hash, /^#p=[^#& ]+&c=linguagem$/);
  assert.deepEqual(readHash(hash, model), { selected: model.paths.indexOf(odd), colorMode: 'linguagem', walk: [] });
});

test('an unknown or empty hash selects the root without throwing', () => {
  const root = { selected: 0, colorMode: 'recencia', walk: [] };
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

test('the walk records new places, and going back or up leaves it alone', () => {
  const city = modelOf({ 'a/x.ts': 1, 'a/y.ts': 1, 'b/z.ts': 1, ...Object.fromEntries(Array.from({ length: 10 }, (_item, index) => [`c/${index}.ts`, 1])) });
  const state = createState(city);
  const visit = (path: string) => {
    state.select(city.paths.indexOf(path));
    return state.walk.map((node) => city.paths[node]);
  };
  visit('a/x.ts');
  assert.deepEqual(visit('b/z.ts'), ['a/x.ts', 'b/z.ts']);
  assert.deepEqual(visit('b'), ['a/x.ts', 'b/z.ts'], 'subir não é parada');
  assert.deepEqual(visit(''), ['a/x.ts', 'b/z.ts'], 'a raiz não é parada');
  assert.deepEqual(visit('a/y.ts'), ['a/x.ts', 'b/z.ts', 'a/y.ts'], 'da raiz, continua no fim');
  assert.deepEqual(visit('b/z.ts'), ['a/x.ts', 'b/z.ts', 'a/y.ts'], 'voltar não corta');
  assert.deepEqual(visit('c'), ['a/x.ts', 'b/z.ts', 'c'], 'lugar novo a partir do meio corta o resto');
  for (let index = 0; index < 10; index += 1) {
    visit(`c/${index}.ts`);
  }
  assert.equal(state.walk.length, MAX_STOPS);
  assert.equal(city.paths[state.walk.at(-1)!], 'c/9.ts');
});

test('a link can carry a walk; unknown and repeated stops are dropped', () => {
  const at = (path: string) => model.paths.indexOf(path);
  assert.deepEqual(readHash(`#w=src%2Fx.ts&w=nada&w=&w=src%2Fx.ts&w=${encodeURIComponent(odd)}`, model).walk, [at('src/x.ts'), at(odd)]);
});
