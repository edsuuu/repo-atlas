import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { buildRepoMap } from '../src/repo-map.ts';
import { renderHtml } from '../src/html.ts';

const evil = '</script><script>alert(1)</script>';
const repoMap = buildRepoMap({
  name: evil, head: 'abc', branch: 'main', root: '/repo', editor: 'vscode', since: null, share: false, deps: [],
  files: [{ path: `${evil}.js`, lines: 1, bytes: 1, lang: 'JavaScript', text: null }, { path: '<!--<script>.js', lines: 1, bytes: 1, lang: 'JavaScript', text: null }],
  activity: { commits: 0, recentSince: 0, partial: false, error: null, authors: [], byPath: new Map() },
});
const viewer = 'const price = "$& $1 $`";';

test('renderHtml escapes markup in names', () => {
  const html = renderHtml(repoMap, viewer, 'body{}', 'data:,');
  assert.equal(html.includes(evil), false);
  assert.equal(html.includes('<!--'), false);
  const json = html.match(/<script type="application\/json" id="repo-map">(.*?)<\/script>/s)?.[1];
  assert.deepEqual(JSON.parse(String(json)), repoMap);
});

test('csp carries the script hash', () => {
  const html = renderHtml(repoMap, viewer, 'body{}', 'data:,');
  const script = html.match(/<script>(.*?)<\/script>/s)?.[1];
  assert.equal(script, viewer);
  const hash = createHash('sha256').update(viewer).digest('base64');
  assert.ok(html.includes(`content="default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; img-src data:"`));
});
