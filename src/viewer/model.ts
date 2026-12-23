import type { Atlas } from '../atlas.ts';

export type Model = { atlas: Atlas; paths: string[]; end: Int32Array; children: number[][] };

export function buildModel(atlas: Atlas): Model {
  const { nodes } = atlas;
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
  return { atlas, paths, end, children };
}
