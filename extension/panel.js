import { defaults, settings, copyFormats } from './settings.js';

const get = id => document.getElementById(id);
const startGuide = location.hash === '#start';
if (startGuide) {
  document.body.classList.add('start-guide');
  document.querySelector('h1').textContent = 'MultiSelect Companion の初回設定';
  document.title = document.querySelector('h1').textContent;
  get('intro').hidden = false;
  get('guide-result').hidden = false;
}
const manifest = chrome.runtime.getManifest();
const {enabled: _disabledByDefault, ...preferences} = defaults;
let enabled = false;
get('version').textContent = 'v' + manifest.version;
get('version').title = manifest.version_name;
for (const [key,label] of Object.entries(copyFormats)) get('format').add(new Option(label,key));
function render(values) {
  enabled = values.enabled;
  get('enable').textContent = enabled ? (startGuide ? '有効になりました' : '無効にする') : '同意して有効にする';
  if (startGuide) {
    get('intro-choice').hidden = enabled;
    get('guide-state').textContent = enabled ? '準備できました' : '補助機能はまだオフです';
    get('guide-detail').textContent = enabled ?
      '開いていたYouTubeの一覧は一度再読み込みし、本体の「選択」をオンにしてください。チェック欄で動画を選べます。本体の選択モードと、補助機能の有効・無効は別の設定です。' :
      'オフの間、この補助拡張はYouTubeの情報を読み取らず、本体の選択操作も変更しません。';
  }
  for (const key of Object.keys(preferences)) {
    get(key)[key === 'format' ? 'value' : 'checked'] = values[key];
    get(key).disabled = !enabled;
  }
  get('reset').disabled = !enabled;
  get('check').disabled = !enabled;
}
async function save(values) {
  try {
    await chrome.storage.local.set(values);
    get('notice').textContent = '保存しました';
    if ('repair' in values) diagnose();
  } catch {
    get('notice').textContent = '保存できませんでした';
    await load();
  }
}
async function load() {
  try { render(settings(await chrome.storage.local.get(defaults))); get('enable').disabled = startGuide && enabled; if (!startGuide) void diagnose(); }
  catch { get(startGuide ? 'guide-detail' : 'notice').textContent = '設定を読み込めませんでした'; }
}
document.querySelector('form').onchange = ({target}) => {
  if (enabled && Object.hasOwn(preferences, target.id)) return save({[target.id]:target.id === 'format' ? target.value : target.checked});
};
get('reset').onclick = () => {
  if (!enabled) return;
  render({enabled:true,...preferences});
  return save(preferences);
};
get('enable').onclick = async event => {
  if (!event.isTrusted || get('enable').disabled) return;
  get('enable').disabled = true;
  try {
    // Disable restore along with the main switch. Reenable only by its own checkbox.
    await chrome.storage.local.set(enabled ? {enabled:false,restore:false} : {enabled:true,restore:false});
    await load();
  } catch { get(startGuide ? 'guide-detail' : 'notice').textContent = '設定を保存できませんでした'; get('enable').disabled = false; }
};
let run = 0;
function status(title,detail) {
  get('state').textContent = title;
  get('detail').textContent = detail;
}
async function diagnose() {
  const id = ++run;
  get('check').disabled = true;
  get('stats').replaceChildren();
  if (!enabled) return status('補助機能はオフです','本体の選択操作は変更しません。不足したチェック欄を補うには「同意して有効にする」を押し、YouTubeの一覧で本体の「選択」をオンにしてください。');
  status('診断中…','');
  try {
    const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
    const d = await chrome.tabs.sendMessage(tab.id,{type:'ytcopy-diagnose'},{frameId:0});
    if (id !== run || !enabled) return;
    if (!d || d.version !== manifest.version_name) throw Error();
    if (!d.engine) return status('補完処理を確認できません','ページの読み込み後に再診断してください。');
    if (!d.active) return d.base ? status('選択モードはオフです','動画一覧で選択モードにしてから再診断してください。') :
      status('本体を確認できません','「YouTube™ の複数選択」が有効か確認してください。');
    const issue = d.error || (d.duplicates ? '旧チェック欄補完スクリプトが有効ならオフにしてください。' :
      d.missing ? '補完設定を確認し、一覧の読み込み後に再診断してください。' :
      d.unresolved ? '動画IDを取得できない項目があります。' : '');
    status(issue ? '確認が必要です' : d.eligible ? 'チェック欄は正常です' : '対象動画がありません',
      issue || '現在読み込まれた動画一覧を確認しました。');
    for (const [label,n] of Object.entries({対象:d.eligible,補完:d.added,不足:d.missing,重複:d.duplicates,取得不可:d.unresolved,選択:d.selected})) {
      const cell = document.createElement('span');
      const count = document.createElement('b');
      count.textContent = n ?? '—';
      cell.append(count,label);
      get('stats').append(cell);
    }
  } catch {
    if (id === run) status('診断できません','YouTubeを新しいタブで開き、読み込み後に再診断してください。');
  } finally {
    if (id === run) get('check').disabled = false;
  }
}
if (startGuide) {
  chrome.storage.onChanged?.addListener((changes, area) => {
    if (area === 'local' && changes.enabled) void load();
  });
}
get('check').onclick = diagnose;
load();
