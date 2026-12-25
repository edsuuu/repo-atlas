import { breakable, describeNode } from '../labels.ts';
import { type Model, search } from '../model.ts';
import type { ColorMode } from '../scales.ts';
import type { State } from '../state.ts';

// Busca, migalhas e troca de cor. "go" seleciona o nó e leva a câmera até ele.
export function createTopbar(model: Model, state: State, go: (node: number) => void): void {
  createSearch(model, go);
  createCrumbs(model, state, go);
  const modes = document.querySelector('#color')!;
  const showMode = () => {
    modes.querySelector<HTMLInputElement>(`[value="${state.colorMode}"]`)!.checked = true;
  };
  modes.addEventListener('change', (event) => state.setColorMode((event.target as HTMLInputElement).value as ColorMode));
  state.subscribe(showMode);
}

function createSearch(model: Model, go: (node: number) => void): void {
  const input = document.querySelector<HTMLInputElement>('#search')!;
  const list = document.querySelector<HTMLElement>('#results')!;
  const status = document.querySelector<HTMLElement>('#results-status')!;
  let found: number[] = [];
  let active = 0;

  const announce = (message: string, isEmpty: boolean) => {
    status.textContent = message;
    status.className = isEmpty ? 'results' : 'visually-hidden';
  };
  const close = () => {
    list.hidden = true;
    announce('', false);
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  };
  const choose = (node: number) => {
    input.value = '';
    close();
    go(node);
  };
  const mark = (index: number) => {
    active = (index + found.length) % found.length;
    [...list.children].forEach((option, position) => option.setAttribute('aria-selected', String(position === active)));
    input.setAttribute('aria-activedescendant', list.children[active].id);
    list.children[active].scrollIntoView({ block: 'nearest' });
  };
  const show = () => {
    found = search(model, input.value);
    list.replaceChildren(...found.map((node) => option(model, node, choose)));
    if (input.value.trim() === '') {
      close();
      return;
    }
    list.hidden = found.length === 0;
    announce(found.length === 0 ? 'Nenhum arquivo ou pasta com esse nome' : `Resultados: ${found.length}`, found.length === 0);
    input.setAttribute('aria-expanded', String(found.length > 0));
    if (found.length > 0) {
      mark(0);
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  };

  input.addEventListener('input', show);
  input.addEventListener('focus', show);
  input.addEventListener('blur', close);
  list.addEventListener('mousedown', (event) => event.preventDefault());
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (input.value === '') {
        document.querySelector<HTMLElement>('#city')!.focus();
        return;
      }
      input.value = '';
      close();
      return;
    }
    if (found.length === 0 || list.hidden) {
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      mark(active + (event.key === 'ArrowDown' ? 1 : -1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(found[active]);
    }
  });
}

function option(model: Model, node: number, choose: (node: number) => void): HTMLElement {
  const item = document.createElement('div');
  item.id = `result-${node}`;
  item.className = 'list-item';
  item.setAttribute('role', 'option');
  const path = document.createElement('span');
  path.append(...breakable(model.repoMap.nodes[node].dir ? `${model.paths[node]}/` : model.paths[node]));
  const commits = document.createElement('span');
  commits.textContent = model.repoMap.nodes[node].commits.toLocaleString('pt-BR');
  item.append(path, commits);
  item.addEventListener('click', () => choose(node));
  return item;
}

function createCrumbs(model: Model, state: State, go: (node: number) => void): void {
  const list = document.querySelector<HTMLElement>('#crumbs ol')!;
  const facts = document.querySelector<HTMLElement>('#facts')!;
  let shown = -1;
  const show = () => {
    if (shown === state.selected) {
      return;
    }
    shown = state.selected;
    const chain: number[] = [];
    for (let node = shown; node >= 0; node = model.repoMap.nodes[node].parent) {
      chain.unshift(node);
    }
    const hadFocus = list.contains(document.activeElement);
    list.replaceChildren(...chain.map((node) => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = model.repoMap.nodes[node].name;
      if (node === shown) {
        button.setAttribute('aria-current', 'location');
      }
      button.addEventListener('click', () => go(node));
      item.append(button);
      return item;
    }));
    facts.textContent = describeNode(model, shown);
    if (hadFocus) {
      list.querySelector<HTMLElement>('[aria-current]')!.focus();
    }
    list.parentElement!.scrollLeft = list.parentElement!.scrollWidth;
  };
  state.subscribe(show);
  show();
}
