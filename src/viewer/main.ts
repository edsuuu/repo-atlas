import type { Atlas } from '../atlas.ts';
import { createCity } from './city.ts';
import { layoutCity } from './layout.ts';
import { buildModel, type Model } from './model.ts';

declare global {
  interface Window {
    repoAtlas: { model: Model; stats: { instances: number; frameMs: number[] } };
  }
}

const atlas: Atlas = JSON.parse(document.querySelector('#atlas')!.textContent!);
const model = buildModel(atlas);
const files = atlas.nodes.filter((node) => !node.dir).length;
const format = (value: number) => value.toLocaleString('pt-BR');

document.title = `${atlas.repo.name} · repo-atlas`;
document.querySelector('#title')!.textContent = atlas.repo.name;
document.querySelector('#summary')!.textContent =
  `arquivos: ${format(files)} · linhas: ${format(atlas.nodes[0].lines)} · commits: ${format(atlas.repo.commits)}`;

const notices: string[] = [];
if (atlas.repo.partial) {
  notices.push('Histórico parcial');
}

window.repoAtlas = { model, stats: { instances: 0, frameMs: [] } };
try {
  const { instances, frameMs } = createCity(document.querySelector<HTMLCanvasElement>('#city')!, model, layoutCity(model));
  window.repoAtlas.stats = { instances, frameMs };
} catch (error) {
  console.error(error);
  notices.push('Não foi possível desenhar o mapa: este navegador está sem WebGL 2');
}
document.querySelector('#notice')!.textContent = notices.join(' · ');
