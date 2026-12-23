# Primeiras tarefas

Oito tarefas pequenas, cada uma com o arquivo por onde começar e o critério de pronto. Em todas, `npm run check` precisa passar. Antes de começar, abra uma issue dizendo qual você pegou.

| # | Tarefa | Comece em | Pronto quando |
|---|---|---|---|
| 1 | Ler dependências de Java (`import a.b.C;`) | `src/scan/deps.ts` e um extrator em `src/scan/deps/` | um repositório de exemplo em `test/deps.test.ts` dá exatamente as arestas esperadas, sem aresta para pacote externo |
| 2 | Ler dependências de C# (`using`) | `src/scan/deps.ts` | idem, e um `using` que casa com mais de um arquivo segue a regra "na dúvida, sem aresta", com o caso no teste |
| 3 | Linhas adicionadas e removidas, opcional, só em clone completo | `src/scan/activity.ts` | uma opção nova soma o `--numstat`; em clone sem blobs o comando recusa com explicação e um teste prova que nada é baixado |
| 4 | Seguir renomeações | `src/scan/activity.ts` | um arquivo renomeado em `test/activity.test.ts` soma os commits do nome antigo |
| 5 | Exportar a vista atual como PNG | `src/viewer/city.ts` e `src/html.ts` | um botão baixa a imagem, funciona pelo teclado, sem rede, com teste em `e2e/` |
| 6 | Tema de alto contraste | `site/tokens.css` e `test/tokens.test.ts` | segue `prefers-contrast: more`, com texto a 7 para 1 cobrado no teste |
| 7 | Tela em inglês | `src/html.ts` e `src/viewer/ui/` | os textos saem de um só lugar, `--lang en` troca a tela e o português continua o padrão |
| 8 | Conferir em Firefox e WebKit | `playwright.config.ts` | `PW_BROWSER=firefox` e `PW_BROWSER=webkit` passam, ou cada falha vira um limite descrito no README |
