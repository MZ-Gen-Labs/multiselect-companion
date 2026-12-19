// Keep settings in the isolated world. Chrome upgrades connected custom
// elements using the page's registry, even when created by this script.
import { togglePrefix, toggleSelector, boxSelector, barSelector, cardId, repairCards, repairSelector } from './selection.js';
import { prefs } from './settings.js';

export function startRepair(findCards = repairCards) {
  let ready = false;
  const pending = new Set();
  let timer, activeBar, full = false, stopped = false, barState, pageState;
  const listeners = new AbortController();
  function schedule() {
    if (!stopped && !timer) timer = setTimeout(repair, 180);
  }
  function refresh() {
    full = true;
    pending.clear();
    schedule();
  }
  // Watch list changes only while the selection bar is active. A batch
  // retains roots until the next pass, not every card on the page.
  const changes = new MutationObserver(records => {
    if (full) return;
    for (const r of records) {
      if (r.type === 'attributes') {
        if (r.attributeName === 'href' && !r.target.closest(repairSelector)) continue;
        pending.add(r.target);
      } else {
        // View counts and other text replacements cannot add cards or remove wrappers.
        if (r.addedNodes.length === 1 && r.addedNodes[0].nodeType === 3 &&
            r.removedNodes.length === 1 && r.removedNodes[0].nodeType === 3) continue;
        for (const n of r.addedNodes) {
          if (n.nodeType === 1 && !n.hasAttribute('data-ytcopy-added')) pending.add(n);
        }
        for (const n of r.removedNodes) {
          if (n.localName?.startsWith('msfy-wrapper-')) {
            pending.add(r.target);
            break;
          }
        }
      }
    }
    if (pending.size > 500) refresh();
    else if (pending.size) schedule();
  });
  function repair() {
    timer = null;
    if (stopped) return;
    // Coalesce style updates with grid changes. Only a newly visible or
    // replaced bar needs a full pass, unless explicitly refreshed.
    const bar = document.querySelector(barSelector);
    if (!prefs.repair || !bar || bar.hidden || !bar.getClientRects().length) {
      activeBar = null;
      full = false;
      pending.clear();
      changes.disconnect();
      return;
    }
    if (!full && bar === activeBar && !pending.size) return;
    const roots = full || bar !== activeBar ? undefined : pending;
    full = false;
    activeBar = bar;
    changes.observe(document.body, {childList:true, subtree:true, attributeFilter:['href','hidden','is-hidden','is-dismissed']});
    const id = /^msfy-bar-([a-z0-9]+)$/i.exec(bar.id)?.[1];
    if (!id || !document.getElementById(togglePrefix + id)) {
      activeBar = null;
      pending.clear();
      return;
    }
    const tag = 'msfy-wrapper-' + id;
    const cards = findCards(roots);
    pending.clear();
    for (const card of cards) {
      if (card.querySelector(tag + ', ' + boxSelector) || !cardId(card)) continue;
      const wrapper = document.createElement(tag);
      wrapper.dataset.ytcopyAdded = '1';
      card.append(wrapper);
    }
  }
  function start() {
    ready = true;
    if (stopped) return;
    barState = new MutationObserver(schedule);
    function trackBar() {
      barState.disconnect();
      const bar = document.querySelector(barSelector);
      if (bar) barState.observe(bar,{attributeFilter:['hidden','style','class']});
      refresh();
    }
    pageState = new MutationObserver(records => {
      for (const r of records) {
        for (const n of r.addedNodes) if (n.matches?.(barSelector)) return trackBar();
        for (const n of r.removedNodes) if (n.matches?.(barSelector)) return trackBar();
      }
    });
    pageState.observe(document.body,{childList:true});
    document.addEventListener('yt-navigate-finish', refresh, {signal:listeners.signal});
    document.addEventListener('click', e=>{
      if (e.target.closest?.(toggleSelector)) refresh();
    },{capture:true,signal:listeners.signal});
    trackBar();
  }
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start, {once:true,signal:listeners.signal});
  function stop() {
    stopped = true;
    listeners.abort();
    clearTimeout(timer);
    pending.clear();
    changes.disconnect();
    barState?.disconnect();
    pageState?.disconnect();
    for (const wrapper of document.querySelectorAll('[data-ytcopy-added]')) wrapper.remove();
  }
  return {refresh, stop, get ready() { return ready; }};
}
