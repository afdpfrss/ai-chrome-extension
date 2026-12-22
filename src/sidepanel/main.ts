import '../ui.css';
import { callLLM } from '../lib/llm';
import type { ExtractReply, FillReply, ToContent } from '../lib/messages';
import { buildFormDraftPrompt, buildSummaryPrompt } from '../lib/prompts';
import { loadSettings, PROVIDER_LABEL, validateSettings, type Settings } from '../lib/settings';
import type { FormField } from '../lib/extract';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

let fields: FormField[] = [];
let pageTitle = '';

async function targetTabId(): Promise<number> {
  const forced = new URLSearchParams(location.search).get('tabId');
  if (forced) return Number(forced);
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (tab?.id == null) throw new Error('対象のタブが見つかりません。');
  return tab.id;
}

async function readPage(settings: Settings): Promise<ExtractReply> {
  const tabId = await targetTabId();
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
  } catch {
    throw new Error('このページは読み取れません(Chrome の内部ページや、許可されていないページです)。通常の Web ページで、拡張機能のアイコンを押してから試してください。');
  }
  const msg: ToContent = { type: 'extract', maxChars: settings.maxChars };
  return (await chrome.tabs.sendMessage(tabId, msg)) as ExtractReply;
}

function show(el: HTMLElement, text: string, isError = false): void {
  el.classList.remove('hidden');
  el.classList.toggle('err', isError);
  el.textContent = text;
}

async function ready(): Promise<Settings> {
  const s = await loadSettings();
  const errors = validateSettings(s);
  if (errors.length) throw new Error(errors.join('\n') + '\n右上の「設定」から入力してください。');
  return s;
}

async function run(btn: HTMLButtonElement, out: HTMLElement, job: () => Promise<string | void>): Promise<void> {
  btn.disabled = true;
  try {
    show(out, '考え中…');
    const r = await job();
    if (typeof r === 'string') show(out, r);
  } catch (e) {
    show(out, (e as Error).message, true);
  } finally {
    btn.disabled = false;
  }
}

$('btnSummary').addEventListener('click', () =>
  run($('btnSummary') as HTMLButtonElement, $('sumOut'), async () => {
    const s = await ready();
    const page = await readPage(s);
    $('sumInfo').textContent =
      `${page.title} — 送信した文字数: ${page.text.length}` + (page.truncated ? '(長いため前半だけ)' : '') + ` → ${PROVIDER_LABEL[s.provider]}`;
    if (page.text.length < 20) throw new Error('要約できる本文が見つかりませんでした。');
    return callLLM(s, buildSummaryPrompt({ title: page.title, url: page.url, text: page.text, language: s.language }));
  }),
);

$('btnFields').addEventListener('click', () =>
  run($('btnFields') as HTMLButtonElement, $('formOut'), async () => {
    const s = await loadSettings();
    const page = await readPage(s);
    pageTitle = page.title;
    fields = page.fields;
    const sel = $<HTMLSelectElement>('field');
    sel.replaceChildren(
      ...fields.map((f) => {
        const o = document.createElement('option');
        o.value = String(f.index);
        o.textContent = `${f.label}(${f.tag === 'textarea' ? '複数行' : '1行'})`;
        return o;
      }),
    );
    // 複数行の欄(本文)を最初の候補にする
    const firstArea = fields.find((f) => f.tag === 'textarea');
    if (firstArea) sel.value = String(firstArea.index);
    $('formOut').classList.add('hidden');
    if (!fields.length) return '入れられる入力欄が見つかりませんでした。';
  }),
);

$('btnDraft').addEventListener('click', () =>
  run($('btnDraft') as HTMLButtonElement, $('formOut'), async () => {
    const s = await ready();
    const points = $<HTMLTextAreaElement>('points').value.trim();
    if (!points) throw new Error('要点を入力してください。');
    const f = fields[Number($<HTMLSelectElement>('field').value)];
    if (!f) throw new Error('先に「入力欄を読み込む」を押して、入れる欄を選んでください。');
    const text = await callLLM(
      s,
      buildFormDraftPrompt({
        points,
        tone: $<HTMLSelectElement>('tone').value as 'polite' | 'casual',
        fieldLabel: f.label,
        pageTitle,
      }),
    );
    $<HTMLTextAreaElement>('draft').value = text;
    $<HTMLButtonElement>('btnFill').disabled = false;
    $('formOut').classList.add('hidden');
  }),
);

$('btnFill').addEventListener('click', async () => {
  const text = $<HTMLTextAreaElement>('draft').value;
  const index = Number($<HTMLSelectElement>('field').value);
  try {
    const tabId = await targetTabId();
    const r = (await chrome.tabs.sendMessage(tabId, { type: 'fill', index, text } satisfies ToContent)) as FillReply;
    if (r.ok) show($('formOut'), '入力欄に入れました。内容を確かめて、ご自身で送信してください(拡張機能は送信しません)。');
    else show($('formOut'), r.error ?? '入れられませんでした。', true);
  } catch (e) {
    show($('formOut'), (e as Error).message, true);
  }
});

function selectTab(name: 'summary' | 'form'): void {
  for (const n of ['summary', 'form']) {
    $(`sec-${n}`).classList.toggle('hidden', n !== name);
    $(`tab-${n}`).setAttribute('aria-selected', String(n === name));
  }
}
$('tab-summary').addEventListener('click', () => selectTab('summary'));
$('tab-form').addEventListener('click', () => selectTab('form'));
$('openOptions').addEventListener('click', (e) => {
  e.preventDefault();
  void chrome.runtime.openOptionsPage();
});

void loadSettings().then((s) => {
  $('prov').textContent = `接続先: ${PROVIDER_LABEL[s.provider]}`;
});
