# repostroll: objetivo

## Para quem

Quem acabou de cair numa base de código que não conhece: entrou num time, vai contribuir com um projeto aberto ou herdou um sistema. A pessoa sabe programar e tem `git` e Node instalados. Ela não quer ler 4 mil arquivos para descobrir por onde começar.

## O que a pessoa consegue no final

Ela roda um comando na pasta do repositório:

```
repostroll /caminho/do/repo
```

Em segundos o navegador abre um mapa 3D do repositório: cada pasta é um bairro, cada arquivo é um prédio. A área é o tamanho em linhas, a altura é quantas vezes o arquivo foi alterado, a cor é a recência da última alteração (ou a linguagem). Ela anda pelo mapa com mouse ou teclado, busca um arquivo pelo nome e é levada até ele, clica e vê de quem ele depende e quem depende dele.

Sem ler código, ela responde:

1. Onde está o grosso do código?
2. O que está vivo e o que está parado?
3. Quais arquivos todo mundo mexe?
4. Do que este módulo depende, e quem depende dele?
5. Quais são os arquivos centrais, por onde começar a ler?
6. Quem mais mexeu nesta pasta?

O mapa é um único arquivo HTML, sem servidor e sem rede. Dá para guardar. Para anexar ou publicar, gere com `--share`: o arquivo padrão embute o caminho absoluto da pasta (que costuma ter o nome do usuário) e os nomes dos autores, e o comando avisa disso ao gerar.

O teste do produto é este: se a pessoa não responde essas seis perguntas mais rápido no mapa do que no terminal, o mapa é só enfeite e a v1 falhou. A v1 mede isso em passos, não em cronômetro de pessoa: o critério 8g compara, pergunta por pergunta, os passos no mapa com o comando equivalente no terminal e obriga a dizer onde o mapa perde.

## Critérios de aceite

O repositório de prova é o clone do Zed em `$HOME/projects/zed`, chamado `ZED` abaixo. Conferido em 22/12/2026 no HEAD `3c13985`: 4.015 arquivos, 1.981.457 linhas, 41.288 commits (38.116 sem merges), 254 arquivos `Cargo.toml` (247 pacotes no workspace, segundo `cargo metadata --no-deps`), clone sem blobs (`blob:none`) com histórico completo. Nesse HEAD o `gpui` é dependência externa (vem por `git`), não uma pasta do repositório.

Cada critério é conferido com o comando indicado ou por teste automático; o resultado vai para `docs/validacao.md`.

1. **Um comando.** `repostroll ZED` termina com código 0, grava um único `.html` e abre o navegador. Com `--no-open -o arquivo.html` grava sem abrir.
2. **Rápido e sem rede.** A varredura do Zed termina em até 15 s nesta máquina. A linha `packs:` de `git -C ZED count-objects -v` é igual antes e depois: a ferramenta nunca baixa nada.
3. **Arquivos completos.** `repostroll ZED --json` lista exatamente os arquivos de `git ls-files --deduplicate` (mesma contagem; sem a opção, um arquivo em conflito de mescla sai três vezes) e a soma das linhas dos arquivos é igual ao total da raiz.
4. **Atividade correta.** Para `crates/editor/src/editor.rs`, `Cargo.toml`, `crates/project/src/project.rs`, `README.md` e `crates/vim/src/vim.rs`, o número de commits no mapa é igual a `git rev-list --count --full-history --no-merges HEAD -- <arquivo>` e a data da última alteração é a maior de `git log --no-merges --full-history --format=%at HEAD -- <arquivo>`.
5. **Dependências corretas onde dá para conferir.**
   a. Nos repositórios de exemplo dos testes (Rust, TypeScript/JavaScript, Python, Go e PHP) as arestas são exatamente as esperadas.
   b. No Zed, toda aresta entre crates do workspace liga um crate a outro que o gabarito lista como dependência de caminho do crate de origem. O gabarito é `cargo metadata --no-deps --offline --format-version 1 --manifest-path ZED/Cargo.toml`, rodado fora da pasta do Zed: 247 pacotes e 2.282 pares em 22/12/2026. Ele não usa o leitor de `Cargo.toml` da ferramenta, então um manifesto mal lido aparece como diferença.
   c. No Zed, pelo menos 95% dos pares do gabarito aparecem no mapa.
   d. No Zed, nenhum crate fora de `tooling/lints` depende de `tooling/lints/test_fixture/gpui` (crate de teste com o mesmo nome de uma dependência externa).
   e. No Zed, um arquivo cujo único `use super::` está dentro de `mod tests { … }` não ganha aresta para o arquivo pai por causa dele (ali `super` é o próprio arquivo).
6. **Mapa completo e fluido.** Ao abrir o mapa do Zed, o número de prédios é igual ao de arquivos e a mediana do tempo de quadro durante a navegação fica em até 33 ms (30 quadros por segundo) no Chrome com GPU.
7. **Navegável.** No mapa do Zed:
   a. mouse: arrastar move, rolar aproxima, botão direito gira;
   b. teclado: `W A S D` ou setas andam, `Q` e `E` giram, `+` e `-` aproximam;
   c. clicar num prédio ou bairro seleciona e mostra o painel; duplo clique ou `Enter` enquadra; `Esc` sobe para a pasta pai;
   d. `/` foca a busca; digitar `editor.rs` e apertar `Enter` leva a `crates/editor/src/editor.rs` em até 2 s;
   e. o caminho selecionado aparece em migalhas clicáveis;
   f. recarregar a página com o `#` da URL restaura a seleção e o modo de cor;
   g. o prédio selecionado ganha um marcador que se vê mesmo quando ele é baixo e está atrás de prédios altos;
   h. cada lugar novo vira uma parada numerada, ligada à anterior por um caminho nas ruas, e a faixa do passeio leva de volta a qualquer uma.
8. **Útil.** No mapa do Zed, cada pergunta abaixo é respondida em até 3 interações e a resposta bate com o `git` ou com os arquivos:
   a. qual pasta de topo tem mais linhas (`crates`);
   b. os 10 arquivos mais alterados, sem contar arquivos de trava como `Cargo.lock`;
   c. de quais crates `crates/editor` depende (entre eles `crates/project`) e quais dependem dele (entre eles `crates/vim`), iguais ao que os `Cargo.toml` declaram e o código usa;
   d. os 10 arquivos com mais dependentes;
   e. os 3 autores com mais commits em `crates/editor`, iguais a `git shortlog -sn --no-merges --full-history HEAD -- crates/editor | head -3`;
   f. o link "Abrir no editor" de `crates/editor/src/editor.rs` aponta para `vscode://file/<caminho absoluto>`;
   g. para cada uma das seis perguntas do início, `docs/validacao.md` traz os passos no mapa, o comando equivalente no terminal com o tempo que ele levou, e diz com franqueza quem ganhou. Onde o mapa perde, fica escrito como limite no README.
9. **Legível.** Na visão geral do Zed aparecem pelo menos 10 nomes de bairro e nenhum encosta em outro. Ao enquadrar `crates/editor` aparecem nomes de pelo menos 5 arquivos. Passar o mouse num prédio mostra o caminho e os números dele. Uma legenda explica área, altura e cor.
10. **Acessível.** Tudo que o mouse faz, o teclado faz: a árvore lateral leva a qualquer arquivo sem usar a cena 3D. Foco visível, contraste AA nos textos, e com `prefers-reduced-motion` a câmera troca de posição sem animar. Sem WebGL, a árvore, a busca e o painel funcionam e um aviso explica a falta do mapa.
11. **Privado e seguro.** A página aberta não faz nenhuma requisição de rede. Um arquivo chamado `<img src=x onerror=alert(1)>.js` aparece como texto e não executa. A varredura de um repositório cujo `.git/config` aponta programas em `core.fsmonitor`, em `log.showSignature` com `gpg.program` (commit assinado) e em remoto promissor com URL `ext::` não executa nenhum deles. Com `--share`, o HTML não contém o caminho absoluto do repositório, nomes de autores nem o nome do ramo. Sem `--share`, o comando avisa no `stderr` que o arquivo leva caminho local e nomes.
12. **Erros claros.** Pasta sem Git, repositório vazio e `git` ausente dão uma frase que diz o problema e o que fazer, com código de saída 2. Clone raso (`--depth`), clone sem árvores (`--filter=tree:…`) e `--since` geram o mapa, avisam no terminal e mostram a faixa "histórico parcial". Clone sem blobs (`blob:none`, o caso do Zed) tem o histórico inteiro e não mostra a faixa.
13. **Aguenta repositório grande.** Um repositório sintético de 100 mil arquivos gera o HTML em até 60 s, abre, e a mediana do tempo de quadro fica em até 33 ms.
14. **Entregue.** README em português e versão curta em inglês, página em `site/` com o mapa do Zed rodando, prints e vídeo gravados do produto real, licença Apache-2.0, arquivos de comunidade e CI com os mesmos comandos que passam aqui.

## Fora da v1

- Pastas que não são repositório Git.
- Linhas adicionadas e removidas por arquivo (churn). Medir isso exige o conteúdo de cada versão; em clone sem blobs o Git baixa blob por blob (ver `docs/arquitetura.md`, protótipo).
- Seguir renomeações: o histórico de um arquivo conta a partir do nome atual.
- Dependências de linguagens além de Rust, TypeScript/JavaScript, Python, Go e PHP. As outras aparecem no mapa, sem arestas.
- Dependência de pacote externo (crates.io, npm, PyPI): o mapa só mostra o que está dentro do repositório.
- Análise semântica: macros, importação dinâmica, reexportações e compilação condicional não são vistas. As arestas vêm de expressões regulares e de manifestos e são tratadas como aproximação.
- Ver o conteúdo do arquivo dentro do mapa. O painel abre o arquivo no editor.
- Linha do tempo, comparar dois commits, modo ao vivo que se atualiza sozinho.
- Extensão de editor, servidor, modo colaborativo, realidade virtual.
- Publicação no npm e `npx repostroll` (dependem da conta do dono; ver bloqueios em `docs/plano.md`). Na v1 instala-se por clone.

## O que depende de terceiros ou não dá para garantir

- Precisa de `git` no PATH (2.45 ou mais novo para a garantia de nunca usar a rede) e Node 22.18 ou mais novo.
- Em clone raso (`--depth`) a atividade cobre só os commits presentes. Em clone sem árvores (`--filter=tree:0`) a atividade é pulada.
- "Mais rápido que no terminal" é medido em passos e em comandos equivalentes, por um agente. Tempo de pessoa de verdade só o dono ou os primeiros usuários medem.
- A conferência das dependências do Zed usa o `cargo` instalado (só leitura de manifestos, sem compilar). Quem usa o repostroll não precisa de `cargo`.
- A fluidez é medida em Chrome com GPU num Mac ARM. Em WebGL por software (CI, máquinas sem GPU) o mapa abre, mas o critério 6 não é cobrado.
- Firefox e Safari rodam os mesmos testes pelo Playwright; o que não passar fica escrito como limite no README.
- "Abrir no editor" é conferido pelo formato do link. O clique de verdade abre uma janela na máquina do dono, então fica para ele conferir uma vez.
- O CI só roda de verdade depois que o dono publicar o repositório no GitHub.
