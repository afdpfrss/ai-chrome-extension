import { callLLM } from './lib/llm';
import type { ToContent } from './lib/messages';
import { buildRewritePrompt, REWRITE_LABEL, type RewriteMode } from './lib/prompts';
import { loadSettings, validateSettings } from './lib/settings';

const MENU_PARENT = 'ai-parent';
const MODES: RewriteMode[] = ['rephrase', 'keigo', 'translate'];

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: MENU_PARENT, title: 'AI 業務アシスタント', contexts: ['selection'] });
    for (const mode of MODES) {
      chrome.contextMenus.create({ id: `ai-${mode}`, parentId: MENU_PARENT, title: REWRITE_LABEL[mode], contexts: ['selection'] });
    }
  });
});

// アイコンを押すとサイドパネルが開く(押した瞬間に activeTab が許可される)
chrome.sidePanel?.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => undefined);

async function show(tabId: number, msg: Extract<ToContent, { type: 'panel' }>): Promise<void> {
  await chrome.tabs.sendMessage(tabId, msg);
}

export async function handleMenu(menuItemId: string, selectionText: string, tabId: number): Promise<void> {
  const mode = menuItemId.replace(/^ai-/, '') as RewriteMode;
  if (!MODES.includes(mode)) return;
  const title = REWRITE_LABEL[mode];
  const editable = true;
  await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
  await show(tabId, { type: 'panel', state: 'loading', title, text: '' });
  try {
    const settings = await loadSettings();
    const errors = validateSettings(settings);
    if (errors.length) throw new Error(errors.join('\n') + '\n拡張機能のオプションで設定してください。');
    const text = await callLLM(settings, buildRewritePrompt({ mode, text: selectionText, language: settings.language }));
    await show(tabId, { type: 'panel', state: 'result', title, text, canReplace: editable });
  } catch (e) {
    await show(tabId, { type: 'panel', state: 'error', title, text: (e as Error).message });
  }
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (tab?.id == null || !info.selectionText) return;
  void handleMenu(String(info.menuItemId), info.selectionText, tab.id);
});

// 自動テスト用: ビルド時に __TEST__ を true にした場合だけ、メニュー操作を再現する入口を持つ
declare const __TEST__: boolean;
if (__TEST__) {
  chrome.runtime.onMessage.addListener((msg, _s, sendResponse) => {
    if (msg?.type === 'test-menu') {
      handleMenu(msg.menuItemId, msg.text, msg.tabId).then(() => sendResponse({ ok: true }));
      return true;
    }
    return false;
  });
}
