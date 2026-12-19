import { prefs, preferenceChanges } from './settings.js';
import { maxPattern, maxTexts, maxBytes, fitsSearch } from './regex-limits.js';
import { boxSelector, filterPage, selecting, checked, videoCard, videoInfo, excluded } from './selection.js';
import { element, message, createDialog, showDialog } from './ui.js';

function matchingTest(field, value, option) {
  if (!value) throw Error('検索条件を入力してください。');
  if (field === 'duration') {
    if (!/^\d{2}:[0-5]\d(:[0-5]\d)?$/.test(value)) throw Error('時間を入力してください。');
    const [hours, minutes, seconds = 0] = value.split(':').map(Number);
    const threshold = hours * 3600 + minutes * 60 + seconds;
    return video => video.seconds == null ? null : option ? video.seconds <= threshold : video.seconds >= threshold;
  }
  const normalize = text => option ? text : text.toLowerCase();
  const term = normalize(value);
  return video => {
    const fields = searchFields(field, video).filter(Boolean);
    return fields.length ? fields.some(text => normalize(text).includes(term)) : null;
  };
}

function searchFields(field, video) {
  return field === 'title' ? [video.titleText] : [video.channel, video.channelPath];
}

function filterOption(panel) {
  return Boolean(panel.querySelector('#msfy-select-filter-case-sensitive')?.checked);
}

const tooLarge = '正規表現の検索対象が上限（' + maxTexts.toLocaleString('ja-JP') +
  '項目・' + maxBytes / 1048576 + ' MiB）を超えています。部分一致で検索してください。';
let searchGeneration = 0;
async function searchRegex(panel, field, input, sensitive) {
  const pattern = input.value;
  if (!pattern) return message('検索条件を入力してください。');
  if (pattern.length > maxPattern) return message('正規表現は' + maxPattern + '文字以内で入力してください。');
  const page = location.href;
  const texts = new Set();
  for (const box of filterBoxes()) {
    const video = videoInfo(videoCard(box));
    if (video) for (const text of searchFields(field, video)) if (text) texts.add(text);
    if (texts.size > maxTexts) return message(tooLarge);
  }
  if (!fitsSearch(texts)) return message(tooLarge);
  const values = [...texts];
  const generation = searchGeneration;
  let response;
  try {
    response = await chrome.runtime.sendMessage({type:'regex-search',pattern,sensitive,texts:values});
  } catch {}
  if (!prefs.enabled || generation !== searchGeneration) return;
  if (location.href !== page || !panel.isConnected || !selecting() ||
      panel.querySelector('input[name="source"]:checked')?.value !== field ||
      input.value !== pattern || !panel.querySelector('[data-ytcopy-regex]')?.checked ||
      filterOption(panel) !== sensitive) return;
  if (response?.error === 'limit') return message(tooLarge);
  if (response?.error === 'busy') return message('正規表現の検索が混み合っています。少し待ってからもう一度検索してください。');
  if (response?.error === 'timeout') return message('正規表現の検索が時間切れになりました。選択は変更していません。');
  if (!response || response.error) return message('正規表現を実行できません。部分一致で検索してください。');
  const {data} = response;
  if (!Array.isArray(data) || data.length !== values.length) return message('正規表現を確認してください。');
  const results = new Map(values.map((value,i)=>[value,data[i]]));
  // Re-read current cards and check states before committing any changes.
  try {
    message(applyFilter(video => {
      const fields = searchFields(field, video).filter(Boolean);
      if (fields.some(text => !results.has(text))) throw Error('一覧が変わりました。もう一度検索してください。');
      return fields.length ? fields.some(text => results.get(text)) : null;
    }));
  } catch (error) { message(error.message); }
}
for (const event of ['yt-navigate-start','pagehide']) window.addEventListener(event,()=>searchGeneration++);

function addSearchMode(panel,footer) {
  if (panel.querySelector('[data-ytcopy-regex]')) return;
  const label = document.createElement('label');
  label.dataset.ytcopyFilterControls = '';
  label.style.cssText = 'display:flex;gap:6px;align-items:center;cursor:pointer;font:14px system-ui;color:inherit;padding:5px 0';
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.dataset.ytcopyRegex = '1';
  checkbox.setAttribute('aria-label','正規表現を使用');
  label.append(checkbox, '正規表現を使用（オフで部分一致）');
  footer.before(label);
  function update() {
    if (!prefs.enabled || !label.isConnected) return;
    const field = panel.querySelector('input[name="source"]:checked')?.value;
    label.style.display = ['title','channel'].includes(field) ? 'flex' : 'none';
  }
  panel.addEventListener('change',update);
  update();
}

function filterBoxes() {
  return [...document.querySelectorAll(boxSelector)].filter(box =>
    !box.closest('[hidden], [is-hidden], [is-dismissed], ytd-ad-slot-renderer, [style-type="playlist-video-renderer-style-recommended-video"]') &&
    box.getClientRects().length && !box.matches('[disabled], [aria-disabled="true"]'));
}

function applyFilter(test, keepLast = false) {
  const boxes = filterBoxes();
  const seen = new Set();
  const matches = [];
  let unknown = 0;
  if (keepLast) boxes.reverse();
  for (const box of boxes) {
    const card = videoCard(box);
    if (excluded(card)) continue;
    const video = videoInfo(card);
    if (!video) { unknown++; continue; }
    const match = test ? test(video) : seen.has(video.id);
    seen.add(video.id);
    if (match == null) unknown++;
    if (match && !checked(box)) matches.push(box);
  }
  // Polymer owns the checkbox state and updates the bar through its tap handler.
  for (const box of matches) box.click();
  const added = matches.filter(checked).length;
  let result = (test ? '条件に一致' : '重複動画') + ' ・ 新たに' + added + '件を選択';
  if (unknown) result += ' ・ 情報不足 ' + unknown + '件';
  if (added !== matches.length) result += ' ・ 選択失敗 ' + (matches.length - added) + '件';
  return result;
}

function addDuplicateButtons(parent, close) {
  const row = document.createElement('div');
  if (!close) row.dataset.ytcopyFilterControls = '';
  row.style.cssText = 'display:flex;align-items:center;gap:8px;margin-top:12px;font:14px system-ui';
  row.style.flexWrap = 'wrap';
  if (!close) row.textContent = '重複分を追加選択';
  for (const last of [false, true]) {
    const button = document.createElement('button');
    button.textContent = last ? '最後以外を選択' : '最初以外を選択';
    if (!close) button.style.cssText = 'cursor:pointer;border:1px solid currentColor;border-radius:8px;color:inherit;background:transparent;padding:6px 10px;font:inherit';
    button.onclick = event => {
      if (!prefs.enabled || !event.isTrusted || !filterPage() || !selecting()) return;
      close?.();
      message(applyFilter(null, last));
    };
    row.append(button);
  }
  parent.append(row);
}

function extendFilter(node) {
  if (!prefs.enabled || node.id !== 'msfy-select-filter' || !filterPage()) return;
  const footer = node.querySelector('footer');
  if (footer) addSearchMode(node,footer);
  if (footer && !footer.querySelector('button')) addDuplicateButtons(footer);
}
let active = false;
const filterObserver = new MutationObserver(records => {
  for (const record of records) for (const node of record.addedNodes) extendFilter(node);
});
function watchFilter() {
  if (!prefs.enabled) {
    if (!active) return;
    active = false;
    filterObserver.disconnect();
    searchGeneration++;
    for (const item of document.querySelectorAll('[data-ytcopy-filter-controls]')) item.remove();
    return;
  }
  if (!document.body) return;
  const existing = document.getElementById('msfy-select-filter');
  if (existing) extendFilter(existing);
  active = true;
  filterObserver.observe(document.body, {childList:true});
}
preferenceChanges.addEventListener('enabled', watchFilter);
if (document.body) watchFilter();
else document.addEventListener('DOMContentLoaded', watchFilter, {once:true});

function onFilter(event) {
  const source = event.type === 'tap' ? event.detail?.sourceEvent : event;
  if (!prefs.enabled || !source?.isTrusted || !filterPage()) return;
  const panel = event.target.closest?.('#msfy-select-filter');
  if (!panel) return;
  if (event.type === 'keyup' ? event.key !== 'Enter' || event.target.id !== 'value' : !event.target.closest('#done')) return;
  const field = panel.querySelector('input[name="source"]:checked')?.value;
  if (!['title','channel','duration'].includes(field) || !selecting()) return;
  event.stopImmediatePropagation();
  event.preventDefault();
  searchGeneration++;
  if (event.isComposing) return;
  const input = panel.querySelector('#value');
  const option = filterOption(panel);
  try {
    if (field !== 'duration' && panel.querySelector('[data-ytcopy-regex]')?.checked) {
      return searchRegex(panel,field,input,option);
    }
    message(applyFilter(matchingTest(field, input.value, option)));
  } catch (error) {
    message(error.message);
  }
}
for (const type of ['click', 'tap', 'keyup']) window.addEventListener(type, onFilter, true);

function duplicateDialog() {
  const dialog = createDialog('重複動画を選択');
  dialog.append(element('h2','重複動画を選択',''),
    element('p','読み込み済みの一覧で、同じ動画の最初または最後の1件を除いてチェックを追加します。既存のチェックは外しません。',''));
  addDuplicateButtons(dialog, () => dialog.close());
  const cancel = element('button','キャンセル','');
  cancel.className = 'cancel';
  cancel.onclick = () => dialog.close();
  dialog.append(cancel);
  showDialog(dialog);
}

export { duplicateDialog };
