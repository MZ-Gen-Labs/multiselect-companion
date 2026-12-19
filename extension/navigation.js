import {
  barSelector, boxSelector, gridVideos, playlists, collectionSelector, adSelector,
  isVideoGrid, enabledBar, isCollection
} from './selection.js';
import { prefs } from './settings.js';

const listSelector = [
  'ytd-rich-grid-renderer', 'ytd-rich-item-renderer', 'ytd-rich-shelf-renderer',
  'ytd-section-list-renderer', 'ytd-grid-renderer', 'ytd-shelf-renderer',
  'ytd-horizontal-list-renderer', 'ytd-item-section-renderer', 'grid-shelf-view-model'
].join(',');
const cardSelector = [
  'ytd-rich-item-renderer', gridVideos,
  'yt-lockup-view-model', 'ytm-shorts-lockup-view-model-v2', 'ytd-reel-item-renderer',
  playlists,
  'ytd-channel-renderer', 'ytd-post-renderer', 'ytd-backstage-post-renderer',
  adSelector
].join(',');

const playlistCards = [collectionSelector, 'yt-lockup-view-model', gridVideos].join(',');
const navigationTargets = ['a[href]', listSelector, cardSelector, collectionSelector].join(',');
const menuControl = [
  'ytd-menu-renderer', 'yt-menu-renderer', '[aria-haspopup="menu"]', '[role="menu"]',
  'ytd-popup-container', 'tp-yt-iron-dropdown', '[aria-label="その他の操作"]',
  '[aria-label="More actions"]', '.ytLockupMetadataViewModelMenuButton'
].join(',');

function playlistTarget(target) {
  if (target.closest('ytd-guide-renderer, ytd-mini-guide-renderer, ytd-masthead, ytd-miniplayer')) return false;
  const lockup = target.closest(playlistCards);
  const item = target.closest('ytd-rich-item-renderer');
  return isCollection(target.closest('a[href]')) || isCollection(lockup) ||
    (item !== lockup && isCollection(item));
}

// Read layout only for actions we would intercept. Never reuse a stale
// visibility result across events or selection mode changes.
function intercept(event, bar) {
  if (!bar.getClientRects().length) return false;
  event.preventDefault();
  event.stopImmediatePropagation();
  return true;
}

function guardNavigation(event) {
  if (!prefs.enabled || prefs.protect === false) return;
  const pathName = location.pathname;
  if (!isVideoGrid(pathName) && !pathName.endsWith('/playlists')) return;
  const source = event.type === 'tap' ? event.detail?.sourceEvent : event;
  if (!source?.isTrusted || (source.button != null && source.button !== 0)) return;
  if (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') return;
  const target = event.target;
  if (!target.closest || target.closest(menuControl) || target.closest(barSelector)) return;
  if (!target.closest(navigationTargets)) return;
  const bar = enabledBar();
  if (!bar) return;
  const modified = source.metaKey || source.ctrlKey;
  // A mix, playlist or course can look like a video with its own play button.
  // Stop its gesture before YouTube or the selection overlay processes the press.
  if (!modified && (event.type !== 'keydown' || event.key !== ' ' || target.closest('button, [role="button"]')) &&
      playlistTarget(target)) {
    intercept(event, bar);
    return;
  }
  if (!['click', 'tap', 'keydown'].includes(event.type) || !target.closest(listSelector)) return;

  // Keep the native selection overlay (including its index) and menu controls intact.
  const path = event.composedPath();
  const wrapper = path.find(node => node.localName?.startsWith('msfy-wrapper-'));
  if (modified) {
    // The selection overlay covers the anchor, so a modified click may never reach it.
    if (!wrapper || event.type === 'keydown') return;
    const card = wrapper.parentElement;
    const anchor = card?.querySelector('h3 a[href], a[href^="/watch?"], a[href^="/shorts/"], a[href^="/playlist?"]');
    if (!anchor || anchor.origin !== location.origin) return;
    if (intercept(event, bar) && event.type === 'click') window.open(anchor.href, '_blank', 'noopener');
    return;
  }
  if (wrapper) return;
  if (target.closest([
    boxSelector, '#msfy-video-index', '[role="checkbox"]',
    'input', 'textarea', '[contenteditable="true"]'
  ].join(','))) return;

  const link = target.closest('a[href], [role="link"], yt-attributed-string a, ytd-button-renderer:has(a[href])');
  if (event.type === 'keydown' && event.key === ' ' && !target.closest('button, [role="button"]')) return;
  if (!link) {
    if (target.closest('button, [role="button"], yt-icon-button, ytd-toggle-button-renderer')) return;
    if (!target.closest(cardSelector)) return;
  }
  intercept(event, bar);
}

// YouTube also dispatches Polymer tap events before some click handlers.
for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'tap', 'keydown']) {
  window.addEventListener(type, guardNavigation, true);
}
