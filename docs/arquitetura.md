# repostroll: arquitetura

## Desenho

Dois programas que se falam por um único formato de dados, o `RepoMap`:

1. **Linha de comando** (Node): lê o repositório com `git`, monta o `RepoMap` e grava um HTML.
2. **Visualizador** (navegador): vem dentro do HTML, lê o `RepoMap` embutido e desenha o mapa.

Não há servidor, banco, porta nem rede. O produto é o arquivo HTML.

```
repostroll <caminho>
  cli.ts            argumentos, mensagens, código de saída, abrir navegador
   ├ scan/git.ts       roda git sem shell e sem rede
   ├ scan/files.ts     git ls-files -z --deduplicate → lê cada arquivo uma vez → linhas, bytes, linguagem
   ├ scan/activity.ts  git log --name-only (em fluxo) → commits, última data, autores
   ├ scan/deps.ts      texto dos arquivos e manifestos → arestas arquivo→arquivo
   ├ repo-map.ts       tipos + montagem da árvore e das somas        (domínio, puro)
   └ html.ts           RepoMap + viewer.js + css → um .html

navegador (dentro do .html)
  viewer/main.ts    lê o JSON embutido e liga as partes
   ├ model.ts          índice, busca                                        (domínio, puro)
   ├ layout.ts         treemap aninhado → retângulos                        (domínio, puro)
   ├ scales.ts         altura e cor por nó                                  (domínio, puro)
   ├ answers.ts        dependências agrupadas, rankings, link do editor     (domínio, puro)
   ├ state.ts          seleção, modo de cor, hash da URL
   ├ city.ts           three.js: prédios instanciados, picking, marcador
   ├ camera.ts         MapControls, andar com teclado, enquadrar
   ├ labels.ts         nomes com nível de detalhe e sem colisão; dica do mouse
   ├ arcs.ts           arcos de dependência
   └ ui/               topbar.ts (migalhas, busca, modo), tree.ts, panel.ts, legend.ts
```

Domínio (`repo-map.ts`, `scan/deps/*`, `model.ts`, `layout.ts`, `scales.ts`, `answers.ts`) não toca disco, `git`, DOM nem three.js: recebe dados e devolve dados. As bordas são `scan/git.ts`, `scan/files.ts`, `html.ts`, `city.ts`, `camera.ts`, `labels.ts`, `arcs.ts` e `ui/`. Sem interface nova: a única fronteira com mais de uma implementação é o extrator de dependências, que é um tipo de função com cinco implementações.

## Stack

Versões conferidas no registro do npm em 22/12/2026 e instaladas juntas numa pasta temporária (ver protótipo).

- Node 22.18 ou mais novo (roda `.ts` direto nos testes). Máquina de desenvolvimento: 24.15. Git 2.54.
- TypeScript 7.1.2 só para checar tipos (`tsc --noEmit`, com `erasableSyntaxOnly`, `allowImportingTsExtensions`, `verbatimModuleSyntax`, `module: nodenext`).
- esbuild 0.28.2 empacota o visualizador (um `.js`) e a linha de comando (um `.js`).
- three 0.188.0, empacotado dentro do visualizador. Licença MIT, citada em `NOTICE`.
- Testes de unidade com `node --test`. Testes de navegador com `@playwright/test` 1.66.1; o navegador é escolhido pela variável `PW_BROWSER` (decisão 14).
- Dependências de desenvolvimento, travadas no `package-lock.json`: `three`, `@types/three`, `@types/node`, `esbuild`, `typescript`, `@playwright/test`. Em tempo de execução: nenhuma.
- GitHub Actions: `actions/checkout@v7`, `actions/setup-node@v7`, `actions/configure-pages@v6`, `actions/upload-pages-artifact@v5`, `actions/deploy-pages@v5` (últimas versões em 22/12/2026).

## Formato `RepoMap` (versão 1)

```ts
export type RepoMap = {
  version: 1;
  repo: {
    name: string;          // nome da pasta raiz
    head: string;          // hash curto do HEAD
    branch: string;        // '' com --share (nome de ramo pode levar nome de gente)
    scannedAt: number;     // epoch em segundos
    commits: number;       // commits lidos (sem merges); a tela mostra nodes[0].commits, sem os vazios
    recentSince: number;   // 30 dias antes da data do HEAD, em segundos
    since: string | null;
    partial: boolean;      // histórico incompleto: clone raso, clone sem árvores, --since ou log interrompido. Clone sem blobs (blob:none) NÃO é parcial
    root: string | null;   // caminho absoluto; null com --share
    editor: 'vscode' | 'zed' | 'cursor';
  };
  authors: string[];       // vazio com --share
  langs: string[];         // langs[0] = 'outros'
  nodes: MapNode[];      // pré-ordem: nodes[0] é a raiz, descendentes logo depois do pai
  edges: [from: number, to: number][]; // arquivo importa arquivo; sem repetição e sem laço
};

export type MapNode = {
  name: string;
  parent: number;          // -1 na raiz
  dir: boolean;
  lang: number;            // índice em langs; 0 em pasta
  lines: number;           // pasta = soma dos filhos
  bytes: number;           // pasta = soma dos filhos
  commits: number;         // pasta = commits distintos que tocaram algo dentro
  recent: number;          // os mesmos, com data a partir de recentSince
  last: number;            // maior data de autoria entre os commits; 0 sem histórico
  authors: [author: number, commits: number][]; // até 3, do maior para o menor
};
```

A pré-ordem é a decisão que barateia o resto: "está dentro da pasta X" vira comparação de intervalo de índices, sem subir a árvore.

`ponytail:` vetor de objetos. Medido no Zed: 142 bytes por nó, 0,7 MB para 4.880 nós; 100 mil nós dão perto de 14 MB. Se pesar, trocar por colunas (`name: string[]`, `parent: number[]`...).

## Fluxo de dados

1. `scan/files.ts`: `git ls-files -z --deduplicate`. Sem `--deduplicate`, um arquivo em conflito de mescla sai uma vez por estágio (reproduzido: `a.txt` três vezes), viraria três prédios e somaria as linhas em triplo. Para cada caminho, `lstat`; link simbólico e submódulo entram com zero linhas. Lê o arquivo uma vez: se há byte nulo nos primeiros 8 KB é binário (zero linhas); senão conta `\n`. Guarda o texto só de arquivos de linguagem com extrator e de manifestos, até 1 MB.
2. `scan/activity.ts`: `git -c log.showRoot=true log -z --no-merges --no-renames --no-ext-diff --no-textconv --no-show-signature --name-only --relative --format=%x00%at%x02%aN [--since=…] HEAD` (mais as opções comuns da seção de segurança), **sem pathspec**, lido em fluxo, cortado em `\0`. Com `-z` o nome vem cru, mesmo com aspas, barra invertida ou quebra de linha; o `%x00` gera um pedaço vazio antes de cada cabeçalho, e nenhum nome de arquivo é vazio. `--no-show-signature` impede que `log.showSignature=true` chame o programa de assinatura a cada commit assinado; `log.showRoot=true` garante os arquivos do commit inicial (com `log.showRoot=false` na configuração ele sai sem nenhum, medido). Para cada commit soma 1 no arquivo e em cada pasta ancestral (uma vez por commit), guarda a maior data e a contagem do autor. Caminho que não está no `ls-files` (arquivo apagado) só conta para as pastas que ainda existem.
3. `scan/deps.ts`: para cada arquivo com extrator, acha as importações e resolve para um caminho que existe no repositório. O que não resolve é descartado.
4. `repo-map.ts`: monta a árvore em pré-ordem, soma linhas e bytes, escolhe os 3 autores de cada nó.
5. `html.ts`: escreve o HTML com o JSON e o visualizador embutidos.
6. No navegador: `model.ts` indexa, `layout.ts` posiciona, `scales.ts` dá altura e cor, `city.ts` desenha. Seleção e modo vivem em `state.ts`; cada parte da tela escuta e reage.

Por que sem pathspec: com `-- .` o Git simplifica o histórico e some com commits de ramos cuja mescla ficou igual a um dos pais. Medido no Zed: `editor.rs` dava 2.709 com `-- .` e 2.710 sem, que é o valor do `rev-list --full-history`. Sem pathspec também é mais rápido (1,7 s contra 2,2 s). Em subpasta, `--relative` já corta os caminhos de fora.

### Dependências

Regra geral: **na dúvida, sem aresta.** Uma aresta que falta deixa o mapa incompleto; uma aresta errada cria um arquivo central que não existe e engana quem está decidindo por onde começar a ler.

Um extrator por linguagem, todos com a mesma assinatura (texto do arquivo e contexto do repositório entram, caminhos saem):

| Linguagem | O que lê | Como resolve |
|---|---|---|
| Rust, dentro do crate | `mod x;`, `use crate::…`, `use super::…`, `use self::…`, com grupos `{a, b}` | Raiz do crate vem de `[lib] path`, `src/lib.rs` ou `src/main.rs`. Caminho de módulo vira `a/b.rs` ou `a/b/mod.rs`, do prefixo mais longo ao mais curto. Sem arquivo correspondente, aponta para a raiz do crate. **Módulo embutido:** dentro de `mod nome { … }` (chaves contadas a partir da linha do `mod`, fora de comentário e de texto entre aspas), `super::`, `self::` e `mod x;` não geram aresta: ali `super` é o próprio arquivo, não o arquivo pai. `use crate::…` dentro do bloco segue valendo, porque é caminho absoluto |
| Rust, entre crates | qualquer caminho `nome::…` fora de comentário | `nome` só vale em dois casos. (1) O `Cargo.toml` do crate de origem o declara em `[dependencies]`, `[dev-dependencies]`, `[build-dependencies]` ou `[target.….dependencies]` com `path = "…"`, direto ou por `workspace = true` (aí o caminho vem de `[workspace.dependencies]` do workspace mais próximo). O nome no código é a chave da dependência com `-` trocado por `_` (`my-core` vira `my_core::`); se a dependência não é renomeada e o crate alvo tem `[lib] name`, vale esse nome. O alvo é a pasta declarada, nunca o nome. (2) É o nome do próprio pacote (com `_`) ou o `[lib] name` dele, o pacote tem lib (`[lib] path` ou `src/lib.rs`) e o arquivo está fora dela (`src/main.rs`, `src/bin/`, `tests/`, `examples/`, `benches/`): aponta para a raiz da lib. Nos dois casos, um `mod nome` declarado no próprio arquivo ganha do nome de crate (a aresta já vem do `mod nome;`). Também ganha o nome que um `use` do arquivo traz de outro caminho: depois de `use std::fs;`, `use smol::{fs, io};` ou `use x::{self as fs};`, `fs::read()` não é o crate `fs`. O próprio `use nome::…` e `::nome` continuam sendo o crate. Depois resolve o módulo como acima |
| TypeScript e JavaScript | `import … from`, `export … from`, `require()`, `import()` com texto fixo | Relativo: o caminho literal; se não existe, troca `.js .jsx .mjs .cjs` por `.ts .tsx .mts .cts` (ESM/NodeNext escreve `./x.js` para `x.ts`); depois tenta acrescentar `.ts .tsx .mts .cts .js .jsx .mjs .cjs` e `index.*`. `paths` do `tsconfig.json`/`jsconfig.json` mais próximo (curinga `*` único). Nome de pacote só vale se o `package.json` mais próximo do arquivo o lista em alguma seção de dependências e existe exatamente um `package.json` no repositório com esse `name`. **Entrada do pacote interno:** para `pkg`, o primeiro que existir no repositório entre `main`, `module` e `exports` (texto ou `exports["."]` em texto) com as trocas de extensão acima, `src/index.*` e `index.*`; para `pkg/sub`, `<pasta>/sub` e `<pasta>/src/sub` pelas regras de relativo. Se `main` aponta para `dist/` (fora do Git) e nada disso existe, nenhuma aresta |
| Python | `import a.b`, `from a.b import c`, `from . import x` | Relativo ao arquivo; absoluto só a partir da raiz do repositório e de `src/`; `a/b.py` ou `a/b/__init__.py` |
| Go | `import "mod/pkg"` | Prefixo do `module` do `go.mod` mais próximo → pasta; aresta para cada `.go` da pasta que não seja `_test.go` |
| PHP | `use A\B\C;` | Mapa `psr-4` do `composer.json` mais próximo → `dir/B/C.php` |

Por que o manifesto manda no Rust: o Zed tem um crate de teste em `tooling/lints/test_fixture/gpui` com `name = "gpui"`, e o `gpui` de verdade é dependência externa. Resolvendo só pelo nome, 171 crates passavam a "depender" desse arquivo de teste e ele virava o mais central do mapa. Pelo manifesto, só 1 crate aponta para ele (o vizinho de teste).

`ponytail:` dentro de `mod nome { … }` todo `super::` é ignorado, inclusive o raro `super::super::x`, que sairia do arquivo; se fizer falta, descer pelos módulos embutidos antes de resolver. Medido no Zed em 22/12/2026: dos 1.763 arquivos `.rs`, 544 só têm `use super::`/`use self::` dentro de `mod x { … }` (quase sempre `mod tests { use super::*; }`); sem a regra, cada um ganharia uma aresta falsa para o arquivo pai.

`ponytail:` expressão regular não vê macro, compilação condicional, importação montada em tempo de execução nem reexportação; o `Cargo.toml` é lido linha a linha, sem analisador TOML (tabela em linha quebrada em várias linhas não é vista). Se a precisão virar queixa, trocar o extrator daquela linguagem por tree-sitter ou o leitor por um analisador TOML sem mexer no resto.

No visualizador, as arestas de um nó selecionado `S` são agrupadas: para cada alvo fora de `S`, o grupo é o filho do ancestral comum mais próximo, do lado do alvo. Selecionar `crates/editor` mostra `crates/project` com o número de arestas; selecionar um arquivo mostra os vizinhos dele na mesma pasta um a um.

Arquivo de trava (`Cargo.lock`, `package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, `bun.lock`, `composer.lock`, `go.sum`, `poetry.lock`, `uv.lock`, `Gemfile.lock`) aparece no mapa, mas fica fora das listas "Por onde começar" e não define a altura máxima. No Zed o `Cargo.lock` tem 4.928 commits contra 2.710 do segundo colocado: sem a regra ele achata todos os prédios e ocupa o topo de uma lista que deveria apontar código.

## Protótipo: o que foi medido

Nesta máquina (M2, 8 núcleos, macOS ARM64) contra `$HOME/projects/zed` (HEAD `3c13985`), em 22/12/2026. Três rodadas: a do primeiro planejador (scripts descartáveis já apagados; restam os prints em `docs/prototipo/`), a conferência e a revisão do plano reprovado, as duas últimas com scripts novos em pasta temporária própria.

### Refeito na conferência

| Pergunta | Comando | Resultado |
|---|---|---|
| Dá para varrer o Zed em segundos? | script Node: `ls-files`, leitura, `log --name-only`, dependências | Sim: 3,1 s. `ls-files` 11 ms; ler 4.015 arquivos (1.981.457 linhas) 0,8 s; `log` de 41.288 commits 1,7 a 2,2 s; dependências 0,1 s |
| A varredura mexe no `.git`? | `git count-objects -v` antes e depois | Não: `packs: 184` antes e depois, com `GIT_NO_LAZY_FETCH=1` |
| A contagem por `--name-only` bate com o Git? | comparado com `rev-list --count --full-history --no-merges` e com a maior data de `log --format=%at` | Sim, sem pathspec: `editor.rs` 2.710, `Cargo.toml` 1.458, `project.rs` 1.565, `README.md` 82, `vim.rs` 323, e as cinco datas iguais. Com `-- .` (comando do rascunho) `editor.rs` dava 2.709 |
| Subpasta funciona? | `git -C crates/editor log … --relative` | Sim: `src/editor.rs` com 2.710 e nenhum caminho de fora |
| Expressão regular acha as dependências entre crates? | por nome, depois por manifesto | Por nome: 1.983 pares, 97,9% declarados, mas com o falso `gpui` (171 dependentes de um crate de teste). Por dependência de caminho no manifesto: 2.267 pares, todos declarados por construção, 99,5% dos 2.278 pares que o próprio leitor do protótipo achou nos manifestos (conferência circular; o gabarito independente está na tabela seguinte); `crates/editor` depende de 40 e é usado por 57, iguais ao manifesto |
| A cadeia de ferramentas funciona junta? | `tsc -p .`, `node --test x.test.ts`, `esbuild --bundle --minify` | Sim. `tsc` 7.1.2 exige `@types/node` para `node:test`. three com `MapControls` empacotado: 564 KB |
| O navegador aguenta, sem abrir janela? | Playwright 1.66.1, `channel: 'chrome'`, headless, `--use-angle=metal --enable-gpu`, página `file://` com a política de segurança de conteúdo | Sim: ANGLE Metal (M2). 4.015 e 100.000 caixas num `InstancedMesh`: mediana de 16,7 ms por quadro nas duas, 1 chamada de desenho. Raycast do three: 2,9 ms com 4 mil, 34,6 ms com 100 mil |
| Dá para gravar vídeo sem instalar nada no sistema? | `recordVideo` do Playwright com `PLAYWRIGHT_BROWSERS_PATH` numa pasta do projeto e `playwright install ffmpeg` (1,4 MB) | Sim: `.webm` de 2,4 MB. Sem isso o Playwright procura o ffmpeg em `~/Library/Caches` e falha |
| A rampa de cor nova se lê no papel? | print `docs/prototipo/4-rampa-no-papel.png` (caixas sintéticas) | Sim: as cinco faixas se separam entre si e do fundo |

### Conferido na revisão do plano reprovado

Git 2.54, Node 24.15, cargo instalado; repositórios de teste criados em pasta temporária, com `GIT_CONFIG_GLOBAL=/dev/null`.

| Pergunta | Como | Resultado |
|---|---|---|
| O `log` do plano executa programa do `.git/config`? | repositório com commit de cabeçalho `gpgsig` (escrito com `hash-object -t commit -w`), `log.showSignature=true`, `gpg.program=<script que cria arquivo>` | Sim, executava. Com `--no-show-signature` não executa |
| `log.showRoot=false` muda a contagem? | mesma pasta | Sim: o commit inicial sai sem arquivos. Com `-c log.showRoot=true` volta |
| Que outras chaves executam algo nos quatro comandos? | 36 chaves hostis de uma vez (`gpg.*.program`, `diff.*`, `filter.*`, `alias.*`, `pager.*`, `core.hooksPath`, `core.sshCommand`, `credential.helper`...) contra os comandos finais | Nenhuma executou. Controles: `ls-files` sem `-c core.fsmonitor=false` executa; `log --name-only` sem `--no-ext-diff`/`--no-textconv` não executa |
| Sem `GIT_NO_LAZY_FETCH=1` o Git chama o remoto? | clone `--filter=tree:0`, `partialclonefilter` apagado, URL trocada por `ext::<script>` | Sim, o script roda. Com a variável: `fatal: unable to read tree`, saída 128, nada executa |
| Clone sem blobs é histórico parcial? | clones `--filter=blob:none`, `--filter=tree:0` e `--depth 1` de um repositório de 3 commits | `blob:none`: `log --name-only` completo, saída 0. `tree:0`: saída 128. `--depth 1`: `--is-shallow-repository` é `true`. O Zed é `blob:none` e não é raso |
| `ls-files` repete caminho em conflito? | mescla com conflito em `a.txt` | Sim, três vezes. Com `--deduplicate`, uma |
| `cargo metadata` serve de gabarito? | `cargo metadata --no-deps --offline --format-version 1 --manifest-path <zed>/Cargo.toml`, fora da pasta do Zed | Sim: 0,3 s, 247 pacotes, 2.282 pares de caminho; `editor` com 40 de saída e 57 de entrada (igual ao protótipo). Nenhum pacote nem dependência de caminho com hífen, nenhuma renomeada, nenhum `[lib] name` diferente: o Zed não exercita esses casos, eles só têm prova nos repositórios de exemplo |
| Quantos arquivos só têm `super::` em módulo embutido? | script aproximado, contando chaves a partir de `mod x {` | 544 de 1.763 `.rs` (mais 63 com os dois tipos e 119 só no nível do arquivo) |
| Crate usa o próprio nome fora da lib? | `cargo metadata`: pacotes com lib e mais algum alvo | 24 pacotes. Exemplo: `crates/project/tests/integration/project_tests.rs` linha 60, `use project::{`. Já `crates/zed/src/main.rs` linha 80 (`use zed::{`) é outro caso: o pacote `zed` não tem lib e `zed` ali é o `mod zed;` da linha 6 |
| `heightOf(0, 0)` | `1.5 + 70 * Math.sqrt(Math.min(1, 0 / 0))` no Node | `NaN` |

### Herdado do primeiro planejador, não refeito

- Layout em treemap: 1,7 ms para 4.015 arquivos (aparece no cabeçalho dos prints) e 19 ms para 100.375.
- `git log --numstat` em clone sem blobs não terminou em 5 minutos e fez o Git baixar blobs do Zed. Não foi repetido de propósito. O estado atual do `.git` do Zed bate com o relato: 184 packs, 141 MB, um resto `tmp_pack_FGyKis`.
- `mod x;` resolve 92% (1.359 de 1.478) e `use crate::…` chega a um arquivo específico em 41% (2.671 de 6.449); o resto cai na raiz do crate.

### Legibilidade: o que os prints mostram

O maior risco não era desempenho, era o mapa ser bonito e ilegível. `1-ilegivel.png` é um bloco laranja sem nome: cor por idade absoluta deixou tudo igual e os 252 crates viraram uma massa só. `2-visao-geral.png` e `3-crate-editor.png` já separam bairros e variam a cor, **mas ainda têm defeitos**: nomes se sobrepõem (`editor` com `src`, `crates` com `project`), a pasta `src` de filho único ganha nome próprio, e a cor mal varia porque quase tudo é recente. Ou seja, as regras 3 e 4 abaixo não estavam prontas no protótipo. Elas são requisito e têm teste na T4, que só começa com a atividade do Git já pronta (T1): altura e cor não se validam com `commits = 0` em todo arquivo.

1. Cor por quantil (posição do arquivo no ranking), nunca por valor absoluto.
2. Rua entre bairros proporcional ao nível: larga entre pastas de topo, fina lá dentro.
3. Pasta com um único filho que é pasta se funde com ele (`editor/src` é um bairro só, com um nome só).
4. Nome de nó (bairro ou arquivo) só quando a largura na tela passa de 90 px, sem sobreposição, e ganha o de maior área.
5. Altura por raiz quadrada da razão com o arquivo mais alterado (sem contar arquivo de trava), com teto de 7% do lado da cidade, para um arquivo quente não tapar o bairro. Sem atividade nenhuma (`maxCommits` 0: clone sem árvores, repositório só com arquivo de trava) todo prédio fica na altura mínima, 1,5; a divisão `0/0` daria `NaN` e a cena sumiria (conferido no Node).
6. Quantil por posto médio: valores iguais recebem o mesmo quantil e, se todos são iguais, 0,5. Mapa sem histórico fica de uma cor só, na faixa do meio, com as caixas visíveis.

Não testado: Firefox, Safari, WebGL por software, workspace Rust com hífen no nome dos crates, projeto TypeScript NodeNext de verdade, repositório com 1 milhão de commits, varredura de 100 mil arquivos, extratores de TypeScript, Python, Go e PHP, CI no GitHub.

## Decisões

| # | Decisão | Alternativa | Motivo |
|---|---|---|---|
| 1 | Saída é um HTML único com dados e visualizador embutidos | Servidor local que serve o mapa | Sem porta, sem processo vivo, sem CORS. O arquivo se guarda, se anexa e é a própria demo do site. Custo: não mostra conteúdo de arquivo; o painel abre no editor |
| 2 | TypeScript em Node, uma linguagem só | Binário em Rust com o visualizador embutido | O tempo é do `git`, não do nosso código (3 s no Zed). Rust exigiria duas cadeias de build para ganhar milissegundos |
| 3 | Chamar o `git` instalado | libgit2 ou isomorphic-git | Zero dependência e o `git` nativo é o mais rápido para percorrer histórico. Custo: precisa de `git` no PATH |
| 4 | Atividade = commits e última data, por `--name-only` sem pathspec | Churn por `--numstat`; `log -- .` | `--numstat` baixa blobs em clone sem blobs. `-- .` perde commits por simplificação de histórico (medido) |
| 5 | Importações por expressão regular, com nomes de pacote resolvidos pelo manifesto | tree-sitter; resolver só pelo nome | No protótipo, 2.267 pares achados no Zed, sem o falso central que a resolução por nome criava; contra os 2.282 do gabarito (`cargo metadata`) isso dá 99,3%. tree-sitter traria megabytes e build por gramática |
| 6 | three.js com `InstancedMesh` em WebGL2 | WebGL puro; deck.gl; WebGPU | Uma chamada de desenho para todos os prédios (medido: 100 mil a 60 quadros por segundo); raycast e `MapControls` prontos |
| 7 | Cidade em treemap aninhado | Grafo de forças em 3D | Posição estável (a mesma pasta está sempre no mesmo lugar), área tem significado. Grafo de forças com 4 mil nós vira novelo |
| 8 | Layout calculado no navegador | Layout calculado na linha de comando | Leva milissegundos; manter no visualizador deixa o `RepoMap` sem geometria e permite mudar a aparência sem revarrer |
| 9 | Desenhar só quando algo muda | Laço contínuo a 60 quadros | Mapa parado não gasta bateria nem esquenta a máquina |
| 10 | Tela em DOM e CSS, sem framework | React ou similar | São três painéis e uma busca. Framework dobraria o tamanho do HTML |
| 11 | `node --test` com TypeScript direto | Vitest ou Jest | Já vem no Node; nenhuma dependência nem configuração |
| 12 | Somente repositório Git | Varrer qualquer pasta | Sem Git não há atividade nem lista confiável de arquivos (`.gitignore`). Fica fora da v1 |
| 13 | Política de conteúdo com o `sha256` do único script | `script-src 'unsafe-inline'` | Nome de arquivo é dado hostil. Com o hash, um `onerror` injetado não roda nem se alguém esquecer um `textContent`. Custa três linhas com `node:crypto` |
| 14 | Testes locais no Chrome já instalado, sempre headless. `PW_BROWSER` escolhe: `chrome` (padrão fora do CI, único com `channel: 'chrome'`), `chromium` (padrão no CI), `firefox`, `webkit` | Baixar sempre os navegadores do Playwright; `channel` fixo | Nada instalado fora da pasta do projeto e nenhuma janela na tela do dono; GPU de verdade confirmada. Com `channel` fixo a T9 não conseguia rodar Firefox e WebKit sem editar a configuração. O nome não é `BROWSER` porque essa variável já existe em outras ferramentas |
| 15 | Arquivo de trava fora dos rankings e da escala de altura | Tratar igual aos outros | No Zed o `Cargo.lock` lidera "mais alterados" com folga e não ensina nada sobre o código |
| 16 | Saída padrão em pasta nova (`mkdtemp` em `os.tmpdir()`) | Caminho fixo `<tmp>/repostroll/` | Caminho previsível em pasta compartilhada pode ser link plantado por outro usuário |
| 17 | Gabarito das dependências do Zed é o `cargo metadata --no-deps --offline`, rodado fora da pasta do Zed | Conferir com o próprio leitor de `Cargo.toml` | Com o mesmo leitor dos dois lados, uma tabela não entendida some dos dois e a taxa fica perto de 100% sem provar nada. `--no-deps` só lê manifestos: 0,3 s, não compila, não cria `target/` e não tocou o `Cargo.lock` (data conferida antes e depois). Cobre os 247 pacotes do workspace; os 6 de `tooling/lints` ficam com o critério 5d |
| 18 | Sem `--share`, uma linha no `stderr` avisa que o HTML leva caminho local e nomes | Padrão já anônimo | O caminho absoluto é o que faz "Abrir no editor" funcionar, que é o uso principal. O aviso custa uma linha e evita anexar sem saber |

Decisões tomadas durante a implementação vão para `docs/decisoes/T<n>.md`, um arquivo por tarefa. As revisões do plano (o que foi aceito, o que foi rejeitado e por quê) ficam em `docs/decisoes.md`.

## Linha de comando

```
repostroll [caminho]            padrão: pasta atual
  -o, --out <arquivo.html>      padrão: <tmp>/repostroll-XXXXXX/<nome>-<head>.html
      --no-open                 não abre o navegador
      --since <data>            limita o histórico (repassado ao git)
      --share                   remove caminho absoluto, nomes de autores e nome do ramo
      --editor <vscode|zed|cursor>   padrão: vscode
      --json                    imprime o RepoMap no stdout e não gera HTML
  -h, --help    -v, --version
```

Apontar para uma subpasta mapeia só ela: os comandos rodam com `git -C <subpasta>` e o `log` usa `--relative`.

Código de saída: 0 certo, 2 erro de uso ou de ambiente, 1 erro inesperado. Mensagens em português, em `stderr`; `stdout` só leva o caminho do HTML ou o JSON. Ao gerar HTML sem `--share`, o `stderr` leva uma linha: `aviso: este arquivo contém o caminho local e nomes de autores; use --share para anexar ou publicar`.

## Visualizador

- **Cena:** dois `InstancedMesh`, um para o chão dos bairros e um para os prédios. Luz hemisférica e uma direcional, sem sombra.
- **Câmera:** `MapControls` do three (arrastar move, rolar aproxima, botão direito gira). Teclado move o alvo no plano. Enquadrar = voar até a caixa do nó em 600 ms.
- **Picking:** raycast do three no `InstancedMesh`, no clique e no movimento do mouse no máximo a cada 50 ms, nunca com a câmera em movimento. `ponytail:` custo linear por raio (medido: 3 ms com 4 mil, 35 ms com 100 mil). Se pesar, consultar o treemap pelo ponto no chão.
- **Seleção:** contorno de arestas em `--ink` em volta do nó e um alfinete vertical em `--accent` acima dele, mais alto que o prédio mais alto. Cor do prédio não muda: a rampa de recência vai do claro ao escuro e qualquer cor de destaque some em alguma faixa.
- **Nomes e dica:** `labels.ts` desenha nomes em DOM por cima da cena (regra 4). Passar o mouse mostra caminho, linhas, commits e última alteração.
- **Arcos:** com um nó selecionado, até 40 arcos para os grupos de dependência com mais arestas: saída em linha cheia `--ink`, entrada em linha tracejada `--dep-in`. Cor nunca é o único sinal.
- **Passeio:** `state.ts` guarda até 8 paradas. Lugar novo entra depois da parada atual; subir para a pasta de cima ou voltar a uma parada não muda nada. `route.ts` acha o caminho de porta a porta (Dijkstra com custo de virada) usando como ruas os lados das quadras das pastas que separam os dois lugares, sem tocar DOM nem three.js. `trail.ts` desenha o tracejado e põe as placas; `ui/walk.ts` mostra a faixa. `ponytail:` acima de 1.500 quadras o trecho vira linha reta; uma fila de prioridade sobe esse limite.
- **Painel sem seleção:** "Por onde começar" com três listas de 10 arquivos (mais dependidos, mais alterados, maiores) e duas de pastas (mais linhas, mais vivas).
- **Painel com seleção:** caminho, linguagem, linhas, commits, última alteração, 3 autores, "depende de" e "é usado por" (clicáveis), e "Abrir no editor". As arestas são apresentadas como aproximação.
- **Árvore lateral:** `role="tree"` com foco itinerante, filhos criados só ao expandir. É o caminho de teclado e de leitor de tela para tudo que a cena mostra.
- **Estado na URL:** `#p=<caminho>&c=<recencia|linguagem>`. Um link pode trazer um passeio pronto, com `w=<caminho>` repetido na ordem das paradas; a página só grava a seleção.

## Segurança e privacidade

- **Git sem shell e sem rede.** `execFile`/`spawn` com vetor de argumentos, `--` antes de caminhos, `--no-pager`, ambiente com `GIT_NO_LAZY_FETCH=1`, `GIT_ALLOW_PROTOCOL` vazio, `GIT_OPTIONAL_LOCKS=0`, `GIT_TERMINAL_PROMPT=0` e `-c core.fsmonitor=false -c core.quotepath=off -c log.showRoot=true` em todo comando. O `log` leva `--no-ext-diff --no-textconv --no-show-signature`. A ferramenta só roda `rev-parse`, `ls-files`, `log` e `config --get-regexp`.
- **Repositório é entrada hostil.** O `.git/config` de um repositório baixado pode apontar programas. Três caminhos foram reproduzidos com git 2.54 em 22/12/2026, cada um com o controle (sem a proteção, o script roda) e têm teste na T1:
  - `core.fsmonitor` no `ls-files`: fechado por `-c core.fsmonitor=false`;
  - `log.showSignature=true` com `gpg.program` e um commit com cabeçalho `gpgsig`, no `log`: fechado por `--no-show-signature`. O comando do plano anterior executava o script. Vale também sem ataque: quem tem `log.showSignature=true` na configuração global dispararia a verificação em cada commit assinado;
  - remoto promissor com URL `ext::<script>` quando falta um objeto: fechado por `GIT_NO_LAZY_FETCH=1` (o `log` falha com "unable to read tree" e a ferramenta segue sem atividade). Num Git que não conhece essa variável, quem fecha é `GIT_ALLOW_PROTOCOL` vazio, que nega todo transporte ("transport 'ext' not allowed").

  Com as opções finais, o mesmo repositório com `gpg.ssh.program`, `gpg.x509.program`, `diff.external`, `diff.<driver>.textconv` e `command`, `filter.*`, `alias.log`, `alias.ls-files`, `core.pager`, `pager.log`, `core.hooksPath`, `core.sshCommand`, `core.editor`, `core.askPass` e `credential.helper` também não executou nada. `--no-ext-diff` e `--no-textconv` são precaução: com `--name-only` o Git não chegou a chamar esses programas nem sem elas. A promessa é só esta lista, com esta versão do Git; uma versão nova pode criar outra chave, e por isso o teste de configuração hostil fica na suíte.
- **Nome de arquivo é dado hostil.** O JSON embutido troca `<` por `\u003c`; o visualizador só escreve texto com `textContent`, nunca `innerHTML`.
- **A página não fala com ninguém.** `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-…'; style-src 'unsafe-inline'; img-src data:">`. O JSON vai em `<script type="application/json">`, que não executa. Sem fonte externa, sem telemetria. `ponytail:` estilo com `'unsafe-inline'`; trocar por hash se entrar CSS vindo de dado.
- **Link de editor** só com esquema da lista fixa e caminho montado a partir de `repo.root`.
- **Compartilhar.** Por padrão o HTML leva o caminho absoluto (para abrir no editor), nomes de autores (sem e-mail) e o nome do ramo, e o comando avisa disso no `stderr`. `--share` tira os três (`root: null`, `authors: []`, `branch: ''`). Nomes de pasta e de arquivo ficam: são o próprio mapa. A demo do site é gerada com `--share`.
- **Só leitura.** Nada é escrito dentro do repositório lido. Links simbólicos não são seguidos.

## Falhas

| Situação | Comportamento |
|---|---|
| Caminho não existe ou não é repositório Git | Mensagem com o caminho e a dica (`git init` ou apontar para a raiz), saída 2 |
| `--since` com data que não existe, palavra que o Git não conhece ou data futura | Mensagem com dois exemplos, saída 2. O Git sozinho aceitaria e usaria a data de hoje |
| `git` não encontrado | Mensagem pedindo para instalar o Git, saída 2 |
| Repositório sem commits ou sem arquivos | Mensagem, saída 2 |
| Clone raso (`rev-parse --is-shallow-repository`) ou `--since` | Mapa gerado, `partial: true`, aviso no terminal e faixa "histórico parcial" |
| Clone sem blobs (`partialclonefilter` = `blob:none`, o caso do Zed) | Histórico inteiro: `partial: false`, sem faixa |
| Clone sem árvores (`partialclonefilter` começa com `tree:`) | Atividade pulada (zero), `partial: true`, mesmo aviso |
| `git log` termina com erro no meio (árvore ausente sem o filtro declarado, objeto corrompido) | A contagem lida até ali é descartada: atividade zero, `partial: true`, aviso com a primeira linha do erro do Git. O mapa sai |
| Índice em conflito de mescla | Cada arquivo entra uma vez (`--deduplicate`), com o conteúdo que está no disco |
| Arquivo listado mas ausente do disco, ilegível ou maior que 1 MB | Entra no mapa; sem linhas se não deu para ler; sem dependências |
| Nome com `"`, `\`, tabulação ou quebra de linha | Entra no mapa pelo `ls-files -z`; perde a atividade. `ponytail:` trocar por `log -z` se alguém reclamar |
| Manifesto que o leitor não entende | Sem arestas de pacote para aquele manifesto; o resto segue |
| Sem WebGL2 | Aviso no lugar da cena; árvore, busca e painel seguem funcionando |
| Não conseguiu abrir o navegador | Imprime o caminho do HTML e sai com 0 |
| `-o` em pasta sem permissão | Mensagem com o caminho, saída 2 |

## Direção visual

**Ideia:** um passeio pelo código. A pessoa sai de um lugar, anda pelas ruas até outro e o caminho fica no chão, com paradas numeradas. Papel e tinta no fundo, nomes de bairro em caixa alta espaçada com halo da cor do papel, linhas finas. A rampa quente é do dado; o petróleo (`--accent`) é da pessoa: caminho, parada, alfinete, link e foco.

**Evitar:** fundo preto com neon, vidro fosco, gradiente roxo, cantos muito arredondados, animação sem função.

**Tela:** barra de 44 px no topo (nome, migalhas, busca, modo de cor); árvore de 280 px à esquerda; painel de 340 px à direita; cena no meio; legenda no canto inferior esquerdo da cena. Abaixo de 900 px a árvore vira gaveta e o painel sobe de baixo.

### Tokens

Fonte única em `site/tokens.css`, usada pelo visualizador e pela página. Claro por padrão, escuro por `prefers-color-scheme` e `[data-theme]`. Contrastes calculados pela fórmula da WCAG 2.1; o par é (sobre `--paper`, sobre `--paper-2`).

| Token | Papel (claro) | Noite (escuro) | Uso |
|---|---|---|---|
| `--paper` | `#F4F0E6` | `#12161C` | fundo |
| `--paper-2` | `#EAE4D6` | `#1A2029` | painéis |
| `--ink` | `#1D2530` | `#E8E2D4` | texto (13,6 e 12,2; 14,1 e 12,7) |
| `--ink-2` | `#4A5565` | `#A9B0BC` | texto secundário (6,6 e 6,0; 8,3 e 7,5) |
| `--line` | `#C9C0AC` | `#2E3744` | divisórias |
| `--line-strong` | `#8A8068` | `#6B7686` | borda de controle (3,4 e 3,1; 3,9 e 3,6) |
| `--accent` | `#0B5F5F` | `#4FC4C0` | caminho, parada, alfinete, link e foco (6,6 e 5,9; 8,6 e 7,8) |
| `--dep-in` | `#6D3894` | `#C39BE6` | dependência de entrada (7,0 e 6,3; 7,9 e 7,1) |
| `--warn` | `#8A4B00` | `#F0B45A` | faixa de aviso (6,0 e 5,4; 9,8 e 8,9) |
| `--ground-a` | `#E9E4D9` | `#1B222C` | chão, níveis pares |
| `--ground-b` | `#DED8CA` | `#242D39` | chão, níveis ímpares |
| `--heat-1` … `--heat-5` | `#DDB84E` `#D98F3C` `#C4622B` `#9F361C` `#6E1D10` | `#3D4756` `#6E5A44` `#A86F38` `#DD8E3A` `#FFC061` | recência por quantil, do antigo ao recente |

Regras da rampa, cobradas em teste: a luminosidade anda sempre no mesmo sentido; faixas vizinhas têm contraste de pelo menos 1,3 entre si; toda faixa tem pelo menos 1,3 contra os dois chãos (no claro, de 1,34 a 8,97; no escuro, de 1,48 a 9,88). O rascunho usava `#F6E9B8 #F0C56B …` sobre chão `#D9D5CB`: a segunda faixa ficava a 1,05 do chão e sumia vista de cima.

Cores de linguagem (base Okabe-Ito, segura para daltonismo), para as 7 linguagens com mais linhas, na ordem: `#0072B2` `#D55E00` `#009E73` `#CC79A7` `#E69F00` `#56B4E9` e a sétima `#8A6D00` no claro, `#F0E442` no escuro (o amarelo original fica a 1,04 do chão claro). As demais `#8C8C8C`. A legenda sempre traz o nome ao lado da cor.

| Token | Valor |
|---|---|
| `--font-ui` | `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif` |
| `--font-mono` | `ui-monospace, "SF Mono", Menlo, Consolas, monospace` (caminhos, números, nomes de bairro) |
| `--t-1` a `--t-4` | 12, 13, 15, 20 px |
| `--s-1` a `--s-5` | 4, 8, 12, 16, 24 px |
| `--radius` | 2 px |
| `--focus` | contorno de 2 px em `--accent`, afastado 2 px |
| `--fly` | 600 ms, `cubic-bezier(.2,.7,.2,1)` (voo da câmera) |
| `--walk` | 1100 ms por trecho, ritmo constante (o caminho até a parada nova) |
| `--ui` | 160 ms, `ease-out` (painéis) |

Com `prefers-reduced-motion: reduce`, `--fly`, `--walk` e `--ui` valem 0. Fontes do sistema: a página não pode buscar nada na rede.
