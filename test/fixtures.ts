import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export type FixtureCommit = { author: string; date: string; files: Record<string, string | Uint8Array | null> };

const created: string[] = [];
process.on('exit', () => {
  for (const folder of created) {
    rmSync(folder, { recursive: true, force: true });
  }
});

export function tempFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), 'repo-atlas-'));
  created.push(folder);
  return folder;
}

// Git cru, sem nenhuma proteção do produto: é o controle dos testes de segurança.
export function rawGit(repo: string, args: string[], env: Record<string, string> = {}, input?: string): string {
  const { GIT_NO_LAZY_FETCH: _ignored, ...inherited } = process.env;
  return execFileSync('git', ['-C', repo, ...args], {
    encoding: 'utf8',
    input,
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...inherited, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', ...identity('Ana', '2024-01-01T00:00:00Z'), ...env },
  });
}

export function makeRepo(commits: FixtureCommit[]): string {
  const repo = tempFolder();
  rawGit(repo, ['init', '-q', '-b', 'main']);
  rawGit(repo, ['config', 'uploadpack.allowFilter', 'true']);
  for (const commit of commits) {
    addCommit(repo, commit);
  }
  return repo;
}

export function addCommit(repo: string, commit: FixtureCommit): void {
  for (const [path, content] of Object.entries(commit.files)) {
    const target = join(repo, path);
    if (content === null) {
      rmSync(target);
      continue;
    }
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  rawGit(repo, ['add', '-A']);
  rawGit(repo, ['commit', '-q', '-m', 'exemplo'], identity(commit.author, commit.date));
}

export function cloneRepo(repo: string, options: string[]): string {
  const folder = join(tempFolder(), 'clone');
  rawGit(repo, ['clone', '-q', ...options, `file://${repo}`, folder]);
  return folder;
}

// Commit com assinatura falsa: basta o cabeçalho gpgsig para o Git chamar o programa de verificação.
export function addSignedCommit(repo: string): void {
  const [header, ...message] = rawGit(repo, ['cat-file', 'commit', 'HEAD']).split('\n\n');
  const parent = rawGit(repo, ['rev-parse', 'HEAD']).trim();
  const signature = 'gpgsig -----BEGIN PGP SIGNATURE-----\n \n ZmFsc2E=\n -----END PGP SIGNATURE-----';
  const headerWithParent = header.replace(/(parent .+\n)*author/, `parent ${parent}\nauthor`);
  const commit = `${headerWithParent}\n${signature}\n\n${message.join('\n\n')}`;
  const hash = rawGit(repo, ['hash-object', '-t', 'commit', '-w', '--stdin'], {}, commit).trim();
  rawGit(repo, ['update-ref', 'HEAD', hash]);
}

export function markerScript(): { script: string; marker: string } {
  const folder = tempFolder();
  const script = join(folder, 'script.sh');
  const marker = join(folder, 'executou');
  writeFileSync(script, `#!/bin/sh\ntouch "${marker}"\nexit 1\n`);
  chmodSync(script, 0o755);
  return { script, marker };
}

export function hostileConfig(repo: string): string {
  const { script, marker } = markerScript();
  rawGit(repo, ['config', 'log.showSignature', 'true']);
  const keys = [
    'gpg.program', 'gpg.ssh.program', 'gpg.x509.program', 'diff.external', 'diff.sql.textconv', 'diff.sql.command',
    'filter.sql.process', 'core.pager', 'pager.log', 'core.sshCommand', 'core.askPass', 'credential.helper',
  ];
  for (const key of keys) {
    rawGit(repo, ['config', key, script]);
  }
  rawGit(repo, ['config', 'alias.log', `!${script}`]);
  rawGit(repo, ['config', 'alias.ls-files', `!${script}`]);
  rawGit(repo, ['config', 'core.fsmonitor', script]);
  rmSync(marker, { force: true });
  return marker;
}

function identity(author: string, date: string): Record<string, string> {
  const email = `${author.toLowerCase()}@example.com`;
  return {
    GIT_AUTHOR_NAME: author, GIT_AUTHOR_EMAIL: email, GIT_AUTHOR_DATE: date,
    GIT_COMMITTER_NAME: author, GIT_COMMITTER_EMAIL: email, GIT_COMMITTER_DATE: date,
  };
}
