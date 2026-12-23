import type { ExtractorFactory } from '../deps.ts';
import { asRecord, byFolder, joinPath, nearest, parseJson } from './source.ts';

const NOISE = /\/\/[^\n]*|#(?!\[)[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|<<<[ \t]*(["']?)(\w+)\1[\s\S]*?(?:\n[ \t]*\2\b|$)|"[^"\\]*(?:\\[\s\S][^"\\]*)*(?:"|\\?$)|'[^'\\]*(?:\\[\s\S][^'\\]*)*(?:'|\\?$)/g;

export const phpExtractor: ExtractorFactory = ({ files, has }) => {
  const prefixes = byFolder(files, ['composer.json'], readPrefixes);

  return (path, text) => {
    const known = nearest(prefixes, path) ?? [];
    return usedNames(text.replace(NOISE, ' ').replaceAll('\\', '/')).flatMap((name) => {
      const candidates = known
        .filter(({ prefix }) => name.startsWith(prefix))
        .map(({ prefix, folder }) => joinPath(folder, `${name.slice(prefix.length)}.php`));
      return candidates.find(has) ?? [];
    });
  };
};

// Prefixo e nome usam / no lugar de \, trocado uma vez só. O prefixo mais longo vem primeiro, como no Composer.
function readPrefixes(text: string, folder: string): { prefix: string; folder: string }[] {
  const composer = parseJson(text);
  return [composer.autoload, composer['autoload-dev']]
    .flatMap((autoload) => Object.entries(asRecord(asRecord(autoload)['psr-4'])))
    .flatMap(([prefix, targets]) => [targets].flat()
      .filter((target) => typeof target === 'string')
      .map((target) => ({ prefix: prefix.replaceAll('\\', '/'), folder: joinPath(folder, target) })))
    .sort((first, second) => second.prefix.length - first.prefix.length);
}

function usedNames(code: string): string[] {
  return [...code.matchAll(/\buse\s+(?:(?:function|const)\s+)?([^\s;(){}][^;(){}]*)(?:\{([^{}]*)\})?/g)].flatMap(([, names, group]) => {
    // O corte barra o prefixo hostil, que seria copiado para cada nome do grupo.
    const prefix = names.trim().slice(0, 500);
    const clauses = group === undefined ? names.split(',') : group.split(',').map((name) => prefix + name.trim());
    return clauses.map((name) => name.trim().split(/\s/)[0].replace(/^\//, ''));
  });
}
