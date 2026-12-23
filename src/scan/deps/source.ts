import { posix } from 'node:path';
import type { ScannedFile } from '../../repo-map.ts';

// Nenhum caminho de verdade chega perto. Sem o corte, um caminho enorme num manifesto é copiado a cada importação que passa por ele.
export const MAX_PATH_LENGTH = 500;

// A raiz do repositório é a pasta '', sem ponto nem barra sobrando.
export function joinPath(...parts: string[]): string {
  const path = posix.join(...parts.map((part) => part.slice(0, MAX_PATH_LENGTH))).replace(/\/$/, '');
  return path === '.' ? '' : path;
}

export function folderOf(path: string): string {
  return joinPath(path, '..');
}

export function byFolder<T>(files: ScannedFile[], names: string[], parse: (text: string, folder: string) => T): Map<string, T> {
  const parsed = new Map<string, T>();
  for (const { path, text } of files) {
    if (text !== null && names.includes(posix.basename(path))) {
      parsed.set(folderOf(path), parse(text, folderOf(path)));
    }
  }
  return parsed;
}

export function nearest<T>(folders: Map<string, T>, path: string): T | undefined {
  let folder = path;
  while (folder !== '') {
    folder = folderOf(folder);
    const found = folders.get(folder);
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}

// Troca cada texto entre aspas pelo número dele e apaga o resto que casar (comentários):
// o que parece código dentro de um texto deixa de ser visto.
export function splitStrings(source: string, tokens: RegExp): { code: string; strings: string[] } {
  const strings: string[] = [];
  const code = source.replace(tokens, (token) => {
    const isFixedText = /^["'`]/.test(token) && !token.includes('${');
    return isFixedText ? `"${strings.push(token.slice(1, -1)) - 1}"` : ' ';
  });
  return { code, strings };
}

// Aceita comentário, vírgula sobrando e BOM, como o tsconfig.json. Manifesto quebrado vale como vazio.
export function parseJson(text: string): Record<string, unknown> {
  const keepString = (token: string): string => (token.startsWith('"') ? token : ' ');
  const plain = text
    .replace(/^\uFEFF/, '')
    .replace(/"[^"\\\n]*(?:\\[^\n][^"\\\n]*)*(?:"|\\?(?=\n|$))|\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/g, keepString)
    .replace(/"[^"\\\n]*(?:\\[^\n][^"\\\n]*)*(?:"|\\?(?=\n|$))|,(?=\s*[}\]])/g, keepString);
  try {
    return asRecord(JSON.parse(plain));
  } catch {
    return {};
  }
}

export function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : {};
}
