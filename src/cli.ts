#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { mkdtempSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { buildRepoMap, type Editor, type RepoMap } from './repo-map.ts';
import { renderHtml } from './html.ts';
import { isPastDate, readActivity } from './scan/activity.ts';
import { findDeps } from './scan/deps.ts';
import { listFiles } from './scan/files.ts';
import { git, GitError } from './scan/git.ts';

declare const VERSION: string;
declare const VIEWER_JS: string;
declare const VIEWER_CSS: string;
declare const ICON: string;

const EDITORS: Editor[] = ['vscode', 'zed', 'cursor'];
const HELP = `repostroll [caminho]            mapa 3D de um repositório Git (padrão: pasta atual)
  -o, --out <arquivo.html>      onde gravar (padrão: uma pasta temporária nova)
      --no-open                 não abre o navegador
      --since <data>            limita o histórico, no formato do git (2024-01-31, "6 months ago")
      --share                   remove caminho local, nomes de autores e nome do ramo
      --editor <vscode|zed|cursor>   editor dos links (padrão: vscode)
      --json                    imprime os dados no stdout e não gera HTML
  -h, --help                    esta ajuda
  -v, --version                 versão
`;

class UsageError extends Error {}

type Options = { folder: string; out: string | null; open: boolean; since: string | null; share: boolean; editor: Editor; json: boolean };

async function main(args: string[]): Promise<void> {
  const { values, positionals } = parseCommandLine(args);
  if (values.help) {
    process.stdout.write(HELP);
    return;
  }
  if (values.version) {
    process.stdout.write(`${VERSION}\n`);
    return;
  }
  const editor = EDITORS.find((name) => name === values.editor);
  if (editor === undefined) {
    throw new UsageError(`editor desconhecido: ${values.editor}. Use ${EDITORS.join(', ')}.`);
  }
  if (positionals.length > 1) {
    throw new UsageError(`só um caminho por vez; recebi ${positionals.length}: ${positionals.join(' ')}`);
  }
  if ([positionals[0], values.out, values.since].includes('')) {
    throw new UsageError('caminho, --out e --since não podem ser vazios.');
  }

  const options: Options = {
    folder: resolve(positionals[0] ?? '.'),
    out: values.out ?? null,
    open: !values['no-open'],
    since: values.since ?? null,
    share: values.share,
    editor,
    json: values.json,
  };
  const repoMap = await scan(options);
  if (options.json) {
    process.stdout.write(`${JSON.stringify(repoMap)}\n`);
    return;
  }
  const file = writeHtml(repoMap, options.out);
  if (!options.share) {
    warn('este arquivo contém o caminho local e nomes de autores; use --share para anexar ou publicar');
  }
  process.stdout.write(`${file}\n`);
  if (options.open) {
    openInBrowser(file);
  }
}

function parseCommandLine(args: string[]) {
  try {
    return parseArgs({
      args,
      allowPositionals: true,
      options: {
        out: { type: 'string', short: 'o' },
        'no-open': { type: 'boolean', default: false },
        since: { type: 'string' },
        share: { type: 'boolean', default: false },
        editor: { type: 'string', default: 'vscode' },
        json: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
        version: { type: 'boolean', short: 'v', default: false },
      },
    });
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException;
    const option = message.match(/'(.+?)'/)?.[1] ?? '';
    const reason = code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION' ? 'opção desconhecida' : 'valor faltando ou sobrando em';
    throw new UsageError(`${reason}: ${option}. Veja repostroll --help.`, { cause: error });
  }
}

async function scan({ folder, since, share, editor }: Options): Promise<RepoMap> {
  if (!statSync(folder, { throwIfNoEntry: false })?.isDirectory()) {
    throw new UsageError(`pasta não encontrada: ${folder}`);
  }
  assertRepository(folder);
  if (since !== null && !isPastDate(folder, since)) {
    throw new UsageError(`não entendi a data "${since}" em --since, ou ela não é anterior a hoje. Use, por exemplo, 2024-01-31 ou "6 months ago".`);
  }
  const files = listFiles(folder);
  if (files.length === 0) {
    throw new UsageError(`nenhum arquivo versionado em ${folder}. Use git add e git commit antes de gerar o mapa.`);
  }
  const activity = await readActivity(folder, since);
  if (activity.partial) {
    const reason = activity.error === null ? 'clone raso, clone sem árvores ou --since' : `o git log falhou: ${activity.error}`;
    warn(`histórico parcial (${reason}); commits lidos: ${activity.commits}`);
  }
  return buildRepoMap({
    name: basename(folder),
    head: git(folder, ['rev-parse', '--short', 'HEAD']).trim(),
    branch: git(folder, ['rev-parse', '--abbrev-ref', 'HEAD']).trim(),
    root: folder,
    editor,
    since,
    share,
    files,
    activity,
    deps: findDeps(files),
  });
}

function assertRepository(folder: string): void {
  try {
    git(folder, ['rev-parse', '--show-toplevel']);
  } catch (error) {
    if (error instanceof GitError && error.message.includes('not a git repository')) {
      throw new UsageError(`${folder} não é um repositório Git. Aponte para a pasta de um repositório ou rode git init nela.`, { cause: error });
    }
    throw error;
  }
  try {
    git(folder, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']);
  } catch (error) {
    throw new UsageError(`${folder} ainda não tem commits. Faça o primeiro commit e rode de novo.`, { cause: error });
  }
}

function writeHtml(repoMap: RepoMap, out: string | null): string {
  const file = out === null
    ? join(mkdtempSync(join(tmpdir(), 'repostroll-')), `${repoMap.repo.name}-${repoMap.repo.head}.html`)
    : resolve(out);
  try {
    writeFileSync(file, renderHtml(repoMap, VIEWER_JS, VIEWER_CSS, ICON));
  } catch (error) {
    throw new UsageError(`não consegui gravar ${file}: ${(error as Error).message}`, { cause: error });
  }
  return file;
}

// No Windows, "start" passaria o nome da pasta pelo cmd, que interpreta & e afins; o explorer recebe o caminho direto.
function openInBrowser(file: string): void {
  const commands: Partial<Record<NodeJS.Platform, string>> = { darwin: 'open', win32: 'explorer' };
  const child = spawn(commands[process.platform] ?? 'xdg-open', [file], { detached: true, stdio: 'ignore' });
  child.on('error', () => warn(`não consegui abrir o navegador; abra o arquivo ${file}`));
  child.unref();
}

function warn(message: string): void {
  process.stderr.write(`aviso: ${message}\n`);
}

// Quem lê pode fechar antes do fim (--json | head): não é erro.
process.stdout.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code !== 'EPIPE') {
    throw error;
  }
});

try {
  await main(process.argv.slice(2));
} catch (error) {
  const expected = error instanceof UsageError || error instanceof GitError;
  process.stderr.write(`${expected ? 'erro' : 'erro inesperado'}: ${(error as Error).message}\n`);
  process.exitCode = expected ? 2 : 1;
}
