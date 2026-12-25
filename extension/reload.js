import { maxPattern, maxTexts, fitsSearch } from './regex-limits.js';

// A new install gets one extension-local guide. Upgrades, reloads and browser
// restarts never interrupt existing users. This event does not read any tabs.
let installGuideStarted = false;
chrome.runtime.onInstalled?.addListener(details => {
  if (details.reason !== 'install' || installGuideStarted) return;
  installGuideStarted = true;
  void chrome.storage.local.get(['enabled', 'startGuideShown']).then(async state => {
    if (state.enabled === true || state.startGuideShown === true) return;
    await chrome.storage.local.set({startGuideShown:true});
    await chrome.tabs.create({url:chrome.runtime.getURL('panel.html#start')});
  }).catch(() => {}); // The same disclosure remains available from the popup.
});

let enabledRevision = 0;
let restoreRevision = 0;
chrome.storage?.onChanged?.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.enabled) enabledRevision++;
  if (changes.enabled || changes.restore) restoreRevision++;
});

// Fail closed. Check again when a queued operation is about to read or store data.
async function dataEnabled(requireRestore = false) {
  try {
    const {enabled, restore} = await chrome.storage.local.get({enabled:false, restore:false});
    return enabled === true && (!requireRestore || restore === true);
  } catch { return false; }
}

// Tab-scoped, memory-only snapshots. Serialize writes with the next document's
// read so that a reload immediately following a click cannot read stale state.
if (chrome.storage?.session) {
  const store = chrome.storage.session;
  // Quota is shared across tabs. Serialize cleanup with writes so an
  // expiration pass cannot overwrite a newer snapshot from another tab.
  let queue = Promise.resolve();
  function enqueue(tab, task) {
    const job = queue.then(() => task('selection:' + tab));
    queue = job.then(() => {}, () => {});
    return job;
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !['enabled','restore'].some(key => changes[key] && changes[key].newValue !== true)) return;
    void enqueue(0, () => store.clear()).catch(() => {});
  });
  const fresh = (entry, now) => now - entry.time < 2 * 60 * 60 * 1000;
  async function put(key, pages, active) {
    if (!active()) throw Error('selection storage disabled');
    if (pages.length) await store.set({[key]:pages});
    else await store.remove(key);
  }
  async function cleanup(now, current, allowed) {
    const all = await store.get(null);
    if (!allowed()) throw Error('selection storage disabled');
    for (const [key, entries] of Object.entries(all)) {
      if (key === current || !/^selection:\d+$/.test(key) || !Array.isArray(entries)) continue;
      const active = entries.filter(entry => fresh(entry, now));
      if (active.length !== entries.length) await put(key, active, allowed);
    }
  }
  async function persist(key, pages, now, previous, active) {
    // Chrome accounts for in-memory size, not JSON length. Let the actual
    // storage operation decide what fits. Only retry quota failures.
    try {
      await put(key, pages, active);
      return {ok:true};
    } catch (error) {
      if (!/quota|bytes limit/i.test(error.message) || !pages.length) throw error;
    }
    await cleanup(now, key, active);
    for (let count = pages.length; count > 0; count--) {
      try {
        await put(key, pages.slice(0,count), active);
        return {ok:true,evicted:pages.length-count};
      } catch (error) {
        if (!/quota|bytes limit/i.test(error.message)) throw error;
      }
    }
    // Never restore an obsolete selection as if the last write succeeded.
    // Keep unrelated lists intact if even the new snapshot alone won't fit.
    try { await put(key,previous,active); }
    catch { return {error:'capacity',cleanupFailed:true}; }
    return {error:'capacity'};
  }
  chrome.tabs.onRemoved.addListener(tab => {
    void enqueue(tab, key => store.remove(key)).catch(() => {});
  });
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (msg?.type !== 'selection-v1' || sender.id !== chrome.runtime.id ||
        sender.origin !== 'https://www.youtube.com' || sender.frameId !== 0 ||
        !Number.isInteger(sender.tab?.id) || typeof msg.page !== 'string' || !msg.page.startsWith('/')) return false;
    if (msg.ids !== undefined && (!Array.isArray(msg.ids) ||
        !msg.ids.every(id => typeof id === 'string' && /^[\w-]{11}:\d+$/.test(id)))) return false;
    const revision = restoreRevision;
    const active = () => revision === restoreRevision;
    const allowed = async () => active() && await dataEnabled(true) && active();
    enqueue(sender.tab.id, async key => {
      if (!await allowed()) return {error:'disabled'};
      const now = Date.now();
      const saved = (await store.get(key))[key] || [];
      if (!await allowed()) return {error:'disabled'};
      const pages = saved.filter(entry => fresh(entry, now));
      if (msg.ids === undefined) {
        if (pages.length !== saved.length) await put(key,pages,active);
        return {ids:pages.find(entry => entry.page === msg.page)?.ids || []};
      }
      const next = pages.filter(entry => entry.page !== msg.page);
      const snapshots = msg.ids.length ? [{page:msg.page, ids:msg.ids, time:now}, ...next] : next;
      return persist(key,snapshots.slice(0,10),now,next,active);
    }).then(result => reply(active() ? result : {error:'disabled'}),
      () => reply(active() ? {error:true} : {error:'disabled'}));
    return true;
  });
}

if (chrome.action?.openPopup) {
  chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
    if (msg?.type !== 'ytcopy-settings' || sender.id !== chrome.runtime.id ||
        sender.frameId !== 0 || sender.origin !== 'https://www.youtube.com') return false;
    dataEnabled().then(enabled => enabled ? chrome.action.openPopup() : Promise.reject()).then(()=>reply(true),()=>reply(false));
    return true;
  });
}

// Host the dedicated regex worker on the extension origin. The YouTube
// document can disallow blob workers. No page resources are exposed.
if (chrome.offscreen) {
  let creating;
  async function ensureSearch() {
    const url = chrome.runtime.getURL('search.html');
    const contexts = await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT'],documentUrls:[url]});
    if (!contexts.length) await chrome.offscreen.createDocument({
      url, reasons:['WORKERS'], justification:'動画タイトルとチャンネル名の正規表現検索を分離し、時間切れで停止します。'
    });
  }
  // The idle timer can close the document between discovery and dispatch.
  // Only retry failed delivery, never a worker result (including timeout).
  async function dispatchSearch({pattern,sensitive,texts}) {
    const request = {type:'regex-worker',pattern,sensitive,texts};
    const revision = enabledRevision;
    const allowed = async () => revision === enabledRevision && await dataEnabled() && revision === enabledRevision;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!await allowed()) return {error:'disabled'};
      creating ??= ensureSearch().finally(()=>{creating=null;});
      await creating;
      if (!await allowed()) return {error:'disabled'};
      let result;
      try { result = await chrome.runtime.sendMessage(request); }
      catch (error) { if (attempt) throw error; }
      if (revision !== enabledRevision) return {error:'disabled'};
      if (result != null) return result;
      if (!attempt) await new Promise(resolve=>setTimeout(resolve,50));
    }
    return {error:'worker'};
  }
  chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
    if (msg?.type !== 'regex-search' || sender.id !== chrome.runtime.id ||
        sender.frameId !== 0 || sender.origin !== 'https://www.youtube.com' ||
        !Number.isInteger(sender.tab?.id) || typeof msg.pattern !== 'string' ||
        !msg.pattern || msg.pattern.length > maxPattern || typeof msg.sensitive !== 'boolean' ||
        !Array.isArray(msg.texts)) return false;
    if (msg.texts.length > maxTexts) {
      reply({error:'limit'});
      return false;
    }
    if (!msg.texts.every(text=>typeof text === 'string')) return false;
    if (!fitsSearch(msg.texts)) {
      reply({error:'limit'});
      return false;
    }
    dispatchSearch(msg).then(reply,()=>reply({error:'worker'}));
    return true;
  });
}
