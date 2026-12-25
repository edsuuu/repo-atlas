import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, type PlaywrightTestConfig } from '@playwright/test';

// No macOS o Firefox fecha com "Could not find profile folder" quando não pode criar pasta em ~/Library: ganha uma casa na pasta temporária.
// Fora do projeto porque o macOS cria ali pastas que não se deixam apagar, e o clone não sairia com rm -rf.
const firefoxHome = join(tmpdir(), 'repostroll-firefox');
mkdirSync(firefoxHome, { recursive: true });
const firefoxEnv = { ...process.env, CFFIXED_USER_HOME: firefoxHome } as Record<string, string>;

// Com GPU=1 só roda o Chrome instalado: é ele que mede fluidez e grava a mídia. Sem GPU, os três motores do Playwright.
const engines: Record<string, PlaywrightTestConfig['use']> = process.env.GPU === '1'
  ? { chrome: { browserName: 'chromium', channel: 'chrome', launchOptions: { args: ['--use-angle=metal', '--enable-gpu'] } } }
  : {
    chromium: { browserName: 'chromium' },
    firefox: { browserName: 'firefox', launchOptions: { env: firefoxEnv } },
    webkit: { browserName: 'webkit' },
  };

export default defineConfig({
  testDir: 'e2e',
  workers: 2,
  timeout: 60_000,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { headless: true },
  projects: Object.entries(engines).map(([name, use]) => ({ name, use })),
});
