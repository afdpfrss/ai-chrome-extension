// 使い方: node scripts/build.mjs [--test]   (--test: 自動テスト用の入口を含める。配布用には使わない)
import { build } from 'vite';
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(import.meta.url), '../..');
const isTest = process.argv.includes('--test');
const outDir = resolve(root, isTest ? 'dist-test' : 'dist');

// 1) 画面(HTML + 共有コード)
process.env.OUT_DIR = outDir;
await build({ root, configFile: resolve(root, 'vite.config.ts'), logLevel: 'warn' });

// 2) 背景(service worker)と本文スクリプト: それぞれ 1 ファイル(IIFE)
for (const name of ['background', 'content']) {
  await build({
    root,
    configFile: false,
    logLevel: 'warn',
    define: { __TEST__: JSON.stringify(isTest) },
    build: {
      outDir,
      emptyOutDir: false,
      lib: { entry: resolve(root, `src/${name}.ts`), formats: ['iife'], name: `ai_${name}`, fileName: () => `${name}.js` },
    },
  });
}

// 3) manifest.json
const { buildManifest } = await import('../src/manifest.ts').catch(async () => {
  // Node が .ts を直接読めない場合のため、vite の SSR ローダで読む
  const { createServer } = await import('vite');
  const s = await createServer({ root, configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  const m = await s.ssrLoadModule('/src/manifest.ts');
  await s.close();
  return m;
});
mkdirSync(outDir, { recursive: true });
writeFileSync(resolve(outDir, 'manifest.json'), JSON.stringify(buildManifest(), null, 2));
console.log(`built → ${outDir}`);
