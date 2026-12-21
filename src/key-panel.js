/* UI for a deliberately read-only comparison: no writes to the main CSV result. */
'use strict';
globalThis.createGridmendKeyPanel=function({id,el,announce,save,example}){
  const K=globalThis.GridmendKeys, primary=id('key-primary'), secondary=id('key-secondary');
  const perPage=8, fmt=n=>new Intl.NumberFormat('en').format(n);
  let result=null,check=null,columnNames=[],groupIndex=0,rowPage=0;
  function display(s,n){return s.length>n?s.slice(0,n-1)+'…':s;}
  function option(s,value){const o=el('option',s);o.value=value;return o;}
  function columnText(i){return (i+1)+' · '+display(columnNames[i],65);}
  function selectors(oldA,oldB){
    primary.replaceChildren(option('Choose a column',''));
    secondary.replaceChildren(option('No second column',''));
    columnNames.forEach((_,i)=>{primary.append(option(columnText(i),i));secondary.append(option(columnText(i),i));});
    primary.value=oldA;secondary.value=oldB;
    if(primary.value===secondary.value||!primary.value)secondary.value='';
    secondary.disabled=primary.value===''||columnNames.length<2;
    for(const o of secondary.options)o.disabled=o.value!==''&&o.value===primary.value;
  }
  function recalc(){
    groupIndex=0;rowPage=0;
    if(primary.value===''){check=null;}
    else {
      const keys=[Number(primary.value)];
      if(secondary.value!=='')keys.push(Number(secondary.value));
      check=K.compare(result,keys);
    }
    const g=check?.groups.length||0;
    id('key-export').disabled=!g;
    let message='Choose an identifier such as Order ID. Use two columns when an ID repeats legitimately.';
    if(check){
      const noun=(n,s)=>fmt(n)+' '+s+(n===1?'':'s');
      message=(g?noun(g,'conflict group')+' · '+noun(check.affected,'record')+' to review.':'No conflicting records for this key.')+' Compared '+fmt(check.checked)+' '+(check.checked===1?'row':'rows')+' with complete keys; '+fmt(check.incomplete)+' '+(check.incomplete===1?'row':'rows')+' skipped for a blank or missing key.';
    }
    id('key-summary').textContent=message;id('key-details').hidden=!g;
    if(g)draw();else {id('key-table').replaceChildren();id('key-group-title').textContent='';id('key-differences').textContent='';}
  }
  function draw(speak=false){
    const group=check.groups[groupIndex], total=check.groups.length;
    const start=rowPage*perPage,shown=group.rows.slice(start,start+perPage);
    id('key-tag').textContent='GROUP '+fmt(groupIndex+1)+' OF '+fmt(total);
    id('key-group-title').textContent=check.keys.map((k,i)=>display(columnNames[k],45)+': '+display(group.values[i],75)).join('  /  ');
    const fieldLabels=group.differing.map(i=>columnText(i));
    id('key-differences').textContent=fmt(group.rows.length)+' records share this key. '+(fieldLabels.length===1?'Different field: ':'Different fields: ')+fieldLabels.slice(0,4).join(', ')+(fieldLabels.length>4?' and '+fmt(fieldLabels.length-4)+' more (see table).':'.');
    id('key-prev').disabled=groupIndex===0;id('key-next').disabled=groupIndex>=total-1;
    const head=el('thead'),tr=el('tr'),body=el('tbody');
    for(const label of ['Source line',...fieldLabels]){const th=el('th',label);th.scope='col';tr.append(th);}head.append(tr);
    for(const r of shown){
      const tr=el('tr'),line=el('th',r.line);line.scope='row';tr.append(line);
      for(const c of group.differing){
        const val=r.fields[c];
        const td=el('td',val===undefined?'Missing field':val===''?'Empty cell':display(val,270),val===undefined||val===''?'key-placeholder':undefined);
        if(val!==undefined&&val.length>270){
          const detail=el('details'), summary=el('summary','Show full value'), full=el('div',undefined,'key-full');
          summary.setAttribute('aria-label','Show full '+columnText(c)+' value on source line '+r.line);
          detail.append(summary,full);detail.addEventListener('toggle',()=>{full.textContent=detail.open?val:'';});td.append(detail);
        }
        tr.append(td);
      }body.append(tr);
    }
    id('key-table').replaceChildren(el('caption','Source lines and differing cells in the selected conflict group.','sr-only'),head,body);
    id('key-pager').hidden=group.rows.length<=perPage;
    id('key-page-info').textContent=fmt(start+1)+'–'+fmt(start+shown.length)+' of '+fmt(group.rows.length)+' records';
    id('key-rows-prev').disabled=rowPage===0;id('key-rows-next').disabled=start+shown.length>=group.rows.length;
    if(speak)announce(id('key-tag').textContent+'. '+id('key-group-title').textContent+'. '+id('key-page-info').textContent+'.');
  }
  primary.addEventListener('change',()=>{selectors(primary.value,secondary.value);recalc();});
  secondary.addEventListener('change',recalc);
  for(const [which,delta] of [['prev',-1],['next',1]])id('key-'+which).addEventListener('click',()=>{groupIndex+=delta;rowPage=0;draw(true);});
  for(const [which,delta] of [['prev',-1],['next',1]])id('key-rows-'+which).addEventListener('click',()=>{rowPage+=delta;draw(true);});
  id('key-export').addEventListener('click',()=>{if(check?.groups.length)save(K.reviewCSV(result,check,delimiter),delimiter);});
  id('key-example').addEventListener('click',()=>{if(example()){selectors('0','1');recalc();primary.focus();}});
  let delimiter=',';
  return {
    update(next,sep,reset=false){
      const oldA=reset?'':primary.value,oldB=reset?'':secondary.value;
      result=next;delimiter=sep;columnNames=K.columns(result);selectors(oldA,oldB);recalc();
    }
  };
};
