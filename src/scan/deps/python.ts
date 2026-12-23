import type { ExtractorFactory } from '../deps.ts';
import { folderOf, joinPath } from './source.ts';

const NOISE = /#[^\n]*|"""[^"\\]*(?:(?:\\[\s\S]|"(?!""))[^"\\]*)*(?:"""|\\?$)|'''[^'\\]*(?:(?:\\[\s\S]|'(?!''))[^'\\]*)*(?:'''|\\?$)|"[^"\\\n]*(?:\\[\s\S][^"\\\n]*)*(?:"|\\?(?=\n|$))|'[^'\\\n]*(?:\\[\s\S][^'\\\n]*)*(?:'|\\?(?=\n|$))/g;
const IMPORT = /(?:^|[;:]) ?import ([^\n;]+)/gm;
// Lido depois de juntar os espaços em um só: com [ \t]* aqui, dois trechos disputam os mesmos espaços e o custo explode.
// Os limites barram caminho hostil, repetido para cada nome importado.
const FROM_IMPORT = /(?:^|[;:]) ?from ?(\.{0,50}) ?((?:\w[\w.]{0,500})?) ?\bimport\b ?(?:\(([^()]*)\)|([^\n;]+))/gm;
const ABSOLUTE_ROOTS = ['', 'src'];

export const pythonExtractor: ExtractorFactory = ({ has }) => {
  const resolve = (roots: string[], module: string): string[] => {
    const bases = roots.map((root) => [root, module].filter((part) => part !== '').join('/'));
    const candidates = bases.flatMap((base) => [`${base}.py`, base === '' ? '__init__.py' : `${base}/__init__.py`]);
    return candidates.filter(has).slice(0, 1);
  };

  return (path, text) => {
    const code = text.replace(NOISE, ' ').replace(/\\\r?\n/g, ' ').replace(/[ \t]+/g, ' ');
    const imported = [...code.matchAll(IMPORT)].flatMap(([, names]) => readNames(names).flatMap((name) => resolve(ABSOLUTE_ROOTS, name.replaceAll('.', '/'))));
    const from = [...code.matchAll(FROM_IMPORT)].flatMap(([, dots, dotted, block, line]) => {
      const module = dotted.replaceAll('.', '/');
      const roots = dots === '' ? ABSOLUTE_ROOTS : [joinPath(folderOf(path), '../'.repeat(dots.length - 1))];
      return readNames(block ?? line).flatMap((name) => {
        const submodule = resolve(roots, module === '' ? name : `${module}/${name}`);
        return submodule.length > 0 ? submodule : resolve(roots, module);
      });
    });
    return [...imported, ...from];
  };
};

function readNames(names: string): string[] {
  return names.split(',').map((name) => name.trim().split(/\s/)[0]).filter((name) => name !== '');
}
