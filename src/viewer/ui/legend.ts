import type { Model } from '../model.ts';
import { type ColorMode, isLockfile, maxCommits, recencyStops, topLangs } from '../scales.ts';

const STOP_NAMES = ['mais antigos', 'antigos', 'do meio', 'recentes', 'mais recentes'];
const OLD_TO_NEW = [0, 1, 2, 3, 4];

const formatNumber = (value: number) => value.toLocaleString('pt-BR');
const formatDate = (seconds: number) => new Date(seconds * 1000).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' });

export function renderLegend(container: HTMLElement, model: Model, mode: ColorMode): void {
  const { repo } = model.repoMap;
  const source = document.createElement('p');
  source.textContent = `Commit ${repo.head}, lido em ${formatDate(repo.scannedAt)}`;
  const colorTitle = document.createElement('p');
  colorTitle.textContent = mode === 'recencia' ? 'Cor: última alteração, em faixas de mesmo tamanho' : 'Cor: linguagem, por linhas';
  const list = document.createElement('ul');
  list.append(...(mode === 'recencia' ? recencyItems(model) : langItems(model)));
  container.replaceChildren(source, scaleList(model), colorTitle, list);
}

function scaleList(model: Model): HTMLElement {
  const { nodes } = model.repoMap;
  const max = maxCommits(model);
  const tallest = nodes.find((node) => !node.dir && !isLockfile(node.name) && node.commits === max);
  const list = document.createElement('dl');
  list.append(...scaleRow('area', 'Área', 'linhas do arquivo'));
  list.append(...scaleRow('altura', 'Altura', max === 0 ? 'sem histórico' : `commits, até ${formatNumber(max)} (${tallest!.name})`));
  return list;
}

function scaleRow(glyph: string, term: string, description: string): HTMLElement[] {
  const icon = document.createElement('dt');
  icon.className = 'glyph';
  icon.dataset.glyph = glyph;
  icon.setAttribute('aria-hidden', 'true');
  const name = document.createElement('dt');
  name.textContent = term;
  const text = document.createElement('dd');
  text.textContent = description;
  return [icon, name, text];
}

function recencyItems(model: Model): HTMLElement[] {
  const stops = recencyStops(model);
  const since = OLD_TO_NEW.map(() => Infinity);
  model.repoMap.nodes.forEach((node, index) => {
    if (!node.dir) {
      since[stops[index]] = Math.min(since[stops[index]], node.last);
    }
  });
  return OLD_TO_NEW.toReversed().map((stop) => {
    if (since[stop] === Infinity) {
      return colorItem(`--heat-${stop + 1}`, STOP_NAMES[stop], 'nenhum arquivo');
    }
    return colorItem(`--heat-${stop + 1}`, STOP_NAMES[stop], since[stop] === 0 ? 'sem data' : `desde ${formatDate(since[stop])}`);
  });
}

function langItems(model: Model): HTMLElement[] {
  const { nodes, langs } = model.repoMap;
  const lines = new Float64Array(langs.length);
  for (const node of nodes) {
    lines[node.lang] += node.dir ? 0 : node.lines;
  }
  const top = topLangs(model);
  const topLines = top.reduce((total, lang) => total + lines[lang], 0);
  const items = top.map((lang, slot) => colorItem(`--lang-${slot + 1}`, langs[lang], formatNumber(lines[lang])));
  return [...items, colorItem('--lang-other', 'outras', formatNumber(nodes[0].lines - topLines))];
}

function colorItem(token: string, name: string, detail: string): HTMLElement {
  const item = document.createElement('li');
  const swatch = document.createElement('span');
  swatch.className = 'swatch';
  swatch.style.setProperty('--swatch', `var(${token})`);
  const text = document.createElement('span');
  text.textContent = name;
  const note = document.createElement('span');
  note.textContent = detail;
  item.append(swatch, text, note);
  return item;
}
