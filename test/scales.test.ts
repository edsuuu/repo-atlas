import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildingHeights, heatStop, heightOf, isLockfile, quantileOf, recencyStops, topLangs } from '../src/viewer/scales.ts';
import { modelOf } from './models.ts';

test('heightOf grows with the square root and never leaves its range', () => {
  assert.equal(heightOf(0, 100), 1.5);
  assert.equal(heightOf(25, 100), 36.5);
  assert.equal(heightOf(100, 100), 71.5);
  assert.equal(heightOf(500, 100), 71.5);
});

test('heightOf without any activity is the minimum, not NaN', () => {
  assert.equal(heightOf(0, 0), 1.5);
  assert.equal(heightOf(9, 0), 1.5);
});

test('quantileOf gives equal values the same mid rank', () => {
  const sorted = Float64Array.from([1, 2, 2, 2, 9]);
  assert.equal(quantileOf(sorted, 2), 0.5);
  assert.equal(quantileOf(sorted, 1), 0.1);
  assert.equal(quantileOf(sorted, 9), 0.9);
  assert.equal(quantileOf(Float64Array.from([0, 0, 0]), 0), 0.5);
  assert.equal(quantileOf(Float64Array.from([7]), 7), 0.5);
  assert.equal(quantileOf(new Float64Array(), 7), 0.5);
});

test('heatStop covers the five bands', () => {
  assert.deepEqual([0, 0.19, 0.2, 0.5, 0.7, 0.8, 1].map(heatStop), [0, 0, 1, 2, 3, 4, 4]);
});

test('isLockfile knows lock files by name', () => {
  assert.ok(isLockfile('Cargo.lock'));
  assert.ok(isLockfile('go.sum'));
  assert.equal(isLockfile('lock.rs'), false);
});

test('lock files do not set the height scale', () => {
  const model = modelOf({ 'Cargo.lock': { commits: 900 }, 'hot.rs': { commits: 100 }, 'cold.rs': { commits: 0 } });
  const heights = buildingHeights(model);
  assert.deepEqual(['Cargo.lock', 'hot.rs', 'cold.rs'].map((path) => heights[model.paths.indexOf(path)]), [71.5, 71.5, 1.5]);
});

test('only lock files with activity leave every building at the minimum height', () => {
  const heights = buildingHeights(modelOf({ 'Cargo.lock': { commits: 900 }, 'cold.rs': 1 }));
  assert.deepEqual([...heights], [0, 1.5, 1.5]);
});

test('a map without history stays in the middle band', () => {
  const model = modelOf({ 'a.rs': 1, 'b.rs': 1, 'c.rs': 1 });
  assert.deepEqual([...recencyStops(model)].slice(1), [2, 2, 2]);
});

test('topLangs ranks up to seven known languages by lines', () => {
  const model = modelOf(Object.fromEntries(
    ['outros', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((lang, index) => [`f${index}`, { lang, lines: lang === 'outros' ? 999 : index }]),
  ));
  assert.deepEqual(topLangs(model).map((lang) => model.repoMap.langs[lang]), ['H', 'G', 'F', 'E', 'D', 'C', 'B']);
});
