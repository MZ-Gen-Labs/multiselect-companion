const {capture,modal,manual}=require('./modal.cjs');
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const source = require('../tools/bundle.cjs').script(null, "import './actions.js'; import {updateSettings} from './settings.js'; updateSettings({enabled:true,restore:true});");

function setup(t) {
  const {window:w}=new JSDOM(`
    <ytd-rich-item-renderer>
      <h3><a href="/watch?v=abcdefghijk">&lt;script&gt;&amp;音楽</a></h3>
      <a href="/@test">投稿者</a><span class="yt-badge-shape__text">25:04:08</span>
      <div id="msfy-video-checkbox" checked></div>
    </ytd-rich-item-renderer>
    <ytm-shorts-lockup-view-model-v2>
      <a href="/shorts/12345678901"></a><h3>短編</h3>
      <div id="msfy-video-checkbox" aria-checked="true"></div>
    </ytm-shorts-lockup-view-model-v2>
    <div id="msfy-bar-abc"><div id="content"><button id="menu"></button></div><span id="selection">2 / 2</span>
      <tp-yt-paper-tooltip for="selection"><div id="tooltip"></div></tp-yt-paper-tooltip>
      <div id="msfy-action-menu" class="msfy-bar-menu"><div class="msfy-popup-menu-item">
        <div id="msfy-download-selection">選択をエクスポート</div>
      </div></div>
    </div>`,{url:'https://www.youtube.com/',runScripts:'outside-only'});
  t.after(()=>w.close());
  capture(w);
  const get=id=>w.document.getElementById(id);
  const callbacks={};
  const listen=w.addEventListener.bind(w);
  w.addEventListener=(name,fn,capture)=>{callbacks[fn.name]=fn;listen(name,fn,capture);};
  const result={w,get,callbacks};
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;this.onclose();};
  w.URL.createObjectURL=file=>{result.file=file;return 'blob:mock';};
  w.HTMLAnchorElement.prototype.click=function(){result.name=this.download;};
  Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async s=>{result.text=s;}}});
  get('msfy-download-selection').getClientRects=get('msfy-bar-abc').getClientRects=()=>[{}];
  w.eval(source);
  result.action=()=>callbacks.onAction({target:get('msfy-download-selection'),type:'click',button:0,isTrusted:true,preventDefault(){},stopImmediatePropagation(){}});
  return result;
}

for(const [index,ext] of ['json','txt','html'].entries()) test('選択出力 '+ext,async t=>{
  const ctx=setup(t);
  ctx.action();
  const button=modal(ctx.w.document).querySelectorAll('dialog button')[index];
  button.onclick({isTrusted:true});
  assert.equal(ctx.name,'msfy_selection_2.'+ext);
  const text=await ctx.file.text();
  if(ext==='json') assert.deepEqual(JSON.parse(text),['abcdefghijk','12345678901']);
  if(ext==='txt') assert.equal(text,'abcdefghijk\n12345678901');
  if(ext==='html'){
    const doc=new JSDOM(text).window.document;
    assert.equal(doc.querySelectorAll('a').length,2);
    assert.equal(doc.querySelectorAll('script').length,0);
    assert.match(doc.body.textContent,/<script>&音楽投稿者 25:04:08/);
    assert.match(doc.body.textContent,/短編 時間不明/);
  }
});

test('合計時間の不明件数、24時間超え、再計算',t=>{
  const {w,get}=setup(t);
  const hover=()=>get('selection').dispatchEvent(new w.MouseEvent('mouseover'));
  hover();
  assert.equal(get('tooltip').textContent,'小計 25:04:08 ・ 時間不明 1件');
  w.document.querySelector('ytm-shorts-lockup-view-model-v2').insertAdjacentHTML('beforeend','<span id="time-status">1:57</span>');
  hover();
  assert.equal(get('tooltip').textContent,'25:06:05');
});

test('件数不一致・リンク不足ではファイルを作らない',t=>{
  const {get,action,w}=setup(t);
  get('selection').textContent='3 / 3';
  action();
  assert.equal(modal(w.document).querySelector('dialog'),null);
  get('selection').textContent='2 / 2';
  w.document.querySelector('a').remove();
  action();
  assert.equal(modal(w.document).querySelector('dialog'),null);
});

test('⌘C respects editing and selection mode',t=>{
  const ctx=setup(t);
  const event={type:'keydown',key:'c',isTrusted:true,metaKey:true,preventDefault(){},stopImmediatePropagation(){}};
  const copy=target=>ctx.callbacks.shortcut({...event,target});
  copy(ctx.w.document.createElement('textarea'));
  assert.equal(ctx.text,undefined);
  copy(ctx.w.document.body);
  assert.equal(ctx.text,'["abcdefghijk","12345678901"]');
});

test('mix stops export and keyboard copy; playlist context on an ordinary video is allowed',t=>{
  const ctx=setup(t);
  const d=ctx.w.document, anchor=d.querySelector('h3 a');
  const copy=()=>ctx.callbacks.shortcut({key:'c',isTrusted:true,metaKey:true,target:d.body,preventDefault(){},stopImmediatePropagation(){}});
  anchor.href='/watch?v=abcdefghijk&list=RDabc&start_radio=1';
  ctx.action();
  copy();
  assert.equal(modal(d).querySelector('dialog'),null);
  assert.equal(ctx.text,undefined);
  anchor.href='/watch?v=abcdefghijk&list=PLabc';
  copy();
  assert.equal(ctx.text,'["abcdefghijk","12345678901"]');
});

test('Shorts duration and channel from metadata, localized label and channel header',async t=>{
  const ctx=setup(t);
  const d=ctx.w.document, short=d.querySelector('ytm-shorts-lockup-view-model-v2');
  short.insertAdjacentHTML('beforeend','<meta itemprop="duration" content="PT1M23S"><button aria-label="チャンネル「試験」に移動します"></button>');
  ctx.action();
  modal(d).querySelectorAll('dialog button')[2].onclick({isTrusted:true});
  assert.match(await ctx.file.text(),/試験 00:01:23/);
  short.querySelector('meta').remove();
  short.querySelector('button').remove();
  short.querySelector('h3').setAttribute('aria-label','短編 49 秒');
  d.body.insertAdjacentHTML('afterbegin','<ytd-browse><h1>投稿元</h1></ytd-browse>');
  ctx.w.history.replaceState({},'', '/@sample/shorts');
  ctx.action();
  modal(d).querySelectorAll('dialog button')[2].onclick({isTrusted:true});
  assert.match(await ctx.file.text(),/投稿元 00:00:49/);
});

const urlA='https://www.youtube.com/watch?v=abcdefghijk';
const urlB='https://www.youtube.com/watch?v=12345678901';
for(const [format,expected] of Object.entries({
  json:'["abcdefghijk","12345678901"]',
  ids:'abcdefghijk\n12345678901',
  url:urlA+'\n'+urlB,
  title:'<script>&音楽\n'+urlA+'\n\n短編\n'+urlB,
  markdown:'[\\<script\\>\\&音楽]('+urlA+')\n[短編]('+urlB+')'
})) test('プレビューとコピー '+format,t=>{
  const ctx=setup(t),d=ctx.w.document;
  d.querySelector('[data-ytcopy-preview]').onclick({isTrusted:true});
  const dialog=modal(d).querySelector('dialog');
  assert.equal(dialog.querySelectorAll('li').length,2);
  assert.equal(dialog.querySelector('script'),null);
  assert.equal(dialog.querySelector('a').target,'_blank');
  assert.equal(dialog.querySelector('a').href,urlA);
  assert.match(dialog.textContent,/投稿者 ・ 25:04:08/);
  dialog.querySelector('select').value=format;
  dialog.querySelectorAll('button')[1].onclick({isTrusted:true});
  assert.equal(ctx.text,expected);
});

test('preview rejects changed selection and is removed from watch pages',t=>{
  const ctx=setup(t),d=ctx.w.document;
  d.querySelector('[data-ytcopy-preview]').onclick({isTrusted:true});
  d.querySelector('h3 a').href='/watch?v=ABCDEFGHIJK';
  modal(d).querySelectorAll('dialog button')[1].onclick({isTrusted:true});
  assert.equal(ctx.text,undefined);
  ctx.w.history.replaceState({},'','/watch?v=ABCDEFGHIJK');
  ctx.w.dispatchEvent(new ctx.w.Event('yt-navigate-finish'));
  assert.equal(d.querySelector('[data-ytcopy-preview]'),null);
});

test('HTML export encodes both quote characters and preserves displayed title',async t=>{
  const ctx=setup(t);
  const title="A 'quote' & \"B\" <tag>";
  ctx.w.document.querySelector('h3 a').textContent=title;
  ctx.action();
  modal(ctx.w.document).querySelectorAll('dialog button')[2].onclick({isTrusted:true});
  const text=await ctx.file.text();
  assert.match(text,/&#39;quote&#39; &amp; &quot;B&quot; &lt;tag&gt;/);
  assert.ok(new JSDOM(text).window.document.body.textContent.includes(title));
});

test('closed preview and export roots are removed on navigation',t=>{
  const ctx=setup(t),d=ctx.w.document;
  for(const open of [ctx.action,()=>d.querySelector('[data-ytcopy-preview]').onclick({isTrusted:true})]){
    open();
    assert.equal(d.querySelector('[data-ytcopy-modal]').shadowRoot,null);
    assert.ok(modal(d).querySelector('dialog').open);
    ctx.w.dispatchEvent(new ctx.w.Event('yt-navigate-start'));
    assert.equal(d.querySelector('[data-ytcopy-modal]'),null);
  }
});
test('manual copy uses the selected format as the accessible label',async t=>{
  const ctx=setup(t),d=ctx.w.document;
  ctx.w.navigator.clipboard.writeText=async()=>{throw Error('denied');};
  d.querySelector('[data-ytcopy-preview]').onclick({isTrusted:true});
  modal(d).querySelector('select').value='markdown';
  modal(d).querySelectorAll('dialog button')[1].onclick({isTrusted:true});
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(manual(d).querySelector('textarea').getAttribute('aria-label'),/Markdown/);
});
test('playlist preview shields keyboard events from page capture without cancelling defaults',t=>{
  const {w}=setup(t), d=w.document;
  w.history.replaceState({},'','/playlist?list=PL123');
  w.dispatchEvent(new w.Event('yt-navigate-finish'));
  d.querySelector('[data-ytcopy-preview]').onclick({isTrusted:true});
  const dialog=modal(d).querySelector('dialog');
  let seen=0;
  for(const type of ['keydown','keyup','keypress']){
    d.addEventListener(type,()=>seen++,true);
    const key=new w.KeyboardEvent(type,{key:' ',composed:true,bubbles:true,cancelable:true});
    assert.ok(dialog.querySelector('button').dispatchEvent(key));
  }
  assert.equal(seen,0);
  dialog.close();
  d.body.dispatchEvent(new w.KeyboardEvent('keydown',{bubbles:true}));
  assert.equal(seen,1);
});

test('dialog capture preserves Tab and composing defaults and routes keys through the callback',t=>{
  const {w}=setup(t);
  w.eval(require('../tools/bundle.cjs').script(null,`
    import {createDialog,showDialog} from './ui.js';
    const dialog=createDialog('keys');
    const input=document.createElement('input');
    dialog.append(input);
    showDialog(dialog,null,(event,focused)=>window.recordKey(event,focused));
  `));
  const input=modal(w.document).querySelector('input'), keys=[];
  input.focus();
  let direct=0;
  input.onkeydown=()=>direct++;
  w.recordKey=(e,focused)=>keys.push([e.key,e.isComposing,focused===input]);
  for(const key of ['Tab','Enter']){
    const e=new w.KeyboardEvent('keydown',{key,isComposing:key==='Enter',composed:true,bubbles:true,cancelable:true});
    assert.ok(input.dispatchEvent(e));
  }
  assert.equal(direct,0);
  assert.deepEqual(keys,[['Tab',false,true],['Enter',true,true]]);
});
