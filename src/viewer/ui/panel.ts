import { editorUrl, type Grouped, importers, liveFolders, rankings, topFolders } from '../answers.ts';
import { MAX_ARCS } from '../arcs.ts';
import { breakable } from '../labels.ts';
import type { Model } from '../model.ts';

export type Panel = { show(node: number, groups: { out: Grouped; in: Grouped }): void };

type Ranking = 'hubs' | 'hot' | 'big';
type FolderOrder = 'lines' | 'live';
type DepList = { section: HTMLElement; list: HTMLElement; rest: Grouped; total: number };

const SHORT_LIST = 5;
const TOP_FOLDERS = 3;
const RANKINGS: [Ranking, label: string, hint: string][] = [
  ['hubs', 'Mais usados', 'Importados por mais arquivos'],
  ['hot', 'Mais alterados', 'Com mais commits'],
  ['big', 'Maiores', 'Com mais linhas'],
];
const FOLDER_ORDERS: [FolderOrder, label: string][] = [['lines', 'Mais linhas'], ['live', 'Mais vivas']];
const LANGS_WITH_DEPS = ['Rust', 'TypeScript', 'JavaScript', 'Python', 'Go', 'PHP'];

const format = (value: number) => value.toLocaleString('pt-BR');

// Sem seleção, por onde começar. Com seleção, o que ela é, do que depende, quem a usa e quem mexeu nela.
export function createPanel(container: HTMLElement, model: Model, go: (node: number) => void): Panel {
  const { nodes, langs, authors, repo } = model.repoMap;
  const ranked = rankings(model);
  const used = importers(model);
  let ranking: Ranking = 'hubs';
  let folderOrder: FolderOrder = 'lines';

  function show(node: number, groups: { out: Grouped; in: Grouped }): void {
    const hadFocus = container.contains(document.activeElement);
    const sections = node === 0 ? startSections() : nodeSections(node, groups);
    container.replaceChildren(...sections);
    container.parentElement!.scrollTop = 0;
    if (hadFocus) {
      container.querySelector('h2')!.focus();
    }
  }

  function startSections(): HTMLElement[] {
    const files = nodes.filter((node) => !node.dir).length;
    const list = element('ol', 'index');
    const hint = element('p', 'panel-note');
    list.dataset.list = 'ranking';
    const fill = () => {
      const [, , text] = RANKINGS.find(([key]) => key === ranking)!;
      const values = { hubs: (node: number) => used[node], hot: (node: number) => nodes[node].commits, big: (node: number) => nodes[node].lines };
      hint.textContent = ranked[ranking].length === 0 ? emptyRanking(ranking) : text;
      list.replaceChildren(...ranked[ranking].map((node) => {
        const folder = model.paths[nodes[node].parent] || 'na raiz';
        return item(entry(node, nodes[node].name, format(values[ranking](node)), folder));
      }));
    };
    const choice = switchOf('Ordem dos arquivos', RANKINGS, ranking, (key) => {
      ranking = key;
      fill();
    });
    fill();

    return [
      head(`${repo.name} · ${format(files)} ${files === 1 ? 'arquivo' : 'arquivos'}`, 'Por onde começar'),
      ...partialNote(),
      folderSection(),
      element('section', 'panel-section', element('h3', '', 'Arquivos'), choice, hint, list),
      element('p', 'panel-note', 'Dependências lidas de importações e manifestos: são uma aproximação. Arquivos de trava ficam fora das listas.'),
    ];
  }

  function folderSection(): HTMLElement {
    const list = element('ol', 'index');
    const hint = element('p', 'panel-note');
    list.dataset.list = 'folders';
    const fill = () => {
      const isLive = folderOrder === 'live';
      const folders = isLive ? liveFolders(model) : topFolders(model).slice(0, TOP_FOLDERS);
      list.replaceChildren(...folders.map((node) => item(isLive ? entry(node, model.paths[node], format(nodes[node].recent)) : linesEntry(node))));
      hint.textContent = folderHint(isLive, folders.length === 0);
      hint.hidden = hint.textContent === '';
    };
    const choice = switchOf('Ordem das pastas', FOLDER_ORDERS, folderOrder, (key) => {
      folderOrder = key;
      fill();
    });
    fill();
    return element('section', 'panel-section', element('h3', '', 'Pastas'), choice, hint, list);
  }

  function linesEntry(node: number): HTMLElement {
    const share = nodes[0].lines === 0 ? 0 : Math.round((nodes[node].lines / nodes[0].lines) * 100);
    return entry(node, nodes[node].name, share === 0 ? '<1%' : `${share}%`, `${format(nodes[node].lines)} linhas`);
  }

  function folderHint(isLive: boolean, isEmpty: boolean): string {
    if (nodes[0].commits === 0 && isLive) {
      return 'Este mapa não tem histórico de commits.';
    }
    if (isLive) {
      const since = new Date(repo.recentSince * 1000).toLocaleDateString('pt-BR');
      return isEmpty ? `Nenhuma pasta com commits desde ${since}.` : `Commits desde ${since} (30 dias)`;
    }
    return isEmpty ? 'Nenhuma pasta: todos os arquivos estão na raiz.' : '';
  }

  function emptyRanking(key: Ranking): string {
    if (key === 'hubs') {
      return `Nenhuma dependência encontrada. Elas são lidas em ${LANGS_WITH_DEPS.join(', ')}.`;
    }
    return key === 'hot' ? 'Este mapa não tem histórico de commits.' : 'Nenhum arquivo de texto com linhas.';
  }

  function nodeSections(node: number, groups: { out: Grouped; in: Grouped }): HTMLElement[] {
    const { dir, name, lang, lines, commits, last } = nodes[node];
    const kind = dir ? 'Pasta' : `Arquivo ${langs[lang] === 'outros' ? '' : langs[lang]}`;
    const facts = element('dl', 'facts');
    const fact = (term: string, value: string) => facts.append(element('div', '', element('dt', '', term), element('dd', '', value)));
    fact('Linhas', format(lines));
    fact('Commits', format(commits));
    fact('Alterado', last === 0 ? 'sem data' : new Date(last * 1000).toLocaleDateString('pt-BR'));
    const files = nodes.slice(node, model.end[node] + 1).filter((child) => !child.dir);
    // Sem nenhum arquivo com leitor, lista vazia não quer dizer que não há dependência.
    const isUnread = !files.some((file) => LANGS_WITH_DEPS.includes(langs[file.lang]));
    if (dir) {
      fact('Arquivos', format(files.length));
    } else {
      fact('Importado por', isUnread && used[node] === 0 ? 'não lido' : format(used[node]));
    }
    const unread = `As dependências não são lidas ${dir ? 'nas linguagens desta pasta' : 'em arquivos desta linguagem'}.`;
    const many = groups.out.length + groups.in.length > MAX_ARCS ? ` O mapa desenha os ${MAX_ARCS} arcos mais fortes.` : '';

    return [
      head(kind.trim(), name, model.paths[node]),
      ...partialNote(),
      facts,
      ...(dir ? [] : [editorLink(node)]),
      authorSection(node),
      ...depSections(
        depSection('out', 'Depende de', groups.out, isUnread ? unread : 'Nenhuma importação para fora daqui foi encontrada.'),
        depSection('in', 'É usado por', groups.in, isUnread ? unread : 'Nenhuma importação vinda de fora foi encontrada.'),
      ),
      element('p', 'panel-note', `O número é a quantidade de importações entre arquivos. É uma aproximação.${many}`),
    ];
  }

  function editorLink(node: number): HTMLElement {
    const url = editorUrl(repo, model.paths[node]);
    if (url === null) {
      return element('p', 'panel-note', 'Sem link para o editor: este mapa foi gerado com ', element('code', '', '--share'), '.');
    }
    const link = element('a', 'button', 'Abrir no editor');
    link.href = url;
    return element('p', 'panel-action', link);
  }

  function depRow([group, count]: Grouped[number]): HTMLElement {
    return item(entry(group, nodes[group].dir ? `${model.paths[group]}/` : model.paths[group], format(count)));
  }

  function depSection(side: 'out' | 'in', title: string, groups: Grouped, emptyText: string): DepList {
    const wire = element('span', 'wire');
    wire.setAttribute('aria-hidden', 'true');
    const heading = element('h3', '', wire, title);
    const list = element('ul', 'index');
    list.dataset.list = side;
    const section = element('section', 'panel-section', heading);
    section.dataset.side = side;
    if (groups.length === 0) {
      section.append(element('p', 'panel-note', emptyText));
    } else {
      heading.append(element('span', 'count', format(groups.length)));
      list.append(...groups.slice(0, SHORT_LIST).map(depRow));
      section.append(list);
    }
    return { section, list, rest: groups.slice(SHORT_LIST), total: groups.length };
  }

  // Um botão só abre as duas direções: assim a resposta inteira custa um clique.
  function depSections(...sides: DepList[]): HTMLElement[] {
    const cut = sides.filter(({ rest }) => rest.length > 0);
    if (cut.length > 0) {
      const more = element('button', 'button', `Mostrar todos (${cut.map(({ total }) => format(total)).join(' e ')})`);
      more.type = 'button';
      more.addEventListener('click', () => {
        for (const { list, rest } of cut) {
          list.append(...rest.map(depRow));
        }
        more.remove();
        cut[0].list.querySelectorAll('button')[SHORT_LIST].focus();
      });
      cut[cut.length - 1].section.append(more);
    }
    return sides.map(({ section }) => section);
  }

  function authorSection(node: number): HTMLElement {
    const top = nodes[node].authors;
    const section = element('section', 'panel-section', element('h3', '', 'Quem mais mexeu', element('span', 'count', 'commits')));
    if (top.length === 0) {
      const reason = repo.root === null ? ['Sem nomes: este mapa foi gerado com ', element('code', '', '--share'), '.'] : ['Sem histórico de commits aqui.'];
      section.append(element('p', 'panel-note', ...reason));
      return section;
    }
    const list = element('ol', 'index');
    list.dataset.list = 'authors';
    list.append(...top.map(([author, count]) => item(element('div', 'entry', ...entryLine(authors[author], format(count))))));
    section.append(list);
    return section;
  }

  function partialNote(): HTMLElement[] {
    if (!repo.partial) {
      return [];
    }
    return [element('p', 'panel-note', `Commits, datas e autores contam só os commits lidos (${format(nodes[0].commits)}).`)];
  }

  // Item clicável: seleciona o alvo e leva a câmera até ele.
  function entry(node: number, name: string, value: string, detail = ''): HTMLElement {
    const button = element('button', 'entry', ...entryLine(name, value));
    button.type = 'button';
    button.dataset.path = model.paths[node];
    if (detail !== '') {
      button.append(element('small', '', ...breakable(detail)));
    }
    button.addEventListener('click', () => go(node));
    return button;
  }

  return { show };
}

function switchOf<Key extends string>(title: string, options: [Key, label: string, ...rest: string[]][], current: Key, choose: (key: Key) => void): HTMLElement {
  const choice = element('fieldset', 'switch', element('legend', 'visually-hidden', title));
  for (const [key, label] of options) {
    const radio = element('input', '');
    radio.type = 'radio';
    radio.name = title;
    radio.checked = key === current;
    radio.addEventListener('change', () => choose(key));
    choice.append(element('label', '', radio, label));
  }
  return choice;
}

function head(kicker: string, title: string, path = ''): HTMLElement {
  const heading = element('h2', '', ...breakable(title));
  heading.tabIndex = -1;
  const block = element('div', 'panel-head', element('p', 'kicker', kicker), heading);
  if (path !== '' && path !== title) {
    block.append(element('p', 'panel-path', ...breakable(path)));
  }
  return block;
}

function entryLine(name: string, value: string): HTMLElement[] {
  const leader = element('span', 'entry-leader');
  leader.setAttribute('aria-hidden', 'true');
  return [element('span', 'entry-line', element('span', 'entry-name', ...breakable(name)), leader, element('span', 'entry-value', value))];
}

function item(content: HTMLElement): HTMLElement {
  return element('li', '', content);
}

function element<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, className: string, ...children: (Node | string)[]): HTMLElementTagNameMap[Tag] {
  const created = document.createElement(tag);
  if (className !== '') {
    created.className = className;
  }
  created.append(...children);
  return created;
}
