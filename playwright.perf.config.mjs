import { defineConfig } from '@playwright/test';
import base from './playwright.config.mjs';

export default defineConfig({
  ...base,
  testMatch: '**/*.perf.mjs',
  projects: base.projects.filter(project => project.name !== 'narrow-mobile'),
  timeout: 120_000,
});
