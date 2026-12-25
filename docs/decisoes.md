# repostroll: decisões das revisões do plano

Este arquivo registra o que cada revisão do plano pediu, o que foi aceito, o que foi rejeitado e por quê. Decisões tomadas durante a implementação ficam em `docs/decisoes/T<n>.md`, um arquivo por tarefa.

## Revisão de 22/12/2026: plano reprovado, 11 pontos

Cada ponto foi conferido antes de mexer nos documentos. Os comandos rodaram com git 2.54, Node 24.15 e cargo, em repositórios criados numa pasta temporária própria e, no Zed, só com leitura. Os números estão em `docs/arquitetura.md`, seção "Conferido na revisão do plano reprovado".

| # | Ponto | Veredito | O que foi feito |
|---|---|---|---|
| 1 | `log.showSignature` com `gpg.program` executa programa; `log.showRoot=false` perde o commit inicial | Procede. Reproduzido: o `log` do plano executava o script | `--no-show-signature` e `-c log.showRoot=true` no comando. O comando e o teste foram para a T1, com controle (sem a opção, o script roda). A frase da arquitetura agora cita só o que foi testado |
| 2 | `use super::` em `mod tests { … }` cria aresta falsa para o arquivo pai | Procede. Medido: 544 de 1.763 arquivos `.rs` do Zed só têm `super::`/`self::` em módulo embutido (o revisor achou 550 com outro script) | Regra na tabela de dependências, casos obrigatórios na T3, conferência `@zed` e critério 5e |
| 3 | Hífen em nome de crate, nome do próprio crate, `./x.js` para `x.ts`, entrada de pacote interno | Procede, com uma correção no exemplo (ver rejeitados) | Quatro regras na tabela de dependências e um grupo de casos para cada uma na T3 |
| 4 | T4 valida altura e cor sem dados; `heightOf(0, 0)` dá `NaN` | Procede. `NaN` conferido no Node | A atividade foi para a T1, de que a T4 depende. `heightOf` com `maxCommits` 0 devolve 1,5; quantil por posto médio. Testes na T4 e mapa sem atividade aberto no navegador na T4 e na T7 |
| 5 | "Parcial" contraditório: o Zed é `blob:none` e tem histórico inteiro | Procede. Conferido com clones `blob:none`, `tree:0` e `--depth 1` | "Parcial" virou "sem árvores" no critério 12, no foco da revisão e nos testes. Teste `@zed`: `partial === false` |
| 6 | Critérios 5b e 5c circulares | Procede | Gabarito é o `cargo metadata --no-deps --offline`: 247 pacotes, 2.282 pares. Decisão 17 da arquitetura |
| 7 | `ls-files -z` repete caminho em conflito de mescla | Procede. Reproduzido: `a.txt` três vezes | `--deduplicate` na arquitetura, no critério 3, na prova da T1 e em teste |
| 8 | HTML padrão vaza caminho e nomes sem aviso; `--share` mantém o ramo | Procede | Aviso no `stderr`, frase do objetivo ajustada, `branch: ''` com `--share`, teste na T7 |
| 9 | "Mais rápido que no terminal" sem medição | Procede | Critério 8g e tabela "Mapa contra terminal" na T9. A frase do objetivo diz que a medida é em passos, não em tempo de pessoa |
| 10 | T9 sem saída quando acha defeito; Firefox e WebKit presos ao `channel: 'chrome'` | Procede | T10 criada; a prova da T9 não exige mais zero falhas; `PW_BROWSER` na T1 |
| 11 | Teste de 100 mil arquivos em todo `npm run check` | Procede | Arquivo inteiro `@escala`, ligado por `ESCALA=1`, só na T7, T9 e T10 |

### Rejeitado ou feito de outro jeito

1. **Exemplo do ponto 3: `crates/zed/src/main.rs` linha 80 (`use zed::{`).** Rejeitado como exemplo; a regra foi aceita. O pacote `zed` não tem lib (o `cargo metadata` lista só dois binários e o script de build), e a linha 6 do mesmo arquivo declara `mod zed;`. Ali `zed::` é o módulo local, e a aresta para `zed.rs` já vem do `mod zed;`. Se a regra fosse escrita como o revisor descreveu ("aceitar o nome do próprio pacote apontando para a raiz da lib"), esse arquivo ganharia uma aresta para uma lib que não existe. Por isso a regra exige que o pacote tenha lib e que o arquivo esteja fora dela, e um `mod nome` no próprio arquivo ganha do nome de crate. O caso de verdade existe em 24 pacotes do Zed; o exemplo usado no teste é `crates/project/tests/integration/project_tests.rs` linha 60 (`use project::{`).

2. **Ponto 2, resolução completa de `super::` descendo pelos módulos embutidos.** Rejeitada em favor da versão curta que o próprio revisor aceitou: dentro de `mod nome { … }`, `super::`, `self::` e `mod x;` não geram aresta. Motivo: a regra do projeto é "na dúvida, sem aresta", e o único caso que a versão curta perde é `super::super::x` saindo do arquivo, raro. Está marcado com `ponytail:` na arquitetura, com o caminho de melhoria.

3. **Ponto 4, "fazer a T4 depender de T1 e T2".** A intenção foi atendida, a forma não: a T2 deixou de existir. O limite é de 9 tarefas e o ponto 10 pede uma tarefa nova. A atividade do Git (T2 antiga) foi fundida na T1, que já ia receber o comando `log` seguro e o teste de configuração hostil pelo ponto 1. A T4 depende da T1 e por isso só começa com commits e datas prontos; a T3 segue em paralelo com a T4. O caminho crítico não muda, porque a T2 já ficaria antes da T4. Custo: a T1 ficou maior e subiu de sonnet para opus (risco 11 do plano).

4. **Ponto 10, numeração.** As tarefas são T1 e T3 a T10, com um buraco no lugar da T2. Renumerar trocaria o número de todas as referências que o revisor e os três documentos usam (T3, T4, T7, T9) sem ganho.

5. **Ponto 6, alcance do gabarito.** O `cargo metadata` cobre os 247 pacotes do workspace. Os 6 pacotes de `tooling/lints` ficam de fora dele (não são membros) e continuam cobertos pelo critério 5d. Os 2.267 pares do protótipo contra 2.282 dão 99,3%, não 99,5%; o número foi corrigido onde aparecia como referência.

6. **Ponto 8, nome da pasta raiz.** `--share` continua levando `repo.name` e os nomes de pastas e arquivos: são o próprio mapa. Quem publica um mapa publica a árvore de nomes; isso está dito na seção de segurança.

### Achado a mais, fora dos 11 pontos

- **Clone sem árvores com o filtro escondido.** Se alguém apaga `partialclonefilter` do `.git/config`, a ferramenta não percebe que faltam árvores e o `git log` termina com `fatal: unable to read tree`, saída 128. Antes isso não tinha comportamento definido. Agora: atividade zero, `partial: true`, aviso, mapa gerado (tabela de falhas e teste na T1). No mesmo ensaio, sem `GIT_NO_LAZY_FETCH=1` o Git executou a URL `ext::` do remoto; com a variável, não.
- **Controles vazios.** `--no-ext-diff` e `--no-textconv` não fecham nada com `--name-only`: sem elas o Git também não chamou os programas. Ficam como precaução, e o teste de configuração hostil exige controle nos casos em que a proteção faz diferença (`core.fsmonitor` no `ls-files`, assinatura no `log`, remoto `ext::`).

## T6: o painel disputava espaço com o mapa

O plano não previa que a coluna do painel apertasse o mapa a ponto de quebrar o critério 9 (10 nomes de bairro). Mudaram a largura da árvore, o enquadramento inicial e quando a árvore e a legenda começam abertas. Detalhes e arquivos fora da lista do plano em `docs/decisoes/T6.md`.

## T7: o que mudou no plano

- **`git log -z` saiu das "primeiras tarefas" da T8 e entrou na T7.** O plano exige que nome hostil conte atividade, e arquivo com aspas, barra invertida ou caractere de controle no nome aparecia com zero commits, sem aviso.
- **O teste de 200 ms do layout saiu do `npm run check` comum.** Virou `@escala`, com limite de 1 s; o de texto hostil passou de 3 s para 10 s por caso. Os dois caíam só por carga da máquina (`docs/decisoes/T7.md`).
- **Nenhum teste `@escala` pulado** vale para os dois comandos da prova somados: o primeiro roda sem `GPU=1`, então o teste `@escala @gpu` aparece como pulado nele e roda no segundo.

## Validação final de 23/12/2026: dois pontos corrigidos

- **`GIT_ALLOW_PROTOCOL` vazio em todo comando Git.** A proteção contra remoto hostil dependia só de `GIT_NO_LAZY_FETCH`, que um Git antigo ignora. A alternativa era conferir a versão e recusar a antiga; ficou a variável porque fecha o caminho em vez de confiar no número da versão, e a ferramenta não precisa de transporte nenhum.
- **Pages em dois jobs, `build` e `deploy`,** pela regra do programa.

## Troca de nome e de direção visual, 23/12/2026

O projeto passou a se chamar repostroll, sempre em minúsculas, por decisão do dono. O nome antigo saiu do comando, do pacote, dos tipos, do `id` dos dados no HTML, dos textos e das imagens.

- **A ideia agora é o passeio.** A cidade continua, porque é o dado. O que mudou foi a pessoa dentro dela: cada lugar novo vira uma parada e o caminho anda até lá pelas ruas de verdade, sem atravessar prédio (`test/route.test.ts`). Saíram a moldura graduada, o fio duplo e a lista com cara de índice impresso. O fio duplo tinha ficado na legenda e só saiu depois da revisão: ela agora tem uma borda só, como a faixa.
- **O caminho é função, não enfeite.** Ele responde "por onde eu passei?" e a faixa leva de volta. Por isso subir de pasta ou voltar a uma parada não conta como passo.
- **Petróleo só para a pessoa.** Os arcos de saída passaram de `--accent` para `--ink`: com a mesma cor, o caminho sumia no meio deles.
- **Página.** O mapa abre com um passeio pronto (`#w=`), as paradas se repetem embaixo na mesma ordem e com números tirados do mapa (`e2e/site.spec.ts`), e as seis perguntas são quadras de uma rua. O telhado delas pula a faixa 3 da rampa, em que nenhum texto chega a 4,5 de contraste (`test/tokens.test.ts`).
- **Símbolo:** quatro quadras vistas de cima, as ruas entre elas e o caminho até uma parada. O mesmo SVG vira o ícone da página e de cada mapa gerado.
- **Abaixo de 900 px a faixa ocupa uma linha só dela.** Por cima do mapa, ela tapava as primeiras paradas.
- **Abaixo de 1100 px os totais saem do cabeçalho.** Eles quebravam a barra e cortavam o texto da busca, e já aparecem na linha de baixo e no índice.
- **O passeio não vai para o endereço ao navegar.** O endereço continua curto, só com a seleção. Se alguém pedir para compartilhar o próprio passeio, `writeHash` ganha os `w=` que `readHash` já lê.
- **Com oito paradas, a lista anda uma posição e só o trecho novo é desenhado.** A revisão achou o passeio inteiro recomeçando do zero a cada lugar novo, por 7,7 s. `e2e/walk.spec.ts` visita nove lugares e cobra a placa 8 em até 2,5 s.

## Teste de tela nos três motores, 24/12/2026

- **Conferência própria em `e2e/audit.ts`, sem o axe.** O axe mede contraste, mas não vê texto cortado nem sobreposto, que é o que o pedido cobra. Fica uma dependência a menos e um lugar só para as regras. Limite: número desenhado por `::before` (as placas da página) não é conferido; foi olhado nos prints. Foi por aí que passou o tracejado por cima de um número. Agora cada parada desenha o trecho a partir da borda da própria placa, e a sobreposição não tem como acontecer.
- **A conferência é testada também.** Nove estragos de CSS e uma imagem que não carrega, cada um numa cópia da página em memória, têm que reprovar com o defeito certo.
- **O site é servido por `page.route`,** num endereço que não existe. Sem servidor, sem porta, e mais perto do Pages que `file://`.
- **Menu que some só pelo CSS reprova.** O produto esconde controle com o atributo `hidden`; link ou botão de cabeçalho e de navegação sem ele e invisível é defeito.
- **Nome comprido quebra depois de `/`, `_` ou `-`** (`breakable` em `src/viewer/labels.ts`), e não no meio da palavra.
- **A lista da busca tem `opacity: .999`.** Sem placa de vídeo, o Chromium apaga o mapa que sobra embaixo de uma camada toda opaca. O teste está em `e2e/site.spec.ts`. Se um Chromium novo corrigir isso, a linha pode sair.
- **O que não reprova, com motivo:** link no meio de frase segue a altura da linha (exceção da WCAG 2.5.8); nome e placa sobre o desenho 3D não têm fundo para medir, e o halo já é cobrado em `test/tokens.test.ts`; texto com reticências ou dentro de área que rola não conta como cortado; busca, árvore e diálogo podem cobrir o que está atrás.
- **Firefox e WebKit sem WebGL 2 pulam os testes do mapa 3D,** e só eles: `responsive.spec.ts` roda igual. No Chromium nenhum teste pula por falta de WebGL.
- **No macOS o teclado do WebKit usa Option+Tab,** porque o Safari só passa por botões e links assim, a não ser que a pessoa mude os Ajustes do Sistema.
- **O Firefox do Playwright usa `repostroll-firefox/`, na pasta temporária do sistema, como casa no macOS** (`CFFIXED_USER_HOME`). Sem poder criar pasta em `~/Library`, ele fecha com "Could not find profile folder". Antes a casa era `.firefox/`, dentro do projeto, e o macOS cria ali pastas que recusam ser apagadas: o clone não saía com `rm -rf`. A linha `.firefox/` fica no `.gitignore` por causa de quem já tem a pasta; para apagá-la, `chmod -R -N .firefox && rm -rf .firefox`.
- **CI em dois jobs:** `check` faz tipos e unidade uma vez; `browsers` roda um motor por máquina.
- **A mídia publicada não foi regravada.** Medido na demo, com e sem o CSS novo: a 960 px o cabeçalho não muda, e a 1440 px só a caixa dos totais ganha 16 px vazios à direita. As outras mudanças do mapa valem abaixo de 900 px ou só no design system. As mudanças seguintes (quebra de nome, alinhamento, lista da busca) foram comparadas pixel a pixel no WebKit, antes e depois, em cinco cenas como as dos prints: nenhuma diferença.

## Parada com foco debaixo do esmaecimento, 25/12/2026

- **A parada com foco e a parada atual usam a mesma conta** (`reveal`, em `src/viewer/ui/walk.ts`): ficam no centro do trecho que o esmaecimento não cobre. A atual tinha o mesmo defeito, porque era o começo dela que ia para o centro, e um nome comprido passava da borda.
- **Conta no lugar de `scrollIntoView` com `scroll-padding`,** que era a sugestão da revisão. `scrollIntoView` rola também o que está em volta, e na página o mapa abre dentro de um `iframe`.
- **Só o foco do teclado rola.** Com o mouse, a parada sairia de baixo do ponteiro entre apertar e soltar, e o clique se perderia. O teste do clique em `e2e/walk.spec.ts` falha no Chromium e no Firefox sem essa condição.
- **Parada nunca maior que a faixa.** A 320 px, um nome de 22 letras não cabia; agora ele encurta com reticências.
- **A demo foi regravada com os mesmos dados,** trocando só o CSS e o JavaScript. Os prints e o vídeo publicados não foram regravados: neles a faixa não aparece ou cabe inteira.
- **A dica da busca é "Buscar ( / )".** O campo encolhe até 150 px, e aí sobram 124 px para o texto; "Buscar arquivo ( / )" pede 157 px e só cabia quando o resto do cabeçalho deixava. No Linux ela saiu cortada. O nome completo continua no `aria-label`. Os prints publicados ainda mostram a dica antiga.
