/* Gridmend: pure CSV parsing, inspection and export. MIT. */
(function(root){
  'use strict';
  const LIMIT={bytes:5*1024*1024,records:50000,columns:128,cells:1000000};
  const DELIMITERS=[',','\t',';'];
  const DEFAULTS={header:true,trim:true,blank:true,duplicates:true,protect:true,ragged:'keep'};
  const labels={trim:'Whitespace',blank:'Empty',duplicate:'Duplicate',ragged:'Width mismatch',formula:'Formula-like'};
  function parse(input, delimiter=',', limits=LIMIT){
    if(!DELIMITERS.includes(delimiter)) throw new Error('Unsupported delimiter.');
    if(typeof input!=='string') throw new Error('CSV must be text.');
    if(input.length>limits.bytes) throw new Error('Text exceeds the 5 MiB input limit.');
    if(input.charCodeAt(0)===0xfeff) input=input.slice(1);
    const records=[]; let fields=[],field='',line=1,start=1,state=0,cells=0,active=false;
    const fail=(message)=>{const err=new Error(message+' (line '+line+').');err.line=line;throw err;};
    function cell(){
      fields.push(field);field='';state=0;
      if(fields.length>limits.columns)fail('More than '+limits.columns+' columns');
      if(++cells>limits.cells)fail('More than '+limits.cells.toLocaleString('en-US')+' cells');
    }
    function record(){
      cell();records.push({line:start,fields});fields=[];active=false;
      if(records.length>limits.records)fail('More than '+limits.records.toLocaleString('en-US')+' records');
    }
    for(let i=0;i<input.length;i++){
      const c=input[i];
      if(c==='\0')fail('NUL character; use a UTF-8 text export');
      if(c==='\n'||c==='\r'){
        const nl=c==='\r'&&input[i+1]==='\n'?(i++,'\r\n'):c;
        if(state===2){field+=nl;line++;continue;}
        record(); start=++line;continue;
      }
      active=true;
      if(state===2){
        if(c==='"'){
          if(input[i+1]==='"'){field+='"';i++;}
          else state=3;
        }else field+=c;
      }else if(c===delimiter) cell();
      else if(c==='"'){
        if(state!==0) fail('Unexpected quote');
        state=2;
      }else{
        if(state===3)fail('Expected a separator or line break after the closing quote');
        field+=c;state=1;
      }
    }
    if(state===2)fail('Unclosed quoted field');
    if(active)record();
    return records;
  }
  function detect(input){
    const sample=input.slice(0,131072);
    const end=Math.max(sample.lastIndexOf('\n'),sample.lastIndexOf('\r'));
    const phase=sample.length===input.length?[sample]:[sample,end>=0?sample.slice(0,end):''];
    const options=DELIMITERS.map((delimiter,index)=>{
      let records;
      for(const s of phase){
        try{
          records=parse(s,delimiter,LIMIT).filter(r=>r.fields.some(x=>x.trim())).slice(0,40);
          if(records.length)break;
        }catch{}
      }
      if(!records?.length)return {delimiter,index,score:-1,width:1};
      let max=0,width=1;
      const counts=new Map();
      for(const {fields:f} of records){
        if(f.length<2)continue;
        const n=(counts.get(f.length)||0)+1;counts.set(f.length,n);
        if(n>max||(n===max&&f.length===records[0].fields.length)){max=n;width=f.length;}
      }
      const score=max?max/records.length+(records[0].fields.length===width?0.12:0)+Math.min(width,12)*.001:-1;
      return {delimiter,index,score,width};
    }).sort((a,b)=>b.score-a.score||a.index-b.index);
    const [best,alt]=options;
    return {delimiter:best.delimiter,ambiguous:best.width===1||Math.abs(best.score-alt.score)<.02};
  }
  function isFormula(s){
    if(/^[\t\r\n]/u.test(s))return true;
    const t=s.trimStart();
    return /^[=+\-@＝＋－＠]/u.test(t) && !/^[+-](?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/u.test(t.trimEnd());
  }
  function inspect(records, options={}){
    const opt={...DEFAULTS,...options};
    const headerPosition=opt.header?records.findIndex(r=>r.fields.some(x=>x.trim())):-1;
    const reference=records.find(r=>r.fields.some(x=>x.trim()));
    const width=reference?.fields.length??0;
    const keys=new Map();
    const result=[]; const stats={rows:0,kept:0,removed:0,changed:0,findings:0,trim:0,blank:0,duplicate:0,ragged:0,formula:0,protected:0,header:headerPosition>=0};
    const headerIssues=[];
    let maxWidth=width;
    records.forEach((row,i)=>{
      const head=i===headerPosition;
      const original=row.fields;
      const trimmed=original.map(x=>x.trim());
      const empty=trimmed.every(x=>x==='');
      let fields=opt.trim?trimmed:original.slice();
      const whitespace=[];const formula=[];
      original.forEach((s,j)=>{if(s!==trimmed[j])whitespace.push(j); if(isFormula(fields[j]))formula.push(j);});
      let duplicateOf=null;
      if(!head&&!empty){
        const key=JSON.stringify(fields);
        if(keys.has(key)) duplicateOf=keys.get(key);
        else keys.set(key,row.line);
      }
      const ragged=!empty&&!head&&original.length!==width;
      const issues=[];
      if(whitespace.length)issues.push('trim');
      if(empty)issues.push('blank');
      if(duplicateOf!==null)issues.push('duplicate');
      if(ragged)issues.push('ragged');
      if(formula.length)issues.push('formula');
      if(head){
        const tracked=new Set();
        for(const label of trimmed){
          if(!label){if(!headerIssues.includes('Some column names are blank.'))headerIssues.push('Some column names are blank.');}
          else if(tracked.has(label)&&!headerIssues.includes('Some column names repeat.'))headerIssues.push('Some column names repeat.');
          tracked.add(label);
        }
      }
      const drop=empty&&opt.blank?'blank':duplicateOf!==null&&opt.duplicates?'duplicate':null;
      if(!drop && ragged && opt.ragged==='pad' && fields.length<width)fields=fields.concat(Array(width-fields.length).fill(''));
      if(!drop && opt.protect)for(const j of formula)fields[j]="'"+fields[j];
      const changed=!drop && (fields.length!==original.length||fields.some((s,j)=>s!==original[j]));
      if(!head){stats.rows++;if(drop)stats.removed++;else stats.kept++;}
      if(changed)stats.changed++;
      if(issues.length)stats.findings++;
      for(const issue of issues)stats[issue]++;
      if(!drop&&opt.protect)stats.protected+=formula.length;
      maxWidth=Math.max(maxWidth,fields.length);
      result.push({line:row.line,original,fields,head,issues,whitespace,formula,duplicateOf,drop,changed});
    });
    return {rows:result,stats,options:opt,width,maxWidth,headerIssues};
  }
  function csv(result,delimiter=',',bom=false){
    if(!DELIMITERS.includes(delimiter))throw new Error('Unsupported delimiter.');
    const emitted=result.rows.filter(r=>!r.drop);
    const lines=emitted.map(r=>r.fields.map(v=>v.includes(delimiter)||/["\r\n]/u.test(v)||/^\s|\s$/u.test(v)||(v===''&&r.fields.length===1)?'"'+v.replaceAll('"','""')+'"':v).join(delimiter));
    return (bom?'\ufeff':'')+lines.join('\r\n')+(lines.length?'\r\n':'');
  }
  function report(result,delimiter){
    return {format:'gridmend-audit-v1',separator:delimiter==='\t'?'tab':delimiter===';'?'semicolon':'comma',
      options:result.options,totals:result.stats,expectedColumns:result.width,headerNotes:result.headerIssues,
      findings:result.rows.filter(r=>r.issues.length).map(r=>({line:r.line,header:r.head,issues:r.issues,
        ...(r.duplicateOf!==null&&{duplicateOfLine:r.duplicateOf}),
        ...(r.whitespace.length&&{whitespaceColumns:r.whitespace.map(c=>c+1)}),
        ...(r.formula.length&&{formulaColumns:r.formula.map(c=>c+1)}),action:r.drop?'removed':r.changed?'rewritten':'kept'}))};
  }
  const api={parse,detect,inspect,csv,report,isFormula,LIMIT,DELIMITERS,DEFAULTS,labels};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.Gridmend=Object.freeze(api);
}(globalThis));

