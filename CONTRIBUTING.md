# Como contribuir

Obrigado por querer ajudar. Para começar, escolha uma das [primeiras tarefas](docs/primeiras-tarefas.md) ou abra uma issue contando o que quer mudar.

## Preparar

Precisa de Git 2.45 ou mais novo e Node 22.18 ou mais novo.

```
npm ci
npx playwright install chromium firefox webkit
npm run check
```

`npm run check` compila, confere os tipos, roda os testes de unidade e os de navegador nos três motores. É o mesmo que o CI roda, um motor por job. Para um motor só: `npm run e2e -- --project=firefox`. Com `GPU=1` roda só o Google Chrome instalado. Testes marcados com `@zed`, `@gpu`, `@escala` e `@midia` pulam sem as variáveis `ZED_REPO`, `GPU=1`, `ESCALA=1` e `MIDIA=1`.

## Regras do código

- Código em inglês. Mensagens, tela e documentos em português do Brasil.
- Comece pelo teste que falha.
- Domínio puro (`repo-map.ts`, `scan/deps/`, `viewer/model.ts`, `layout.ts`, `scales.ts`, `answers.ts`) não toca disco, Git, DOM nem three.js.
- Nenhuma dependência em tempo de execução.
- Nunca `innerHTML`, nunca Git por shell, nunca escrever dentro do repositório lido.
- Na dúvida sobre uma dependência entre arquivos, não desenhe a aresta.
- Teste com repositório de exemplo usa autor inventado e e-mail `@example.com`. Não commite caminhos da sua máquina.

A estrutura está em [docs/arquitetura.md](docs/arquitetura.md).

## Pull request

Um assunto por pull request, com o que mudou e como você conferiu. Se mexeu na tela, rode `npm run e2e -- responsive`, que confere seis larguras nos dois temas, e junte uma imagem. As contribuições entram sob a licença Apache-2.0.

Falha de segurança não vai em issue: veja [SECURITY.md](SECURITY.md). Ao participar, vale o [código de conduta](CODE_OF_CONDUCT.md).
