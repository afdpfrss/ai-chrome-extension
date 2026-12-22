import { defineConfig } from 'vite';

// 画面(サイドパネル・設定)用。背景・本文スクリプトは scripts/build.mjs で 1 ファイルずつ別にビルドする。
export default defineConfig({
  base: './',
  build: {
    outDir: process.env.OUT_DIR ?? 'dist',
    emptyOutDir: true,
    rollupOptions: { input: { sidepanel: 'sidepanel.html', options: 'options.html' } },
  },
});
