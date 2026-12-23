import type { Model } from './model.ts';

export const CITY_SIDE = 1000;
export const RECT_SIZE = 5;
export const GROUND_STEP = 1;

const TOP_STREET = 18;
const MIN_STREET = 1;
const MAX_INSET = 0.08;
const PASSES = 3;

type Box = { x: number; z: number; width: number; depth: number };

// A rua come área da pasta. Cada passada devolve essa área no peso, para a área do prédio continuar valendo linhas.
export function layoutCity(model: Model): Float32Array {
  const { nodes } = model.repoMap;
  const streetCost = new Float64Array(nodes.length).fill(1);
  let rects: Float32Array = new Float32Array();
  for (let pass = 0; pass < PASSES; pass += 1) {
    rects = placeNodes(model, weigh(model, streetCost), streetCost);
  }
  return rects;
}

// Pasta que é a única filha da pasta de cima ocupa o mesmo bairro. A raiz não conta: ela é a cidade.
export function isMerged(model: Model, node: number): boolean {
  const { dir, parent } = model.repoMap.nodes[node];
  return dir && parent > 0 && model.children[parent].length === 1;
}

// Chão da pasta com a metade da rua que cabe a ela: desfaz o recuo do insetBox. As quadras vizinhas se encostam no meio da rua.
export function cellOf(model: Model, rects: Float32Array, node: number): [x: number, z: number, width: number, depth: number] {
  const [x, z, width, depth, ground] = rects.subarray(node * RECT_SIZE, (node + 1) * RECT_SIZE);
  if (node === 0 || !model.repoMap.nodes[node].dir || isMerged(model, node)) {
    return [x, z, width, depth];
  }
  const inset = Math.min(streetOf(ground / GROUND_STEP) / 2, (Math.min(width, depth) * MAX_INSET) / (1 - MAX_INSET * 2));
  return [x - inset, z - inset, width + inset * 2, depth + inset * 2];
}

function weigh(model: Model, streetCost: Float64Array): Float64Array {
  const { nodes } = model.repoMap;
  const weights = new Float64Array(nodes.length);
  for (let node = nodes.length - 1; node >= 0; node -= 1) {
    weights[node] = nodes[node].dir ? weights[node] * streetCost[node] : Math.max(1, nodes[node].lines);
    if (node > 0) {
      weights[nodes[node].parent] += weights[node];
    }
  }
  return weights;
}

function placeNodes(model: Model, weights: Float64Array, streetCost: Float64Array): Float32Array {
  const { nodes } = model.repoMap;
  const rects = new Float32Array(nodes.length * RECT_SIZE);
  const levels = new Uint16Array(nodes.length);
  const boxes: Box[] = new Array(nodes.length);
  boxes[0] = { x: -CITY_SIDE / 2, z: -CITY_SIDE / 2, width: CITY_SIDE, depth: CITY_SIDE };

  for (let node = 0; node < nodes.length; node += 1) {
    const { dir, parent } = nodes[node];
    if (node > 0) {
      levels[node] = levels[parent];
    }
    if (dir && node > 0 && !isMerged(model, node)) {
      levels[node] += 1;
      const cell = boxes[node];
      const plate = insetBox(cell, levels[node]);
      streetCost[node] = (cell.width * cell.depth) / (plate.width * plate.depth);
      boxes[node] = plate;
    }
    const { x, z, width, depth } = boxes[node];
    rects.set([x, z, width, depth, levels[node] * GROUND_STEP], node * RECT_SIZE);
    const ordered = model.children[node].toSorted((first, second) => weights[second] - weights[first]);
    splitBox(ordered, weights, boxes[node], boxes);
  }
  return rects;
}

function streetOf(level: number): number {
  return Math.max(MIN_STREET, TOP_STREET / 2 ** (level - 1));
}

function insetBox(cell: Box, level: number): Box {
  const inset = Math.min(streetOf(level) / 2, Math.min(cell.width, cell.depth) * MAX_INSET);
  return { x: cell.x + inset, z: cell.z + inset, width: cell.width - inset * 2, depth: cell.depth - inset * 2 };
}

function splitBox(ordered: number[], weights: Float64Array, box: Box, boxes: Box[]): void {
  let { x, z, width, depth } = box;
  let weightLeft = 0;
  for (const node of ordered) {
    weightLeft += weights[node];
  }

  let start = 0;
  while (start < ordered.length) {
    const side = Math.min(width, depth);
    const areaPerWeight = (width * depth) / weightLeft;
    let rowWeight = weights[ordered[start]];
    let rowEnd = start + 1;
    let worst = worstRatio(rowWeight, rowWeight, rowWeight, areaPerWeight, side);
    while (rowEnd < ordered.length) {
      const nextWeight = rowWeight + weights[ordered[rowEnd]];
      const nextWorst = worstRatio(weights[ordered[start]], weights[ordered[rowEnd]], nextWeight, areaPerWeight, side);
      if (nextWorst > worst) {
        break;
      }
      worst = nextWorst;
      rowWeight = nextWeight;
      rowEnd += 1;
    }

    const isLastRow = rowEnd === ordered.length;
    const thickness = isLastRow ? Math.max(width, depth) : (rowWeight * areaPerWeight) / side;
    let offset = 0;
    for (const node of ordered.slice(start, rowEnd)) {
      const length = (side * weights[node]) / rowWeight;
      boxes[node] = width >= depth
        ? { x, z: z + offset, width: thickness, depth: length }
        : { x: x + offset, z, width: length, depth: thickness };
      offset += length;
    }
    if (width >= depth) {
      x += thickness;
      width -= thickness;
    } else {
      z += thickness;
      depth -= thickness;
    }
    weightLeft -= rowWeight;
    start = rowEnd;
  }
}

function worstRatio(largest: number, smallest: number, rowWeight: number, areaPerWeight: number, side: number): number {
  const rowArea = rowWeight * areaPerWeight;
  return Math.max((side * side * largest * areaPerWeight) / rowArea ** 2, rowArea ** 2 / (side * side * smallest * areaPerWeight));
}
