import type { Model } from '../model.ts';
import type { State } from '../state.ts';

// A faixa do passeio: as mesmas paradas numeradas do mapa. Só aparece quando há caminho, a partir da segunda.
export function createWalk(container: HTMLElement, model: Model, state: State, go: (node: number) => void): void {
  const list = container.querySelector('ol')!;
  let shown: number[] = [];
  // Centraliza a parada no trecho que o esmaecimento da borda não cobre: o recuo da direita tem a largura dele.
  const reveal = (item: HTMLElement) => {
    const fade = parseFloat(getComputedStyle(list).paddingRight);
    list.scrollLeft = item.offsetLeft - (list.clientWidth - fade - item.offsetWidth) / 2;
  };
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
        reveal(item as HTMLElement);
      } else {
        button.removeAttribute('aria-current');
      }
    });
  };
  // Só o foco do teclado rola: com o mouse, a parada sairia de baixo do ponteiro no meio do clique.
  list.addEventListener('focusin', ({ target }) => {
    const button = target as HTMLElement;
    if (button.matches(':focus-visible')) {
      reveal(button.parentElement!);
    }
  });
  container.querySelector('#walk-restart')!.addEventListener('click', () => {
    state.setWalk(state.selected === 0 ? [] : [state.selected]);
    document.querySelector<HTMLElement>('#city')!.focus();
  });
  state.subscribe(show);
  show();
}
