import type { RepoMap } from '../repo-map.ts';
import { groupDeps } from './answers.ts';
import { type Arcs, createArcs } from './arcs.ts';
import { type CameraRig, createCamera } from './camera.ts';
import { type City, createCity } from './city.ts';
import { showTip, updateLabels } from './labels.ts';
import { layoutCity } from './layout.ts';
import { buildModel, type Model } from './model.ts';
import { buildingHeights, type ColorMode } from './scales.ts';
import { createState, readHash, type State, writeHash } from './state.ts';
import { createTrail, type Trail } from './trail.ts';
import { renderLegend } from './ui/legend.ts';
import { createPanel } from './ui/panel.ts';
import { createTopbar } from './ui/topbar.ts';
import { createTree } from './ui/tree.ts';
import { createWalk } from './ui/walk.ts';

type Theme = 'papel' | 'noite';
type Stats = { instances: number; arcs: number; frameMs: number[]; heightRange: [min: number, max: number] };

declare global {
  interface Window {
    repostroll: { model: Model; rects: Float32Array; city: City | null; state: State; stats: Stats };
  }
}

const CLICK_SLACK = 5;
const STILL_AFTER = 100;

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const format = (value: number) => value.toLocaleString('pt-BR');

const repoMap: RepoMap = JSON.parse(find('#repo-map').textContent!);
const model = buildModel(repoMap);
const rects = layoutCity(model);
const heights = buildingHeights(model);
const fileHeights = heights.filter((_height, node) => !repoMap.nodes[node].dir);
const legend = find<HTMLDetailsElement>('#legend');
const legendBody = find('#legend .cartouche-body');
const themeButton = find('#theme');
const canvas = find<HTMLCanvasElement>('#city');
const searchInput = find<HTMLInputElement>('#search');
const sidebar = find('#sidebar');
const treeButton = find('#tree-toggle');
const help = find<HTMLDialogElement>('#help');
const tip = find('#tip');
// Abaixo desta largura o mapa divide a tela só com o índice: a árvore abre por cima e a cartela começa fechada.
const roomy = matchMedia('(min-width: 1200px)');
const state = createState(model);
const systemNight = matchMedia('(prefers-color-scheme: dark)');

document.title = `${repoMap.repo.name} · repostroll`;
find('#title').textContent = repoMap.repo.name;
find('#summary').textContent = `arquivos: ${format(fileHeights.length)} · linhas: ${format(repoMap.nodes[0].lines)} · commits: ${format(repoMap.nodes[0].commits)}`;

const notices: string[] = [];
if (repoMap.repo.partial) {
  notices.push('Histórico parcial');
}

const heightRange = fileHeights.reduce<[number, number]>(([min, max], height) => [Math.min(min, height), Math.max(max, height)], [Infinity, 0]);
window.repostroll = { model, rects, city: null, state, stats: { instances: 0, arcs: 0, frameMs: [], heightRange } };

let theme: Theme = 'papel';
let rig: CameraRig | null = null;
let shownMode: ColorMode | null = null;
let shownNode = -1;
let arcs: Arcs | null = null;
let trail: Trail | null = null;
applyTheme(systemNight.matches ? 'noite' : 'papel');
// Os painéis entram antes da cena: o tamanho do canvas já sai certo para o primeiro enquadramento.
showSidebar(roomy.matches);
// A cartela só começa aberta quando sobra ao lado dela largura para a cidade inteira.
legend.open = true;
const legendRoom = legend.offsetWidth + legend.offsetLeft * 2;
legend.open = roomy.matches && canvas.clientWidth - legendRoom >= canvas.clientHeight;
const panel = createPanel(find('#panel-body'), model, go);
createTopbar(model, state, go);
createWalk(find('#walk'), model, state, go);
createTree(find('#tree'), model, state, (node) => {
  go(node);
  if (!roomy.matches && !repoMap.nodes[node].dir) {
    showSidebar(false);
    // Sem mapa, o que sobra para ler o arquivo é o painel.
    (rig === null ? find('#panel h2') : canvas).focus();
  }
});
try {
  const labels = find('#labels');
  const city = createCity(canvas, model, rects, heights, legend.open ? legendRoom : 0, (camera) => {
    trail?.placeSigns(camera);
    updateLabels(labels, model, rects, camera, heights);
  });
  rig = createCamera(city, canvas, rects);
  arcs = createArcs(city, model, rects, heights);
  trail = createTrail(city, labels, model, rects);
  bindPointer(city);
  window.repostroll.city = city;
  window.repostroll.stats.instances = city.instances;
  window.repostroll.stats.frameMs = city.frameMs;
} catch (error) {
  console.error(error);
  notices.push('Não foi possível desenhar o mapa: este navegador está sem WebGL 2');
  legend.hidden = true;
  find('#color').hidden = true;
  // Sem mapa o canvas não pode ser uma parada do Tab que não faz nada.
  canvas.removeAttribute('tabindex');
  canvas.setAttribute('aria-hidden', 'true');
}
find('#notice').textContent = notices.join(' · ');
state.subscribe(() => {
  history.replaceState(null, '', writeHash(state, model));
  showState();
});
showState();
restoreHash(false);

systemNight.addEventListener('change', () => applyTheme(systemNight.matches ? 'noite' : 'papel'));
legend.addEventListener('toggle', () => window.repostroll.city?.requestRender());
themeButton.addEventListener('click', () => applyTheme(theme === 'papel' ? 'noite' : 'papel'));
addEventListener('hashchange', () => restoreHash(true));
treeButton.addEventListener('click', () => showSidebar(Boolean(sidebar.hidden)));
find('#help-button').addEventListener('click', () => help.showModal());
document.addEventListener('keydown', handleKey);

function applyTheme(next: Theme): void {
  theme = next;
  document.documentElement.dataset.theme = next;
  themeButton.textContent = next === 'papel' ? 'Tema escuro' : 'Tema claro';
  window.repostroll.city?.repaint();
  arcs?.repaint();
  trail?.repaint();
}

function showState(): void {
  window.repostroll.city?.highlight(state.selected === 0 ? -1 : state.selected);
  if (shownNode !== state.selected) {
    shownNode = state.selected;
    const groups = groupDeps(model, shownNode);
    panel.show(shownNode, groups);
    window.repostroll.stats.arcs = arcs?.show(shownNode, groups) ?? 0;
  }
  trail?.show(state.walk, state.selected);
  if (shownMode !== state.colorMode) {
    shownMode = state.colorMode;
    renderLegend(legendBody, model, shownMode);
    window.repostroll.city?.setColorMode(shownMode);
  }
}

function restoreHash(animate: boolean): void {
  const wanted = readHash(location.hash, model);
  if (wanted.walk.length > 0) {
    state.setWalk(wanted.walk);
  }
  state.setColorMode(wanted.colorMode);
  state.select(wanted.selected);
  if (wanted.selected > 0) {
    rig?.frame(wanted.selected, animate);
  }
}

// Seleciona e leva a câmera até lá: é o caminho da busca, da árvore e das migalhas.
function go(node: number): void {
  state.select(node);
  rig?.frame(node, true);
  if (document.activeElement === searchInput && rig !== null) {
    canvas.focus();
  }
}

function showSidebar(isOpen: boolean): void {
  sidebar.hidden = !isOpen;
  treeButton.setAttribute('aria-expanded', String(isOpen));
}

function handleKey(event: KeyboardEvent): void {
  if (help.open || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.target === searchInput) {
    return;
  }
  if (event.key === 'Escape') {
    state.select(repoMap.nodes[state.selected].parent);
  } else if (event.key === '/') {
    event.preventDefault();
    searchInput.focus();
  } else if (event.key === '?') {
    help.showModal();
  } else if (event.key === 'Enter' && (event.target === canvas || event.target === document.body)) {
    rig?.frame(state.selected, true);
  }
}

// Clique seleciona, duplo clique enquadra e o mouse parado mostra a dica. Arrastar é da câmera.
function bindPointer(city: City): void {
  let pressed: PointerEvent | null = null;
  let hovered: PointerEvent | null = null;
  let movedAt = -Infinity;
  const hideTip = () => {
    hovered = null;
    tip.hidden = true;
  };

  canvas.addEventListener('pointerdown', (event) => {
    canvas.focus({ preventScroll: true });
    pressed = event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey ? event : null;
    hideTip();
  });
  canvas.addEventListener('pointerup', (event) => {
    if (pressed !== null && Math.hypot(event.clientX - pressed.clientX, event.clientY - pressed.clientY) < CLICK_SLACK) {
      state.select(city.pick(event.clientX, event.clientY));
    }
    pressed = null;
  });
  canvas.addEventListener('dblclick', (event) => {
    if (city.pick(event.clientX, event.clientY) >= 0) {
      rig?.frame(state.selected, true);
    }
  });
  canvas.addEventListener('pointermove', (event) => {
    if (event.buttons !== 0 || event.pointerType === 'touch') {
      hideTip();
      return;
    }
    const isScheduled = hovered !== null;
    hovered = event;
    if (!isScheduled) {
      requestAnimationFrame(() => {
        if (hovered === null) {
          return;
        }
        const node = performance.now() - movedAt < STILL_AFTER ? -1 : city.pick(hovered.clientX, hovered.clientY);
        if (node > 0) {
          showTip(tip, model, node, hovered.offsetX, hovered.offsetY);
        } else {
          tip.hidden = true;
        }
        hovered = null;
      });
    }
  });
  canvas.addEventListener('pointerleave', hideTip);
  city.controls.addEventListener('change', () => {
    movedAt = performance.now();
    hideTip();
  });
}
