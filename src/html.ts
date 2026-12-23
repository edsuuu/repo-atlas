import { createHash } from 'node:crypto';
import type { RepoMap } from './repo-map.ts';

// Nome de arquivo é dado hostil: o JSON não leva nenhum "<" e só o script com este hash pode executar.
export function renderHtml(repoMap: RepoMap, viewerJs: string, css: string, icon: string): string {
  const hash = createHash('sha256').update(viewerJs).digest('base64');
  const json = JSON.stringify(repoMap).replaceAll('<', '\\u003c');
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; img-src data:">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>repostroll</title>
<link rel="icon" href="${icon}">
<style>${css}</style>
</head>
<body>
<header>
<button id="tree-toggle" class="button" type="button" aria-controls="sidebar">Árvore</button>
<h1 id="title"></h1><p id="summary"></p><p id="notice" class="notice" role="status"></p>
<noscript><p class="notice">O mapa precisa de JavaScript</p></noscript>
<div class="finder">
<input id="search" class="search" type="search" role="combobox" aria-label="Buscar arquivo ou pasta" aria-controls="results" aria-expanded="false" aria-autocomplete="list" placeholder="Buscar arquivo ( / )" autocomplete="off" spellcheck="false">
<div id="results" class="results" role="listbox" aria-label="Resultados da busca" hidden></div>
<p id="results-status" class="visually-hidden" role="status"></p>
</div>
<fieldset id="color" class="switch"><legend class="visually-hidden">Cor dos prédios</legend>
<label><input type="radio" name="color" value="recencia" autocomplete="off" checked>Recência</label>
<label><input type="radio" name="color" value="linguagem" autocomplete="off">Linguagem</label></fieldset>
<button id="theme" class="button" type="button"></button>
<button id="help-button" class="button" type="button" aria-haspopup="dialog">Teclas</button>
</header>
<div class="trail">
<nav id="crumbs" class="crumbs" aria-label="Caminho"><ol></ol></nav>
<p id="facts" aria-live="polite"></p>
</div>
<div id="stage">
<nav id="sidebar" aria-label="Árvore de arquivos"><div id="tree" role="tree" aria-label="Arquivos e pastas"></div></nav>
<main id="map">
<canvas id="city" tabindex="0" aria-label="Mapa 3D do repositório. Setas ou W A S D andam, Q e E giram, mais e menos aproximam, Enter enquadra"></canvas>
<div id="labels" aria-hidden="true"></div>
<div id="tip" class="tip" hidden></div>
<nav id="walk" class="walk" aria-label="Passeio" hidden><ol></ol><button id="walk-restart" class="button" type="button">Recomeçar</button></nav>
<details id="legend" class="cartouche"><summary>Legenda</summary><div class="cartouche-body"></div></details>
</main>
<details id="panel" class="panel" open><summary>Índice</summary><div id="panel-body"><p class="panel-note">Montando o índice…</p></div></details>
</div>
<dialog id="help" class="keys" aria-labelledby="help-title">
<h2 id="help-title">Teclas</h2>
<dl>
<dt><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> ou setas</dt><dd>andar pelo mapa</dd>
<dt><kbd>Q</kbd> <kbd>E</kbd></dt><dd>girar</dd>
<dt><kbd>+</kbd> <kbd>-</kbd></dt><dd>aproximar e afastar</dd>
<dt><kbd>Enter</kbd></dt><dd>enquadrar a seleção</dd>
<dt><kbd>Esc</kbd></dt><dd>subir para a pasta de cima</dd>
<dt><kbd>/</kbd></dt><dd>buscar</dd>
<dt><kbd>?</kbd></dt><dd>esta lista</dd>
</dl>
<p>Cada lugar novo que você seleciona vira uma parada do passeio, e o caminho até ela aparece nas ruas.</p>
<p>Na árvore, as setas andam entre as linhas, abrem e fecham pastas, e <kbd>Enter</kbd> leva ao arquivo.</p>
<form method="dialog"><button class="button">Fechar</button></form>
</dialog>
<script type="application/json" id="repo-map">${json}</script>
<script>${viewerJs}</script>
</body>
</html>
`;
}
