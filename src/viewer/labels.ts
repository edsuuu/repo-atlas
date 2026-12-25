import { type PerspectiveCamera, Vector4 } from 'three';
import { isMerged, RECT_SIZE } from './layout.ts';
import type { Model } from './model.ts';

type Point = { x: number; y: number };
type Label = { element: HTMLElement; width: number; height: number };
type Candidate = { node: number; width: number; area: number };

const MIN_WIDTH = 48;
// O nome pode passar um pouco do bairro, por cima da rua: quem impede nome sobre nome é a conferência de encosto.
const OVERHANG = 1.2;
const DETAIL_WIDTH = 360;
const GAP = 4;
const TIP_GAP = 14;

const labels = new Map<number, Label>();
const clip = new Vector4();

// Desce a árvore só pelas pastas grandes na tela. Quem tem mais área escolhe o lugar primeiro; quem não cabe fica sem nome.
export function updateLabels(container: HTMLElement, model: Model, rects: Float32Array, camera: PerspectiveCamera, heights: Float32Array): void {
  const view = { width: container.clientWidth, height: container.clientHeight };
  const project = (x: number, y: number, z: number): Point | null => {
    clip.set(x, y, z, 1).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
    return clip.w <= 0 ? null : { x: (clip.x / clip.w + 1) * view.width / 2, y: (1 - clip.y / clip.w) * view.height / 2 };
  };

  const taken = coversOf(container);
  const visible = new Set<number>();
  for (const { node, width } of findCandidates(model, rects, view, project)) {
    const label = labels.get(node) ?? createLabel(container, model, node);
    if (label.width > width * OVERHANG) {
      continue;
    }
    for (const anchor of anchorsOf(model, rects, heights, node, project)) {
      const box = new DOMRect(Math.round(anchor.x - label.width / 2), Math.round(anchor.y - label.height / 2), label.width, label.height);
      const fits = box.left >= 0 && box.top >= 0 && box.right <= view.width && box.bottom <= view.height;
      if (fits && !taken.some((other) => overlaps(box, other))) {
        taken.push(box);
        visible.add(node);
        label.element.style.transform = `translate(${box.x}px, ${box.y}px)`;
        break;
      }
    }
  }
  for (const [node, { element }] of labels) {
    element.hidden = !visible.has(node);
  }
}

export function describeNode(model: Model, node: number): string {
  const { lines, commits, last } = model.repoMap.nodes[node];
  const count = (value: number, one: string, many: string) => `${value.toLocaleString('pt-BR')} ${value === 1 ? one : many}`;
  const changed = last === 0 ? 'sem data' : `alterado em ${new Date(last * 1000).toLocaleDateString('pt-BR')}`;
  return `${count(lines, 'linha', 'linhas')} · ${count(commits, 'commit', 'commits')} · ${changed}`;
}

// Nome comprido quebra depois de barra, sublinhado ou hífen, e não no meio da palavra.
export function breakable(name: string): Node[] {
  return name.split(/(?<=[/_-])/).flatMap((part) => [document.createTextNode(part), document.createElement('wbr')]);
}

// A dica fica ao lado do ponteiro e vira para o outro lado quando sairia do mapa.
export function showTip(tip: HTMLElement, model: Model, node: number, x: number, y: number): void {
  const details = document.createElement('small');
  details.textContent = describeNode(model, node);
  tip.replaceChildren(...breakable(model.paths[node]), details);
  tip.hidden = false;
  const { clientWidth, clientHeight } = tip.parentElement!;
  const left = x + TIP_GAP + tip.offsetWidth > clientWidth ? x - TIP_GAP - tip.offsetWidth : x + TIP_GAP;
  const top = y + TIP_GAP + tip.offsetHeight > clientHeight ? y - TIP_GAP - tip.offsetHeight : y + TIP_GAP;
  tip.style.transform = `translate(${Math.max(0, left)}px, ${Math.max(0, top)}px)`;
}

function coversOf(container: HTMLElement): DOMRect[] {
  const origin = container.getBoundingClientRect();
  return [...container.parentElement!.querySelectorAll('.legend, .walk:not([hidden]), .stop:not([hidden])')].map((cover) => {
    const { left, top, width, height } = cover.getBoundingClientRect();
    return new DOMRect(left - origin.left, top - origin.top, width, height);
  });
}

function findCandidates(
  model: Model, rects: Float32Array, view: { width: number; height: number }, project: (x: number, y: number, z: number) => Point | null,
): Candidate[] {
  const candidates: Candidate[] = [];
  const queue = [...model.children[0]];
  while (queue.length > 0) {
    const node = queue.pop()!;
    const [x, z, width, depth, ground] = rects.subarray(node * RECT_SIZE, (node + 1) * RECT_SIZE);
    const corners = [project(x, ground, z), project(x + width, ground, z), project(x, ground, z + depth), project(x + width, ground, z + depth)];
    const points = corners.filter((corner) => corner !== null);
    const left = Math.min(...points.map((point) => point.x));
    const right = Math.max(...points.map((point) => point.x));
    const isWhole = points.length === corners.length;
    const isOutside = right < 0 || left > view.width || points.every((point) => point.y < 0) || points.every((point) => point.y > view.height);
    const screenWidth = isWhole ? right - left : Infinity;
    if (points.length === 0 || screenWidth < MIN_WIDTH || (isWhole && isOutside)) {
      continue;
    }
    if (!isMerged(model, node)) {
      candidates.push({ node, width: screenWidth, area: width * depth });
    }
    if (screenWidth >= DETAIL_WIDTH) {
      for (const child of model.children[node]) {
        queue.push(child);
      }
    }
  }
  return candidates.sort((first, second) => second.area - first.area || first.node - second.node);
}

// Arquivo leva o nome no telhado. Bairro leva na borda da frente, sobre a rua, e só depois no meio e nas outras bordas.
function anchorsOf(
  model: Model, rects: Float32Array, heights: Float32Array, node: number, project: (x: number, y: number, z: number) => Point | null,
): Point[] {
  const [x, z, width, depth, ground] = rects.subarray(node * RECT_SIZE, (node + 1) * RECT_SIZE);
  const middle = project(x + width / 2, ground + heights[node], z + depth / 2);
  if (!model.repoMap.nodes[node].dir) {
    return middle === null ? [] : [middle];
  }
  const edges = [
    project(x + width / 2, ground, z), project(x + width / 2, ground, z + depth),
    project(x, ground, z + depth / 2), project(x + width, ground, z + depth / 2),
  ].filter((edge) => edge !== null).sort((first, second) => second.y - first.y);
  return [edges[0], middle, ...edges.slice(1)].filter((anchor) => anchor !== undefined && anchor !== null);
}

function createLabel(container: HTMLElement, model: Model, node: number): Label {
  const { nodes } = model.repoMap;
  const { name, dir, parent } = nodes[node];
  const isDeepFolder = dir && parent > 0 && nodes[parent].parent > 0;
  const element = document.createElement('div');
  element.className = 'place';
  element.dataset.kind = dir ? (parent === 0 ? 'regiao' : 'bairro') : 'arquivo';
  element.textContent = isDeepFolder ? `${nodes[parent].name}/${name}` : name;
  container.append(element);
  const label = { element, width: element.offsetWidth, height: element.offsetHeight };
  labels.set(node, label);
  return label;
}

function overlaps(first: DOMRect, second: DOMRect): boolean {
  return first.left < second.right + GAP && second.left < first.right + GAP && first.top < second.bottom + GAP && second.top < first.bottom + GAP;
}
