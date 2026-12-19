'use strict';
// Offscreen extension document. A slow match must not block the tab or
// the service worker that records selections. Limit parallel work.
let running = 0, idle;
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
    clearTimeout(timer);
    worker?.terminate();
    if (!--running) idle = setTimeout(()=>window.close(),30000);
    reply(result);
  }
  try {
    worker = new Worker('regex.js');
    worker.onmessage = ({data})=>finish({data});
    worker.onerror = worker.onmessageerror = ()=>finish({error:'worker'});
    timer = setTimeout(()=>finish({error:'timeout'}),1000);
    worker.postMessage(msg);
  } catch { finish({error:'worker'}); }
  return true;
});
