const {test}=require('node:test');
const assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const code= require('../tools/bundle.cjs').script(null, "import './actions.js'; import {updateSettings} from './settings.js'; updateSettings({enabled:true,restore:true});");

async function setup(t,path='/'){
  const {window:w}=new JSDOM('<div id="msfy-bar-test"></div><ytd-browse></ytd-browse>',{url:'https://www.youtube.com'+path,runScripts:'outside-only'});
  t.after(()=>w.close());
  const d=w.document, get=id=>d.getElementById(id);
  const callbacks={};
  const listen=w.addEventListener.bind(w);
  w.addEventListener=(type,fn,cap)=>{callbacks[fn.name]=fn;listen(type,fn,cap);};
  w.TextEncoder=TextEncoder;
  w.eval(code);
  const types=path.startsWith('/playlist')?'ytd-playlist-video-renderer':'ytd-rich-item-renderer';
  const card=(id,title,seconds)=>`<${types}><h3><a id="video-title" href="/watch?v=${id}&list=PL123">${title}</a></h3>
    <a href="/@%E7%8C%AB"></a><a href="/@%E7%8C%AB">ねこ</a>
    <span class="ytBadgeShapeText">${seconds}</span><div id="msfy-video-checkbox" aria-checked="false"></div></${types}>`;
  d.querySelector('ytd-browse').innerHTML=card('abcdefghijk','ABC','01:02')+card('12345678901','abc','')+card('abcdefghijk','別名','1:02:03')+'<div hidden>'+card('abcdefghijk','hidden','00:15')+'</div>';
  const boxes=[...d.querySelectorAll('#msfy-video-checkbox')];
  for(const box of boxes){
    box.getClientRects=()=>[{}];
    box.onclick=()=>box.setAttribute('aria-checked',box.getAttribute('aria-checked')==='true'?'false':'true');
  }
  get('msfy-bar-test').getClientRects=()=>[{}];
  d.body.insertAdjacentHTML('beforeend','<div id="msfy-select-filter"><input type="radio" name="source" checked><input id="value"><input type="checkbox" id="msfy-select-filter-case-sensitive"><span id="done"></span><footer></footer></div>');
  await new Promise(r=>setImmediate(r));
  const filter=(field,value,option=false,enter=false)=>{
    d.querySelector('[name=source]').value=field;
    get('value').value=value;
    const toggle=get('msfy-select-filter-case-sensitive');
    if(toggle)toggle.checked=option;
    let stopped=false;
    callbacks.onFilter({isTrusted:true,target:get(enter?'value':'done'),type:enter?'keyup':'click',key:'Enter',preventDefault(){},stopImmediatePropagation(){stopped=true;}});
    return stopped;
  };
  const dup=last=>d.querySelectorAll('footer button')[Number(last)].onclick({isTrusted:true});
  const selected=()=>boxes.flatMap((b,i)=>b.getAttribute('aria-checked')==='true'?[i]:[]);
  const mode=d.querySelector('[data-ytcopy-regex]');
  const workers=[];
  const fs=require('node:fs'),vm=require('node:vm');
  let receive, storageChange;
  w.chrome={storage:{onChanged:{addListener:f=>storageChange=f}},runtime:{id:'helper',onMessage:{addListener:f=>receive=f},
    sendMessage:msg=>new Promise(resolve=>receive({...msg,type:'regex-worker'},{id:'helper'},resolve))}};
  w.Worker=class {
    constructor(){ workers.push(this); }
    postMessage(data){this.input=data;}
    async finish(){
      const self={postMessage:data=>this.onmessage({data})};
      vm.runInNewContext(fs.readFileSync('extension/regex.js','utf8'),{self});
      self.onmessage({data:this.input});
      await new Promise(resolve=>setImmediate(resolve));
    }
    terminate(){this.stopped=true;}
  };
  w.eval(fs.readFileSync('extension/search.js','utf8'));
  return {filter,dup,selected,boxes,mode,workers,w,storageChange};
}
test('title regex, case, Enter, existing checks, invalid regex',async t=>{
  const {filter,selected,boxes,mode,workers}=await setup(t);
  mode.checked=true;
  boxes[2].click();
  filter('title','[');
  await workers[0].finish();
  assert.deepEqual(selected(),[2]);
  filter('title','^ABC$',true,true);
  await workers[1].finish();
  assert.deepEqual(selected(),[0,2]);
  mode.checked=false;
  filter('title','abc');
  assert.deepEqual(selected(),[0,1,2]);
  assert.equal(filter('watched','50'),false);
});
for(const term of ['ねこ','@猫'])test('channel '+term,async t=>{
  const {filter,selected}=await setup(t);
  filter('channel',term);
  assert.deepEqual(selected(),[0,1,2]);
});
for(const invert of [true,false])test('duration ignores missing times, invert='+invert,async t=>{
  const {filter,selected}=await setup(t);
  filter('duration','00:02',invert);
  assert.deepEqual(selected(),invert?[0]:[2]);
});
for(const last of [true,false])test('duplicate direction '+last,async t=>{
  const {dup,selected}=await setup(t,'/playlist?list=WL');
  dup(last);
  assert.deepEqual(selected(),last?[0]:[2]);
});
test('literal mode treats regex punctuation as text by default',async t=>{
  const {filter,selected,boxes,mode,workers}=await setup(t);
  assert.equal(mode.checked,false);
  boxes[0].parentElement.querySelector('h3 a').textContent='[A.B]';
  filter('title','[a.b]');
  assert.deepEqual(selected(),[0]);
  assert.equal(workers.length,0);
});
test('timeout terminates worker and preserves selection even on a late response',async t=>{
  const {filter,selected,boxes,mode,workers,w}=await setup(t);
  let timeout;
  w.setTimeout=(fn,ms)=>{if(ms===1000)timeout=fn;};
  boxes[2].click();
  mode.checked=true;
  filter('title','abc');
  timeout();
  assert.equal(workers[0].stopped,true);
  await workers[0].finish();
  assert.deepEqual(selected(),[2]);
});
test('ignore regex result after page or search changes',async t=>{
  const {filter,selected,mode,workers,w}=await setup(t);
  mode.checked=true;
  filter('channel','猫');
  w.history.replaceState({},'', '/results?search_query=new');
  await workers[0].finish();
  assert.deepEqual(selected(),[]);
});
test('missing case switch defaults to insensitive through result delivery',async t=>{
  const {w,mode,filter,workers,selected}=await setup(t);
  mode.checked=true;
  w.document.getElementById('msfy-select-filter-case-sensitive').remove();
  filter('title','^abc$');
  assert.equal(workers[0].input.sensitive,false);
  await workers[0].finish();
  assert.deepEqual(selected(),[0,1]);
});

test('background size rejection recommends literal search and leaves checks intact',async t=>{
  const {w,mode,filter,boxes,selected}=await setup(t);
  const {capture,notification}=require('./modal.cjs');
  capture(w);
  boxes[1].click();
  mode.checked=true;
  w.chrome.runtime.sendMessage=async()=>({error:'limit'});
  filter('title','ABC');
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(notification(w.document),/上限.*部分一致/);
  assert.deepEqual(selected(),[1]);
});

test('withdrawing permission terminates an already running private search worker',async t=>{
  const {filter,mode,workers,selected,storageChange}=await setup(t);
  mode.checked=true;
  filter('title','^ABC$');
  assert.equal(workers.length,1);
  storageChange({enabled:{newValue:false}},'local');
  assert.equal(workers[0].stopped,true);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(selected(),[]);
});
