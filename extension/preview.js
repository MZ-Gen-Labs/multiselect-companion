import { prefs, copyFormats } from './settings.js';
import { selection } from './selection.js';
import { element, message, createDialog, showDialog } from './ui.js';
import { clock, total } from './duration.js';
import { copySelection } from './copy.js';

function preview(bar) {
  const {videos, error} = selection(bar);
  if (error || !videos.length) return message(error || '動画を選択してください。');
  const page = location.href;
  const dialog = createDialog('選択した動画のプレビュー',640);
  dialog.style.padding = '0';
  const head = element('div', '', 'display:flex;align-items:center;justify-content:space-between;gap:12px;padding:18px 22px');
  const heading = element('div', '', '');
  heading.append(element('strong', '選択した動画　' + videos.length + '件', 'font-size:19px'),
    element('div', total(videos), 'margin-top:4px;color:#c6c9ce;font-variant-numeric:tabular-nums'));
  const close = element('button', '閉じる', 'color:#d0e6ff;cursor:pointer;background:none;border:0;padding:9px;font:inherit');
  close.onclick = () => dialog.close();
  head.append(heading, close);
  const list = element('ol', '', 'margin:0;padding:0 22px;list-style:none;overflow:auto;max-height:48vh;overscroll-behavior:contain;background:#191a1c');
  list.tabIndex = 0;
  videos.forEach((video, i) => {
    const row = element('li', '', 'display:flex;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid #ffffff1c');
    const info = element('div', '', 'min-width:0;overflow-wrap:anywhere');
    info.append(element('div', video.title, 'font-weight:550'),
      element('div', [video.channel, video.seconds == null ? '時間不明' : clock(video.seconds)].filter(Boolean).join(' ・ '), 'font-size:13px;color:#b7bdc5;margin-top:4px'));
    const link = element('a', '開く', 'color:#abd5ff;text-decoration:none;font-size:13px;white-space:nowrap;margin-left:auto;padding:6px');
    link.href = 'https://www.youtube.com/watch?v=' + video.id;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.setAttribute('aria-label', video.title + 'を新しいタブで開く');
    row.append(element('span', String(i + 1), 'min-width:2ch;color:#aeb4bc;font-size:13px'), info, link);
    list.append(row);
  });
  const controls = element('div', '', 'display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:18px 22px');
  const format = element('select', '', 'flex:1;min-width:160px;font:inherit;border-radius:9px;border:1px solid #74777b;background:#303134;color:white;padding:9px');
  format.setAttribute('aria-label','コピー形式');
  for (const [value, label] of Object.entries(copyFormats)) format.add(new Option(label, value));
  format.value = prefs.format;
  const copy = element('button', 'コピー', '');
  copy.className = 'primary';
  copy.onclick = event => {
    if (!prefs.enabled || !event.isTrusted) return;
    const current = selection(bar).videos;
    dialog.close();
    if (!bar.isConnected || page !== location.href || !current || current.length !== videos.length ||
        current.some((v, i) => v.id !== videos[i].id)) return message('選択が変わりました。もう一度プレビューを開いてください。');
    void copySelection(videos, format.value);
  };
  controls.append(format, copy);
  dialog.append(head, list, controls);
  showDialog(dialog);
}

export { preview };
