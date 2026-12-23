import { posix } from 'node:path';
import type { ExtractorFactory } from '../deps.ts';
import { byFolder, folderOf, joinPath, nearest } from './source.ts';

// absolute: escrito com :: na frente, que é sempre nome de crate.
type RustPath = { head: string; names: string[]; absolute: boolean };
type TomlEntry = { path: string[]; value: string };
type Crate = { folder: string; entries: TomlEntry[]; lib: string | null; roots: string[]; ownName: string };

const NOISE = new RegExp([
  /\/\/[^\n]*/,
  /(?<!\w)[bc]?r(#*)"[\s\S]*?(?:"\1|$)/,
  /"[^"\\]*(?:\\[\s\S][^"\\]*)*(?:"|\\?$)/,
  /'(?:[^'\\\n]|\\(?:u\{[^}\n]*\}|x..|.))'/,
  // pub(in crate::a) é visibilidade, não dependência.
  /\bpub\s*\(\s*in\b[^)]*\)/,
  // Comentário de bloco pode ter outro dentro: quem acha o fim é splitNoise.
  /\/\*/,
].map((part) => part.source).join('|'), 'gu');
const PATH_HEAD = /(?:(?<![\w:>])(::)\s*|(?<![\w:$#]))([A-Za-z_]\w*)::\s*(?=[\w{*])/g;
const PATH_TOKEN = /\s*(?:([A-Za-z_]\w*)(?:(::\s*(?=[\w{*]))|\s+as\s+\w+)?|([{},*]))/y;
// Limite contra texto hostil: nenhum módulo de verdade chega perto, e sem ele a::a::a::… custa memória ao quadrado.
const MAX_DEPTH = 32;
const DEPENDENCY_TABLES = ['dependencies', 'dev-dependencies', 'build-dependencies'];
const TARGET_TABLES = ['bin', 'test', 'example', 'bench'];
const TARGET_FOLDERS = ['src/bin', 'tests', 'examples', 'benches'];

export const rustExtractor: ExtractorFactory = ({ files, has }) => {
  const manifests = byFolder(files, ['Cargo.toml'], (text, folder) => ({ folder, entries: readToml(text) }));
  const workspaces = new Map([...manifests].filter(([, { entries }]) => entries.some(({ path }) => path[0] === 'workspace')));
  const crates = new Map([...manifests].map(([folder, { entries }]) => [folder, readCrate(folder, entries, has)]));
  const dependencies = new Map([...crates.values()].map((crate) => [crate, readDependencies(crate, crates, workspaces)]));

  // Do caminho mais longo ao mais curto: o fim de a::b::Item costuma ser um item, não um módulo.
  const resolveModule = (folder: string, names: string[]): string | undefined => {
    for (let length = names.length; length > 0; length -= 1) {
      const base = joinPath(folder, ...names.slice(0, length));
      const found = [`${base}.rs`, `${base}/mod.rs`].find(has);
      if (found !== undefined) {
        return found;
      }
    }
    return undefined;
  };

  return (path, text) => {
    const crate = nearest(crates, path);
    if (crate === undefined) {
      return [];
    }
    const root = rootOf(path, crate, has);
    const children = path === root || posix.basename(path) === 'mod.rs' ? folderOf(path) : path.replace(/\.rs$/, '');
    const { code, strings } = splitNoise(text);
    const { outer, inner } = splitInlineModules(code);
    const declared = new Set([...code.matchAll(/\bmod\s+(\w+)\s*[;{]/g)].map(([, name]) => name));

    const resolveSuper = (names: string[]): string | undefined => {
      const extraLevels = names.findIndex((name) => name !== 'super');
      const levels = extraLevels === -1 ? names.length : extraLevels;
      const folder = joinPath(children, '../'.repeat(levels + 1));
      const parent = root !== null && folderOf(root) === folder ? root : [`${folder}.rs`, `${folder}/mod.rs`].find(has);
      return path === root ? undefined : resolveModule(folder, names.slice(levels)) ?? parent;
    };

    const resolvePath = ({ head, names, absolute }: RustPath): string | undefined => {
      if (head === 'crate') {
        return root === null ? undefined : resolveModule(folderOf(root), names) ?? root;
      }
      if (head === 'self') {
        return resolveModule(children, names);
      }
      if (head === 'super') {
        return resolveSuper(names);
      }
      const isOwnLib = head === crate.ownName && root !== crate.lib;
      const lib = declared.has(head) && !absolute ? undefined : dependencies.get(crate)?.get(head) ?? (isOwnLib ? crate.lib : null);
      return lib ? resolveModule(folderOf(lib), names) ?? lib : undefined;
    };

    // Em texto entre aspas só vale nome de outro crate: #[serde(default = "util::serde::default_true")] e nomes de ação.
    // ponytail: dentro de mod x { … } todo super:: e self:: é ignorado, até o raro super::super::x que sairia do arquivo.
    const paths = [
      ...readPaths(outer),
      ...readPaths(inner).filter(({ head }) => !['self', 'super'].includes(head)),
      ...readPaths(strings).filter(({ head }) => !['self', 'super', 'crate'].includes(head)),
    ];
    return [
      ...[...outer.matchAll(/\bmod\s+(\w+)\s*;/g)].map(([, name]) => resolveModule(children, [name])),
      ...paths.map(resolvePath),
    ].filter((target) => target !== undefined);
  };
};

function splitNoise(text: string): { code: string; strings: string } {
  let code = '';
  let strings = '';
  let position = 0;
  NOISE.lastIndex = 0;
  for (let match = NOISE.exec(text); match !== null; match = NOISE.exec(text)) {
    code += `${text.slice(position, match.index)} `;
    if (/^[bcr"]/.test(match[0])) {
      strings += `${match[0]}\n`;
    }
    position = match[0] === '/*' ? closingIndex(text, NOISE.lastIndex, /\/\*|\*\//g, '/*') : NOISE.lastIndex;
    NOISE.lastIndex = position;
  }
  return { code: code + text.slice(position), strings };
}

function closingIndex(text: string, start: number, marks: RegExp, open: string): number {
  let depth = 1;
  marks.lastIndex = start;
  for (let match = marks.exec(text); match !== null; match = marks.exec(text)) {
    depth += match[0] === open ? 1 : -1;
    if (depth === 0) {
      return marks.lastIndex;
    }
  }
  return text.length;
}

function splitInlineModules(code: string): { outer: string; inner: string } {
  const opening = /\bmod\s+\w+\s*\{/g;
  let outer = '';
  let inner = '';
  let position = 0;
  for (let match = opening.exec(code); match !== null; match = opening.exec(code)) {
    const end = closingIndex(code, opening.lastIndex, /[{}]/g, '{');
    outer += `${code.slice(position, match.index)} `;
    inner += `${code.slice(opening.lastIndex, end)} `;
    position = end;
    opening.lastIndex = end;
  }
  return { outer: outer + code.slice(position), inner };
}

// Lê todo caminho a::b, com ou sem use, abrindo os grupos: a::{b, c::d} vira a::b e a::c::d.
function readPaths(code: string): RustPath[] {
  const paths: RustPath[] = [];
  PATH_HEAD.lastIndex = 0;
  for (let match = PATH_HEAD.exec(code); match !== null; match = PATH_HEAD.exec(code)) {
    const absolute = match[1] !== undefined;
    const head = match[2];
    const groups: string[][] = [];
    let names: string[] = [];
    let end = PATH_HEAD.lastIndex;
    PATH_TOKEN.lastIndex = end;
    for (let token = PATH_TOKEN.exec(code); token !== null; token = PATH_TOKEN.exec(code)) {
      const [, name, continues, mark] = token;
      const closesPath = mark === '*' || (name !== undefined && continues === undefined);
      if ([',', '}'].includes(mark) && groups.length === 0) {
        break;
      }
      end = PATH_TOKEN.lastIndex;
      if (closesPath) {
        paths.push({ head, absolute, names: mark === '*' || name === 'self' ? names : [...names, name] });
      } else if (name !== undefined && names.length < MAX_DEPTH) {
        names.push(name);
      } else if (mark === '{') {
        groups.push(names);
      } else if (mark === '}') {
        groups.pop();
      }
      if (groups.length === 0 && (closesPath || mark === '}')) {
        break;
      }
      if (mark !== undefined && mark !== '*') {
        names = [...groups[groups.length - 1]];
      }
    }
    PATH_HEAD.lastIndex = end;
  }
  return paths;
}

function readCrate(folder: string, entries: TomlEntry[], has: (path: string) => boolean): Crate {
  const declaredLib = valueOf(entries, ['lib', 'path']);
  const libPath = joinPath(folder, declaredLib ?? 'src/lib.rs');
  const lib = has(libPath) ? libPath : null;
  const declaredRoots = entries
    .filter(({ path }) => path.length === 2 && TARGET_TABLES.includes(path[0]) && path[1] === 'path')
    .map(({ value }) => joinPath(folder, value));
  const ownName = valueOf(entries, ['lib', 'name']) ?? valueOf(entries, ['package', 'name']) ?? '';
  return {
    folder,
    entries,
    lib,
    roots: [lib ?? [], joinPath(folder, 'src/main.rs'), joinPath(folder, 'build.rs'), declaredRoots].flat(),
    ownName: ownName.replaceAll('-', '_'),
  };
}

// Raiz do alvo (lib, binário, teste, exemplo) a que o arquivo pertence; null quando não dá para saber,
// como em tests/comum/mod.rs, que cada teste da pasta inclui por conta própria.
function rootOf(path: string, crate: Crate, has: (path: string) => boolean): string | null {
  let folder = folderOf(path);
  const isOwnRoot = crate.roots.includes(path) || posix.basename(path) === 'main.rs'
    || TARGET_FOLDERS.some((target) => joinPath(crate.folder, target) === folder);
  if (isOwnRoot) {
    return path;
  }
  while (true) {
    const root = [...crate.roots, joinPath(folder, 'main.rs')].find((candidate) => folderOf(candidate) === folder && has(candidate));
    if (root !== undefined || folder === crate.folder) {
      return root ?? null;
    }
    folder = folderOf(folder);
  }
}

// Só vale dependência com pasta declarada: um crate do repositório com o nome de uma dependência externa não conta.
function readDependencies(crate: Crate, crates: Map<string, Crate>, workspaces: Map<string, { folder: string; entries: TomlEntry[] }>): Map<string, string> {
  const libs = new Map<string, string>();
  const workspace = nearest(workspaces, joinPath(crate.folder, 'Cargo.toml'));
  const declare = (table: string[], entries: TomlEntry[], folder: string): void => {
    const path = valueOf(entries, [...table, 'path']);
    const target = path === undefined ? undefined : crates.get(joinPath(folder, path));
    if (target === undefined || target.lib === null) {
      return;
    }
    const key = table[table.length - 1].replaceAll('-', '_');
    const isRenamed = valueOf(entries, [...table, 'package']) !== undefined;
    const libName = valueOf(target.entries, ['lib', 'name']);
    libs.set(isRenamed ? key : libName?.replaceAll('-', '_') ?? key, target.lib);
  };

  for (const { path, value } of crate.entries) {
    const table = path.slice(0, -1);
    const isDependency = DEPENDENCY_TABLES.includes(table[table.length - 2]) && (table.length === 2 || (table.length === 4 && table[0] === 'target'));
    if (!isDependency) {
      continue;
    }
    const attribute = path[path.length - 1];
    if (attribute === 'path') {
      declare(table, crate.entries, crate.folder);
    }
    if (attribute === 'workspace' && value === 'true' && workspace !== undefined) {
      declare(['workspace', 'dependencies', table[table.length - 1]], workspace.entries, workspace.folder);
    }
  }
  return libs;
}

function valueOf(entries: TomlEntry[], path: string[]): string | undefined {
  return entries.find((entry) => entry.path.length === path.length && entry.path.every((part, index) => part === path[index]))?.value;
}

// ponytail: lê linha a linha, sem analisador de TOML; atributo que não está na linha da dependência nem em tabela própria
// não é visto. Trocar por um analisador se a precisão virar queixa.
function readToml(text: string): TomlEntry[] {
  const entries: TomlEntry[] = [];
  let table: string[] = [];
  for (const rawLine of text.split('\n')) {
    const line = rawLine.replace(/("[^"]*"|'[^']*')|#.*/g, '$1').trim();
    if (line.startsWith('[')) {
      table = readKey(line.replace(/^\[+|\]+$/g, ''));
      entries.push({ path: table, value: '' });
      continue;
    }
    const pair = line.match(/^((?:"[^"]*"|'[^']*'|[\w.\- \t])+)=\s*(.+)$/);
    if (pair === null) {
      continue;
    }
    const path = [...table, ...readKey(pair[1])];
    entries.push({ path, value: unquote(pair[2]) });
    if (pair[2].startsWith('{')) {
      for (const [, key, value] of pair[2].matchAll(/([\w-]+)\s*=\s*("[^"]*"|'[^']*'|\w+)/g)) {
        entries.push({ path: [...path, key], value: unquote(value) });
      }
    }
  }
  return entries;
}

function readKey(key: string): string[] {
  return (key.match(/"[^"]*"|'[^']*'|[^\s."']+/g) ?? []).map(unquote);
}

function unquote(value: string): string {
  return value.replace(/^(["'])(.*)\1$/, '$2');
}
