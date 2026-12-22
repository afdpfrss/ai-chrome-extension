import type { Messages } from './prompts';
import type { Settings } from './settings';
import { PROVIDER_LABEL } from './settings';

export interface BuiltRequest {
  url: string;
  init: { method: 'POST'; headers: Record<string, string>; body: string };
}

const MAX_OUT = 1024;

/** 選んだ接続先 1 か所分のリクエストを作る(ここ以外には送らない)。 */
export function buildRequest(s: Settings, m: Messages): BuiltRequest {
  const json = { 'Content-Type': 'application/json' };
  switch (s.provider) {
    case 'ollama':
      return {
        url: `${s.ollama.baseUrl}/api/chat`,
        init: {
          method: 'POST',
          headers: json,
          body: JSON.stringify({
            model: s.ollama.model,
            stream: false,
            options: { temperature: 0.3, num_predict: MAX_OUT },
            messages: [
              { role: 'system', content: m.system },
              { role: 'user', content: m.user },
            ],
          }),
        },
      };
    case 'openai':
      return {
        url: 'https://api.openai.com/v1/chat/completions',
        init: {
          method: 'POST',
          headers: { ...json, Authorization: `Bearer ${s.openai.apiKey}` },
          body: JSON.stringify({
            model: s.openai.model,
            temperature: 0.3,
            max_tokens: MAX_OUT,
            messages: [
              { role: 'system', content: m.system },
              { role: 'user', content: m.user },
            ],
          }),
        },
      };
    case 'claude':
      return {
        url: 'https://api.anthropic.com/v1/messages',
        init: {
          method: 'POST',
          headers: {
            ...json,
            'x-api-key': s.claude.apiKey,
            'anthropic-version': '2023-06-01',
            'anthropic-dangerous-direct-browser-access': 'true',
          },
          body: JSON.stringify({
            model: s.claude.model,
            max_tokens: MAX_OUT,
            system: m.system,
            messages: [{ role: 'user', content: m.user }],
          }),
        },
      };
    case 'gemini':
      return {
        url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(s.gemini.model)}:generateContent`,
        init: {
          method: 'POST',
          headers: { ...json, 'x-goog-api-key': s.gemini.apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: m.system }] },
            contents: [{ role: 'user', parts: [{ text: m.user }] }],
            generationConfig: { temperature: 0.3, maxOutputTokens: MAX_OUT },
          }),
        },
      };
  }
}

type Json = any; // 外部 API の応答は形が接続先ごとに違うので、ここだけ緩く扱う

export function parseResponse(provider: Settings['provider'], data: Json): string {
  let text: unknown;
  switch (provider) {
    case 'ollama':
      text = data?.message?.content;
      break;
    case 'openai':
      text = data?.choices?.[0]?.message?.content;
      break;
    case 'claude':
      text = Array.isArray(data?.content)
        ? data.content.filter((b: Json) => b?.type === 'text').map((b: Json) => b.text).join('')
        : undefined;
      break;
    case 'gemini':
      text = Array.isArray(data?.candidates?.[0]?.content?.parts)
        ? data.candidates[0].content.parts.map((p: Json) => p?.text ?? '').join('')
        : undefined;
      break;
  }
  if (typeof text !== 'string' || text.trim() === '') {
    throw new Error('LLM の応答から文章を取り出せませんでした。モデル名を確かめてください。');
  }
  return text.trim();
}

/** HTTP エラーを、利用者が次にやることが分かる日本語にする。 */
export function describeHttpError(s: Settings, status: number, body: string): string {
  const label = PROVIDER_LABEL[s.provider];
  if (s.provider === 'ollama' && status === 403) {
    return 'Ollama が拡張機能からのアクセスを拒否しました(403)。Ollama を OLLAMA_ORIGINS="chrome-extension://*" を付けて起動し直してください(README の「Ollama の準備」)。';
  }
  if (status === 401 || status === 403) return `${label} の API キーが正しくないか、権限がありません(${status})。`;
  if (status === 404) return `${label} にモデルが見つかりません(404)。モデル名を確かめてください。`;
  if (status === 429) return `${label} の利用回数または残高の上限に達しました(429)。しばらくして再試行してください。`;
  return `${label} がエラーを返しました(${status}): ${body.slice(0, 200)}`;
}

export async function callLLM(
  s: Settings,
  m: Messages,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<string> {
  const req = buildRequest(s, m);
  let res: Response;
  try {
    res = await fetchImpl(req.url, { ...req.init, signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    const hint =
      s.provider === 'ollama'
        ? 'Ollama が起動しているか(ollama serve)、URL が合っているか確かめてください。'
        : 'ネットワークと、設定画面でのアクセス許可を確かめてください。';
    throw new Error(`${PROVIDER_LABEL[s.provider]} に接続できませんでした。${hint}`);
  }
  if (!res.ok) throw new Error(describeHttpError(s, res.status, await res.text().catch(() => '')));
  return parseResponse(s.provider, await res.json());
}
