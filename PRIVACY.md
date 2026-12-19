# Privacy / プライバシー

## 日本語

この拡張は `www.youtube.com` のみで動作します。画面の動画ID、タイトル、チャンネル名、再生時間、選択状態など、一覧表示・絞り込み・コピー・書き出しに必要な情報をブラウザ内で処理します。検索機能が使う文字列もブラウザ内で処理します。

- **設定:** コピー形式や選択復元などの設定は `chrome.storage.local` に保存します。アカウント間では同期しません。
- **選択の復元:** 同じタブで選択を復元するため、ページのパスと一部のURLパラメータ（検索語や再生リストIDを含む場合があります）、選んだ動画ID・出現順・記録時刻を、タブごとに最大10ページ分 `chrome.storage.session` に一時保存します。記録は約2時間で復元対象外となり、読み出しや整理の際に削除されます。タブを閉じるかブラウザを終了しても消去されます。設定で復元を停止しても、既存の一時記録は直ちには消えません。
- **コピー・書き出し:** 操作したときだけクリップボードや選んだ形式のファイルに出力します。不要になった内容はクリップボードや保存先から利用者自身で削除できます。HTML内のリンクを開くとYouTubeに移動します。
- **送信:** 開発者のサーバーへの送信、広告、分析目的の追跡は行いません。通常のYouTubeページの通信はYouTubeの仕組みに従います。
- **削除:** 設定を含む拡張の保存データは拡張をアンインストールすることで削除できます。

## English

This extension works on `www.youtube.com` only. It processes page information such as video IDs, titles, channels, durations, selection state and filter input in the browser. It uses local extension storage for preferences and session storage for selection recovery (page path and selected URL parameters, which may include a search query or playlist ID, selected video IDs, occurrence number, and time; up to 10 pages per tab). Snapshots become ineligible after two hours and are removed during cleanup, when the tab closes, or when the browser exits. Turning off recovery does not immediately erase existing snapshots. Copies and exports are user-initiated; remove saved files or replace clipboard contents when no longer needed. Links in exported HTML open YouTube. The developer does not receive this information and the extension has no analytics or advertising. Uninstall the extension to clear its saved preferences.
