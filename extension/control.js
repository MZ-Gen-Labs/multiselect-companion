import { defaults, prefs, updateSettings, preferenceChanges } from './settings.js';
import { toggleSelector, barSelector, boxSelector, cardId, videoCard, repairCards, excluded, selection } from './selection.js';
import { startRepair } from './repair.js';

// Delay automatic edits until the saved preferences are known.
prefs.repair = prefs.restore = false;
const repairEngine = startRepair();
preferenceChanges.addEventListener('repair', repairEngine.refresh);
chrome.storage.local.get(defaults).then(updateSettings,()=>updateSettings(defaults));
chrome.storage.onChanged.addListener((changes,area)=>{
  if (area !== 'local') return;
  const next = {...prefs};
  for (const key of Object.keys(defaults)) if (changes[key]) next[key] = changes[key].newValue ?? defaults[key];
  updateSettings(next);
});

function diagnose() {
  const bar = document.querySelector(barSelector);
  const active = !!bar?.getClientRects().length;
  const cards = new Set(repairCards());
  for (const box of document.querySelectorAll(boxSelector)) {
    const card = videoCard(box);
    if (card && !card.closest('[hidden],[is-hidden],[is-dismissed]')) cards.add(card);
  }
  let eligible=0, missing=0, duplicates=0, added=0, unresolved=0;
  for (const card of cards) {
    if (excluded(card)) continue;
    const boxes = card.querySelectorAll(boxSelector);
    if (!cardId(card)) { if (boxes.length) unresolved++; continue; }
    eligible++;
    if (!boxes.length) missing++;
    if (boxes.length > 1) duplicates++;
    if (card.querySelector('[data-ytcopy-added] ' + boxSelector)) added++;
  }
  const result = active ? selection(bar) : {};
  return {
    version:chrome.runtime.getManifest().version_name,
    engine:repairEngine.ready,
    base:!!document.querySelector(toggleSelector), active,
    eligible, missing, added, duplicates, unresolved,
    selected:result.videos?.length, error:result.error
  };
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || msg?.type !== 'ytcopy-diagnose') return false;
  repairEngine.refresh();
  setTimeout(()=>reply(diagnose()),350);
  return true;
});
