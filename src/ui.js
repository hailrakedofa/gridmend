/* Gridmend's offline workspace. */
(function(){
  'use strict';
  const G=Gridmend, id=s=>document.getElementById(s);
  const label=d=>d==='\t'?'Tab':d===';'?'Semicolon':'Comma';
  const delimiters={comma:',',tab:'\t',semi:';'};
  const fmt=n=>new Intl.NumberFormat('en').format(n);
  const DEMO=[
    'Ticket,Customer,City,Status,Note',
    '1001,Ada Morris,Leeds,Open,Delivery date',
    '1002,Tom Rivera,Bristol,Closed,Invoice sent',
    '1002,Tom Rivera,Bristol,Closed,Invoice sent',
    '1003,  Emi Tanaka  ,London,Open,Address check',
    '1004,Jamie Wells,York,Pending,Awaiting mail',
    ',,,,',
    '1005,Luca Stone,Bath,Open',
    '1006,Ravi Shah,Cardiff,Closed,"Box torn, item intact"',
    '1007,Isla Chen,Leeds,Open,Second attempt',
    '1008,Zoe Ndlovu,Liverpool,Open,=1+1',
    '1009,Arun Patel,  Bristol ,Closed,Delivered',
    '1010,Mina Cole,Bath,Closed,Good to go',
    '1011,Lee Gray,York,Pending,Locker code',
    '1011,Lee Gray,York,Pending,Locker code',
    '1012,Noa Ives,Cardiff,Open,Needs reply'
  ].join('\n');
  const KEY_EXAMPLE=[
    'Order,SKU,Depot,Quantity,Status','0042,MUG,Bristol,2,Ready','0042,MUG,York,2,Ready',
    '0042,CAP,Bristol,1,Ready','0043,TEA,Bath,3,Ready','0043,TEA,Bath,3,Ready',
    '0044,MAP,Leeds,1,Ready',',MAP,Bath,1,Pending','0045,TEA,York,4,Ready',
    '0045,TEA,York,4,Backordered','0044,BOOK,Leeds,1,Ready'
  ].join('\n');
  const controls=['header','trim','blank','duplicates','protect','ragged'];
  const PAGE_SIZE=12;
  const state={text:'',name:'',sample:false,parsed:[],delimiter:',',mode:'auto',ambiguous:false,
    view:'after',filter:'all',page:0,result:null,revision:0};
  function el(name,content,cls){
    const e=document.createElement(name);
    if(content!==undefined)e.textContent=content;
    if(cls)e.className=cls;
    return e;
  }
  const keyPanel=createGridmendKeyPanel({id,el,announce,
    save:(data,sep)=>download(data,(sep==='\t'?'text/tab-separated-values':'text/csv')+';charset=utf-8',sep==='\t'?'-conflicts.tsv':'-conflicts.csv'),
    example:()=>{
      if(!state.sample&&!confirm('Replace this workspace with the synthetic order example and default cleanup rules? Your saved files will not change.'))return false;
      ++state.revision;
      controls.forEach(k=>id(k).type==='checkbox'?id(k).checked=G.DEFAULTS[k]:id(k).value=G.DEFAULTS[k]);
      load(KEY_EXAMPLE,'order-example.csv',true,'auto');return true;
    }
  });
  function announce(message){id('status').textContent=message;}
  function notice(message){
    id('notice').textContent=message||'';
    id('notice').hidden=!message;
  }
  function load(text,name,sample=false,mode=id('delimiter').value){
    if(new TextEncoder().encode(text).byteLength>G.LIMIT.bytes)throw new Error('This input exceeds 5 MiB. Try a smaller text export.');
    if(!text.trim())throw new Error('There are no records to inspect.');
    const detection=mode==='auto'?G.detect(text):{delimiter:delimiters[mode],ambiguous:false};
    const parsed=G.parse(text,detection.delimiter);
    if(!parsed.some(r=>r.fields.some(f=>f.trim())))throw new Error('There are no non-empty cells to inspect.');
    Object.assign(state,{...detection,text,name,sample,mode,parsed,view:'after',filter:'all',page:0});
    id('delimiter').value=mode;id('filter').value=state.filter;
    notice('');inspect(true);
    announce(name+' loaded. '+fmt(state.result.stats.rows)+' source records.');
  }
  function inspect(initial){
    const opt={};
    controls.forEach(key=>opt[key]=id(key).type==='checkbox'?id(key).checked:id(key).value);
    state.result=G.inspect(state.parsed,opt);
    keyPanel.update(state.result,state.delimiter,initial);
    render();
    if(!initial)announce(fmt(state.result.stats.kept)+' ready, '+fmt(state.result.stats.removed)+' removed, '+fmt(state.result.stats.changed)+' rewritten.');
  }
  function render(){
    const result=state.result, stats=result.stats;
    id('filename').textContent=state.name;
    id('samplebadge').hidden=!state.sample;
    id('m-source').textContent=fmt(stats.rows);id('m-ready').textContent=fmt(stats.kept);
    id('m-removed').textContent=fmt(stats.removed);id('m-changed').textContent=fmt(stats.changed);
    id('detected').textContent=state.mode==='auto'?
      label(state.delimiter)+' detected'+(state.ambiguous?' (uncertain; review the preview).':'.'):
      label(state.delimiter)+' selected.';
    id('columns').textContent=fmt(result.width)+' expected '+(result.width===1?'column':'columns');
    const notes=result.headerIssues.slice();
    if(stats.ragged)notes.push(fmt(stats.ragged)+' width '+(stats.ragged===1?'mismatch':'mismatches')+'. Check the highlighted records.');
    const showNotes=notes.length>0;
    id('headnote').hidden=!showNotes;id('headnote').textContent=notes.join(' ');
    id('before').setAttribute('aria-pressed',String(state.view==='before'));
    id('after').setAttribute('aria-pressed',String(state.view==='after'));
    id('download').disabled=!result.rows.some(r=>!r.drop);
    id('audit').disabled=!result.rows.length;
    drawRibbon(result.rows);
    drawTable();
  }
  function drawRibbon(rows){
    const count=Math.min(rows.length,44)||1;
    const ribbon=id('ribbon'), fragment=document.createDocumentFragment();
    ribbon.style.setProperty('--bins',count);
    for(let i=0;i<count;i++){
      const lo=Math.floor(i*rows.length/count),hi=Math.floor((i+1)*rows.length/count);
      const portion=rows.slice(lo,hi);
      const type=portion.some(r=>r.drop)?'removed':portion.some(r=>r.issues.includes('ragged')||r.formula.length&&!state.result.options.protect)?'notice-dot':portion.some(r=>r.changed)?'fixed':portion.length?'kept':'none';
      const mark=el('i',undefined,type);
      if(portion.length)mark.title='Source line'+(portion.length>1?'s ':' ')+portion[0].line+(portion.length>1?' to '+portion.at(-1).line:'');
      fragment.append(mark);
    }
    ribbon.replaceChildren(fragment);
    const st=state.result.stats;
    id('ribbon-description').textContent='Row trail. '+fmt(st.rows)+' records excluding the header, '+fmt(st.removed)+' removed, '+fmt(st.changed)+' rewritten, '+fmt(st.ragged)+' width mismatches.';
  }
  function viewRows(){
    const {filter,view,result}=state;
    if(filter==='removed')return result.rows.filter(r=>r.drop);
    if(filter==='changed')return result.rows.filter(r=>r.changed);
    if(filter==='findings')return result.rows.filter(r=>r.issues.length);
    if(filter==='ragged')return result.rows.filter(r=>r.issues.includes('ragged'));
    return result.rows.filter(r=>view==='before'||!r.drop&&!r.head);
  }
  function cellValue(td,value){
    if(value===undefined){td.textContent='—';td.title='No cell on this row';td.classList.add('empty-value');}
    else if(value===''){td.textContent='∅';td.title='Empty cell';td.classList.add('empty-value');}
    else{
      td.textContent=value.length>270?value.slice(0,268)+'…':value;
      if(value.length>270)td.title='Preview shortened; export preserves the full value';
    }
  }
  function drawTable(){
    const rows=viewRows(),result=state.result;
    const max=Math.max(0,Math.ceil(rows.length/PAGE_SIZE)-1);
    state.page=Math.min(state.page,max);
    const offset=state.page*PAGE_SIZE,subset=rows.slice(offset,offset+PAGE_SIZE);
    const width=Math.max(1,result.maxWidth);
    const showingWidth=Math.min(width,16);
    const named=result.rows.find(r=>r.head);
    const note=state.view==='before'?'Source values':'Cleaned values';
    const caption=el('caption',note+'. Source line numbers are always shown.','sr-only');
    const head=el('thead'),tr=el('tr');
    const col=(s)=>{const t=el('th',s);t.scope='col';tr.append(t);};
    col('Line');
    for(let j=0;j<showingWidth;j++){
      let name=(state.view==='before'?named?.original:named?.fields)?.[j];
      if(!name?.trim())name='Column '+(j+1);
      col(name.length>70?name.slice(0,68)+'…':name);
    }
    col('Findings');head.append(tr);
    const body=el('tbody');
    for(const row of subset){
      const info=state.view==='before'||row.drop ? row.original : row.fields;
      const record=el('tr',undefined,row.drop?'dropped':'');
      const n=el('th',row.line);n.scope='row';record.append(n);
      for(let j=0;j<showingWidth;j++){
        const data=el('td');
        cellValue(data,info[j]);
        if(state.view==='after'&&!row.drop&&info[j]!==row.original[j])data.classList.add('patched');
        else if(row.formula.includes(j))data.classList.add('risk');
        record.append(data);
      }
      const tags=el('td',undefined,'rowtags');
      if(row.head)tags.append(el('span','Header','tag header'));
      for(const flag of row.issues){
        const msg=flag==='duplicate'?'Duplicate of '+row.duplicateOf:
          flag==='ragged'?row.original.length+' of '+result.width+' columns':G.labels[flag];
        tags.append(el('span',msg,'tag '+flag));
      }
      if(!row.head&&!row.issues.length)tags.textContent='—';
      record.append(tags);body.append(record);
    }
    if(!subset.length){
      const blank=el('tr',undefined,'rowempty'),td=el('td','No records in this view. Try another filter.');
      td.colSpan=showingWidth+2;blank.append(td);body.append(blank);
    }
    id('preview').replaceChildren(caption,head,body);
    id('page-info').textContent=(subset.length?fmt(offset+1)+'–'+fmt(offset+subset.length)+' of '+fmt(rows.length)+' records':'0 records')+
      (width>showingWidth?' · First '+showingWidth+' of '+width+' columns shown':'')+
      (state.filter==='removed'?' · Source values shown':'');
    id('prev').disabled=state.page===0;id('next').disabled=state.page>=max;
  }
  async function openFile(file){
    if(!file)return;
    const rev=++state.revision;
    try{
      if(file.size>G.LIMIT.bytes)throw new Error('This file exceeds 5 MiB. Try a smaller UTF-8 export.');
      let input;
      try{input=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());}
      catch{throw new Error('This file is not readable as UTF-8 text. Export it as UTF-8 CSV or TSV and try again.');}
      if(rev!==state.revision)return;
      load(input,file.name);
    }catch(e){if(rev===state.revision){notice(e.message);id('notice').scrollIntoView({block:'nearest'});}}
  }
  function download(data,type,suffix){
    const base=(state.name.replace(/\.[^.]+$/u,'').replace(/[^-\p{L}\p{N}_. ]+/gu,'_').trim()||'gridmend').slice(0,90);
    const url=URL.createObjectURL(new Blob([data],{type}));
    const a=el('a');
    a.href=url;a.download=base+suffix;
    document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    announce('Saved '+base+suffix+'.');
  }
  id('open').addEventListener('click',()=>id('file').click());
  id('file').addEventListener('change',e=>{openFile(e.target.files[0]);e.target.value='';});
  id('paste').addEventListener('click',()=>{id('paste-error').hidden=true;id('paste-dialog').showModal();id('pasted').focus();});
  id('help').addEventListener('click',()=>id('help-dialog').showModal());
  document.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',()=>id(button.dataset.close).close()));
  function paste(){
    ++state.revision;
    try{load(id('pasted').value,'pasted-data.csv');id('paste-dialog').close();id('work').focus();}
    catch(e){id('paste-error').hidden=false;id('paste-error').textContent=e.message;id('pasted').focus();}
  }
  id('inspect-paste').addEventListener('click',paste);
  id('pasted').addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();paste();}});
  id('demo').addEventListener('click',()=>{++state.revision;load(DEMO,'support-export.csv',true,'auto');});
  id('delimiter').addEventListener('change',e=>{
    try{load(state.text,state.name,state.sample,e.target.value);}
    catch(error){notice(error.message);id('delimiter').value=state.mode;}
  });
  controls.forEach(key=>id(key).addEventListener('change',()=>{state.page=0;inspect(false);}));
  id('reset').addEventListener('click',()=>{
    controls.forEach(k=>id(k).type==='checkbox'?id(k).checked=G.DEFAULTS[k]:id(k).value=G.DEFAULTS[k]);
    load(state.text,state.name,state.sample,state.mode);announce('Cleanup rules reset.');
  });
  ['before','after'].forEach(v=>id(v).addEventListener('click',()=>{state.view=v;state.page=0;render();}));
  id('filter').addEventListener('change',e=>{state.filter=e.target.value;state.page=0;drawTable();});
  id('prev').addEventListener('click',()=>{--state.page;drawTable();announce(id('page-info').textContent);});
  id('next').addEventListener('click',()=>{++state.page;drawTable();announce(id('page-info').textContent);});
  id('download').addEventListener('click',()=>{
    const tab=state.delimiter==='\t';
    download(G.csv(state.result,state.delimiter,true),(tab?'text/tab-separated-values':'text/csv')+';charset=utf-8',tab?'-clean.tsv':'-clean.csv');
  });
  id('audit').addEventListener('click',()=>download(JSON.stringify(G.report(state.result,state.delimiter),null,2)+'\n','application/json;charset=utf-8','-audit.json'));
  let dragDepth=0;
  const files=e=>Array.from(e.dataTransfer?.types||[]).includes('Files');
  document.addEventListener('dragenter',e=>{if(files(e)){e.preventDefault();if(++dragDepth===1)document.body.classList.add('dragging');}});
  document.addEventListener('dragover',e=>{if(files(e)){e.preventDefault();e.dataTransfer.dropEffect='copy';}});
  document.addEventListener('dragleave',e=>{if(files(e)&&--dragDepth<=0){dragDepth=0;document.body.classList.remove('dragging');}});
  document.addEventListener('drop',e=>{
    if(files(e)){e.preventDefault();dragDepth=0;document.body.classList.remove('dragging');
      if(e.dataTransfer.files.length===1)openFile(e.dataTransfer.files[0]);
      else notice('Drop one CSV or TSV file at a time.');
    }
  });
  window.addEventListener('blur',()=>{dragDepth=0;document.body.classList.remove('dragging');});
  if(matchMedia('(max-width: 700px)').matches)id('rules-panel').open=false;
  load(DEMO,'support-export.csv',true,'auto');
}());

