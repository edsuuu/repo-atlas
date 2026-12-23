import assert from 'node:assert/strict';
import { test } from 'node:test';
import { join } from 'node:path';
import type { Activity } from '../src/repo-map.ts';
import { readActivity } from '../src/scan/activity.ts';
import { addCommit, cloneRepo, type FixtureCommit, makeRepo, rawGit } from './fixtures.ts';

const threeCommits: FixtureCommit[] = [
  { author: 'Ana', date: '2024-01-01T10:00:00Z', files: { 'a/x.ts': '1\n', 'a/y.ts': '1\n' } },
  { author: 'Bia', date: '2024-02-01T10:00:00Z', files: { 'a/x.ts': '2\n' } },
  { author: 'Ana', date: '2024-03-01T10:00:00Z', files: { 'b/z.ts': '1\n' } },
];
const seconds = (date: string) => Date.parse(date) / 1000;

function authorsOf(activity: Activity, path: string): Record<string, number> {
  const counts = activity.byPath.get(path)?.authors ?? new Map<number, number>();
  return Object.fromEntries([...counts].map(([author, commits]) => [activity.authors[author], commits]));
}

test('counts each commit once per file and per folder', async () => {
  const activity = await readActivity(makeRepo(threeCommits), null);
  assert.equal(activity.commits, 3);
  assert.equal(activity.partial, false);
  assert.equal(activity.byPath.get('a/x.ts')?.commits, 2);
  assert.equal(activity.byPath.get('a/x.ts')?.last, seconds('2024-02-01T10:00:00Z'));
  assert.equal(activity.byPath.get('a')?.commits, 2);
  assert.equal(activity.byPath.get('')?.commits, 3);
  assert.deepEqual(authorsOf(activity, ''), { Ana: 2, Bia: 1 });
});

test('keeps commits from a branch whose merge matches one parent', async () => {
  const repo = makeRepo([{ author: 'Ana', date: '2024-01-01T10:00:00Z', files: { 'a.ts': '1\n' } }]);
  rawGit(repo, ['switch', '-q', '-c', 'lateral']);
  addCommit(repo, { author: 'Bia', date: '2024-01-02T10:00:00Z', files: { 'a.ts': '2\n' } });
  addCommit(repo, { author: 'Bia', date: '2024-01-03T10:00:00Z', files: { 'a.ts': '1\n' } });
  rawGit(repo, ['switch', '-q', 'main']);
  rawGit(repo, ['merge', '-q', '--no-ff', '-m', 'mescla', 'lateral']);
  const activity = await readActivity(repo, null);
  assert.equal(activity.byPath.get('a.ts')?.commits, 3);
  assert.equal(activity.commits, 3);
});

test('last is the newest author date, not the first line of the log', async () => {
  const repo = makeRepo([
    { author: 'Ana', date: '2024-05-01T10:00:00Z', files: { 'a.ts': '1\n' } },
    { author: 'Ana', date: '2023-01-01T10:00:00Z', files: { 'a.ts': '2\n' } },
  ]);
  const activity = await readActivity(repo, null);
  assert.equal(activity.byPath.get('a.ts')?.last, seconds('2024-05-01T10:00:00Z'));
});

test('handles names with spaces, accents, markup and unicode line separators', async () => {
  const paths = ['com espaço/ção.py', '<img src=x onerror=alert(1)>.js', 'linha\u2028separada.ts'];
  const repo = makeRepo([{ author: 'Zoé\u2028Ana', date: '2024-01-01T10:00:00Z', files: Object.fromEntries(paths.map((path) => [path, '1\n'])) }]);
  const activity = await readActivity(repo, null);
  assert.deepEqual(paths.map((path) => activity.byPath.get(path)?.commits), [1, 1, 1]);
  assert.deepEqual(activity.authors, ['Zoé\u2028Ana']);
});

test('names that git would quote keep their history', async () => {
  const paths = ['"aspas".ts', 'barra\\invertida.ts', 'com\ttab.ts', 'com\nquebra.ts', '\ncomeça com quebra.ts', 'pasta "a"/x.ts'];
  const repo = makeRepo([{ author: 'Ana', date: '2024-01-01T10:00:00Z', files: Object.fromEntries(paths.map((path) => [path, '1\n'])) }]);
  rawGit(repo, ['commit', '-q', '--allow-empty', '-m', 'vazio']);
  addCommit(repo, { author: 'Bia', date: '2024-02-01T10:00:00Z', files: { '"aspas".ts': '2\n' } });
  const activity = await readActivity(repo, null);
  assert.deepEqual(paths.map((path) => activity.byPath.get(path)?.commits), [2, 1, 1, 1, 1, 1]);
  assert.deepEqual(authorsOf(activity, '"aspas".ts'), { Ana: 1, Bia: 1 });
  assert.equal(activity.byPath.get('pasta "a"')?.commits, 1);
  assert.equal(activity.commits, 3);
  assert.equal(activity.byPath.get('')?.commits, 2);
});

test('a file called HEAD does not confuse git', async () => {
  const repo = makeRepo([{ author: 'Ana', date: '2024-01-01T10:00:00Z', files: { HEAD: '1\n' } }]);
  const activity = await readActivity(repo, null);
  assert.equal(activity.error, null);
  assert.equal(activity.byPath.get('HEAD')?.commits, 1);
});

test('log.showRoot=false still counts the first commit', async () => {
  const repo = makeRepo(threeCommits);
  rawGit(repo, ['config', 'log.showRoot', 'false']);
  const activity = await readActivity(repo, null);
  assert.equal(activity.byPath.get('a/y.ts')?.commits, 1);
});

test('recent counts the 30 days before HEAD', async () => {
  const activity = await readActivity(makeRepo(threeCommits), null);
  assert.equal(activity.recentSince, seconds('2024-01-31T10:00:00Z'));
  assert.deepEqual(['', 'a', 'a/x.ts', 'a/y.ts', 'b'].map((path) => activity.byPath.get(path)?.recent), [2, 1, 1, 0, 1]);
});

test('since cuts history and marks partial', async () => {
  const activity = await readActivity(makeRepo(threeCommits), '2024-01-15');
  assert.equal(activity.commits, 2);
  assert.equal(activity.partial, true);
  assert.equal(activity.byPath.has('a/y.ts'), false);
});

test('shallow clone is marked partial', async () => {
  const activity = await readActivity(cloneRepo(makeRepo(threeCommits), ['--depth', '1']), null);
  assert.equal(activity.commits, 1);
  assert.equal(activity.partial, true);
});

test('tree-less clone skips history', async () => {
  const activity = await readActivity(cloneRepo(makeRepo(threeCommits), ['--filter=tree:0']), null);
  assert.equal(activity.commits, 0);
  assert.equal(activity.partial, true);
  assert.equal(activity.error, null);
});

test('blob-less clone is complete', async () => {
  const repo = makeRepo(threeCommits);
  const clone = cloneRepo(repo, ['--filter=blob:none']);
  assert.match(rawGit(clone, ['config', '--get-regexp', 'partialclonefilter']), /blob:none/);
  assert.deepEqual(await readActivity(clone, null), await readActivity(repo, null));
  assert.equal((await readActivity(clone, null)).partial, false);
});

test('subfolder returns paths relative to it', async () => {
  const activity = await readActivity(join(makeRepo(threeCommits), 'a'), null);
  assert.deepEqual([...activity.byPath.keys()].sort(), ['', 'x.ts', 'y.ts']);
  assert.equal(activity.byPath.get('')?.commits, 2);
});

const zed = process.env.ZED_REPO ?? '';
test('activity of the Zed clone matches git @zed', { skip: zed === '' && 'defina ZED_REPO' }, async () => {
  const noFetch = { GIT_NO_LAZY_FETCH: '1' };
  const packs = () => rawGit(zed, ['count-objects', '-v'], noFetch).match(/^packs: .+$/m)?.[0];
  const packsBefore = packs();
  const start = performance.now();
  const activity = await readActivity(zed, null);
  const elapsed = performance.now() - start;
  assert.equal(activity.error, null);
  assert.equal(activity.partial, false);
  assert.equal(activity.commits, Number(rawGit(zed, ['rev-list', '--count', '--no-merges', 'HEAD'], noFetch)));
  for (const path of ['crates/editor/src/editor.rs', 'Cargo.toml', 'crates/project/src/project.rs', 'README.md', 'crates/vim/src/vim.rs']) {
    const commits = Number(rawGit(zed, ['rev-list', '--count', '--full-history', '--no-merges', 'HEAD', '--', path], noFetch));
    const dates = rawGit(zed, ['log', '--no-merges', '--full-history', '--format=%at', 'HEAD', '--', path], noFetch).trim().split('\n').map(Number);
    assert.ok(commits > 0, path);
    assert.equal(activity.byPath.get(path)?.commits, commits, path);
    assert.equal(activity.byPath.get(path)?.last, Math.max(...dates), path);
  }
  assert.equal(packs(), packsBefore);
  assert.ok(elapsed < 10_000, `levou ${elapsed} ms`);
});
