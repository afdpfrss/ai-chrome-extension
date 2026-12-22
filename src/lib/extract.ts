const SKIP = new Set([
  'SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'IFRAME', 'NAV', 'HEADER', 'FOOTER', 'ASIDE',
  'FORM', 'BUTTON', 'SELECT', 'TEMPLATE', 'CANVAS', 'VIDEO', 'AUDIO',
]);
const BLOCK = new Set([
  'P', 'DIV', 'SECTION', 'ARTICLE', 'MAIN', 'LI', 'UL', 'OL', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  'TR', 'BR', 'BLOCKQUOTE', 'PRE', 'TABLE', 'DL', 'DT', 'DD',
]);

function walk(node: Node, out: string[]): void {
  if (node.nodeType === 3) {
    out.push(node.textContent ?? '');
    return;
  }
  if (node.nodeType !== 1) return;
  const el = node as Element;
  if (SKIP.has(el.tagName.toUpperCase())) return;
  if (el.hasAttribute('hidden') || el.getAttribute('aria-hidden') === 'true') return;
  const isBlock = BLOCK.has(el.tagName.toUpperCase());
  if (isBlock) out.push('\n');
  if (/^H[1-6]$/i.test(el.tagName)) out.push('## ');
  if (el.tagName === 'LI') out.push('- ');
  for (const c of Array.from(el.childNodes)) walk(c, out);
  if (isBlock) out.push('\n');
}

export function normalizeText(s: string): string {
  return s
    .replace(/[ \t\u00a0\u3000]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** 長すぎる文章を、前半を残して切る。切ったことが分かる印を付ける。 */
export function truncateText(s: string, max: number): { text: string; truncated: boolean } {
  if (s.length <= max) return { text: s, truncated: false };
  return { text: s.slice(0, max) + '\n…(以降は長いため省略)', truncated: true };
}

/** ページの本文(メニュー・フッター・スクリプト等を除く)を取り出す。 */
export function extractPageText(doc: Document, maxChars: number): { text: string; truncated: boolean } {
  const root =
    doc.querySelector('main') ?? doc.querySelector('article') ?? doc.querySelector('[role="main"]') ?? doc.body;
  const out: string[] = [];
  if (root) walk(root, out);
  return truncateText(normalizeText(out.join('')), maxChars);
}

export interface FormField {
  index: number;
  label: string;
  tag: 'input' | 'textarea';
  type: string;
  value: string;
}

const FILLABLE_INPUT = new Set(['text', 'email', 'search', 'tel', 'url', '']);
export const FIELD_ATTR = 'data-aiext-idx';

function labelOf(el: HTMLInputElement | HTMLTextAreaElement): string {
  const doc = el.ownerDocument;
  if (el.id) {
    const l = Array.from(doc.querySelectorAll('label')).find((x) => x.htmlFor === el.id);
    if (l?.textContent) return normalizeText(l.textContent);
  }
  const wrap = el.closest('label');
  if (wrap?.textContent) return normalizeText(wrap.textContent.replace(el.value ?? '', ''));
  return el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.name || '(名前なし)';
}

/** 入力欄の一覧。パスワード・隠し欄・無効な欄は含めない。値は渡さず、ラベルだけを使う。 */
export function collectFormFields(doc: Document): FormField[] {
  const els = Array.from(doc.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea'));
  const fields: FormField[] = [];
  for (const el of els) {
    const tag = el.tagName.toLowerCase() as 'input' | 'textarea';
    const type = tag === 'input' ? (el.getAttribute('type') ?? 'text').toLowerCase() : 'textarea';
    if (tag === 'input' && !FILLABLE_INPUT.has(type)) continue;
    if (el.disabled || el.readOnly || el.hidden) continue;
    const index = fields.length;
    el.setAttribute(FIELD_ATTR, String(index));
    fields.push({ index, label: labelOf(el), tag, type, value: '' });
  }
  return fields;
}
