import type { RepoMap } from '../repo-map.ts';
import type { Model } from './model.ts';
import { isLockfile } from './scales.ts';

export type Grouped = [node: number, count: number][];

const TOP = 10;

// Cada ligação que sai ou entra na seleção conta no ramo do outro lado que é filho do ancestral comum mais próximo.
export function groupDeps(model: Model, node: number): { out: Grouped; in: Grouped } {
  const { nodes, edges } = model.repoMap;
  const contains = (folder: number, other: number) => other >= folder && other <= model.end[folder];
  const groupOf = (target: number) => {
    let group = target;
    while (!contains(nodes[group].parent, node)) {
      group = nodes[group].parent;
    }
    return group;
  };
  const out = new Map<number, number>();
  const into = new Map<number, number>();
  for (const [from, to] of edges) {
    const isFromInside = contains(node, from);
    if (isFromInside === contains(node, to)) {
      continue;
    }
    const counts = isFromInside ? out : into;
    const group = groupOf(isFromInside ? to : from);
    counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  return { out: largestFirst(model, out), in: largestFirst(model, into) };
}

// Quantos arquivos diferentes importam cada arquivo. As arestas do mapa já não têm repetição.
export function importers(model: Model): Uint32Array {
  const counts = new Uint32Array(model.repoMap.nodes.length);
  for (const [from, to] of model.repoMap.edges) {
    if (from !== to) {
      counts[to] += 1;
    }
  }
  return counts;
}

export function rankings(model: Model): { hubs: number[]; hot: number[]; big: number[] } {
  const { nodes } = model.repoMap;
  const files = [...nodes.keys()].filter((node) => !nodes[node].dir && !isLockfile(nodes[node].name));
  const used = importers(model);
  const top = (valueOf: (node: number) => number) =>
    largestFirst(model, new Map(files.filter((node) => valueOf(node) > 0).map((node) => [node, valueOf(node)]))).slice(0, TOP).map(([node]) => node);
  return { hubs: top((node) => used[node]), hot: top((node) => nodes[node].commits), big: top((node) => nodes[node].lines) };
}

export function topFolders(model: Model): number[] {
  const { nodes } = model.repoMap;
  return model.children[0].filter((node) => nodes[node].dir).sort((first, second) => nodes[second].lines - nodes[first].lines);
}

// Uma pasta com mais da metade do trabalho recente não responde nada ("crates"): entram as filhas no lugar dela.
// Só vale se uma filha continuar em primeiro e explicar mais que o trabalho fora das filhas. Senão a pasta mais viva sumiria da lista.
export function liveFolders(model: Model): number[] {
  const { nodes } = model.repoMap;
  const subfolders = (node: number) => byRecent(model.children[node].filter((child) => nodes[child].dir && nodes[child].recent > 0));
  const byRecent = (folders: number[]) => largestFirst(model, new Map(folders.map((node) => [node, nodes[node].recent]))).map(([node]) => node);
  const total = (list: number[]) => list.reduce((sum, node) => sum + nodes[node].recent, 0);
  // Um commit pode tocar vários arquivos, e arquivo apagado só aparece na contagem da pasta: vale a maior das duas estimativas.
  const outside = (folder: number, inside: number[]) =>
    Math.max(total(model.children[folder].filter((child) => !nodes[child].dir)), nodes[folder].recent - total(inside));

  let folders = subfolders(0);
  while (folders.length > 0 && nodes[folders[0]].recent * 2 > nodes[0].recent) {
    const [busiest, ...others] = folders;
    const inside = subfolders(busiest);
    if (inside.length === 0 || nodes[inside[0]].recent < Math.max(outside(busiest, inside), total(others.slice(0, 1)))) {
      break;
    }
    folders = byRecent([...inside, ...others]);
  }
  return folders.slice(0, TOP);
}

// O esquema do link vem só da lista: o mapa é dado, e um "javascript:" nele não pode virar link.
export function editorUrl(repo: RepoMap['repo'], path: string): string | null {
  if (repo.root === null || !['vscode', 'zed', 'cursor'].includes(repo.editor)) {
    return null;
  }
  const full = `${repo.root.replaceAll('\\', '/')}/${path}`.replace(/^\/+/, '');
  return `${repo.editor}://file/${encodeURI(full).replaceAll('#', '%23').replaceAll('?', '%3F')}`;
}

function largestFirst(model: Model, counts: Map<number, number>): Grouped {
  return [...counts].sort((first, second) => second[1] - first[1] || (model.paths[first[0]] < model.paths[second[0]] ? -1 : 1));
}
