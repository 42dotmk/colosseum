import { defineConfig } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { IMAGE_BASE, LANGUAGES } from './helpers/executioner';

const { RUNTIME } = process.env;
if (RUNTIME && !Object.values(LANGUAGES.runtimes).includes(RUNTIME)) {
  throw new Error(`No language uses the runtime ${RUNTIME}`);
}

// Tests of images that are not there are skipped, so without any image nothing would be tested
const images = execFileSync('docker', ['images', '--format', '{{.Repository}}'], {
  encoding: 'utf8',
});
if (!images.split(/\r?\n/).some((image) => image.startsWith(IMAGE_BASE))) {
  throw new Error(
    'There are no runtime images: run npm run runtimes:pull or npm run runtimes:build',
  );
}

/** Tests the runtime images on their own, without the rest of the stack. RUNTIME=gcc tests only that image. */
export default defineConfig({
  testDir: './tests/executioner',
  testMatch: 'languages.spec.ts',
  grepInvert: /@stack/,
  workers: 1,
  timeout: 240_000,
  forbidOnly: true,
  reporter: 'list',
});
