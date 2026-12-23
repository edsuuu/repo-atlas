# Validação da v1

QA da T9 em 23/12/2026, sobre o commit `775a2cc`. Mac M2 com 8 núcleos dividido com outros times (carga entre 15 e 25), Node 24.15, Git 2.54, Chrome instalado. `ZED` é o clone do Zed no HEAD `3c13985`. O QA não corrigiu nada.

**Resultado: 13 critérios passaram e 1 falhou (o 9).** Há 6 itens em "Defeitos para a T10".

## Suítes

| Comando | Saída | Resultado |
|---|---|---|
| `ESCALA=1 ZED_REPO=ZED npm run check` | 0 | unidade: 87 passam, 0 pulados. Navegador: 63 passam, 3 pulados (2 `@gpu` e 1 `@midia`, que rodam no comando abaixo) |
| `GPU=1 ESCALA=1 MIDIA=1 ZED_REPO=ZED npx playwright test --grep "@gpu\|@midia"` | 0 | 5 passam |

## Critérios

`$T` é uma pasta temporária e `CLI` é `node dist/cli.js`, gerado num clone limpo pelo README.

| Nº | Critério | Comando ou teste | Resultado | T9 | Depois da T10 |
|---|---|---|---|---|---|
| 1 | Um comando | `CLI ZED` com um `open` de mentira no PATH; `CLI ZED --no-open -o $T/zed.html` | Saída 0 nos dois. O `open` recebeu o caminho do HTML; com `--no-open` só gravou (1,5 MB). A abertura no navegador de verdade não foi testada, para não abrir janela na tela do dono | passou | pendente |
| 2 | Rápido e sem rede | `time CLI ZED --no-open -o …`; `git -C ZED count-objects -v` antes e depois | 9,3 s (limite 15). `packs: 184` nas duas leituras | passou | pendente |
| 3 | Arquivos completos | `CLI ZED --json` contra `git ls-files --deduplicate -z` | 4.015 caminhos idênticos; soma dos arquivos e total da raiz: 1.981.457 linhas | passou | pendente |
| 4 | Atividade correta | `git rev-list --count …` e `git log --format=%at …` nos 5 arquivos | Commits e datas iguais: 2.710, 1.458, 1.565, 82 e 323 commits | passou | pendente |
| 5 | Dependências | `test/deps.test.ts`; à parte, `--json` contra `cargo metadata` | Gabarito de 247 pacotes e 2.282 pares: 2.263 achados (99,2%), nenhum fora dele, nenhuma aresta de fora para o `gpui` de teste. À mão: `terminal_view` 20 de 20, `git_ui` 41 de 43 (`component` e `remote_connection` não aparecem por nome no `src`), `collab` 47 de 48 (o que falta é ele mesmo). `agent_ui/src/system_notifications.rs`, com `use super::*` só em `mod tests`, não tem aresta | passou | pendente |
| 6 | Completo e fluido | `e2e/city.spec.ts` com `GPU=1` | 4.015 prédios; mediana de 16,7 ms em 120 quadros (limite 33) | passou | pendente |
| 7 | Navegável | `e2e/navigation.spec.ts`, 7a a 7g | Todos passam; busca até `editor.rs` em 637 ms (limite 2 s) | passou | pendente |
| 8 | Útil | `e2e/panel.spec.ts`, 8a a 8f; tabela abaixo (8g) | Todos passam com até 3 interações, conferidos com `git`. O clique em "Abrir no editor" não foi testado, só o endereço | passou | pendente |
| 9 | Legível | `e2e/city.spec.ts` e `navigation.spec.ts` em 1440×900; visão geral aberta em mais 9 tamanhos | Em 1440×900 passa com 10 nomes, o mínimo exato. **Em 1280×720 e 1366×768 aparecem 9.** Nomes de arquivo, dica e legenda estão certos, sem nomes encostados. Ver defeitos 1 e 2 | falhou | pendente |
| 10 | Acessível | `e2e/a11y.spec.ts`, `test/tokens.test.ts`, testes de `reducedMotion` e sem WebGL | Todos passam. Leitor de tela não testado | passou | pendente |
| 11 | Privado e seguro | `e2e/offline.spec.ts`, `test/git.test.ts`, `test/cli.test.ts`; à mão, repositório de `hostileConfig` com commit assinado | Nada executou pelo produto; o controle (`git log` comum) executou. Com `--share` o HTML não tem caminho, autor nem ramo; sem ele, tem os três e avisa | passou | pendente |
| 12 | Erros claros | `CLI` em pasta sem Git, repositório vazio, sem `git` no PATH, `--depth 1` e `--since` | Uma frase e saída 2 nos três erros; mapa e aviso de histórico parcial nos outros. Clone sem árvores e sem blobs: `test/cli.test.ts`. Ver defeito 4 | passou | pendente |
| 13 | 100 mil arquivos | `e2e/scale.spec.ts` com `ESCALA=1` e `GPU=1` | HTML em 21,4 s (limite 60), 14,9 MB, página pronta em 1,0 s, mediana de 16,7 ms por quadro | passou | pendente |
| 14 | Entregue | README num clone limpo; `site/index.html` no Chrome; leitura de `.github/` | README funciona. Página com a demo, 6 prints de 1440×900 e vídeo tocando, sem erro. Licença e arquivos de comunidade presentes. O CI chama `npm run check`, o mesmo daqui; **no GitHub ele nunca rodou**, depende da publicação | passou | pendente |

### README do zero

`git clone` da pasta local (o endereço do GitHub ainda não existe), `npm ci --offline` a partir do cache (8 s), `npm run build` e o mapa. Não travei em nenhum passo. A instalação baixando do npm não foi testada.

## Mapa contra terminal

Passos no mapa contados a partir da página aberta. Gerar o mapa custa 9,3 s uma vez. Terminal rodado no Zed com `GIT_NO_LAZY_FETCH=1`.

| Pergunta | Passos no mapa | Terminal | Tempo | Batem? | Quem ganhou |
|---|---|---|---|---|---|
| 1. Onde está o grosso do código? | 0: `crates`, 93%, já está no índice | `git ls-files -z \| xargs -0 wc -l \| grep -v " total$" \| awk '{split($2,a,"/"); s[a[1]]+=$1} END{for(k in s) print s[k],k}' \| sort -rn` | 0,6 s | Sim na ordem do topo. O `wc` conta quebras de linha de imagens e fontes (44.544 a mais) | mapa |
| 2. O que está vivo e o que está parado? | 2: abrir a legenda, passar o mouse na mancha amarela (`crates/vim/test_data`, 2023) | `git log --no-merges --no-renames --since="1 month ago" --name-only --format= \| cut -d/ -f1-2 \| sort \| uniq -c \| sort -rn` | 0,1 s | Em parte. O mapa mostra o parado; no vivo, quase todo prédio grande tem a mesma cor e não há ordem. O terminal dá a ordem, mas põe no topo `crates/gpui`, que já saiu do repositório | terminal para o vivo, mapa para o parado |
| 3. Quais arquivos todo mundo mexe? | 1: "Mais alterados" | `git log --no-merges --no-renames --name-only --format= \| sort \| uniq -c \| sort -rn \| head -11` | 12,0 s | Sim, sem contar o `Cargo.lock`. Sem `--no-renames` o comando falha no clone sem blobs | mapa |
| 4. Do que `crates/editor` depende e quem depende dele? | 3: `crates`, `editor`, "Mostrar todos" | `cargo metadata --no-deps` com um filtro em Python; só os dependentes: `grep -lE "^editor(\.workspace)? *=" crates/*/Cargo.toml` | 1,0 s; 0,04 s | Sim: 40 e 57 | mapa. Para só listar dependentes em Rust, o `grep` empata |
| 5. Por onde começar a ler? | 0: "Mais usados" já aberto | `git grep -hoE "^ *(pub )?use [a-z_]+::" -- "crates/*.rs" \| sed "s/.*use //" \| sort \| uniq -c \| sort -rn` | 1,3 s | Em parte: `util`, `settings`, `project`, `language`, `ui` e `collections` nos dois. O terminal dá crates misturados com `std` e externos; o mapa dá arquivos | mapa |
| 6. Quem mais mexeu em `crates/editor`? | 2: `crates`, `editor` | `git shortlog -sn --no-merges --full-history HEAD -- crates/editor \| head -3` | 2,7 s | Sim: 638, 594 e 520 commits | terminal: um comando curto, que mostra todos e não só três |

**Ajuda ou só é bonito?** Ajuda, mas quem responde é mais o índice do que a cidade. As perguntas 1, 3, 5 e 6 saem das listas, sem olhar o 3D. A cidade ganha em duas coisas que o terminal não dá: ver as manchas paradas de uma vez e ver para onde vão as dependências de uma pasta. Para ordenar o que está vivo, ela perde. A medida é em passos, feita por um agente; tempo de pessoa não foi medido.

## Prints e vídeo

Gravados por `e2e/media.spec.ts` no Chrome, com o mapa do Zed gerado com `--share`, só com cliques e teclas. Abri cada print e 9 quadros do vídeo: nenhum mostra caminho local, autor ou ramo.

| Arquivo | O que aparece |
|---|---|
| `1-visao-geral.png` | Cidade inteira, 10 nomes, árvore à esquerda, "Por onde começar" à direita, legenda fechada |
| `2-bairro.png` | `crates/editor` enquadrado, com nomes de arquivos. Os arcos passam por cima de parte da cidade |
| `3-busca.png` | `editor.rs` digitado e cinco resultados com o número de commits |
| `4-dependencias.png` | Arcos de `crates/editor` sobre a cidade inteira e as listas "Depende de" (40) e "É usado por" (57) |
| `5-por-onde-comecar.png` | Janela de 960×600 ampliada: o índice fica legível na página. Só 4 nomes na cidade |
| `6-noite.png` | Visão geral no tema escuro |
| `tour.mp4` | 26,9 s, 1440×900, 6,6 MB: visão geral, giro, busca, voo até `editor.rs`, dependências de `crates/editor`, `crates/project`, volta e cor por linguagem |

## Firefox e WebKit

**A suíte não foi testada em nenhum dos dois.** `PW_BROWSER=firefox` e `PW_BROWSER=webkit` param em `Executable doesn't exist`: os navegadores do Playwright não estão na máquina, e baixá-los espera o dono autorizar. Para rodar:

```
export PLAYWRIGHT_BROWSERS_PATH=$PWD/.pw-browsers
npx playwright install firefox webkit
PW_BROWSER=firefox npx playwright test
PW_BROWSER=webkit npx playwright test
```

Conferência parcial no WebKit do macOS (`WKWebView` fora da tela): a página abre, cria os 4.015 prédios e 40 arcos, e árvore e índice funcionam. O desenho da cidade não foi visto, porque o WebKit não gera quadros fora da tela. No Firefox não há evidência nenhuma.

## Defeitos para a T10

1. **Menos de 10 nomes em telas comuns (derruba o critério 9).** Passos: abrir o mapa do Zed em 1280×720 ou 1366×768. Esperado: 10 nomes ou mais. Obtido: 9; some `project_panel`. Em 1440×900 são 10, sem folga, e `docs`, `tooling` e `assets` ficam sem nome. O teste atual só usa 1440×900.
2. **Cidade cortada em 1920×1080 (critério 9, visão geral).** Passos: abrir o mapa do Zed em 1920×1080. Esperado: cidade inteira. Obtido: o lado direito passa por trás do índice, com o centro de 118 dos 4.015 prédios fora do quadro e o prédio do `Cargo.lock` cortado. Só foi visto ali: em 1920×960 e 2560×1300, também com a legenda aberta, cabe tudo ou o chão inteiro.
3. **Dois totais de commits na mesma tela (não derruba critério).** Passos: abrir o mapa do Zed e comparar as duas primeiras linhas. Esperado: um número, ou a diferença explicada. Obtido: "commits: 38.116" no alto e "38.094 commits" logo abaixo. A diferença parece vir de commits sem arquivo alterado; a causa exata não foi confirmada.
4. **`--since` com data inválida é aceito (não derruba critério).** Passos: `node dist/cli.js REPO --no-open --since bobagem`. Esperado: erro dizendo que a data não foi entendida, saída 2. Obtido: saída 0, "commits lidos: 0" e um mapa sem histórico. Um erro de digitação vira mapa errado.
5. **Pergunta 2, o terminal ganha no "vivo" (critério 8g).** Melhorar, por exemplo com uma ordem de pastas por atividade recente, ou escrever em "Limites conhecidos" do README.
6. **Pergunta 6, o terminal ganha (critério 8g).** O índice mostra só três autores. Melhorar ou escrever em "Limites conhecidos" do README.
