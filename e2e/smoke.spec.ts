import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';
import type { RepoMap } from '../src/repo-map.ts';
import { type FixtureCommit, makeRepo, tempFolder } from '../test/fixtures.ts';
import { skipWithoutWebgl } from './helpers.ts';

const commits: FixtureCommit[] = [
  { author: 'Ana', date: '2024-01-01T10:00:00Z', files: { 'a/x.ts': '1\n2\n3\n', 'a/y.ts': '1\n', '<img src=x onerror=alert(1)>.js': '1\n', 'vazio.txt': '' } },
  { author: 'Bia', date: '2024-02-01T10:00:00Z', files: { 'a/x.ts': '1\n' } },
];

function runCli(args: string[], cwd?: string) {
  return spawnSync(process.execPath, [join(import.meta.dirname, '../dist/cli.js'), ...args], { encoding: 'utf8', cwd, maxBuffer: 256 * 1024 * 1024 });
}

test('the map opens with one building per file and no network', async ({ page }) => {
  await skipWithoutWebgl(page);
  const out = join(tempFolder(), 'mapa.html');
  expect(runCli([makeRepo(commits), '--no-open', '-o', out])).toMatchObject({ status: 0, stdout: `${out}\n` });

  const problems: string[] = [];
  const requests: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      problems.push(message.text());
    }
  });
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('dialog', (dialog) => {
    problems.push(dialog.message());
    void dialog.dismiss();
  });
  page.on('request', (request) => requests.push(request.url()));

  await page.goto(pathToFileURL(out).href);
  await expect.poll(() => page.evaluate(() => window.repostroll.stats.instances)).toBe(4);
  await expect(page.locator('#summary')).toHaveText('arquivos: 4 · linhas: 3 · commits: 2');
  await expect(page.locator('#notice')).toHaveText('');

  const before = await page.locator('canvas').screenshot();
  const box = (await page.locator('canvas').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 150, box.y + box.height / 2 + 80, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => before.equals(await page.locator('canvas').screenshot())).toBe(false);
  await expect.poll(() => page.evaluate(() => window.repostroll.stats.frameMs.length)).toBeGreaterThan(0);

  expect(problems).toEqual([]);
  expect(requests.filter((url) => !/^(file|data):/.test(url))).toEqual([]);
});

test('the command line applies its options', () => {
  const repo = makeRepo(commits);
  const out = join(tempFolder(), 'mapa.html');

  const plain = runCli([repo, '--no-open', '-o', out]);
  expect(plain.stderr).toBe('aviso: este arquivo contém o caminho local e nomes de autores; use --share para anexar ou publicar\n');
  expect(readFileSync(out, 'utf8')).toContain(repo);

  expect(runCli([repo, '--no-open', '--share', '-o', out])).toMatchObject({ status: 0, stderr: '' });
  const shared = readFileSync(out, 'utf8');
  expect(shared).not.toContain(repo);
  expect(shared).not.toContain('"Ana"');

  const json = runCli(['--json', '--editor', 'zed', '--since', '2024-01-15'], repo);
  const repoMap: RepoMap = JSON.parse(json.stdout);
  expect(repoMap.repo).toMatchObject({ editor: 'zed', since: '2024-01-15', partial: true, commits: 1, branch: 'main' });
  expect(json.stderr).toMatch(/^aviso: histórico parcial .*\n$/);

  const fallback = runCli([repo, '--no-open']).stdout.trim();
  expect(existsSync(fallback)).toBe(true);
  expect(statSync(join(fallback, '..')).mode & 0o077).toBe(0);

  expect(runCli(['--version']).stdout).toMatch(/^\d+\.\d+\.\d+\n$/);
  expect(runCli(['-h']).stdout).toContain('--share');
});

test('usage and environment errors exit with 2', () => {
  const repo = makeRepo(commits);
  const failures: [string[], RegExp][] = [
    [['--nada'], /opção desconhecida: --nada/],
    [['--editor', 'vim'], /editor desconhecido: vim/],
    [[repo, repo], /só um caminho/],
    [['/caminho/que/nao/existe'], /pasta não encontrada/],
    [[tempFolder()], /não é um repositório Git/],
    [[makeRepo([])], /ainda não tem commits/],
    [[repo, '--no-open', '-o', '/caminho/que/nao/existe/mapa.html'], /não consegui gravar/],
  ];
  for (const [args, message] of failures) {
    const result = runCli(args);
    expect(result.stderr).toMatch(message);
    expect(result).toMatchObject({ status: 2, stdout: '' });
  }
});
