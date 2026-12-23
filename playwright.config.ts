import { defineConfig, type PlaywrightTestConfig } from '@playwright/test';

const gpuArgs = process.env.GPU === '1' ? ['--use-angle=metal', '--enable-gpu'] : [];
const browsers: Record<string, PlaywrightTestConfig['use']> = {
  chrome: { browserName: 'chromium', channel: 'chrome', launchOptions: { args: gpuArgs } },
  chromium: { browserName: 'chromium', launchOptions: { args: gpuArgs } },
  firefox: { browserName: 'firefox' },
  webkit: { browserName: 'webkit' },
};
const name = process.env.PW_BROWSER || (process.env.CI ? 'chromium' : 'chrome');
if (!Object.hasOwn(browsers, name)) {
  throw new Error(`PW_BROWSER desconhecido: ${name}. Use ${Object.keys(browsers).join(', ')}.`);
}

export default defineConfig({
  testDir: 'e2e',
  workers: 2,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { ...browsers[name], headless: true },
});
