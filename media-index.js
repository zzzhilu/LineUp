/* Local ISO BMFF metadata, lineup-build:2026.12.17.3 */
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
  globalThis.LineUpMedia = { creationTime };
})();
