import { buildAtlas } from '../src/atlas.ts';
import { buildModel, type Model } from '../src/viewer/model.ts';

export type FakeFile = { lines?: number; commits?: number; last?: number; lang?: string };

export function modelOf(files: Record<string, FakeFile | number>): Model {
  const entries = Object.entries(files).map(([path, file]) => ({ path, ...(typeof file === 'number' ? { lines: file } : file) }) as FakeFile & { path: string });
  return buildModel(buildAtlas({
    name: 'repo', head: '', branch: '', root: null, editor: 'vscode', since: null, share: false, deps: [],
    files: entries.map(({ path, lines = 1, lang = 'outros' }) => ({ path, lines, bytes: 0, lang, text: null })),
    activity: {
      commits: 0, partial: false, error: null, authors: [],
      byPath: new Map(entries.map(({ path, commits = 0, last = 0 }) => [path, { commits, last, authors: new Map() }])),
    },
  }));
}
