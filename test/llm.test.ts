import { describe, expect, it } from 'vitest';
import { buildRequest, callLLM, describeHttpError, parseResponse } from '../src/lib/llm';
import { mergeSettings } from '../src/lib/settings';

const m = { system: 'S', user: 'U' };

describe('LLM 接続', () => {
  it('Ollama: ローカルの /api/chat に、キー無しで送る', () => {
    const r = buildRequest(mergeSettings({}), m);
    expect(r.url).toBe('http://127.0.0.1:11434/api/chat');
    expect(JSON.parse(r.init.body)).toMatchObject({ model: 'qwen2.5:3b', stream: false });
    expect(Object.keys(r.init.headers)).toEqual(['Content-Type']);
  });
  it('OpenAI / Claude / Gemini: それぞれの URL と認証ヘッダー', () => {
    const o = buildRequest(mergeSettings({ provider: 'openai', openai: { apiKey: 'K' } }), m);
    expect(o.url).toBe('https://api.openai.com/v1/chat/completions');
    expect(o.init.headers.Authorization).toBe('Bearer K');
    const c = buildRequest(mergeSettings({ provider: 'claude', claude: { apiKey: 'K' } }), m);
    expect(c.url).toBe('https://api.anthropic.com/v1/messages');
    expect(c.init.headers['x-api-key']).toBe('K');
    expect(JSON.parse(c.init.body).system).toBe('S');
    const g = buildRequest(mergeSettings({ provider: 'gemini', gemini: { apiKey: 'K' } }), m);
    expect(g.url).toContain('generativelanguage.googleapis.com');
    expect(g.url).not.toContain('K'); // キーは URL に入れない
    expect(g.init.headers['x-goog-api-key']).toBe('K');
  });
  it('API キーは選んでいない接続先のリクエストには入らない', () => {
    const s = mergeSettings({ provider: 'ollama', openai: { apiKey: 'SECRET' }, claude: { apiKey: 'SECRET' } });
    const r = buildRequest(s, m);
    expect(JSON.stringify(r)).not.toContain('SECRET');
  });
  it('応答の取り出し(4 種類)', () => {
    expect(parseResponse('ollama', { message: { content: ' a ' } })).toBe('a');
    expect(parseResponse('openai', { choices: [{ message: { content: 'b' } }] })).toBe('b');
    expect(parseResponse('claude', { content: [{ type: 'text', text: 'c1' }, { type: 'text', text: 'c2' }] })).toBe('c1c2');
    expect(parseResponse('gemini', { candidates: [{ content: { parts: [{ text: 'd' }] } }] })).toBe('d');
    expect(() => parseResponse('openai', {})).toThrow();
  });
  it('Ollama の 403 は OLLAMA_ORIGINS の案内になる', () => {
    expect(describeHttpError(mergeSettings({}), 403, '')).toContain('OLLAMA_ORIGINS');
    expect(describeHttpError(mergeSettings({ provider: 'openai' }), 401, '')).toContain('API キー');
    expect(describeHttpError(mergeSettings({ provider: 'openai' }), 429, '')).toContain('上限');
  });
  it('callLLM: 成功・HTTP エラー・接続失敗', async () => {
    const ok = (async () => new Response(JSON.stringify({ message: { content: 'やあ' } }))) as typeof fetch;
    expect(await callLLM(mergeSettings({}), m, ok)).toBe('やあ');
    const forbidden = (async () => new Response('x', { status: 403 })) as typeof fetch;
    await expect(callLLM(mergeSettings({}), m, forbidden)).rejects.toThrow('OLLAMA_ORIGINS');
    const down = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    await expect(callLLM(mergeSettings({}), m, down)).rejects.toThrow('接続できませんでした');
  });
});
