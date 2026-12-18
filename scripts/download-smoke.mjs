// Disposable browser profiles and synthetic local video only.
import {checkFullscreen} from './fullscreen-smoke.mjs';
import {checkResize} from './resize-smoke.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {webkit,chromium} from '../.qa/node_modules/playwright-core/index.mjs';

const bytes=readFileSync('.qa/ramp.mp4');
const useWebKit=process.argv.includes('--webkit');
const browser=useWebKit ? await webkit.launch() : await chromium.launch({channel:'chrome'});
try {
  await checkResize(browser,bytes);
  await checkFullscreen(browser);
  const page=await browser.newPage({acceptDownloads:true,viewport:{width:1024,height:680}});
  if (!useWebKit) await page.addInitScript(()=>Object.defineProperty(window,'showDirectoryPicker',{value:undefined}));
  const errors=[],downloads=[],external=[];
  page.on('pageerror',e=>{console.error(e);errors.push(e.message);});
  page.on('download',d=>downloads.push(d));
  page.on('request',r=>{
    const url=new URL(r.url());
    if(url.protocol.startsWith('http') && (url.hostname!=='127.0.0.1'||r.method()!=='GET')) external.push(r.url());
  });
  page.setDefaultTimeout(15000);
  await page.goto('http://127.0.0.1:8080/');
  assert.equal(await page.isVisible('#helperHint'),useWebKit);
  assert.match(await page.innerText('#browserAdvice'),useWebKit ? /建議.*Chrome.*Edge/ : /無法自動建立/);
  assert.equal(await page.isVisible('#getHelper'),useWebKit);
  if (useWebKit) {
    assert.match(await page.innerText('#helperHint'),/僅 Mac 版 Safari/);
    await page.click('#getHelper');
    const dialog=await page.innerText('#helperDialog');
    for (const phrase of ['早期測試','尚未經 Apple 公證','系統設定 → 隱私權與安全性','強制打開','停止開啟']) {
      assert.ok(dialog.includes(phrase),phrase);
    }
    assert.equal(await page.getAttribute('#helperDownload','href'),
      'https://github.com/zzzhilu/LineUp/releases/download/helper-early/LineUp-Helper.zip');
    assert.equal(downloads.length,0);
    await page.click('#helperDialog header button');
    assert.equal(await page.isVisible('#helperDialog'),false);
  }
  await page.click('#downloadGuide summary');
  assert.match(await page.innerText('#landingGuide'),/專用資料夾/);
  const names=['A',...Array.from({length:59},(_,i)=>'B'+String(i+1).padStart(2,'0'))];
  await page.locator('#videoInput').setInputFiles(names.map(n=>({name:n+'.mp4',mimeType:'video/mp4',buffer:bytes})));
  await page.waitForSelector('.session-item');
  await page.waitForFunction(()=>document.querySelector('#video').readyState>=2);
  const stage=await page.locator('#stage').boundingBox();
  const x=Math.round(stage.x+stage.width*.65),y=Math.round(stage.y+stage.height*.65);
  const drag=async (dx,dy)=>{
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x+dx,y+dy,{steps:6});
    await page.mouse.up();
  };
  const before=await page.locator('#video').evaluate(v=>[v.paused,v.currentTime]);
  await drag(6,-116);
  assert.match(await page.innerText('#resetZoom'),/^2×/);
  assert.deepEqual(await page.locator('#video').evaluate(v=>[v.paused,v.currentTime]),before);
  const zoomed=await page.locator('#video').boundingBox();
  assert.ok(Math.abs(zoomed.width/stage.width-2)<0.01);
  assert.ok(Math.abs((x-zoomed.x)/2-(x-stage.x))<2);
  await page.keyboard.down('Shift');
  await drag(33,10);
  await page.keyboard.up('Shift');
  assert.ok(Math.abs((await page.locator('#video').boundingBox()).x-zoomed.x-33)<2);
  await drag(0,143);
  assert.equal(await page.isVisible('#resetZoom'),false);
  await page.click('.roster-button[data-student-index="1"]');
  await page.click('.roster-button[data-student-index="2"]');
  await page.click('#deliver');
  assert.equal(await page.isEnabled('#btnStartOrganize'),false);
  assert.equal(await page.isVisible('#exportFinder'),useWebKit);
  if (useWebKit) {
    await page.click('#helperHow');
    assert.ok(await page.isVisible('#helperDialog'));
    await page.keyboard.press('Escape');
    await page.locator('#helperDialog').waitFor({state:'hidden'});
    assert.ok(await page.isVisible('#organizeDialog'));
    // Loose files must not export an unusable manifest or start video downloads.
    await page.click('#exportFinder');
    assert.match(await page.innerText('#finderStatus'),/開啟資料夾/);
    assert.equal(downloads.length,0);
  }
  await page.check('#confirmDownloads');
  await page.selectOption('#recipient','0');
  assert.equal(await page.isChecked('#confirmDownloads'),false);
  await page.selectOption('#recipient','all');
  await page.check('#confirmDownloads');
  assert.match(await page.innerText('#deliverySize'),/2 份/);
  await page.screenshot({path:'.qa/screens/download.png'});
  await page.click('#btnStartOrganize');
  await page.waitForSelector('#btnStartOrganize[data-state=done]');
  assert.match(await page.innerText('#organizeProgressTitle'),/2 \/ 2/);
  const verify=async (i,name)=>{
    if (!downloads[i]) await page.waitForEvent('download');
    const d=downloads[i];
    assert.equal(d.suggestedFilename(),name);
    assert.deepEqual(readFileSync(await d.path()),bytes);
  };
  await verify(0,'學員1_A.mp4');
  await verify(1,'學員2_A.mp4');
  await page.click('#downloadReview summary');
  await page.locator('#downloadRetries button').first().click();
  await verify(2,'學員1_A.mp4');
  await page.click('#btnStartOrganize');
  await page.click('#deliver');
  assert.equal(await page.isChecked('#confirmDownloads'),false);
  await page.click('#listOnly');
  if(!downloads[3]) await page.waitForEvent('download');
  assert.match(downloads[3].suggestedFilename(),/交片清單.csv/);
  await page.click('#btnCancelOrganize');
  for(let i=1;i<names.length;i++){
    await page.keyboard.press('ArrowDown');
    await page.waitForFunction(n=>document.querySelector('#position').textContent===n+' / 60',i+1);
    await page.keyboard.press('1');
  }
  await page.click('#deliver');
  assert.match(await page.innerText('#deliverySize'),/60 支影片 → 61 份/);
  await page.check('#confirmDownloads');
  await page.click('#btnStartOrganize');
  await page.waitForSelector('#btnStartOrganize[data-state=done]',{timeout:65000});
  assert.match(await page.innerText('#organizeProgressTitle'),/61 \/ 61/);
  await verify(4,'學員1_A.mp4');
  await verify(5,'學員2_A.mp4');
  for(let i=1;i<60;i++) await verify(5+i,'學員1_'+names[i]+'.mp4');
  assert.equal(downloads.length,65);
  await page.click('#btnStartOrganize');
  await page.click('#deliver');
  await page.check('#confirmDownloads');
  await page.click('#btnStartOrganize');
  await page.click('#stopDownloads');
  await page.waitForSelector('#btnStartOrganize[data-state=done]');
  assert.match(await page.innerText('#organizeProgressTitle'),/已停止/);
  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
  console.log('Local downloads verified',browser.browserType().name(),downloads.length);
} finally { await browser.close(); }
