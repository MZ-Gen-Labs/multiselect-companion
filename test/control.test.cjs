const test = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const {script}=require('../tools/bundle.cjs');
const read = name => require('node:fs').readFileSync('extension/'+name,'utf8');
const runtime = {id:'helper',getManifest:()=>({version:'2.0.0',version_name:'2.0.0+test'})};
const card = (attr='',inner='') => '<ytd-rich-item-renderer '+attr+'><a href="/watch?v=abcdefghijk">video</a>'+inner+'</ytd-rich-item-renderer>';
test('repair skips existing, hidden and mix cards, handles settings and selection mismatch',async t=>{
  const {window:w} = new JSDOM('<button id="msfy-toggle-bar-button-x"></button><div id="msfy-bar-x"><div id="content"><span id="selection">1 / 2</span></div></div><main role="main" class="ytd-page-manager">'+card()+card('','<input id="msfy-video-checkbox" aria-checked="true">')+card('hidden')+card('','<yt-collection-thumbnail-view-model></yt-collection-thumbnail-view-model>')+'</main>',{url:'https://www.youtube.com/',runScripts:'outside-only'});
  t.after(()=>w.close());
  let change,receive;
  w.chrome = {runtime:{...runtime,onMessage:{addListener:f=>receive=f}},storage:{local:{get:async d=>({...d,repair:false})},onChanged:{addListener:f=>change=f}}};
  w.customElements.define('msfy-wrapper-x',class extends w.HTMLElement {
    connectedCallback(){this.innerHTML='<input id="msfy-video-checkbox">';}
  });
  const doc=w.document;
  doc.querySelector('#msfy-bar-x').getClientRects=()=>[{}];
  w.eval(script('control.js'));
  doc.documentElement.setAttribute('data-ytcopy-repair','');
  const check=()=>new Promise(reply=>receive({type:'ytcopy-diagnose'},{id:runtime.id},reply));
  assert.equal((await check()).missing,1);
  change({repair:{newValue:true}},'local');
  const d=await check();
  assert.equal(d.added,1);
  assert.equal(d.eligible,2);
  assert.equal(d.selected,1);
  assert.equal(doc.querySelectorAll('msfy-wrapper-x').length,1);
  assert.equal((await check()).duplicates,0);
  change({repair:{newValue:false}},'local');
  doc.querySelector('main').insertAdjacentHTML('beforeend',card());
  doc.querySelector('#selection').textContent='2 / 3';
  const off=await check();
  assert.equal(off.missing,1);
  assert.equal(off.added,1);
  assert.match(off.error,/一致/);
  assert.ok(doc.querySelector('[aria-checked="true"]'));
});
test('panel reports diagnosis, persists copy format and resets defaults',async t=>{
  const {window:w}=new JSDOM(read('panel.html'),{runScripts:'outside-only'});
  t.after(()=>w.close());
  const settings={shortcut:false};
  w.chrome={runtime,storage:{local:{get:async d=>({...d,...settings}),set:async v=>Object.assign(settings,v)}},
    tabs:{query:async()=>[{id:4}],sendMessage:async()=>({version:'2.0.0+test',active:true,engine:true,eligible:2,missing:1})}};
  w.eval(script('panel.js'));
  await new Promise(r=>setImmediate(r));
  const el=id=>w.document.getElementById(id);
  assert.match(el('detail').textContent,/補完設定/);
  assert.equal(el('shortcut').checked,false);
  el('format').value='url';
  el('format').dispatchEvent(new w.Event('change',{bubbles:true}));
  assert.equal(settings.format,'url');
  el('reset').click();
  assert.equal(settings.format,'json');
  assert.equal(settings.shortcut,true);
  await new Promise(r=>setImmediate(r));
});
test('active repair scans only appended cards and resumes after a hidden bar',async t=>{
  const {window:w}=new JSDOM('<html data-ytcopy-repair><body><button id="msfy-toggle-bar-button-x"></button><div id="msfy-bar-x"></div><main role="main" class="ytd-page-manager">'+card()+'</main>',{url:'https://www.youtube.com/',runScripts:'outside-only'});
  t.after(()=>w.close());
  const doc=w.document, grid=doc.querySelector('main'),bar=doc.querySelector('#msfy-bar-x');
  bar.getClientRects=()=>bar.hidden?[]:[{}];
  w.customElements.define('msfy-wrapper-x',class extends w.HTMLElement {});
  const counts=[];
  w.counts=counts;
  w.eval(script(null,`
    import {repairCards} from './selection.js';
    import {startRepair} from './repair.js';
    startRepair(roots=>{
      const cards=repairCards(roots);
      window.counts.push(cards.length);
      return cards;
    });
  `));
  const settle=()=>new Promise(resolve=>setTimeout(resolve,270));
  await settle();
  grid.insertAdjacentHTML('beforeend',card());
  await settle();
  assert.deepEqual(counts,[1,1]);
  bar.hidden=true;await settle();
  grid.insertAdjacentHTML('beforeend',card());await settle();
  assert.equal(grid.querySelectorAll('msfy-wrapper-x').length,2);
  bar.hidden=false;await settle();
  assert.equal(grid.querySelectorAll('msfy-wrapper-x').length,3);
  assert.deepEqual(counts,[1,1,3]);
});

test('bundled toolbar follows saved format and live changes without duplicating controls',async t=>{
  const {window:w}=new JSDOM('<div id="msfy-bar-x"><div id="content"><span id="selection">1 / 1</span></div></div>'+card('','<input id="msfy-video-checkbox" aria-checked="true">'),{url:'https://www.youtube.com/',runScripts:'outside-only'});
  t.after(()=>w.close());
  const {capture,modal}=require('./modal.cjs');
  capture(w);
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;this.onclose();};
  let change;
  w.chrome={runtime:{...runtime,onMessage:{addListener(){}},sendMessage:async()=>({ids:[]})},
    storage:{local:{get:async defaults=>({...defaults,format:'markdown'})},onChanged:{addListener:fn=>change=fn}}};
  w.eval(script('content.js'));
  await new Promise(r=>setImmediate(r));
  const d=w.document;
  function checkFormat(expected){
    const buttons=d.querySelectorAll('[data-ytcopy-preview]');
    assert.equal(buttons.length,1);
    assert.equal(d.querySelectorAll('[data-ytcopy-settings]').length,1);
    buttons[0].onclick({isTrusted:true});
    const dialog=modal(d).querySelector('dialog');
    assert.equal(dialog.querySelector('select').value,expected);
    dialog.close();
  }
  checkFormat('markdown');
  change({format:{newValue:'url'}},'local');
  w.dispatchEvent(new w.Event('yt-navigate-finish'));
  checkFormat('url');
  change({format:{newValue:'invalid'}},'local');
  checkFormat('json');
  assert.equal(w.__ytMultiSelection160,undefined);
});

test('repair ignores bar movement, keeps pending cards and handles CSS visibility and replacement',async t=>{
  const {window:w}=new JSDOM('<button id="msfy-toggle-bar-button-x"></button><div id="msfy-bar-x"></div><main></main>',{url:'https://www.youtube.com/',runScripts:'outside-only'});
  t.after(()=>w.close());
  const d=w.document, bar=d.querySelector('div'), grid=d.querySelector('main');
  w.Element.prototype.getClientRects=function(){return this.style.display==='none'?[]:[{}];};
  const passes=[];
  w.scan=roots=>{passes.push(roots?Array.from(roots):'full');return [];};
  let run;
  w.setTimeout=fn=>{run=fn;return 1;};
  const flush=async()=>{await Promise.resolve();const fn=run;run=null;fn?.();};
  w.eval(script(null,"import {startRepair} from './repair.js'; startRepair(window.scan);"));
  await flush();
  bar.style.top='3px';bar.className='pinned';await flush();
  assert.deepEqual(passes,['full']);
  grid.insertAdjacentHTML('beforeend',card());bar.style.top='4px';await flush();
  assert.deepEqual(passes[1],[grid.firstChild]);
  bar.style.display='none';await flush();
  bar.style.display='block';await flush();
  bar.replaceWith(bar.cloneNode(true));await flush();
  assert.deepEqual(passes.slice(2),['full','full']);
});
