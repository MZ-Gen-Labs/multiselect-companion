# Privacy / プライバシー

## 日本語

この拡張は、拡張内の初回設定またはポップアップの説明を読んで利用者が「同意して有効にする」を選ぶまでは、YouTubeページの情報を読み取ったり、選択を操作したりしません。有効化後は `www.youtube.com` に限り、動画ID、タイトル、チャンネル名、再生時間、選択状態、絞り込み条件を、一覧表示・絞り込み・コピー・書き出し・診断のためブラウザ内で処理します。いつでもポップアップで無効にできます。

- **設定:** 有効・無効やコピー形式などの設定は `chrome.storage.local` に保存します。アカウント間では同期しません。
- **選択の復元（初期状態はオフ）:** 設定で別途オンにすると、同じタブの選択を復元するため、ページのパスと一部のURLパラメータ（検索語や再生リストIDを含む場合があります）、選んだ動画ID・出現順・記録時刻を、タブごとに最大10ページ分 `chrome.storage.session` に一時保存します。記録は約2時間で復元対象外となり、読み出しや整理の際に削除されます。拡張の機能全体または選択の復元を無効にした場合、復元用の記録を消去します。タブを閉じるかブラウザを終了しても消去されます。
- **コピー・書き出し:** 操作したときだけクリップボードや選んだ形式のファイルに出力します。不要になった内容はクリップボードや保存先から利用者自身で削除できます。HTML内のリンクを開くとYouTubeに移動します。
- **限定利用:** 取得した情報は上記の目的だけに使用します。Chromeウェブストアのユーザーデータの限定利用（Limited Use）要件に従います。開発者や第三者への転送・販売、広告・分析・信用評価、または他の目的には使用しません。通常のYouTubeページの通信はYouTubeの仕組みに従います。
- **削除:** 設定を含む拡張の保存データは拡張をアンインストールすることで削除できます。

## English

This extension does not read YouTube page information or manipulate selections until the user chooses “Agree and enable” in the extension’s first-run guide or popup. When enabled, it operates only on `www.youtube.com`. It processes video IDs, titles, channels, durations, selection state, and filter input in the browser for previews, filtering, copying, exports, and diagnostics. It can be disabled in the popup at any time.

Preferences, including the enable choice, are saved in local extension storage and are not synced. Session recovery is off by default. If separately enabled, it saves a page path and selected URL parameters (which may include a search query or playlist ID), selected video IDs, occurrence numbers, and time in session storage, up to 10 pages per tab. Snapshots expire for restoration after two hours and are removed during cleanup, when the tab closes or the browser exits. Turning off recovery or disabling this extension's YouTube processing clears these snapshots.

Copies and exports are user-initiated; remove saved files or replace clipboard contents when no longer needed. Links in exported HTML open YouTube. Uninstall the extension to clear its saved preferences.

Use of this information adheres to the Chrome Web Store User Data Policy, including the Limited Use requirements. Information is used only for the stated purpose, is not sent to the developer or third parties, and is not sold or used for advertising, analytics, creditworthiness or unrelated purposes. Normal communication by the YouTube page follows YouTube's own practices.
