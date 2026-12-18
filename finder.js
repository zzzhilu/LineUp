// lineup-build:2026.12.18.7
// Classic script keeps the extracted web preview compatible with file://.
'use strict';
globalThis.lineUpFinderManifest = function finderManifest(backup) {
  const fail = message => { throw new Error(message); };
  if (backup?.product !== 'LineUp' || backup.version !== 3 ||
      !Array.isArray(backup.roster) || backup.roster.length !== 8 ||
      !Array.isArray(backup.tabs) || !backup.tabs.length || backup.tabs.length>128) fail('Invalid LineUp backup');
  const roster = backup.roster.map(name => {
    if(typeof name !== 'string' || !name.trim() || name.length>24 || /[\x00-\x1f]/.test(name)) fail('Invalid roster');
    return name.trim().normalize();
  });
  if(new Set(roster.map(n=>n.toLowerCase())).size!==8) fail('Ambiguous roster');
  const paths = new Set();
  let sourceFolder;
  const clips = backup.tabs.map(tab=>{
    const parts = tab.relativePath?.split('/');
    if(!parts || parts.length<2 || parts.at(-1)!==tab.fileName ||
       parts.some(p=>!p || p==='.' || p==='..' || /[\\:\x00-\x1f]/.test(p))) fail('Select one source folder');
    const root = parts.shift();
    sourceFolder ??= root;
    const path = parts.join('/');
    const key = path.normalize().toLowerCase();
    if(sourceFolder!==root || paths.has(key)) fail('Ambiguous path');
    paths.add(key);
    if(!Number.isSafeInteger(tab.fileSize) || tab.fileSize<=0 ||
       !Number.isSafeInteger(tab.lastModified) || tab.lastModified<=0 ||
       !Array.isArray(tab.assignments) || tab.assignments.some(i=>!Number.isInteger(i)||i<0||i>7) ||
       new Set(tab.assignments).size!==tab.assignments.length || tab.pendingNames?.length ||
       (tab.roster && JSON.stringify(tab.roster)!==JSON.stringify(backup.roster)) ||
       ['rejected','starred','kept'].some(k=>typeof tab[k]!=='boolean')) fail('Review clip metadata and assignments');
    const tags = tab.rejected ? ['LineUp・淘汰'] : [
      ...tab.assignments.map(i=>'LineUp・學員・'+roster[i]),
      ...(tab.kept?['LineUp・保留']:[]), ...(tab.starred?['LineUp・重點']:[])
    ];
    return {path,bytes:tab.fileSize,modifiedMs:tab.lastModified,tags,slots:tab.rejected ? [] : [...tab.assignments]};
  });
  return {format:'LineUp.Finder',version:1,sourceFolder,clips};
};
