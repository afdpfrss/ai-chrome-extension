import { collectFormFields, extractPageText } from './lib/extract';
import { fillField } from './lib/fill';
import type { ExtractReply, FillReply, ToContent } from './lib/messages';

declare global {
  interface Window {
    __aiExtLoaded?: boolean;
  }
}

// ---- 右クリックの結果を出す小さなパネル(Shadow DOM でページの CSS と分離) ----
let host: HTMLElement | null = null;
let savedTarget: { el: Element; start: number; end: number } | null = null;

/** 右クリックした時点の入力欄と選択範囲(欄の中で選んだ場合だけ「置き換え」を出す) */
function captureTarget(): void {
  const a = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
  if (a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT') && (a.selectionStart ?? 0) !== (a.selectionEnd ?? 0)) {
    savedTarget = { el: a, start: a.selectionStart ?? 0, end: a.selectionEnd ?? 0 };
  } else savedTarget = null;
}

function showPanel(m: Extract<ToContent, { type: 'panel' }>): void {
  host?.remove();
  if (m.state === 'loading') captureTarget();
  host = document.createElement('div');
  host.id = 'ai-ext-panel-host';
  const root = host.attachShadow({ mode: 'open' });
  const canReplace = !!m.canReplace && !!savedTarget && m.state === 'result';
  root.innerHTML = `
  <style>
    .box{position:fixed;right:16px;bottom:16px;z-index:2147483647;width:340px;max-height:60vh;overflow:auto;
      font:14px/1.6 system-ui,sans-serif;color:#1f2933;background:#fff;border:1px solid #cbd2d9;
      border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.18);padding:12px 14px}
    h2{margin:0 0 6px;font-size:13px;color:#52606d;display:flex;justify-content:space-between}
    pre{white-space:pre-wrap;word-break:break-word;font:inherit;margin:0 0 10px}
    .err{color:#b42318}
    button{font:inherit;font-size:13px;padding:4px 10px;margin-right:6px;border:1px solid #9aa5b1;border-radius:6px;background:#f5f7fa;cursor:pointer}
    button.x{border:0;background:none;font-size:16px;padding:0;margin:0}
  </style>
  <div class="box" role="dialog" aria-label="AI 業務アシスタント">
    <h2><span></span><button class="x" aria-label="閉じる">×</button></h2>
    <pre class="${m.state === 'error' ? 'err' : ''}"></pre>
    <div class="actions"></div>
  </div>`;
  root.querySelector('h2 span')!.textContent = m.title;
  root.querySelector('pre')!.textContent = m.state === 'loading' ? '考え中…' : m.text;
  root.querySelector('.x')!.addEventListener('click', () => host?.remove());
  const actions = root.querySelector('.actions')!;
  if (m.state === 'result') {
    const copy = document.createElement('button');
    copy.textContent = 'コピー';
    copy.addEventListener('click', async () => {
      await navigator.clipboard.writeText(m.text).catch(() => undefined);
      copy.textContent = 'コピーしました';
    });
    actions.append(copy);
    if (canReplace) {
      const rep = document.createElement('button');
      rep.textContent = '選択範囲を置き換える';
      rep.addEventListener('click', () => {
        const t = savedTarget!.el as HTMLInputElement;
        t.setRangeText(m.text, savedTarget!.start, savedTarget!.end, 'end');
        t.dispatchEvent(new Event('input', { bubbles: true }));
        host?.remove();
      });
      actions.append(rep);
    }
  }
  document.documentElement.append(host);
}

if (!window.__aiExtLoaded) {
  window.__aiExtLoaded = true;
  chrome.runtime.onMessage.addListener((msg: ToContent, _sender, sendResponse) => {
    if (msg.type === 'extract') {
      const { text, truncated } = extractPageText(document, msg.maxChars);
      const reply: ExtractReply = {
        title: document.title,
        url: location.href,
        text,
        truncated,
        fields: collectFormFields(document),
      };
      sendResponse(reply);
    } else if (msg.type === 'fill') {
      sendResponse(fillField(document, msg.index, msg.text));
    } else if (msg.type === 'panel') {
      showPanel(msg);
      sendResponse({ ok: true });
    }
    return false;
  });
}
