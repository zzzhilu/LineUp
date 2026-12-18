// Use a real reload and local File objects. Playwright has no macOS window
// controls, so only the native window metrics and resize signals are simulated.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';

export async function checkFullscreen(browser) {
  const safari=browser.browserType().name()==='webkit';
  const page=await browser.newPage({viewport:{width:1152,height:760},screen:{width:1512,height:982}});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  page.setDefaultTimeout(12000);
  let navigations=0;
  page.on('framenavigated',frame=>{if(frame===page.mainFrame()) navigations++;});
  await page.addInitScript(()=>{
    const full=()=>sessionStorage.windowMode==='full';
    Object.defineProperty(window,'outerWidth',{get:()=>full()?screen.width:1180});
    Object.defineProperty(window,'outerHeight',{get:()=>full()?screen.height:820});
  });
  const ready=()=>page.waitForFunction(()=>{
    const v=document.querySelector('#video');
    return navigator.serviceWorker.controller && !document.querySelector('dialog[open]') &&
      APP.tabs.length===2 && v.readyState>=2 && !v.seeking && !getActiveTab().loading;
  });
  const transition=async (mode,reload)=>{
    const before=navigations;
    const loaded=reload?page.waitForEvent('load'):null;
    await page.evaluate(mode=>{
      sessionStorage.windowMode=mode;
      for(let i=0;i<6;i++) window.dispatchEvent(new Event('resize'));
    },mode);
    if(loaded) await loaded;
    await ready();
    // Outwait the resize debounce to catch extra or unintended refreshes.
    await page.waitForTimeout(750);
    assert.equal(navigations,before+Number(reload),mode+' reload count');
  };
  const drag=async(dx,dy)=>{
    const b=await page.locator('#stage').boundingBox();
    const x=Math.round(b.x+b.width/2),y=Math.round(b.y+b.height/2);
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x+dx,y+dy,{steps:4});
  };
  const pixels=async()=>{
    const b=await page.locator('#stage').boundingBox();
    const shot=await page.screenshot({clip:{x:Math.round(b.x+b.width*.65),y:Math.round(b.y+b.height*.4),width:24,height:24}});
    return execFileSync('ffmpeg',['-loglevel','error','-i','pipe:0','-vf','scale=1:1','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],{input:shot})[0];
  };
  const scan=async direction=>{
    const initial=await pixels();
    const time=await page.evaluate(()=>APP.video.currentTime);
    await drag(46*direction,0);
    await page.waitForFunction(([time,d])=>!APP.video.seeking && (APP.video.currentTime-time)*d>0.25,[time,direction]);
    const held=await pixels();
    await page.mouse.up();
    await ready();
    const released=await pixels();
    console.log('Scrub frame pixels before / held / released',initial,held,released);
    assert.ok((held-initial)*direction>45 && Math.abs(held-released)<10);
  };
  try {
    execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i',
      "nullsrc=size=320x180:rate=25:duration=3,geq=lum='16+mod(N,20)*10':cb=128:cr=128",
      '-c:v','libx264','-pix_fmt','yuv420p','-crf','10','-y','.qa/steps.mp4']);
    const buffer=readFileSync('.qa/steps.mp4');
    await page.goto('http://127.0.0.1:8080/');
    await page.locator('#videoInput').setInputFiles(['A','B'].map(name=>({name:name+'.mp4',mimeType:'video/mp4',buffer})));
    await ready();
    await page.waitForFunction(()=>Boolean(getActiveTab().frameIndex));
    await page.keyboard.press('ArrowDown');
    await page.waitForFunction(()=>document.querySelector('#position').textContent==='2 / 2');
    await ready();
    await page.waitForFunction(()=>Boolean(getActiveTab().frameIndex));
    await page.keyboard.press('1');
    await drag(0,-116);
    await page.mouse.up();
    await transition('normal',false);
    await transition('full',safari);
    assert.equal(await page.innerText('#position'),'2 / 2');
    assert.deepEqual(await page.evaluate(()=>getActiveTab().assignments),[0]);
    assert.equal(await page.evaluate(()=>APP.stageView.scale),2);
    await scan(1);
    const time=await page.evaluate(()=>APP.video.currentTime);
    await transition('normal',safari);
    assert.ok(Math.abs(await page.evaluate(()=>APP.video.currentTime)-time)<0.005);
    assert.equal(await page.evaluate(()=>APP.stageView.scale),2);
    await scan(-1);
    await page.keyboard.press('ArrowUp');
    await page.waitForFunction(()=>document.querySelector('#position').textContent==='1 / 2');
    await ready();
    await scan(1);
    await page.click('#openOptions');
    await transitionWhileEditing();
    await page.keyboard.press('Escape');
    if(!safari) {
      await page.click('#reviewFullscreen');
      await page.waitForSelector('#reviewFullscreen[aria-pressed=true]');
      assert.ok(await page.isVisible('#toolRail') && await page.isVisible('#sessionList'));
      await page.keyboard.press('f');
      await page.waitForSelector('#reviewFullscreen[aria-pressed=false]');
    }
    assert.deepEqual(errors,[]);
    console.log('Window transitions, preserved review and displayed frame checks passed',navigations);
  } finally { await page.close(); }

  async function transitionWhileEditing(){
    const before=navigations;
    await page.evaluate(()=>{sessionStorage.windowMode='full';window.dispatchEvent(new Event('resize'));});
    await page.waitForTimeout(850);
    assert.ok(await page.isVisible('#options'));
    assert.equal(navigations,before);
  }
}
