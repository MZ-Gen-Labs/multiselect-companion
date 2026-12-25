const {test} = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const {script} = require('../tools/bundle.cjs');
const {capture, modal} = require('./modal.cjs');

// Synthetic history markup follows the standalone lockup topology observed in
// Chrome. The independent extension is represented by a custom element fixture,
// not its private code; its real rendering/click integration needs browser QA.
function lockup(name, id, attrs='', context='', extra='') {
  return `<yt-lockup-view-model id="${name}" class="ytd-item-section-renderer lockup" ${attrs}>
    <a class="yt-lockup-view-model__content-image" href="/watch?v=${id}${context}"></a>
    <h3><a href="/watch?v=${id}${context}">${name}</a></h3>
    <a href="/@example">Example channel</a>
    <span class="badge-shape-wiz__text">2:34</span>
    <yt-icon-button id="${name}-remove"><button aria-label="Remove from watch history">×</button></yt-icon-button>
    <ytd-menu-renderer><button id="${name}-menu">⋮</button></ytd-menu-renderer>${extra}
  </yt-lockup-view-model>`;
}
function fixture(t) {
  const id = 'abcdefghijk', another = '12345678901';
  const {window:w} = new JSDOM(`
    <button id="msfy-toggle-bar-button-x"></button>
    <style id="msfy-x-mode"></style><div id="msfy-bar-x"><div id="content"><span id="selection">0 / 0</span></div></div>
    <ytd-browse id="history" page-subtype="history" role="main" class="ytd-page-manager">
      <ytd-section-list-renderer><ytd-item-section-renderer id="day">
        <h2>Example day</h2>
        ${lockup('first', id)}
        ${lockup('context', another, '', '&amp;list=PLregular')}
        ${lockup('native', id, '', '', '<msfy-wrapper-x></msfy-wrapper-x>')}
        <ytd-video-renderer id="legacy">${lockup('nested', another)}</ytd-video-renderer>
        ${lockup('playlist', id, '', '&amp;list=PLexample','<yt-collection-thumbnail-view-model></yt-collection-thumbnail-view-model>')}
        ${lockup('course', id, '', '&amp;list=PLcourse','<span class="badge-shape-wiz__text">22 本のレッスン</span>')}
        ${lockup('mix', id, '', '&amp;list=RDtest&amp;start_radio=1')}
        <ytd-ad-slot-renderer>${lockup('ad', id)}</ytd-ad-slot-renderer>
        <yt-lockup-view-model id="profile"><a href="/@example">Channel</a></yt-lockup-view-model>
        ${lockup('hidden', id, 'hidden')}
        ${lockup('ariahidden', id, 'aria-hidden="true"')}
      </ytd-item-section-renderer></ytd-section-list-renderer>
    </ytd-browse>
    <ytd-browse id="home" page-subtype="home" role="main" class="ytd-page-manager" hidden>
      <ytd-item-section-renderer>
        ${lockup('home-standalone', id)}
        <ytd-rich-item-renderer id="home-rich">${lockup('home-nested', id)}</ytd-rich-item-renderer>
      </ytd-item-section-renderer>
    </ytd-browse>
  `, {url:'https://www.youtube.com/feed/history',runScripts:'outside-only'});
  t.after(()=>w.close());
  const d=w.document, get=id=>d.getElementById(id);
  const bar=get('msfy-bar-x'), count=get('selection'), day=get('day');
  const checks=()=>[...d.querySelectorAll('#msfy-video-checkbox')];
  function updateCount(){
    const visible=checks().filter(box=>!box.closest('[hidden]'));
    count.textContent=visible.filter(box=>box.getAttribute('aria-checked')==='true').length+' / '+visible.length;
  }
  w.customElements.define('msfy-wrapper-x', class extends w.HTMLElement {
    connectedCallback(){
      if (!this.firstChild) {
        const box=d.createElement('tp-yt-paper-checkbox');
        box.id='msfy-video-checkbox'; box.setAttribute('aria-checked','false');
        box.onclick=()=>{
          box.setAttribute('aria-checked',String(box.getAttribute('aria-checked')!=='true'));
          updateCount();
        };
        this.append(box);
      }
      updateCount();
    }
    disconnectedCallback(){updateCount();}
  });
  bar.getClientRects=()=>bar.hidden?[]:[{}];
  capture(w);
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;this.onclose();};
  const handlers={};
  const listen=w.addEventListener.bind(w);
  w.addEventListener=(type,fn,options)=>{
    if (fn.name==='guardNavigation') handlers[type]=fn;
    listen(type,fn,options);
  };
  let change,receive;
  const sent=[];
  w.chrome={runtime:{id:'helper',getManifest:()=>({version_name:'test'}),onMessage:{addListener:f=>receive=f},
    sendMessage:async msg=>{sent.push(msg);return {ids:[]};}},
    storage:{local:{get:async defaults=>defaults},onChanged:{addListener:f=>change=f}}};
  w.eval(script('content.js'));
  const settle=()=>new Promise(resolve=>setTimeout(resolve,280));
  const diagnose=()=>new Promise(resolve=>receive({type:'ytcopy-diagnose'},{id:'helper'},resolve));
  const optIn=enabled=>change({enabled:{newValue:enabled}},'local');
  const box=name=>get(name).querySelector('#msfy-video-checkbox');
  function blocked(target,opts={}){
    let prevented=false;
    const event={target,type:'click',isTrusted:true,button:0,...opts,
      composedPath(){const nodes=[];for(let n=target;n;n=n.parentNode) nodes.push(n);return nodes;},
      preventDefault(){prevented=true;},stopImmediatePropagation(){}};
    handlers[event.type](event);
    return prevented;
  }
  const navigate=path=>{
    w.history.replaceState({},'',path);
    d.dispatchEvent(new w.Event('yt-navigate-finish',{bubbles:true}));
  };
  return {w,d,get,bar,count,day,box,settle,diagnose,optIn,blocked,navigate,sent,receive:(...args)=>receive(...args)};
}

test('history repair uses the original extension wrapper once per eligible card and keeps consent and selection counts',async t=>{
  const {d,get,count,box,settle,diagnose,optIn,blocked,sent,receive}=fixture(t);
  await settle();
  const added=()=>d.querySelectorAll('[data-ytcopy-added]');
  assert.equal(added().length,0);
  assert.equal(receive({type:'ytcopy-diagnose'},{id:'helper'},()=>assert.fail()),false);
  assert.equal(blocked(get('first').querySelector('h3 a')),false,'before consent, normal navigation');
  assert.deepEqual(sent,[]);
  optIn(true);
  await settle();
  assert.equal(added().length,3);
  for(const name of ['first','context','native','legacy']) assert.ok(box(name),name);
  for(const name of ['playlist','course','mix','ad','profile','hidden','ariahidden','home-standalone','home-rich']) assert.equal(box(name),null,name);
  assert.equal(get('nested').querySelector('msfy-wrapper-x'),null,'nested legacy card is not repaired a second time');
  const data=await diagnose();
  assert.deepEqual([data.eligible,data.added,data.missing,data.duplicates,data.unresolved,data.selected],[4,3,0,0,0,0]);
  assert.ok(blocked(get('first').querySelector('h3 a')),'protect video link from playback in selection mode');
  assert.ok(!blocked(box('first')),'original overlay handles the check');
  assert.ok(!blocked(get('first-remove').firstElementChild),'history removal stays available');
  assert.ok(!blocked(get('first-menu')),'menu stays available');
  for(const name of ['playlist','course','mix']) assert.ok(blocked(get(name).querySelector('h3 a'),{type:'pointerdown'}),name);
  box('first').click();
  box('context').click();
  assert.equal(count.textContent,'2 / 4');
  assert.equal((await diagnose()).selected,2);
  d.querySelector('[data-ytcopy-preview]').onclick({isTrusted:true});
  const dialog=modal(d).querySelector('dialog');
  assert.match(dialog.querySelector('strong').textContent,/2件/);
  assert.deepEqual([...dialog.querySelectorAll('li a')].map(a=>a.href),[
    'https://www.youtube.com/watch?v=abcdefghijk','https://www.youtube.com/watch?v=12345678901'
  ]);
  dialog.close();
  box('first').click();
  box('context').click();
  assert.equal(count.textContent,'0 / 4');
  assert.equal((await diagnose()).selected,0);
  get('msfy-x-mode').sheet.disabled=true;
  assert.equal(blocked(get('first').querySelector('h3 a')),false,'ordinary playback when selection mode is disabled');
  get('msfy-x-mode').sheet.disabled=false;
  assert.deepEqual(sent,[],'restoration needs a separate opt-in');
  optIn(false);
  assert.equal(added().length,0);
  assert.ok(box('native'),'existing base-extension overlay is not removed');
  assert.equal(d.querySelector('[data-ytcopy-preview]'),null);
  assert.equal(blocked(get('first').querySelector('h3 a')),false);
});

test('delayed history links, appended cards, wrapper removal and SPA navigation recover without duplicates',async t=>{
  const {get,day,box,settle,optIn,navigate}=fixture(t);
  await settle();
  optIn(true);
  await settle();
  day.insertAdjacentHTML('beforeend', '<yt-lockup-view-model id="delayed"><h3><a>Delayed</a></h3></yt-lockup-view-model>');
  await settle();
  assert.equal(box('delayed'),null);
  get('delayed').querySelector('a').setAttribute('href','/watch?v=ZYXWVUTSRQP');
  await settle();
  assert.ok(box('delayed'),'href-only hydration must trigger repair');
  day.insertAdjacentHTML('beforeend',lockup('more','KJIHGFEDCBA'));
  await settle();
  assert.ok(box('more'));
  get('first').querySelector('msfy-wrapper-x').remove();
  await settle();
  assert.equal(get('first').querySelectorAll('msfy-wrapper-x').length,1);
  get('history').hidden=true;
  get('home').hidden=false;
  navigate('/');
  await settle();
  assert.ok(box('home-rich'),'legacy home support is preserved');
  assert.equal(box('home-standalone'),null,'history-only selector never expands home support');
  day.insertAdjacentHTML('beforeend',lockup('returning','MNOPQRSTUVW'));
  await settle();
  assert.equal(box('returning'),null,'history background must not be repaired on home');
  get('home').hidden=true;
  get('history').hidden=false;
  navigate('/feed/history/');
  await settle();
  assert.ok(box('returning'));
  for(const name of ['first','context','native','legacy','delayed','more','returning']) {
    assert.equal(get(name).querySelectorAll('msfy-wrapper-x').length,1,name);
  }
});

test('history rows become eligible when YouTube changes only aria-hidden', async t=>{
  const {get,day,box,settle,optIn}=fixture(t);
  await settle();
  optIn(true);
  await settle();
  assert.equal(box('ariahidden'),null);
  get('ariahidden').setAttribute('aria-hidden','false');
  await settle();
  const firstBox=box('ariahidden');
  assert.ok(firstBox,'a visible lockup must be repaired without opening the diagnosis');
  day.insertAdjacentHTML('beforeend',
    '<div id="history-group" aria-hidden="true">'+lockup('grouped','ABCDEFGHIJK')+'</div>');
  await settle();
  assert.equal(box('grouped'),null);
  get('history-group').removeAttribute('aria-hidden');
  await settle();
  assert.ok(box('grouped'),'an ancestor becoming visible must also trigger repair');
  get('ariahidden').setAttribute('aria-hidden','true');
  await settle();
  get('ariahidden').removeAttribute('aria-hidden');
  await settle();
  assert.equal(box('ariahidden'),firstBox,'reappearing rows preserve their existing overlay');
  for(const name of ['ariahidden','grouped','first','legacy','native']) {
    assert.equal(get(name).querySelectorAll('msfy-wrapper-x').length,1,name);
  }
});
