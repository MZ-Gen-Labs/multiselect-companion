export const defaults = Object.freeze({
  enabled:false, repair:true, protect:true, restore:false, shortcut:true, format:'json'
});

export const copyFormats = Object.freeze({
  json:'動画ID（JSON）', ids:'動画ID（1行ずつ）', url:'URL',
  title:'タイトル＋URL', markdown:'Markdown'
});

// Consumers keep this reference when chrome.storage sends changes.
export const prefs = {...defaults};
export const preferenceChanges = new EventTarget();

export function updateSettings(values) {
  const next = settings(values);
  const changed = Object.keys(defaults).filter(key => prefs[key] !== next[key]);
  Object.assign(prefs, next);
  for (const key of changed) preferenceChanges.dispatchEvent(new Event(key));
}

export function settings(values = {}) {
  const next = {...defaults};
  for (const key of Object.keys(next)) {
    const value = values[key];
    if (typeof value !== typeof defaults[key]) continue;
    if (key === 'format' && !Object.hasOwn(copyFormats,value)) continue;
    next[key] = value;
  }
  return next;
}
