import { buildRepoMap, type PathActivity } from '../src/repo-map.ts';
import { buildModel, type Model } from '../src/viewer/model.ts';

export type FakeFile = { lines?: number; commits?: number; recent?: number; last?: number; lang?: string };

export function modelOf(files: Record<string, FakeFile | number>): Model {
  const entries = Object.entries(files).map(([path, file]) => ({ path, ...(typeof file === 'number' ? { lines: file } : file) }) as FakeFile & { path: string });
  return buildModel(buildRepoMap({
    name: 'repo', head: '', branch: '', root: null, editor: 'vscode', since: null, share: false, deps: [],
    files: entries.map(({ path, lines = 1, lang = 'outros' }) => ({ path, lines, bytes: 0, lang, text: null })),
    activity: {
      commits: 0, recentSince: 0, partial: false, error: null, authors: [],
      byPath: new Map([
        ...foldersOf(entries),
        ...entries.map(({ path, commits = 0, recent = 0, last = 0 }) => [path, { commits, recent, last, authors: new Map() }] as [string, PathActivity]),
      ]),
    },
  }));
}

// Nos exemplos cada commit toca um arquivo só, então a pasta soma os recentes dos arquivos.
function foldersOf(entries: (FakeFile & { path: string })[]): Map<string, PathActivity> {
  const folders = new Map<string, PathActivity>();
  for (const { path, recent = 0 } of entries) {
    const parts = path.split('/');
    for (let depth = 0; depth < parts.length; depth += 1) {
      const folder = parts.slice(0, depth).join('/');
      const before = folders.get(folder)?.recent ?? 0;
      folders.set(folder, { commits: 0, recent: before + recent, last: 0, authors: new Map() });
    }
  }
  return folders;
}
