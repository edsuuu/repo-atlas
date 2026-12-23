import type { ExtractorFactory } from '../deps.ts';
import { folderOf, joinPath } from './source.ts';

const NOISE = /#[^\n]*|"""[^"\\]*(?:(?:\\[\s\S]|"(?!""))[^"\\]*)*(?:"""|\\?$)|'''[^'\\]*(?:(?:\\[\s\S]|'(?!''))[^'\\]*)*(?:'''|\\?$)|"[^"\\\n]*(?:\\[\s\S][^"\\\n]*)*(?:"|\\?(?=\n|$))|'[^'\\\n]*(?:\\[\s\S][^'\\\n]*)*(?:'|\\?(?=\n|$))/g;
const IMPORT = /(?:^|[;:])[ \t]*import[ \t]+([^\n;]+)/gm;
const FROM_IMPORT = /(?:^|[;:])[ \t]*from[ \t]*(\.*)[ \t]*([\w.]*)[ \t]*\bimport\b[ \t]*(?:\(([^)]*)\)|([^\n;]+))/gm;
const ABSOLUTE_ROOTS = ['', 'src'];

export const pythonExtractor: ExtractorFactory = ({ has }) => {
  const resolve = (roots: string[], name: string): string[] => {
    const module = name.replaceAll('.', '/');
    const candidates = roots.flatMap((root) => [`${joinPath(root, module)}.py`, joinPath(root, module, '__init__.py')]);
    return candidates.filter(has).slice(0, 1);
  };

  return (path, text) => {
    const code = text.replace(NOISE, ' ').replace(/\\\r?\n/g, ' ');
    const imported = [...code.matchAll(IMPORT)].flatMap(([, names]) => readNames(names).flatMap((name) => resolve(ABSOLUTE_ROOTS, name)));
    const from = [...code.matchAll(FROM_IMPORT)].flatMap(([, dots, module, block, line]) => {
      const roots = dots === '' ? ABSOLUTE_ROOTS : [joinPath(folderOf(path), '../'.repeat(dots.length - 1))];
      return readNames(block ?? line).flatMap((name) => {
        const submodule = resolve(roots, module === '' ? name : `${module}.${name}`);
        return submodule.length > 0 ? submodule : resolve(roots, module);
      });
    });
    return [...imported, ...from];
  };
};

function readNames(names: string): string[] {
  return names.split(',').map((name) => name.trim().split(/\s/)[0]).filter((name) => name !== '');
}
