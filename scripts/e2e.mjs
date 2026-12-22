// 使い方: node scripts/e2e.mjs
// ビルドした拡張を Playwright の Chromium に読み込み、架空のサンプルページ(localhost:4320)で動かして画面を撮る。
// LLM は Ollama(qwen2.5:3b)。拡張機能からのアクセスを許す OLLAMA_ORIGINS 付きの Ollama を 127.0.0.1:11435 に別途起動して使う。
import { spawn, execSync } from 'node:child_process';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { serve } from './serve-sample.mjs';

const root = resolve(fileURLToPath(import.meta.url), '../..');
const PW = process.env.PLAYWRIGHT_MODULE ?? 'playwright';
const { chromium } = await import(PW.startsWith('/') ? pathToFileURL(PW).href : PW);
const imgs = resolve(root, 'docs/images');
mkdirSync(imgs, { recursive: true });

execSync('node scripts/build.mjs --test', { cwd: root, stdio: 'inherit' });
const ext = resolve(root, 'dist-test');

const site = await serve(4320);
let ollama = null;
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`); };

const waitOllama = async (port) => { for (let i = 0; i < 40; i++) { try { await fetch(`http://127.0.0.1:${port}/api/tags`); return; } catch { await new Promise((r) => setTimeout(r, 500)); } } throw new Error('ollama not up'); };
ollama = spawn('ollama', ['serve'], { env: { ...process.env, OLLAMA_HOST: '127.0.0.1:11435', OLLAMA_ORIGINS: 'chrome-extension://*' }, stdio: 'ignore' });

const ctx = await chromium.launchPersistentContext(mkdtempSync(resolve(tmpdir(), 'aiext-')), {
  channel: 'chromium', headless: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
  viewport: { width: 1100, height: 760 },
});
try {
  await waitOllama(11435);
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = new URL(sw.url()).host;
  const setSettings = (s) => sw.evaluate((v) => chrome.storage.local.set({ settings: v }), s);
  const article = await ctx.newPage();
  await article.goto('http://localhost:4320/article.html');
  const tabId = await sw.evaluate(async () => (await chrome.tabs.query({ url: 'http://localhost:4320/article.html' }))[0].id);

  // --- 1) 既定の Ollama(11434)は OLLAMA_ORIGINS 未設定なので拒否される → 案内が出ること
  await setSettings({ provider: 'ollama' });
  const panel = await ctx.newPage();
  await panel.setViewportSize({ width: 420, height: 760 });
  await panel.goto(`chrome-extension://${id}/sidepanel.html?tabId=${tabId}`);
  await panel.click('#btnSummary');
  await panel.waitForFunction(() => { const t = document.getElementById('sumOut').textContent; return t && t !== '考え中…'; }, null, { timeout: 120000 });
  const denied = await panel.textContent('#sumOut');
  check('既定の Ollama(OLLAMA_ORIGINS なし)は 403 → 案内を表示', denied.includes('OLLAMA_ORIGINS'), denied.slice(0, 60));
  await panel.screenshot({ path: resolve(imgs, '05-ollama-403.png') });

  // --- 2) OLLAMA_ORIGINS 付きの Ollama(11435)で要約
  await setSettings({ provider: 'ollama', ollama: { baseUrl: 'http://127.0.0.1:11435', model: 'qwen2.5:3b' }, language: '日本語' });
  await panel.reload();
  await panel.click('#btnSummary');
  await panel.waitForFunction(() => { const t = document.getElementById('sumOut').textContent; return t && t !== '考え中…'; }, null, { timeout: 240000 });
  const summary = await panel.textContent('#sumOut');
  const isErr = await panel.$eval('#sumOut', (e) => e.classList.contains('err'));
  check('ページの要約が返る', !isErr && summary.length > 30, summary.slice(0, 80).replace(/\n/g, ' / '));
  check('要約に本文の内容(ごみ収集)が反映', /ごみ|収集/.test(summary));
  const info = await panel.textContent('#sumInfo');
  check('送信文字数と接続先を表示', info.includes('送信した文字数') && info.includes('Ollama'), info);
  await article.bringToFront();
  await panel.screenshot({ path: resolve(imgs, '01-sidepanel-summary.png') });

  // --- 3) 右クリックメニューの言い換え(メニュー選択の処理を test 用の入口から呼ぶ)
  await article.bringToFront();
  const sel = '明日の会議の資料、まだ見てないから、あとで確認して送るね。';
  await article.evaluate((t) => {
    const p = [...document.querySelectorAll('p')].find((x) => x.textContent.includes(t));
    const r = document.createRange(); const n = p.firstChild; const i = n.textContent.indexOf(t);
    r.setStart(n, i); r.setEnd(n, i + t.length); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }, sel);
  const res = await panel.evaluate(([tid, text]) => chrome.runtime.sendMessage({ type: 'test-menu', menuItemId: 'ai-keigo', text, tabId: tid }), [tabId, sel]);
  check('メニュー処理(敬語)が完了', res?.ok === true);
  const host = article.locator('#ai-ext-panel-host');
  await host.waitFor({ state: 'attached', timeout: 120000 });
  const popup = await article.evaluate(() => document.getElementById('ai-ext-panel-host').shadowRoot.querySelector('pre').textContent);
  check('敬語の結果がページ上のパネルに出る', popup.length > 10 && popup !== '考え中…' && popup !== sel, popup.replace(/\n/g, ' '));
  await article.screenshot({ path: resolve(imgs, '02-context-menu-keigo.png') });

  // --- 4) フォームの下書き
  const contact = await ctx.newPage();
  await contact.goto('http://localhost:4320/contact.html');
  const ctabId = await sw.evaluate(async () => (await chrome.tabs.query({ url: 'http://localhost:4320/contact.html' }))[0].id);
  const p2 = await ctx.newPage();
  await p2.setViewportSize({ width: 420, height: 900 });
  await p2.goto(`chrome-extension://${id}/sidepanel.html?tabId=${ctabId}`);
  await p2.click('#tab-form');
  await p2.click('#btnFields');
  await p2.waitForFunction(() => document.querySelectorAll('#field option').length === 3);
  const opts = await p2.$$eval('#field option', (o) => o.map((x) => x.textContent));
  check('入力欄を 3 つ読み込む(送信ボタンは含まない)', opts.length === 3 && opts[2].includes('お問い合わせ内容'), opts.join(' | '));
  check('本文欄が最初から選ばれている', (await p2.inputValue('#field')) === '2');
  await p2.fill('#points', '- ホームページのリニューアルの見積もりを依頼したい\n- 来月中に相談を始めたい\n- 予算はまだ決まっていない');
  await p2.click('#btnDraft');
  await p2.waitForFunction(() => document.getElementById('draft').value.length > 20, null, { timeout: 240000 });
  const draft = await p2.inputValue('#draft');
  check('下書きが作られる', draft.length > 20, draft.slice(0, 60).replace(/\n/g, ' / '));
  await p2.click('#btnFill');
  await p2.waitForFunction(() => document.getElementById('formOut').textContent.includes('入力欄に入れました'));
  await contact.bringToFront();
  const filled = await contact.inputValue('#body');
  check('フォームの欄に入る', filled === draft);
  check('送信はされない', await contact.$eval('#sent', (e) => e.hidden));
  await p2.screenshot({ path: resolve(imgs, '03-sidepanel-form.png') });
  await contact.screenshot({ path: resolve(imgs, '04-form-filled.png') });

  // --- 5) 設定画面
  const opt = await ctx.newPage();
  await opt.setViewportSize({ width: 760, height: 900 });
  await opt.goto(`chrome-extension://${id}/options.html`);
  await opt.selectOption('#provider', 'claude');
  check('接続先を切り替えると入力欄が変わる', await opt.isVisible('#f-claude') && !(await opt.isVisible('#f-ollama')));
  await opt.screenshot({ path: resolve(imgs, '06-options.png') });
} finally {
  await ctx.close();
  site.close();
  ollama?.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} 件 合格`);
process.exit(failed.length ? 1 : 0);
