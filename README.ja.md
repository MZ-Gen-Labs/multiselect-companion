# MultiSelect Companion

[YouTube™ の複数選択](https://chromewebstore.google.com/detail/multiselect-for-youtube/gpgbiinpmelaihndlegbgfkmnpofgfei)と併用する非公式の補助拡張です。先に本体拡張をインストールしてください。YouTubeおよび本体拡張の開発元とは無関係です。

YouTubeの対応画面で本体拡張を使って動画を選ぶと、選択一覧のプレビュー、タイトル・リンクなどのコピー、絞り込み、ファイルへの書き出し、同じブラウザセッション内での選択復元が使えます。複数選択モードで誤移動防止がオンのとき、コースや再生リストのカードでの移動も防ぎます。キュー・「後で見る」・再生リストへの追加は行いません。YouTubeの画面や本体拡張の仕様変更により、一部の操作が使えなくなることがあります。

最初に拡張のポップアップで説明を確認し、同意して有効にしてください。選択復元は初期状態ではオフで、別の設定です。

開発時は Node.js 24.15 以上（24.x系）で `npm ci`、`npm test`、`npm run build` を実行します。Chrome 127 以上の `chrome://extensions` で開発者モードをオンにし、生成された `dist/` をパッケージ化されていない拡張機能として読み込みます。

## ライセンス

[MIT](LICENSE)。[第三者に関する注記](THIRD_PARTY_NOTICES.md)もご覧ください。本体拡張は同梱していません。
