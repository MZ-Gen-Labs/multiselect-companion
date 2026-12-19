import { maxPattern, maxTexts, fitsSearch } from './regex-limits.js';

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
  const fresh = (entry, now) => now - entry.time < 2 * 60 * 60 * 1000;
  async function put(key, pages) {
    if (pages.length) await store.set({[key]:pages});
    else await store.remove(key);
  }
  async function cleanup(now, current) {
    const all = await store.get(null);
    for (const [key, entries] of Object.entries(all)) {
      if (key === current || !/^selection:\d+$/.test(key) || !Array.isArray(entries)) continue;
      const active = entries.filter(entry => fresh(entry, now));
      if (active.length !== entries.length) await put(key, active);
    }
  }
  async function persist(key, pages, now, previous) {
    // Chrome accounts for in-memory size, not JSON length. Let the actual
    // storage operation decide what fits. Only retry quota failures.
    try {
      await put(key, pages);
      return {ok:true};
    } catch (error) {
      if (!/quota|bytes limit/i.test(error.message) || !pages.length) throw error;
    }
    await cleanup(now, key);
    for (let count = pages.length; count > 0; count--) {
      try {
        await put(key, pages.slice(0,count));
        return {ok:true,evicted:pages.length-count};
      } catch (error) {
        if (!/quota|bytes limit/i.test(error.message)) throw error;
      }
    }
    // Never restore an obsolete selection as if the last write succeeded.
    // Keep unrelated lists intact if even the new snapshot alone won't fit.
    try { await put(key,previous); }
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
    enqueue(sender.tab.id, async key => {
      const now = Date.now();
      const saved = (await store.get(key))[key] || [];
      const pages = saved.filter(entry => fresh(entry, now));
      if (msg.ids === undefined) {
        if (pages.length !== saved.length) await put(key,pages);
        return {ids:pages.find(entry => entry.page === msg.page)?.ids || []};
      }
      const next = pages.filter(entry => entry.page !== msg.page);
      const snapshots = msg.ids.length ? [{page:msg.page, ids:msg.ids, time:now}, ...next] : next;
      return persist(key,snapshots.slice(0,10),now,next);
    }).then(reply, () => reply({error:true}));
    return true;
  });
}

if (chrome.action?.openPopup) {
  chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
    if (msg?.type !== 'ytcopy-settings' || sender.id !== chrome.runtime.id ||
        sender.frameId !== 0 || sender.origin !== 'https://www.youtube.com') return false;
    chrome.action.openPopup().then(()=>reply(true),()=>reply(false));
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
    for (let attempt = 0; attempt < 2; attempt++) {
      creating ??= ensureSearch().finally(()=>{creating=null;});
      await creating;
      let result;
      try { result = await chrome.runtime.sendMessage(request); }
      catch (error) { if (attempt) throw error; }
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
