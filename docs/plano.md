# repostroll: plano de implementação

> Para quem executa: uma tarefa por vez, teste antes do código (`superpowers:test-driven-development`), prova rodada antes de dizer que terminou. Leia `docs/objetivo.md` e `docs/arquitetura.md` antes de começar; este plano só decide o que eles deixam em aberto.
>
> Este é o plano corrigido depois da reprovação. O que mudou e por quê está em `docs/decisoes.md`. São 9 tarefas: T1, T3 a T10. A T2 antiga (atividade do Git) foi fundida na T1; os outros números não mudaram, para as referências continuarem valendo.

**Objetivo:** um comando lê qualquer repositório Git e abre um mapa 3D navegável e útil, provado no Zed.

**Arquitetura:** linha de comando em Node lê o repositório com `git` e grava um HTML único; o visualizador embutido (three.js) desenha uma cidade em treemap. As duas partes só se falam pelo tipo `RepoMap`.

**Stack:** Node 22.18+, TypeScript 7.1.2, esbuild 0.28.2, three 0.188.0, `node --test`, `@playwright/test` 1.66.1 com o Chrome já instalado (`PW_BROWSER` troca o navegador). Nenhuma dependência em tempo de execução, nenhum servidor, nenhuma porta.

**Especificação:** `docs/objetivo.md` (critérios 1 a 14) e `docs/arquitetura.md` (formato, decisões, tokens). Revisões do plano: `docs/decisoes.md`.

## Regras para todas as tarefas

Convivência (15 times dividem esta máquina de 8 núcleos e 24 GB):

- `ZED` é `$HOME/projects/zed`, só leitura. Todo `git` contra ele usa `GIT_NO_LAZY_FETCH=1`. Proibido `--numstat`, `-p`, `blame`, `gc`, `fetch` e qualquer comando que leia blobs do histórico ou escreva no `.git` dele. O único `cargo` permitido contra ele é `cargo metadata --no-deps --offline --format-version 1 --manifest-path $ZED_REPO/Cargo.toml`, com a pasta de trabalho fora do Zed (só lê manifestos; não compila).
- `VEZ` é `python3 $HOME/projects/programa/bin/vez`. Suíte de navegador, `npm run check` e a parte sem `@gpu` do teste de escala (que cria o repositório de 100 mil arquivos) rodam com `VEZ pesado 3 <comando>`. Medição de quadros com GPU e gravação de prints e vídeo rodam com `VEZ tela 1 <comando>`.
- Navegador sempre headless. Nunca abrir janela: todo uso da linha de comando em teste e em prova leva `--no-open`. Nada captura a tela do dono; print e vídeo saem da página, pelo Playwright.
- Temporários só em pasta nova: `T=$(mktemp -d /private/tmp/repostroll-XXXXXX)` e `TMPDIR=$T` em todo comando. O código de teste usa `mkdtemp(join(tmpdir(), 'repostroll-'))` e apaga só o que criou. Nunca usar nem apagar pasta temporária de outro.
- Este projeto não usa porta. Se alguma tarefa precisar, só de 4140 a 4149 em `127.0.0.1`, e encerra o que iniciou.
- Escrever só na pasta do projeto e no seu `$T`. O que o Playwright baixar vai para `.pw-browsers/` (`PLAYWRIGHT_BROWSERS_PATH=$PWD/.pw-browsers`), nunca para `~/Library`.
- Sem `sudo`, sem instalar programa no sistema, sem mexer em ajuste do macOS. Se precisar, registre em "Bloqueios" e siga.
- Git local: ao fechar a tarefa com a prova verde, `git add <seus arquivos> && git commit -m "<uma linha>" -- <seus arquivos>`. Sem push, sem `amend`, sem `rebase`.
- Nada de segredo, dado pessoal real ou caminho com nome de usuário em arquivo. Autores dos repositórios de teste são inventados (`Ana`, `Bia`, e-mail `@example.com`). A demo do site é gerada com `--share`.

Código:

- Skills: `ponytail`, `clean-code`, `clean-architecture`, `style-edsu`; no visualizador e na página, `front-end-design-system`. Não há skill de TypeScript instalada.
- Código em inglês; mensagens, tela e documentos em português do Brasil.
- Domínio puro (`repo-map.ts`, `scan/deps/*`, `viewer/model.ts`, `layout.ts`, `scales.ts`, `answers.ts`) não importa `node:fs`, `node:child_process`, DOM nem three.
- Dependências: só as seis de desenvolvimento da arquitetura, com versão exata no `package.json` e `package-lock.json` no repositório. Instalar com `npm ci`.
- Nunca `innerHTML`. Nunca rodar `git` por shell. Nunca escrever dentro do repositório lido.
- Testes com `@zed` no nome só rodam com `ZED_REPO` definido; com `@gpu`, só com `GPU=1`; com `@escala`, só com `ESCALA=1` (T4, T7, T9 e T10); com `@midia`, só com `MIDIA=1` (T9 e T10). Sem as variáveis, pulam (é assim que o CI e o `npm run check` do dia a dia rodam). No máximo 2 trabalhadores do Playwright.
- Navegador dos testes: variável `PW_BROWSER`, com `chrome` (padrão fora do CI), `chromium` (padrão no CI), `firefox` ou `webkit`. Ninguém edita `playwright.config.ts` para trocar de navegador.
- Repositórios de teste são criados com `GIT_CONFIG_GLOBAL=/dev/null`, `GIT_CONFIG_NOSYSTEM=1` e autor explícito, para a configuração da máquina (assinatura de commit, por exemplo) não entrar no teste. O produto, ao contrário, roda com a configuração de quem usa e tem de aguentá-la.
- Decisão tomada no caminho vai em uma linha para `docs/decisoes/T<n>.md` (um arquivo por tarefa, para duas tarefas paralelas não editarem o mesmo). `docs/decisoes.md` é das revisões do plano; tarefa não edita. Só diga que funciona o que rodou; cite comando e resultado.

## Foco da revisão

Entradas que a especificação não descreve e que mais machucam quem usa. Cada uma tem teste na tarefa dona do código.

1. Nome de arquivo com espaço, acento ou HTML (`<img src=x onerror=alert(1)>.js`): aparece como texto, conta atividade, não executa. T1, T7.
2. Clone raso, clone sem árvores (`tree:`) e `--since`: mapa sai, avisa, nunca usa a rede. Clone sem blobs (`blob:none`, o Zed) tem histórico inteiro e não avisa. T1.
3. Repositório de um arquivo só, arquivo de zero linhas e cadeia de pastas com filho único: sem divisão por zero, tudo visível. T4.
4. Vários arquivos com o mesmo nome (`mod.rs`, `index.ts`): a busca ordena de forma previsível. T5.
5. Importação em ciclo e arquivo que importa a si mesmo: sem laço, sem aresta para si. T3, T6.
6. Dois pacotes com o mesmo nome no repositório, ou pacote de teste com nome de dependência externa: nenhuma aresta inventada. T3.
7. `.git/config` que aponta programas (`core.fsmonitor`, `log.showSignature` com `gpg.program`, remoto `ext::`) e configuração que muda a saída (`log.showRoot=false`): nada executa, a contagem não muda. T1, T7.
8. `mod tests { use super::*; }` e outros módulos embutidos: nenhuma aresta para o arquivo pai. T3.
9. Índice em conflito de mescla: cada arquivo uma vez. T1.
10. Mapa sem atividade nenhuma (clone sem árvores, repositório só com arquivo de trava): caixas visíveis, nenhuma altura `NaN`. T4, T7.

## Mapa de arquivos

```
package.json  package-lock.json  tsconfig.json  build.mjs  playwright.config.ts  .gitignore
src/cli.ts                    argumentos, mensagens, saída
src/repo-map.ts               tipos + buildRepoMap
src/html.ts                   renderHtml
src/scan/git.ts               git, gitLines, GitError
src/scan/files.ts             listFiles
src/scan/activity.ts          readActivity
src/scan/deps.ts              findDeps
src/scan/deps/{rust,ecma,python,go,php}.ts
src/viewer/main.ts            liga tudo; expõe window.repostroll
src/viewer/{model,layout,scales,answers,state}.ts     puro
src/viewer/{city,camera,labels,arcs}.ts               three e DOM
src/viewer/ui/{topbar,tree,panel,legend}.ts
src/viewer/viewer.css
site/tokens.css               fonte única dos tokens (visualizador e página)
site/{index.html,site.css,design-system.html,demo/zed.html,media/}
test/*.test.ts  test/fixtures.ts  test/fixtures/deps/
e2e/*.spec.ts   scripts/make-big-repo.mjs
docs/decisoes.md (revisões do plano)   docs/decisoes/T<n>.md
docs/validacao.md             docs/primeiras-tarefas.md
```

Scripts do `package.json`: `build` (esbuild), `typecheck` (`tsc --noEmit`), `test` (`node --test "test/**/*.test.ts"`), `e2e` (`playwright test`), `check` (os quatro, nessa ordem). O `check` sem variáveis não roda nada marcado com `@zed`, `@gpu`, `@escala` ou `@midia`.

## Ordem

```
T1 ─┬─ T3 ─────────┐
    └─ T4 ── T5 ───┴─ T6 ── T7 ── T8 ── T9 ── T10
```

T3 e T4 rodam em paralelo: nenhuma edita arquivo da outra. A T4 só começa com a atividade do Git pronta, e é por isso que ela foi para dentro da T1: altura por commits e cor por recência não se validam com `commits = 0` e `last = 0` em todo arquivo. T4, T5 e T6 editam `src/viewer/main.ts`, por isso são sequenciais. A T9 julga e não corrige; a T10 corrige o que a T9 achou e repete os critérios afetados.

---

### T1. Fio de ponta a ponta, com Git seguro e atividade

**Papel:** dev-back · **Modelo:** opus · **Effort:** high · **Depende de:** nada

Junta a T1 e a T2 do plano anterior. O comando `log` é a fronteira de segurança e também a fonte da atividade; ficam com o mesmo dono e com o mesmo teste.

**Arquivos:** criar `package.json`, `package-lock.json`, `tsconfig.json`, `build.mjs`, `playwright.config.ts`, `.gitignore`, `src/cli.ts`, `src/repo-map.ts`, `src/html.ts`, `src/scan/git.ts`, `src/scan/files.ts`, `src/scan/activity.ts`, `src/scan/deps.ts`, `src/viewer/main.ts`, `src/viewer/model.ts`, `src/viewer/layout.ts`, `src/viewer/city.ts`, `src/viewer/viewer.css`, `site/tokens.css`, `test/fixtures.ts`, `test/git.test.ts`, `test/files.test.ts`, `test/activity.test.ts`, `test/repo-map.test.ts`, `test/html.test.ts`, `test/layout.test.ts`, `e2e/smoke.spec.ts`, `docs/decisoes/T1.md`.

**Resultado:** `node dist/cli.js <repo>` grava um HTML único; o mapa mostra uma caixa por arquivo, com área igual às linhas, e a câmera se move com o mouse. Cada arquivo e cada pasta tem commits, data da última alteração e até 3 autores. Todas as opções da linha de comando já são lidas e aplicadas (`-o`, `--no-open`, `--since`, `--share`, `--editor`, `--json`, `-h`, `-v`). Dependências saem vazias, com a assinatura final. O repositório Git do projeto existe (`git init -b main`), com `docs/` no primeiro commit.

**Produz (os nomes que as outras tarefas usam):**

```ts
// src/repo-map.ts  (RepoMap e MapNode como em docs/arquitetura.md)
export type Editor = 'vscode' | 'zed' | 'cursor';
export type ScannedFile = { path: string; lines: number; bytes: number; lang: string; text: string | null };
export type PathActivity = { commits: number; last: number; authors: Map<number, number> };
export type Activity = { commits: number; partial: boolean; authors: string[]; byPath: Map<string, PathActivity> }; // chave: arquivo ou pasta; '' é a raiz
export type BuildInput = { name: string; head: string; branch: string; root: string | null; editor: Editor; since: string | null;
  share: boolean; files: ScannedFile[]; activity: Activity; deps: [from: string, to: string][] };
export function buildRepoMap(input: BuildInput): RepoMap;      // share: root null, authors [], branch ''

// src/scan/git.ts
export class GitError extends Error {}
export function git(root: string, args: string[]): string;                    // toda chamada leva o ambiente e as opções comuns da seção de segurança
export function gitLines(root: string, args: string[]): AsyncIterable<string>; // erro do git vira GitError ao fim da leitura

// src/scan/files.ts · activity.ts · deps.ts · src/html.ts
export function listFiles(root: string): ScannedFile[];   // text: linguagens com extrator e manifestos (Cargo.toml, package.json, tsconfig.json, jsconfig.json, go.mod, composer.json), até 1 MB
export function readActivity(root: string, since: string | null): Promise<Activity>;       // completo
export function findDeps(files: ScannedFile[]): [from: string, to: string][];              // T1: []
export function renderHtml(repoMap: RepoMap, viewerJs: string, css: string): string;

// src/viewer/model.ts · layout.ts · city.ts
export type Model = { repoMap: RepoMap; paths: string[]; end: Int32Array; children: number[][] }; // end[i] = índice do último descendente
export function buildModel(repoMap: RepoMap): Model;
export function layoutCity(model: Model): Float32Array;   // 5 números por nó: x, z, largura, profundidade, y; cidade de lado 1000 centrada na origem
export function createCity(canvas: HTMLCanvasElement, model: Model, rects: Float32Array): City;

// src/viewer/main.ts
window.repostroll = { model, stats: { instances: number, frameMs: number[] } };   // frameMs: últimos 120 quadros

// test/fixtures.ts
export function makeRepo(commits: { author: string; date: string; files: Record<string, string | Uint8Array | null> }[]): string; // null apaga o arquivo; pasta criada com mkdtemp; git com GIT_CONFIG_GLOBAL=/dev/null
export function hostileConfig(repo: string): string;   // grava no .git/config as chaves que apontam para um script e devolve o caminho do arquivo que o script criaria
```

**Passos:**

- [ ] `git init -b main`; primeiro commit só com `docs/`.
- [ ] Escrever os testes, vê-los falhar:
  - `git.test.ts` · `hostile repo config runs nothing`: `makeRepo` mais um commit com cabeçalho `gpgsig` (objeto escrito com `git hash-object -t commit -w` e `update-ref`); `hostileConfig` põe `core.fsmonitor`, `core.pager`, `diff.external`, `alias.log`, `log.showSignature=true`, `gpg.program` e `gpg.ssh.program` apontando para um script que cria um arquivo. `listFiles` e `readActivity` rodam, o arquivo não existe e as contagens são as mesmas do repositório sem a configuração. **Controle no mesmo teste:** `git log` cru sem `--no-show-signature` e `git ls-files` cru sem `-c core.fsmonitor=false` criam o arquivo. Sem o controle o teste passa verde com o furo aberto, que foi o defeito do plano anterior.
  - `git.test.ts` · `promisor remote is never contacted`: `git clone --filter=tree:0 file://<fixture>`, apagar `remote.origin.partialclonefilter`, trocar a URL por `ext::<script>` com `protocol.ext.allow=always` → o script não roda; `readActivity` devolve `commits === 0` e `partial === true` sem lançar erro.
  - `files.test.ts` · `listFiles lists what git lists`: repositório com `a.ts` (3 linhas), `dir/b.rs` (2), `bin.png` (bytes com `\0`) e `com espaço/ção.py` (1) → 4 arquivos, linhas `[3, 2, 0, 1]`, `lang` de `a.ts` é `TypeScript`, `text` de `bin.png` é `null`.
  - `files.test.ts` · `merge conflict lists each path once`: dois ramos mudam `a.txt`, `git merge` para em conflito → `listFiles` traz `a.txt` uma vez.
  - `activity.test.ts`:
    - `counts each commit once per file and per folder`: c1 (Ana) toca `a/x.ts` e `a/y.ts`; c2 (Bia) toca `a/x.ts`; c3 (Ana) toca `b/z.ts` → `a/x.ts` tem 2 commits e `last` igual à data de c2; `a` tem 2; `''` tem 3; em `''`, Ana tem 2 e Bia 1.
    - `keeps commits from a branch whose merge matches one parent`: ramo lateral muda `a.ts` e depois desfaz; mescla com resultado igual ao ramo principal → os 2 commits do ramo contam (é o caso que `log -- .` perdia).
    - `last is the newest author date, not the first line of the log`: commit mais novo no log com data de autoria mais antiga.
    - `handles names with spaces and accents`: commit em `com espaço/ção.py` conta 1.
    - `log.showRoot=false still counts the first commit`: com essa chave no `.git/config`, o arquivo do commit inicial tem 1 commit.
    - `since cuts history and marks partial`.
    - `shallow clone is marked partial`: `git clone --depth 1 file://<fixture>`.
    - `tree-less clone skips history`: `git clone --filter=tree:0 file://<fixture>` → `commits === 0`, `partial === true`.
    - `blob-less clone is complete`: `git clone --filter=blob:none file://<fixture>` → contagens iguais às do original e `partial === false`.
    - `subfolder returns paths relative to it`: `readActivity(<repo>/a, null)` tem a chave `x.ts` e nenhuma de fora.
    - `@zed`: `partial === false` (o Zed é `blob:none`, com histórico inteiro); `crates/editor/src/editor.rs`, `Cargo.toml`, `crates/project/src/project.rs`, `README.md` e `crates/vim/src/vim.rs` têm commits iguais a `git rev-list --count --full-history --no-merges HEAD -- <arquivo>` e `last` igual ao maior valor de `git log --no-merges --full-history --format=%at HEAD -- <arquivo>`; a linha `packs:` de `git count-objects -v` é igual antes e depois; termina em menos de 10 s.
  - `repo-map.test.ts` · `buildRepoMap keeps parents before children and sums lines`: `nodes[0].parent === -1`; todo `parent` é menor que o índice do filho; `nodes[0].lines` é a soma dos arquivos; com `share: true`, `repo.root === null`, `authors` vazio, nenhum nó com autores e `repo.branch === ''`.
  - `html.test.ts` · `renderHtml escapes markup in names`: nó chamado `</script><script>alert(1)</script>` → a saída não contém esse texto e o bloco JSON extraído, depois de `JSON.parse`, é igual ao `RepoMap`. `csp carries the script hash`: o `sha256` da política é o do conteúdo do script.
  - `layout.test.ts` · `layoutCity gives area proportional to lines`: área de cada arquivo proporcional às linhas (1% de folga); filho dentro do pai; irmãos não se cruzam.
  - `e2e/smoke.spec.ts`: gera o HTML de um `makeRepo`, abre por `file://`; `window.repostroll.stats.instances` é o número de arquivos; nenhum erro no console; nenhuma requisição fora de `file://`.
- [ ] Implementar `git`/`gitLines` com o ambiente e as opções da seção de segurança da arquitetura: `--no-pager -c core.fsmonitor=false -c core.quotepath=off -c log.showRoot=true` em todo comando; `GIT_NO_LAZY_FETCH=1`, `GIT_OPTIONAL_LOCKS=0`, `GIT_TERMINAL_PROMPT=0` no ambiente.
- [ ] Implementar `listFiles` com `git ls-files -z --deduplicate`.
- [ ] Implementar `readActivity` com o comando da arquitetura (`--no-show-signature`, sem pathspec), lendo em fluxo: nunca juntar a saída inteira na memória. `partial` é verdadeiro em clone raso (`rev-parse --is-shallow-repository`), em clone sem árvores (`partialclonefilter` começando por `tree:`), com `--since` e quando o `log` termina com erro; nesse último caso a contagem lida é descartada.
- [ ] Implementar `buildRepoMap`, `renderHtml` (política de conteúdo com hash) e `cli.ts` (`parseArgs` do `node:util`; abrir com `open`, `xdg-open` ou `start`; saída padrão em `mkdtemp`; sem `--share`, a linha de aviso da arquitetura no `stderr`).
- [ ] `build.mjs`: empacota `src/viewer/main.ts` em um `.js` minificado e `src/cli.ts` em `dist/cli.js`, com o `.js` do visualizador, `site/tokens.css` e `viewer.css` embutidos como texto.
- [ ] `playwright.config.ts`: headless, 2 trabalhadores. `PW_BROWSER` escolhe o navegador: `chrome` (padrão fora do CI; só ele leva `channel: 'chrome'`), `chromium` (padrão no CI), `firefox`, `webkit`; valor desconhecido é erro. Argumentos `--use-angle=metal --enable-gpu` só com `GPU=1` e só em `chrome` e `chromium`.
- [ ] Visualizador mínimo: `buildModel`, `layoutCity` (treemap quadriculado simples), `createCity` (um `InstancedMesh`, `MapControls`, desenho sob demanda).

**Prova:**

```
T=$(mktemp -d /private/tmp/repostroll-XXXXXX) && export TMPDIR=$T GIT_NO_LAZY_FETCH=1 ZED_REPO=$HOME/projects/zed \
 && npm ci && python3 $HOME/projects/programa/bin/vez pesado 3 npm run check \
 && node dist/cli.js $ZED_REPO --no-open -o $T/zed.html 2> $T/aviso.txt && grep -q -- '--share' $T/aviso.txt \
 && test "$(node dist/cli.js $ZED_REPO --json | node -p "JSON.parse(require('fs').readFileSync(0,'utf8')).nodes.filter(n=>!n.dir).length")" = "$(git -C $ZED_REPO ls-files --deduplicate | wc -l | tr -d ' ')"
```

Esperado: saída 0 (4.015 arquivos em 22/12/2026), nenhum teste `@zed` pulado, e os dois controles do teste de configuração hostil executando o script.

---

### T3. Dependências entre arquivos

**Papel:** dev-back · **Modelo:** opus · **Effort:** high · **Depende de:** T1

**Arquivos:** modificar `src/scan/deps.ts`; criar `src/scan/deps/rust.ts`, `ecma.ts`, `python.ts`, `go.ts`, `php.ts`, `test/deps.test.ts`, `test/fixtures/deps/{rust,ecma,python,go,php}/…`, `docs/decisoes/T3.md`.

**Resultado:** arestas arquivo→arquivo para Rust, TypeScript/JavaScript, Python, Go e PHP, pelas regras da tabela "Dependências" da arquitetura. Na dúvida, sem aresta. Sem aresta repetida, sem aresta para si.

**Produz:**

```ts
// src/scan/deps.ts
export type DepContext = { has(path: string): boolean; read(path: string): string | null; files: ScannedFile[] };
export type ExtractorFactory = (context: DepContext) => (file: ScannedFile) => string[];  // devolve caminhos que existem
export function findDeps(files: ScannedFile[]): [from: string, to: string][];
```

A fábrica monta uma vez o índice da linguagem (dependências de caminho de cada `Cargo.toml`, `paths` do tsconfig, pacotes do repositório, módulo do `go.mod`, mapa `psr-4`).

**Passos:**

- [ ] Um repositório de exemplo por linguagem em `test/fixtures/deps/`, e em `deps.test.ts` a lista exata de arestas esperadas de cada um. Casos obrigatórios:
  - Rust: workspace com três crates. `app` declara `core.workspace = true` e `util = { path = "../util" }`; `core` tem `[lib] path = "src/core.rs"`. `mod a;` para `a.rs` e para `a/mod.rs`; `use crate::a::b::Item`; `use crate::{a::X, c::Y}`; `use super::irmao`; `use core::mod_x::Tipo` (aponta para `mod_x.rs` de `core`); `util::func()` sem `use` (aponta para a raiz de `util`); `use crate::ItemDaRaiz` (raiz); `use std::fmt` (nenhuma); `use` dentro de comentário (nenhuma). **Armadilha do Zed:** um quarto crate `fixtures/serde` com `name = "serde"` e `app` declarando `serde = "1"` sem `path` → `use serde::Serialize` em `app` não gera aresta. Dependência renomeada com `package = "…"` resolve pela pasta do `path`.
  - Rust, módulo embutido: `a.rs` com `#[cfg(test)] mod tests { use super::*; }` e mais nada → nenhuma aresta saindo de `a.rs`. `b.rs` com `use super::irmao;` no nível do arquivo e `mod tests { use super::*; use self::x::Y; mod helper; }` → só a aresta do nível do arquivo. `mod inner { use crate::a::Item; }` → aresta para `a.rs` (caminho absoluto continua valendo). Bloco `mod x {` cuja chave de fechamento vem depois de uma `}` dentro de texto entre aspas ou de comentário não confunde a contagem.
  - Rust, nomes: crate `my-core` (com hífen) declarado por caminho em `app` e usado como `my_core::Tipo` → aresta para a raiz de `my-core`. Crate com `[lib] name = "outro_nome"` usado como `outro_nome::X` → aresta. `app/src/main.rs`, `app/tests/it.rs` e `app/examples/demo.rs` com `use app::Coisa` e `app` com `src/lib.rs` → aresta para `app/src/lib.rs`. Pacote só com `src/main.rs` (sem lib) que declara `mod app;` e usa `use app::X` → só a aresta do `mod app;`, nenhuma para si mesmo.
  - TypeScript/JavaScript: relativo sem extensão, `./pasta` → `pasta/index.ts`, `export * from`, `require('./x')`, `import('./y')`, `@/lib/z` por `paths` em `tsconfig.json` com comentário, pacote do próprio repositório declarado no `package.json` do importador, `react` (nenhuma), dois `package.json` com o mesmo `name` (nenhuma).
  - TypeScript ESM: `import './x.js'` com só `x.ts` no repositório → `x.ts`; `'./y.mjs'` → `y.mts`; `'./z.jsx'` → `z.tsx`; `'./w.js'` com `w.js` e `w.ts` presentes → `w.js` (o literal ganha).
  - Pacote interno: `packages/ui` com `"main": "dist/index.js"` (não versionado) e `src/index.ts` → `import 'ui'` aponta para `packages/ui/src/index.ts`; `import 'ui/button'` → `packages/ui/src/button.tsx`; pacote `cfg` com `"main": "lib/main.js"` versionado → esse arquivo; pacote `vazio` com `main` em `dist/` e sem `src/index.*` nem `index.*` → nenhuma aresta.
  - Python: `import pkg.mod`, `from pkg import mod`, `from . import irmao`, `from ..base import X`, pacote em `src/`, `import os` (nenhuma), `tests/fixtures/requests/__init__.py` com `import requests` em outro arquivo (nenhuma).
  - Go: `import "exemplo.com/app/interno/db"` → cada `.go` da pasta menos `_test.go`; bloco `import ( … )`; `"fmt"` (nenhuma).
  - PHP: `use App\Models\User;` com `"App\\": "app/"` → `app/Models/User.php`; `use Illuminate\…` (nenhuma).
  - `import cycles and self imports produce no self edge and no duplicates`: `a` importa `b`, `b` importa `a`, `a` importa `a`.
  - `@zed` (critérios 5b a 5e). O gabarito é a saída de `cargo metadata --no-deps --offline --format-version 1 --manifest-path $ZED_REPO/Cargo.toml`, rodado pelo teste com `execFile` e pasta de trabalho no `$TMPDIR`; o teste não usa o leitor de `Cargo.toml` do produto para montar o esperado. Pares = (pasta do pacote, pasta de cada dependência com `path`), sem repetição: 247 pacotes e 2.282 pares em 22/12/2026. Toda aresta entre dois pacotes do workspace está nos pares; pelo menos 95% dos pares aparecem; nenhum crate fora de `tooling/lints` aponta para `tooling/lints/test_fixture/gpui`; `crates/editor` aponta para `crates/project` e é apontado por `crates/vim`; no HEAD `3c13985`, `crates/editor` tem 40 crates de saída e 57 de entrada; `crates/project/tests/integration/project_tests.rs` (`use project::{`) aponta para a raiz da lib de `crates/project`; termina em menos de 3 s.
  - `@zed`, módulo embutido (5e): o teste escolhe no próprio repositório um arquivo `.rs` que tenha `use super::` só dentro de `mod tests {` e que tenha arquivo pai (não seja a raiz do crate), e confere que não há aresta dele para o pai. Em 22/12/2026 há 544 candidatos; o teste falha se não achar nenhum, para não passar vazio.
- [ ] Implementar um extrator por arquivo. Arquivo sem `text` (grande ou binário) é pulado.

**Prova:** `TMPDIR=$(mktemp -d /private/tmp/repostroll-XXXXXX) ZED_REPO=$HOME/projects/zed node --test test/deps.test.ts` → todos passam, nenhum pulado. Precisa de `cargo` no PATH (está em `~/.cargo/bin`); sem ele o teste `@zed` falha com mensagem clara em vez de pular. Referência do protótipo: 2.267 pares achados, 99,3% dos 2.282 do gabarito. O Zed não tem crate com hífen, dependência renomeada nem `[lib] name` diferente: esses casos só são provados pelos repositórios de exemplo.

---

### T4. Direção visual e cidade legível

**Papel:** dev-front · **Modelo:** opus · **Effort:** high · **Depende de:** T1 (que já entrega commits e datas; sem eles altura e cor não se validam)

**Arquivos:** modificar `site/tokens.css`, `src/viewer/viewer.css`, `src/viewer/layout.ts`, `src/viewer/city.ts`, `src/viewer/main.ts`, `test/layout.test.ts`; criar `site/design-system.html`, `src/viewer/scales.ts`, `src/viewer/labels.ts`, `src/viewer/ui/legend.ts`, `test/scales.test.ts`, `test/tokens.test.ts`, `e2e/city.spec.ts`, `docs/decisoes/T4.md`.

**Resultado:** o mapa do Zed é legível sem clicar em nada: bairros separados por ruas, nomes sem sobreposição, altura por commits, cor por recência ou linguagem, cartela com legenda, temas claro e escuro, marcador de seleção. `site/design-system.html` mostra tokens e componentes (botão, campo de busca, linha da árvore, item de lista, faixa de aviso, cartela, dica) em todos os estados, nos dois temas.

**Produz:**

```ts
// src/viewer/scales.ts
export type ColorMode = 'recencia' | 'linguagem';
export function isLockfile(name: string): boolean;                              // lista da arquitetura
export function quantileOf(sorted: Float64Array, value: number): number;        // 0 a 1, posto médio: iguais têm o mesmo valor; todos iguais → 0.5
export function heightOf(commits: number, maxCommits: number): number;          // maxCommits <= 0 → 1.5; senão 1.5 + 70 * Math.sqrt(Math.min(1, commits / maxCommits)); maxCommits ignora arquivo de trava
export function heatStop(quantile: number): 0 | 1 | 2 | 3 | 4;
export function topLangs(model: Model): number[];                               // até 7 índices de langs, por linhas

// src/viewer/city.ts
export type City = { camera: PerspectiveCamera; setColorMode(mode: ColorMode): void; setTheme(theme: 'papel' | 'noite'): void;
  pick(clientX: number, clientY: number): number; highlight(node: number): void; requestRender(): void };   // highlight: contorno + alfinete; -1 limpa

// src/viewer/main.ts: soma a stats o campo heightRange: [min: number, max: number], a menor e a maior altura enviadas à cena

// src/viewer/labels.ts
export function updateLabels(container: HTMLElement, model: Model, rects: Float32Array, camera: PerspectiveCamera): void;   // pastas e arquivos
```

**Passos:**

- [ ] Começar pelo `site/design-system.html` e pelos tokens da arquitetura (skill `front-end-design-system`); só depois a cena.
- [ ] Testes:
  - `tokens.test.ts`: lê `site/tokens.css`, nos dois temas. `text tokens meet AA`: `--ink`, `--ink-2`, `--accent`, `--dep-in` e `--warn` têm contraste de pelo menos 4,5 contra `--paper` e `--paper-2`; `--line-strong` pelo menos 3. `heat ramp is monotonic and separates from the ground`: luminosidade de `--heat-1` a `--heat-5` sempre no mesmo sentido; vizinhas com pelo menos 1,3; cada faixa e cada cor de linguagem com pelo menos 1,3 contra `--ground-a` e `--ground-b`.
  - `layout.test.ts`, somar: `single-child folder chains share one rect` (`a/b/c/f.ts` → `a`, `b` e `c` com o mesmo retângulo); `zero-line file still has area`; `single-file repo fills the city`; `top-level streets are wider than inner streets`; `@escala 100k nodes lay out under 1 s` (só com `ESCALA=1`: tempo absoluto depende da carga da máquina; o requisito do produto é medido na T7).
  - `scales.test.ts`: `heightOf(0, 100) === 1.5`; `heightOf(100, 100) === 71.5`; `heightOf(500, 100) === 71.5`; `heightOf(0, 0) === 1.5` (a fórmula antiga dava `NaN`); valores iguais têm o mesmo quantil; com todos os valores iguais (`[0, 0, 0]`) o quantil é `0.5`, finito; `heatStop` cobre 0 a 4; `isLockfile('Cargo.lock')` e não `isLockfile('lock.rs')`.
  - `e2e/city.spec.ts`, sem marca: o mapa de um clone `--filter=tree:0` de um `makeRepo` (atividade zero de verdade) abre com uma instância por arquivo, sem erro no console, e `window.repostroll.stats.heightRange` é `[1.5, 1.5]`.
  - `e2e/city.spec.ts`, `@zed`: o `--json` do Zed tem `repo.commits > 0` e mais de 1.000 arquivos com `commits > 0` (prova que a atividade chegou; sem isso a tarefa não começa); instâncias iguais ao número de arquivos; pelo menos 4 das 5 faixas de recência com mais de 5% dos arquivos cada, calculado no teste com `quantileOf` e `heatStop` sobre o `--json` (é a medida de "cor não uniforme"); na visão geral, pelo menos 10 rótulos visíveis, nenhum par com retângulos que se cruzam e nenhum rótulo com o texto `src`; legenda com 5 faixas de recência; trocar para linguagem troca a legenda para nomes de linguagem; tema escuro aplica `--paper` escuro; `highlight` de `crates/editor/src/editor.rs` deixa o alfinete dentro da tela. `@gpu`: girar a câmera por 120 quadros dá mediana de `frameMs` de até 33.
- [ ] Implementar as seis regras de legibilidade da arquitetura (quantil, ruas por nível, fusão de cadeia, rótulos com nível de detalhe e sem colisão, teto de altura com mínimo quando não há atividade, posto médio).
- [ ] Gravar pelo Playwright prints em 1440 px, claro e escuro, no seu `$T`; abrir e descrever em `docs/decisoes/T4.md` o que se vê e o que ainda atrapalha. Comparar com `docs/prototipo/2-visao-geral.png`: os defeitos de lá (nomes sobrepostos, `src` com nome próprio, cor quase uniforme) não podem aparecer.

**Prova:** `export TMPDIR=$(mktemp -d /private/tmp/repostroll-XXXXXX); npm run build && ESCALA=1 node --test test/layout.test.ts test/scales.test.ts test/tokens.test.ts && ZED_REPO=$HOME/projects/zed GPU=1 python3 $HOME/projects/programa/bin/vez tela 1 npx playwright test e2e/city.spec.ts` → todos passam, nenhum pulado.

---

### T5. Navegação: câmera, seleção, busca, árvore e URL

**Papel:** dev-front · **Modelo:** sonnet · **Effort:** high · **Depende de:** T4

**Arquivos:** modificar `src/viewer/main.ts`, `src/viewer/model.ts`, `src/viewer/viewer.css`; criar `src/viewer/state.ts`, `src/viewer/camera.ts`, `src/viewer/ui/topbar.ts`, `src/viewer/ui/tree.ts`, `test/model.test.ts`, `test/state.test.ts`, `e2e/navigation.spec.ts`, `docs/decisoes/T5.md`.

**Resultado:** critério 7 inteiro, a dica do mouse e os nomes de arquivo do critério 9, e a parte de teclado e movimento reduzido do critério 10.

**Produz:**

```ts
// src/viewer/state.ts
export type State = { selected: number; colorMode: ColorMode; select(node: number): void; setColorMode(mode: ColorMode): void;
  subscribe(listener: () => void): void };
export function createState(model: Model): State;
export function readHash(hash: string, model: Model): { selected: number; colorMode: ColorMode };   // caminho desconhecido → raiz
export function writeHash(state: State, model: Model): string;                                      // '#p=<caminho>&c=<modo>'

// src/viewer/model.ts
export function search(model: Model, query: string, limit?: number): number[];
// ordem: nome igual > nome começa com > nome contém > caminho contém; empate: mais commits, depois caminho mais curto

// src/viewer/camera.ts
export function createCamera(city: City, canvas: HTMLCanvasElement, rects: Float32Array): { frame(node: number, animate: boolean): void };
```

Teclas: `W A S D` e setas andam; `Q` `E` giram; `+` `-` aproximam; `Enter` enquadra; `Esc` seleciona a pasta pai; `/` foca a busca; `?` abre a lista de teclas.

**Passos:**

- [ ] Testes:
  - `model.test.ts` · `search ranks exact basename and activity first`: com `crates/editor/src/editor.rs` (2710 commits), `crates/x/src/editor.rs` (10) e `crates/editor/src/editor_tests.rs`, `search(model, 'editor.rs')[0]` é o primeiro; busca vazia devolve `[]`; busca não diferencia maiúsculas.
  - `state.test.ts`: ida e volta do hash com caminho contendo espaço, `&` e `#`; caminho desconhecido seleciona a raiz sem lançar erro; `select` avisa os ouvintes uma vez.
  - `e2e/navigation.spec.ts`, `@zed`: um teste por letra do critério 7; `/`, `editor.rs`, `Enter` seleciona `crates/editor/src/editor.rs` em até 2 s; recarregar com o hash restaura seleção e modo; só com teclado, pela árvore (`ArrowDown`, `ArrowRight`, `Enter`), chega a `crates/editor/src/editor.rs`; com `reducedMotion: 'reduce'`, a câmera muda de posição no quadro seguinte ao `Enter`; depois de enquadrar `crates/editor`, pelo menos 5 rótulos de arquivo visíveis e sem cruzamento; passar o mouse num prédio mostra a dica com o caminho dele.
- [ ] Implementar. A árvore usa `role="tree"`, foco itinerante e cria os filhos só ao expandir. A dica não aparece com a câmera em movimento.

**Prova:** `export TMPDIR=$(mktemp -d /private/tmp/repostroll-XXXXXX); node --test test/model.test.ts test/state.test.ts && npm run build && ZED_REPO=$HOME/projects/zed python3 $HOME/projects/programa/bin/vez pesado 3 npx playwright test e2e/navigation.spec.ts` → todos passam, nenhum pulado.

---

### T6. Painel de respostas: detalhes, dependências, rankings e abrir no editor

**Papel:** dev-front · **Modelo:** sonnet · **Effort:** high · **Depende de:** T3, T5

**Arquivos:** modificar `src/viewer/main.ts`, `src/viewer/viewer.css`; criar `src/viewer/answers.ts`, `src/viewer/arcs.ts`, `src/viewer/ui/panel.ts`, `test/answers.test.ts`, `e2e/panel.spec.ts`, `docs/decisoes/T6.md`.

**Resultado:** critério 8, de a a f (a tabela 8g é da T9). Sem seleção, o painel mostra "Por onde começar" (mais dependidos, mais alterados, maiores). Com seleção, mostra detalhes, "depende de", "é usado por", arcos na cena e "Abrir no editor". Faixa "histórico parcial" quando `repo.partial`.

**Produz:**

```ts
// src/viewer/answers.ts
export type Grouped = [node: number, count: number][];                                  // do maior para o menor
export function groupDeps(model: Model, node: number): { out: Grouped; in: Grouped };
export function rankings(model: Model): { hubs: number[]; hot: number[]; big: number[] }; // 10 arquivos cada, sem arquivo de trava
export function editorUrl(repo: RepoMap['repo'], path: string): string | null;            // null sem repo.root
```

Regra do grupo: para cada alvo fora do nó selecionado, o grupo é o filho do ancestral comum mais próximo, do lado do alvo. Arestas internas ao nó não contam.

**Passos:**

- [ ] Testes:
  - `answers.test.ts` · `groupDeps groups by the nearest branch outside the selection`: arestas `a/x→b/y`, `a/x→b/z`, `a/w→c/q`, `c/q→a/x`, `a/x→a/w` → para `a`: `out = [[b, 2], [c, 1]]`, `in = [[c, 1]]`; para `a/x`: `out` contém `[b, 2]` e `[a/w, 1]`.
  - `rankings count distinct importers and skip lockfiles`: dois arquivos importando o mesmo alvo valem 2; a lista não traz pastas; `Cargo.lock` com mais commits que todos não entra em `hot`.
  - `editorUrl`: `root` nulo → `null`; `vscode` → começa com `vscode://file/` e termina com o caminho codificado; editor fora da lista → `null`.
  - `e2e/panel.spec.ts`, `@zed`, comparando com o `--json` do mesmo repositório e com o `git`: (a) a primeira pasta de topo por linhas no painel da raiz é `crates`; (b) os 10 de "mais alterados", sem `Cargo.lock`, com contagens iguais às do `git rev-list` para os 3 primeiros; (c) selecionar `crates/editor`: "depende de" lista `crates/project`, "é usado por" lista `crates/vim`, e clicar num item o seleciona; (d) os 10 de "mais dependidos", nenhum dentro de `tooling/lints/test_fixture`; (e) os 3 autores de `crates/editor` iguais a `git shortlog -sn --no-merges --full-history HEAD -- crates/editor | head -3`; (f) o link "Abrir no editor" de `crates/editor/src/editor.rs` tem `href` começando em `vscode://file/` e terminando nesse caminho. Cada resposta em até 3 interações, contadas no teste.
- [ ] Implementar. Arcos: no máximo 40, saída em linha cheia `--accent`, entrada tracejada `--dep-in`. O painel diz que as dependências são aproximação.
- [ ] Não clicar no link do editor: abriria uma janela na tela do dono. Fica como item 5 dos bloqueios.

**Prova:** `export TMPDIR=$(mktemp -d /private/tmp/repostroll-XXXXXX); node --test test/answers.test.ts && npm run build && ZED_REPO=$HOME/projects/zed python3 $HOME/projects/programa/bin/vez pesado 3 npx playwright test e2e/panel.spec.ts` → todos passam, nenhum pulado.

---

### T7. Robustez, segurança e escala

**Papel:** tester · **Modelo:** sonnet · **Effort:** high · **Depende de:** T6

**Arquivos:** criar `test/cli.test.ts`, `e2e/offline.spec.ts`, `e2e/a11y.spec.ts`, `e2e/scale.spec.ts`, `scripts/make-big-repo.mjs`, `docs/decisoes/T7.md`; corrigir em `src/` só o que os testes novos derrubarem, anotando cada correção.

**Resultado:** critérios 10 (resto), 11, 12 e 13 com teste automático.

**Passos:**

- [ ] `test/cli.test.ts`, rodando `dist/cli.js` como processo, sempre com `--no-open`:
  - pasta sem Git → saída 2 e `stderr` com o caminho; repositório sem commits → 2; `PATH` sem `git` → 2 e a palavra "Git"; `-o` em pasta sem permissão → 2.
  - `--share` em repositório no ramo `ramo-da-ana` → o HTML não contém o caminho absoluto do repositório, os nomes dos autores do exemplo nem `ramo-da-ana`, e o `stderr` não traz o aviso; sem `--share`, o HTML contém os três e o `stderr` traz a linha de aviso com `--share`. Com `--json`, nenhum aviso.
  - `--json` → JSON válido com `version === 1` e nada mais no `stdout`.
  - subpasta → só os arquivos dela.
  - clone raso → saída 0, aviso no `stderr`, `repo.partial === true`. Clone `--filter=blob:none` → `repo.partial === false` e nenhum aviso de histórico.
  - clone `--filter=tree:0` → saída 0, `repo.partial === true`, todo nó com `commits === 0`.
  - índice em conflito de mescla → cada arquivo uma vez no `--json`.
  - configuração hostil, agora pelo processo inteiro: `hostileConfig` da T1 (com `log.showSignature`, `gpg.program` e commit com `gpgsig`) → `dist/cli.js` termina com 0 e o arquivo do script não é criado. O teste de unidade com os controles é da T1; este confere que nenhum outro comando do `cli.ts` escapou do `git.ts`.
- [ ] `e2e/offline.spec.ts`: repositório com `<img src=x onerror=alert(1)>.js` e `"aspas".ts` → nenhum diálogo, nenhum erro, o nome aparece como texto na árvore, no painel e na dica; nenhuma requisição que não seja `file://`; a página tem a política de conteúdo da arquitetura e um `<script>` inserido à mão no HTML não executa. Mapa sem atividade (o HTML do clone `--filter=tree:0`): abre com uma instância por arquivo, `stats.heightRange` é `[1.5, 1.5]`, a faixa "histórico parcial" aparece e nenhum texto da tela contém `NaN`.
- [ ] `e2e/a11y.spec.ts`: percurso só com teclado (busca, árvore, cena, painel) com contorno de foco visível em cada parada; navegador iniciado com `--disable-3d-apis` mostra o aviso e a árvore, a busca e o painel funcionam; a faixa "histórico parcial" tem `role="status"`.
- [ ] `scripts/make-big-repo.mjs <pasta> <n>`: cria um repositório Git com `n` arquivos pequenos em pastas aninhadas e um commit. `e2e/scale.spec.ts`, **o arquivo inteiro marcado `@escala`** (só roda com `ESCALA=1`; fica fora do `npm run check` e do CI, para não criar 100 mil arquivos a cada rodada nem falhar por carga dos outros times): com 100 000 arquivos (em `$TMPDIR`, apagado no fim), gerar o HTML leva até 60 s; a página abre com 100 000 instâncias. `@escala @gpu`: mediana de `frameMs` de até 33, reaproveitando o HTML que a primeira parte deixou em `$TMPDIR` (gera de novo só se não existir), para a fila `tela` não carregar a criação dos 100 mil arquivos.

**Prova:** `export TMPDIR=$(mktemp -d /private/tmp/repostroll-XXXXXX); ESCALA=1 python3 $HOME/projects/programa/bin/vez pesado 3 npm run check && ESCALA=1 GPU=1 python3 $HOME/projects/programa/bin/vez tela 1 npx playwright test e2e/scale.spec.ts --grep @gpu` → todos passam, e nenhum teste `@escala` pulado. Se o limite de 60 s estourar com a máquina carregada, repetir uma vez e registrar os dois tempos em `docs/decisoes/T7.md`; não aumentar o limite.

---

### T8. Página, README, licença, comunidade e CI

**Papel:** dev-front · **Modelo:** sonnet · **Effort:** medium · **Depende de:** T7

**Arquivos:** criar `site/index.html`, `site/site.css`, `site/demo/zed.html` (gerado), `README.md`, `README.en.md`, `LICENSE` (Apache-2.0), `NOTICE` (three.js, MIT), `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `.github/ISSUE_TEMPLATE/bug.yml`, `.github/ISSUE_TEMPLATE/ideia.yml`, `.github/pull_request_template.md`, `.github/workflows/ci.yml`, `.github/workflows/pages.yml`, `docs/primeiras-tarefas.md`, `e2e/site.spec.ts`, `docs/decisoes/T8.md`.

**Resultado:** quem nunca viu o projeto segue o README e gera o mapa de um repositório seu. A página em `site/` (HTML e CSS sem build, só com `site/tokens.css`) explica em uma tela o que é, mostra o mapa do Zed rodando (`demo/zed.html`), os prints e o vídeo, e os comandos de instalação.

**Passos:**

- [ ] `README.md`: o que é em duas frases, um print, instalar e rodar (clonar, `npm ci`, `npm run build`, `node dist/cli.js <repo>`), opções, como ler o mapa, as seis perguntas, teclas, limites conhecidos (os de `docs/objetivo.md`, mais: arestas de `super::` em módulo embutido são ignoradas; hífen, `[lib] name`, NodeNext e pacote interno só foram provados em exemplos pequenos), privacidade (o arquivo padrão leva caminho local, nomes de autores e ramo; `--share` tira; o comando avisa). Sem prometer `npx`. `README.en.md`: versão curta.
- [ ] `site/index.html` usa estes nomes de mídia, que a T9 grava: `media/1-visao-geral.png`, `media/2-bairro.png`, `media/3-busca.png`, `media/4-dependencias.png`, `media/5-por-onde-comecar.png`, `media/6-noite.png`, `media/tour.mp4`. Créditos: o Zed pertence aos seus autores; o mapa mostra só caminhos e contagens.
- [ ] `ci.yml`: em push e pull request, `actions/checkout@v7`, `actions/setup-node@v7` (Node 24, cache do npm), `npm ci`, `npx playwright install --with-deps chromium`, `npm run check`. `pages.yml`: em push na `main`, `actions/configure-pages@v6`, `actions/upload-pages-artifact@v5` com `path: site`, `actions/deploy-pages@v5`.
- [ ] `SECURITY.md` sem e-mail: relato pelo aviso privado de vulnerabilidade do GitHub. Diz o que é prometido sobre repositório hostil, copiando a lista testada da seção de segurança da arquitetura e nada além dela. `CODE_OF_CONDUCT.md`: Contributor Covenant 2.1, contato pelo mesmo canal.
- [ ] `docs/primeiras-tarefas.md`: 8 tarefas pequenas para a comunidade, cada uma com arquivo de entrada e critério de pronto (por exemplo: extrator de Java, extrator de C#, churn opcional em clone completo, seguir renomeações, exportar PNG, tema de alto contraste, tradução para inglês da tela).
- [ ] `e2e/site.spec.ts`: `layout and links` (em 1440 px e 375 px sem rolagem horizontal; todo `href` e `src` local, menos `media/`, existe; console sem erros; `demo/zed.html` abre com instâncias) e `media exists @midia` (os 7 arquivos existem e não estão vazios).

**Prova:**

```
export TMPDIR=$(mktemp -d /private/tmp/repostroll-XXXXXX) GIT_NO_LAZY_FETCH=1; npm run build \
 && node dist/cli.js $HOME/projects/zed --share --no-open -o site/demo/zed.html \
 && python3 $HOME/projects/programa/bin/vez pesado 3 npx playwright test e2e/site.spec.ts --grep-invert @midia \
 && ruby -ryaml -e 'ARGV.each { |f| YAML.load_file(f) }' .github/workflows/*.yml .github/ISSUE_TEMPLATE/*.yml \
 && test -f LICENSE -a -f NOTICE -a -f CONTRIBUTING.md -a -f CODE_OF_CONDUCT.md -a -f SECURITY.md -a -f README.en.md \
 && ! grep -q "$HOME" site/demo/zed.html && ! grep -rIlE "/Users/[a-z]" --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=.pw-browsers --exclude-dir=dist .
```

Esperado: tudo com saída 0.

---

### T9. QA no Zed, com prints e vídeo reais

**Papel:** qa · **Modelo:** opus · **Effort:** medium · **Depende de:** T8

**Arquivos:** criar `e2e/media.spec.ts`, `site/media/1-visao-geral.png`, `2-bairro.png`, `3-busca.png`, `4-dependencias.png`, `5-por-onde-comecar.png`, `6-noite.png`, `site/media/tour.mp4`, `docs/validacao.md`, `docs/decisoes/T9.md`. Não edita `src/`, `test/`, os outros `e2e/` nem `playwright.config.ts`.

**Resultado:** os 14 critérios conferidos no produto rodando, um por linha em `docs/validacao.md` com comando, resultado e veredito (passou, falhou, não testado). Prints e vídeo gravados do mapa do Zed de verdade. Defeito encontrado vira item numerado em "Defeitos para a T10", com passos para reproduzir e o critério que ele derruba; o QA não corrige. **Escrever "falhou" é o trabalho bem feito:** a prova desta tarefa não exige zero falhas, quem exige é a T10. "Não testado" só vale para o que de fato não deu para rodar, com o motivo.

**Passos:**

- [ ] Seguir o README do zero em um clone limpo dentro do seu `$T`, como quem nunca viu o projeto, e anotar onde travou.
- [ ] Rodar `npm run check` com `ZED_REPO` e `ESCALA=1` (fila `pesado`) e os testes `@gpu` (fila `tela`).
- [ ] Conferir à mão os critérios 2 (tempo e `packs:` antes e depois), 5 (três crates escolhidos na hora, comparando com o `cargo metadata` do gabarito, e um arquivo com `mod tests { use super::*; }` escolhido na hora), 8 (as seis perguntas, contando as interações), 9 e 11 (repositório com `hostileConfig`: nada executa), olhando prints tirados pelo Playwright.
- [ ] **Mapa contra terminal (critério 8g).** Tabela em `docs/validacao.md`, uma linha para cada uma das seis perguntas de `docs/objetivo.md`: passos no mapa (cliques e teclas, contados a partir da página aberta), o comando equivalente no terminal (o mais curto que um desenvolvedor experiente escreveria, rodado no Zed com `GIT_NO_LAZY_FETCH=1`, com o tempo que levou), se as duas respostas batem, e quem ganhou. Dizer com franqueza onde o mapa perde e se ele ajuda a entender o Zed ou só é bonito. Cada pergunta em que o mapa perde vira item para a T10: ou melhora, ou entra como limite no README.
- [ ] `PLAYWRIGHT_BROWSERS_PATH=$PWD/.pw-browsers npx playwright install ffmpeg` (1,4 MB, dentro do projeto). `e2e/media.spec.ts` (`@midia`): gera o mapa do Zed com `--share`, grava os 6 prints em 1440×900 e um vídeo de 20 a 40 s (visão geral, busca por `editor.rs`, voo, dependências de `crates/editor`, clique em `crates/project`, volta, troca para linguagem). Converter com `ffmpeg -i <webm> -c:v libx264 -pix_fmt yuv420p -movflags +faststart site/media/tour.mp4`; até 10 MB. Nenhum print pode mostrar caminho com nome de usuário, nome de autor nem nome de ramo.
- [ ] Abrir cada print e quadros do vídeo e descrever em `docs/validacao.md` o que aparece.
- [ ] Firefox e WebKit: `PLAYWRIGHT_BROWSERS_PATH=$PWD/.pw-browsers npx playwright install firefox webkit` e rodar a suíte com `PW_BROWSER=firefox` e depois `PW_BROWSER=webkit`, sem editar a configuração. Registrar o que passou e o que não; se o download falhar, registrar como não testado. Falha só nesses dois navegadores é limite para o README, não defeito para a T10, a não ser que o mapa nem abra.

**Prova:**

```
export TMPDIR=$(mktemp -d /private/tmp/repostroll-XXXXXX) PLAYWRIGHT_BROWSERS_PATH=$PWD/.pw-browsers ZED_REPO=$HOME/projects/zed; \
 ESCALA=1 python3 $HOME/projects/programa/bin/vez pesado 3 npm run check; echo "check: $?"; \
 GPU=1 ESCALA=1 MIDIA=1 python3 $HOME/projects/programa/bin/vez tela 1 npx playwright test --grep "@gpu|@midia"; echo "gpu e mídia: $?"; \
 test -s site/media/tour.mp4 && test "$(ls site/media/*.png | wc -l)" -ge 6 \
 && test "$(grep -c '^| *[0-9]\+ *|' docs/validacao.md)" -ge 14 \
 && grep -q '^## Mapa contra terminal' docs/validacao.md && grep -q '^## Defeitos para a T10' docs/validacao.md
```

Esperado: mídia gravada, 14 linhas de critério com veredito, a tabela "Mapa contra terminal" com 6 linhas e a seção "Defeitos para a T10" (pode estar vazia, dizendo "nenhum"). Os dois códigos de saída das suítes ficam registrados em `docs/validacao.md`; se não forem 0, o que quebrou está na lista de defeitos.

---

### T10. Correções do QA e fechamento

**Papel:** staff · **Modelo:** opus · **Effort:** medium · **Depende de:** T9

**Arquivos:** modificar em `src/`, `test/`, `e2e/`, `site/` e `README.md` só o que os itens de "Defeitos para a T10" pedirem; modificar `docs/validacao.md` (coluna "Depois da T10"); regravar `site/media/*` e `site/demo/zed.html` se a tela mudou; criar `docs/decisoes/T10.md`.

**Resultado:** cada defeito da T9 corrigido ou, quando é limite de verdade (navegador, pergunta em que o terminal ganha), escrito em "Limites conhecidos" do README. Os critérios afetados repetidos com o mesmo comando que a T9 registrou, e nenhuma linha "falhou" sobrando. Se a T9 não achou nada, esta tarefa só roda a prova.

**Passos:**

- [ ] Para cada item: escrever o teste que reproduz (ou apontar o teste existente que já falha), corrigir, ver passar. Um commit por item.
- [ ] Não afrouxar teste para fechar item. Mudar valor esperado, limite de tempo ou marca de um teste só com uma linha em `docs/decisoes/T10.md` dizendo qual, de quanto para quanto e por quê.
- [ ] Repetir, com o comando que está na linha do critério em `docs/validacao.md`, cada critério que tinha "falhou" e cada critério cujo código foi tocado. Preencher "Depois da T10" com resultado e veredito; a coluna da T9 fica como estava.
- [ ] Se a correção mudou o que aparece na tela, regravar prints e vídeo com `e2e/media.spec.ts` e a demo com `--share`.
- [ ] Item que não fecha continua "falhou". A prova falha, e esse é o resultado certo a relatar: não trocar por "não testado" nem por limite no README se o critério de aceite é claro.

**Prova:**

```
export TMPDIR=$(mktemp -d /private/tmp/repostroll-XXXXXX) PLAYWRIGHT_BROWSERS_PATH=$PWD/.pw-browsers ZED_REPO=$HOME/projects/zed GIT_NO_LAZY_FETCH=1; \
 ESCALA=1 python3 $HOME/projects/programa/bin/vez pesado 3 npm run check \
 && GPU=1 ESCALA=1 MIDIA=1 python3 $HOME/projects/programa/bin/vez tela 1 npx playwright test --grep "@gpu|@midia" \
 && test "$(grep -c '^| *[0-9]\+ *|' docs/validacao.md)" -ge 14 && ! grep -qiE '\| *falhou *\|? *$' docs/validacao.md \
 && ! grep -q "$HOME" site/demo/zed.html
```

Esperado: tudo com saída 0, nenhum teste `@zed`, `@gpu`, `@escala` ou `@midia` pulado, e nenhuma linha de `docs/validacao.md` terminando em "falhou" (a última coluna é "Depois da T10"; nas linhas que a T10 não tocou ela repete o veredito da T9).

---

## Fora da v1

Igual a `docs/objetivo.md`: pasta sem Git, churn, renomeações, outras linguagens, dependência de pacote externo, análise semântica, conteúdo do arquivo no mapa, linha do tempo, modo ao vivo, extensão de editor, servidor, publicação no npm.

## Riscos

1. **Bonito e inútil.** Os prints do protótipo ainda têm nomes sobrepostos e cor quase uniforme. As regras de legibilidade, os critérios 8 e 9, a tabela "Mapa contra terminal" (8g) e o juízo da T9 olhando a tela existem para isso. A T4 só roda com a atividade pronta e mede a distribuição das faixas de cor, para o defeito não aparecer só no QA.
2. **Dependência errada cria central falso.** Medido no Zed: resolver crate por nome fazia 171 crates dependerem de um arquivo de teste, e tratar `super::` de `mod tests { … }` como arquivo pai criaria arestas falsas em 544 arquivos. A v1 resolve pelo manifesto, ignora `super::` em módulo embutido e, na dúvida, não cria aresta. Dentro do crate, só 41% dos `use crate::` chegam a um arquivo específico; o resto cai na raiz. A tela e o README chamam as arestas de aproximação.
3. **Clone sem blobs.** `--numstat` baixou blobs no `.git` do Zed durante o primeiro planejamento. A v1 usa só `--name-only` e `GIT_NO_LAZY_FETCH=1`; o teste `@zed` da T1 confere a contagem de packs.
4. **Repositório gigante.** 100 mil arquivos dão um HTML perto de 15 MB e o raycast custa 35 ms por raio; a varredura de 100 mil arquivos e 1 milhão de commits não foram medidos. Saídas: `--since`, leitura em fluxo, picking pelo treemap.
5. **WebGL por software no CI.** A fluidez só é cobrada com `GPU=1`, nesta máquina. O teste de fumaça do CI depende de o Chromium do Playwright dar WebGL2 no Linux, o que só se confirma depois do push.
6. **Firefox e Safari** não foram testados. A T9 roda com `PW_BROWSER` e registra.
7. **Máquina dividida.** Medição de quadros com outros 14 times usando CPU e GPU pode oscilar. Por isso roda com `vez tela 1` e cobra mediana, não pico.
8. **Leitor de `Cargo.toml` por linha.** Tabela em linha quebrada em várias linhas não é vista e a aresta some. Aceito na v1; agora medido contra o `cargo metadata`, não contra o próprio leitor (no protótipo, 2.278 pares lidos contra 2.282 do gabarito).
9. **Casos que o Zed não exercita.** Crate com hífen, `[lib] name`, dependência renomeada, TypeScript NodeNext e pacote interno com `main` em `dist/` só têm prova nos repositórios de exemplo. Um monorepo de verdade pode mostrar o que os exemplos não previram; fica como limite no README até alguém testar.
10. **Programa pelo `.git/config`.** Três caminhos fechados e testados com controle (git 2.54). Uma versão futura do Git pode criar outra chave que executa programa; o teste de configuração hostil fica na suíte e o `SECURITY.md` diz o que é prometido.
11. **T1 grande.** Ela agora leva também a atividade do Git. Foi a forma de caber em 9 tarefas com uma tarefa de correção no fim; por isso subiu para opus. Se estourar, o corte natural é entregar o visualizador mínimo sem câmera, que a T4 refaz de qualquer jeito.
12. **T10 de tamanho desconhecido.** Depende do que a T9 achar. Se a lista for longa, a T10 fecha primeiro o que derruba critério de aceite e relata o resto como aberto.

## Bloqueios (só o dono resolve)

1. Criar `edsuuu/repostroll` no GitHub, fazer o push e ligar o GitHub Pages. Nenhum agente faz push. O CI só roda de verdade depois disso.
2. Publicar no npm para o comando virar `npx repostroll`. Sem isso a v1 se instala por clone.
3. `$HOME/projects/zed/.git`: o teste de `--numstat` do primeiro planejamento fez o Git baixar blobs e deixou o resto `objects/pack/tmp_pack_FGyKis` (conferido em 22/12/2026: 184 packs, 141 MB, 1 item de lixo). Nada foi apagado. Para limpar: `git -C $HOME/projects/zed gc`.
4. Skills sugeridas pelo primeiro planejador e não instaladas, porque a instalação pede confirmação (números dele, não conferidos): `cloudai-x/threejs-skills@threejs-performance` e `@threejs-interaction` para T4 e T5; `addyosmani/web-quality-skills@accessibility` para T5 e T7. Revise o `SKILL.md` antes de instalar. O plano funciona sem elas.
5. Clicar uma vez em "Abrir no editor" no mapa de um repositório seu e confirmar que o VS Code abre o arquivo. Os agentes só conferem o formato do link, para não abrir janela na sua tela.
