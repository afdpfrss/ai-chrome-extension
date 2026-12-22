import type { FormField } from './extract';

/** 拡張機能の内部メッセージ(背景 ⇄ 本文スクリプト ⇄ サイドパネル) */
export type ToContent =
  | { type: 'extract'; maxChars: number }
  | { type: 'fill'; index: number; text: string }
  | { type: 'panel'; state: 'loading' | 'result' | 'error'; title: string; text: string; canReplace?: boolean };

export interface ExtractReply {
  title: string;
  url: string;
  text: string;
  truncated: boolean;
  fields: FormField[];
}
export interface FillReply {
  ok: boolean;
  error?: string;
}
