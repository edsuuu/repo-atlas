# Segurança

## Como relatar uma falha

Use o aviso privado de vulnerabilidade do GitHub: aba **Security** do repositório, botão **Report a vulnerability**. Não abra uma issue pública para isso. Diga a versão do Git e do Node e, se puder, mande um repositório mínimo que reproduza o problema.

## O que é prometido sobre um repositório hostil

O `repostroll` é feito para rodar em repositórios que você não conhece. O `.git/config` de um repositório baixado pode apontar programas, e nome de arquivo pode conter qualquer coisa. A promessa é só a lista abaixo, conferida com git 2.54. Uma versão nova do Git pode criar outra chave de configuração.

### O Git não executa programas do repositório

Estes três caminhos foram reproduzidos, cada um com o controle (sem a proteção, o script roda):

| Caminho | Proteção |
|---|---|
| `core.fsmonitor` no `ls-files` | `-c core.fsmonitor=false` |
| `log.showSignature=true` com `gpg.program` e um commit assinado, no `log` | `--no-show-signature` |
| remoto promissor com URL `ext::<script>` quando falta um objeto | `GIT_NO_LAZY_FETCH=1` e `GIT_ALLOW_PROTOCOL` vazio |

Um Git anterior ao 2.45 pode não conhecer `GIT_NO_LAZY_FETCH`. Nesse caso ele tenta buscar o objeto que falta, e aí `GIT_ALLOW_PROTOCOL` vazio nega todo transporte, mesmo com `protocol.ext.allow=always`. A suíte confere isso com `ext::`, `remote.origin.uploadpack` e `core.sshCommand`, usando um Git 2.54 que perde a primeira variável no caminho. Um Git antigo de verdade não foi testado, e a versão pedida continua sendo a 2.45.

Com essas proteções, o teste de configuração hostil da suíte também não vê nada executar com `gpg.ssh.program`, `gpg.x509.program`, `diff.external`, `diff.<driver>.textconv`, `diff.<driver>.command`, `filter.*`, `alias.log`, `alias.ls-files`, `core.pager`, `pager.log`, `core.sshCommand`, `core.askPass` e `credential.helper`. `core.hooksPath` e `core.editor` foram conferidos uma vez, em 22/12/2026, e não estão na suíte.

O Git é chamado sem shell, só com os comandos `rev-parse`, `ls-files`, `log` e `config --get-regexp`.

### Nome de arquivo é só texto

O JSON embutido no HTML troca `<` por `\u003c`, e o visualizador escreve texto com `textContent`, nunca com `innerHTML`.

### A página não fala com ninguém

O HTML gerado leva uma política de conteúdo (`default-src 'none'`, só o script do próprio visualizador, pelo hash). Não há fonte externa nem telemetria. O estilo é liberado com `'unsafe-inline'`.

### Só leitura

Nada é escrito dentro do repositório lido. Links simbólicos não são seguidos. O link de editor usa só `vscode`, `zed` ou `cursor`.

## O que o arquivo gerado conta sobre você

Por padrão o HTML leva o caminho absoluto da pasta, os nomes dos autores (sem e-mail) e o nome do ramo, e o comando avisa disso. Com `--share` saem os três. Nomes de pastas e de arquivos ficam: são o próprio mapa. Antes de publicar um mapa de código privado, lembre que ele publica a árvore de nomes.
