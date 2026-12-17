/* Local ISO BMFF metadata, lineup-build:2026.12.17.10 */
'use strict';
(() => {
  const maxMetadata = 16 * 1024 * 1024;
  const typeAt = (v, p) => String.fromCharCode(v.getUint8(p), v.getUint8(p+1), v.getUint8(p+2), v.getUint8(p+3));
  function header(view, p, remaining) {
    const size = view.getUint32(p);
    const width = size === 1 ? 16 : 8;
    const length = size === 1 ? Number(view.getBigUint64(p+8)) : size || remaining;
    if (length < width || length > remaining || !Number.isSafeInteger(length)) throw Error('Invalid box length');
    return { type:typeAt(view,p+4), length, width };
  }
  function* boxes(view, type) {
    for (let p=0, n=0; p+8<=view.byteLength && n<4096; n++) {
      const box = header(view,p,view.byteLength-p);
      if (box.type===type) yield new DataView(view.buffer,view.byteOffset+p+box.width,box.length-box.width);
      p+=box.length;
    }
  }
  const child = (view, type) => boxes(view,type).next().value;
  async function movie(file) {
    if (!/\.(mp4|m4v|mov|3gp)$/i.test(file.name)) return null;
    // Only read headers and moov. In particular skip large mdat payloads.
    for (let p=0, n=0; p+8<=file.size && n<64; n++) {
      const raw = await file.slice(p,p+16).arrayBuffer();
      const box = header(new DataView(raw),0,file.size-p);
      if (box.type==='moov') {
        if (box.length > maxMetadata) return null;
        return new DataView(await file.slice(p+box.width,p+box.length).arrayBuffer());
      }
      p+=box.length;
    }
    return null;
  }
  async function creationTime(file) {
    try {
      const moov = await movie(file);
      if (!moov) return null;
      const v=child(moov,'mvhd');
      const seconds=v.getUint8(0)===1 ? Number(v.getBigUint64(4)) : v.getUint32(4);
      const ms=(seconds-2082844800)*1000;
      return ms>=Date.UTC(1980,0,1) && ms<=Date.now()+86400000 ? ms : null;
    } catch { return null; }
  }
  // Decode timestamps are not necessarily display timestamps (B frames).
  // Expand only bounded tables for one short, non-fragmented video track.
  const limit = 120000;
  function expand(table, signed = false) {
    const n = table.getUint32(4);
    if (n>limit || n*8+8>table.byteLength) throw Error('Invalid timing table');
    const out = [];
    for (let i=0; i<n; i++) {
      const count=table.getUint32(8+i*8);
      if (!count || count+out.length>limit) throw Error('Frame limit');
      const delta=signed ? table.getInt32(12+i*8) : table.getUint32(12+i*8);
      for (let j=0;j<count;j++) out.push(delta);
    }
    return out;
  }

  function sampleTable(moov) {
    if (child(moov,'mvex')) return null;
    for (const track of boxes(moov,'trak')) {
      const media=child(track,'mdia');
      if (!media || typeAt(child(media,'hdlr'),8)!=='vide') continue;
      const mdhd=child(media,'mdhd');
      const scale=mdhd.getUint32(mdhd.getUint8(0)===1 ? 20 : 12);
      const stbl=child(child(media,'minf'),'stbl');
      const deltas=expand(child(stbl,'stts'));
      const ctts=child(stbl,'ctts');
      const offsets=ctts && expand(ctts,ctts.getUint8(0)===1);
      if (!scale || deltas.length<2 || deltas.some(t=>!t) || (offsets && offsets.length!==deltas.length)) return null;
      const edts=child(track,'edts');
      const edits=edts && child(edts,'elst');
      let start=0, stop=Infinity;
      if (edits) {
        // A single rate-1 edit is common with B-frames. Complex edits need a full timeline.
        const wide=edits.getUint8(0)===1;
        if (edits.getUint32(4)!==1 || edits.getUint32(wide?24:16)!==65536) return null;
        start=wide ? Number(edits.getBigInt64(16)) : edits.getInt32(12);
        const mvhd=child(moov,'mvhd');
        const movieScale=mvhd.getUint32(mvhd.getUint8(0)===1 ? 20 : 12);
        const length=wide ? Number(edits.getBigUint64(8)) : edits.getUint32(8);
        if (start<0 || !movieScale) return null;
        if (length) stop=start+length*scale/movieScale;
      }
      let dts=0;
      const display=[];
      for (let i=0;i<deltas.length;i++) {
        const pts=dts+(offsets?.[i] || 0);
        if (pts>=start && pts<stop) display.push((pts-start)/scale);
        dts+=deltas[i];
      }
      display.sort((a,b)=>a-b);
      if (display.length<2 || display[0]>0.0001) return null;
      let smallest=Infinity,largest=0;
      for (let i=1;i<display.length;i++) {
        const dt=display[i]-display[i-1];
        if (dt<=0) return null;
        smallest=Math.min(smallest,dt);largest=Math.max(largest,dt);
      }
      const fps=(display.length-1)/display.at(-1);
      if (!(fps>=1 && fps<=480)) return null;
      const stsd=child(stbl,'stsd');
      return {times:Float64Array.from(display),fps,variable:largest-smallest>1.01/scale,
        codec:stsd ? typeAt(stsd,12) : ''};
    }
    return null;
  }
  async function index(file) {
    try {
      const moov=await movie(file);
      return moov ? sampleTable(moov) : null;
    } catch { return null; }
  }
  function frameAt(times, seconds) {
    let lo=0,hi=times.length;
    while (lo<hi) {
      const mid=(lo+hi)>>>1;
      if (times[mid]<=seconds+0.000001) lo=mid+1;
      else hi=mid;
    }
    return Math.max(0,lo-1);
  }
  globalThis.LineUpMedia = { creationTime, index, frameAt };
})();
