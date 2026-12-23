import type { RepoMap } from '../repo-map.ts';

export type Model = { repoMap: RepoMap; paths: string[]; end: Int32Array; children: number[][] };

export function buildModel(repoMap: RepoMap): Model {
  const { nodes } = repoMap;
  const paths: string[] = [];
  const children: number[][] = nodes.map(() => []);
  const end = Int32Array.from(nodes.keys());

  nodes.forEach((node, index) => {
    if (node.parent === -1) {
      paths.push('');
      return;
    }
    const parentPath = paths[node.parent];
    paths.push(parentPath === '' ? node.name : `${parentPath}/${node.name}`);
    children[node.parent].push(index);
  });
  for (let index = nodes.length - 1; index > 0; index -= 1) {
    const { parent } = nodes[index];
    end[parent] = Math.max(end[parent], end[index]);
  }
  return { repoMap, paths, end, children };
}

// Nome igual, depois começo do nome, meio do nome e por fim o caminho. No empate: mais commits, caminho mais curto, ordem de caminho.
export function search(model: Model, query: string, limit = 20): number[] {
  const wanted = query.trim().toLowerCase();
  if (wanted === '') {
    return [];
  }
  const { nodes } = model.repoMap;
  const found: { node: number; rank: number }[] = [];
  for (let node = 1; node < nodes.length; node += 1) {
    const name = nodes[node].name.toLowerCase();
    if (name === wanted) {
      found.push({ node, rank: 0 });
    } else if (name.startsWith(wanted)) {
      found.push({ node, rank: 1 });
    } else if (name.includes(wanted)) {
      found.push({ node, rank: 2 });
    } else if (model.paths[node].toLowerCase().includes(wanted)) {
      found.push({ node, rank: 3 });
    }
  }
  const byPath = (first: number, second: number) => model.paths[first].length - model.paths[second].length || (model.paths[first] < model.paths[second] ? -1 : 1);
  found.sort((first, second) => first.rank - second.rank || nodes[second.node].commits - nodes[first.node].commits || byPath(first.node, second.node));
  return found.slice(0, limit).map(({ node }) => node);
}
