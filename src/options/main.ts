import '../ui.css';
import { callLLM } from '../lib/llm';
import { DEFAULT_SETTINGS, loadSettings, mergeSettings, originPattern, PROVIDERS, saveSettings, validateSettings, type Provider, type Settings } from '../lib/settings';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const val = (id: string) => $<HTMLInputElement>(id).value;

function status(text: string, isError = false): void {
  const el = $('status');
  el.classList.remove('hidden');
  el.classList.toggle('err', isError);
  el.textContent = text;
}

function fill(s: Settings): void {
  $<HTMLSelectElement>('provider').value = s.provider;
  $<HTMLInputElement>('ollama-url').value = s.ollama.baseUrl;
  $<HTMLInputElement>('ollama-model').value = s.ollama.model;
  for (const p of ['openai', 'claude', 'gemini'] as const) {
    $<HTMLInputElement>(`${p}-key`).value = s[p].apiKey;
    $<HTMLInputElement>(`${p}-model`).value = s[p].model;
  }
  $<HTMLInputElement>('language').value = s.language;
  $<HTMLInputElement>('maxChars').value = String(s.maxChars);
  toggle();
}

function read(): Settings {
  return mergeSettings({
    provider: val('provider'),
    ollama: { baseUrl: val('ollama-url'), model: val('ollama-model') },
    openai: { apiKey: val('openai-key'), model: val('openai-model') },
    claude: { apiKey: val('claude-key'), model: val('claude-model') },
    gemini: { apiKey: val('gemini-key'), model: val('gemini-model') },
    language: val('language'),
    maxChars: val('maxChars'),
  });
}

function toggle(): void {
  const p = val('provider') as Provider;
  for (const x of PROVIDERS) $(`f-${x}`).classList.toggle('hidden', x !== p);
}

/** 選んだ接続先のホスト権限を、保存の操作(ユーザー操作)の中で求める */
async function ensurePermission(s: Settings): Promise<boolean> {
  const origins = [originPattern(s)];
  if (await chrome.permissions.contains({ origins })) return true;
  return chrome.permissions.request({ origins });
}

$('provider').addEventListener('change', toggle);

$('save').addEventListener('click', async () => {
  const s = read();
  const errors = validateSettings(s);
  if (errors.length) return status(errors.join('\n'), true);
  if (!(await ensurePermission(s))) return status('接続先へのアクセスが許可されなかったため、保存しませんでした。', true);
  await saveSettings(s);
  fill(s);
  status('保存しました。');
});

$('test').addEventListener('click', async () => {
  const s = read();
  const errors = validateSettings(s);
  if (errors.length) return status(errors.join('\n'), true);
  if (!(await ensurePermission(s))) return status('接続先へのアクセスが許可されませんでした。', true);
  status('接続テスト中…');
  try {
    const t = await callLLM(s, { system: '短く答えてください。', user: '「接続OK」とだけ返してください。' });
    status(`接続できました。応答: ${t.slice(0, 80)}`);
  } catch (e) {
    status((e as Error).message, true);
  }
});

void loadSettings().then(fill).catch(() => fill(DEFAULT_SETTINGS));
