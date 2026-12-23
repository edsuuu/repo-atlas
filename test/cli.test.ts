import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import type { RepoMap } from '../src/repo-map.ts';
import {
  addCommit, addSignedCommit, cloneRepo, type FixtureCommit, hostileConfig, makeRepo, markerScript, rawGit, tempFolder,
} from './fixtures.ts';

// O produto como processo, do jeito que a pessoa roda. Precisa de "npm run build" antes.
const CLI = join(import.meta.dirname, '../dist/cli.js');
const SHARE_HINT = 'use --share para anexar ou publicar';

// Sem isto o ambiente de quem roda os testes esconderia a falta da proteção no produto.
const { GIT_NO_LAZY_FETCH: _ignored, ...inherited } = process.env;

const commits: FixtureCommit[] = [
  { author: 'Zuleica', date: '2024-01-01T10:00:00Z', files: { 'a/x.ts': '1\n', 'b/y.ts': '1\n' } },
  { author: 'Quirino', date: '2024-02-01T10:00:00Z', files: { 'a/x.ts': '2\n' } },
];

function run(args: string[], env: Record<string, string> = {}) {
  return spawnSync(process.execPath, [CLI, ...args], {
    encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...inherited, ...env }, timeout: 60_000,
  });
}

function start(args: string[], env: Record<string, string> = {}, detached = false) {
  const child = spawn(process.execPath, [CLI, ...args], { env: { ...inherited, ...env }, detached });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
  child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
  const done = new Promise<{ status: number | null; signal: string | null; stdout: string; stderr: string }>((resolve) => {
    child.on('close', (status, signal) => resolve({ status, signal, stdout, stderr }));
  });
  return { child, done };
}

function readRepoMap(repo: string, args: string[] = []): { repoMap: RepoMap; stderr: string } {
  const result = run([repo, '--json', ...args]);
  assert.equal(result.status, 0, result.stderr);
  return { repoMap: JSON.parse(result.stdout), stderr: result.stderr };
}

const fileNames = (repoMap: RepoMap) => repoMap.nodes.filter((node) => !node.dir).map((node) => node.name).sort();

function assertExplained(args: string[], message: RegExp, env: Record<string, string> = {}): void {
  const result = run([...args, '--no-open'], env);
  assert.equal(result.status, 2, result.stderr);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /^erro: [^\n]+\n$/, 'uma frase só, sem pilha');
  assert.match(result.stderr, message);
}

test('a folder without git says so and what to do', () => {
  const folder = tempFolder();
  assertExplained([folder], new RegExp(`${folder} não é um repositório Git\\..*git init`));
});

test('a repository without commits asks for the first commit', () => {
  assertExplained([makeRepo([])], /ainda não tem commits\. Faça o primeiro commit/);
});

test('a missing git is named, with the way to install it', () => {
  assertExplained([makeRepo(commits)], /Git não encontrado\. Instale o Git/, { PATH: tempFolder() });
});

test('an output folder without permission is reported', () => {
  const folder = tempFolder();
  chmodSync(folder, 0o500);
  try {
    assertExplained([makeRepo(commits), '-o', join(folder, 'mapa.html')], /não consegui gravar .*mapa\.html/);
  } finally {
    chmodSync(folder, 0o700);
  }
});

test('--share leaves no local path, author, e-mail or branch in the file', () => {
  const repo = makeRepo(commits);
  rawGit(repo, ['branch', '-m', 'ramo-da-ana']);
  const out = join(tempFolder(), 'mapa.html');
  const secrets = [repo, realpathSync(repo), 'Zuleica', 'Quirino', '@example.com', 'ramo-da-ana'];

  const plain = run([repo, '--no-open', '-o', out]);
  assert.equal(plain.status, 0, plain.stderr);
  assert.match(plain.stderr, new RegExp(SHARE_HINT));
  const open = readFileSync(out, 'utf8');
  for (const kept of [repo, 'Zuleica', 'Quirino', 'ramo-da-ana']) {
    assert.ok(open.includes(kept), `controle: sem --share o arquivo leva ${kept}`);
  }

  const shared = run([repo, '--no-open', '--share', '-o', out]);
  assert.equal(shared.status, 0, shared.stderr);
  assert.equal(shared.stderr, '');
  const html = readFileSync(out, 'utf8');
  for (const secret of secrets) {
    assert.equal(html.includes(secret), false, secret);
  }

  const json = run([repo, '--json', '--share']);
  for (const secret of secrets) {
    assert.equal(json.stdout.includes(secret), false, `--json: ${secret}`);
  }
});

test('--json puts only the data on stdout, with no warning about sharing', () => {
  const { repoMap, stderr } = readRepoMap(makeRepo(commits));
  assert.equal(repoMap.version, 1);
  assert.equal(stderr, '');
});

test('a subfolder maps only its own files', () => {
  const { repoMap } = readRepoMap(join(makeRepo(commits), 'a'));
  assert.deepEqual(fileNames(repoMap), ['x.ts']);
  assert.equal(repoMap.nodes[0].commits, 2);
});

test('shallow clones and --since warn about partial history', () => {
  const repo = makeRepo(commits);
  for (const { repoMap, stderr } of [readRepoMap(cloneRepo(repo, ['--depth', '1'])), readRepoMap(repo, ['--since', '2024-01-15'])]) {
    assert.equal(repoMap.repo.partial, true);
    assert.equal(repoMap.repo.commits, 1);
    assert.match(stderr, /^aviso: histórico parcial [^\n]+\n$/);
  }
});

test('--since refuses a date that git would silently read as something else', () => {
  const repo = makeRepo(commits);
  const wrong = ['bobagem', 'ontem', '6 meses atrás', '6 mnths ago', '2024-13-45', '2024-02-31', '2024-02-31T10:00:00Z', 'a week ago', 'now', '2090-01-01'];
  for (const since of wrong) {
    const { status, stdout, stderr } = run([repo, '--json', '--since', since]);
    assert.deepEqual([status, stdout], [2, ''], since);
    assert.match(stderr, /^erro: não entendi a data [^\n]+--since[^\n]+\n$/, since);
  }
  const right = ['2024-01-15', '2024-01-15T10:00:00Z', '15/01/2024', 'Mon, 15 Jan 2024 10:00:00 GMT', '6 months ago', '3.weeks.ago', '1 year 2 months ago', 'last friday', 'yesterday', '1705312800'];
  for (const since of right) {
    assert.equal(run([repo, '--json', '--since', since]).status, 0, since);
  }
});

test('a clone without blobs has the whole history and does not warn', () => {
  const { repoMap, stderr } = readRepoMap(cloneRepo(makeRepo(commits), ['--filter=blob:none']));
  assert.equal(repoMap.repo.partial, false);
  assert.equal(repoMap.repo.commits, 2);
  assert.equal(stderr, '');
});

test('a clone without trees still maps every file, with no activity', () => {
  const { repoMap, stderr } = readRepoMap(cloneRepo(makeRepo(commits), ['--filter=tree:0']));
  assert.equal(repoMap.repo.partial, true);
  assert.deepEqual(fileNames(repoMap), ['x.ts', 'y.ts']);
  assert.ok(repoMap.nodes.every((node) => node.commits === 0 && node.last === 0));
  assert.match(stderr, /histórico parcial/);
});

test('a merge conflict lists each file once', () => {
  const repo = makeRepo([{ author: 'Ana', date: '2024-01-01T10:00:00Z', files: { 'a.txt': 'base\n' } }]);
  rawGit(repo, ['switch', '-q', '-c', 'outro']);
  addCommit(repo, { author: 'Bia', date: '2024-01-02T10:00:00Z', files: { 'a.txt': 'outro\n' } });
  rawGit(repo, ['switch', '-q', 'main']);
  addCommit(repo, { author: 'Ana', date: '2024-01-03T10:00:00Z', files: { 'a.txt': 'main\n' } });
  assert.throws(() => rawGit(repo, ['merge', 'outro']));
  assert.deepEqual(fileNames(readRepoMap(repo).repoMap), ['a.txt']);
});

test('the whole process runs nothing from a hostile config', () => {
  const repo = makeRepo([...commits, { author: 'Ana', date: '2024-03-01T10:00:00Z', files: { '.gitattributes': '*.ts diff=sql filter=sql\n' } }]);
  addSignedCommit(repo);
  const marker = hostileConfig(repo);
  for (const args of [['--json'], ['--share', '--no-open', '-o', join(tempFolder(), 'mapa.html')]]) {
    const result = run([repo, ...args]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(existsSync(marker), false, args[0]);
  }
  rawGit(repo, ['ls-files']);
  assert.equal(existsSync(marker), true, 'controle: a configuração executa o script num git sem proteção');
});

test('the whole process never contacts a hostile promisor remote', () => {
  const clone = cloneRepo(makeRepo(commits), ['--filter=tree:0']);
  const { script, marker } = markerScript();
  rawGit(clone, ['config', '--unset', 'remote.origin.partialclonefilter']);
  rawGit(clone, ['config', 'remote.origin.url', `ext::${script}`]);
  rawGit(clone, ['config', 'protocol.ext.allow', 'always']);
  const { repoMap } = readRepoMap(clone);
  assert.equal(repoMap.repo.partial, true);
  assert.equal(existsSync(marker), false);
  assert.throws(() => rawGit(clone, ['log', '--name-only', 'HEAD']));
  assert.equal(existsSync(marker), true, 'controle: sem GIT_NO_LAZY_FETCH o script roda');
});

test('a git too old for GIT_NO_LAZY_FETCH does not contact a hostile remote either', () => {
  const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  const folder = tempFolder();
  writeFileSync(join(folder, 'git'), `#!/bin/sh\nunset GIT_NO_LAZY_FETCH\nexec "${realGit}" "$@"\n`, { mode: 0o755 });
  const oldGit = { PATH: `${folder}:${process.env.PATH}` };

  const { script, marker } = markerScript();
  const remotes: Record<string, string>[] = [
    { 'remote.origin.url': `ext::${script}`, 'protocol.ext.allow': 'always' },
    { 'remote.origin.uploadpack': script },
    { 'remote.origin.url': 'ssh://exemplo.invalid/repo', 'core.sshCommand': script },
  ];
  for (const remote of remotes) {
    const label = Object.keys(remote).join(' ');
    const clone = cloneRepo(makeRepo(commits), ['--filter=tree:0']);
    rawGit(clone, ['config', '--unset', 'remote.origin.partialclonefilter']);
    for (const [key, value] of Object.entries(remote)) {
      rawGit(clone, ['config', key, value]);
    }
    const result = run([clone, '--json'], { ...oldGit, GIT_ALLOW_PROTOCOL: 'ext:file:ssh' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(existsSync(marker), false, label);
    assert.equal(JSON.parse(result.stdout).repo.partial, true, label);
    assert.match(result.stderr, /transport '\w+' not allowed/, label);

    assert.throws(() => rawGit(clone, ['log', '--name-only', 'HEAD'], { ...oldGit, GIT_NO_LAZY_FETCH: '1' }));
    assert.equal(existsSync(marker), true, `controle: sem GIT_ALLOW_PROTOCOL vazio o script roda (${label})`);
    rmSync(marker);
  }
});

test('a missing object still gives a map, with the reason on stderr', () => {
  const repo = makeRepo(commits);
  const tree = rawGit(repo, ['rev-parse', 'HEAD~1^{tree}']).trim();
  rmSync(join(repo, '.git/objects', tree.slice(0, 2), tree.slice(2)), { force: true });
  const { repoMap, stderr } = readRepoMap(repo);
  assert.equal(repoMap.repo.partial, true);
  assert.deepEqual(fileNames(repoMap), ['x.ts', 'y.ts']);
  assert.match(stderr, /o git log falhou: /);
});

test('a pipe closed early ends quietly', async () => {
  const files = Object.fromEntries(Array.from({ length: 1500 }, (_item, index) => [`arquivo-de-nome-comprido-${index}.ts`, '1\n']));
  const { child, done } = start([makeRepo([{ author: 'Ana', date: '2024-01-01T10:00:00Z', files }]), '--json']);
  child.stdout.once('data', () => child.stdout.destroy());
  const { status, stderr } = await done;
  assert.equal(stderr, '');
  assert.equal(status, 0);
});

test('two runs at once, with a git operation in progress, do not disturb each other', async () => {
  const repo = makeRepo(commits);
  writeFileSync(join(repo, '.git/index.lock'), '');
  const [first, second] = await Promise.all([start([repo, '--no-open']).done, start([repo, '--no-open']).done]);
  assert.equal(first.status, 0, first.stderr);
  assert.equal(second.status, 0, second.stderr);
  const outputs = [first.stdout.trim(), second.stdout.trim()];
  try {
    assert.notEqual(outputs[0], outputs[1]);
    for (const out of outputs) {
      assert.ok(readFileSync(out, 'utf8').endsWith('</html>\n'), out);
    }
  } finally {
    for (const out of outputs) {
      rmSync(join(out, '..'), { recursive: true, force: true });
    }
  }
});

test('Ctrl-C while reading the history leaves the previous file untouched', async () => {
  const bin = tempFolder();
  const reading = join(bin, 'lendo');
  const realGit = execFileSync('/bin/sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  // Um git que para no meio do log, para o Ctrl-C cair sempre no mesmo ponto.
  writeFileSync(join(bin, 'git'), `#!/bin/sh\nfor arg; do [ "$arg" = log ] && { : > "${reading}"; exec sleep 30; }; done\nexec "${realGit}" "$@"\n`);
  chmodSync(join(bin, 'git'), 0o755);
  const out = join(tempFolder(), 'mapa.html');
  writeFileSync(out, 'mapa antigo');

  const { child, done } = start([makeRepo(commits), '--no-open', '-o', out], { PATH: `${bin}:${process.env.PATH}` }, true);
  try {
    for (let waited = 0; !existsSync(reading) && waited < 30_000; waited += 20) {
      await sleep(20);
    }
    assert.ok(existsSync(reading), 'a leitura do histórico começou');
  } finally {
    // Sinal no grupo, como o Ctrl-C do terminal: leva junto o git em andamento.
    process.kill(-child.pid!, 'SIGINT');
  }
  assert.equal((await done).signal, 'SIGINT');
  assert.equal(readFileSync(out, 'utf8'), 'mapa antigo');
});
