const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {JSDOM} = require('jsdom');
const reload = require('../tools/bundle.cjs').script('reload.js');
const restore = require('../tools/bundle.cjs').script(null, "import './restore.js'; import {updateSettings} from './settings.js'; updateSettings({enabled:true,restore:true});");
const tick = () => new Promise(resolve=>setImmediate(resolve));
const a='abcdefghijk', b='12345678901';
function worker(limit=Infinity,failRemove=false) {
  const data={}, listeners=[];
  let remove, now=0, enabled=true;
  const toggles=[];
  const emit=value=>toggles.forEach(fn=>fn({enabled:{newValue:value}},'local'));
  const chrome={runtime:{id:'ext',onMessage:{addListener:fn=>listeners.push(fn)}},
    tabs:{onRemoved:{addListener:fn=>{remove=fn;}}},
    storage:{local:{get:async()=>({enabled,restore:enabled})},onChanged:{addListener:fn=>toggles.push(fn)},session:{clear:async()=>{for(const key of Object.keys(data))delete data[key];},get:async key=>key===null?{...data}:({[key]:data[key]}),set:async obj=>{
      const entries=Object.values({...data,...obj}).flat();
      if(entries.reduce((sum,row)=>sum+row.ids.length,0)>limit) throw Error('Session storage is over quota');
      Object.assign(data,obj);
    },remove:async key=>{if(failRemove)throw Error('unavailable');delete data[key];}}}};
  vm.runInNewContext(reload,{chrome,Date:{now:()=>now}});
  return {data, session:chrome.storage.session, disable:()=>{enabled=false;emit(false);}, enable:()=>{enabled=true;emit(true);},remove, advance:ms=>now+=ms, send:(tab,msg)=>new Promise(resolve=>{
    const sender={tab:{id:tab},frameId:0,id:'ext',origin:'https://www.youtube.com'};
    if(!listeners.some(fn=>fn(msg,sender,resolve)))resolve(null);
  })};
}
async function fixture(t,store,ids,tab=1,path='/@demo/videos') {
  const {window:w}=new JSDOM('<div id="msfy-toggle-bar-button-test"><button id="button"></button></div><section></section>',
    {url:'https://www.youtube.com'+path,runScripts:'outside-only'});
  t.after(()=>w.close());
  const d=w.document, grid=d.querySelector('section');
  w.chrome={runtime:{sendMessage:msg=>store.send(tab,msg)}};
  const add=id=>{
    const card=d.createElement('ytd-rich-item-renderer');
    card.innerHTML='<h3><a href="/watch?v='+id+'">video</a></h3><div id="msfy-video-checkbox" aria-checked="false"></div>';
    const box=card.lastChild;
    box.onclick=()=>box.setAttribute('aria-checked',String(box.getAttribute('aria-checked')!=='true'));
    grid.append(card);
    return box;
  };
  ids.forEach(add);
  w.Element.prototype.getClientRects=()=>[{}];
  const toggle=d.querySelector('#button');
  toggle.onclick=()=>d.body.insertAdjacentHTML('beforeend','<div id="msfy-bar-test"></div>');
  const listen=w.addEventListener.bind(w);
  let unselect;
  w.addEventListener=(type,fn,...rest)=>{
    if(type==='click')unselect=fn;
    listen(type,fn,...rest);
  };
  w.eval(restore);
  const settle=()=>new Promise(resolve=>setTimeout(resolve,450));
  const boxes=()=>[...grid.querySelectorAll('#msfy-video-checkbox')];
  const selected=()=>boxes().flatMap((box,i)=>box.getAttribute('aria-checked')==='true'?[i]:[]);
  await tick();
  return {w,d,boxes,selected,settle,add,unselect,navigate:async to=>{
    w.dispatchEvent(new w.Event('yt-navigate-start'));
    boxes().forEach(box=>box.setAttribute('aria-checked','false'));
    w.history.replaceState({},'',to);
    w.dispatchEvent(new w.Event('yt-navigate-finish'));
    await settle();
  }};
}
test('reload restores by ID, not position, and keeps duplicate occurrence',async t=>{
  const store=worker(),first=await fixture(t,store,[a,a,b]);
  first.boxes()[1].click(); first.boxes()[2].click();
  first.w.dispatchEvent(new first.w.Event('pagehide'));
  const next=await fixture(t,store,[b,a,a]);
  await next.settle();
  assert.deepEqual(next.selected(),[0,2]);
  assert.ok(next.d.querySelector('#msfy-bar-test'));
});
test('same-tab navigation and manual uncheck',async t=>{
  const f=await fixture(t,worker(),[a,b]);
  f.boxes()[1].click();
  await f.navigate('/watch?v='+a);
  assert.deepEqual(f.selected(),[]);
  await f.navigate('/@demo/videos');
  assert.deepEqual(f.selected(),[1]);
  f.boxes()[1].click();
  await f.navigate('/@demo/videos');
  assert.deepEqual(f.selected(),[]);
});
test('late rows restore when added, no unrelated selection',async t=>{
  const store=worker(),f=await fixture(t,store,[a]);
  f.boxes()[0].click();
  await tick();
  const g=await fixture(t,store,[b]);
  await g.settle();
  assert.match(g.d.body.textContent,/復元待ち 1件/);
  g.add(a);
  await g.settle();
  assert.deepEqual(g.selected(),[1]);
  assert.doesNotMatch(g.d.body.textContent,/復元待ち/);
});
test('search queries are independent',async t=>{
  const f=await fixture(t,worker(),[a],1,'/results?search_query=one');
  f.boxes()[0].click();
  await f.navigate('/results?search_query=two');
  assert.deepEqual(f.selected(),[]);
  await f.navigate('/results?search_query=one');
  assert.deepEqual(f.selected(),[0]);
});
test('tab isolation, expiry, closing and bounded retention',async()=>{
  const s=worker(), msg={type:'selection-v1',page:'/'};
  const save=(tab,page)=>s.send(tab,{...msg,page,ids:[a+':0']});
  const count=async tab=>(await s.send(tab,msg)).ids.length;
  await save(1,'/');
  assert.equal(await count(2),0);
  assert.equal(await count(1),1);
  s.remove(1);
  assert.equal(await count(1),0);
  await save(1,'/');
  s.advance(7200000);
  assert.equal(await count(1),0);
  await save(1,'/');
  for(let i=0;i<10;i++)await save(1,'/@'+i);
  assert.equal(await count(1),0);
});

test('ordinary clicks reuse occurrence keys and flush the latest edit on leave',async t=>{
  const store=worker(),f=await fixture(t,store,[a,b,a]);
  const boxes=f.boxes(),query=f.d.querySelectorAll.bind(f.d);
  let scans=0;
  f.d.querySelectorAll=selector=>{
    if(selector==='#msfy-video-checkbox') scans++;
    return query(selector);
  };
  for(const i of [0,1,2,0]) {boxes[i].click();await tick();}
  f.w.dispatchEvent(new f.w.Event('pagehide'));
  assert.equal(scans,1);
  const result=await store.send(1,{type:'selection-v1',page:'/@demo/videos'});
  assert.deepEqual(Array.from(result.ids),[b+':0',a+':1']);
});
test('reused link and duplicate reordering invalidate saved occurrence keys',async t=>{
  const store=worker(),f=await fixture(t,store,[a,a,b]);
  const [first,second,third]=f.boxes();
  first.click();await tick();
  first.click();await tick();
  third.parentElement.querySelector('a').href='/watch?v='+a;
  third.click();await tick();
  first.parentElement.before(second.parentElement);
  second.click();
  f.w.dispatchEvent(new f.w.Event('pagehide'));
  const result=await store.send(1,{type:'selection-v1',page:'/@demo/videos'});
  assert.deepEqual(Array.from(result.ids),[a+':2',a+':0']);
});
test('changes made during the session read are preserved',async t=>{
  let resolveRead, saved;
  const store={send(tab,msg){
    if(!msg.ids) return new Promise(resolve=>{resolveRead=resolve;});
    saved=Array.from(msg.ids);
    return {ok:true};
  }};
  const f=await fixture(t,store,[a,b]);
  f.boxes()[1].click();await tick();
  resolveRead({ids:[a+':0']});await tick();
  assert.deepEqual(saved,[a+':0',b+':0']);
});
test('capacity cleanup removes expired entries across tabs before live entries',async()=>{
  const s=worker(2),save=(tab,page)=>s.send(tab,{type:'selection-v1',page,ids:[a+':0']});
  await save(1,'/old');s.advance(7200000);
  await save(2,'/first');await save(2,'/second');
  const read=async(tab,page)=>(await s.send(tab,{type:'selection-v1',page})).ids.length;
  assert.equal(await read(2,'/first'),1);
  assert.equal(await read(2,'/second'),1);
  assert.equal((await save(2,'/third')).evicted,1);
  assert.equal(await read(2,'/first'),0);
  assert.equal(await read(2,'/third'),1);
});
test('oversize selection is rejected whole without stale restore or loss in other tabs',async()=>{
  const s=worker(2),msg={type:'selection-v1',page:'/'};
  for(const tab of [1,2])await s.send(tab,{...msg,ids:[a+':0']});
  assert.equal((await s.send(1,{...msg,ids:[a+':0',b+':0']})).error,'capacity');
  assert.equal((await s.send(1,msg)).ids.length,0);
  assert.equal((await s.send(2,msg)).ids.length,1);
});
test('restoration count excludes manual additions during lazy loading',async t=>{
  const store=worker();
  await store.send(1,{type:'selection-v1',page:'/@demo/videos',ids:[a+':0',b+':0']});
  const f=await fixture(t,store,[a,'zzzzzzzzzzz']);
  const attach=f.w.Element.prototype.attachShadow, roots=[];
  f.w.Element.prototype.attachShadow=function(opts){
    const root=attach.call(this,opts);
    roots.push(root);
    return root;
  };
  await f.settle();
  f.boxes()[1].click();
  await tick();
  f.add(b);
  await f.settle();
  assert.deepEqual(f.selected(),[0,1,2]);
  assert.equal(roots.at(-1).textContent,'2件の選択を復元しました。');
});
test('quota warning tracks failed snapshots until recovery on the same page',async t=>{
  const store=worker(1), f=await fixture(t,store,[a,b,a]);
  const change=async i=>{
    f.boxes()[i].click();
    await new Promise(resolve=>setTimeout(resolve,100));
  };
  await change(0);
  await change(1);
  assert.match(f.d.body.textContent,/容量.*2件.*未保存/);
  await change(2);
  assert.match(f.d.body.textContent,/容量.*3件.*未保存/);
  f.boxes()[0].click();
  await change(1);
  assert.doesNotMatch(f.d.body.textContent,/未保存/);
  const result=await store.send(1,{type:'selection-v1',page:'/@demo/videos'});
  assert.deepEqual([...result.ids],[a+':1']);
});

test('failed removal after quota exhaustion preserves the capacity diagnosis',async()=>{
  const result=await worker(0,true).send(1,{type:'selection-v1',page:'/',ids:[a+':0']});
  assert.equal(result.error,'capacity');
  assert.equal(result.cleanupFailed,true);
});

test('unselect after quota failure clears warning and confirms removal',async t=>{
  const store=worker(0),f=await fixture(t,store,[a]);
  const {capture,notification}=require('./modal.cjs');
  capture(f.w);
  f.boxes()[0].click();await tick();
  assert.match(f.d.body.textContent,/未保存/);
  f.d.body.insertAdjacentHTML('beforeend','<div id="msfy-bar-x"><button id="unselect"></button></div>');
  f.unselect({isTrusted:true,target:f.d.querySelector('#unselect')});
  f.boxes()[0].click();await tick();
  assert.doesNotMatch(f.d.body.textContent,/未保存/);
  assert.match(notification(f.d),/すべて解除.*消去/);
  assert.equal((await store.send(1,{type:'selection-v1',page:'/@demo/videos'})).ids.length,0);
});
test('view updates preserve the index while nested mix title changes invalidate it',async t=>{
  const f=await fixture(t,worker(),[a,b]);
  const [first,second]=f.boxes(), link=f.d.querySelector('a');
  link.href+='&list=RDdemo';
  link.innerHTML='<span>video</span>';
  const views=f.d.createElement('span');
  first.parentNode.append(views);
  const query=f.d.querySelectorAll.bind(f.d);
  let scans=0;
  f.d.querySelectorAll=s=>{if(s==='#msfy-video-checkbox')scans++;return query(s);};
  second.click();await tick();
  views.textContent='3';views.textContent='4';second.click();await tick();
  assert.equal(scans,1);
  link.firstChild.textContent='Mix - video';first.click();await tick();
  assert.equal(scans,2);
});

test('background rejects snapshots without consent and clears retained snapshots on disable',async()=>{
  const store=worker();
  const page='/?search_query=example';
  const request={type:'selection-v1',page,ids:[a+':1']};
  assert.equal((await store.send(1,request)).ok,true);
  assert.deepEqual(Object.keys(store.data),['selection:1']);
  store.disable();
  assert.equal((await store.send(1,request)).error,'disabled');
  assert.deepEqual(Object.keys(store.data),[]);
  store.enable();
  assert.deepEqual(Array.from((await store.send(1,{type:'selection-v1',page})).ids),[]);
});

test('revocation during a deferred read discards pending write even after rapid re-enable',async()=>{
  const store=worker();
  const page='/?search_query=example';
  const request={type:'selection-v1',page,ids:[a+':1']};
  const get=store.session.get;
  let entered;
  const reading=new Promise(resolve=>entered=resolve);
  let resume;
  const deferred=new Promise(resolve=>resume=resolve);
  store.session.get=async key=>{entered();await deferred;return get(key);};
  const before=store.send(1,request);
  await reading;
  store.disable();
  store.enable();
  resume();
  assert.equal((await before).error,'disabled');
  const fresh=await store.send(1,{type:'selection-v1',page});
  assert.deepEqual(Array.from(fresh.ids),[]);
  assert.deepEqual(Object.keys(store.data),[]);
});
