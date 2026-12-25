import { breakable } from '../labels.ts';
import type { Model } from '../model.ts';
import type { State } from '../state.ts';

// Árvore achatada com aria-level: abrir insere as linhas dos filhos logo abaixo, fechar remove tudo de nível maior.
// ponytail: cria uma linha por filho; se uma pasta com dezenas de milhares de arquivos travar, renderizar só a parte visível.
export function createTree(container: HTMLElement, model: Model, state: State, go: (node: number) => void): void {
  const { nodes } = model.repoMap;
  const rows = new Map<number, HTMLElement>();
  let current: HTMLElement | null = null;

  const nodeOf = (row: Element) => Number((row as HTMLElement).dataset.node);
  const levelOf = (row: Element) => Number(row.getAttribute('aria-level'));

  function createRows(parent: number, level: number): HTMLElement[] {
    const children = model.children[parent];
    return children.map((node, position) => {
      const row = document.createElement('div');
      row.className = 'tree-row';
      row.setAttribute('role', 'treeitem');
      row.setAttribute('aria-level', String(level));
      row.setAttribute('aria-posinset', String(position + 1));
      row.setAttribute('aria-setsize', String(children.length));
      row.setAttribute('aria-selected', 'false');
      if (nodes[node].dir) {
        row.setAttribute('aria-expanded', 'false');
      }
      row.style.setProperty('--level', String(level));
      row.dataset.node = String(node);
      row.tabIndex = -1;
      const name = document.createElement('span');
      name.append(...breakable(nodes[node].name));
      row.append(name);
      rows.set(node, row);
      return row;
    });
  }

  function expand(row: HTMLElement): void {
    if (row.getAttribute('aria-expanded') === 'false') {
      row.setAttribute('aria-expanded', 'true');
      row.after(...createRows(nodeOf(row), levelOf(row) + 1));
      markSelected();
    }
  }

  function collapse(row: HTMLElement): void {
    row.setAttribute('aria-expanded', 'false');
    let next = row.nextElementSibling;
    while (next !== null && levelOf(next) > levelOf(row)) {
      rows.delete(nodeOf(next));
      if (next === current) {
        setCurrent(row);
      }
      next.remove();
      next = row.nextElementSibling;
    }
  }

  function setCurrent(row: HTMLElement): void {
    if (current !== null) {
      current.tabIndex = -1;
    }
    current = row;
    row.tabIndex = 0;
  }

  function focusRow(row: Element | null | undefined): void {
    if (row) {
      setCurrent(row as HTMLElement);
      (row as HTMLElement).focus();
    }
  }

  function markSelected(): void {
    for (const [node, row] of rows) {
      row.setAttribute('aria-selected', String(node === state.selected));
    }
  }

  let shown = 0;
  function reveal(): void {
    if (shown === state.selected) {
      return;
    }
    shown = state.selected;
    const chain: number[] = [];
    for (let node = nodes[shown].parent; node > 0; node = nodes[node].parent) {
      chain.unshift(node);
    }
    for (const node of chain) {
      expand(rows.get(node)!);
    }
    markSelected();
    const row = rows.get(shown);
    if (row !== undefined) {
      const hadFocus = container.contains(document.activeElement);
      setCurrent(row);
      if (hadFocus) {
        row.focus();
      }
      row.scrollIntoView({ block: 'nearest' });
    }
  }

  function choose(row: HTMLElement): void {
    setCurrent(row);
    go(nodeOf(row));
  }

  const keys: Record<string, (row: HTMLElement) => void> = {
    ArrowDown: (row) => focusRow(row.nextElementSibling),
    ArrowUp: (row) => focusRow(row.previousElementSibling),
    Home: () => focusRow(container.firstElementChild),
    End: () => focusRow(container.lastElementChild),
    ArrowRight: (row) => {
      if (row.getAttribute('aria-expanded') === 'false') {
        expand(row);
      } else if (row.getAttribute('aria-expanded') === 'true') {
        focusRow(row.nextElementSibling);
      }
    },
    ArrowLeft: (row) => {
      if (row.getAttribute('aria-expanded') === 'true') {
        collapse(row);
      } else {
        focusRow(rows.get(nodes[nodeOf(row)].parent));
      }
    },
    Enter: choose,
    ' ': choose,
  };

  container.addEventListener('keydown', (event) => {
    const action = keys[event.key];
    if (action === undefined || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    event.preventDefault();
    action(event.target as HTMLElement);
  });
  container.addEventListener('click', (event) => {
    const row = (event.target as HTMLElement).closest<HTMLElement>('.tree-row');
    if (row === null) {
      return;
    }
    if (row.getAttribute('aria-expanded') === 'true') {
      collapse(row);
    } else {
      expand(row);
    }
    choose(row);
    row.focus();
  });

  container.replaceChildren(...createRows(0, 1));
  if (container.firstElementChild === null) {
    container.textContent = 'Nenhum arquivo neste repositório';
  } else {
    setCurrent(container.firstElementChild as HTMLElement);
  }
  state.subscribe(reveal);
  reveal();
}
