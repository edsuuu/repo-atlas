import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const css = ['site/tokens.css', 'site/components.css', 'src/viewer/viewer.css'].map((file) => readFileSync(file, 'utf8')).join('\n');

const viewer = await build({
  entryPoints: ['src/viewer/main.ts'],
  bundle: true,
  minify: true,
  write: false,
  format: 'iife',
  target: 'es2022',
});

await build({
  entryPoints: ['src/cli.ts'],
  outfile: 'dist/cli.js',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  define: {
    VERSION: JSON.stringify(version),
    VIEWER_JS: JSON.stringify(viewer.outputFiles[0].text),
    VIEWER_CSS: JSON.stringify(css),
    ICON: JSON.stringify(`data:image/svg+xml,${encodeURIComponent(readFileSync('site/favicon.svg', 'utf8').trim())}`),
  },
});
