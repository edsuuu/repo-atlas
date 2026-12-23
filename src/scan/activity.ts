import type { Activity, PathActivity } from '../atlas.ts';
import { git, GitError, gitLines } from './git.ts';

const FIELD_MARK = '\x02';

export async function readActivity(root: string, since: string | null): Promise<Activity> {
  if (isTreeless(root)) {
    return emptyActivity(null);
  }
  const partial = since !== null || git(root, ['rev-parse', '--is-shallow-repository']).trim() === 'true';
  try {
    return { ...await countCommits(root, since), partial };
  } catch (error) {
    if (error instanceof GitError) {
      return emptyActivity(error.message);
    }
    throw error;
  }
}

function emptyActivity(error: string | null): Activity {
  return { commits: 0, partial: true, error, authors: [], byPath: new Map() };
}

function isTreeless(root: string): boolean {
  try {
    return git(root, ['config', '--get-regexp', '^remote\\..*\\.partialclonefilter$']).includes('tree:');
  } catch {
    return false;
  }
}

// Sem pathspec de propósito: com ele o git simplifica o histórico e perde commits. O "--" evita confundir HEAD com um arquivo.
// Com -z o nome vem cru, mesmo com aspas ou quebra de linha. O %x00 do formato gera um pedaço vazio antes de cada cabeçalho:
// nenhum nome de arquivo é vazio, então nenhum nome se passa por commit.
async function countCommits(root: string, since: string | null): Promise<Omit<Activity, 'partial'>> {
  const byPath = new Map<string, PathActivity>();
  const authorIndexes = new Map<string, number>();
  let commits = 0;
  let date = 0;
  let author = 0;
  let touched = new Set<string>();
  let isHeader = false;
  let isFirstPath = false;

  const tokens = gitLines(root, [
    'log', '-z', '--no-merges', '--no-renames', '--no-ext-diff', '--no-textconv', '--no-show-signature', '--no-color', '--encoding=UTF-8',
    '--name-only', '--relative', '--format=%x00%at%x02%aN', ...(since === null ? [] : [`--since=${since}`]), 'HEAD', '--',
  ], '\0');
  for await (const token of tokens) {
    if (token === '') {
      isHeader = true;
      continue;
    }
    if (isHeader) {
      isHeader = false;
      isFirstPath = true;
      const separator = token.indexOf(FIELD_MARK);
      const authorName = token.slice(separator + 1);
      date = Number(token.slice(0, separator)) || 0;
      author = authorIndexes.get(authorName) ?? authorIndexes.size;
      authorIndexes.set(authorName, author);
      commits += 1;
      touched = new Set();
      continue;
    }
    // O git separa o cabeçalho do primeiro nome com uma quebra de linha.
    const file = isFirstPath ? token.slice(1) : token;
    isFirstPath = false;
    for (let path = file; !touched.has(path); path = path.slice(0, Math.max(0, path.lastIndexOf('/')))) {
      touched.add(path);
      const entry = byPath.get(path) ?? { commits: 0, last: 0, authors: new Map<number, number>() };
      entry.commits += 1;
      entry.last = Math.max(entry.last, date);
      entry.authors.set(author, (entry.authors.get(author) ?? 0) + 1);
      byPath.set(path, entry);
    }
  }
  return { commits, error: null, authors: [...authorIndexes.keys()], byPath };
}
