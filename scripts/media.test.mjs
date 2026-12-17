import test from 'node:test';
import assert from 'node:assert/strict';
import '../media-index.js';
const media=globalThis.LineUpMedia;
function u32(...words) {
  const bytes=Buffer.alloc(words.length*4);
  words.forEach((word,i)=>bytes.writeUInt32BE(word>>>0,i*4));
  return bytes;
}
function box(type,...parts) {
  const body=Buffer.concat(parts);
  return Buffer.concat([u32(body.length+8),Buffer.from(type),body]);
}
function clip(entries,options={}) {
  const {offsets,edit=0,scale=60000}=options;
  const stts=box('stts',u32(0,entries.length,...entries.flat()));
  const ctts=offsets ? box('ctts',u32(0x01000000,offsets.length,...offsets.flat())) : Buffer.alloc(0);
  const mdia=box('mdia',box('hdlr',u32(0,0),Buffer.from('vide')),box('mdhd',u32(0,0,0,scale)),
    box('minf',box('stbl',stts,ctts)));
  const edts=box('edts',box('elst',u32(0,1,0,edit,65536)));
  const moov=box('moov',box('mvhd',u32(0,3800000000,0,1000)),box('trak',mdia,edts));
  return new File([box('mdat',Buffer.alloc(50)),moov],'clip.mov');
}
test('skip mdat and parse creation date, fractional rate and every display index',async()=>{
  const file=clip([[300,1001]]);
  assert.equal(await media.creationTime(file),(3800000000-2082844800)*1000);
  const {times,fps,variable}=await media.index(file);
  assert.equal(times.length,300);assert.equal(variable,false);
  assert.ok(Math.abs(fps-60000/1001)<1e-6);
  for (let i=0;i<times.length;i++) assert.equal(media.frameAt(times,i*1001/60000),i);
  assert.equal(media.frameAt(times,100),299);
});
test('composition offsets and edit list yield sorted presentation times',async()=>{
  const {times}=await media.index(clip([[3,1000]],{edit:1000,offsets:[[1,1000],[1,2000],[1,0]]}));
  assert.deepEqual([...times],[0,1/60,2/60]);
});
test('VFR keeps short and long frames separate',async()=>{
  const {times,variable}=await media.index(clip([[2,1000],[2,2000]]));
  assert.ok(variable);assert.equal(media.frameAt(times,.06),2);assert.equal(media.frameAt(times,.067),3);
});
test('bounded handling of unsupported, malformed and oversized input',async()=>{
  for (const file of [new File(['x'],'a.mts'),new File([u32(10000,1)],'bad.mp4'),
    clip([[0xffffffff,1]]),clip([[20,1]],{scale:0}),clip([[3,1000]],{offsets:[[2,0]]})])
    assert.equal(await media.index(file),null);
});
