import { toggleSelector, barSelector, boxSelector, isVideoGrid, videoCard, cardId, checked } from './selection.js';
import { prefs, preferenceChanges } from './settings.js';
import { message } from './ui.js';

const toggleButton = toggleSelector + ' #button';
let page, revision = 0, ready = false, navigating = false;
let wanted = new Set(), waiting = new Set(), timer, notice, switched, warning, restored = 0, request = 0;
const changed = new Set();

function pageKey() {
  if (!prefs.enabled || prefs.restore === false) return '';
  const {pathname, searchParams} = new URL(location.href);
  if (!isVideoGrid(pathname) && pathname !== '/playlist') return '';
  const query = new URLSearchParams();
  for (const name of ['list', 'search_query', 'sp', 'sort', 'view']) {
    if (searchParams.has(name)) query.set(name, searchParams.get(name));
  }
  return pathname + (query.size ? '?' + query : '');
}

async function session(key, ids) {
  if (!prefs.enabled || !prefs.restore) return [];
  const token = ++request;
  let result;
  try {
    result = await chrome.runtime.sendMessage({type:'selection-v1', page:key, ids});
  } catch {}
  if (token !== request || navigating) return [];
  if (!result || result.error) {
    if (!warning) {
      warning = document.createElement('div');
      warning.setAttribute('role','status');
      warning.style.cssText = 'position:fixed;left:16px;bottom:150px;z-index:2147483646;max-width:min(360px,85vw);padding:12px;border-radius:12px;background:#762e12;color:white;font:14px/1.5 system-ui;pointer-events:none';
      document.body.append(warning);
    }
    const reason = result?.error === 'capacity' ? '保存容量が不足しています。' : '';
    const state = ids ? '現在の選択（' + ids.length + '件）は未保存です。' : '前回の選択を読み込めません。';
    warning.textContent = reason + state + (result?.cleanupFailed ? '古い記録が残っている可能性があります。' : '') +
      '移動前に選択内容をコピーしてください。';
    return [];
  }
  if (warning) {
    warning.remove();
    warning = null;
    if (ids && !document.querySelector('[data-ytcopy-manual]')) {
      message(ids.length ? '現在の選択（' + ids.length + '件）を自動保存しました。' : '選択をすべて解除し、保存記録を消去しました。');
    }
  }
  if (result.evicted) message('保存容量が不足したため、このタブの古い選択記録を' + result.evicted + '件整理しました。');
  return result.ids || [];
}

// Count occurrences, not positions. In a playlist the same video can appear twice.
// A box's key includes its occurrence in document order. Invalidate the
// whole index on structural changes, never on ordinary check/uncheck.
let index;
function rebuildIndex(matches) {
  // Ordinary edits only need the weak lookup. Hold strong references only
  // to rows still needed by the current restoration pass.
  const counts = new Map(), result = new WeakMap();
  for (const box of document.querySelectorAll(boxSelector)) {
    if (box.closest('[hidden], [is-hidden], [is-dismissed], [style-type="playlist-video-renderer-style-recommended-video"]')) continue;
    const id = cardId(videoCard(box));
    if (!id) continue;
    const n = counts.get(id) || 0;
    counts.set(id, n + 1);
    const key = id + ':' + n;
    result.set(box, key);
    if (matches && waiting.has(key)) matches.set(box, key);
  }
  index = result;
}

function showWaiting() {
  if (!waiting.size) {
    notice?.remove();
    notice = null;
    return;
  }
  if (!notice) {
    notice = document.createElement('button');
    notice.type = 'button';
    notice.style.cssText = 'position:fixed;right:16px;bottom:96px;z-index:2147483646;padding:10px 16px;border:0;border-radius:12px;background:#15364c;color:white;cursor:pointer;font:14px system-ui';
    notice.title = '未読み込みの動画は表示時に復元します。クリックで未復元分だけを破棄します。';
    notice.onclick = event => {
      if (!event.isTrusted) return;
      for (const id of waiting) wanted.delete(id);
      waiting.clear();
      flush();
      showWaiting();
    };
    document.body.append(notice);
  }
  const label = '復元待ち ' + waiting.size + '件 ・ 待機を解除 ×';
  if (notice.textContent !== label) notice.textContent = label;
}

// Send the first edit immediately. Coalesce bursts without postponing
// the final write past a navigation or a pagehide.
let lastWrite = -Infinity, writeTimer;
function flush() {
  clearTimeout(writeTimer);
  writeTimer = null;
  lastWrite = performance.now();
  void session(page, [...wanted]);
}
function persist() {
  if (writeTimer) return;
  const delay = 60 - (performance.now() - lastWrite);
  if (delay <= 0) flush();
  else writeTimer = setTimeout(flush, delay);
}

function record() {
  if (!ready || !page || navigating || !changed.size) return;
  if (!index) rebuildIndex();
  const before = waiting.size;
  let dirty = false;
  for (const box of changed) {
    const key = index.get(box);
    if (!key) continue;
    if (checked(box)) {
      if (!wanted.has(key)) { wanted.add(key); dirty = true; }
      waiting.delete(key);
    } else if (!waiting.has(key) && wanted.delete(key)) dirty = true;
  }
  changed.clear();
  if (before !== waiting.size) showWaiting();
  if (dirty) persist();
}

function restore() {
  if (!ready || navigating || !waiting.size || page !== pageKey()) return;
  const bar = document.querySelector(barSelector);
  if (!bar?.getClientRects().length) {
    const toggle = document.querySelector(toggleButton);
    if (!switched && toggle?.getClientRects().length) {
      switched = true;
      toggle.click();
      schedule();
    }
    return;
  }
  switched = true;
  const before = waiting.size;
  const matches = new Map();
  rebuildIndex(matches);
  for (const [box, key] of matches) {
    if (!box.getClientRects().length || box.matches('[disabled], [aria-disabled="true"]')) continue;
    if (!checked(box)) {
      box.click();
      if (checked(box)) restored++;
    }
    if (checked(box)) waiting.delete(key);
  }
  showWaiting();
  if (before && !waiting.size && restored) message(restored + '件の選択を復元しました。');
}

function schedule() {
  if (timer || navigating || !waiting.size) return;
  timer = setTimeout(() => { timer = null; restore(); }, 180);
}

const identity = boxSelector + ', a[href], yt-collection-thumbnail-view-model, ytd-ad-slot-renderer, ytd-promoted-video-renderer';
const restoreTargets = identity + ', ' + toggleButton + ', ' + barSelector;
function affectsRows(nodes, selector) {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (node.nodeType === 1 && (node.matches(selector) || node.querySelector(selector))) return true;
  }
  return false;
}

function collect(records) {
  let retry = false;
  for (const r of records) {
    if (r.type === 'attributes' && (r.attributeName === 'checked' || r.attributeName === 'aria-checked')) {
      if (r.target.matches(boxSelector)) changed.add(r.target);
      continue;
    }
    if (!index && (!waiting.size || retry)) continue;
    if (r.type === 'attributes') {
      // A changed link, visible row, or previously hidden page may
      // change the occurrence number of every following copy.
      if (r.attributeName === 'href' && !videoCard(r.target)) continue;
      if (r.attributeName !== 'href' && !r.target.matches(boxSelector) &&
          !r.target.querySelector(boxSelector)) continue;
      index = null;
      retry = true;
      continue;
    }
    const selector = waiting.size ? restoreTargets : identity;
    if (affectsRows(r.addedNodes, selector) || affectsRows(r.removedNodes, selector) ||
        // Mix detection depends on title text. Check the shared parent
        // only once per replacement, including nested title spans.
        (r.target.nodeType === 1 && r.target.closest('h3, a[href]'))) {
      index = null;
      retry = true;
    }
  }
  return retry;
}

const observer = new MutationObserver(records => {
  if (navigating || !page) return;
  const retry = collect(records);
  // Keep changes made while the asynchronous session read is in flight.
  if (changed.size) record();
  if (retry && waiting.size) schedule();
});

function leave() {
  if (navigating) return;
  // Flush pending checkbox changes before the page can clear them.
  if (prefs.enabled && prefs.restore) {
    collect(observer.takeRecords());
    record();
    if (writeTimer) flush();
  } else {
    clearTimeout(writeTimer);
    writeTimer = null;
  }
  observer.disconnect();
  lastWrite = -Infinity;
  navigating = true;
  index = null;
  ready = false;
  revision++;
  request++;
  warning?.remove();
  warning = null;
  changed.clear();
  clearTimeout(timer);
  timer = null;
  notice?.remove();
  notice = null;
}

async function enter() {
  const token = ++revision;
  navigating = false;
  index = null;
  page = pageKey();
  ready = false;
  switched = false;
  restored = 0;
  changed.clear();
  wanted.clear();
  waiting.clear();
  if (!page) return;
  if (document.body) observe();
  const ids = await session(page);
  if (token !== revision || navigating || pageKey() !== page) return;
  wanted = new Set(ids);
  waiting = new Set(ids);
  ready = true;
  record();
  schedule();
}

preferenceChanges.addEventListener('enabled', () => {
  if (!prefs.enabled) leave();
  else if (navigating) void enter();
  else if (!page) void enter();
});
preferenceChanges.addEventListener('restore', () => {
  if (navigating) return;
  leave();
  void enter();
});
window.addEventListener('yt-navigate-start', leave, true);
window.addEventListener('yt-navigate-finish', () => {
  if (!navigating) leave();
  void enter();
}, true);
window.addEventListener('pagehide', leave, true);
window.addEventListener('pageshow', event => { if (event.persisted) void enter(); });
window.addEventListener('click', event => {
  if (!prefs.enabled || !event.isTrusted || !page || navigating) return;
  if (event.target.closest?.(barSelector + ' #unselect')) {
    wanted.clear();
    waiting.clear();
    showWaiting();
    flush();
  }
}, true);

function observe() {
  observer.observe(document.body, {subtree:true, childList:true,
    attributeFilter:['checked','aria-checked','href','hidden','is-hidden','is-dismissed','style-type']});
}
function start() {
  if (page && !navigating) observe();
  if (!page && !navigating) void enter();
}
if (document.body) start();
else document.addEventListener('DOMContentLoaded', start, {once:true});
