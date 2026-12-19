const {test} = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const code = require('../tools/bundle.cjs').script(null, "import './actions.js'; import {updateSettings} from './settings.js'; updateSettings({enabled:true,restore:true});");

function fixture(t) {
  const {window:w} = new JSDOM(`
    <style id="msfy-test-mode"></style>
    <div id="msfy-bar-test"></div>
    <a id="outside" href="/"></a>
    <ytd-rich-grid-renderer>
      <a id="all" href="/playlist?list=abc">すべて再生</a>
      <ytd-rich-item-renderer>
        <yt-lockup-view-model><span id="surface"></span></yt-lockup-view-model>
        <h3><a href="/watch?v=abcdefghijk"><span id="title"></span></a></h3>
        <a id="channel" href="/@channel"></a>
        <button id="menu"><span></span></button>
        <msfy-wrapper-test><tp-yt-paper-checkbox id="msfy-video-checkbox"></tp-yt-paper-checkbox></msfy-wrapper-test>
      </ytd-rich-item-renderer>
      <a id="playlist" href="/watch?v=abcdefghijk&list=PL123"></a>
      <a id="mix" href="/watch?v=abcdefghijk&list=RD123"></a>
      <a id="ad" href="https://example.org/"></a>
      <ytd-post-renderer id="post"></ytd-post-renderer>
    </ytd-rich-grid-renderer>`, {url:'https://www.youtube.com/',runScripts:'outside-only'});
  t.after(()=>w.close());
  const get = id=>w.document.getElementById(id);
  get('msfy-bar-test').getClientRects = ()=>[{}];
  const handlers = {};
  w.addEventListener = (type,fn,capture)=>{
    if (capture && fn.name==='guardNavigation') handlers[type]=fn;
  };
  w.eval(code);
  function blocked(id,opts={}) {
    const target=get(id);
    let prevented=false, stopped=false;
    const event={target,type:'click',isTrusted:true,button:0,...opts,
      composedPath(){const nodes=[];for(let n=target;n;n=n.parentNode) nodes.push(n);return nodes;},
      preventDefault(){prevented=true;},stopImmediatePropagation(){stopped=true;}};
    handlers[event.type](event);
    assert.equal(prevented,stopped);
    return prevented;
  }
  return {blocked,get,w};
}

test('protect grid links and non-link cards, allow controls and selection',t=>{
  const {blocked}=fixture(t);
  for (const id of ['all','playlist','mix','ad','channel','surface','title','post']) assert.ok(blocked(id),id);
  for (const id of ['outside','msfy-video-checkbox','menu']) assert.ok(!blocked(id),id);
  assert.ok(blocked('playlist',{type:'keydown',key:'Enter'}));
  assert.ok(blocked('playlist',{type:'tap',isTrusted:false,detail:{sourceEvent:{isTrusted:true}}}));
  for (const opts of [{type:'keydown',key:' '},{type:'keydown',key:'ArrowDown'},{button:1},{button:2},{metaKey:true},{ctrlKey:true},{isTrusted:false}])
    assert.ok(!blocked('playlist',opts));
});

test('mode changes and SPA navigation take effect immediately',t=>{
  const {w,get,blocked}=fixture(t);
  const sheet=get('msfy-test-mode').sheet;
  sheet.disabled=true;
  assert.ok(!blocked('playlist'));
  sheet.disabled=false;
  for(const path of ['/@channel/videos','/@channel/shorts','/@channel/streams','/results','/feed/subscriptions','/']){
    w.history.replaceState({},'',path);
    assert.ok(blocked('playlist'),path);
  }
  for(const path of ['/watch','/playlist','/shorts/abcdefghijk']){
    w.history.replaceState({},'',path);
    assert.ok(!blocked('playlist'),path);
  }
  w.history.replaceState({},'','/');
  get('msfy-bar-test').getClientRects=()=>[];
  assert.ok(!blocked('playlist'));
  get('msfy-bar-test').remove();
  assert.ok(!blocked('playlist'));
});

test('modified click on a selection overlay opens the video only once',t=>{
  const {w,blocked}=fixture(t);
  const opened=[];
  w.open=(...args)=>opened.push(args);
  blocked('msfy-video-checkbox',{type:'tap',detail:{sourceEvent:{isTrusted:true,metaKey:true}}});
  blocked('msfy-video-checkbox',{metaKey:true});
  assert.deepEqual(opened,[['https://www.youtube.com/watch?v=abcdefghijk','_blank','noopener']]);
});

test('home mix blocks title, thumbnail and overlay presses before playback, preserving menu',t=>{
  const {get,blocked}=fixture(t);
  const title=get('title');
  title.parentElement.href='/watch?v=abcdefghijk&list=RDabcdefghijk&start_radio=1';
  const card=title.closest('ytd-rich-item-renderer');
  card.insertAdjacentHTML('afterbegin','<button id="play">再生</button>');
  get('menu').setAttribute('aria-label','その他の操作');
  for(const type of ['pointerdown','mousedown','pointerup','mouseup','click','dblclick']){
    for(const id of ['title','surface','play','msfy-video-checkbox']) assert.ok(blocked(id,{type}),type+' '+id);
    assert.ok(!blocked('menu',{type}));
    assert.ok(!blocked('title',{type,metaKey:true}));
  }
  assert.ok(blocked('title',{type:'keydown',key:'Enter'}));
});

test('list context allows checkbox selection while preventing navigation',t=>{
  const {get,blocked}=fixture(t);
  get('title').parentElement.href='/watch?v=abcdefghijk&list=PL123';
  assert.equal(blocked('msfy-video-checkbox'),false);
  assert.equal(blocked('title'),true);
  get('surface').insertAdjacentHTML('beforeend','<yt-collection-thumbnail-view-model></yt-collection-thumbnail-view-model>');
  assert.equal(blocked('msfy-video-checkbox'),true);
});

test('ordinary checkbox gestures skip layout but mix gestures check live visibility',t=>{
  const {blocked,get}=fixture(t);
  let reads=0, visible=true;
  get('mix').textContent='ミックスリスト - 音楽';
  get('msfy-bar-test').getClientRects=()=>{reads++;return visible?[{}]:[];};
  const types=['pointerdown','mousedown','pointerup','mouseup','click','dblclick'];
  for(const type of types)assert.ok(!blocked('msfy-video-checkbox',{type}));
  assert.equal(reads,0);
  for(const type of types)assert.ok(blocked('mix',{type}));
  assert.equal(reads,types.length);
  visible=false;
  assert.ok(!blocked('mix'));
  assert.ok(!blocked('title'));
});

test('course lockup with first-lesson watch URL blocks title, play and overlay, not its menu', t=>{
  const {w,get,blocked}=fixture(t);
  const grid=w.document.querySelector('ytd-rich-grid-renderer');
  grid.insertAdjacentHTML('beforeend',`
    <ytd-rich-item-renderer>
      <yt-lockup-view-model>
        <a id="course-thumb" href="/watch?v=abcdefghijk&list=PLcourse"><span class="badge-shape-wiz__text">22 本のレッスン</span></a>
        <h3><a id="course-title" href="/watch?v=abcdefghijk&amp;list=PLcourse">Geminiを学ぶ</a></h3>
        <button id="course-play">再生</button>
        <ytd-menu-renderer><button id="course-menu">⋮</button></ytd-menu-renderer>
        <msfy-wrapper-course><span id="course-overlay"></span></msfy-wrapper-course>
      </yt-lockup-view-model>
    </ytd-rich-item-renderer>`);
  for(const type of ['pointerdown','pointerup','mousedown','mouseup','click','dblclick']){
    for(const id of ['course-thumb','course-title','course-play','course-overlay']) assert.ok(blocked(id,{type}),type+' '+id);
    assert.ok(!blocked('course-menu',{type}));
    assert.ok(!blocked('course-title',{type,metaKey:true}));
    assert.ok(!blocked('course-title',{type,ctrlKey:true}));
  }
  assert.ok(blocked('course-title',{type:'tap',detail:{sourceEvent:{isTrusted:true}}}));
  assert.ok(blocked('course-title',{type:'keydown',key:'Enter'}));
  assert.ok(blocked('course-play',{type:'keydown',key:' '}));
  get('msfy-test-mode').sheet.disabled=true;
  assert.ok(!blocked('course-title'));
  assert.ok(!blocked('course-play'));
});

test('explicit collection metadata works outside the rich grid; ordinary watch-context cards remain selectable',t=>{
  const {w,get,blocked}=fixture(t);
  get('title').parentElement.href='/watch?v=abcdefghijk&list=PLregular';
  get('title').textContent='22 lessons';
  get('surface').insertAdjacentHTML('beforeend','<span class="badge-shape-wiz__text">12:34</span>');
  for (const type of ['pointerdown','pointerup','mousedown','mouseup','click']) {
    assert.ok(!blocked('msfy-video-checkbox',{type}),type);
  }
  assert.ok(!blocked('title',{type:'pointerdown'}));
  w.document.body.insertAdjacentHTML('beforeend',`
    <yt-lockup-view-model class="yt-lockup-view-model--content-type-playlist">
      <button id="coll-play">Play</button>
      <a id="coll-first" href="/watch?v=abcdefghijk&amp;list=PLcollection">Collection</a>
    </yt-lockup-view-model>`);
  assert.ok(blocked('coll-first',{type:'pointerdown'}));
  assert.ok(blocked('coll-play',{type:'pointerdown'}));
  get('msfy-bar-test').append(get('coll-first'));
  assert.ok(!blocked('coll-first',{type:'pointerdown'}),'toolbar controls stay outside the guard');
});

test('legacy rich-grid course protects sibling title using its active playlist thumbnail',t=>{
  const {w,get,blocked}=fixture(t);
  const grid=w.document.querySelector('ytd-rich-grid-renderer');
  grid.insertAdjacentHTML('beforeend',`
    <ytd-rich-item-renderer>
      <ytd-rich-grid-media>
        <ytd-thumbnail hidden><a href="/watch?v=abcdefghijk"></a></ytd-thumbnail>
        <ytd-playlist-thumbnail id="active-course"><a id="thumbnail" href="/watch?v=abcdefghijk&amp;list=PLcloudCourse&amp;pp=demo"><span id="legacy-course-thumb">22 回のレッスン</span></a></ytd-playlist-thumbnail>
        <h3><a id="video-title-link" href="/watch?v=abcdefghijk&amp;list=PLcloudCourse&amp;pp=demo">サンプルコース</a></h3>
        <msfy-wrapper-course><span id="legacy-overlay"></span></msfy-wrapper-course>
      </ytd-rich-grid-media>
    </ytd-rich-item-renderer>`);
  for (const type of ['pointerdown','mousedown','pointerup','mouseup','click','dblclick']){
    assert.ok(blocked('legacy-course-thumb',{type}),type);
    assert.ok(blocked('video-title-link',{type}),type);
    assert.ok(blocked('legacy-overlay',{type}),type);
  }
  assert.ok(!blocked('video-title-link',{type:'pointerdown',metaKey:true}));
  get('active-course').hidden=true;
  assert.ok(!blocked('video-title-link',{type:'pointerdown'}));
  assert.ok(!blocked('legacy-overlay',{type:'click'}));
});
