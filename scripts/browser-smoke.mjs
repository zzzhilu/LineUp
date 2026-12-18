// Run against a local, disposable build only. Never opens a production site.
import { mkdirSync, readFileSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { chromium } from '../.qa/node_modules/playwright-core/index.mjs';

// Luma changes by 10 per frame, so reading decoded pixels detects off-by-one seeks.
mkdirSync('.qa/screens',{recursive:true});
execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i',
  "nullsrc=size=320x180:rate=60:duration=5,geq=lum='16+mod(N,20)*10':cb=128:cr=128",
  '-c:v','libx264','-pix_fmt','yuv420p','-crf','10','-threads','2','-y','.qa/ramp.mp4']);
const mp4=readFileSync('.qa/ramp.mp4');
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
  const page=await browser.newPage({viewport:{width:1363,height:936}});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  page.setDefaultTimeout(8000);
  await page.goto('http://127.0.0.1:8080/');
  assert.equal(await page.isVisible('#helperHint'),false);
  assert.equal(await page.locator('#options #exportFinder').count(),0);
  for (const [width,height] of [[375,667],[1024,650],[1363,936]]) {
    await page.setViewportSize({width,height});
    const notice=page.locator('.browser-note');
    assert.match(await notice.innerText(),/Chrome.*Edge/);
    const box=await notice.boundingBox();
    const launch=await page.locator('#btnOpenSession').boundingBox();
    assert.ok(box.x>=0 && box.x+box.width<=width && box.y>=0 && box.y+box.height<=launch.y && launch.y<height);
    assert.ok(await page.locator('#landing').evaluate(e=>e.scrollWidth<=e.clientWidth));
  }
  await page.screenshot({path:'.qa/screens/landing.png'});
  // Create one small, moving video locally and reuse its bytes for the rest of the playlist.
  const bytes=await page.evaluate(async()=>{
    const canvas=document.createElement('canvas');
    canvas.width=320;canvas.height=180;
    const ctx=canvas.getContext('2d');
    const stream=canvas.captureStream(30);
    const chunks=[];
    const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'});
    recorder.ondataavailable=e=>chunks.push(e.data);
    const done=new Promise(resolve=>{recorder.onstop=resolve;});
    recorder.start();
    for (let i=0; i<45; i++) {
      ctx.fillStyle=i%2 ? 'orange':'blue';
      ctx.fillRect(0,0,320,180);
      await new Promise(resolve=>setTimeout(resolve,35));
    }
    recorder.stop();
    await done;
    stream.getTracks().forEach(track=>track.stop());
    return Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()));
  });
  const files=Array.from({length:60},(_,i)=>({name:'surf'+(i+1)+'.webm',mimeType:'video/webm',buffer:Buffer.from(bytes)}));
  for (let i=0;i<2;i++) files[i]={name:'surf'+(i+1)+'.mp4',mimeType:'video/mp4',buffer:mp4};
  await page.locator('#videoInput').setInputFiles(files);
  const waitVideo=()=>page.waitForFunction(()=>document.querySelector('#video').readyState>=2);
  await waitVideo();
  assert.equal(await page.locator('.session-item').count(),60);
  await page.click('#editRoster');
  const fields=page.locator('#rosterFields input');
  assert.equal(await fields.count(),8);
  for(const root of ['#rosterList','#rosterFields']) {
    const colors=await page.locator(root+' .roster-key').evaluateAll(keys=>keys.map(k=>getComputedStyle(k).backgroundColor));
    assert.equal(new Set(colors).size,8);
    assert.deepEqual(colors.slice(0,4),['rgb(255, 0, 0)','rgb(255, 255, 0)','rgb(0, 0, 255)','rgb(255, 255, 255)']);
  }
  for(let i=0;i<8;i++) assert.equal(await fields.nth(i).inputValue(),'學員'+(i+1));
  await fields.first().fill('學員2');
  await page.click('#rosterForm button[type=submit]');
  assert.ok(await page.locator('#rosterDialog').isVisible());
  await fields.first().fill('小安');
  await page.click('#rosterForm button[type=submit]');
  assert.equal(await page.locator('.roster-name').first().innerText(),'小安');
  await page.click('#editRoster');
  await fields.first().fill('未儲存');
  await page.click('#cancelRoster');
  assert.equal(await page.locator('.roster-name').first().innerText(),'小安');
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('#sessionPanel').isVisible());
  assert.ok(await page.locator('#toolRail').isVisible());
  async function layout() {
    await page.waitForFunction(()=>{
      const v=document.querySelector('#video').getBoundingClientRect();
      const p=document.querySelector('#stageWrapper').getBoundingClientRect();
      return v.width>400 && Math.abs(v.height-v.width*9/16)<1 && Math.abs(v.width-Math.min(p.width,p.height*16/9))<2;
    });
    const visible=await page.evaluate(()=>{
      const rect=id=>document.getElementById(id).getBoundingClientRect();
      const v=rect('video'),canvas=rect('annotationCanvas'),p=rect('stageWrapper');
      const list=rect('sessionList'),org=rect('btnOrganize');
      return {
        inView:v.y>=0 && v.bottom<=innerHeight && v.x>=0 && v.right<=innerWidth,
        centered:Math.abs((p.left+p.right)-(v.left+v.right))<2 && Math.abs((p.top+p.bottom)-(v.top+v.bottom))<2,
        aligned:Math.abs(v.width-canvas.width)<1 && Math.abs(v.height-canvas.height)<1,
        scrollable:list.height>0 && document.getElementById('sessionList').scrollHeight>list.height,
        organize:org.height>0 && org.bottom<innerHeight,
        header:rect('deliver').right<=innerWidth,
        size:[innerWidth,innerHeight,Math.round(v.width),Math.round(v.height)]
      };
    });
    console.log(visible);
    for (const flag of ['inView','centered','aligned','scrollable','organize','header']) assert.ok(visible[flag],flag);
  }
  for (const [width,height] of [[1363,936],[1280,720],[1440,900],[1024,768],[1920,1080]]) {
    await page.setViewportSize({width,height});
    await layout();
    if (width===1024) await page.screenshot({path:'.qa/screens/compact.png'});
  }
  await page.waitForFunction(()=>document.querySelector('#fpsIndicator option:checked').textContent.includes('原生 · 60'));
  await page.waitForSelector('#toast.hidden',{state:'attached'});
  await page.mouse.move(1,1); // Leave the stage after closing the centered roster dialog.
  await page.hover('#stage');
  await page.waitForSelector('#tip:not(.hidden)');
  assert.match(await page.innerText('#tip'),/逐格/);
  await page.screenshot({path:'.qa/screens/hover.png'});
  const stage=await page.locator('#stage').boundingBox();
  const x=stage.x+stage.width/2, y=stage.y+stage.height/2;
  const verifyFrame=async n=>{
    await page.waitForFunction(n=>{
      const video=document.querySelector('#video');
      return !video.seeking && video.readyState>=2 && Math.abs(video.currentTime-n/60)<0.001;
    },n);
    const luma=await page.evaluate(()=>{
      const ctx=document.createElement('canvas').getContext('2d');
      ctx.drawImage(document.querySelector('#video'),0,0,1,1);
      return ctx.getImageData(0,0,1,1).data[0];
    });
    console.log('Frame',n,'decoded grey level',luma);
    assert.ok(Math.abs(luma-(n%20)*10*255/219)<5);
    assert.equal(await page.innerText('#frameNumber'),'F '+String(n).padStart(6,'0'));
  };
  await page.mouse.move(x,y);
  await page.mouse.down();
  assert.equal(await page.locator('#tip').isVisible(),false);
  await page.mouse.move(x+63,y,{steps:6});
  await verifyFrame(12);
  await page.mouse.move(x+23,y-120,{steps:5});
  await page.mouse.up();
  await verifyFrame(4);
  assert.equal(await page.isVisible("#resetZoom"),false);
  await page.keyboard.press('ArrowLeft');
  await verifyFrame(3);
  await page.keyboard.press('ArrowRight');
  await verifyFrame(4);
  await page.keyboard.press('Space');
  await page.waitForFunction(()=>document.querySelector('#video').currentTime>0.1);
  assert.equal(await page.locator('#tip').isVisible(),false);
  await page.keyboard.press('Space');
  await page.keyboard.press('1');
  await page.keyboard.press('2');
  await page.keyboard.press('Enter');
  await waitVideo();
  assert.equal(await page.innerText('#position'),'2 / 60');
  await page.keyboard.press('Shift+ArrowRight');
  await verifyFrame(10);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  for (const key of ['F5','Control+r','Meta+r']) {
    await page.keyboard.press(key);
    assert.match(await page.innerText('#toast'), /保留目前畫面/);
    await verifyFrame(10);
  }
  await page.reload();
  await waitVideo();
  assert.equal(await page.innerText('#position'),'2 / 60');
  await verifyFrame(10);
  assert.equal(await page.locator('.roster-name').first().innerText(),'小安');
  page.once('dialog', dialog => dialog.dismiss());
  await page.click('#returnHome');
  assert.ok(await page.locator('#workspace').isVisible());
  await page.keyboard.press('x');
  await waitVideo();
  await page.click('#deliver');
  assert.match(await page.innerText('#deliverySize'),/2 份/);
  assert.equal(await page.isVisible('#exportFinder'),false);
  await page.screenshot({path:'.qa/screens/delivery.png'});
  await page.click('#btnCancelOrganize');
  await page.locator('.session-item-name').first().click();
  await waitVideo();
  assert.equal(await page.innerText('#position'),'1 / 60');
  await page.locator('.session-open').first().focus();
  await page.keyboard.press('Space');
  await page.waitForFunction(()=>!document.querySelector('#video').paused);
  await page.locator('#btnReject').focus();
  await page.keyboard.press('Space');
  await page.waitForFunction(()=>document.querySelector('#video').paused);
  assert.equal(await page.innerText('#position'),'1 / 60');
  assert.equal(await page.getAttribute('#btnReject','aria-pressed'),'false');
  await page.click('#openOptions');
  await page.uncheck('[data-pref="hints"]');
  await page.click('#options .apply');
  await page.hover('#stage');
  await page.waitForTimeout(950);
  assert.equal(await page.locator('#tip').isVisible(),false);
  await page.click('#btnPresentation');
  await page.waitForFunction(()=>{
    const v=document.querySelector('#video').getBoundingClientRect();
    return Math.abs(v.left+v.right-innerWidth)<2;
  });
  await page.keyboard.press('Escape');
  await page.locator('#returnHome').waitFor({state:'visible'});
  page.once('dialog', dialog => dialog.accept());
  await page.click('#returnHome');
  await page.locator('#landing').waitFor({state:'visible'});
  await page.reload();
  await page.locator('#landing').waitFor({state:'visible'});
  // Verify the exported file from a real folder, including a nested source.
  mkdirSync('.qa/lesson/DCIM',{recursive:true});
  copyFileSync('.qa/ramp.mp4','.qa/lesson/DCIM/wave.mp4');
  // Exercise Safari routing in Chromium with a disposable desktop Safari profile.
  const mac=await browser.newPage({
    userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
    viewport:{width:1024,height:680}
  });
  mac.on('pageerror',e=>errors.push(e.message));
  await mac.addInitScript(()=>Object.defineProperty(window,'showDirectoryPicker',{value:undefined}));
  await mac.goto('http://127.0.0.1:8080/');
  assert.ok(await mac.isVisible('#helperHint'));
  await mac.screenshot({path:'.qa/screens/safari-home.png'});
  await mac.click('#getHelper');
  assert.ok(await mac.isVisible('#helperDownload'));
  await mac.screenshot({path:'.qa/screens/helper-dialog.png'});
  await mac.click('#helperDialog header button');
  await mac.locator('#folderInput').setInputFiles('.qa/lesson');
  await mac.waitForSelector('.session-item');
  await mac.waitForFunction(()=>document.querySelector('#video').readyState>=2);
  await mac.click('.roster-button[data-student-index="3"]');
  await mac.click('#deliver');
  assert.match(await mac.innerText('#exportFinder'),/早期測試/);
  assert.match(await mac.innerText('#finderHelp'),/全班/);
  assert.equal(await mac.isEnabled('#btnStartOrganize'),false);
  await mac.screenshot({path:'.qa/screens/safari-delivery.png'});
  await mac.selectOption('#recipient','0');
  const exportEvent=mac.waitForEvent('download');
  await mac.click('#exportFinder');
  const manifestFile=await exportEvent;
  assert.match(manifestFile.suggestedFilename(),/\.lineup$/);
  const manifest=JSON.parse(readFileSync(await manifestFile.path(),'utf8'));
  assert.equal(manifest.sourceFolder,'lesson');
  assert.equal(manifest.clips[0].path,'DCIM/wave.mp4');
  assert.deepEqual(manifest.clips[0].slots,[2]);
  assert.ok(manifest.clips[0].tags.includes('LineUp・學員・學員3'));
  assert.equal(manifest.clips[0].bytes,mp4.length);
  assert.ok(!('annotations' in manifest.clips[0]));
  assert.equal(await mac.isChecked('#confirmDownloads'),false);
  await mac.click('#btnCancelOrganize');
  await mac.click('#deliver');
  assert.equal(await mac.innerText('#finderStatus'),'');
  await mac.close();
  // Also exercise opening an extracted review build from disk.
  await page.goto(new URL('../dist/index.html',import.meta.url).href);
  await page.locator('#videoInput').setInputFiles(files.slice(0,2));
  await waitVideo();
  await page.waitForFunction(()=>document.querySelector('#fpsIndicator option:checked').textContent.includes('原生 · 60'));
  await page.keyboard.press('ArrowRight');
  await verifyFrame(1);
  const bounds=await page.locator('#stage').boundingBox();
  const anchorX=Math.round(bounds.x+bounds.width/2);
  const anchorY=Math.round(bounds.y+bounds.height/2);
  const zoom=async ()=>{
    await page.mouse.move(anchorX,anchorY);
    await page.mouse.down();
    await page.mouse.move(anchorX,anchorY-116,{steps:4});
    await page.mouse.up();
  };
  await zoom();
  await verifyFrame(1);
  await page.click('[data-tool="line"]');
  const canvas = await page.locator('#annotationCanvas').boundingBox();
  const drawLine = async offset => {
    await page.mouse.move(canvas.x+60, canvas.y+offset);
    await page.mouse.down();
    await page.mouse.move(canvas.x+200, canvas.y+offset+50);
    await page.mouse.up();
  };
  await drawLine(60);
  const inkAt=async (x,y)=>page.waitForFunction(({x,y})=>{
    const c=document.querySelector('#annotationCanvas');
    return c.getContext('2d').getImageData(Math.round(x)-4,Math.round(y)-4,9,9).data.some((b,i)=>i%4===3 && b);
  },{x,y});
  await inkAt(130,85);
  await page.screenshot({path:'.qa/screens/zoom.png'});
  const snapshot=page.waitForEvent('download');
  await page.click('#btnSnapshot');
  assert.match((await snapshot).suggestedFilename(),/\.png$/);
  await page.click('#resetZoom');
  await inkAt((130+anchorX-canvas.x)/2,(85+anchorY-canvas.y)/2);
  await verifyFrame(1);
  await page.keyboard.press('Shift+ArrowRight');
  await verifyFrame(11);
  await drawLine(120);
  await page.keyboard.press('ArrowLeft');
  await verifyFrame(10);
  assert.equal(await page.innerText('#annotationCount'),'2 格標註');
  await page.click('#btnUndo');
  assert.equal(await page.innerText('#annotationCount'),'1 格標註');
  await page.click('#btnClearFrame');
  assert.equal(await page.innerText('#annotationCount'),'0 格標註');
  await page.keyboard.press('Escape');
  await zoom();
  await page.keyboard.press('Escape');
  assert.equal(await page.isVisible('#resetZoom'),false);
  await zoom();
  await page.keyboard.press('Enter');
  await waitVideo();
  assert.equal(await page.innerText('#position'),'2 / 2');
  assert.equal(await page.isVisible('#resetZoom'),false);
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
await import('./download-smoke.mjs');
