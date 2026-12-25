'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {JSDOM} = require('jsdom');
const {script} = require('../tools/bundle.cjs');
const tick = () => new Promise(r => setImmediate(r));
const worker = script('reload.js');
function install(state={}) {
  let listener;
  const opened=[], writes=[];
  const chrome = {
    runtime:{onInstalled:{addListener:fn=>{listener=fn;}}, getURL:path=>'chrome-extension://helper/'+path},
    storage:{local:{get:async()=>({...state}),set:async v=>{writes.push({...v});Object.assign(state,v);}}},
    tabs:{create:async opts=>opened.push(opts.url)}
  };
  vm.runInNewContext(worker,{chrome});
  return {fire:reason=>listener({reason}),opened,writes,state};
}
test('fresh installation opens a bundled local consent page once, without enabling data access',async()=>{
  const f = install();
  f.fire('install'); f.fire('install'); await tick();
  assert.deepEqual(f.opened,['chrome-extension://helper/panel.html#start']);
  assert.deepEqual(f.writes,[{startGuideShown:true}]);
  const restart = install(f.state);
  restart.fire('install'); await tick();
  assert.deepEqual(restart.opened,[]);
  assert.deepEqual(restart.writes,[]);
});
test('updates, browser updates, restarts and an existing opt-in never open the guide',async()=>{
  const old=install(), optedIn=install({enabled:true,restore:true});
  old.fire('update'); old.fire('chrome_update'); old.fire('shared_module_update');
  optedIn.fire('install');
  await tick();
  for (const f of [old,optedIn]) {assert.deepEqual(f.opened,[]);assert.deepEqual(f.writes,[]);}
  assert.deepEqual(optedIn.state,{enabled:true,restore:true});
});
test('guide needs a trusted click, never diagnoses browser tabs, and does not opt in to recovery',async t=>{
  const {window:w}=new JSDOM(fs.readFileSync('extension/panel.html','utf8'),{
    url:'chrome-extension://helper/panel.html#start',runScripts:'outside-only'
  });
  t.after(()=>w.close());
  const prefs={}, writes=[], tabCalls=[];
  w.chrome={
    runtime:{getManifest:()=>({version:'1.0.1',version_name:'1.0.1'})},
    storage:{local:{get:async d=>({...d,...prefs}),set:async v=>{writes.push({...v});Object.assign(prefs,v);}}},
    tabs:{query:async()=>{tabCalls.push('query');return [{id:1}];},sendMessage:async()=>{tabCalls.push('message');}}
  };
  w.eval(script('panel.js')); await tick();
  const get=id=>w.document.getElementById(id), button=get('enable');
  assert.equal(get('intro').hidden,false);
  assert.match(get('guide-state').textContent,/オフ/);
  assert.match(get('data-summary').textContent,/提供元への送信はありません/);
  assert.deepEqual(writes,[]);
  await button.onclick({isTrusted:false});
  assert.deepEqual(writes,[]); assert.deepEqual(tabCalls,[]);
  await button.onclick({isTrusted:true});
  assert.deepEqual(writes,[{enabled:true,restore:false}]);
  assert.equal(button.disabled,true); assert.match(get('guide-state').textContent,/準備できました/);
  assert.match(get('guide-detail').textContent,/再読み込み/); assert.deepEqual(tabCalls,[]);
  await button.onclick({isTrusted:true});
  assert.equal(writes.length,1);
});
