'use strict';
const {test}=require('node:test'), A=require('node:assert/strict'), G=require('../src/core.js'), K=require('../src/key-review.js');
const inspect=(text,options={},sep=',')=>G.inspect(G.parse(text,sep),options), compact=c=>c.groups.map(g=>[g.values,g.rows.map(r=>r.line),g.differing]);
const orders=['Order,SKU,Depot,Quantity,Status','0042,MUG,Bristol,2,Ready','0042,MUG,York,2,Ready','0042,CAP,Bristol,1,Ready','0043,TEA,Bath,3,Ready','0043,TEA,Bath,3,Ready','0044,MAP,Leeds,1,Ready',',MAP,Bath,1,Pending','0045,TEA,York,4,Ready','0045,TEA,York,4,Backordered','0044,BOOK,Leeds,1,Ready'].join('\n');
test('order sample: legitimate repeated items disappear when the SKU joins the identity',()=>{
 const r=inspect(orders),before=G.csv(r,',',true),audit=JSON.stringify(G.report(r,',')),one=K.compare(r,[0]),two=K.compare(r,[0,1]);A.equal(r.stats.kept,9);
 A.deepEqual([one.checked,one.incomplete,one.affected,one.groups.length],[8,1,7,3]);
 A.deepEqual(compact(two),[[['0042','MUG'],[2,3],[2]],[['0045','TEA'],[9,10],[4]]]);A.deepEqual([two.checked,two.incomplete,two.affected],[8,1,4]);
 const file=K.reviewCSV(r,two,',');A.ok(file.startsWith('\ufeff'));A.ok(file.endsWith('\r\n'));A.deepEqual(G.parse(file).map(row=>row.fields.slice(0,2)),[['Gridmend group','Gridmend source line'],['1','2'],['1','3'],['2','9'],['2','10']]);
 A.equal(G.csv(r,',',true),before);A.equal(JSON.stringify(G.report(r,',')),audit);
});
test('case, leading zeros, Unicode differences and untrimmed keys remain distinct',()=>{
 const txt='ID,v\n01,A\n1,B\nABC,C\nabc,D\né,e\ne\u0301,f\n 01 ,C';
 A.equal(K.compare(inspect(txt,{trim:false}),[0]).affected,0);const x=K.compare(inspect(txt),[0]);A.deepEqual(compact(x),[[['01'],[2,8],[1]]]);
});
test('blank keys, missing parts, protected blank tabs, empty rows and header are never identities',()=>{
 const text='a,b,c\n,Q,X\n ,Q,Y\nA, ,X\nA, ,Y\nA\nA,B,X\nA,B,Y\n,,\n"\t",Q,Z';
 for(const options of [{},{trim:false,blank:false,protect:true,ragged:'pad'}]){const c=K.compare(inspect(text,options),[0,1]);A.equal(c.incomplete,6);A.equal(c.checked,2);A.deepEqual(compact(c),[[['A','B'],[7,8],[2]]]);}
});
test('identical rows are never conflicts on their own, even when kept; mixed groups include all surviving rows',()=>{
 const text='id,qty\nX,1\nX,1\nY,2\nY,2\nY,3\nZ,1';
 const off=K.compare(inspect(text,{duplicates:false}),[0]),on=K.compare(inspect(text),[0]);
 A.deepEqual(compact(off),[[['Y'],[4,5,6],[1]]]);A.deepEqual(compact(on),[[['Y'],[4,6],[1]]]);A.equal(off.incomplete,0);A.equal(off.affected,3);
});
test('tuple boundaries cannot collide with CSV delimiters or data-structure-like keys',()=>{
 const x='a,b,z\n"a,b",c,1\na,"b,c",2\n"__proto__",constructor,1\n"__proto__",constructor,2\n"",x,1';
 const c=K.compare(inspect(x),[0,1]);A.equal(c.groups.length,1);A.deepEqual(c.groups[0].values,['__proto__','constructor']);A.equal(c.incomplete,1);
});
test('missing vs explicitly empty fields depend on the existing padding rule; headless/extra and duplicate labels use indexes',()=>{
 const text='id,v,\n01,A\n01,A,\n02,B,C\n02,B,C,D';
 const r=inspect(text);A.deepEqual(K.columns(r),['id','v','Column 3','Column 4']);A.deepEqual(compact(K.compare(r,[0])),[[['01'],[2,3],[2]],[['02'],[4,5],[3]]]);
 A.deepEqual(compact(K.compare(inspect(text,{ragged:'pad'}),[0])),[[['02'],[4,5],[3]]]);
 const dup=inspect('Code,Code,\nA,M,X\nA,M,Y');A.deepEqual(K.compare(dup,[0,1]).groups[0].differing,[2]);
 const headless=inspect('001,y\n001,z',{header:false});A.deepEqual(K.columns(headless),['Column 1','Column 2']);A.deepEqual(compact(K.compare(headless,[0])),[[['001'],[1,2],[1]]]);
});
test('multiline records keep physical source lines; shareable sheet preserves quoting, headers, row order and delimiter',()=>{
 const txt='ID;Code;Comment\r\n001;x;"first;\nsecond"\r\n002;x;ordinary\r\n001;x;"He said ""Hi"""\r\n002;x;changed';
 const r=inspect(txt,{},';'),c=K.compare(r,[0,1]),out=G.parse(K.reviewCSV(r,c,';'),';');A.deepEqual(compact(c),[[['001','x'],[2,5],[2]],[['002','x'],[4,6],[2]]]);
 A.deepEqual(out.map(x=>x.fields[1]),['Gridmend source line','2','5','4','6']);A.equal(out[1].fields.at(-1),'first;\nsecond');A.equal(out[2].fields.at(-1),'He said "Hi"');
});
test('review export always guards formula-like cells, distinguishes metadata header collisions and leaves main options alone',()=>{
 const r=inspect(' Gridmend group ,Gridmend source line,Gridmend group 2,=Heading\nX,1,2,=X\nX,1,2,@X',{protect:false,trim:false}),c=K.compare(r,[0]);
 const out=G.parse(K.reviewCSV(r,c,'\t'),'\t').map(x=>x.fields);A.deepEqual(out[0],['Gridmend group 3','Gridmend source line 2',' Gridmend group ','Gridmend source line','Gridmend group 2',"'=Heading"]);A.equal(out[1].at(-1),"'=X");A.equal(out[2].at(-1),"'@X");A.equal(r.rows[1].fields.at(-1),'=X');
});
test('invalid, duplicate, negative and out-of-range column selections are rejected; no empty download',()=>{
 const r=inspect('a,b\n1,1\n2,2');for(const ks of [null,[],[-1],[2],[.5],['0'],[0,0],[0,1,0]])A.throws(()=>K.compare(r,ks),/different columns/);
 A.throws(()=>K.reviewCSV(r,K.compare(r,[0]),','),/No conflicts/);
});
test('250 seeded equivalence checks vs pairwise reference for both simple and composite keys',()=>{
 let z=132108;const next=n=>{z=(Math.imul(z,1664525)+1013904223)>>>0;return (z>>>7)%n;};
 const values=['','1','01',' a ','A','ab','a|b','b|c','__proto__','é','e\u0301','"hello"','one, two','new\nline'];
 for(let run=0;run<250;run++){const raw=[{fields:['K','Part','N','Detail']}];for(let i=0;i<22;i++){if(i&&next(9)===0){raw.push({fields:raw[1+next(i)].fields.slice()});continue;}const f=[values[next(10)],values[next(6)],String(next(3)),values[next(values.length)]];if(next(7)===0)f.pop();raw.push({fields:f});}
 const r=inspect(G.csv({rows:raw}),{trim:!!next(2),duplicates:!!next(2),ragged:next(2)?'keep':'pad'}),ks=run%2?[0,1]:[0],eligible=r.rows.filter(a=>!a.head&&!a.drop&&!a.issues.includes('blank')&&ks.every(k=>a.original[k]?.trim()));
 const groups=[];let seen=new Set();for(const a of eligible){if(seen.has(a))continue;const peers=eligible.filter(b=>ks.every(i=>a.fields[i]===b.fields[i]));peers.forEach(x=>seen.add(x));const cs=[];for(let i=0;i<r.maxWidth;i++)if(peers.some(b=>b.fields[i]!==a.fields[i]))cs.push(i);if(cs.length)groups.push([ks.map(i=>a.fields[i]),peers.map(x=>x.line),cs]);}
 A.deepEqual(compact(K.compare(r,ks)),groups);}
});
test('supported input scale: one 49,999-row conflict and 49,999 distinct identities',()=>{
 const rows=[{line:1,fields:['id','p','qty']}];for(let i=1;i<50000;i++)rows.push({line:i+1,fields:['001',String(i),String(i%3)]});
 const r=G.inspect(rows);const c=K.compare(r,[0]);A.equal(c.affected,49999);A.equal(c.groups.length,1);A.deepEqual(c.groups[0].differing,[1,2]);A.equal(K.compare(r,[0,1]).groups.length,0);
});
test('all 128 source columns are preserved in the separate review sheet, even if the result has 130 columns',()=>{
 const hdr=Array.from({length:128},(_,i)=>'C'+i),left=hdr.map((_,i)=>i===127?'A':'001'),right=left.slice();right[16]='002';
 const r=G.inspect([hdr,left,right].map((fields,i)=>({line:i+1,fields})));
 const c=K.compare(r,[127]);A.deepEqual(c.groups[0].differing,[16]);const x=G.parse(K.reviewCSV(r,c,','),',',{...G.LIMIT,columns:130});A.equal(x[0].fields.length,130);A.deepEqual(x[1].fields.slice(2),left);A.deepEqual(x[2].fields.slice(2),right);
});
