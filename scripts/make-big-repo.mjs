// Uso: node scripts/make-big-repo.mjs <pasta nova> <quantidade de arquivos>
// Cria um repositório Git com um commit, para os testes de escala.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';

const FILES_PER_FOLDER = 100;
const FOLDERS_PER_AREA = 50;

const [folder, count] = process.argv.slice(2);
const total = Number(count);
if (!folder || !Number.isInteger(total) || total < 1) {
  process.stderr.write('uso: node scripts/make-big-repo.mjs <pasta nova> <quantidade de arquivos>\n');
  process.exit(2);
}
mkdirSync(folder, { recursive: true });
if (readdirSync(folder).length > 0) {
  process.stderr.write(`erro: ${folder} não está vazia; o script só escreve em pasta nova.\n`);
  process.exit(2);
}

const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
const git = (args, input) => execFileSync('git', ['-C', folder, ...args], { env, input, stdio: ['pipe', 'inherit', 'inherit'] });

// Cada arquivo importa o anterior da mesma pasta e tem de 1 a 40 linhas: o mapa ganha arestas e áreas diferentes.
const commit = ['commit refs/heads/main\ncommitter Ana <ana@example.com> 1704067200 +0000\ndata 4\nbig\n'];
for (let index = 0; index < total; index += 1) {
  const inFolder = Math.floor(index / FILES_PER_FOLDER);
  const path = `area${Math.floor(inFolder / FOLDERS_PER_AREA)}/mod${inFolder % FOLDERS_PER_AREA}/f${index}.ts`;
  const first = index % FILES_PER_FOLDER === 0 ? '' : `import './f${index - 1}';\n`;
  const content = first + 'export const x = 1;\n'.repeat((index * 7919) % 40 + 1);
  commit.push(`M 100644 inline ${path}\ndata ${content.length}\n${content}\n`);
}

git(['init', '-q', '-b', 'main']);
git(['fast-import', '--quiet'], commit.join(''));
git(['reset', '-q', '--hard']);
