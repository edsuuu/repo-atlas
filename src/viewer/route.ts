import { cellOf, isMerged, RECT_SIZE } from './layout.ts';
import type { Model } from './model.ts';

export type Point = [x: number, z: number];
type Segment = [from: Point, to: Point];
type Corner = { point: Point; next: { corner: number; along: 0 | 1; length: number }[] };

// ponytail: a busca olha todas as esquinas a cada passo. Pasta com mais quadras que isto vira linha reta; com uma fila de prioridade o limite sobe.
const MAX_BLOCKS = 1500;
const SAME_PLACE = 0.01;
// Virar custa, para o caminho seguir pela rua em vez de serrilhar entre quadras de mesmo comprimento.
const TURN_COST = 12;

// A porta fica no meio da frente, na calçada, onde também vai o nome do bairro.
export function doorOf(model: Model, rects: Float32Array, node: number): Point {
  const [x, z, width, depth] = cellOf(model, rects, node);
  return [x + width / 2, z + depth];
}

// De porta a porta pelas ruas. As ruas são os lados das quadras das pastas que separam os dois lugares.
export function findRoute(model: Model, rects: Float32Array, from: number, to: number): Point[] {
  const start = doorOf(model, rects, from);
  const end = doorOf(model, rects, to);
  const folders = foldersBetween(model, from, to);
  if (folders.reduce((sum, folder) => sum + model.children[folder].length, 0) > MAX_BLOCKS) {
    return [start, end];
  }
  const segments = [[start, start], [end, end], ...folders.flatMap((folder, depth) => streetsIn(model, rects, folder, depth > 0))] as Segment[];
  const corners = joinStreets(segments);
  const route = walk(corners, 0, corners.findIndex(({ point }) => isSame(point, end)));
  return route.length === 0 ? [start, end] : [start, ...route.slice(1, -1), end];
}

function isSame(first: Point, second: Point): boolean {
  return Math.abs(first[0] - second[0]) < SAME_PLACE && Math.abs(first[1] - second[1]) < SAME_PLACE;
}

// Sobe dos dois lados até a pasta que contém os dois. Ela vem primeiro.
function foldersBetween(model: Model, from: number, to: number): number[] {
  const { nodes } = model.repoMap;
  const chainOf = (node: number) => {
    const chain: number[] = [];
    for (let folder = nodes[node].parent; folder >= 0; folder = nodes[folder].parent) {
      chain.unshift(folder);
    }
    return chain;
  };
  const first = chainOf(from);
  const second = chainOf(to);
  const shared = first.filter((folder, depth) => folder === second[depth]);
  return [shared.at(-1)!, ...first.slice(shared.length), ...second.slice(shared.length)];
}

function streetsIn(model: Model, rects: Float32Array, folder: number, isInside: boolean): Segment[] {
  const streets: Segment[] = [];
  const [plateX, plateZ, plateWidth, plateDepth] = rects.subarray(folder * RECT_SIZE, (folder + 1) * RECT_SIZE);
  const [x, z, width, depth] = cellOf(model, rects, folder);
  // Da pasta de fora não se sai. Pasta fundida com a de cima não tem calçada própria.
  const hasExit = isInside && !isMerged(model, folder);
  for (const child of model.children[folder]) {
    const [left, top, childWidth, childDepth] = cellOf(model, rects, child);
    const right = left + childWidth;
    const bottom = top + childDepth;
    const corners: Point[] = [[left, top], [right, top], [right, bottom], [left, bottom]];
    corners.forEach((corner, side) => streets.push([corner, corners[(side + 1) % 4]]));
    if (!hasExit) {
      continue;
    }
    // Rua de dentro que chega na borda do chão da pasta continua até a rua de fora.
    for (const [cornerX, cornerZ] of corners) {
      for (const [plateSide, cellSide] of [[plateX, x], [plateX + plateWidth, x + width]]) {
        if (Math.abs(cornerX - plateSide) < SAME_PLACE) {
          streets.push([[cornerX, cornerZ], [cellSide, cornerZ]]);
        }
      }
      for (const [plateSide, cellSide] of [[plateZ, z], [plateZ + plateDepth, z + depth]]) {
        if (Math.abs(cornerZ - plateSide) < SAME_PLACE) {
          streets.push([[cornerX, cornerZ], [cornerX, cellSide]]);
        }
      }
    }
  }
  return streets;
}

// Corta cada rua nas esquinas que caem nela. Coordenadas quase iguais viram a mesma, porque os retângulos têm erro de arredondamento.
function joinStreets(segments: Segment[]): Corner[] {
  const ends = segments.flat();
  const ranks = [0, 1].map((axis) => rankOf(ends.map((point) => point[axis])));
  const corners: Corner[] = [];
  const byPlace = new Map<string, number>();
  const lines = [new Map<number, Map<number, number>>(), new Map<number, Map<number, number>>()];
  for (const point of ends) {
    const place = [ranks[0].get(point[0])!, ranks[1].get(point[1])!];
    const key = place.join();
    if (!byPlace.has(key)) {
      byPlace.set(key, corners.length);
      for (const axis of [0, 1]) {
        const line = lines[axis].get(place[axis]) ?? new Map<number, number>();
        lines[axis].set(place[axis], line.set(place[1 - axis], corners.length));
      }
      corners.push({ point, next: [] });
    }
  }

  const joined = new Set<string>();
  for (const [from, to] of segments) {
    const fixed = ranks[0].get(from[0]) === ranks[0].get(to[0]) ? 0 : 1;
    const along = (1 - fixed) as 0 | 1;
    const [low, high] = [ranks[along].get(from[along])!, ranks[along].get(to[along])!].sort((first, second) => first - second);
    const stops = [...lines[fixed].get(ranks[fixed].get(from[fixed])!)!]
      .filter(([rank]) => rank >= low && rank <= high)
      .sort(([first], [second]) => first - second)
      .map(([, corner]) => corner);
    stops.slice(1).forEach((corner, index) => {
      const before = stops[index];
      const key = `${before},${corner}`;
      if (!joined.has(key)) {
        joined.add(key);
        const length = Math.abs(corners[corner].point[along] - corners[before].point[along]);
        corners[before].next.push({ corner, along, length });
        corners[corner].next.push({ corner: before, along, length });
      }
    });
  }
  return corners;
}

function rankOf(values: number[]): Map<number, number> {
  const ranks = new Map<number, number>();
  let rank = 0;
  let last = -Infinity;
  for (const value of values.toSorted((first, second) => first - second)) {
    if (value - last >= SAME_PLACE) {
      rank += 1;
      last = value;
    }
    ranks.set(value, rank);
  }
  return ranks;
}

// Dijkstra com a direção no estado (esquina * 2 + direção), para cobrar a virada.
function walk(corners: Corner[], from: number, to: number): Point[] {
  const costs = new Float64Array(corners.length * 2).fill(Infinity);
  const previous = new Int32Array(corners.length * 2).fill(-1);
  const open = new Set([from * 2, from * 2 + 1]);
  for (const state of open) {
    costs[state] = 0;
  }
  while (open.size > 0) {
    let state = -1;
    for (const candidate of open) {
      if (state < 0 || costs[candidate] < costs[state]) {
        state = candidate;
      }
    }
    open.delete(state);
    if (state >> 1 === to) {
      const route: Point[] = [];
      for (let step = state; step >= 0; step = previous[step]) {
        route.unshift(corners[step >> 1].point);
      }
      return route;
    }
    for (const { corner, along, length } of corners[state >> 1].next) {
      const cost = costs[state] + length + (along === (state & 1) ? 0 : TURN_COST);
      if (cost < costs[corner * 2 + along]) {
        costs[corner * 2 + along] = cost;
        previous[corner * 2 + along] = state;
        open.add(corner * 2 + along);
      }
    }
  }
  return [];
}
