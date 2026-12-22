import { FIELD_ATTR } from './extract';
import type { FillReply } from './messages';

/** フォームの欄に文章を入れる。送信はしない(ボタンには触れない)。 */
export function fillField(doc: Document, index: number, text: string): FillReply {
  const el = doc.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[${FIELD_ATTR}="${index}"]`);
  if (!el) return { ok: false, error: '入力欄が見つかりません。ページを更新した場合は「欄を読み直す」を押してください。' };
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  // React 等のフレームワークにも値の変更が伝わるよう、ネイティブの setter を使う
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, text);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.focus();
  return { ok: true };
}
