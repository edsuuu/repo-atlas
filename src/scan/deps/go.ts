import type { ExtractorFactory } from '../deps.ts';
import { byFolder, folderOf, joinPath, nearest, splitStrings } from './source.ts';

const TOKENS = /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|`[^`]*(?:`|$)|"[^"\\\n]*(?:\\[^\n][^"\\\n]*)*(?:"|\\?(?=\n|$))|'[^'\\\n]*(?:\\[^\n][^'\\\n]*)*(?:'|\\?(?=\n|$))/g;

export const goExtractor: ExtractorFactory = ({ files }) => {
  const modules = byFolder(files, ['go.mod'], (text, folder) => ({ folder, name: text.match(/^module\s+"?([^\s"]+)/m)?.[1] }));
  const sources = new Map<string, string[]>();
  for (const { path } of files) {
    if (path.endsWith('.go') && !path.endsWith('_test.go')) {
      const folder = folderOf(path);
      if (!sources.has(folder)) {
        sources.set(folder, []);
      }
      sources.get(folder)!.push(path);
    }
  }

  return (path, text) => {
    const module = nearest(modules, path);
    if (module?.name === undefined) {
      return [];
    }
    const { code, strings } = splitStrings(text, TOKENS);
    const imports = [...code.matchAll(/^import\s*(?:\(([^()]*)\)|(?:[\w.]+\s*)?("\d+"))/gm)].map(([, block, single]) => block ?? single);
    return [...imports.join(' ').matchAll(/"(\d+)"/g)].flatMap(([, index]) => {
      const name = strings[Number(index)];
      const isInternal = name === module.name || name.startsWith(`${module.name}/`);
      return isInternal ? sources.get(joinPath(module.folder, name.slice(module.name!.length + 1))) ?? [] : [];
    });
  };
};
