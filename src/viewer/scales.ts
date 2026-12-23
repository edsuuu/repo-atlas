import type { Model } from './model.ts';

export type ColorMode = 'recencia' | 'linguagem';
export type HeatStop = 0 | 1 | 2 | 3 | 4;

const MIN_HEIGHT = 1.5;
const HEIGHT_RANGE = 70;
const HEAT_STOPS = 5;
const MAX_LANGS = 7;
const LOCKFILES = new Set([
  'Cargo.lock', 'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lock',
  'composer.lock', 'go.sum', 'poetry.lock', 'uv.lock', 'Gemfile.lock',
]);

export function isLockfile(name: string): boolean {
  return LOCKFILES.has(name);
}

// Posto médio: valores iguais caem no mesmo quantil, e uma lista toda igual cai no meio.
export function quantileOf(sorted: Float64Array, value: number): number {
  if (sorted.length === 0) {
    return 0.5;
  }
  const before = countWhile(sorted, (item) => item < value);
  const upTo = countWhile(sorted, (item) => item <= value);
  return (before + upTo) / 2 / sorted.length;
}

export function heightOf(commits: number, maxCommits: number): number {
  if (maxCommits <= 0) {
    return MIN_HEIGHT;
  }
  return MIN_HEIGHT + HEIGHT_RANGE * Math.sqrt(Math.min(1, commits / maxCommits));
}

export function heatStop(quantile: number): HeatStop {
  return Math.min(HEAT_STOPS - 1, Math.floor(quantile * HEAT_STOPS)) as HeatStop;
}

export function maxCommits(model: Model): number {
  return model.repoMap.nodes.reduce((max, node) => (node.dir || isLockfile(node.name) ? max : Math.max(max, node.commits)), 0);
}

export function buildingHeights(model: Model): Float32Array {
  const max = maxCommits(model);
  return Float32Array.from(model.repoMap.nodes, (node) => (node.dir ? 0 : heightOf(node.commits, max)));
}

export function recencyStops(model: Model): Uint8Array {
  const { nodes } = model.repoMap;
  const sorted = Float64Array.from(nodes.filter((node) => !node.dir), (node) => node.last).sort();
  return Uint8Array.from(nodes, (node) => (node.dir ? 0 : heatStop(quantileOf(sorted, node.last))));
}

export function topLangs(model: Model): number[] {
  const { nodes, langs } = model.repoMap;
  const lines = new Float64Array(langs.length);
  for (const node of nodes) {
    lines[node.lang] += node.dir ? 0 : node.lines;
  }
  return [...langs.keys()]
    .filter((lang) => lang > 0 && lines[lang] > 0)
    .sort((first, second) => lines[second] - lines[first])
    .slice(0, MAX_LANGS);
}

function countWhile(sorted: Float64Array, matches: (item: number) => boolean): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (matches(sorted[middle])) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
}
