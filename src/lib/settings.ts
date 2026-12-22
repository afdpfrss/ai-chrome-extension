export type Provider = 'ollama' | 'openai' | 'claude' | 'gemini';
export const PROVIDERS: Provider[] = ['ollama', 'openai', 'claude', 'gemini'];

export interface Settings {
  provider: Provider;
  ollama: { baseUrl: string; model: string };
  openai: { apiKey: string; model: string };
  claude: { apiKey: string; model: string };
  gemini: { apiKey: string; model: string };
  /** 要約・翻訳の出力言語 */
  language: string;
  /** LLM に送るページ本文の最大文字数 */
  maxChars: number;
}

export const DEFAULT_SETTINGS: Settings = {
  provider: 'ollama',
  ollama: { baseUrl: 'http://127.0.0.1:11434', model: 'qwen2.5:3b' },
  openai: { apiKey: '', model: 'gpt-4o-mini' },
  claude: { apiKey: '', model: 'claude-haiku-4-5' },
  gemini: { apiKey: '', model: 'gemini-2.0-flash' },
  language: '日本語',
  maxChars: 6000,
};

export const MAX_CHARS_LIMIT = 30000;

const str = (v: unknown, fallback: string): string =>
  typeof v === 'string' && v.trim() !== '' ? v.trim() : fallback;
const rec = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' ? (v as Record<string, unknown>) : {};

/** 保存されていた値(壊れていても可)を、必ず有効な Settings にそろえる。 */
export function mergeSettings(raw: unknown): Settings {
  const r = rec(raw);
  const d = DEFAULT_SETTINGS;
  const provider = PROVIDERS.includes(r.provider as Provider) ? (r.provider as Provider) : d.provider;
  const n = Number(r.maxChars);
  const maxChars = Number.isFinite(n) && n >= 500 ? Math.min(Math.floor(n), MAX_CHARS_LIMIT) : d.maxChars;
  const keyed = (k: 'openai' | 'claude' | 'gemini') => ({
    apiKey: typeof rec(r[k]).apiKey === 'string' ? (rec(r[k]).apiKey as string).trim() : '',
    model: str(rec(r[k]).model, d[k].model),
  });
  return {
    provider,
    ollama: {
      baseUrl: str(rec(r.ollama).baseUrl, d.ollama.baseUrl).replace(/\/+$/, ''),
      model: str(rec(r.ollama).model, d.ollama.model),
    },
    openai: keyed('openai'),
    claude: keyed('claude'),
    gemini: keyed('gemini'),
    language: str(r.language, d.language),
    maxChars,
  };
}

/** 設定の問題点(日本語)。空配列なら使える。 */
export function validateSettings(s: Settings): string[] {
  const errors: string[] = [];
  if (s.provider === 'ollama') {
    try {
      const u = new URL(s.ollama.baseUrl);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('scheme');
      if (!['127.0.0.1', 'localhost'].includes(u.hostname)) {
        errors.push('Ollama の URL は 127.0.0.1 または localhost にしてください(ローカル専用)。');
      }
    } catch {
      errors.push('Ollama の URL が正しくありません(例: http://127.0.0.1:11434)。');
    }
  } else if (!s[s.provider].apiKey) {
    errors.push(`${PROVIDER_LABEL[s.provider]} の API キーを入力してください。`);
  }
  return errors;
}

export const PROVIDER_LABEL: Record<Provider, string> = {
  ollama: 'Ollama(ローカル)',
  openai: 'OpenAI',
  claude: 'Claude(Anthropic)',
  gemini: 'Gemini(Google)',
};

/** 選んだ接続先だけに必要な、ホスト権限のパターン。 */
export function originPattern(s: Settings): string {
  switch (s.provider) {
    case 'ollama': {
      const u = new URL(s.ollama.baseUrl);
      return `${u.protocol}//${u.hostname}/*`;
    }
    case 'openai':
      return 'https://api.openai.com/*';
    case 'claude':
      return 'https://api.anthropic.com/*';
    case 'gemini':
      return 'https://generativelanguage.googleapis.com/*';
  }
}

export interface KeyValueStore {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

const KEY = 'settings';

export async function loadSettings(store: KeyValueStore = chrome.storage.local): Promise<Settings> {
  const got = await store.get(KEY);
  return mergeSettings(got[KEY]);
}

export async function saveSettings(s: Settings, store: KeyValueStore = chrome.storage.local): Promise<void> {
  await store.set({ [KEY]: mergeSettings(s) });
}
