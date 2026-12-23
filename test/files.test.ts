import assert from 'node:assert/strict';
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { listFiles } from '../src/scan/files.ts';
import { addCommit, makeRepo, rawGit, tempFolder } from './fixtures.ts';

const date = '2024-01-01T10:00:00Z';

test('listFiles lists what git lists', () => {
  const repo = makeRepo([{
    author: 'Ana', date,
    files: { 'a.ts': '1\n2\n3\n', 'dir/b.rs': '1\n2\n', 'bin.png': new Uint8Array([1, 10, 0, 10]), 'com espaço/ção.py': '1\n' },
  }]);
  writeFileSync(join(repo, 'fora-do-git.ts'), '1\n');
  const files = new Map(listFiles(repo).map((file) => [file.path, file]));
  assert.deepEqual([...files.keys()].sort(), rawGit(repo, ['ls-files', '-z']).split('\0').filter(Boolean).sort());
  assert.deepEqual(['a.ts', 'dir/b.rs', 'bin.png', 'com espaço/ção.py'].map((path) => files.get(path)?.lines), [3, 2, 0, 1]);
  assert.equal(files.get('a.ts')?.lang, 'TypeScript');
  assert.equal(files.get('a.ts')?.text, '1\n2\n3\n');
  assert.equal(files.get('bin.png')?.text, null);
  assert.equal(files.get('bin.png')?.bytes, 4);
});

test('merge conflict lists each path once', () => {
  const repo = makeRepo([{ author: 'Ana', date, files: { 'a.txt': 'base\n' } }]);
  rawGit(repo, ['switch', '-q', '-c', 'outro']);
  addCommit(repo, { author: 'Bia', date, files: { 'a.txt': 'outro\n' } });
  rawGit(repo, ['switch', '-q', 'main']);
  addCommit(repo, { author: 'Ana', date, files: { 'a.txt': 'main\n' } });
  assert.throws(() => rawGit(repo, ['merge', 'outro']));
  assert.equal(rawGit(repo, ['ls-files']).trim().split('\n').length, 3, 'controle: sem --deduplicate sai uma vez por estágio');
  assert.deepEqual(listFiles(repo).map((file) => file.path), ['a.txt']);
});

test('missing files and symbolic links have no lines', () => {
  const outside = tempFolder();
  writeFileSync(join(outside, 'segredo.ts'), '1\n2\n');
  const repo = makeRepo([{ author: 'Ana', date, files: { 'some.ts': '1\n', 'pasta/segredo.ts': '1\n' } }]);
  symlinkSync(join(outside, 'segredo.ts'), join(repo, 'link.ts'));
  rawGit(repo, ['add', 'link.ts']);
  rmSync(join(repo, 'some.ts'));
  rmSync(join(repo, 'pasta'), { recursive: true });
  symlinkSync(outside, join(repo, 'pasta'));
  assert.deepEqual(
    listFiles(repo).map(({ path, lines, text }) => ({ path, lines, text })),
    ['link.ts', 'pasta/segredo.ts', 'some.ts'].map((path) => ({ path, lines: 0, text: null })),
  );
});

test('text is kept only for source with extractor and manifests up to 1 MB', () => {
  const big = '1234567\n'.repeat(140_000);
  const repo = makeRepo([{ author: 'Ana', date, files: { 'grande.ts': big, 'Cargo.toml': '[package]\n', 'leia.md': 'oi\n', 'sub/go.mod': 'module x\n' } }]);
  const files = new Map(listFiles(repo).map((file) => [file.path, file]));
  assert.equal(files.get('grande.ts')?.lines, 140_000);
  assert.equal(files.get('grande.ts')?.text, null);
  assert.equal(files.get('Cargo.toml')?.text, '[package]\n');
  assert.equal(files.get('sub/go.mod')?.text, 'module x\n');
  assert.equal(files.get('leia.md')?.text, null);
});

test('subfolder lists only its own files', () => {
  const repo = makeRepo([{ author: 'Ana', date, files: { 'a/x.ts': '1\n', 'b/y.ts': '1\n' } }]);
  mkdirSync(join(repo, 'vazia'));
  assert.deepEqual(listFiles(join(repo, 'a')).map((file) => file.path), ['x.ts']);
  assert.deepEqual(listFiles(join(repo, 'vazia')), []);
});
