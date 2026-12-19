const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const reload=require('../tools/bundle.cjs').script('reload.js');

function setup(sendMessage, enabled=true){
  const listeners=[], calls={checks:0,created:0,sends:0};
  const chrome={runtime:{id:'ext',onMessage:{addListener:fn=>listeners.push(fn)},
    getURL:path=>path,getContexts:async()=>++calls.checks===1?[{}]:[],
    sendMessage:msg=>sendMessage(++calls.sends,msg)},
    storage:{local:{get:async()=>({enabled})}}, offscreen:{createDocument:async()=>calls.created++}};
  vm.runInNewContext(reload,{chrome,TextEncoder,setTimeout:fn=>queueMicrotask(fn)});
  const sender={id:'ext',frameId:0,tab:{id:1},origin:'https://www.youtube.com'};
  const search=(texts=['a'])=>new Promise(resolve=>{
    const msg={type:'regex-search',pattern:'a',sensitive:false,texts};
    if(!listeners.some(fn=>fn(msg,sender,resolve)))resolve(null);
  });
  return {calls,search,chrome};
}

test('offscreen document disappears during delivery, retry once with a fresh context',async()=>{
  const {calls,search}=setup((n,msg)=>{
    if(n===1) throw Error('closed');
    return {type:msg.type};
  });
  assert.equal((await search()).type,'regex-worker');
  assert.deepEqual(calls,{checks:2,created:1,sends:2});
});
test('stop after two delivery failures and never retry a worker response',async()=>{
  const missing=setup(()=>undefined);
  assert.equal((await missing.search()).error,'worker');
  assert.equal(missing.calls.sends,2);
  for(const error of ['busy','timeout','worker']){
    const f=setup(()=>({error}));
    assert.equal((await f.search()).error,error);
    assert.equal(f.calls.sends,1);
  }
});
test('reject excessive count and UTF-8 bytes before opening a document',async()=>{
  const {calls,search}=setup(()=>({}));
  assert.equal((await search(Array(20001).fill('a'))).error,'limit');
  assert.equal((await search(['あ'.repeat(1400000)])).error,'limit');
  assert.equal(calls.checks,0);
});
test('four concurrent workers, idle close restarts after new work',()=>{
  let receive,closed=0;
  const workers=[],timers=new Map();
  const chrome={runtime:{id:'ext',onMessage:{addListener:fn=>receive=fn}}};
  vm.runInNewContext(require('node:fs').readFileSync('extension/search.js','utf8'),{
    chrome,window:{close:()=>closed++},
    setTimeout(fn,ms){timers.set(fn,ms);return fn;},clearTimeout:fn=>timers.delete(fn),
    Worker:class{constructor(){workers.push(this);}postMessage(){}terminate(){}}
  });
  let result;
  const run=()=>receive({type:'regex-worker'},{id:'ext'},value=>result=value);
  for(let i=0;i<4;i++)assert.ok(run());
  assert.equal(run(),false);
  assert.equal(result.error,'busy');
  for(const worker of workers){
    assert.ok(![...timers.values()].includes(30000));
    worker.onmessage({data:[]});
  }
  const [idle]=timers.keys();
  assert.equal(timers.get(idle),30000);
  run();
  assert.ok(!timers.has(idle));
  workers.at(-1).onmessage({data:[]});
  assert.deepEqual([...timers.values()],[30000]);
  [...timers.keys()][0]();
  assert.equal(closed,1);
});

test('context lookup and creation failures stop without dispatch',async()=>{
  for(const stage of ['lookup','create']){
    const f=setup(()=>{});
    f.chrome.runtime.getContexts=async()=>{if(stage==='lookup')throw Error();return [];};
    f.chrome.offscreen.createDocument=async()=>{throw Error();};
    assert.equal((await f.search()).error,'worker');
    assert.equal(f.calls.sends,0);
  }
});

test('no regex worker created and no text dispatched before consent',async()=>{
  const {calls,search}=setup(()=>assert.fail('sent page data'),false);
  assert.equal((await search()).error,'disabled');
  assert.deepEqual(calls,{checks:0,created:0,sends:0});
});
