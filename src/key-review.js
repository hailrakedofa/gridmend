/* Read-only key conflicts across a cleaned Gridmend result. MIT. */
(function(root){
  'use strict';
  const G=typeof module==='object'&&module.exports?require('./core.js'):root.Gridmend;

  function columns(result){
    const header=result.rows.find(row=>row.head);
    return Array.from({length:result.maxWidth},(_,i)=>{const name=header?.fields[i];return name?.trim()?name:'Column '+(i+1);});
  }
  function compare(result, keys){
    if(!Array.isArray(keys)||keys.length<1||keys.length>2||new Set(keys).size!==keys.length||
       keys.some(i=>!Number.isInteger(i)||i<0||i>=result.maxWidth)) throw Error('Choose one or two different columns.');
    const seen=new Map();
    let checked=0, incomplete=0;
    for(const row of result.rows){
      if(row.head||row.drop||row.issues.includes('blank'))continue;
      const parts=keys.map(i=>row.fields[i]);
      // Blank or absent components cannot identify a record. Nonblank values are never coerced.
      if(keys.some(i=>row.original[i]===undefined||!row.original[i].trim())){incomplete++;continue;}
      checked++;
      // A structured tuple distinguishes ["a,b","c"] from ["a","b,c"].
      const id=JSON.stringify(parts), hit=seen.get(id);
      if(!hit){seen.set(id,{first:row,members:null,differing:null});continue;}
      (hit.members??=[]).push(row);
      const first=hit.first.fields;
      for(let i=0;i<Math.max(first.length,row.fields.length);i++){
        // Missing trailing fields differ from explicit empty cells, unless the current cleanup padded them.
        if(first[i]!==row.fields[i])(hit.differing??=new Set()).add(i);
      }
    }
    const groups=[];let affected=0;
    for(const hit of seen.values()){
      if(!hit.differing)continue;
      const rows=[hit.first,...hit.members];
      groups.push({values:keys.map(i=>hit.first.fields[i]),rows,differing:[...hit.differing].sort((a,b)=>a-b)});
      affected+=rows.length;
    }
    return {keys:keys.slice(),checked,incomplete,affected,groups};
  }
  function reviewCSV(result,check,delimiter){
    if(!check?.groups?.length)throw Error('No conflicts to export.');
    const names=columns(result), used=new Set(names.map(n=>n.trim().toLowerCase()));
    function unique(base){let n=base,i=2;while(used.has(n.toLowerCase()))n=base+' '+i++;used.add(n.toLowerCase());return n;}
    // The review is intended to be shared as a spreadsheet. Always apply the existing
    // formula guard to its headers and values, without mutating the underlying clean copy.
    const safe=value=>G.isFormula(value)?"'"+value:value;
    const rows=[{fields:[unique('Gridmend group'),unique('Gridmend source line'),...names.map(safe)]}];
    check.groups.forEach((group,i)=>group.rows.forEach(row=>rows.push({fields:[String(i+1),String(row.line),...row.fields.map(safe)]})));
    return G.csv({rows},delimiter,true);
  }
  const api=Object.freeze({columns,compare,reviewCSV});
  if(typeof module==='object'&&module.exports)module.exports=api;else root.GridmendKeys=api;
}(globalThis));
