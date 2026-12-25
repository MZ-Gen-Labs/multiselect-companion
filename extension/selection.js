// YouTube can switch between pages without reloading the document.
const barSelector = '[id^="msfy-bar-"]';
const menuSelector = '#msfy-action-menu.msfy-bar-menu';
const togglePrefix = 'msfy-toggle-bar-button-';
const toggleSelector = '[id^="' + togglePrefix + '"]';
const gridVideos = 'ytd-video-renderer, ytd-grid-video-renderer';
const repairSelector = 'ytd-rich-item-renderer, ytd-playlist-video-renderer, ' + gridVideos;
// History now uses standalone lockups under its own item sections. Do not
// treat lockups nested inside legacy cards (or on other pages) as extra cards.
const historyBrowse = 'ytd-browse[page-subtype="history"][role="main"]';
const historyLockup = historyBrowse + ' ytd-item-section-renderer yt-lockup-view-model';
function isHistoryPage() {
  return /^\/feed\/history\/?$/.test(location.pathname);
}
function repairCard(node) {
  return node.closest(repairSelector) || (isHistoryPage() ? node.closest(historyLockup) : null);
}
const playlists = 'ytd-playlist-renderer, ytd-grid-playlist-renderer, ytd-radio-renderer';
const compactPlaylists = 'ytd-compact-playlist-renderer, ytd-compact-radio-renderer';
const collectionSelector = [
  playlists, compactPlaylists, 'yt-collection-thumbnail-view-model',
  'ytd-course-renderer', 'yt-course-lockup-view-model',
  '.yt-lockup-view-model--content-type-playlist', '.yt-lockup-view-model--content-type-course'
].join(',');
const collectionBadge = [
  '.yt-badge-shape__text', '.badge-shape-wiz__text',
  'yt-thumbnail-overlay-badge-view-model', 'ytd-thumbnail-overlay-bottom-panel-renderer',
  'ytd-thumbnail-overlay-side-panel-renderer'
].join(',');
const collectionLabel = /^(?:(?:playlist|course|再生リスト|コース)|[\d,，]+\s*(?:videos?|lessons?|lessons in (?:this|the) course|(?:本|件|回)\s*(?:の)?\s*(?:動画|レッスン)|レッスン|講義|本の動画))$/iu;
const adSelector = 'ytd-ad-slot-renderer, ytd-promoted-video-renderer';
const validId = /^[A-Za-z0-9_-]{11}$/;
const boxSelector = '#msfy-video-checkbox';
const checkedSelector = boxSelector + '[aria-checked="true"], ' + boxSelector + '[checked]:not([aria-checked])';
function checked(box) {
  return box.matches(checkedSelector);
}

function videoId(anchor) {
  if (!anchor) return null;
  let url;
  try {
    url = new URL(anchor.getAttribute('href'), location.origin);
  } catch {
    return null;
  }
  if (url.origin !== 'https://www.youtube.com') return null;
  const id = url.pathname === '/watch'
    ? url.searchParams.get('v')
    : url.pathname.match(/^\/(?:shorts|live)\/([A-Za-z0-9_-]{11})\/?$/)?.[1];
  return validId.test(id || '') ? id : null;
}

function duration(card) {
  for (const badge of card.querySelectorAll(
    'ytd-thumbnail-overlay-time-status-renderer, .yt-badge-shape__text, .badge-shape-wiz__text, yt-thumbnail-overlay-badge-view-model, #time-status, [class*="BadgeShapeText"]'
  )) {
    const match = badge.textContent.trim().match(/^(?:(\d{1,3}):)?(\d{1,2}):([0-5]\d)$/);
    if (match && (!match[1] || +match[2] < 60)) {
      return Number(match[1] || 0) * 3600 + Number(match[2]) * 60 + Number(match[3]);
    }
  }
  return extraDuration(card);
}

// A watch URL may include list= even for a single selectable video.
function isCollection(card) {
  if (!card) return false;
  // A playlist row has list= because it is a single video in that playlist.
  if (card.matches('ytd-playlist-video-renderer')) return false;
  if (card.matches(collectionSelector) || card.querySelector(collectionSelector)) return true;
  // Legacy rich-grid cards render separate video/playlist thumbnail components.
  // The active playlist thumbnail identifies the enclosing card, including its
  // sibling title link. Ignore inactive thumbnails in ordinary videos.
  const thumbnails = 'ytd-playlist-thumbnail';
  const inactive = '[hidden], [is-hidden], [is-dismissed], [aria-hidden="true"]';
  if ([...(card.matches(thumbnails) ? [card] : card.querySelectorAll(thumbnails))]
      .some(thumb => !thumb.closest(inactive) && thumb.querySelector('a#thumbnail[href]'))) return true;
  let playlistWatch = false;
  const links = card.matches('a[href]') ? [card] : card.querySelectorAll('a[href]');
  for (const link of links) {
    let url;
    try { url = new URL(link.getAttribute('href'), location.origin); } catch { continue; }
    if (url.origin !== location.origin) continue;
    if (url.searchParams.get('start_radio') === '1') return true;
    if (url.pathname === '/playlist' && (link === card || link.closest('h3') || !card.querySelector('h3 a[href*="/watch?"]'))) return true;
    if (url.pathname === '/watch' && url.searchParams.get('list')) playlistWatch = true;
    if (url.searchParams.get('list')?.startsWith('RD') &&
        /^(ミックスリスト|mix\s*[-–])/i.test(card.querySelector('h3')?.textContent.trim() || link.textContent.trim())) return true;
  }
  // Some home lockups lack a collection renderer and open their first lesson
  // via /watch. Require both playlist context and a collection badge, not just
  // list= or words that happen to occur in the video title.
  return playlistWatch && Array.from(card.querySelectorAll(collectionBadge)).some(node =>
    [node.textContent, node.getAttribute('aria-label')].some(label =>
      collectionLabel.test(label?.normalize('NFKC').trim() || '')));
}

function videoCard(box) {
  return box.closest(repairSelector + ', ytd-reel-item-renderer')
    || box.closest(collectionSelector + ', ytm-shorts-lockup-view-model-v2, ytm-shorts-lockup-view-model, yt-lockup-view-model')
    || box.parentElement?.parentElement?.querySelector('yt-lockup-view-model');
}

function excluded(card) {
  return !!card && (isCollection(card) || card.matches(adSelector) ||
    !!card.querySelector(adSelector) ||
    (card.matches(historyLockup) && !!card.parentElement?.closest(collectionSelector + ',' + adSelector)));
}

function extraDuration(card) {
  const iso = card.querySelector('[itemprop="duration"][content], time[datetime^="PT"]');
  const parts = (iso?.getAttribute('content') || iso?.getAttribute('datetime') || '')
    .match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (parts && parts[0] !== 'PT') return (+parts[1] || 0)*3600 + (+parts[2] || 0)*60 + (+parts[3] || 0);
  for (const node of card.querySelectorAll('[aria-label]')) {
    let label = node.getAttribute('aria-label').trim();
    const title = node.textContent.trim();
    if (title && label.startsWith(title)) label = label.slice(title.length).trim();
    if (!label) continue;
    const match = label.match(/^(?:(\d+)\s*(?:時間|hours?)\s*)?(?:(\d+)\s*(?:分|minutes?)\s*)?(?:(\d+)\s*(?:秒|seconds?))?$/i);
    if (match) return (+match[1] || 0)*3600 + (+match[2] || 0)*60 + (+match[3] || 0);
  }
  return null;
}

function cardId(card) {
  if (!card || excluded(card) || card.closest('[hidden], [is-hidden], [is-dismissed]')) return null;
  const id = videoId(card.querySelector('h3 a[href], a#video-title[href]'));
  if (id) return id;
  const ids = new Set(Array.from(card.querySelectorAll('a[href]'), videoId).filter(Boolean));
  return ids.size === 1 ? [...ids][0] : null;
}

function videoInfo(card) {
  const id = cardId(card);
  if (!id) return null;
  const heading = card.querySelector('h3 a[href], a#video-title[href]');
  const titleText = heading?.textContent.trim() || card.querySelector('h3, #video-title')?.textContent.trim() || '';
  const channelLinks = [...card.querySelectorAll('a[href]')].filter(a =>
    a.origin === location.origin && /^\/(?:@|channel\/|user\/|c\/)/.test(a.pathname));
  const link = channelLinks.find(a => a.textContent.trim()) || channelLinks[0];
  const channelPage = /^\/(?:@[^/]+|(?:channel|c|user)\/[^/]+)\/(videos|shorts|streams)\/?$/.test(location.pathname);
  const label = link?.getAttribute('aria-label') || card.querySelector('[aria-label^="チャンネル「"], [aria-label^="Go to channel "]')?.getAttribute('aria-label') || '';
  const channelLabel = label.match(/^チャンネル「(.+?)」に移動/)?.[1] || label.match(/^Go to channel (.+)$/i)?.[1];
  const channel = link?.textContent.trim() || channelLabel || card.querySelector('#channel-name, ytd-channel-name, [itemprop="author"]')?.textContent.trim() || (channelPage ? document.querySelector('ytd-browse:not([hidden]) h1')?.textContent.trim() : '') || '';
  let channelPath = link?.pathname || (channelPage ? location.pathname.replace(/\/(videos|shorts|streams)\/?$/, '') : '');
  try { channelPath = decodeURIComponent(channelPath); } catch {}
  return {id, titleText, title: titleText || id, channel, channelPath, seconds: duration(card)};
}

function selection(bar) {
  const count = (bar.querySelector('#selection')?.textContent || bar.textContent)
    .match(/([0-9,]+)\s*\/\s*[0-9,]+/);
  const expected = count ? Number(count[1].replaceAll(',', '')) : null;
  const boxes = [...document.querySelectorAll(checkedSelector)]
    .filter(box => !box.closest('ytd-browse[hidden]'));
  if (expected !== boxes.length) return {error:'選択件数が一致しません。選択を確認してください。'};
  const cards = boxes.map(videoCard);
  if (cards.some(excluded)) return {error:'再生リスト・ミックスリスト・広告が含まれています。対象外のチェックを外してください。'};
  const videos = cards.map(videoInfo);
  const missing = videos.filter(video => !video).length;
  if (missing) return {error:expected + '件中' + missing + '件のリンクを取得できません。'};
  return {videos};
}

// Check on every action because navigating within YouTube can reuse the page.
function isVideoGrid(pathname) {
  if (pathname === '/' || /^\/(?:results|feed\/(?:subscriptions|history|trending))\/?$/.test(pathname)) return true;
  return /^\/(?:@[^/]+|(?:channel|c|user)\/[^/]+)(?:\/(?:videos|shorts|streams|featured))?\/?$/.test(pathname);
}

function repairCards(roots) {
  const history = isHistoryPage();
  const page = '.ytd-page-manager[role="main"]:not([hidden])' +
    (history ? ', ' + historyBrowse + ':not([hidden])' : '');
  // Scan the subtree by local tag, then resolve full ancestors in repairCard.
  // Mutation roots can be nested arbitrarily deep inside the history browse.
  const selector = repairSelector + (history ? ', yt-lockup-view-model' : '');
  const candidates = new Set();
  for (const root of roots || document.querySelectorAll(page)) {
    if (!root.isConnected) continue;
    const parent = repairCard(root);
    if (parent) candidates.add(parent);
    for (const child of root.querySelectorAll(selector)) {
      const card = repairCard(child);
      if (card) candidates.add(card);
    }
  }
  return Array.from(candidates).filter(card => {
    if (!card.closest(page) || card.closest('[hidden], [is-dismissed], [is-hidden], [style-type="playlist-video-renderer-style-recommended-video"]')) return false;
    const standaloneHistory = card.matches(historyLockup) && !card.matches(repairSelector);
    if (standaloneHistory && card.closest('[aria-hidden="true"]')) return false;
    const link = card.querySelector('a[href*="/watch?"], a[href*="/shorts/"], a[href*="/live/"]');
    return !!link && repairCard(link) === card;
  });
}

function enabledBar() {
  const bar = document.querySelector(barSelector);
  if (!bar || bar.hidden) return null;
  // Multiselect 4.0 keeps its mode stylesheet in the document after exiting.
  const mode = document.getElementById('msfy-' + bar.id.slice('msfy-bar-'.length) + '-mode');
  return mode?.sheet?.disabled ? null : bar;
}

function selecting() {
  return !!enabledBar()?.getClientRects().length;
}

function filterPage() {
  return isVideoGrid(location.pathname) || location.pathname === '/playlist';
}

export {
  barSelector, menuSelector, boxSelector, togglePrefix, toggleSelector,
  gridVideos, playlists, compactPlaylists, collectionSelector, adSelector, repairSelector, repairCard,
  checked, repairCards, selection, videoInfo, isVideoGrid, filterPage,
  enabledBar, selecting, videoCard, excluded, isCollection, videoId, cardId
};
