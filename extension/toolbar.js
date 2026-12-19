import { barSelector, filterPage } from './selection.js';
import { element, message } from './ui.js';
import { preview } from './preview.js';
import { prefs, preferenceChanges } from './settings.js';

function attachSettings(content) {
  if (content.querySelector('[data-ytcopy-settings]')) return;
  const button = document.createElement('button');
  button.dataset.ytcopySettings = '1';
  button.type = 'button';
  const ns = 'http://www.w3.org/2000/svg';
  const shape = (tag, attrs) => {
    const part = document.createElementNS(ns, tag);
    for (const [name, value] of Object.entries(attrs)) part.setAttribute(name, value);
    return part;
  };
  // Original three-slider glyph: straight tracks and square markers, no icon pack.
  const icon = shape('svg', {
    viewBox:'0 0 24 24', width:'22', height:'22', 'aria-hidden':'true',
    fill:'none', stroke:'currentColor', 'stroke-width':'1.8', 'stroke-linecap':'round'
  });
  for (const [y, x] of [[5,8], [12,16], [19,10]]) {
    icon.append(
      shape('line', {x1:3, y1:y, x2:x-2, y2:y}),
      shape('rect', {x:x-2, y:y-2, width:4, height:4, rx:.6}),
      shape('line', {x1:x+2, y1:y, x2:21, y2:y})
    );
  }
  button.append(icon);
  button.title = '補助機能の設定と診断';
  button.setAttribute('aria-label',button.title);
  button.style.cssText = 'display:inline-grid;place-items:center;padding:4px;cursor:pointer;border:0;color:inherit;background:none;font:22px/1 system-ui';
  button.onclick = async e => {
    if (!prefs.enabled || !e.isTrusted) return;
    try {
      const ok = await chrome.runtime.sendMessage({type:'ytcopy-settings'});
      if (ok) return;
    } catch {}
    message('Chromeの拡張機能メニューから「MultiSelect Companion」を開いてください。');
  };
  content.append(button);
}

function updateToolbar() {
  if (!prefs.enabled) return;
  const bar = document.querySelector(barSelector);
  const content = bar?.querySelector('#content');
  if (!content) return;
  attachSettings(content);
  const existing = content.querySelector('[data-ytcopy-preview]');
  if (!filterPage()) {
    existing?.remove();
    return;
  }
  if (existing) return;
  const button = element('button', 'プレビュー',
    'font:600 13px system-ui;color:inherit;cursor:pointer;border:1px solid currentColor;background:transparent;border-radius:18px;padding:7px 12px;white-space:nowrap');
  button.dataset.ytcopyPreview = '1';
  button.title = '選択した動画を確認して形式を選んでコピー';
  button.onclick = event => {
    if (prefs.enabled && event.isTrusted) preview(bar);
  };
  const menu = content.querySelector('#menu');
  if (menu) menu.before(button);
  else content.append(button);
}

let active = false;
const toolbarObserver = new MutationObserver(records => {
  if (records.some(record => Array.from(record.addedNodes).some(node => node.matches?.(barSelector)))) updateToolbar();
});
function watchBar() {
  if (!prefs.enabled) {
    if (!active) return;
    active = false;
    toolbarObserver.disconnect();
    for (const item of document.querySelectorAll('[data-ytcopy-settings], [data-ytcopy-preview]')) item.remove();
    return;
  }
  if (!document.body) return;
  updateToolbar();
  active = true;
  toolbarObserver.observe(document.body, {childList:true});
}
preferenceChanges.addEventListener('enabled', watchBar);
window.addEventListener('yt-navigate-finish', updateToolbar);
if (document.body) watchBar();
else document.addEventListener('DOMContentLoaded', watchBar, {once:true});
