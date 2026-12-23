import { posix } from 'node:path';
import type { ExtractorFactory } from '../deps.ts';
import { byFolder, folderOf, joinPath, MAX_PATH_LENGTH, nearest } from './source.ts';

// absolute: escrito com :: na frente, que é sempre nome de crate.
// localName: o nome que o caminho ganha no arquivo quando vem de um use; null em use a::*.
type RustPath = { head: string; names: string[]; absolute: boolean; localName: string | null };
type TomlEntry = { path: string[]; value: string };
type Toml = { entries: TomlEntry[]; values: Map<string, string> };
type Crate = { folder: string; toml: Toml; lib: string | null; roots: string[]; ownName: string };

const NOISE = new RegExp([
  /\/\/[^\n]*/,
  /(?<!\w)[bc]?r(#*)"[\s\S]*?(?:"\1|$)/,
  /"[^"\\]*(?:\\[\s\S][^"\\]*)*(?:"|\\?$)/,
  /'(?:[^'\\\n]|\\(?:u\{\w{1,12}\}|x..|.))'/,
  // pub(in crate::a) é visibilidade, não dependência.
  /\bpub\s*\(\s*in\b[^()]*\)/,
  // Comentário de bloco pode ter outro dentro: quem acha o fim é splitNoise.
  /\/\*/,
].map((part) => part.source).join('|'), 'gu');
const PATH_HEAD = /(?:(?<![\w:>])(::)\s*|(?<![\w:$#]))([A-Za-z_]\w*)::\s*(?=[\w{*])/g;
const PATH_TOKEN = /\s*(?:([A-Za-z_]\w*)(?:(::\s*(?=[\w{*]))|\s+as\s+(\w+))?|([{},*]))/y;
// Limite contra texto hostil: nenhum módulo de verdade chega perto, e sem ele um caminho enorme custa o quadrado do tamanho.
const MAX_DEPTH = 16;
const USE = /\buse\s[\w\s:{},*]*/g;
const DEPENDENCY_TABLES = ['dependencies', 'dev-dependencies', 'build-dependencies'];
const TARGET_TABLES = ['bin', 'test', 'example', 'bench'];
const TARGET_FOLDERS = ['src/bin', 'tests', 'examples', 'benches'];

export const rustExtractor: ExtractorFactory = ({ files, has }) => {
  const manifests = byFolder(files, ['Cargo.toml'], (text, folder) => ({ folder, toml: readToml(text) }));
  const workspaces = new Map([...manifests].filter(([, { toml }]) => toml.entries.some(({ path }) => path[0] === 'workspace')));
  const crates = new Map([...manifests].map(([folder, { toml }]) => [folder, readCrate(folder, toml, has)]));
  const dependencies = new Map([...crates.values()].map((crate) => [crate, readDependencies(crate, crates, workspaces)]));

  // Vale o caminho mais longo que existe: o fim de a::b::Item costuma ser um item, não um módulo.
  const resolveModule = (folder: string, names: string[]): string | undefined => {
    let base = folder;
    let deepest: string | undefined;
    for (const name of names) {
      base = base === '' ? name : `${base}/${name}`;
      if (base.length > MAX_PATH_LENGTH) {
        break;
      }
      deepest = [`${base}.rs`, `${base}/mod.rs`].find(has) ?? deepest;
    }
    return deepest;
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
    const [outerUses, innerUses] = [outer, inner].map((part) => readPaths((part.match(USE) ?? []).join(';')));
    const declared = new Set<string | null>([...code.matchAll(/\bmod\s+(\w+)\s*[;{]/g)].map(([, name]) => name));
    // Depois de use std::fs, fs:: não é mais o crate fs. Só use fs::{self} mantém o nome no próprio crate.
    // ponytail: vale para o arquivo inteiro, mesmo com o use dentro de uma função ou de mod tests; falta aresta, não sobra.
    const imported = [...outerUses, ...innerUses].filter(({ head, names, localName }) => names.length > 0 || localName !== head);
    const taken = new Set([...declared, ...imported.map(({ localName }) => localName)]);

    const resolveSuper = (names: string[]): string | undefined => {
      const extraLevels = names.findIndex((name) => name !== 'super');
      const levels = extraLevels === -1 ? names.length : extraLevels;
      const folder = joinPath(children, '../'.repeat(levels + 1));
      const parent = root !== null && folderOf(root) === folder ? root : [`${folder}.rs`, `${folder}/mod.rs`].find(has);
      return path === root ? undefined : resolveModule(folder, names.slice(levels)) ?? parent;
    };

    const resolvePath = ({ head, names, absolute }: RustPath, localNames: Set<string | null>): string | undefined => {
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
      const lib = localNames.has(head) && !absolute ? undefined : dependencies.get(crate)?.get(head) ?? (isOwnLib ? crate.lib : null);
      return lib ? resolveModule(folderOf(lib), names) ?? lib : undefined;
    };

    // Em texto entre aspas só vale nome de outro crate: #[serde(default = "util::serde::default_true")] e nomes de ação.
    // ponytail: dentro de mod x { … } todo super:: e self:: é ignorado, até o raro super::super::x que sairia do arquivo.
    const isNotRelative = ({ head }: RustPath): boolean => !['self', 'super'].includes(head);
    const uses = [...outerUses, ...innerUses.filter(isNotRelative)];
    const paths = [
      ...readPaths(outer.replace(USE, ';')),
      ...readPaths(inner.replace(USE, ';')).filter(isNotRelative),
      ...readPaths(strings).filter(({ head }) => !['self', 'super', 'crate'].includes(head)),
    ];
    return [
      ...[...outer.matchAll(/\bmod\s+(\w+)\s*;/g)].map(([, name]) => resolveModule(children, [name])),
      ...uses.map((path) => resolvePath(path, declared)),
      ...paths.map((path) => resolvePath(path, taken)),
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
      const [, name, continues, alias, mark] = token;
      const closesPath = mark === '*' || (name !== undefined && continues === undefined);
      if ([',', '}'].includes(mark) && groups.length === 0) {
        break;
      }
      end = PATH_TOKEN.lastIndex;
      if (closesPath) {
        const target = mark === '*' || name === 'self' ? names : [...names, name];
        const localName = mark === '*' ? null : alias ?? target.at(-1) ?? head;
        paths.push({ head, absolute, names: target, localName });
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

function readCrate(folder: string, toml: Toml, has: (path: string) => boolean): Crate {
  const declaredLib = valueOf(toml, ['lib', 'path']);
  const libPath = joinPath(folder, declaredLib ?? 'src/lib.rs');
  const lib = has(libPath) ? libPath : null;
  const declaredRoots = toml.entries
    .filter(({ path }) => path.length === 2 && TARGET_TABLES.includes(path[0]) && path[1] === 'path')
    .map(({ value }) => joinPath(folder, value))
    .filter(has);
  const ownName = valueOf(toml, ['lib', 'name']) ?? valueOf(toml, ['package', 'name']) ?? '';
  return {
    folder,
    toml,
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
function readDependencies(crate: Crate, crates: Map<string, Crate>, workspaces: Map<string, { folder: string; toml: Toml }>): Map<string, string> {
  const libs = new Map<string, string>();
  const workspace = nearest(workspaces, joinPath(crate.folder, 'Cargo.toml'));
  const declare = (table: string[], toml: Toml, folder: string): void => {
    const path = valueOf(toml, [...table, 'path']);
    const target = path === undefined ? undefined : crates.get(joinPath(folder, path));
    if (target === undefined || target.lib === null) {
      return;
    }
    const key = table[table.length - 1].replaceAll('-', '_');
    const isRenamed = valueOf(toml, [...table, 'package']) !== undefined;
    const libName = valueOf(target.toml, ['lib', 'name']);
    libs.set(isRenamed ? key : libName?.replaceAll('-', '_') ?? key, target.lib);
  };

  for (const { path, value } of crate.toml.entries) {
    const table = path.slice(0, -1);
    const isDependency = DEPENDENCY_TABLES.includes(table[table.length - 2]) && (table.length === 2 || (table.length === 4 && table[0] === 'target'));
    if (!isDependency) {
      continue;
    }
    const attribute = path[path.length - 1];
    if (attribute === 'path') {
      declare(table, crate.toml, crate.folder);
    }
    if (attribute === 'workspace' && value === 'true' && workspace !== undefined) {
      declare(['workspace', 'dependencies', table[table.length - 1]], workspace.toml, workspace.folder);
    }
  }
  return libs;
}

function valueOf(toml: Toml, path: string[]): string | undefined {
  return toml.values.get(path.join('\n'));
}

// ponytail: lê linha a linha, sem analisador de TOML; atributo que não está na linha da dependência nem em tabela própria
// não é visto. Trocar por um analisador se a precisão virar queixa.
function readToml(text: string): Toml {
  const entries: TomlEntry[] = [];
  let table: string[] = [];
  for (const rawLine of text.split('\n')) {
    const line = rawLine.replace(/("[^"]*"|'[^']*')|#.*/g, '$1').trim();
    if (line.startsWith('[')) {
      table = readKey(line);
      entries.push({ path: table, value: '' });
      continue;
    }
    const pair = line.match(/^((?:"[^"]*"|'[^']*'|[\w.\- \t])+)=\s*(\S.*)$/);
    if (pair === null) {
      continue;
    }
    const path = [...table, ...readKey(pair[1])];
    entries.push({ path, value: unquote(pair[2]) });
    if (pair[2].startsWith('{')) {
      for (const [, key, value] of pair[2].matchAll(/(?<![\w-])([\w-]+)\s*=\s*("[^"]*"|'[^']*'|\w+)/g)) {
        entries.push({ path: [...path, key], value: unquote(value) });
      }
    }
  }
  // Do fim para o começo: em chave repetida vale a primeira.
  return { entries, values: new Map(entries.toReversed().map(({ path, value }) => [path.join('\n'), value])) };
}

// Nenhuma chave que interessa tem mais de 5 partes; cortar na sexta barra o arquivo hostil sem confundir com elas.
// O tamanho também é cortado: o nome da tabela é copiado para cada linha dela. Os colchetes de [tabela] ficam de fora.
function readKey(key: string): string[] {
  return (key.slice(0, MAX_PATH_LENGTH).match(/"[^"]*"|'[^']*'|[^\s."'[\]]+/g) ?? []).slice(0, 6).map(unquote);
}

function unquote(value: string): string {
  return value.replace(/^(["'])(.*)\1$/, '$2');
}
