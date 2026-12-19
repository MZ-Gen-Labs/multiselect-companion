import { copyFormats, prefs } from './settings.js';
import { message } from './ui.js';

function copyText(videos, format) {
  if (format === 'json') return JSON.stringify(videos.map(v => v.id));
  return videos.map(v => {
    const url = 'https://www.youtube.com/watch?v=' + v.id;
    const title = v.title.replace(/[\r\n]+/g, ' ').trim();
    if (format === 'ids') return v.id;
    if (format === 'url') return url;
    if (format === 'title') return title + '\n' + url;
    const escaped = title.replace(/[\\[\]*_`<>~&]/g, '\\$&');
    return '[' + escaped + '](' + url + ')';
  }).join(format === 'title' ? '\n\n' : '\n');
}

async function copySelection(videos, format) {
  if (!prefs.enabled) return;
  // Preserve the original selection order and repeated entries.
  const payload = copyText(videos, format);
  try {
    await navigator.clipboard.writeText(payload);
  } catch {
    if (!prefs.enabled) return;
    message('自動コピーできませんでした。下の選択済みテキストを ⌘C でコピーしてください。', payload, '選択した動画のコピー内容（' + copyFormats[format] + '）');
    return;
  }
  if (prefs.enabled) message(videos.length + '件の' + copyFormats[format] + 'をコピーしました');
}

export { copySelection };
