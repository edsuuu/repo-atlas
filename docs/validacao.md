# Validação

## Faixa do passeio e casa do Firefox, 25/12/2026

Feita pelo próprio dev, no macOS, num clone dos dois commits de correção, um motor por vez, com um processo.

| Comando | Chromium | Firefox | WebKit |
|---|---|---|---|
| `npx playwright test --project=MOTOR --workers=1` | 133 passam, 42 pulados | 131 passam, 44 pulados | 131 passam, 44 pulados |

Nenhuma falha. `npm test`: 95 passam, 4 pulados. Os quatro testes a mais estão em `e2e/walk.spec.ts`: cada parada inteira e fora do esmaecimento, com foco e como atual, a 320, 375 e 768 px, e o clique numa parada cortada pela borda. Os três primeiros falhavam no Chromium com o código anterior.

A demo do Zed foi percorrida com Tab a 375, 768 e 1440 px, nos dois temas: as cinco paradas ficam inteiras, sem rolagem lateral e sem erro no console. Olhei a faixa e o mapa em três desses prints, e a página em outros três.

Depois da suíte nos três motores, o clone saiu com `rm -rf`, sem sobra.

Não testado: CI no Linux, aplicativo Safari, leitor de tela, toque de verdade, e as suítes `@zed`, `@gpu`, `@escala` e `@midia`.

## Tela em três motores, 24/12/2026

Feita pelo próprio dev, no macOS, com Playwright 1.66.1 e os navegadores dele, sem janela. A rodada abaixo é do commit `893f8a2`, um motor por vez, com um processo.

| Comando | Chromium | Firefox | WebKit |
|---|---|---|---|
| `npx playwright test --project=MOTOR --workers=1` | 129 passam, 42 pulados | 127 passam, 44 pulados | 127 passam, 44 pulados |
| Destes, em `e2e/responsive.spec.ts` | 83 | 83 | 83 |

Nenhuma falha. `npm test`: 95 passam, 4 pulados. Os 42 pulados pedem o Zed, a GPU, a escala ou a gravação (`@zed`, `@gpu`, `@escala`, `@midia`). Os outros dois desligam o WebGL por uma opção que só o Chromium tem; a tela sem WebGL é conferida nos três em `responsive.spec.ts`.

Os 83 casos: página, design system e mapa em 320, 375, 768, 1024, 1440 e 1920 px, claro e escuro, com e sem `prefers-reduced-motion` (72); a página em tela de toque simulada (1); e a prova da conferência, que estraga uma cópia da página de dez jeitos e exige a reprovação (10). O mapa é conferido em 11 estados: abertura, legenda, cor por linguagem, busca cheia, busca vazia, arquivo de nome comprido, passeio e índice cheios, árvore, diálogo das teclas, histórico parcial e sem WebGL.

| Defeito achado | Correção |
|---|---|
| Links do menu da página com 18 px de altura | área de toque maior em `site.css` |
| Legenda maior que a folha do design system a 320 px | `max-width` em `components.css` |
| Endereço do clone e `--share` quebrados no meio | ponto de quebra no endereço, e código curto não quebra |
| Faixa do passeio cortada de repente no celular | some aos poucos na borda |
| "Teclas" fora do alinhamento à direita | aviso vazio não ocupa lugar |
| Arco fino em volta das placas no WebKit, visto no print | `background-clip` nas placas |
| Tracejado por cima do número da parada (3 no design system, 1 na página a 375 px), visto no print | cada parada desenha o trecho a partir da borda da própria placa |
| Nome de arquivo partido no meio da palavra na busca do celular | quebra depois de `/`, `_` ou `-` |
| Sem placa de vídeo, o Chromium apagava o mapa embaixo da lista da busca | lista não totalmente opaca; teste em `site.spec.ts`, que falha sem a correção |
| Trilha e totais desalinhados em 4 px abaixo de 900 px; última palavra sozinha na linha nos parágrafos da página | `viewer.css` e `text-wrap: pretty` |
| O teste não via menu escondido pelo CSS nem media o rótulo de Recência e Linguagem | conferência ampliada em `e2e/audit.ts` |

Os prints da página, do design system e do mapa (abertura, busca, pasta selecionada, árvore e teclas) foram olhados em 320, 375, 768 e 1440 px, no Chromium: a página e o mapa nos dois temas, menos busca, árvore e teclas a 1440 px, vistas em um tema só; o design system, que já mostra os dois lado a lado, claro a 320 e 768, escuro a 375 e os dois a 1440. No Firefox e no WebKit olhei parte deles, a 375 e 1440 px. Depois das correções olhei de novo uma amostra: a página a 375 e 768 px (claro) e 1440 px (escuro), as paradas também a 320 px, e o mapa em sete prints a 375 e 768 px. Em `docs/evidencias/design/` estão refeitos os da página e os do mapa a 375 e 768 px; os do mapa a 1440 px não mudaram.

Os prints e o vídeo publicados não foram regravados: cinco cenas como as deles, antes e depois das últimas correções, deram zero pixel de diferença no WebKit.

Numa rodada anterior, com o WebGL desligado à força no Firefox para imitar máquina sem placa de vídeo: 87 passam, 81 pulam e 1 falhava em `site.spec.ts`; corrigido, esse arquivo passa.

Não testado: o CI novo no Linux, porque nada foi enviado; o aplicativo Safari; toque em aparelho de verdade; leitor de tela; Windows. As suítes `@zed`, `@gpu`, `@escala` e `@midia` não foram repetidas.

## Troca de nome e de direção visual, 23/12/2026

Feita pelo próprio dev, depois da validação da v1. Mac M2 dividido com outros times, com carga entre 3 e 160 em 8 núcleos.

### Correções da revisão

| Problema | Situação | Como foi conferido |
|---|---|---|
| A partir da 9ª parada, o passeio inteiro era redesenhado | corrigido em `src/viewer/trail.ts` | `e2e/walk.spec.ts` visita nove lugares e exige a placa 8 em até 2,5 s: falhou com o código antigo e passa com o novo. Na demo do Zed, a 1440×900 com GPU, a placa 8 apareceu entre 1.132 e 1.161 ms em nove medidas (a revisão mediu 7.743 ms), e as placas 1 a 7 já estavam no mapa logo depois da seleção |
| A última placa antiga sumia no primeiro quadro do trecho novo | achado e corrigido na mesma medida | A medida do Zed, antes e depois. Sem teste próprio |
| A legenda tinha moldura dupla e nome de cartela | corrigido | Uma borda só e a classe `legend`. O contorno de foco, que ficaria cortado pela borda, foi conferido com o teclado |
| O README não dizia que um lugar novo corta as paradas seguintes | corrigido | Item "Passeio" |

### Suítes

A tabela é da rodada depois das correções, com carga entre 3 e 7. A gravação rodou antes do último ajuste, que só mexe no foco da legenda e não aparece nas imagens.

| Comando | Saída | Resultado |
|---|---|---|
| `npm run check` (o mesmo do CI) | 0 | unidade: 95 passam, 4 pulados. Navegador: 45 passam, 42 pulados, que pedem o Zed, a GPU ou a gravação |
| `ESCALA=1 ZED_REPO=ZED npx playwright test` | 0 | 82 passam, 5 pulados (`@gpu` e `@midia`, abaixo) |
| `GPU=1 ESCALA=1 ZED_REPO=ZED npx playwright test --grep @gpu` | 0 | 2 passam |
| `GPU=1 MIDIA=1 ZED_REPO=ZED npx playwright test media` | 0 | 2 passam: seis prints e o vídeo |
| `ESCALA=1 ZED_REPO=ZED npm test` | 0 | 99 passam, 0 pulados. Nas rodadas antes da revisão, com carga de 8 a 149, falharam só limites de tempo: `findDeps` levou de 3,1 a 8,0 s, com limite de 3, e a leitura da atividade levou até 11,0 s, com limite de 10 |

### Página, mapa e design system

A página foi aberta em 375, 768 e 1440 px, clara e escura: sem rolagem lateral e sem erro no console. O mapa foi aberto nas mesmas seis combinações, em quatro estados: abertura, busca, seleção e passeio. Os prints estão em `docs/evidencias/design/`. O design system foi aberto em 375 e 1440 px, e corrigido ali: os títulos da página pública tomavam conta dele, e por isso as medidas da página foram para `:root`.

### Prints e vídeo

Regravados depois da revisão. Abri os seis prints e 26 quadros do vídeo, um por segundo, do começo ao fim: nenhum mostra o nome antigo, caminho local, autor ou ramo.

| Arquivo | O que aparece |
|---|---|
| `1-passeio.png` | Cidade inteira, o caminho de cinco paradas pelas ruas e a faixa com os nomes |
| `2-bairro.png` | `crates/editor` enquadrado. Os arcos passam por cima de parte da cidade |
| `3-busca.png` | `editor.rs` digitado e cinco resultados com o número de commits |
| `4-dependencias.png` | Arcos de `crates/editor` sobre a cidade inteira, "Depende de" (40) e "É usado por" (57) |
| `5-por-onde-comecar.png` | Janela de 960×600 ampliada: o cabeçalho cabe em uma linha e o índice fica legível |
| `6-noite.png` | O mesmo passeio no tema escuro |
| `tour.mp4` | 25,7 s, 1440×900, 8,0 MB: busca, voo até `editor.rs`, `project`, `util.rs`, `docs`, o caminho inteiro, giro e volta à parada 1 |

### Não testado

Firefox, Safari, leitor de tela, toque de verdade, Windows e uso manual no Linux.

### Publicação

Em 23/12/2026 o repositório passou a se chamar `repostroll` no GitHub. No commit `dc90b0e`, o CI (Ubuntu, Chromium) passou com 95 testes de unidade e 45 de navegador, e o Pages publicou. A página em `https://edsuuu.github.io/repostroll/` respondeu 200 a 1440 e 375 px, com prints, vídeo e links carregando e sem erro no console. O endereço antigo do repositório redireciona; o da página antiga responde 404.

# Histórico: validação da v1

## Validação final, 23/12/2026, sobre `e58af2e`

QA num clone novo, pelo README, depois das correções do Git antigo e do Pages. Mac M2 dividido com outros times (carga entre 8 e 28), Node 24.15, Git 2.54, Chrome instalado. `ZED` é o clone do Zed no HEAD `3c13985`. `CLI` é `node dist/cli.js`. O QA não corrigiu nada.

**Resultado: os 14 critérios passaram, com três defeitos que não derrubam critério, abaixo.** O que não foi testado está no fim desta seção.

### README do zero

O endereço `https://github.com/edsuuu/repostroll` ainda não abre sem senha (o repositório não foi publicado), então o clone veio da pasta local. `npm ci` com cache vazio, baixando do npm: 3,8 s. `npm run build`: 0,4 s. `CLI ZED` funcionou sem nenhum passo fora do README.

### Suítes

| Comando | Saída | Resultado |
|---|---|---|
| `ESCALA=1 ZED_REPO=ZED npm run check` | 0 | unidade: 92 passam, 0 pulados. Navegador: 74 passam, 5 pulados (`@gpu` e `@midia`, que rodam abaixo) |
| `GPU=1 ESCALA=1 MIDIA=1 ZED_REPO=ZED npx playwright test --grep "@gpu\|@midia"` | 0 | 5 passam |

### Critérios

"À mão" é um roteiro próprio do QA, separado da suíte: `git` e `cargo metadata` contra o `--json`, e o Chrome com GPU no mapa gerado.

| Nº | Critério | Evidência | Resultado |
|---|---|---|---|
| 1 | Um comando | `CLI ZED` com um `open` de mentira no PATH: saída 0 e `open` chamado uma vez com o caminho do HTML. `--no-open -o`: saída 0, um arquivo de 1,5 MB, `open` não chamado | passou |
| 2 | Rápido e sem rede | 5,8 s e 5,9 s (limite 15). `packs: 258` antes e depois | passou |
| 3 | Arquivos completos | 4.015 caminhos iguais aos de `git ls-files --deduplicate`; 1.981.457 linhas na soma e na raiz | passou |
| 4 | Atividade correta | Commits (2.710, 1.458, 1.565, 82 e 323) e datas iguais aos do `git` nos 5 arquivos | passou |
| 5 | Dependências | 5a: `test/deps.test.ts`. À mão: 247 pacotes e 2.282 pares no gabarito; 2.263 achados (99,2%), nenhum fora dele; nenhuma aresta de fora para o `gpui` de teste; `agent_ui/src/system_notifications.rs`, com `use super::` só em `mod tests`, sem aresta | passou |
| 6 | Completo e fluido | 4.015 prédios; mediana de 16,7 ms por quadro à mão e na suíte (limite 33) | passou |
| 7 | Navegável | À mão: arrastar, rolar, botão direito, `W A S D`, setas, `Q`, `E`, `+`, `-`, clique, duplo clique, `Esc`, migalhas e recarregar. `editor.rs` em 777 ms (limite 2 s). 7g e a volta do modo de cor: suíte | passou |
| 8 | Útil | À mão: `crates` com 93%; os dez mais alterados iguais aos do `git log`; `crates/editor` com 40 e 57, sem par faltando no gabarito; autores 638, 594 e 520 iguais aos do `git shortlog`; link `vscode://file/…/crates/editor/src/editor.rs`. 8d e o número de interações: suíte. 8g: tabela abaixo | passou |
| 9 | Legível | De 11 nomes (1280×600) a 60 (2560×1300) em seis tamanhos, nenhum encostado; 25 em 1440×900. Em `crates/editor`, 10 nomes de arquivos da pasta (mínimo 5). Dica com caminho, linhas, commits e data; legenda com área, altura e cor | passou |
| 10 | Acessível | À mão: sem WebGL há aviso, e árvore, busca e índice funcionam; com movimento reduzido a câmera salta sem animar. Só teclado, foco visível e contraste: suíte | passou |
| 11 | Privado e seguro | À mão: nenhuma requisição além do próprio arquivo; o nome com `onerror` aparece como texto, sem alerta; `fsmonitor`, `gpg.program` com commit assinado e remoto `ext::` com blob faltando não executaram com o produto e executaram no controle com o `git` comum. `--share` sem caminho, autor nem ramo; sem ele, aviso no terminal | passou |
| 12 | Erros claros | Pasta sem Git, repositório vazio e `git` ausente: uma frase e saída 2. `--depth 1`, `tree:0` e `--since`: mapa, aviso e faixa "Histórico parcial". `blob:none`: sem faixa. Ver defeito 1 | passou |
| 13 | 100 mil arquivos | `e2e/scale.spec.ts`: HTML em 12,5 s (limite 60), 16,0 MB, página pronta em 0,6 s, mediana de 16,7 ms | passou |
| 14 | Entregue | READMEs, licença, comunidade e CI presentes; os links locais do README existem. Página em `127.0.0.1:4140` a 375, 768 e 1440 px, clara e escura: mapa com 4.015 prédios, 6 prints e vídeo tocando, sem erro e sem rolagem horizontal. O CI chama `npm run check`; no GitHub ele nunca rodou | passou |

### Mapa contra terminal, de novo

Passos no mapa contados a partir da página aberta; gerar o mapa custa 5,8 s uma vez. Os comandos completos estão na tabela do histórico (na 4, o `grep`).

| Pergunta | Passos no mapa | Terminal | Quem ganhou |
|---|---|---|---|
| 1. Onde está o grosso do código? | 0 | 0,4 s | mapa |
| 2. O que está vivo e o que está parado? | 1 para o vivo ("Mais vivas"); 2 para o parado | 0,1 s | mapa. Para outro período que não 30 dias, terminal |
| 3. Quais arquivos todo mundo mexe? | 1 | 2,0 s | mapa |
| 4. Do que `crates/editor` depende e quem depende dele? | 3 | 0,03 s, só os dependentes: 57, igual | mapa para os dois lados; empate só para os dependentes |
| 5. Por onde começar a ler? | 0 | 0,4 s, com `std` e externos misturados | mapa |
| 6. Quem mais mexeu em `crates/editor`? | 2 | 0,7 s, com todos os autores | terminal. Está nos limites do README |

### Prints e vídeo

Os 6 prints e o `tour.mp4` (27,6 s, 1440×900) estão em `site/media/` e aparecem na página. Regravei tudo no clone, a partir do produto: 4 prints saíram idênticos, byte a byte; `2-bairro.png` e `4-dependencias.png` têm diferença que não se nota. Por isso os arquivos do repositório ficaram como estavam. Vi 9 quadros do vídeo: nenhum caminho local, autor ou ramo. Também não há caminho pessoal nos arquivos nem no histórico do Git.

### Defeitos para o dev

1. **`--since` recusa a data de hoje.** Passos: `CLI REPO --no-open --since 2026-12-23` no próprio dia 23/12/2026 (ou `--since today`). Esperado: mapa com os commits de hoje ou, pelo menos, uma frase que diga que a data precisa ser anterior a hoje. Obtido: saída 2 e `não entendi a data "2026-12-23"`, sugerindo o mesmo formato que a pessoa usou. Com a data de ontem funciona.
2. **A página ensina a cor ao contrário no tema escuro.** Passos: abrir `site/index.html` com o sistema no escuro e ler "O que está vivo e o que está parado?". Esperado: texto que valha para o mapa logo acima. Obtido: "as manchas claras são o que parou", mas no escuro o claro é o mais recente e o parado é o escuro. A legenda do mapa está certa nos dois temas.
3. **O botão "Teclas" cai sozinho para uma segunda linha na página** (já relatado, continua). Passos: abrir `site/index.html` a 1440 px. Esperado: a barra do mapa em uma linha. Obtido: "Teclas" sozinho embaixo, na primeira dobra. A 375 px acontece o mesmo, e a caixa "Legenda" cobre um canto da cidade.

Os defeitos da rodada anterior: o Pages em dois jobs está corrigido no arquivo, sem ter rodado no GitHub.

### Não testado

Firefox, Safari, leitor de tela, toque, Linux, Windows, CI e Pages no GitHub, clone pelo endereço público, um Git antigo de verdade (a suíte simula), o clique em "Abrir no editor" e a abertura no navegador de verdade (o teste usou um `open` de mentira para não abrir janela na tela do dono).

---

# Histórico: primeira validação final

QA sobre o commit `3d0578a`, num clone novo, pelo README. Mac M2 dividido com outros times (carga entre 12 e 42), Node 24.15, Git 2.54, Chrome instalado. `ZED` é o clone do Zed no HEAD `3c13985`. `CLI` é `node dist/cli.js`. O QA não corrigiu nada.

**Resultado: os 14 critérios passaram, com dois defeitos fora deles, abaixo.** O que não foi testado está no fim desta seção.

### README do zero

`git clone` da pasta local, porque `https://github.com/edsuuu/repostroll` ainda responde "Repository not found". `npm ci` com cache vazio, baixando do registro do npm: 2,5 s. `npm run build` e `CLI ZED` funcionaram sem nenhum passo fora do README.

### Suítes

| Comando | Saída | Resultado |
|---|---|---|
| `ESCALA=1 ZED_REPO=ZED npm run check`, 1ª vez | 1 | unidade: 90 passam e 1 falha. `findDeps levou 3293 ms`, para um limite de 3.000 ms, com carga perto de 20 e outra conferência minha ao mesmo tempo. O navegador não chegou a rodar |
| o mesmo, 2ª vez | 0 | unidade: 91 passam, 0 pulados. Navegador: 74 passam, 5 pulados (`@gpu` e `@midia`, que rodam abaixo). Nenhum limite mudou |
| `GPU=1 ESCALA=1 MIDIA=1 ZED_REPO=ZED npx playwright test --grep "@gpu\|@midia"` | 0 | 5 passam |

### Critérios

"À mão" é um roteiro próprio do QA, separado da suíte: `git` e `cargo metadata` contra o `--json`, e o Chrome com GPU no mapa gerado.

| Nº | Critério | Evidência | Resultado |
|---|---|---|---|
| 1 | Um comando | `CLI ZED` com um `open` de mentira no PATH: saída 0, um HTML, `open` chamado uma vez com o caminho dele. `--no-open -o`: saída 0, um arquivo de 1,5 MB, `open` não chamado | passou |
| 2 | Rápido e sem rede | 9,6 s e 6,2 s (limite 15). `packs: 258` antes e depois | passou |
| 3 | Arquivos completos | 4.015 caminhos iguais aos de `git ls-files --deduplicate`; 1.981.457 linhas na soma e na raiz | passou |
| 4 | Atividade correta | Commits (2.710, 1.458, 1.565, 82 e 323) e datas iguais aos do `git` nos 5 arquivos | passou |
| 5 | Dependências | 5a: `test/deps.test.ts`. À mão, 247 pacotes: 2.263 dos 2.277 pares entre pacotes diferentes (99,4%; ou 99,2% dos 2.282, que contam 5 pares de um pacote com ele mesmo), nenhum fora do gabarito, nenhuma aresta para o `gpui` de teste. `agent_ui/src/system_notifications.rs` não tem aresta | passou |
| 6 | Completo e fluido | 4.015 prédios; mediana de 16,6 ms à mão e 16,7 ms na suíte (limite 33) | passou |
| 7 | Navegável | À mão: arrastar, rolar, botão direito, letras e setas, `+`, `-`, clique, duplo clique, `Esc`, migalhas e recarregar. `editor.rs` em 784 ms (limite 2 s). Marcador (7g): suíte e print | passou |
| 8 | Útil | À mão: `crates` com 93%; os dez mais alterados iguais aos do `git log`; `crates/editor` com 40 e 57; autores 638, 594 e 520 iguais aos do `git shortlog`; link `vscode://file/…/editor.rs`. 8d: suíte. 8g: tabela abaixo | passou |
| 9 | Legível | De 11 nomes (1280×600) a 37 (1920×1080) em seis tamanhos, nenhum encostado. A dica mostra caminho, linhas, commits e data. Nomes de arquivos e legenda: suíte | passou |
| 10 | Acessível | À mão: sem WebGL há aviso, e árvore, busca e índice funcionam; com movimento reduzido a câmera não voa. Teclado, foco e contraste: suíte | passou |
| 11 | Privado e seguro | À mão: nenhuma requisição além do próprio arquivo; o nome com `onerror` aparece como texto, sem alerta; `fsmonitor`, `gpg.program` e `ext::` não executaram com o produto e executaram no controle com o `git` comum. `--share` sem caminho, autor nem ramo; sem ele, aviso no terminal | passou |
| 12 | Erros claros | Pasta sem Git, repositório vazio e `git` ausente: uma frase e saída 2. `--depth 1`, `tree:0` e `--since`: mapa, aviso e faixa "histórico parcial". `blob:none`: sem faixa | passou |
| 13 | 100 mil arquivos | `e2e/scale.spec.ts`: HTML em 14,8 s (limite 60), 16,0 MB, página pronta em 0,9 s, mediana de 16,7 ms | passou |
| 14 | Entregue | READMEs, licença, comunidade e CI presentes. Página servida em `127.0.0.1` a 375, 768 e 1440 px, clara e escura: mapa rodando, 6 prints e vídeo tocando, sem erro e sem rolagem horizontal. O CI chama `npm run check`; no GitHub ele nunca rodou | passou |

### Mapa contra terminal, de novo

Os comandos da tabela da T9 rodaram outra vez e deram as mesmas respostas. Tempos: pergunta 1, 0,7 s; 2, 0,2 s; 3, 2,3 s; 4 (`grep`), 0,1 s; 5, 0,5 s; 6, 1,0 s. A conclusão não muda. O mapa ganha nas perguntas 1, 3, 4 e 5. Na 2 ele mostra o que parou, e "Mais vivas" dá a ordem do que está vivo. Na 6 o terminal ganha, e isso está nos limites do README.

### Prints e vídeo

Os 6 prints e o `tour.mp4` (27,6 s, 1440×900) já estavam em `site/media/` e aparecem na página. Regravei tudo no clone, a partir do produto: 5 prints saíram idênticos e o de dependências, 99,98% igual. Por isso os arquivos do repositório ficaram como estavam. Vi 9 quadros do vídeo: nenhum caminho local, autor ou ramo.

### Defeitos para o dev

1. **O Pages publica num job só.** Passos: abrir `.github/workflows/pages.yml`. Esperado, pela regra do programa: `upload-pages-artifact` e `deploy-pages` em jobs separados, com `needs`. Obtido: os dois no job `deploy`. No mesmo formato, a publicação de outro projeto falhou duas vezes em sete. **Corrigido depois:** jobs `build` e `deploy`; falta rodar no GitHub.
2. **O botão "Teclas" cai sozinho para uma segunda linha na página.** Passos: abrir `site/index.html` a 1440 px. Esperado: a barra do mapa em uma linha. Obtido: "Teclas" fica sozinho embaixo, na primeira dobra, e o mapa perde essa altura. A 375 px acontece o mesmo, e a caixa "Legenda" cobre um canto da cidade. Não derruba critério.

Observação: o limite de 3 s do `findDeps` cai quando a máquina está carregada. Só roda com `ZED_REPO` definido, então não afeta o CI.

### Não testado

Firefox, Safari, leitor de tela, toque, Linux, Windows, CI e Pages no GitHub, clone pelo endereço público, o clique em "Abrir no editor" e a abertura no navegador de verdade (o teste usou um `open` de mentira para não abrir janela na tela do dono).

---

# Histórico: T9 e T10

QA da T9 em 23/12/2026, sobre o commit `208fadb`. Mac M2 com 8 núcleos dividido com outros times (carga entre 15 e 25), Node 24.15, Git 2.54, Chrome instalado. `ZED` é o clone do Zed no HEAD `3c13985`. O QA não corrigiu nada.

**Resultado da T9: 13 critérios passaram e 1 falhou (o 9).** Há 6 itens em "Defeitos para a T10".

**Depois da T10: os 14 passaram.** Os 6 itens foram fechados: 5 corrigidos e 1 escrito como limite no README (a pergunta 6). A coluna "Depois da T10" e a seção "Correções da T10" têm o que foi repetido, em 23/12/2026, na mesma máquina, com carga entre 12 e 80.

## Suítes

| Comando | Saída | Resultado |
|---|---|---|
| `ESCALA=1 ZED_REPO=ZED npm run check` | 0 | unidade: 87 passam, 0 pulados. Navegador: 63 passam, 3 pulados (2 `@gpu` e 1 `@midia`, que rodam no comando abaixo) |
| `GPU=1 ESCALA=1 MIDIA=1 ZED_REPO=ZED npx playwright test --grep "@gpu\|@midia"` | 0 | 5 passam |
| T10: o primeiro comando de novo | 0 | unidade: 90 passam, 0 pulados. Navegador: 74 passam, 5 pulados (os `@gpu` e `@midia`, que rodam no segundo comando). Duas rodadas anteriores falharam só em limites de tempo do `@zed` (leitura do Git em 10,8 s para 10 s, dependências em 3,6 s para 3 s), com a carga da máquina entre 40 e 76. A que passou de ponta a ponta esperou a carga cair para 20. Nenhum limite mudou |
| T10: o segundo comando de novo | 0 | 5 passam |
| T10, depois da revisão: os dois comandos de novo | 0 | unidade: 91 passam, 0 pulados. Navegador: 74 passam, 5 pulados, que passam no segundo comando. A rodada anterior falhou só no limite de tempo das dependências do `@zed` (3,05 s para 3 s), com carga perto de 30; esta começou com carga 14. Nenhum limite mudou |

## Critérios

`$T` é uma pasta temporária e `CLI` é `node dist/cli.js`, gerado num clone limpo pelo README.

| Nº | Critério | Comando ou teste | Resultado | T9 | Depois da T10 |
|---|---|---|---|---|---|
| 1 | Um comando | `CLI ZED` com um `open` de mentira no PATH; `CLI ZED --no-open -o $T/zed.html` | Saída 0 nos dois. O `open` recebeu o caminho do HTML; com `--no-open` só gravou (1,5 MB). A abertura no navegador de verdade não foi testada, para não abrir janela na tela do dono | passou | Repetido, igual. **passou** |
| 2 | Rápido e sem rede | `time CLI ZED --no-open -o …`; `git -C ZED count-objects -v` antes e depois | 9,3 s (limite 15). `packs: 184` nas duas leituras | passou | 9,7 s; `packs: 258` nas duas leituras (o número subiu entre a T9 e a T10, ver "Correções da T10"). **passou** |
| 3 | Arquivos completos | `CLI ZED --json` contra `git ls-files --deduplicate -z` | 4.015 caminhos idênticos; soma dos arquivos e total da raiz: 1.981.457 linhas | passou | 4.015 caminhos idênticos; 1.981.457 linhas. **passou** |
| 4 | Atividade correta | `git rev-list --count …` e `git log --format=%at …` nos 5 arquivos | Commits e datas iguais: 2.710, 1.458, 1.565, 82 e 323 commits | passou | Iguais nos 5 arquivos. **passou** |
| 5 | Dependências | `test/deps.test.ts`; à parte, `--json` contra `cargo metadata` | Gabarito de 247 pacotes e 2.282 pares: 2.263 achados (99,2%), nenhum fora dele, nenhuma aresta de fora para o `gpui` de teste. À mão: `terminal_view` 20 de 20, `git_ui` 41 de 43 (`component` e `remote_connection` não aparecem por nome no `src`), `collab` 47 de 48 (o que falta é ele mesmo). `agent_ui/src/system_notifications.rs`, com `use super::*` só em `mod tests`, não tem aresta | passou | `test/deps.test.ts` passa; o código de dependências não mudou. **passou** |
| 6 | Completo e fluido | `e2e/city.spec.ts` com `GPU=1` | 4.015 prédios; mediana de 16,7 ms em 120 quadros (limite 33) | passou | Mediana de 16,7 ms em 120 quadros. **passou** |
| 7 | Navegável | `e2e/navigation.spec.ts`, 7a a 7g | Todos passam; busca até `editor.rs` em 637 ms (limite 2 s) | passou | 7a a 7g passam. **passou** |
| 8 | Útil | `e2e/panel.spec.ts`, 8a a 8f; tabela abaixo (8g) | Todos passam com até 3 interações, conferidos com `git`. O clique em "Abrir no editor" não foi testado, só o endereço | passou | 8a a 8f passam. A pergunta 2 ganhou a lista "Mais vivas", conferida contra o `git log`; a 6 está nos limites do README. **passou** |
| 9 | Legível | `e2e/city.spec.ts` e `navigation.spec.ts` em 1440×900; visão geral aberta em mais 9 tamanhos | Em 1440×900 passa com 10 nomes, o mínimo exato. **Em 1280×720 e 1366×768 aparecem 9.** Nomes de arquivo, dica e legenda estão certos, sem nomes encostados. Ver defeitos 1 e 2 | falhou | Teste novo em 8 tamanhos, de 1024×768 a 2560×1300: 10 nomes ou mais, nenhum encostado, nenhum arquivo cortado nem atrás da legenda. À mão em 18 tamanhos: de 11 nomes (1280×600) a 67; 19 em 1280×720, 22 em 1366×768, 25 em 1440×900. **passou** |
| 10 | Acessível | `e2e/a11y.spec.ts`, `test/tokens.test.ts`, testes de `reducedMotion` e sem WebGL | Todos passam. Leitor de tela não testado | passou | Os testes de acessibilidade passam. **passou** |
| 11 | Privado e seguro | `e2e/offline.spec.ts`, `test/git.test.ts`, `test/cli.test.ts`; à mão, repositório de `hostileConfig` com commit assinado | Nada executou pelo produto; o controle (`git log` comum) executou. Com `--share` o HTML não tem caminho, autor nem ramo; sem ele, tem os três e avisa | passou | Os testes passam; `--share` sem caminho, autor nem ramo no HTML novo e na demo. **passou** |
| 12 | Erros claros | `CLI` em pasta sem Git, repositório vazio, sem `git` no PATH, `--depth 1` e `--since` | Uma frase e saída 2 nos três erros; mapa e aviso de histórico parcial nos outros. Clone sem árvores e sem blobs: `test/cli.test.ts`. Ver defeito 4 | passou | Os três erros e o clone raso iguais. `--since` com `bobagem`, `2024-13-45` e `6 meses atrás`: uma frase e saída 2. **passou** |
| 13 | 100 mil arquivos | `e2e/scale.spec.ts` com `ESCALA=1` e `GPU=1` | HTML em 21,4 s (limite 60), 14,9 MB, página pronta em 1,0 s, mediana de 16,7 ms por quadro | passou | HTML em 20,5 s, 16,0 MB, página pronta em 0,9 s, mediana de 16,7 ms. **passou** |
| 14 | Entregue | README num clone limpo; `site/index.html` no Chrome; leitura de `.github/` | README funciona. Página com a demo, 6 prints de 1440×900 e vídeo tocando, sem erro. Licença e arquivos de comunidade presentes. O CI chama `npm run check`, o mesmo daqui; **no GitHub ele nunca rodou**, depende da publicação | passou | Demo, 6 prints e vídeo gravados de novo; README com os limites novos. O README num clone limpo não foi refeito, porque os passos não mudaram. O CI continua sem rodar no GitHub. **passou** |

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

## Correções da T10

| Item | Situação | Como foi conferido |
|---|---|---|
| 1. Faltam nomes | corrigido | `e2e/city.spec.ts`, "the overview names ten places…". Com o código da T9, 6 dos 7 tamanhos testados falhavam |
| 2. Cidade cortada em 1920×1080 | corrigido | o mesmo teste: os quatro cantos de cada arquivo dentro do quadro e fora da legenda. Antes, 118 arquivos tinham o centro fora |
| 3. Dois totais de commits | corrigido | a tela mostra 38.094 nas duas linhas. Causa: 22 dos 38.116 commits não alteram arquivo. Teste em `e2e/panel.spec.ts` |
| 4. `--since` inválido | corrigido | `test/cli.test.ts`: 10 datas recusadas e 10 aceitas |
| 5. Pergunta 2, o que está vivo | melhorado | "Mais vivas", 1 clique: `crates/editor` 49, `crates/agent_ui` 47, `crates/project` 40. O terminal leva 0,1 s, conta arquivos em vez de commits e põe no topo `crates/gpui`, que já não existe. Para esta pergunta o mapa agora dá a ordem; quem quer outro período ainda precisa do terminal |
| 6. Pergunta 6, quem mais mexeu | limite no README | o terminal continua ganhando. O README traz o comando |

**Defeito achado na revisão: "Mais vivas" escondia a pasta mais viva.** Uma pasta com mais da metade dos commits recentes era sempre trocada pelas subpastas, e o trabalho nos arquivos soltos dela sumia. Corrigido em `liveFolders`, com teste em `test/answers.test.ts` que falhava antes.

| Repositório | Antes | Depois |
|---|---|---|
| canivete (25 commits recentes) | `tests` 9, `php` 8, `src` 8… sem `docs` | `docs` 14, `tests` 9, `php` 8, `src` 8… |
| exemplo com 30 commits em `src/main.ts` | `docs` 3, `src/assets` 1 | `src` 30, `docs` 3 |
| Zed | `crates/editor` 49, `crates/agent_ui` 47, `crates/project` 40 | igual, as dez linhas |

A demo foi gerada de novo com o código corrigido. A tela do Zed não mudou, então os prints e o vídeo são os mesmos.

Os prints e o vídeo (27,6 s) foram gravados de novo. Abri os seis prints e 9 quadros do vídeo: nenhum mostra caminho local, autor ou ramo.

**O clone do Zed mudou durante a T10.** Um `git log` de investigação, rodado à mão sem as proteções do produto, buscou objetos pela rede e o `.git` foi de 184 para 258 packs. Nada foi apagado. Detalhes em `docs/decisoes/T10.md`.

Continuam sem teste: Firefox, WebKit, leitor de tela, toque, CI no GitHub, `npm ci` baixando do registro, o clique em "Abrir no editor" e a abertura no navegador de verdade.

## Depois da validação final

Os três defeitos da última rodada foram corrigidos: o texto da página sobre a cor vale nos dois temas, "Teclas" não cai mais sozinha para outra linha, e a recusa de `--since` diz que a data precisa ser anterior a hoje. Conferido na página a 1440 e 375 px. No celular, a legenda fechada ainda cobre um canto da cidade.
