// Run from the project root with npm test. Synthetic files only.
import test from 'node:test';
import '../sketch.js';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import vm from 'node:vm';
const code=readFileSync('app.js','utf8');
const media=[5,15,30].map(t=>process.env.LINEUP_FIXTURES
  ? readFileSync(join(process.env.LINEUP_FIXTURES,t+'.mp4'))
  : Buffer.from('synthetic-'+t));
function file(i,name='GX'+String(i+1).padStart(4,'0')+'.MP4',time=1700000000000+i*5000){
  return new File([media[i%3]],name,{type:'video/mp4',lastModified:time});
}
function setup(){
  let seq=0;
  const storage=new Map(),nodes=new Map(),delays=new Map();
  class Element {
    dataset={};style={setProperty(){}};lastChild={};children=[];added=0;handlers={};
    paused=true;duration=30;currentTime=0;playbackRate=1;
    classList={toggle(){},add(){},remove(){},contains:k=>k==='hidden'};
    addEventListener(k,fn,opts){(this.handlers[k]??=[]).push({fn,once:opts?.once});}
    fire(k,e={}){let all=this.handlers[k]||[];this.handlers[k]=all.filter(x=>!x.once);all.forEach(x=>x.fn(e));}
    appendChild(o){this.children.push(o);this.added++;}
    append(...items){items.forEach(x=>this.appendChild(x));}
    replaceChildren(...items){this.children=items;}
    replaceWith(){} before(){} setAttribute(){} removeAttribute(){} querySelectorAll(){return [];}
    querySelector(s){if(!nodes.has(s))nodes.set(s,new Element());return nodes.get(s);}
    createElement(){return new Element();}
    pause(){this.paused=true;}
    load(){this.currentTime=0;queueMicrotask(()=>this.fire('loadedmetadata'));}
  }
  const doc=new Element(),get=s=>doc.querySelector(s);
  get('#workspace').classList.contains=()=>false;
  const ctx=vm.createContext({LineUpAnnotationWindow:globalThis.LineUpAnnotationWindow,document:doc,Element,File,Blob,URL,crypto,performance,navigator:{},
    localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
    clearTimeout:id=>delays.delete(id),setTimeout:(fn,delay)=>{delays.set(++seq,delay);return seq;},
    clearInterval(){},cancelAnimationFrame(){},requestAnimationFrame(){},addEventListener(){}});
  ctx.window=ctx;
  vm.runInContext(code,ctx,{filename:'app.js'});
  const a=ctx.APP;
  const key=(code,opt={})=>doc.fire('keydown',{code,preventDefault(){},...opt});
  const load=async(n=1)=>ctx.addFiles(Array.from({length:n},(_,i)=>file(i)).reverse());
  return {ctx,a,get,key,load,storage,delays};
}
function directory(){
  const entries=new Map();
  return {entries:()=>entries.entries(),files:entries,
    async getDirectoryHandle(name){if(!entries.has(name))entries.set(name,directory());return entries.get(name);},
    async getFileHandle(name){if(!entries.has(name)){
      let data;
      entries.set(name,{async getFile(){return data;},async createWritable(){
        let parts=[];return new WritableStream({write(b){parts.push(b);},close(){data=new File(parts,name);}});
      }});
    }return entries.get(name);}
  };
}
test('60 clips, actual organization path with memory-only output',async t=>{
  let {ctx:c,a,get,load}=setup();await load(60);
  assert.equal(a.tabs[0].fileName,'GX0001.MP4');
  await c.activateTab(a.tabs[35].id);
  assert.equal(a.tabs.filter(x=>x.objectURL).length,3);
  const before=get('#sessionList').added;
  c.toggleStarred();assert.equal(get("#sessionList").added,before);t.diagnostic('Rows appended by one S = '+(get('#sessionList').added-before));
  assert.equal(a.video.handlers.error.filter(x=>x.once).length,0);
  t.diagnostic('Outstanding one-shot video error listeners after two successful loads = '+a.video.handlers.error.filter(x=>x.once).length);
  a.tabs.forEach((x,i)=>Object.assign(x,{assignments:i<10?[0]:i<12?[0,1]:[],starred:i>=12&&i<20,rejected:i>=20&&i<50}));
  c.putPersistedRecord=async()=>true;
  a.organizationOutputDirectoryHandle=directory();
  let p=c.buildOrganizationPlan(),r=await c.performOrganization(p);
  assert.equal(r.errors.length,0);assert.equal(r.copiedFiles,44);assert.equal(r.removedSources,0);
  assert.equal(p.items.filter(x=>x.tab.starred).length,0);
  let bytes=0,discarded=0;
  for(const item of p.items)for(const copy of item.copies){
    assert.deepEqual(Buffer.from(await copy.file.arrayBuffer()),Buffer.from(await item.tab.file.arrayBuffer()));
    bytes+=copy.file.size;if(copy.rejected)discarded+=copy.file.size;
  }
  t.diagnostic(JSON.stringify({copies:r.copiedFiles,unassigned:r.unassigned,bytes,discarded}));
});
test('verification stops removal if same-size destination data differ',async()=>{
  let {ctx:c}=setup();let removed=false;
  c.setTimeout=fn=>queueMicrotask(fn);
  const f=new File(['ab'],'test.mp4',{lastModified:1});
  const bad=new File(['ac'],'test.mp4',{lastModified:1});
  const h={getFile:async()=>bad,isSameEntry:async()=>true};
  const item={originalFingerprint:await c.fileContentFingerprint(f),originalHandle:{remove(){removed=true;}},
    copies:[{file:f,name:f.name,handle:h,directoryHandle:{getFileHandle:async()=>h}}]};
  c.verifyAndRemoveOriginal=async()=>{removed=true;};
  await assert.rejects(c.removeOriginalWithRetry(item),/內容驗證失敗/);assert.equal(removed,false);
});
test('130 clips capped at 128, then a full batch reports overflow',async t=>{
  let {ctx:c,a,load,get}=setup();await load(130);assert.equal(a.tabs.length,128);
  await c.addFiles([file(135)]);assert.match(get("#toast").textContent,/超限/);
  assert.equal(a.tabs.length,128);
});
test('manual override and exact frame starts keep seeking in the same display interval',async()=>{
  const {ctx:c,a,load}=setup();
  await load();const tab=c.getActiveTab();
  vm.runInContext(readFileSync('media-index.js','utf8'),c);
  tab.frameIndex={times:[0,1/60,2/60,4/60,5/60],fps:48,variable:true};
  c.stepFrames(1);assert.equal(a.frameTime(a.video.currentTime),1/60);
  c.stepFrames(2);assert.equal(a.frameTime(a.video.currentTime),4/60);
  c.stepFrames(-1);assert.equal(a.frameTime(a.video.currentTime),2/60);
  tab.fpsMode='manual';tab.fps=30;a.video.currentTime=0;
  c.stepFrames(1);assert.equal(a.frameTime(a.video.currentTime),1/30);
  c.stepFrames(-10);assert.equal(a.frameTime(a.video.currentTime),0);
});
test('G skips rejected clips and advances to next pending decision',async t=>{
  const {ctx:c,a,load,key}=setup();await load(3);key('KeyS');key('KeyX');await c.activateTab(2);key('KeyG');
  assert.equal(a.activeTabId,3);assert.equal(a.tabs[0].starred,false);assert.equal(a.tabs[0].rejected,true);
});
test('exclusive flags survive undo and old double flags cannot leak into delivery',async()=>{
  const {ctx:c,a,load,key}=setup();await load(2);
  a.preferences.advanceReject=false;
  const t=c.getActiveTab();
  const flags=()=>[t.starred,t.rejected];
  key('KeyX');key('KeyS');assert.deepEqual(flags(),[true,false]);
  c.undoDecision();assert.deepEqual(flags(),[false,true]);
  c.undoDecision();assert.deepEqual(flags(),[false,false]);
  c.hydrateTab(t,{starred:true,rejected:true});
  assert.deepEqual(flags(),[false,true]);
  c.applyImportedState(t,{starred:true,rejected:true});
  assert.deepEqual(flags(),[false,true]);
});
test('number default roster without rewriting custom names',()=>{
  const {ctx:c}=setup();
  const old=Array.from('ABCDEFGH',x=>'學員'+x);
  assert.deepEqual([...c.restoredRoster(old)],Array.from('12345678',x=>'學員'+x));
  old[1]='小安';
  assert.deepEqual([...c.restoredRoster(old)],old);
});
test('timeupdate does not postpone a student edit',async t=>{
  let {a,load,key,delays}=setup();await load();key('Digit1');
  let delay=()=>delays.get(a._persistTimers.get(a.activeTabId));
  assert.equal(delay(),250);a.video.fire('timeupdate');assert.equal(delay(),250);
});
test('import with zero matches must preserve the roster and delivery targets',async t=>{
  const {ctx:c,a,load,key,get,storage}=setup();await load();key('Digit1');
  let target=()=>c.buildOrganizationPlan().items[0].targets[0].folderName;
  const old=target();
  await c.importJSON(new File([JSON.stringify({version:3,roster:a.roster.map((_,i)=>'New'+i),tabs:[{fileName:'other.mp4'}]})],'no-match.json'));
  t.diagnostic(get('#toast').textContent+' / '+old+' → '+target());
  assert.equal(target(),old);assert.equal(storage.get('lineup-roster'),undefined);
});
for(const modifier of ['ctrlKey','metaKey'])test(''+modifier+' + X should leave assignments untouched',async()=>{
  let {ctx:c,load,key}=setup();await load();key('Digit1');key('KeyX',{[modifier]:true});
  assert.deepEqual([...c.getActiveTab().assignments],[0]);
});
test('undoing rejection should restore both assigned students',async()=>{
  let {ctx:c,load,key}=setup();await load();['Digit1','Digit2','KeyX','KeyX'].forEach(x=>key(x));
  assert.deepEqual([...c.getActiveTab().assignments],[0,1]);
});
test('preserve extension after prefix and final path sanitization',async()=>{
  let {ctx:c}=setup();let name=c.prefixedOutputFileName('Student123','A'.repeat(90)+'.MP4');
  assert.equal(c.splitOutputFileName(name).extension,'.MP4');
});
test('manual frame rate survives JSON restore',async()=>{
  let {ctx:c,load}=setup();await load();let tab=c.getActiveTab();
  c.applyImportedState(tab,{fps:60,fpsMode:'manual'});assert.equal(tab.fpsMode,'manual');
});
test('two destinations, simulated write failure before move keeps originals',async()=>{
  const {ctx:c,a,load}=setup();await load(2);
  let removes=0,attempts=0;
  for(const x of a.tabs){
    x.assignments=[0];x.fileHandle={getFile:async()=>x.file,remove:async()=>{removes++;}};
    x.parentDirectoryHandle={getFileHandle:async()=>x.fileHandle};
  }
  a.organizationOutputDirectoryHandle=directory();
  const copy=c.copyFileVerified;
  c.copyFileVerified=async(...args)=>{if(++attempts===2)throw new Error('simulated disk full');return copy(...args);};
  const r=await c.performOrganization(c.buildOrganizationPlan({action:'move',mode:'folder'}));
  assert.equal(r.copiedFiles,1);assert.equal(r.errors[0],'simulated disk full');
  assert.equal(removes,0);assert.equal(r.retainedSources,2);
});
test('validate offline shell against local files and expected MIME types',async t=>{
  const context=vm.createContext({URL,Response,self:{registration:{scope:'https://example.invalid/'},addEventListener(){}}});
  vm.runInContext(readFileSync('sw.js','utf8'),context);
  const list=vm.runInContext('APP_SHELL_URLS',context);
  const types={css:'text/css',js:'text/javascript',html:'text/html',webmanifest:'application/manifest+json',png:'image/png'};
  for(const path of list){
    const file=new URL(path).pathname.slice(1)||'index.html';
    await context.validateShellResponse(path,new Response(readFileSync(file),{headers:{'Content-Type':types[file.split('.').at(-1)]}}));
  }
  const manifestURL = list.find(url => new URL(url).pathname.endsWith('/manifest.webmanifest'));
  const binaryManifest = body => new Response(body, {headers: {'Content-Type': 'application/octet-stream'}});
  await context.validateShellResponse(manifestURL,binaryManifest(readFileSync('manifest.webmanifest')));
  await assert.rejects(context.validateShellResponse(manifestURL,binaryManifest('not JSON')), /Invalid manifest JSON/);
  await assert.rejects(context.validateShellResponse(manifestURL,binaryManifest('{}')), /Manifest build mismatch/);
  t.diagnostic('Checked '+list.length+' offline resources');
});
test('delivery filters 60 clips down to 14 assigned copies and never enables move',async()=>{
  let {ctx:c,a,get,load}=setup();await load(60);
  a.tabs.forEach((x,i)=>Object.assign(x,{assignments:i<10?[0]:i<12?[0,1]:[],starred:i>=12&&i<20,rejected:i>=20&&i<50}));
  a.tabs[20].assignments=[0]; // reversible rejection must remain excluded
  a.delivery=true;
  let p=c.buildOrganizationPlan({action:'move'});
  assert.equal(p.totalCopies,14);assert.equal(p.items.length,12);
  assert.equal(p.action,'copy');assert.ok(p.items.every(x=>!x.deleteSource&&!x.tab.rejected));
  get('#recipient').value='1';assert.equal(c.buildOrganizationPlan().totalCopies,2);
  get('#recipient').value='0';assert.equal(c.buildOrganizationPlan().totalCopies,12);
});
test('Enter keeps an unassigned clip, X advances and undo returns to the affected clip',async()=>{
  const {ctx:c,a,key,load}=setup();await load(3);key('Enter');
  assert.ok(a.tabs[0].kept);assert.equal(a.activeTabId,2);
  key('Digit1');key('KeyX');assert.equal(a.activeTabId,3);key('KeyZ',{metaKey:true});
  assert.equal(a.activeTabId,2);assert.equal(c.getActiveTab().rejected,false);
  assert.deepEqual([...c.getActiveTab().assignments],[0]);
});
test('old or mismatched roster is quarantined instead of delivering by slot',async()=>{
  const {ctx:c,a,load}=setup();await load();
  const t=c.createTab(file(5));c.hydrateTab(t,{assignments:[0],roster:Array(8).fill('other'),sessionId:'foreign'});
  c.restoreRoster([t]);a.tabs.push(t);a.delivery=true;
  assert.equal(c.buildOrganizationPlan().totalCopies,0);assert.deepEqual([...t.pendingNames],['other']);
});
test('appended older clip should appear first in chronological mode',async()=>{
  let {ctx:c,a,load}=setup();await load(60);await c.addFiles([file(0,'EARLY.mp4',10)]);
  assert.equal(a.tabs[0].fileName,'EARLY.mp4');
});
test('same timestamp uses natural filename order',async()=>{
  let {ctx:c,a}=setup();await c.addFiles(['2','10','1'].map(n=>file(0,'wave'+n+'.mp4',10)));
  assert.equal(a.tabs[1].fileName,'wave2.mp4');
});
test('reopening a rejected clip from a different roster keeps it rejected and unassigned',async()=>{
  const {ctx:c,a,load}=setup();
  await load(2);
  const other=c.createTab(file(8));
  c.hydrateTab(other,{sessionId:'different',roster:Array(8).fill('舊名單'),assignments:[1],rejected:true});
  c.restoreRoster([other]);
  assert.equal(other.rejected,true);
  assert.equal(other.assignments.length,0);
  assert.equal(other.pendingNames[0],'舊名單');
  a.tabs.push(other);
  a.delivery=true;
  assert.equal(c.buildOrganizationPlan().items.length,0);
});

test('undo follows drawing order across visible frames and clear preserves offscreen marks',async()=>{
  const {ctx,a,load}=setup();
  await load();
  a.annotations=[
    {timestamp:1,elements:[{drawOrder:1},{drawOrder:3}]},
    {timestamp:2,elements:[{drawOrder:2}]},
    {timestamp:2.5,strokes:[{}]},
    {timestamp:3.51,elements:[{}]}
  ];
  a.video.currentTime=2.25;
  ctx.undoAnnotation();
  assert.equal(a.annotations[0].elements.length,1);
  ctx.undoAnnotation();
  assert.equal(a.annotations[1].timestamp,2.5);
  ctx.clearVisibleAnnotations();
  assert.deepEqual([...a.annotations.map(group=>group.timestamp)],[3.51]);
});

test('flat download plan emits all copies once, collision safe, excludes rejected and pending, keeps original file',async()=>{
  const {ctx:c,a,load}=setup();await load(60);a.delivery=true;
  for(const tab of a.tabs) Object.assign(tab,{assignments:[0,1],fileName:'same.MP4'});
  a.tabs[0].rejected=true;
  a.tabs[1].pendingNames=['old'];
  const entries=c.deliveryDownloads(c.buildOrganizationPlan());
  assert.equal(entries.length,116);
  assert.equal(entries[0].name,'學員1_same.MP4');
  assert.equal(entries[2].name,'學員1_same (2).MP4');
  assert.equal(entries[0].file,a.tabs[2].file);
  assert.equal(new Set(entries.map(x=>x.name)).size,116);
  assert.ok(entries.every(x=>x.name.endsWith('.MP4')));
});
test('delivery mode uses capabilities first and keeps mobile CSV fallback',()=>{
  const {ctx:c}=setup();
  c.HTMLAnchorElement=class {get download(){return '';}};
  c.navigator.userAgent='Macintosh Version/18.0 Safari/605.1.15';
  assert.equal(c.downloadMode(),'local');
  c.navigator.userAgent='iPhone Safari/605.1.15';
  assert.equal(c.downloadMode(),'csv');
  c.isSecureContext=true;c.showDirectoryPicker=()=>{};
  assert.equal(c.downloadMode(),'direct');
});

test('Finder delivery is limited to Mac Safari, including when directory access is unavailable',()=>{
  const {ctx:c}=setup();
  const mac='Macintosh AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15';
  c.navigator.userAgent=mac;
  assert.equal(c.supportsFinderExport(),true);
  c.navigator.platform='MacIntel';
  c.navigator.maxTouchPoints=5;
  assert.equal(c.supportsFinderExport(),false);
  c.navigator.maxTouchPoints=0;
  c.navigator.userAgent='iPhone Version/18.0 Mobile Safari/604.1';
  assert.equal(c.isSafari(),true);
  assert.equal(c.supportsFinderExport(),false);
  for (const ua of ['Macintosh Chrome/135.0 Safari/537.36','Macintosh Chrome/135.0 Safari/537.36 Edg/135.0','Macintosh Firefox/125.0','iPhone CriOS/135.0 Mobile Safari/604.1','Android Version/4.0 Chrome/128.0 Safari/537.36']) {
    c.navigator.userAgent=ua;
    assert.equal(c.isSafari(),false,ua);
    assert.equal(c.supportsFinderExport(),false,ua);
  }
});

test('video zoom clamps both limits, anchors at cursor, keeps panning within the source',()=>{
  const {ctx:c,a}=setup();
  const normal=a.stageView;
  const start=c.stageViewAt(normal,4,.75,.2);
  assert.equal(start.x+.75/start.scale,.75);
  assert.equal(start.y+.2/start.scale,.2);
  const more=c.stageViewAt(start,128,.75,.2);
  assert.equal(more.scale,32);
  assert.equal(more.x+.75/more.scale,.75);
  const edge=c.stageViewAt(more,32,0,0,-100,100);
  assert.equal(edge.x,1-1/32);
  assert.equal(edge.y,0);
  assert.deepEqual({...c.stageViewAt(edge,.05,.6,.4)},{scale:1,x:0,y:0});
});
test('vertical drags lock out seeks, preserve playback and reset on clip change',async()=>{
  const {ctx:c,a,load,get}=setup();await load(2);
  get('#stage').getBoundingClientRect=()=>({left:0,top:0,width:800,height:450});
  const e={pointerId:1,pointerType:'mouse',button:0,clientX:400,clientY:225,preventDefault(){}};
  a.video.paused=false;
  c.beginStageScrub(e);
  c.moveStageScrub({...e,clientY:205});
  c.finishStageScrub({...e,clientX:700,clientY:109});
  assert.equal(a.stageView.scale,2);
  assert.equal(a.video.paused,false);
  assert.equal(a._stageScrubPendingFrame,null);
  c.beginStageScrub(e);
  c.moveStageScrub({...e,clientY:110});
  c.finishStageScrub(null,true);
  assert.equal(a.stageView.scale,2);
  await c.activateTab(a.tabs[1].id);
  assert.equal(a.stageView.scale,1);
});

test('native Mac window detection excludes ordinary and maximized windows',()=>{
  const {ctx:c}=setup();
  const screen={width:1512,height:982,availHeight:900};
  const full=(outerWidth,outerHeight)=>c.macWindowIsFull({outerWidth,outerHeight,screen});
  assert.equal(full(1512,982),true);
  assert.equal(full(1512,950),true);
  assert.equal(full(1512,900),false);
  assert.equal(full(820,982),false);
  assert.equal(full(0,0),null);
});
test('Mac Safari scrubs with no animation callbacks and coalesces pending seeks',async()=>{
  const {ctx:c,a,load,get}=setup();
  c.navigator.userAgent='Macintosh AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15';
  await load(2);
  get('#stage').getBoundingClientRect=()=>({left:0,top:0,width:800,height:450});
  const event={pointerId:1,pointerType:'mouse',button:0,clientX:400,clientY:220,preventDefault(){}};
  c.beginStageScrub(event);
  c.moveStageScrub({...event,clientX:450});
  let tick;
  const schedule=c.setTimeout;
  c.setTimeout=(fn,ms)=>{if(ms===100) tick=fn;return schedule(fn,ms);};
  assert.ok(a.video.currentTime>0.28);
  a.video.seeking=true;
  c.moveStageScrub({...event,clientX:480});
  c.moveStageScrub({...event,clientX:505});
  tick();
  assert.ok(a.video.currentTime>0.6);
  c.finishStageScrub({...event,clientX:520});
  assert.equal(a._stageScrubPendingFrame,null);
  assert.ok(a.video.currentTime>0.72);
  await c.activateTab(a.tabs[1].id);
  tick();
  assert.equal(a.video.currentTime,0);
});
