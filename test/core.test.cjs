const {test}=require('node:test');
const a=require('node:assert/strict');
const G=require('../src/core.js');
const values=(s,d)=>G.parse(s,d).map(r=>r.fields);
const flat=(list)=>list.map(r=>r.fields);
test('comma records, literal quotes, multiline fields and physical line numbers',()=>{
  const rows=G.parse('\ufeffID,Name,Note\r\n001,Ada,"Line 1\r\nLine ""2"""\r\n002,Lee,End');
  a.deepEqual(rows,[{line:1,fields:['ID','Name','Note']},{line:2,fields:['001','Ada','Line 1\r\nLine "2"']},{line:4,fields:['002','Lee','End']}]);
});
test('blank physical lines and trailing separators survive; a terminal newline adds no extra record',()=>{
  a.deepEqual(values('A,B,\n\nC,D,\n'),[['A','B',''],[''],['C','D','']]);
  a.deepEqual(values(''),[]);
  a.deepEqual(values('\n'),[['']]);
  a.deepEqual(values('A,B,'),[['A','B','']]);
  a.deepEqual(values('""'),[['']]);
});
test('bare CR and mixed newline positions',()=>{
  a.deepEqual(G.parse('a\rb\n"c\rd"\r\ne').map(r=>[r.line,r.fields]),[[1,['a']],[2,['b']],[3,['c\rd']],[5,['e']]]);
});
test('separator auto-detection ignores quoted delimiters',()=>{
  a.equal(G.detect('title;amount\n"a,b;c,d";10\nlast;6').delimiter,';');
  a.equal(G.detect('A\tB\n"X,Y"\tZ\nM\tN').delimiter,'\t');
  a.equal(G.detect('A,B,C\nx,y,z').delimiter,',');
  a.equal(G.detect('title\nvalue').ambiguous,true);
  a.equal(G.detect('a,b;c\nx,y;z').ambiguous,true);
});
test('quote problems fail visibly with source line',()=>{
  for(const [str,rx] of [['a,b\nx"z,y',/Unexpected quote.*line 2/],['a,b\n"z','Unclosed'],['a,b\n"z"q,e',/after the closing quote.*line 2/],['a,\0',/NUL/]]){
    a.throws(()=>G.parse(str),rx instanceof RegExp?rx:new RegExp(rx));
  }
  a.throws(()=>G.parse('a|b','|'),/Unsupported/);
});
test('limits are inclusive and enforced as records are read',()=>{
  a.equal(G.parse('a,b\nc,d',',',{bytes:7,records:2,columns:2,cells:4}).length,2);
  for(const [limits,rx] of [[{bytes:4},/input limit/],[{records:1},/records/],[{columns:1},/columns/],[{cells:3},/cells/]]){
    a.throws(()=>G.parse('a,b\nc,d',',',{bytes:7,records:2,columns:2,cells:4,...limits}),rx);
  }
});
test('default edits are reversible and source rows are immutable',()=>{
  const rows=G.parse('X,Y\n  Ada  ,1\nAda,1\n,\nLuca,=1+1\nLuca\nLuca,3,extra');
  const baseline=JSON.stringify(rows), r=G.inspect(rows);
  a.deepEqual(r.stats,{rows:6,kept:4,removed:2,changed:2,findings:6,trim:1,blank:1,duplicate:1,ragged:2,formula:1,protected:1,header:true});
  a.equal(r.rows[2].duplicateOf,2);
  a.deepEqual(r.rows[4].fields,['Luca',"'=1+1"]);
  a.equal(JSON.stringify(rows),baseline);
  const opts={header:true,trim:false,blank:false,duplicates:false,protect:false,ragged:'keep'};
  const reset=G.inspect(rows,opts);
  a.deepEqual(flat(reset.rows),flat(rows));
  a.equal(reset.stats.removed,0);
  a.equal(reset.stats.changed,0);
});
test('case and all columns matter when matching duplicates',()=>{
  const r=G.inspect(G.parse('A,B\nX,1\nx,1\nX,2\nX,1\n"X,1",2\nX,"1,2"'));
  a.equal(r.stats.duplicate,1);
  a.equal(r.rows[4].duplicateOf,2);
});
test('leading blank is not the header; first data row identical to header remains',()=>{
  const r=G.inspect(G.parse('\n,,\nname,age\nname,age\nname,age'));
  a.equal(r.rows[2].head,true);
  a.equal(r.stats.rows,4);
  a.equal(r.rows[3].drop,null);
  a.equal(r.rows[4].drop,'duplicate');
  a.equal(r.rows[4].duplicateOf,4);
  a.equal(r.stats.removed,3);
});
test('headers can be disabled and duplicate/blank column names generate explicit warnings',()=>{
  const rows=G.parse('id,id,\n1,2,3');
  a.deepEqual(G.inspect(rows).headerIssues,['Some column names repeat.','Some column names are blank.']);
  a.equal(G.inspect(rows,{header:false}).stats.rows,2);
  a.equal(G.inspect(rows,{header:false}).stats.header,false);
});
test('optional padding never truncates columns or pads intentionally empty records',()=>{
  const r=G.inspect(G.parse('A,B\nx\n,\nq,r,s,t'),{ragged:'pad',blank:false});
  a.deepEqual(r.rows[1].fields,['x','']);
  a.deepEqual(r.rows[2].fields,['','']);
  a.deepEqual(r.rows[3].fields,['q','r','s','t']);
  a.equal(r.stats.ragged,2);
  a.equal(r.stats.changed,1);
});
test('formula-like prefixes include controls and Unicode full-width variants; plain signed numerals survive',()=>{
  for(const s of ['=1+1','@home','+abc','-text','\tvalue','\nmore',' ＝1+1','＠value','＋1','－1'])a.equal(G.isFormula(s),true,s);
  for(const s of ["'=1+1",'-13','-.5','+12.5','  -2e-2','-12.','1+1','https://example.com','abc',''])a.equal(G.isFormula(s),false,s);
});
test('guarded CSV preserves literal values: reloading export does not prefix twice',()=>{
  const out=G.csv(G.inspect(G.parse('A,B\nx,=1+1\nz,-42')) ,',',true);
  a.equal(out,"\ufeffA,B\r\nx,'=1+1\r\nz,-42\r\n");
  a.equal(G.csv(G.inspect(G.parse(out)),',',true),out);
});
test('TSV output, quoted values, Unicode, single-column empty values, and CRLF',()=>{
  const rows=G.parse('Name\tNote\r\n日本語\t" hi \t ""there"" "\r\n""', '\t');
  const r=G.inspect(rows,{trim:false,blank:false});
  const out=G.csv(r,'\t',true);
  a.equal(out,'\ufeffName\tNote\r\n日本語\t" hi \t ""there"" "\r\n""\r\n');
  a.deepEqual(values(out,'\t'),flat(rows));
});
test('audit has physical lines, column indexes, no filenames, values or row text',()=>{
  const r=G.inspect(G.parse('TopSecret,ID\n"long\nprivate",1\n x, =2\nx,=2\n-,9'));
  const audit=G.report(r,',');
  a.equal(audit.format,'gridmend-audit-v1');
  a.deepEqual(audit.findings[0],{line:4,header:false,issues:['trim','formula'],whitespaceColumns:[1,2],formulaColumns:[2],action:'rewritten'});
  a.equal(audit.findings[1].duplicateOfLine,4);
  for(const secret of ['TopSecret','private','=2','filename'])a.ok(!JSON.stringify(audit).includes(secret));
});
test('synthetic randomized round trips with quotes/newlines and Unicode for all separators',()=>{
  let seed=33;
  function rand(n){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;}
  const ch=[' ',',',';','\t','\r','\n','"','é','𐐷','さ','a','9','.',"'",'@'];
  let cases=0;
  for(const d of G.DELIMITERS) for(let attempt=0;attempt<1200;attempt++){
    const records=Array.from({length:1+rand(12)},(_,n)=>({line:n+1,fields:Array.from({length:1+rand(8)},()=>Array.from({length:rand(19)},()=>ch[rand(ch.length)]).join(''))}));
    const out=G.csv(G.inspect(records,{header:false,trim:false,blank:false,duplicates:false,protect:false}),d,Boolean(rand(2)));
    a.deepEqual(values(out,d),flat(records));cases++;
  }
  a.equal(cases,3600);
});
test('50,000 input records handled with bounded size',()=>{
  const rows=G.parse('id,value\n'+Array.from({length:49999},(_,i)=>i+',record').join('\n'));
  const r=G.inspect(rows);
  a.equal(r.stats.kept,49999);
  a.ok(G.csv(r).includes('49998,record'));
});

