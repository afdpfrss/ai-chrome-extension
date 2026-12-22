/** manifest.json の元。ビルド時に scripts/build.mjs が書き出す。 */
export function buildManifest() {
  return {
    manifest_version: 3,
    name: 'AI 業務アシスタント(サンプル)',
    version: '0.1.0',
    description: 'ページの要約・選んだ文章の言い換え/敬語/翻訳・フォームの下書きを、選んだ LLM で。',
    minimum_chrome_version: '116',
    action: { default_title: 'AI 業務アシスタント' },
    side_panel: { default_path: 'sidepanel.html' },
    options_page: 'options.html',
    background: { service_worker: 'background.js' },
    // activeTab: 利用者が操作したタブだけを一時的に読む。常時すべてのサイトは読まない。
    // scripting: そのタブに本文取得・結果表示のスクリプトを入れる。
    // contextMenus: 右クリックメニュー。 sidePanel: サイドパネル。 storage: 設定の保存。
    permissions: ['activeTab', 'scripting', 'contextMenus', 'sidePanel', 'storage'],
    // 既定の接続先(ローカルの Ollama)だけ。クラウドの LLM は、選んだときに設定画面で許可を求める。
    host_permissions: ['http://127.0.0.1/*', 'http://localhost/*'],
    optional_host_permissions: [
      'https://api.openai.com/*',
      'https://api.anthropic.com/*',
      'https://generativelanguage.googleapis.com/*',
    ],
  };
}
