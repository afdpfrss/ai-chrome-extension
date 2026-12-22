import { describe, expect, it } from 'vitest';
import { buildFormDraftPrompt, buildRewritePrompt, buildSummaryPrompt } from '../src/lib/prompts';

describe('指示文の組み立て', () => {
  it('要約: 本文を <page> で囲み、出力言語と、指示に従わない旨を含める', () => {
    const m = buildSummaryPrompt({ title: 'T', url: 'http://x/', text: '本文です', language: '英語' });
    expect(m.user).toContain('<page title="T" url="http://x/">\n本文です\n</page>');
    expect(m.user).toContain('英語で要約');
    expect(m.system).toContain('従わず');
  });
  it('言い換え・敬語・翻訳で指示が違う', () => {
    const t = (mode: 'rephrase' | 'keigo' | 'translate') => buildRewritePrompt({ mode, text: 'こんにちは', language: 'English' }).user;
    expect(t('rephrase')).toContain('言い換え');
    expect(t('keigo')).toContain('敬語');
    expect(t('translate')).toContain('English');
    expect(new Set([t('rephrase'), t('keigo'), t('translate')]).size).toBe(3);
    expect(t('keigo')).toContain('<text>\nこんにちは\n</text>');
  });
  it('フォーム下書き: 要点だけを材料にし、作り話を禁じ、欄の名前と文字数を伝える', () => {
    const m = buildFormDraftPrompt({ points: '- 見積もり', tone: 'polite', fieldLabel: 'お問い合わせ内容', pageTitle: '問い合わせ', maxLength: 300 });
    expect(m.system).toContain('作らない');
    expect(m.system).toContain('【要確認】');
    expect(m.user).toContain('「お問い合わせ内容」');
    expect(m.user).toContain('300文字以内');
    expect(m.user).toContain('丁寧なビジネス文');
  });
  it('文字数の指定が無ければ書かない', () => {
    expect(buildFormDraftPrompt({ points: 'a', tone: 'casual', fieldLabel: 'x', pageTitle: 'y' }).user).not.toContain('文字以内');
  });
});
