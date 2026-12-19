'use strict';
// Offscreen extension document. A slow match must not block the tab or
// the service worker that records selections. Limit parallel work.
let running = 0, idle;
const inProgress = new Set();
chrome.storage?.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.enabled && changes.enabled.newValue !== true) {
    for (const finish of inProgress) finish({error:'disabled'});
  }
});
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if (msg?.type !== 'regex-worker' || sender.id !== chrome.runtime.id || sender.tab) return false;
  if (running >= 4) {
    reply({error:'busy'});
    return false;
  }
  clearTimeout(idle);
  running++;
  let worker, timer, done = false;
  function finish(result) {
    if (done) return;
    done = true;
    inProgress.delete(finish);
    clearTimeout(timer);
    worker?.terminate();
    if (!--running) idle = setTimeout(()=>window.close(),30000);
    reply(result);
  }
  inProgress.add(finish);
  try {
    worker = new Worker('regex.js');
    worker.onmessage = ({data})=>finish({data});
    worker.onerror = worker.onmessageerror = ()=>finish({error:'worker'});
    timer = setTimeout(()=>finish({error:'timeout'}),1000);
    worker.postMessage(msg);
  } catch { finish({error:'worker'}); }
  return true;
});
