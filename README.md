# repostroll

Um comando lê um repositório Git e grava um mapa 3D navegável em um único arquivo HTML. Cada pasta é um bairro e cada arquivo é um prédio: a área são as linhas, a altura são os commits e a cor é a última alteração. Cada lugar que você visita vira uma parada, e o caminho entre elas fica desenhado nas ruas.

![Mapa do repositório do Zed, com um passeio de cinco paradas pelas ruas, a árvore à esquerda e o índice à direita](docs/evidencias/design/pagina-mapa-zed.png)

Serve para quem acabou de cair numa base de código desconhecida. [Read this in English](README.en.md).

## Instalar e rodar

Precisa de Git 2.45 ou mais novo e Node 22.18 ou mais novo. Ainda não há pacote no npm: instala-se por clone.

```
git clone https://github.com/edsuuu/repostroll
cd repostroll
npm ci
npm run build
node dist/cli.js /caminho/do/repositorio
```

O navegador abre sozinho e o caminho do arquivo gravado sai no terminal. O repositório é só lido, e a ferramenta não usa a rede.

## Opções

| Opção | O que faz |
|---|---|
| `[caminho]` | repositório ou subpasta (padrão: a pasta atual) |
| `-o, --out <arquivo.html>` | onde gravar (padrão: uma pasta temporária nova) |
| `--no-open` | não abre o navegador |
| `--since <data>` | limita o histórico, no formato do Git e em inglês (`2024-01-31`, `"6 months ago"`); data não entendida é erro |
| `--share` | tira o caminho local, os nomes de autores e o nome do ramo |
| `--editor <vscode\|zed\|cursor>` | editor do link "Abrir no editor" (padrão: `vscode`) |
| `--json` | imprime os dados no `stdout` e não gera HTML |
| `-h, --help`, `-v, --version` | ajuda e versão |

## Como ler o mapa

- **Bairro:** uma pasta. As ruas largas separam as pastas de topo.
- **Área do prédio:** linhas do arquivo.
- **Altura:** commits que mexeram nele, sem contar merges.
- **Cor:** última alteração, em cinco faixas com o mesmo número de arquivos. A troca no alto muda para a linguagem.
- **Arcos:** com algo selecionado, linha cheia é o que a seleção importa e tracejada é quem a importa.
- **Passeio:** cada lugar novo que você seleciona ganha um número, e um tracejado vai até ele pelas ruas. A faixa no alto leva de volta a cada parada, e "Recomeçar" limpa. Subir de pasta ou voltar não muda o caminho. Um lugar novo continua da parada em que você está, e as que vinham depois saem do caminho.

## As seis perguntas

| Pergunta | Onde olhar |
|---|---|
| Onde está o grosso do código? | área dos bairros e "Pastas" no índice |
| O que está vivo e o que está parado? | parado: cor por recência e a legenda; vivo: "Mais vivas", em "Pastas" |
| Quais arquivos todo mundo mexe? | altura e a lista "Mais alterados" |
| Do que este módulo depende, e quem depende dele? | selecione: "Depende de" e "É usado por" |
| Por onde começar a ler? | lista "Mais usados" |
| Quem mais mexeu nesta pasta? | selecione a pasta: três autores no índice |

## Teclas

| Tecla | Faz |
|---|---|
| `W` `A` `S` `D` ou setas | andar (com o foco no mapa) |
| `Q` `E` | girar |
| `+` `-` | aproximar e afastar |
| `Enter` | enquadrar a seleção |
| `Esc` | subir para a pasta de cima |
| `/` | buscar |
| `?` | ver as teclas |

No mouse: arrastar move, rolar aproxima, botão direito gira, clique seleciona e duplo clique enquadra.

## Privacidade

O arquivo padrão leva o caminho absoluto da pasta (que costuma ter o seu nome de usuário), os nomes dos autores, sem e-mail, e o nome do ramo. O comando avisa disso. Para anexar ou publicar, use `--share`. Os nomes de pastas e arquivos ficam no mapa de qualquer jeito. A página não faz requisição de rede. Veja [SECURITY.md](SECURITY.md).

## Limites conhecidos

O mapa e as dependências:

- Só repositórios Git. Submódulos e o conteúdo dos arquivos não aparecem.
- Não há linhas adicionadas e removidas por arquivo, linha do tempo, comparação entre commits nem atualização ao vivo.
- O passeio guarda as oito últimas paradas e se perde ao recarregar a página; só a seleção fica no endereço. Quando as pastas no meio do caminho somam mais de 1.500 itens, o trecho sai em linha reta, sem seguir as ruas.
- O histórico não segue renomeações: conta a partir do nome atual.
- Dependências só de Rust, TypeScript e JavaScript, Python, Go e PHP, só entre arquivos do próprio repositório. Vêm de expressões regulares e manifestos: macros, importação dinâmica, reexportações e compilação condicional não são vistas.
- Em Rust, `super::` dentro de um módulo embutido (`mod tests { … }`) é ignorado.
- Nome de crate com hífen, `[lib] name`, importação no estilo NodeNext e pacote interno só foram provados em exemplos pequenos.
- "Mais vivas" conta commits dos 30 dias antes do último commit e só lista pastas que ainda existem. Uma pasta com mais da metade desses commits dá lugar às subpastas quando uma delas continua em primeiro e tem pelo menos tantos commits quanto o trabalho estimado fora das subpastas. Nesse caso, os commits dos arquivos soltos dela não aparecem na lista. A cor sozinha não ordena o que está vivo.
- O índice mostra só os três autores com mais commits. Para a lista inteira o terminal é melhor: `git shortlog -sn --no-merges --full-history HEAD -- <pasta>`.
- O total de commits conta os que mexeram em algum arquivo: commits vazios e merges ficam fora.
- Clone raso ou sem árvores (`--filter=tree:0`) e `--since` dão histórico parcial, avisado no terminal e na página.

Onde foi testado:

- macOS em Apple Silicon, no Chrome e nos motores Chromium, Firefox e WebKit do Playwright, de 320 a 1920 px. O aplicativo Safari, leitor de tela e toque em aparelho de verdade não foram testados.
- Linux e Windows não foram testados em máquina própria.
- Sem WebGL 2 não há mapa; árvore, busca e índice continuam.
- A fluidez foi medida com GPU. Em WebGL por software o mapa abre, mas pode ficar lento.

Tamanho:

- Testado com um repositório sintético de 100 mil arquivos. Uma pasta única com 100 mil arquivos abre a árvore em cerca de 3 s, e "Mostrar todos" leva cerca de 6 s.
- Repositório só com arquivo de trava aparece como "sem histórico" na altura.
- Interromper com Ctrl-C durante a gravação pode deixar o HTML pela metade.

## Contribuir

[CONTRIBUTING.md](CONTRIBUTING.md) e [primeiras tarefas](docs/primeiras-tarefas.md). Licença [Apache-2.0](LICENSE); componentes de terceiros em [NOTICE](NOTICE).
