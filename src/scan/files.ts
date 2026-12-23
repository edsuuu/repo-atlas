import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import type { ScannedFile } from '../repo-map.ts';
import { git } from './git.ts';

const LANG_BY_EXTENSION: Record<string, string> = {
  '.rs': 'Rust',
  '.ts': 'TypeScript', '.tsx': 'TypeScript', '.mts': 'TypeScript', '.cts': 'TypeScript',
  '.js': 'JavaScript', '.jsx': 'JavaScript', '.mjs': 'JavaScript', '.cjs': 'JavaScript',
  '.py': 'Python', '.go': 'Go', '.php': 'PHP',
  '.c': 'C', '.h': 'C', '.cc': 'C++', '.cpp': 'C++', '.cxx': 'C++', '.hpp': 'C++', '.hh': 'C++',
  '.m': 'Objective-C', '.mm': 'Objective-C', '.swift': 'Swift', '.metal': 'Metal',
  '.java': 'Java', '.kt': 'Kotlin', '.kts': 'Kotlin', '.scala': 'Scala', '.cs': 'C#', '.dart': 'Dart',
  '.rb': 'Ruby', '.ex': 'Elixir', '.exs': 'Elixir', '.erl': 'Erlang', '.hs': 'Haskell', '.lua': 'Lua', '.zig': 'Zig',
  '.sh': 'Shell', '.bash': 'Shell', '.zsh': 'Shell', '.fish': 'Shell', '.ps1': 'PowerShell', '.nix': 'Nix',
  '.html': 'HTML', '.css': 'CSS', '.scss': 'SCSS', '.vue': 'Vue', '.svelte': 'Svelte', '.svg': 'SVG',
  '.md': 'Markdown', '.mdx': 'Markdown', '.json': 'JSON', '.jsonc': 'JSON', '.toml': 'TOML', '.yml': 'YAML', '.yaml': 'YAML',
  '.xml': 'XML', '.sql': 'SQL', '.proto': 'Protocol Buffers', '.graphql': 'GraphQL', '.scm': 'Scheme',
};
const LANGS_WITH_EXTRACTOR = ['Rust', 'TypeScript', 'JavaScript', 'Python', 'Go', 'PHP'];
const MANIFESTS = ['Cargo.toml', 'package.json', 'tsconfig.json', 'jsconfig.json', 'go.mod', 'composer.json'];
const MAX_TEXT_BYTES = 1024 * 1024;
const BINARY_PROBE_BYTES = 8 * 1024;
const NEWLINE = 10;

export function listFiles(root: string): ScannedFile[] {
  const paths = git(root, ['ls-files', '-z', '--deduplicate']).split('\0').filter((path) => path !== '');
  const realRoot = realpathSync(root);
  const realFolders = new Map<string, boolean>();

  return paths.map((path) => {
    const folder = dirname(path);
    let isReal = realFolders.get(folder);
    if (isReal === undefined) {
      isReal = isRealFolder(realRoot, folder);
      realFolders.set(folder, isReal);
    }
    const extension = extname(path).toLowerCase();
    const lang = Object.hasOwn(LANG_BY_EXTENSION, extension) ? LANG_BY_EXTENSION[extension] : 'outros';
    const content = isReal ? readRegularFile(join(realRoot, path)) : null;
    if (content === null) {
      return { path, lines: 0, bytes: 0, lang, text: null };
    }
    if (content.subarray(0, BINARY_PROBE_BYTES).includes(0)) {
      return { path, lines: 0, bytes: content.length, lang, text: null };
    }
    const wantsText = LANGS_WITH_EXTRACTOR.includes(lang) || MANIFESTS.includes(basename(path));
    const text = wantsText && content.length <= MAX_TEXT_BYTES ? content.toString('utf8') : null;
    return { path, lines: countLines(content), bytes: content.length, lang, text };
  });
}

// Uma pasta trocada por link simbólico no disco levaria a leitura para fora do repositório.
function isRealFolder(realRoot: string, folder: string): boolean {
  try {
    return realpathSync(join(realRoot, folder)) === join(realRoot, folder);
  } catch {
    return false;
  }
}

// Arquivo ausente, ilegível, link simbólico ou submódulo continua no mapa, sem linhas.
// ponytail: lê o arquivo inteiro; acima de 2 GiB o Node recusa e ele fica sem linhas. Ler em blocos se alguém precisar.
function readRegularFile(path: string): Buffer | null {
  try {
    return lstatSync(path).isFile() ? readFileSync(path) : null;
  } catch {
    return null;
  }
}

function countLines(content: Buffer): number {
  let lines = 0;
  let position = content.indexOf(NEWLINE);
  while (position !== -1) {
    lines += 1;
    position = content.indexOf(NEWLINE, position + 1);
  }
  return lines;
}
