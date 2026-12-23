import { createHash } from 'node:crypto';
import type { Atlas } from './atlas.ts';

// Nome de arquivo é dado hostil: o JSON não leva nenhum "<" e só o script com este hash pode executar.
export function renderHtml(atlas: Atlas, viewerJs: string, css: string): string {
  const hash = createHash('sha256').update(viewerJs).digest('base64');
  const json = JSON.stringify(atlas).replaceAll('<', '\\u003c');
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; img-src data:">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>repo-atlas</title>
<link rel="icon" href="data:,">
<style>${css}</style>
</head>
<body>
<header><h1 id="title"></h1><p id="summary"></p><p id="notice" role="status"></p></header>
<canvas id="city" tabindex="0" aria-label="Mapa 3D do repositório"></canvas>
<script type="application/json" id="atlas">${json}</script>
<script>${viewerJs}</script>
</body>
</html>
`;
}
