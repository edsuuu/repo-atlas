import { execFileSync, spawn } from 'node:child_process';

const SAFE_OPTIONS = ['--no-pager', '-c', 'core.fsmonitor=false', '-c', 'core.quotepath=off', '-c', 'log.showRoot=true'];
const SAFE_ENV = { GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: '', GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' };
const MAX_OUTPUT = 1024 * 1024 * 1024;
const MAX_STDERR = 64 * 1024;

export class GitError extends Error {
  override name = 'GitError';
}

// O .git/config do repositório lido é entrada hostil: SAFE_OPTIONS e SAFE_ENV impedem que ele execute
// programas ou use a rede. Todo comando git do produto passa por git ou gitLines.
export function git(root: string, args: string[]): string {
  try {
    return execFileSync('git', [...SAFE_OPTIONS, '-C', root, ...args], {
      encoding: 'utf8',
      env: { ...process.env, ...SAFE_ENV },
      maxBuffer: MAX_OUTPUT,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    throw toGitError(error as NodeJS.ErrnoException, String((error as { stderr?: string }).stderr ?? ''));
  }
}

// O readline do Node também quebra em \r e U+2028, que podem aparecer em nomes; aqui só o separador pedido corta.
export async function* gitLines(root: string, args: string[], separator = '\n'): AsyncGenerator<string> {
  const child = spawn('git', [...SAFE_OPTIONS, '-C', root, ...args], {
    env: { ...process.env, ...SAFE_ENV },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let failure: NodeJS.ErrnoException | null = null;
  let stderr = '';
  child.on('error', (error) => { failure = error; });
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
    if (stderr.length < MAX_STDERR) {
      stderr += chunk;
    }
  });
  const closed = new Promise<number | null>((resolve) => { child.on('close', resolve); });

  try {
    let rest = '';
    for await (const chunk of child.stdout.setEncoding('utf8')) {
      const lines = (rest + chunk).split(separator);
      rest = lines.pop() ?? '';
      yield* lines;
    }
    if (rest !== '') {
      yield rest;
    }
    const code = await closed;
    if (failure !== null || code !== 0) {
      throw toGitError(failure, stderr);
    }
  } finally {
    child.kill();
  }
}

function toGitError(cause: NodeJS.ErrnoException | null, stderr: string): GitError {
  if (cause?.code === 'ENOENT') {
    return new GitError('Git não encontrado. Instale o Git (https://git-scm.com) e tente de novo.', { cause });
  }
  const lines = stderr.split('\n');
  const reason = lines.find((line) => /^(fatal|error):/.test(line)) ?? lines[0];
  return new GitError(reason || cause?.message || 'o git terminou com erro', { cause });
}
