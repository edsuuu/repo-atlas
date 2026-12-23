import type { Model } from './model.ts';
import type { ColorMode } from './scales.ts';

export type State = {
  selected: number;
  colorMode: ColorMode;
  select(node: number): void;
  setColorMode(mode: ColorMode): void;
  subscribe(listener: () => void): void;
};

export function createState(model: Model): State {
  const listeners: (() => void)[] = [];
  const notify = () => listeners.forEach((listener) => listener());
  const state: State = {
    selected: 0,
    colorMode: 'recencia',
    select(node) {
      if (node === state.selected || model.repoMap.nodes[node] === undefined) {
        return;
      }
      state.selected = node;
      notify();
    },
    setColorMode(mode) {
      if (mode === state.colorMode) {
        return;
      }
      state.colorMode = mode;
      notify();
    },
    subscribe(listener) {
      listeners.push(listener);
    },
  };
  return state;
}

export function readHash(hash: string, model: Model): { selected: number; colorMode: ColorMode } {
  const params = new URLSearchParams(hash.slice(1));
  return {
    selected: Math.max(0, model.paths.indexOf(params.get('p') ?? '')),
    colorMode: params.get('c') === 'linguagem' ? 'linguagem' : 'recencia',
  };
}

export function writeHash(state: State, model: Model): string {
  return `#${new URLSearchParams({ p: model.paths[state.selected], c: state.colorMode })}`;
}
