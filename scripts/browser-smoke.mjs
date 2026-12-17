// Run against a local, disposable build only. Never opens a production site.
import assert from 'node:assert/strict';
import { chromium } from '../.qa/node_modules/playwright-core/index.mjs';

const browser=await chromium.launch({channel:'chrome',headless:true});
try {
  const page=await browser.newPage({viewport:{width:1363,height:936}});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  page.setDefaultTimeout(8000);
  await page.goto('http://127.0.0.1:8080/');
  // Create one small, moving video locally and reuse its bytes as 60 distinct files.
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
  await page.locator('#videoInput').setInputFiles(files);
  const waitVideo=()=>page.waitForFunction(()=>document.querySelector('#video').readyState>=2);
  await waitVideo();
  assert.equal(await page.locator('.session-item').count(),60);
  if (!await page.locator('#sessionPanel').isVisible()) await page.click('#btnSession');
  async function layout() {
    await page.waitForFunction(()=>{
      const v=document.querySelector('#video').getBoundingClientRect();
      const p=document.querySelector('#stageWrapper').getBoundingClientRect();
      return v.width>400 && Math.abs(v.width-Math.min(p.width,p.height*16/9))<2;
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
  }
  await page.hover('#stage');
  await page.waitForSelector('#tip:not(.hidden)');
  assert.match(await page.innerText('#tip'),/逐格/);
  await page.keyboard.press('Space');
  await page.waitForFunction(()=>document.querySelector('#video').currentTime>0.1);
  assert.equal(await page.locator('#tip').isVisible(),false);
  await page.keyboard.press('Space');
  await page.keyboard.press('1');
  await page.keyboard.press('2');
  await page.keyboard.press('Enter');
  await waitVideo();
  assert.equal(await page.innerText('#position'),'2 / 60');
  await page.keyboard.press('x');
  await waitVideo();
  await page.click('#deliver');
  assert.match(await page.innerText('#deliverySize'),/2 份/);
  await page.click('#btnCancelOrganize');
  await page.click('#btnPresentation');
  await page.waitForFunction(()=>{
    const v=document.querySelector('#video').getBoundingClientRect();
    return Math.abs(v.left+v.right-innerWidth)<2;
  });
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
