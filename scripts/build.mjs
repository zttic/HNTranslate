import { build } from 'vite';
import { copyFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateIcons } from './generate-icons.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const distDir = resolve(rootDir, 'dist');

async function runBuild() {
  if (existsSync(distDir)) {
    rmSync(distDir, { recursive: true, force: true });
  }
  mkdirSync(distDir, { recursive: true });

  // 1. Build popup, options, and background service worker (ESM)
  await build({
    root: rootDir,
    base: './',
    configFile: false,
    build: {
      outDir: distDir,
      emptyOutDir: false,
      sourcemap: false,
      target: 'es2022',
      rollupOptions: {
        input: {
          popup: resolve(rootDir, 'src/popup/popup.html'),
          options: resolve(rootDir, 'src/options/options.html'),
          background: resolve(rootDir, 'src/background/service-worker.ts'),
        },
        output: {
          entryFileNames: (chunkInfo) => {
            if (chunkInfo.name === 'background') return 'background.js';
            return 'assets/[name]-[hash].js';
          },
          chunkFileNames: 'assets/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash].[ext]',
        },
      },
    },
  });

  // 2. Build content script as a single-file IIFE bundle (safe for MV3 content_scripts)
  await build({
    root: rootDir,
    configFile: false,
    build: {
      outDir: distDir,
      emptyOutDir: false,
      sourcemap: false,
      target: 'es2022',
      lib: {
        entry: resolve(rootDir, 'src/content/index.ts'),
        name: 'HNTranslateContent',
        formats: ['iife'],
        fileName: () => 'content.js',
      },
      rollupOptions: {
        output: {
          extend: true,
        },
      },
    },
  });

  // 3. Copy static manifest, content CSS, and generate icons
  copyFileSync(resolve(rootDir, 'manifest.json'), resolve(distDir, 'manifest.json'));
  copyFileSync(resolve(rootDir, 'src/content/content.css'), resolve(distDir, 'content.css'));
  generateIcons(resolve(distDir, 'icons'));

  console.log('\nHNTranslate build complete -> dist/');
}

runBuild().catch((err) => {
  console.error(err);
  process.exit(1);
});
