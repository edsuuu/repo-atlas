import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import type { ScannedFile } from '../src/repo-map.ts';
import { findDeps } from '../src/scan/deps.ts';
import { listFiles } from '../src/scan/files.ts';
import { rawGit, tempFolder } from './fixtures.ts';

const zed = process.env.ZED_REPO;
const skipZed = zed === undefined && 'defina ZED_REPO';

const expectedByLanguage: Record<string, string[]> = {
  rust: [
    'app/examples/demo.rs > app/src/lib.rs',
    'app/src/b.rs > app/src/irmao.rs',
    'app/src/chaves.rs > app/src/irmao.rs',
    'app/src/externos.rs > core/src/mod_x.rs',
    'app/src/externos.rs > my-core/src/lib.rs',
    'app/src/externos.rs > nomeado/src/lib.rs',
    'app/src/externos.rs > renomeado/src/lib.rs',
    'app/src/externos.rs > so-unix/src/lib.rs',
    'app/src/externos.rs > util/src/lib.rs',
    'app/src/interno.rs > app/src/a.rs',
    'app/src/lib.rs > app/src/a.rs',
    'app/src/lib.rs > app/src/b.rs',
    'app/src/lib.rs > app/src/chaves.rs',
    'app/src/lib.rs > app/src/externos.rs',
    'app/src/lib.rs > app/src/interno.rs',
    'app/src/lib.rs > app/src/irmao.rs',
    'app/src/lib.rs > app/src/pasta/mod.rs',
    'app/src/lib.rs > app/src/raiz.rs',
    'app/src/main.rs > app/src/lib.rs',
    'app/src/pasta/fundo.rs > app/src/a.rs',
    'app/src/pasta/fundo.rs > app/src/pasta/vizinho.rs',
    'app/src/pasta/mod.rs > app/src/pasta/fundo.rs',
    'app/src/pasta/mod.rs > app/src/pasta/vizinho.rs',
    'app/src/pasta/vizinho.rs > app/src/lib.rs',
    'app/src/pasta/vizinho.rs > app/src/pasta/mod.rs',
    'app/src/raiz.rs > app/src/a.rs',
    'app/src/raiz.rs > app/src/irmao.rs',
    'app/src/raiz.rs > app/src/lib.rs',
    'app/src/raiz.rs > app/src/pasta/fundo.rs',
    'app/src/raiz.rs > util/src/lib.rs',
    'app/tests/comum/mod.rs > app/src/lib.rs',
    'app/tests/fs_do_crate.rs > fs/src/lib.rs',
    'app/tests/fs_renomeado.rs > fs/src/lib.rs',
    'app/tests/fs_vira_apelido.rs > renomeado/src/lib.rs',
    'app/tests/it.rs > app/src/irmao.rs',
    'app/tests/it.rs > app/tests/comum/mod.rs',
    'core/src/core.rs > core/src/mod_x.rs',
    'sozinho/src/main.rs > sozinho/src/sozinho.rs',
    'sozinho/src/main.rs > sozinho/src/util.rs',
    'sozinho/src/sozinho.rs > util/src/lib.rs',
  ],
  ecma: [
    'esm/main.ts > esm/v.tsx',
    'esm/main.ts > esm/w.js',
    'esm/main.ts > esm/x.ts',
    'esm/main.ts > esm/y.mts',
    'esm/main.ts > esm/z.tsx',
    'src/main.ts > packages/cfg/lib/main.js',
    'src/main.ts > packages/ui/src/button.tsx',
    'src/main.ts > packages/ui/src/index.ts',
    'src/main.ts > src/a.ts',
    'src/main.ts > src/b.js',
    'src/main.ts > src/c.cjs',
    'src/main.ts > src/d.tsx',
    'src/main.ts > src/depois-da-regex.ts',
    'src/main.ts > src/efeito.css',
    'src/main.ts > src/lib/z.ts',
    'src/main.ts > src/pasta/index.ts',
  ],
  python: [
    'main.py > pkg/__init__.py',
    'main.py > pkg/mod.py',
    'main.py > pkg/sub/fundo.py',
    'main.py > src/biblioteca/nucleo.py',
    'pkg/mod.py > pkg/irmao.py',
    'pkg/sub/fundo.py > pkg/base.py',
    'pkg/sub/fundo.py > pkg/irmao.py',
    'pkg/sub/fundo.py > pkg/sub/__init__.py',
  ],
  go: [
    'interno/db/db.go > main.go',
    'interno/db/db_test.go > interno/db/consulta.go',
    'interno/db/db_test.go > interno/db/db.go',
    'main.go > interno/db/consulta.go',
    'main.go > interno/db/db.go',
    'main.go > interno/efeito/efeito.go',
  ],
  php: [
    'app/Http/UserController.php > app/Contratos/Pagavel.php',
    'app/Http/UserController.php > app/Models/Post.php',
    'app/Http/UserController.php > app/Models/Tag.php',
    'app/Http/UserController.php > app/Models/User.php',
    'app/Http/UserController.php > app/Traits/Auditavel.php',
    'app/Http/UserController.php > especial/Coisa.php',
    'tests/UserTest.php > app/Http/UserController.php',
    'tests/UserTest.php > tests/Base.php',
  ],
};

for (const [language, expected] of Object.entries(expectedByLanguage)) {
  test(`${language}: exactly the expected edges`, () => {
    const repo = tempFolder();
    cpSync(join(import.meta.dirname, 'fixtures/deps', language), repo, { recursive: true });
    rawGit(repo, ['init', '-q', '-b', 'main']);
    rawGit(repo, ['add', '-A']);
    assert.deepEqual(asLines(findDeps(listFiles(repo))), expected);
  });
}

test('cycles and self imports produce no self edge and no duplicates', () => {
  const files = [
    source('a.ts', "import './b';\nimport './b.js';\nimport './a';\n"),
    source('b.ts', "import './a';\n"),
  ];
  assert.deepEqual(asLines(findDeps(files)), ['a.ts > b.ts', 'b.ts > a.ts']);
});

test('files without text are skipped but can be targets', () => {
  const files = [source('a.ts', "import './grande';\n"), source('grande.ts', null)];
  assert.deepEqual(asLines(findDeps(files)), ['a.ts > grande.ts']);
});

test('hostile text and manifests neither crash nor hang', { timeout: 60_000 }, () => {
  const size = 300_000;
  const pieces = ['/*', '`', '"\\', "'\\\"", '"""', 'r#"', '<<<A\n', 'use crate::{', 'crate::', 'mod a {', 'import (', '::{', 'use ', 'from ', 'import ',
    'use a::b as ', 'pub(in ', "'\\u{", "'\\", '=/[', '[/]', 'import (\n', 'from a import (\n', '"\\"'];
  const manyNames = Array.from({ length: 50_000 }, (_, index) => `x${index}`).join(',');
  const longPath = 'a/'.repeat(size / 4);
  const texts = [
    ...pieces.map((piece) => piece.repeat(Math.ceil(size / piece.length))),
    // Um \r depois da barra invertida impede o texto entre aspas de fechar no fim da linha.
    ...['"\\', '=/['].map((piece) => `${piece.repeat(size / 2)}\\\r`),
    ...['from', 'import', 'use', 'from a', 'use a::'].map((start) => `${start}${' '.repeat(size)}x`),
    `from ${'a.'.repeat(size / 2)}b import ${manyNames}`,
    `from ${'.'.repeat(size)} import ${manyNames}`,
    `use self::${'a'.repeat(size)}::{${manyNames}}`,
    `use self::${`${'a'.repeat(100)}::`.repeat(40)}{${manyNames}}`,
    `use A${'a'.repeat(size)}\\{${manyNames}}`,
  ];
  const languages = { rs: 'Rust', ts: 'TypeScript', py: 'Python', go: 'Go', php: 'PHP' };
  const sources = Object.entries(languages).flatMap(([extension, lang]) =>
    texts.map((text, index) => ({ ...source(`src/x${index}.${extension}`, text), lang })));
  const manifests = [
    source('Cargo.toml', '[package\nname = \n= "x"\n[dependencies]\nx = { path = 1 }\n[lib]\npath = "../../fora.rs"\n'),
    source('package.json', '{"name": 1, "main": [], "dependencies": ["constructor"]}'),
    source('tsconfig.json', '{"compilerOptions": {"baseUrl": 3, "paths": {"*": "x", "a*": [1], "__proto__": null}}}'),
    source('composer.json', '{"autoload": {"psr-4": {"": 1, "A": "x", "A\\\\": [null]}}, "autoload-dev": []}'),
    source('go.mod', 'module m'),
    source('palavra/Cargo.toml', `x = {${'a'.repeat(size)}`),
    source('fundo/Cargo.toml', `[${'a.'.repeat(size / 2)}b]\n${'b=1\n'.repeat(size / 4)}`),
    source('muitas/Cargo.toml', `[dependencies]\n${manyNames.replaceAll(',', '={path="b"}\n')}`),
    source('aspas/package.json', '"\\'.repeat(size / 2)),
    source('colchetes/Cargo.toml', `[${']'.repeat(size)}x`),
    // O \r no meio impede o valor de chegar ao fim da linha.
    source('espacos/Cargo.toml', `a=${' '.repeat(size)}x\ry`),
    source('tabela/Cargo.toml', `[${'a'.repeat(size / 2)}]\n${'b=1\n'.repeat(size / 8)}`),
    source('chave/Cargo.toml', `[dependencies]\n${'a'.repeat(size / 2)}={${'b=1,'.repeat(size / 8)}}`),
    source('herdada/Cargo.toml', `[workspace.dependencies]\nx={path="${longPath}"}\n[dependencies]\n${'x.workspace=true\n'.repeat(size / 34)}`),
    source('base/tsconfig.json', JSON.stringify({
      compilerOptions: { baseUrl: longPath, paths: Object.fromEntries(manyNames.split(',').slice(0, size / 24).map((name) => [name, ['b']])) },
    })),
  ];
  // Um caminho enorme no manifesto, usado por cada importação do arquivo ao lado.
  const imports = manyNames.split(',').slice(0, size / 20);
  const pairs = [
    [
      source('tsconfig.json', JSON.stringify({ compilerOptions: { paths: { '*': [longPath] } } })),
      source('src/x.ts', imports.map((name) => `import "${name}";`).join('')),
    ],
    [
      source('package.json', JSON.stringify({ name: 'x', main: longPath, dependencies: { x: '1' } })),
      source('src/x.ts', 'import "x";'.repeat(size / 11)),
    ],
    [
      source('composer.json', JSON.stringify({ autoload: { 'psr-4': { '': longPath } } })),
      { ...source('src/x.php', imports.map((name) => `use ${name};`).join('')), lang: 'PHP' },
    ],
  ];

  const slow: string[] = [];
  const cases = [...manifests.map((file) => [file]), ...sources.map((file) => [...manifests.slice(0, 5), file]), ...pairs];
  for (const files of cases) {
    const file = files.at(-1)!;
    const start = performance.now();
    assert.deepEqual(findDeps(files), []);
    const elapsed = performance.now() - start;
    // Folga para máquina carregada: um caso de 0,6 s passa de 3 s com 16 processos disputando 8 núcleos. As travadas corrigidas passavam de 25 s.
    if (elapsed > 10_000) {
      slow.push(`${file.path} (${file.text!.slice(0, 20)}…): ${Math.round(elapsed)} ms`);
    }
  }
  assert.deepEqual(slow, []);
});

test('@zed edges between crates match cargo metadata', { skip: skipZed }, () => {
  const repo = zed!;
  const { folders, pairs } = cargoWorkspace(repo);
  assert.ok(folders.length > 200, `gabarito curto demais: ${folders.length} pacotes`);
  const files = listFiles(repo);
  const start = performance.now();
  const edges = findDeps(files);
  const elapsed = performance.now() - start;
  assert.ok(elapsed < 3000, `findDeps levou ${elapsed} ms`);

  const byLength = [...folders].sort((first, second) => second.length - first.length);
  const folderByFile = new Map(files.map(({ path }) => [path, byLength.find((folder) => path.startsWith(`${folder}/`))]));
  const found = new Set<string>();
  for (const [from, to] of edges) {
    const [origin, target] = [folderByFile.get(from), folderByFile.get(to)];
    if (origin === undefined || target === undefined || origin === target) {
      continue;
    }
    assert.ok(pairs.has(`${origin} > ${target}`), `aresta fora do gabarito: ${from} > ${to}`);
    found.add(`${origin} > ${target}`);
  }
  const share = found.size / pairs.size;
  console.log(`${files.length} arquivos, ${edges.length} arestas em ${Math.round(elapsed)} ms; ${found.size} de ${pairs.size} pares (${(share * 100).toFixed(1)}%)`);
  assert.ok(share >= 0.95, `só ${share} dos pares`);

  assert.ok(found.has('crates/editor > crates/project'));
  assert.ok(found.has('crates/vim > crates/editor'));
  assert.ok(!found.has('crates/remote > crates/fs'), 'crates/remote só usa smol::fs');
  if (rawGit(repo, ['rev-parse', 'HEAD'], { GIT_NO_LAZY_FETCH: '1' }).startsWith('3c13985')) {
    assert.equal(folders.length, 247);
    assert.equal(pairs.size, 2282);
    assert.equal([...found].filter((pair) => pair.startsWith('crates/editor > ')).length, 40);
    assert.equal([...found].filter((pair) => pair.endsWith(' > crates/editor')).length, 57);
  }

  const lines = asLines(edges);
  const fakeGpui = lines.filter((line) => line.includes(' > tooling/lints/test_fixture/gpui/'));
  assert.ok(fakeGpui.length > 0, 'controle: o vizinho de teste aponta para o gpui de teste');
  assert.deepEqual(fakeGpui.filter((line) => !line.startsWith('tooling/lints/')), []);
  assert.ok(lines.includes('crates/project/tests/integration/project_tests.rs > crates/project/src/project.rs'));
});

test('@zed super:: inside mod tests creates no edge to the parent file', { skip: skipZed }, () => {
  const files = listFiles(zed!);
  const paths = new Set(files.map((file) => file.path));
  const { libs, targets } = cargoWorkspace(zed!);
  const edges = new Set(asLines(findDeps(files)));
  const pairs = files.flatMap((file) => {
    const [before, block, ...others] = file.lang === 'Rust' && file.text !== null ? file.text.split(/^mod tests \{$/m) : [];
    const onlyInTests = others.length === 0 && block?.includes('use super::') && /\n\}\s*$/.test(block)
      && !block.includes('crate::') && !/super::|crate::/.test(before);
    if (!onlyInTests || targets.includes(file.path)) {
      return [];
    }
    const folder = dirname(file.path);
    const parent = libs.find((lib) => dirname(lib) === folder) ?? [`${folder}.rs`, `${folder}/mod.rs`].find((path) => paths.has(path));
    return parent === undefined || parent === file.path ? [] : [`${file.path} > ${parent}`];
  });
  console.log(`${pairs.length} arquivos conferidos`);
  assert.ok(pairs.length > 0, 'nenhum arquivo para conferir');
  assert.deepEqual(pairs.filter((pair) => edges.has(pair)), []);
});

function source(path: string, text: string | null): ScannedFile {
  return { path, lines: 0, bytes: 0, lang: path.endsWith('.ts') ? 'TypeScript' : 'outros', text };
}

function asLines(edges: [string, string][]): string[] {
  return edges.map(([from, to]) => `${from} > ${to}`).sort();
}

// O gabarito não usa o leitor de Cargo.toml do produto.
function cargoWorkspace(repo: string): { folders: string[]; pairs: Set<string>; targets: string[]; libs: string[] } {
  const args = ['metadata', '--no-deps', '--offline', '--format-version', '1', '--manifest-path', join(repo, 'Cargo.toml')];
  let output: string;
  try {
    output = execFileSync('cargo', args, { cwd: tmpdir(), encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  } catch (error) {
    throw new Error(`o gabarito do Zed precisa do cargo no PATH: ${(error as Error).message}`, { cause: error });
  }
  const metadata = JSON.parse(output) as {
    workspace_root: string;
    packages: { manifest_path: string; dependencies: { path?: string }[]; targets: { kind: string[]; src_path: string }[] }[];
  };
  const folders: string[] = [];
  const pairs = new Set<string>();
  const allTargets = metadata.packages.flatMap((item) => item.targets)
    .map(({ kind, src_path }) => ({ path: relative(metadata.workspace_root, src_path), isLib: kind.some((name) => /lib|proc-macro/.test(name)) }));
  for (const { manifest_path, dependencies } of metadata.packages) {
    const folder = relative(metadata.workspace_root, join(manifest_path, '..'));
    folders.push(folder);
    for (const { path } of dependencies) {
      if (path !== undefined) {
        pairs.add(`${folder} > ${relative(metadata.workspace_root, path)}`);
      }
    }
  }
  return {
    folders,
    pairs,
    targets: allTargets.map(({ path }) => path),
    libs: allTargets.filter(({ isLib }) => isLib).map(({ path }) => path),
  };
}
