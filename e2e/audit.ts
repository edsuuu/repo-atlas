import type { Frame, Page } from '@playwright/test';

// Confere o que se vê em cada quadro da página, inclusive dentro do iframe do mapa. Devolve os defeitos em texto; vazio é aprovado.
export async function audit(page: Page): Promise<string[]> {
  const found: string[] = [];
  for (const frame of page.frames()) {
    const where = frame === page.mainFrame() ? '' : `[${frame.name()}] `;
    found.push(...(await auditFrame(frame)).map((problem) => where + problem));
  }
  return found;
}

function auditFrame(frame: Frame): Promise<string[]> {
  return frame.evaluate(async () => {
    type Color = [red: number, green: number, blue: number, alpha: number];
    const SLACK = 1;
    // Nomes e placas do mapa ficam sobre o desenho 3D, sem fundo para medir: labels.ts cuida da colisão, o halo é cobrado em tokens.test.ts.
    const ON_MAP = '#labels';
    // Ficam por cima de propósito, e só depois de a pessoa abrir (ou, no caso do iframe, de o mapa carregar).
    const LAYERS = 'dialog, .results, #sidebar, .view iframe';
    const problems = new Set<string>();
    const root = document.documentElement;

    const nameOf = (element: Element) => {
      const id = element.id === '' ? '' : `#${element.id}`;
      const text = (element.textContent || element.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
      return `${element.localName}${id}${[...element.classList].map((name) => `.${name}`).join('')} "${text}"`;
    };
    const report = (kind: string, element: Element, detail = '') => problems.add(`${kind}: ${nameOf(element)}${detail === '' ? '' : ` (${detail})`}`);
    const isShown = (element: Element) => element.checkVisibility({ visibilityProperty: true, opacityProperty: true });
    const isForScreenReader = (element: Element) => element.closest('.visually-hidden') !== null;
    const parseColor = (value: string): Color => {
      const [red, green, blue, alpha = 1] = value.match(/[\d.]+/g)!.map(Number);
      return [red, green, blue, alpha];
    };
    const blend = (top: Color, under: Color): Color => {
      const mix = (index: number) => top[index] * top[3] + under[index] * (1 - top[3]);
      return [mix(0), mix(1), mix(2), 1];
    };
    const luminance = (color: Color) => {
      const [red, green, blue] = color.slice(0, 3).map((channel) => (channel / 255 <= 0.04045 ? channel / 255 / 12.92 : ((channel / 255 + 0.055) / 1.055) ** 2.4));
      return red * 0.2126 + green * 0.7152 + blue * 0.0722;
    };
    const backgroundOf = (element: Element): Color => {
      const layers: Color[] = [];
      for (let current: Element | null = element; current !== null; current = current.parentElement) {
        layers.push(parseColor(getComputedStyle(current).backgroundColor));
        if (layers.at(-1)![3] === 1) {
          break;
        }
      }
      return layers.reduceRight<Color>((under, layer) => blend(layer, under), [255, 255, 255, 1]);
    };
    const isPainted = (element: Element) => element.matches('canvas, img, video, iframe, input') || parseColor(getComputedStyle(element).backgroundColor)[3] > 0.5;
    const ownTextRects = (element: Element) => [...element.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim() !== '').flatMap((node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      return [...range.getClientRects()].filter((rect) => rect.width > 0 && rect.height > 0);
    });
    // Só o pedaço do texto que aparece: o resto está depois das reticências ou da rolagem.
    const seenTextRects = (element: Element) => {
      let [left, top, right, bottom] = [-Infinity, -Infinity, Infinity, Infinity];
      for (let parent: Element | null = element; parent !== null && parent !== document.body; parent = parent.parentElement) {
        if (getComputedStyle(parent).overflowX !== 'visible') {
          const box = parent.getBoundingClientRect();
          [left, top, right, bottom] = [Math.max(left, box.left), Math.max(top, box.top), Math.min(right, box.right), Math.min(bottom, box.bottom)];
        }
      }
      return ownTextRects(element)
        .map((rect) => ({ left: Math.max(left, rect.left), top: Math.max(top, rect.top), right: Math.min(right, rect.right), bottom: Math.min(bottom, rect.bottom) }))
        .filter((rect) => rect.right > rect.left && rect.bottom > rect.top);
    };

    // Traz o elemento para a vista só pelas áreas que a pessoa também consegue rolar.
    const reveal = (element: Element) => {
      element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      for (let parent = element.parentElement; parent !== null && parent !== document.body; parent = parent.parentElement) {
        const { overflowX, overflowY } = getComputedStyle(parent);
        if (overflowX === 'hidden') {
          parent.scrollLeft = 0;
        }
        if (overflowY === 'hidden') {
          parent.scrollTop = 0;
        }
      }
    };

    const checkCut = (element: Element) => {
      if (getComputedStyle(element).display !== 'inline') {
        const box = element.getBoundingClientRect();
        // Na altura a folga é maior: com entrelinha curta a caixa da fonte passa da linha sem nenhuma letra sair dela.
        const isOut = ownTextRects(element).some((rect) => rect.left < box.left - SLACK || rect.right > box.right + SLACK
          || rect.top < box.top - rect.height / 4 || rect.bottom > box.bottom + rect.height / 4);
        if (isOut && getComputedStyle(element).overflowX === 'visible') {
          report('texto fora da caixa', element);
        }
      }
      for (const rect of ownTextRects(element)) {
        let [canScrollX, canScrollY, isClippedX] = [false, false, false];
        for (let parent: Element | null = element; parent !== null && parent !== document.body; parent = parent.parentElement) {
          const style = getComputedStyle(parent);
          const box = parent.getBoundingClientRect();
          canScrollX ||= ['auto', 'scroll'].includes(style.overflowX);
          canScrollY ||= ['auto', 'scroll'].includes(style.overflowY);
          isClippedX ||= ['hidden', 'clip'].includes(style.overflowX);
          const cutsX = ['hidden', 'clip'].includes(style.overflowX) && style.textOverflow !== 'ellipsis';
          if (!canScrollX && cutsX && (rect.left < box.left - SLACK || rect.right > box.right + SLACK)) {
            report('texto cortado', element, `por ${nameOf(parent)}`);
          }
          if (!canScrollY && ['hidden', 'clip'].includes(style.overflowY) && (rect.top < box.top - 3 || rect.bottom > box.bottom + 3)) {
            report('texto cortado', element, `na altura, por ${nameOf(parent)}`);
          }
        }
        if (!canScrollX && !isClippedX && (rect.left < -SLACK || rect.right > root.clientWidth + SLACK)) {
          report('texto cortado', element, 'pela janela');
        }
        // Página que não rola, como a do mapa: o que passa da janela não se alcança.
        const canPageScroll = root.scrollHeight > root.clientHeight + SLACK;
        if (!canScrollY && !canPageScroll && (rect.top < -SLACK || rect.bottom > root.clientHeight + SLACK)) {
          report('texto cortado', element, 'pela janela, na altura');
        }
      }
    };

    // Desce a pilha de elementos sob o ponto até achar o alvo: o que vier antes, com fundo ou com texto ali, está em cima dele.
    const coverAt = (element: Element, x: number, y: number): Element | null => {
      for (const above of document.elementsFromPoint(x, y)) {
        if (above === element || element.contains(above) || above.contains(element)) {
          return null;
        }
        if (above.closest(LAYERS) !== null && element.closest(LAYERS) !== above.closest(LAYERS)) {
          return null;
        }
        // A caixa da fonte tem folga em cima e embaixo das letras: só o miolo conta.
        const hasTextHere = seenTextRects(above).some((rect) => {
          const spare = (rect.bottom - rect.top) / 5;
          return x >= rect.left && x <= rect.right && y >= rect.top + spare && y <= rect.bottom - spare;
        });
        if (isPainted(above) || hasTextHere) {
          return above;
        }
      }
      return null;
    };
    const checkCover = (element: Element) => {
      for (const rect of seenTextRects(element)) {
        for (const height of [0.3, 0.7]) {
          for (let x = rect.left + 2; x < rect.right; x += 12) {
            const cover = coverAt(element, x, rect.top + (rect.bottom - rect.top) * height);
            if (cover !== null) {
              report('texto sobreposto', element, `por ${nameOf(cover)}`);
              return;
            }
          }
        }
      }
    };

    const checkPlaceholder = (input: HTMLInputElement) => {
      const { font, paddingLeft, paddingRight } = getComputedStyle(input);
      const pen = document.createElement('canvas').getContext('2d')!;
      pen.font = font;
      const room = input.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
      const needed = pen.measureText(input.placeholder).width;
      if (needed > room + SLACK) {
        report('texto cortado', input, `a dica do campo pede ${Math.ceil(needed)} px e tem ${Math.floor(room)}`);
      }
    };

    const checkContrast = (element: Element) => {
      if (element.closest(':disabled') !== null) {
        return;
      }
      const style = getComputedStyle(element);
      const background = backgroundOf(element);
      const [ink, ground] = [luminance(blend(parseColor(style.color), background)), luminance(background)];
      const ratio = (Math.max(ink, ground) + 0.05) / (Math.min(ink, ground) + 0.05);
      const size = parseFloat(style.fontSize);
      const needed = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) ? 3 : 4.5;
      if (ratio < needed) {
        report('contraste', element, `${ratio.toFixed(2)}, mínimo ${needed}`);
      }
    };

    const checkTarget = (element: Element) => {
      // O botão de opção é transparente: quem se vê e se toca é o rótulo.
      const target = element.matches('.switch input, .touch input') ? element.closest('label')! : element;
      if (!isShown(target)) {
        // O produto esconde com o atributo hidden. Controle do menu que some só pelo CSS é menu que a pessoa perdeu.
        if (element.closest('[hidden]') === null && element.matches('nav a, nav button, header a, header button, header input')) {
          report('menu inalcançável', element);
        }
        return;
      }
      // Exceção da WCAG 2.5.8: link no meio de uma frase segue a altura da linha.
      const isInSentence = element.matches('a') && getComputedStyle(element).display === 'inline' && element.closest('p') !== null;
      const { width, height } = target.getBoundingClientRect();
      if (!isInSentence && (width < 23.95 || height < 23.95)) {
        report('alvo menor que 24 px', element, `${width.toFixed(1)} x ${height.toFixed(1)}`);
      }
    };

    // No meio de uma transição a cor não é a que fica. A animação presa à rolagem não termina e não conta.
    await Promise.all(document.getAnimations().filter(({ timeline }) => timeline === document.timeline).map(({ finished }) => finished.catch(() => undefined)));
    if (root.scrollWidth > root.clientWidth) {
      problems.add(`rolagem lateral: ${root.scrollWidth} em ${root.clientWidth} px`);
    }
    const pointer = document.createElement('style');
    pointer.textContent = '#tip, #labels, .view iframe { pointer-events: auto !important }';
    document.head.append(pointer);
    const start = { x: scrollX, y: scrollY };
    // Com um diálogo aberto o resto da página está inerte: só o que está nele conta.
    const scope = document.querySelector('dialog:modal') ?? document.body;
    for (const element of [scope, ...scope.querySelectorAll('*')]) {
      if (element.matches('a[href], button, input, select, summary, [role="option"], [role="treeitem"]') && !element.matches(':disabled')) {
        checkTarget(element);
      }
      if (!isShown(element) || isForScreenReader(element) || element.closest(`${ON_MAP}, noscript, script, style, template, svg`) !== null) {
        continue;
      }
      if (ownTextRects(element).length > 0) {
        reveal(element);
        checkCut(element);
        checkCover(element);
        checkContrast(element);
      }
      if (element instanceof HTMLInputElement && element.placeholder !== '') {
        checkPlaceholder(element);
      }
      if (element instanceof HTMLImageElement) {
        reveal(element);
        element.loading = 'eager';
        await element.decode().catch(() => undefined);
        if (element.naturalWidth === 0) {
          report('imagem quebrada', element, element.getAttribute('src')!);
        }
      }
    }
    pointer.remove();
    scrollTo({ left: start.x, top: start.y, behavior: 'instant' });
    return [...problems];
  });
}
