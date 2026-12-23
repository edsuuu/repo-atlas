import assert from 'node:assert/strict';
import { existsSync, rmSync } from 'node:fs';
import { test } from 'node:test';
import { readActivity } from '../src/scan/activity.ts';
import { listFiles } from '../src/scan/files.ts';
import { git, GitError, gitLines } from '../src/scan/git.ts';
import { addSignedCommit, cloneRepo, type FixtureCommit, hostileConfig, makeRepo, markerScript, rawGit, tempFolder } from './fixtures.ts';

const twoCommits: FixtureCommit[] = [
  { author: 'Ana', date: '2024-01-01T10:00:00Z', files: { 'a.ts': 'um\n', 'dir/b.rs': 'um\n', '.gitattributes': '*.ts diff=sql filter=sql\n' } },
  { author: 'Bia', date: '2024-01-02T10:00:00Z', files: { 'a.ts': 'um\ndois\n' } },
];

test('hostile repo config runs nothing', async () => {
  const repo = makeRepo(twoCommits);
  addSignedCommit(repo);
  const filesBefore = listFiles(repo);
  const activityBefore = await readActivity(repo, null);
  assert.equal(activityBefore.commits, 3);

  const marker = hostileConfig(repo);
  assert.deepEqual(listFiles(repo), filesBefore);
  assert.deepEqual(await readActivity(repo, null), activityBefore);
  assert.equal(existsSync(marker), false);

  rawGit(repo, ['-c', 'core.fsmonitor=false', '--no-pager', 'log', '--format=%H', 'HEAD']);
  assert.equal(existsSync(marker), true, 'controle: log sem --no-show-signature executa o script');
  rmSync(marker);

  rawGit(repo, ['ls-files']);
  assert.equal(existsSync(marker), true, 'controle: ls-files sem core.fsmonitor=false executa o script');
});

test('promisor remote is never contacted', async () => {
  const clone = cloneRepo(makeRepo(twoCommits), ['--filter=tree:0']);
  const { script, marker } = markerScript();
  rawGit(clone, ['config', '--unset', 'remote.origin.partialclonefilter']);
  rawGit(clone, ['config', 'remote.origin.url', `ext::${script}`]);
  rawGit(clone, ['config', 'protocol.ext.allow', 'always']);

  const activity = await readActivity(clone, null);
  assert.equal(existsSync(marker), false);
  assert.equal(activity.commits, 0);
  assert.equal(activity.byPath.size, 0);
  assert.equal(activity.partial, true);
  assert.match(String(activity.error), /unable to read tree/);

  assert.throws(() => rawGit(clone, ['log', '--name-only', 'HEAD']));
  assert.equal(existsSync(marker), true, 'controle: sem GIT_NO_LAZY_FETCH o script roda');
});

test('git failures become GitError', async () => {
  const folder = tempFolder();
  assert.throws(() => git(folder, ['rev-parse', 'HEAD']), GitError);
  await assert.rejects(async () => {
    for await (const _line of gitLines(folder, ['log'])) {
      assert.fail('nenhuma linha esperada');
    }
  }, GitError);
});

test('missing git is explained', async () => {
  const folder = tempFolder();
  const path = process.env.PATH;
  process.env.PATH = folder;
  try {
    assert.throws(() => git(folder, ['--version']), { name: 'GitError', message: /Git não encontrado/ });
    await assert.rejects(async () => {
      for await (const _line of gitLines(folder, ['log'])) {
        assert.fail('nenhuma linha esperada');
      }
    }, { name: 'GitError', message: /Git não encontrado/ });
  } finally {
    process.env.PATH = path;
  }
});
