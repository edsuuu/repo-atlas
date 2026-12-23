export type Editor = 'vscode' | 'zed' | 'cursor';

export type AtlasNode = {
  name: string;
  parent: number;
  dir: boolean;
  lang: number;
  lines: number;
  bytes: number;
  commits: number;
  recent: number;
  last: number;
  authors: [author: number, commits: number][];
};

export type Atlas = {
  version: 1;
  repo: {
    name: string;
    head: string;
    branch: string;
    scannedAt: number;
    commits: number;
    recentSince: number;
    since: string | null;
    partial: boolean;
    root: string | null;
    editor: Editor;
  };
  authors: string[];
  langs: string[];
  nodes: AtlasNode[];
  edges: [from: number, to: number][];
};

export type ScannedFile = { path: string; lines: number; bytes: number; lang: string; text: string | null };

export type PathActivity = { commits: number; recent: number; last: number; authors: Map<number, number> };

export type Activity = {
  commits: number;
  recentSince: number;
  partial: boolean;
  error: string | null;
  authors: string[];
  byPath: Map<string, PathActivity>;
};

export type BuildInput = {
  name: string;
  head: string;
  branch: string;
  root: string | null;
  editor: Editor;
  since: string | null;
  share: boolean;
  files: ScannedFile[];
  activity: Activity;
  deps: [from: string, to: string][];
};

type Folder = { name: string; path: string; folders: Map<string, Folder>; files: ScannedFile[] };

const TOP_AUTHORS = 3;

// Os nós saem em pré-ordem: cada pasta vem antes de tudo que está dentro dela.
export function buildAtlas(input: BuildInput): Atlas {
  const nodes: AtlasNode[] = [];
  const langs = ['outros'];
  const indexByFile = new Map<string, number>();

  const addNode = (name: string, path: string, parent: number, file: ScannedFile | null): number => {
    const lang = file === null ? 0 : langs.indexOf(file.lang);
    if (lang === -1) {
      langs.push(file!.lang);
    }
    const activity = input.activity.byPath.get(path);
    return nodes.push({
      name,
      parent,
      dir: file === null,
      lang: lang === -1 ? langs.length - 1 : lang,
      lines: file?.lines ?? 0,
      bytes: file?.bytes ?? 0,
      commits: activity?.commits ?? 0,
      recent: activity?.recent ?? 0,
      last: activity?.last ?? 0,
      authors: input.share ? [] : topAuthors(activity, input.activity.authors),
    }) - 1;
  };

  const addFolder = (folder: Folder, parent: number): void => {
    const index = addNode(folder.name, folder.path, parent, null);
    for (const child of folder.folders.values()) {
      addFolder(child, index);
    }
    for (const file of folder.files) {
      indexByFile.set(file.path, addNode(file.path.slice(file.path.lastIndexOf('/') + 1), file.path, index, file));
    }
  };
  addFolder(folderTree(input.name, input.files), -1);

  for (let index = nodes.length - 1; index > 0; index -= 1) {
    const parent = nodes[nodes[index].parent];
    parent.lines += nodes[index].lines;
    parent.bytes += nodes[index].bytes;
  }

  const edges: [number, number][] = [];
  for (const [fromPath, toPath] of input.deps) {
    const from = indexByFile.get(fromPath);
    const to = indexByFile.get(toPath);
    if (from !== undefined && to !== undefined) {
      edges.push([from, to]);
    }
  }

  return {
    version: 1,
    repo: {
      name: input.name,
      head: input.head,
      branch: input.share ? '' : input.branch,
      scannedAt: Math.floor(Date.now() / 1000),
      commits: input.activity.commits,
      recentSince: input.activity.recentSince,
      since: input.since,
      partial: input.activity.partial,
      root: input.share ? null : input.root,
      editor: input.editor,
    },
    authors: input.share ? [] : input.activity.authors,
    langs,
    nodes,
    edges,
  };
}

function folderTree(name: string, files: ScannedFile[]): Folder {
  const root: Folder = { name, path: '', folders: new Map(), files: [] };
  for (const file of files) {
    let folder = root;
    for (const part of file.path.split('/').slice(0, -1)) {
      let child = folder.folders.get(part);
      if (child === undefined) {
        child = { name: part, path: folder.path === '' ? part : `${folder.path}/${part}`, folders: new Map(), files: [] };
        folder.folders.set(part, child);
      }
      folder = child;
    }
    folder.files.push(file);
  }
  return root;
}

// Empate sai em ordem de nome, como no git shortlog -sn.
function topAuthors(activity: PathActivity | undefined, names: string[]): [author: number, commits: number][] {
  return [...activity?.authors ?? []]
    .sort((first, second) => second[1] - first[1] || (names[first[0]] < names[second[0]] ? -1 : 1))
    .slice(0, TOP_AUTHORS);
}
