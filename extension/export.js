import { prefs } from './settings.js';
import { clock, total } from './duration.js';
import { createDialog, showDialog, element } from './ui.js';

function exportText(videos, format) {
  const ids = videos.map(v => v.id);
  if (format === 'json') return JSON.stringify(ids);
  if (format === 'txt') return ids.join('\n');
  const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
  return '<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="referrer" content="no-referrer">' +
    '<title>選択した動画</title><style>body{font:16px system-ui;max-width:850px;margin:2em auto;padding:0 1em}a{display:flex;align-items:center;gap:1em;margin:1em 0;text-decoration:none;color:#12539b}small{display:block;color:#555;margin-top:.5em}</style>' +
    '<h1>選択した動画 ' + videos.length + '件</h1><p>' + total(videos) + '</p>' +
    videos.map(v => '<a href="https://www.youtube.com/watch?v=' + escape(v.id) + '"><span>' + escape(v.title) + '<small>' + escape(v.channel) + ' ' +
      (v.seconds == null ? '時間不明' : clock(v.seconds)) + '</small></span></a>').join('\n') + '</html>';
}

function chooseExport(videos) {
  const dialog = createDialog('選択した動画のエクスポート', 468);
  dialog.append(element('h2',videos.length + '件を書き出す',''),
    element('p','合計時間　' + total(videos) + '　・　一覧の表示順で保存します。',''));
  const formats = {json:'application/json', txt:'text/plain', html:'text/html'};
  for (const [key, label, detail] of [
    ['json','JSON','動画IDを配列で保存'],
    ['txt','TEXT','動画IDを1行に1件ずつ保存'],
    ['html','HTML','タイトル・チャンネル・時間・リンク付きの一覧。'],
    ['cancel','キャンセル']
  ]) {
    const button = document.createElement('button');
    button.className = detail ? 'choice' : 'cancel';
    if (detail) button.append(element('strong',label,''),element('span',detail,''));
    else button.textContent = label;
    button.onclick = event => {
      if (!prefs.enabled || !event.isTrusted) return;
      dialog.close();
      if (key === 'cancel') return;
      const file = new Blob([exportText(videos, key)], {type:formats[key]});
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file);
      link.download = 'msfy_selection_' + videos.length + '.' + key;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    };
    dialog.append(button);
  }
  showDialog(dialog);
}

export { chooseExport };
