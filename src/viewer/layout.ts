import type { Model } from './model.ts';

export const CITY_SIDE = 1000;
export const RECT_SIZE = 5;

type Box = { x: number; z: number; width: number; depth: number };

export function layoutCity(model: Model): Float32Array {
  const { nodes } = model.atlas;
  const rects = new Float32Array(nodes.length * RECT_SIZE);
  const weights = new Float64Array(nodes.length);
  for (let node = nodes.length - 1; node >= 0; node -= 1) {
    if (!nodes[node].dir) {
      weights[node] = Math.max(1, nodes[node].lines);
    }
    if (node > 0) {
      weights[nodes[node].parent] += weights[node];
    }
  }

  const boxes: Box[] = new Array(nodes.length);
  boxes[0] = { x: -CITY_SIDE / 2, z: -CITY_SIDE / 2, width: CITY_SIDE, depth: CITY_SIDE };
  for (let node = 0; node < nodes.length; node += 1) {
    const { x, z, width, depth } = boxes[node];
    rects.set([x, z, width, depth, 0], node * RECT_SIZE);
    const ordered = model.children[node].toSorted((first, second) => weights[second] - weights[first]);
    splitBox(ordered, weights, boxes[node], boxes);
  }
  return rects;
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
