import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, loadSettings, mergeSettings, originPattern, saveSettings, validateSettings, type KeyValueStore } from '../src/lib/settings';
import { manifestCheck } from './helpers';

function memStore(): KeyValueStore & { data: Record<string, unknown> } {
  const data: Record<string, unknown> = {};
  return { data, get: async (k) => ({ [k]: data[k] }), set: async (i) => void Object.assign(data, i) };
}

describe('設定', () => {
  it('何も無ければ Ollama(ローカル)が既定', () => {
    const s = mergeSettings(undefined);
    expect(s.provider).toBe('ollama');
    expect(s.ollama.baseUrl).toBe('http://127.0.0.1:11434');
  });
  it('壊れた値は既定に戻し、末尾の / と空白を直す', () => {
    const s = mergeSettings({ provider: 'evil', ollama: { baseUrl: ' http://localhost:11434// ', model: '' }, maxChars: 'x', openai: { apiKey: '  sk-1 ' } });
    expect(s.provider).toBe('ollama');
    expect(s.ollama.baseUrl).toBe('http://localhost:11434');
    expect(s.ollama.model).toBe(DEFAULT_SETTINGS.ollama.model);
    expect(s.maxChars).toBe(DEFAULT_SETTINGS.maxChars);
    expect(s.openai.apiKey).toBe('sk-1');
  });
  it('最大文字数は上限で切る', () => {
    expect(mergeSettings({ maxChars: 999999 }).maxChars).toBe(30000);
  });
  it('クラウドを選んで API キーが空ならエラー', () => {
    expect(validateSettings(mergeSettings({ provider: 'claude' }))).toHaveLength(1);
    expect(validateSettings(mergeSettings({ provider: 'claude', claude: { apiKey: 'k' } }))).toEqual([]);
  });
  it('Ollama の URL は localhost / 127.0.0.1 だけ許す', () => {
    expect(validateSettings(mergeSettings({ ollama: { baseUrl: 'http://example.com:11434' } }))).toHaveLength(1);
    expect(validateSettings(mergeSettings({ ollama: { baseUrl: 'not a url' } }))).toHaveLength(1);
    expect(validateSettings(DEFAULT_SETTINGS)).toEqual([]);
  });
  it('ホスト権限は選んだ接続先 1 か所だけ', () => {
    expect(originPattern(DEFAULT_SETTINGS)).toBe('http://127.0.0.1/*');
    expect(originPattern(mergeSettings({ provider: 'openai' }))).toBe('https://api.openai.com/*');
    expect(originPattern(mergeSettings({ provider: 'claude' }))).toBe('https://api.anthropic.com/*');
    expect(originPattern(mergeSettings({ provider: 'gemini' }))).toBe('https://generativelanguage.googleapis.com/*');
  });
  it('保存して読み直せる', async () => {
    const st = memStore();
    await saveSettings(mergeSettings({ provider: 'gemini', gemini: { apiKey: 'g-key' } }), st);
    const s = await loadSettings(st);
    expect(s.provider).toBe('gemini');
    expect(s.gemini.apiKey).toBe('g-key');
  });
  it('manifest: 権限は最小限で、クラウドの LLM は任意の権限', () => {
    const m = manifestCheck();
    expect(m.permissions.sort()).toEqual(['activeTab', 'contextMenus', 'scripting', 'sidePanel', 'storage']);
    expect(m.host_permissions).toEqual(['http://127.0.0.1/*', 'http://localhost/*']);
    expect(m.optional_host_permissions).toHaveLength(3);
    expect(JSON.stringify(m)).not.toContain('<all_urls>');
    expect(m.content_scripts).toBeUndefined();
  });
});
