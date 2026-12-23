import { posix } from 'node:path';
import type { ExtractorFactory } from '../deps.ts';
import { asRecord, byFolder, folderOf, joinPath, nearest, parseJson, splitStrings } from './source.ts';

type Package = { folder: string; name: unknown; entries: string[]; dependencies: Set<string> };
type Alias = { before: string; after: string | null; targets: string[] };

const TOKENS = new RegExp([
  /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/,
  /"[^"\\\n]*(?:\\[\s\S][^"\\\n]*)*(?:"|\\?(?=\n|$))/,
  /'[^'\\\n]*(?:\\[\s\S][^'\\\n]*)*(?:'|\\?(?=\n|$))/,
  /`[^`\\]*(?:\\[\s\S][^`\\]*)*(?:`|\\?$)/,
  // Expressão regular literal: barra depois de algo que não pode terminar um valor. Sem fim, vai até o fim da linha,
  // para o texto hostil não ser relido a partir de cada barra.
  /\/(?<=(?:^|[(,=:[!&|?{};\n]|\breturn)[ \t]*\/)(?:[^\\/[\n]|\\[^\n]|\[(?:[^\]\\\n]|\\[^\n])*(?:\]|\\?(?=\n|$)))+(?:\/|\\?(?=\n|$))/,
].map((part) => part.source).join('|'), 'g');
const IMPORT = /(?<![.\w$])(?:(?:from|import)\s*"(\d+)"|(?:import|require)\s*\(\s*"(\d+)"\s*[,)])/g;
const EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'];
const SOURCES_BY_OUTPUT: Record<string, string[]> = { '.js': ['.ts', '.tsx'], '.jsx': ['.tsx'], '.mjs': ['.mts'], '.cjs': ['.cts'] };
const DEPENDENCY_SECTIONS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'];

export const ecmaExtractor: ExtractorFactory = ({ files, has }) => {
  const aliases = byFolder(files, ['tsconfig.json', 'jsconfig.json'], readAliases);
  const packages = byFolder(files, ['package.json'], readPackage);
  const packageByName = new Map<unknown, Package | 'repetido'>();
  for (const item of packages.values()) {
    packageByName.set(item.name, packageByName.has(item.name) ? 'repetido' : item);
  }

  const resolveModule = (base: string): string | undefined => {
    const extension = posix.extname(base);
    const stem = base.slice(0, base.length - extension.length);
    const swapped = Object.hasOwn(SOURCES_BY_OUTPUT, extension) ? SOURCES_BY_OUTPUT[extension] : [];
    return [
      base,
      ...swapped.map((source) => stem + source),
      ...EXTENSIONS.map((added) => base + added),
      ...EXTENSIONS.map((added) => joinPath(base, `index${added}`)),
    ].find(has);
  };

  const resolveAlias = (path: string, specifier: string): string | undefined => {
    const alias = nearest(aliases, path)?.find(({ before, after }) => (after === null
      ? specifier === before
      : specifier.length >= before.length + after.length && specifier.startsWith(before) && specifier.endsWith(after)));
    if (alias === undefined) {
      return undefined;
    }
    const matched = specifier.slice(alias.before.length, specifier.length - (alias.after ?? '').length);
    return firstResolved(alias.targets.map((target) => joinPath(target.replace('*', () => matched))));
  };

  const resolvePackage = (path: string, specifier: string): string | undefined => {
    const parts = specifier.split('/');
    const name = parts.splice(0, specifier.startsWith('@') ? 2 : 1).join('/');
    const target = packageByName.get(name);
    if (target === undefined || target === 'repetido' || !nearest(packages, path)?.dependencies.has(name)) {
      return undefined;
    }
    const inside = parts.length === 0 ? [...target.entries, 'src/index', 'index'] : [parts.join('/'), `src/${parts.join('/')}`];
    return firstResolved(inside.map((entry) => joinPath(target.folder, entry)));
  };

  const firstResolved = (bases: string[]): string | undefined => bases.map(resolveModule).find((found) => found !== undefined);

  return (path, text) => {
    const { code, strings } = splitStrings(text, TOKENS);
    return [...code.matchAll(IMPORT)].flatMap(([, fromIndex, callIndex]) => {
      const specifier = strings[Number(fromIndex ?? callIndex)];
      const target = /^\.\.?(\/|$)/.test(specifier)
        ? resolveModule(joinPath(folderOf(path), specifier))
        : resolveAlias(path, specifier) ?? resolvePackage(path, specifier);
      return target ?? [];
    });
  };
};

// Como no TypeScript: nome exato antes de curinga e, entre curingas, o prefixo mais longo.
// ponytail: não segue "extends"; quem herda "paths" de outro tsconfig fica sem essas arestas. Seguir a cadeia se fizer falta.
function readAliases(text: string, folder: string): Alias[] {
  const options = asRecord(parseJson(text).compilerOptions);
  const base = joinPath(folder, typeof options.baseUrl === 'string' ? options.baseUrl : '');
  return Object.entries(asRecord(options.paths))
    .map(([pattern, targets]) => {
      const [before, after = null] = pattern.split('*');
      const known = [targets].flat().filter((target) => typeof target === 'string');
      return { before, after, targets: known.map((target) => joinPath(base, target)) };
    })
    .sort((first, second) => Number(first.after !== null) - Number(second.after !== null) || second.before.length - first.before.length);
}

function readPackage(text: string, folder: string): Package {
  const manifest = parseJson(text);
  const mainExport = typeof manifest.exports === 'string' ? manifest.exports : asRecord(manifest.exports)['.'];
  return {
    folder,
    name: manifest.name,
    entries: [manifest.main, manifest.module, mainExport].filter((entry) => typeof entry === 'string'),
    dependencies: new Set(DEPENDENCY_SECTIONS.flatMap((section) => Object.keys(asRecord(manifest[section])))),
  };
}
