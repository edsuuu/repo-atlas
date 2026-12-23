import type { Model } from '../model.ts';
import type { State } from '../state.ts';

// A faixa do passeio: as mesmas paradas numeradas do mapa. Só aparece quando há caminho, a partir da segunda.
export function createWalk(container: HTMLElement, model: Model, state: State, go: (node: number) => void): void {
  const list = container.querySelector('ol')!;
  let shown: number[] = [];
  const show = () => {
    if (shown !== state.walk) {
      shown = state.walk;
      list.replaceChildren(...shown.map((node) => {
        const { name, dir } = model.repoMap.nodes[node];
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = dir ? `${name}/` : name;
        button.title = model.paths[node];
        button.addEventListener('click', () => go(node));
        const item = document.createElement('li');
        item.append(button);
        return item;
      }));
    }
    container.hidden = shown.length < 2;
    [...list.children].forEach((item, index) => {
      const button = item.firstElementChild!;
      if (shown[index] === state.selected) {
        button.setAttribute('aria-current', 'location');
        list.scrollLeft = (item as HTMLElement).offsetLeft - list.clientWidth / 2;
      } else {
        button.removeAttribute('aria-current');
      }
    });
  };
  container.querySelector('#walk-restart')!.addEventListener('click', () => {
    state.setWalk(state.selected === 0 ? [] : [state.selected]);
    document.querySelector<HTMLElement>('#city')!.focus();
  });
  state.subscribe(show);
  show();
}
