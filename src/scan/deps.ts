import type { ScannedFile } from '../repo-map.ts';
import { ecmaExtractor } from './deps/ecma.ts';
import { goExtractor } from './deps/go.ts';
import { phpExtractor } from './deps/php.ts';
import { pythonExtractor } from './deps/python.ts';
import { rustExtractor } from './deps/rust.ts';

export type DepContext = { has(path: string): boolean; files: ScannedFile[] };
export type Extractor = (path: string, text: string) => string[];
export type ExtractorFactory = (context: DepContext) => Extractor;

// Na dúvida, sem aresta: uma aresta errada cria um arquivo central que não existe.
export function findDeps(files: ScannedFile[]): [from: string, to: string][] {
  const paths = new Set(files.map((file) => file.path));
  const context: DepContext = { has: (path) => paths.has(path), files };
  const ecma = ecmaExtractor(context);
  const extractors = new Map<string, Extractor>([
    ['Rust', rustExtractor(context)],
    ['TypeScript', ecma],
    ['JavaScript', ecma],
    ['Python', pythonExtractor(context)],
    ['Go', goExtractor(context)],
    ['PHP', phpExtractor(context)],
  ]);

  const edges: [string, string][] = [];
  for (const { path, lang, text } of files) {
    const extract = extractors.get(lang);
    if (extract === undefined || text === null) {
      continue;
    }
    for (const target of new Set(extract(path, text))) {
      if (target !== path) {
        edges.push([path, target]);
      }
    }
  }
  return edges;
}
