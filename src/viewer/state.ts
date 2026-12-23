import type { Model } from './model.ts';
import type { ColorMode } from './scales.ts';

export type State = {
  selected: number;
  // Paradas do passeio, na ordem. A raiz não é parada.
  walk: number[];
  colorMode: ColorMode;
  select(node: number): void;
  setWalk(stops: number[]): void;
  setColorMode(mode: ColorMode): void;
  subscribe(listener: () => void): void;
};

export const MAX_STOPS = 8;

export function createState(model: Model): State {
  const listeners: (() => void)[] = [];
  const notify = () => listeners.forEach((listener) => listener());
  // Voltar a uma parada ou subir para a pasta de cima não muda o caminho. Um lugar novo continua de onde a pessoa está.
  const walkTo = (node: number) => {
    const isUp = node <= state.selected && state.selected <= model.end[node];
    if (isUp || state.walk.includes(node)) {
      return state.walk;
    }
    const here = state.walk.indexOf(state.selected);
    return [...(here < 0 ? state.walk : state.walk.slice(0, here + 1)), node].slice(-MAX_STOPS);
  };
  const state: State = {
    selected: 0,
    walk: [],
    colorMode: 'recencia',
    select(node) {
      if (node === state.selected || model.repoMap.nodes[node] === undefined) {
        return;
      }
      state.walk = walkTo(node);
      state.selected = node;
      notify();
    },
    setWalk(stops) {
      state.walk = stops.slice(-MAX_STOPS);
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

export function readHash(hash: string, model: Model): { selected: number; colorMode: ColorMode; walk: number[] } {
  const params = new URLSearchParams(hash.slice(1));
  return {
    selected: Math.max(0, model.paths.indexOf(params.get('p') ?? '')),
    colorMode: params.get('c') === 'linguagem' ? 'linguagem' : 'recencia',
    // Um link pode trazer o passeio pronto: #w=primeira&w=segunda. O endereço gravado pela página leva só a seleção.
    walk: [...new Set(params.getAll('w').map((path) => model.paths.indexOf(path)))].filter((node) => node > 0),
  };
}

export function writeHash(state: State, model: Model): string {
  return `#${new URLSearchParams({ p: model.paths[state.selected], c: state.colorMode })}`;
}
