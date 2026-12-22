// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { collectFormFields, extractPageText, truncateText } from '../src/lib/extract';
import { fillField } from '../src/lib/fill';

const html = (body: string) => {
  document.body.innerHTML = body;
  return document;
};

describe('テキスト抽出', () => {
  it('main の本文だけを取り、メニュー・スクリプト・フォームを除く', () => {
    const d = html(`<nav>メニュー</nav><main><h1>見出し</h1><p>本文その1</p><script>var a=1</script>
      <ul><li>項目A</li><li>項目B</li></ul><div hidden>隠し</div><form><textarea>入力中</textarea></form></main><footer>フッター</footer>`);
    const { text } = extractPageText(d, 1000);
    expect(text).toContain('## 見出し');
    expect(text).toContain('本文その1');
    expect(text).toContain('- 項目A');
    for (const ng of ['メニュー', 'var a', '隠し', '入力中', 'フッター']) expect(text).not.toContain(ng);
  });
  it('main が無ければ body 全体(ただし nav 等は除く)', () => {
    const d = html('<nav>N</nav><div>本体のテキスト</div>');
    expect(extractPageText(d, 100).text).toBe('本体のテキスト');
  });
  it('長い文章は上限で切って、切ったと分かる', () => {
    const r = truncateText('あ'.repeat(50), 10);
    expect(r.truncated).toBe(true);
    expect(r.text.startsWith('あ'.repeat(10))).toBe(true);
    expect(truncateText('短い', 10)).toEqual({ text: '短い', truncated: false });
  });
  it('空白と改行を整える', () => {
    const d = html('<main><p>a   b</p><p></p><p></p><p>c</p></main>');
    expect(extractPageText(d, 100).text).toBe('a b\n\nc');
  });
});

describe('フォームの欄', () => {
  const form = `<form><label for="n">お名前</label><input id="n" type="text">
    <label>メール<input type="email"></label><input type="password" aria-label="パスワード">
    <input type="hidden" name="t"><input type="submit" value="送信"><input type="text" disabled aria-label="無効">
    <label for="b">お問い合わせ内容</label><textarea id="b"></textarea></form>`;
  it('入力できる欄だけを、ラベル付きで集める(パスワード・隠し・無効・送信は除く)', () => {
    const f = collectFormFields(html(form));
    expect(f.map((x) => x.label)).toEqual(['お名前', 'メール', 'お問い合わせ内容']);
    expect(f.map((x) => x.tag)).toEqual(['input', 'input', 'textarea']);
  });
  it('入力値は集めない(ラベルだけ)', () => {
    document.body.innerHTML = '<label for="a">X</label><input id="a" value="秘密の値">';
    expect(JSON.stringify(collectFormFields(document))).not.toContain('秘密の値');
  });
  it('欄に入れる: 値と input イベントは入るが、送信されない', () => {
    const d = html(form);
    let submitted = false;
    d.querySelector('form')!.addEventListener('submit', () => (submitted = true));
    let inputs = 0;
    const f = collectFormFields(d);
    const area = d.querySelector('textarea')!;
    area.addEventListener('input', () => inputs++);
    expect(fillField(d, f[2].index, '下書き本文')).toEqual({ ok: true });
    expect(area.value).toBe('下書き本文');
    expect(inputs).toBe(1);
    expect(submitted).toBe(false);
  });
  it('存在しない欄はエラーを返す', () => {
    expect(fillField(html('<p>x</p>'), 3, 'a').ok).toBe(false);
  });
});
