import type { Atlas } from '../atlas.ts';
import { type City, createCity } from './city.ts';
import { updateLabels } from './labels.ts';
import { layoutCity } from './layout.ts';
import { buildModel, type Model } from './model.ts';
import { buildingHeights, type ColorMode } from './scales.ts';
import { renderLegend } from './ui/legend.ts';

type Theme = 'papel' | 'noite';
type Stats = { instances: number; frameMs: number[]; heightRange: [min: number, max: number] };

declare global {
  interface Window {
    repoAtlas: { model: Model; rects: Float32Array; city: City | null; stats: Stats };
  }
}

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const format = (value: number) => value.toLocaleString('pt-BR');

const atlas: Atlas = JSON.parse(find('#atlas').textContent!);
const model = buildModel(atlas);
const rects = layoutCity(model);
const heights = buildingHeights(model);
const fileHeights = heights.filter((_height, node) => !atlas.nodes[node].dir);
const legend = find<HTMLDetailsElement>('#legend');
const legendBody = find('#legend .cartouche-body');
const themeButton = find('#theme');
const systemNight = matchMedia('(prefers-color-scheme: dark)');

document.title = `${atlas.repo.name} · repo-atlas`;
find('#title').textContent = atlas.repo.name;
find('#summary').textContent = `arquivos: ${format(fileHeights.length)} · linhas: ${format(atlas.nodes[0].lines)} · commits: ${format(atlas.repo.commits)}`;
legend.open = matchMedia('(min-width: 900px)').matches;

const notices: string[] = [];
if (atlas.repo.partial) {
  notices.push('Histórico parcial');
}

const heightRange = fileHeights.reduce<[number, number]>(([min, max], height) => [Math.min(min, height), Math.max(max, height)], [Infinity, 0]);
window.repoAtlas = { model, rects, city: null, stats: { instances: 0, frameMs: [], heightRange } };

let theme: Theme = 'papel';
applyTheme(systemNight.matches ? 'noite' : 'papel');
applyColorMode('recencia');
try {
  const labels = find('#labels');
  const city = createCity(find<HTMLCanvasElement>('#city'), model, rects, heights, (camera) => updateLabels(labels, model, rects, camera, heights));
  window.repoAtlas.city = city;
  window.repoAtlas.stats.instances = city.instances;
  window.repoAtlas.stats.frameMs = city.frameMs;
} catch (error) {
  console.error(error);
  notices.push('Não foi possível desenhar o mapa: este navegador está sem WebGL 2');
  legend.hidden = true;
  find('#color').hidden = true;
}
find('#notice').textContent = notices.join(' · ');

systemNight.addEventListener('change', () => applyTheme(systemNight.matches ? 'noite' : 'papel'));
legend.addEventListener('toggle', () => window.repoAtlas.city?.requestRender());
themeButton.addEventListener('click', () => applyTheme(theme === 'papel' ? 'noite' : 'papel'));
find('#color').addEventListener('change', (event) => applyColorMode((event.target as HTMLInputElement).value as ColorMode));

function applyTheme(next: Theme): void {
  theme = next;
  document.documentElement.dataset.theme = next;
  themeButton.textContent = next === 'papel' ? 'Tema escuro' : 'Tema claro';
  window.repoAtlas.city?.repaint();
}

function applyColorMode(mode: ColorMode): void {
  renderLegend(legendBody, model, mode);
  window.repoAtlas.city?.setColorMode(mode);
}
