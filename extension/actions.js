import './navigation.js';
import './toolbar.js';
import { chooseExport } from './export.js';
import { barSelector, menuSelector, selection, isVideoGrid, selecting, filterPage } from './selection.js';
import { message } from './ui.js';
import { prefs } from './settings.js';
import { total } from './duration.js';
import { copySelection } from './copy.js';
import { duplicateDialog } from './filter.js';

// Refresh on demand to avoid rescanning a large grid on every DOM change.
function showDuration(event) {
  if (!prefs.enabled) return;
  const count = event.target.closest?.('#selection');
  const bar = count?.closest(barSelector);
  if (!bar || !isVideoGrid(location.pathname)) return;
  const tip = bar.querySelector('tp-yt-paper-tooltip[for="selection"] #tooltip');
  if (!tip) return;
  const {videos, error} = selection(bar);
  tip.textContent = error || total(videos);
}
window.addEventListener('mouseover', showDuration, true);
window.addEventListener('focusin', showDuration, true);

function runSelection(bar, download) {
  const {videos, error} = selection(bar);
  if (error || !videos.length) return message(error || '動画を選択してください。');
  if (download) chooseExport(videos);
  else void copySelection(videos, prefs.format);
}

function shortcut(event) {
  if (!prefs.enabled || prefs.shortcut === false) return;
  if (!event.isTrusted || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey ||
      event.key.toLowerCase() !== 'c' || !isVideoGrid(location.pathname)) return;
  if (event.target.closest?.('input, textarea, [contenteditable], [role="textbox"], dialog, [data-ytcopy-modal], [data-ytcopy-manual]') ||
      !window.getSelection()?.isCollapsed || !selecting()) return;
  const bar = document.querySelector(barSelector);
  if (!/[1-9][0-9,]*\s*\//.test(bar.querySelector('#selection')?.textContent || '')) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (!event.repeat) runSelection(bar, false);
}
window.addEventListener('keydown', shortcut, true);

function onAction(event) {
  if (!prefs.enabled || !event.isTrusted || !filterPage()) return;
  if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
  if (event.type === 'click' && event.button !== 0) return;
  const item = event.target.closest?.('.msfy-popup-menu-item');
  const action = item?.querySelector('#msfy-action-copy, #msfy-download-selection, #msfy-action-select-duplicates');
  const duplicates = action?.id === 'msfy-action-select-duplicates';
  if (!duplicates && !isVideoGrid(location.pathname)) return;
  const menu = action?.closest(menuSelector);
  const bar = menu?.closest(barSelector);
  if (!bar || !action.getClientRects().length) return;

  // Capture before the original handler can replace a complete result with a partial one.
  event.preventDefault();
  event.stopImmediatePropagation();
  if (event.repeat) return;

  // Let Multiselect remove its own menu and keyboard listeners.
  action.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Escape', code: 'Escape', bubbles: true, cancelable: true
  }));
  if (duplicates) return duplicateDialog();
  runSelection(bar, action.id === 'msfy-download-selection');
}

window.addEventListener('click', onAction, true);
window.addEventListener('keydown', onAction, true);
