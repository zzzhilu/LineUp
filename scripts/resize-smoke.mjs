// Resize the actual browser viewport. Desktop full-screen transitions can
// interrupt a pointer sequence before the page receives the last pointerup.
import assert from 'node:assert/strict';

export async function checkResize(browser,bytes) {
  const page=await browser.newPage({viewport:{width:1200,height:790}});
  page.setDefaultTimeout(8000);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  const ready=()=>page.waitForFunction(()=>{
    const v=document.querySelector('#video');
    return v.readyState>=2 && !v.seeking;
  });
  const idle=()=>page.evaluate(()=>!APP._stageScrubbing && !APP._timelineScrubbing && !APP.isDrawing);
  const resize=async (width,height)=>{
    await page.setViewportSize({width,height});
    await page.waitForFunction(([w,h])=>{
      const box=id=>document.getElementById(id).getBoundingClientRect();
      const wrap=box('stageWrapper'),stage=box('stage'),overlay=box('annotationCanvas');
      const video=document.getElementById('video');
      const fitted=Math.min(wrap.width,wrap.height*video.videoWidth/video.videoHeight);
      return innerWidth===w && innerHeight===h && stage.width>100 && stage.height>50 &&
        Math.abs(stage.width-fitted)<2 && Math.abs(stage.width-overlay.width)<1 &&
        Math.abs(document.getElementById('annotationCanvas').width-stage.width)<2;
    },[width,height]);
  };
  const start=async (selector,dx,dy)=>{
    const box=await page.locator(selector).boundingBox();
    const x=Math.round(box.x+box.width/2),y=Math.round(box.y+box.height/2);
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x+dx,y+dy,{steps:4});
  };
  const scan=async direction=>{
    const time=await page.locator('#video').evaluate(v=>v.currentTime);
    await start('#stage',direction*36,2);
    await page.mouse.up();
    await page.waitForFunction(([t,d])=>{
      const v=document.querySelector('#video');
      return v.paused && !v.seeking && (v.currentTime-t)*d>0.01;
    },[time,direction]);
    assert.ok(await idle());
  };
  try {
    await page.goto('http://127.0.0.1:8080/');
    await page.locator('#videoInput').setInputFiles(['A','B'].map(name=>({name:name+'.mp4',mimeType:'video/mp4',buffer:bytes})));
    await page.waitForSelector('.session-item');
    await ready();
    for(const [w,h] of [[910,600],[630,550],[1440,900],[1024,680]]) {
      await resize(w,h);
      await scan(1);
      await scan(-1);
    }
    console.log('Normal viewport resize and bidirectional scrubbing passed');
    await start('#stage',0,-116);
    await page.mouse.up();
    for (const width of [1080,1160,1260,1440]) {
      await page.setViewportSize({width,height:760});
    }
    await resize(1512,982);
    await page.waitForFunction(()=>Math.abs(APP.stageView.scale-2)<0.02);
    await scan(1);
    console.log('Full-size viewport retains zoom and responds to scrubbing');
    // Deliberately withhold release until after checking the new geometry.
    await start('#stage',20,1);
    await resize(980,660);
    assert.ok(await idle(),'stage capture remained active after resize');
    await page.mouse.up();
    await scan(1);
    for (const type of ['fullscreenchange','webkitfullscreenchange']) {
      await start('#stage',0,-80);
      assert.ok(await page.evaluate(()=>APP.stageView.scale>2.1));
      await page.evaluate(name=>document.dispatchEvent(new Event(name)),type);
      assert.ok(await idle(),'zoom gesture still active after '+type);
      assert.ok(await page.evaluate(()=>Math.abs(APP.stageView.scale-2)<0.02));
      await page.mouse.up();
    }
    await start('#timeline',45,0);
    await resize(1366,820);
    assert.ok(await idle(),'timeline capture remained active after resize');
    await page.mouse.up();
    await ready();
    await scan(-1);
    await page.click('[data-tool="line"]');
    await start('#annotationCanvas',40,24);
    await resize(920,640);
    assert.ok(await idle(),'drawing capture remained active after resize');
    await page.mouse.up();
    await page.keyboard.press('Escape');
    await scan(1);
    await page.keyboard.press('ArrowDown');
    await page.waitForFunction(()=>document.querySelector('#position').textContent==='2 / 2');
    await ready();
    await scan(1);
    assert.deepEqual(errors,[]);
    console.log('Interrupted stage, timeline, drawing and clip navigation passed');
  } finally { await page.close(); }
}
