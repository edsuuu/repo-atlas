import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const css = readFileSync(join(import.meta.dirname, '../site/tokens.css'), 'utf8');

function tokensOf(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  assert.notEqual(start, -1, selector);
  return Object.fromEntries([...css.slice(start, css.indexOf('}', start)).matchAll(/(--[\w-]+): (#[0-9A-F]{6});/g)].map((match) => [match[1], match[2]]));
}

const light = tokensOf(':root,\n[data-theme="papel"]');
const night = tokensOf('[data-theme="noite"]');
const themes: Record<string, Record<string, string>> = { papel: light, noite: { ...light, ...night } };

function luminance(hex: string): number {
  const [red, green, blue] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(first: string, second: string): number {
  const [low, high] = [luminance(first), luminance(second)].sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
}

for (const [theme, tokens] of Object.entries(themes)) {
  const atLeast = (minimum: number, names: string[], grounds: string[]) => {
    for (const name of names) {
      for (const ground of grounds) {
        const value = contrast(tokens[name], tokens[ground]);
        assert.ok(value >= minimum, `${theme}: ${name} sobre ${ground} dá ${value.toFixed(2)}`);
      }
    }
  };
  const heat = [1, 2, 3, 4, 5].map((step) => `--heat-${step}`);
  const langs = [...[1, 2, 3, 4, 5, 6, 7].map((slot) => `--lang-${slot}`), '--lang-other'];

  test(`text tokens meet AA (${theme})`, () => {
    atLeast(4.5, ['--ink', '--ink-2', '--accent', '--dep-in', '--warn'], ['--paper', '--paper-2']);
    atLeast(3, ['--line-strong'], ['--paper', '--paper-2']);
  });

  test(`the roofs of the page meet AA (${theme})`, () => {
    atLeast(4.5, ['--ink'], ['--heat-1', '--heat-2']);
    atLeast(4.5, ['--paper'], ['--heat-4', '--heat-5']);
  });

  test(`heat ramp is monotonic and separates from the ground (${theme})`, () => {
    const values = heat.map((name) => luminance(tokens[name]));
    const direction = Math.sign(values[1] - values[0]);
    values.slice(1).forEach((value, index) => {
      assert.equal(Math.sign(value - values[index]), direction, heat[index + 1]);
      assert.ok(contrast(tokens[heat[index]], tokens[heat[index + 1]]) >= 1.3, `${theme}: ${heat[index]} e a vizinha`);
    });
    atLeast(1.3, [...heat, ...langs], ['--ground-a', '--ground-b']);
  });
}

test('the system dark theme and the chosen dark theme are the same', () => {
  assert.deepEqual(tokensOf(':root:not([data-theme="papel"])'), night);
});
