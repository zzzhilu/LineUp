import test from 'node:test';
import assert from 'node:assert/strict';
import {finderManifest} from '../helper/manifest.mjs';
const clip={fileName:'A.mov',relativePath:'課程/DCIM/A.mov',fileSize:42,lastModified:1234,
  rejected:false,kept:true,starred:true,assignments:[0,2],annotations:['private']};
const backup={product:'LineUp',version:3,roster:Array.from('ABCDEFGH'),tabs:[clip]};
test('B1 preview contains only relative identity and owned tags, rejection wins',()=>{
  const m=finderManifest(backup);
  assert.deepEqual(m.clips,[{path:'DCIM/A.mov',bytes:42,modifiedMs:1234,slots:[0,2],
    tags:['LineUp・學員・A','LineUp・學員・C','LineUp・保留','LineUp・重點']}]);
  assert.deepEqual(finderManifest({...backup,tabs:[{...clip,rejected:true}]}).clips[0].tags,['LineUp・淘汰']);
});
test('B1 rejects ambiguous paths, unsafe paths and unconfirmed recipients',()=>{
  for(const patch of [{relativePath:'課程/../A.mov'},{relativePath:'/A.mov'},{relativePath:'A.mov'},
    {assignments:[8]},{pendingNames:['unknown']},{fileSize:-1},{roster:['wrong']}])
    assert.throws(()=>finderManifest({...backup,tabs:[{...clip,...patch}]}));
  assert.throws(()=>finderManifest({...backup,tabs:[clip,clip]}));
});
