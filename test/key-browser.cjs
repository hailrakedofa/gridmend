'use strict';
const A=require('node:assert/strict'), fs=require('node:fs/promises'), path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const file=path.resolve(process.argv[2]||path.join(__dirname,'../Gridmend.html'));
let assertions=0,scans=0,downloads=0;const errors=[],external=[];
function eq(actual,expected,label){A.deepEqual(actual,expected,label);assertions++;}
function ok(value,label){A.ok(value,label);assertions++;}
function independentCSV(text,del=','){
  const rows=[],record=[];let cell='',q=false;
  text=text.replace(/^\ufeff/,'');
  for(let i=0;i<text.length;i++){const c=text[i];
    if(c==='"'){if(q&&text[i+1]==='"'){cell+='"';i++;}else q=!q;}
    else if(c===del&&!q){record.push(cell);cell='';}
    else if((c==='\n'||c==='\r')&&!q){if(c==='\r'&&text[i+1]==='\n')i++;rows.push([...record,cell]);record.length=0;cell='';}
    else cell+=c;
  }
  if(cell||record.length)rows.push([...record,cell]);A.equal(q,false,'balanced CSV export');return rows;
}
async function watch(c){
 const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('console',e=>{if(e.type()==='error')errors.push(e.text());});
 p.on('request',r=>{if(/^(https?|wss?):/i.test(r.url()))external.push(r.url());});
 await p.goto(pathToFileURL(file).href);await p.getByRole('heading',{name:'support-export.csv'}).waitFor();return p;
}
async function ax(p){
 await p.addScriptTag({path:require.resolve('axe-core/axe.min.js')});
 const result=await p.evaluate(async()=> (await axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']})).violations.map(v=>[v.id,v.nodes.map(n=>n.target)]));
 eq(result,[],'axe A/AA');scans++;
}
const btn=(p,id)=>p.locator('#'+id).click(), txt=(p,id)=>p.locator('#'+id).textContent(), sel=(p,id,v)=>p.locator('#'+id).selectOption(v);
async function save(p,id){const [item]=await Promise.all([p.waitForEvent('download'),btn(p,id)]);downloads++;
 return {name:item.suggestedFilename(),buf:await fs.readFile(await item.path())};}
async function paste(p,text){await btn(p,'paste');await p.locator('#pasted').fill(text);await p.locator('#pasted').press('Control+Enter');}
async function shot(p,filename){if(!process.env.KEY_SHOTS)return;await p.locator('#key-panel').screenshot({path:path.join(process.env.KEY_SHOTS,filename),animations:'disabled'});}
async function go(){
 const b=await chromium.launch({executablePath:process.env.CHROME||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking']});
 try{
 const c=await b.newContext({offline:true,acceptDownloads:true,viewport:{width:1280,height:850}}),p=await watch(c);
 eq(await p.locator('#key-primary').inputValue(),'','opt-in');
 ok(await p.locator('#key-secondary').isDisabled(),'second key initially disabled');ok(await p.locator('#key-export').isDisabled(),'no export while inactive');ok(await p.locator('#key-details').isHidden(),'no distractor table initially');
 await btn(p,'key-example');eq(await txt(p,'filename'),'order-example.csv');eq(await p.locator('#key-primary').inputValue(),'0');eq(await p.locator('#key-secondary').inputValue(),'1');
 eq(await txt(p,'m-source'),'10');eq(await txt(p,'m-ready'),'9');
 eq(await txt(p,'key-summary'),'2 conflict groups · 4 records to review. Compared 8 rows with complete keys; 1 row skipped for a blank or missing key.');
 eq(await txt(p,'key-differences'),'2 records share this key. Different field: 3 · Depot.');eq(await p.locator('#key-table tbody th').allTextContents(),['2','3']);
 eq(await p.locator('#key-table td').allTextContents(),['Bristol','York']);ok(await p.locator('#key-prev').isDisabled(),'first group boundary');
 await p.locator('#key-panel').scrollIntoViewIfNeeded();await p.evaluate(()=>document.activeElement.blur());await shot(p,'identity.png');await ax(p);
 const clean=await save(p,'download'),audit=await save(p,'audit'),sheet=await save(p,'key-export');
 eq(sheet.name,'order-example-conflicts.csv');ok(sheet.buf.subarray(0,3).equals(Buffer.from([239,187,191])),'UTF-8 BOM');
 const expected=[
 ['Gridmend group','Gridmend source line','Order','SKU','Depot','Quantity','Status'],
 ['1','2','0042','MUG','Bristol','2','Ready'],['1','3','0042','MUG','York','2','Ready'],
 ['2','9','0045','TEA','York','4','Ready'],['2','10','0045','TEA','York','4','Backordered']];
 eq(independentCSV(sheet.buf.toString()),expected,'every field and ordering in dedicated export');
 await btn(p,'key-next');eq(await txt(p,'key-tag'),'GROUP 2 OF 2');eq(await p.locator('#key-table td').allTextContents(),['Ready','Backordered']);ok(await p.locator('#key-next').isDisabled(),'last group boundary');
 await p.locator('#key-prev').focus();await p.keyboard.press('Enter');eq(await txt(p,'key-tag'),'GROUP 1 OF 2','keyboard group navigation');
 await sel(p,'key-secondary','');eq(await txt(p,'key-summary'),'3 conflict groups · 7 records to review. Compared 8 rows with complete keys; 1 row skipped for a blank or missing key.');
 eq(independentCSV((await save(p,'key-export')).buf.toString()).length,8,'simple-key sheet includes 7 rows');
 await sel(p,'key-primary','1');ok(await p.locator('#key-secondary option[value="1"]').isDisabled(),'primary cannot repeat as secondary');
 await sel(p,'key-primary','');ok(await p.locator('#key-export').isDisabled(),'turning check off disables export');
 eq((await save(p,'download')).buf,clean.buf,'normal clean export byte-identical before/after key checks');
 eq((await save(p,'audit')).buf,audit.buf,'normal private JSON audit byte-identical before/after key checks');
 ok(!audit.buf.toString().includes('Bristol')&&!audit.buf.toString().includes('order-example'),'no values/filename in private audit');
 await paste(p,'Account\tPart\tNote\n0007\ta\t"first\nline"\n0007\ta\t"quote ""here"""\n7\ta\tother\n\ta\tunknown');
 eq(await p.locator('#key-primary').inputValue(),'','new input clears key selection');await sel(p,'key-primary','0');await sel(p,'key-secondary','1');
 eq(await p.locator('#key-table tbody th').allTextContents(),['2','4'],'multiline source coordinates');
 const tsv=await save(p,'key-export');eq(tsv.name,'pasted-data-conflicts.tsv');eq(independentCSV(tsv.buf.toString(),'\t').slice(1).map(r=>[r[1],r[2],r.at(-1)]),[['2','0007','first\nline'],['4','0007','quote "here"']]);
 const beforeInvalid=await txt(p,'key-summary');p.once('dialog',async d=>{await d.dismiss();});await btn(p,'key-example');eq(await txt(p,'filename'),'pasted-data.csv','cancel retains user data');eq(await txt(p,'key-summary'),beforeInvalid);
 await p.locator('#file').setInputFiles({name:'broken.csv',mimeType:'text/csv',buffer:Buffer.from('ID,X\n"unterminated')});await p.getByRole('alert').filter({hasText:'Unclosed'}).waitFor();
 eq(await txt(p,'key-summary'),beforeInvalid,'failed import preserves selected comparison');eq((await save(p,'key-export')).buf,tsv.buf);
 await paste(p,'K,Part,Note\nA,pad,\nA,pad\nB,ok,SAME\nB,ok,SAME\n ,pad,do-not-match');await sel(p,'key-primary','0');await sel(p,'key-secondary','1');
 eq(await p.locator('#key-table td').allTextContents(),['Empty cell','Missing field']);await sel(p,'ragged','pad');ok(await p.locator('#key-details').isHidden(),'padding reconciles a pure-width conflict');ok(await p.locator('#key-export').isDisabled(),'no empty export');await sel(p,'ragged','keep');
 await paste(p,'ID,Value\nX,<b>first</b>\nX,=A\nX,@B');await p.locator('#protect').uncheck();await sel(p,'key-primary','0');
 eq(await p.locator('#key-table td b').count(),0,'field treated as literal text');const guarded=independentCSV((await save(p,'key-export')).buf.toString());eq(guarded.map(r=>r.at(-1)).slice(1),['<b>first</b>',"'=A","'@B"]);ok((await save(p,'download')).buf.toString().includes('X,=A'),'normal export still follows independent cleanup choice');
 await p.locator('#protect').check();const long='x'.repeat(630);await paste(p,'K,Notes\n0007,'+long+'A\n0007,'+long+'B');await sel(p,'key-primary','0');
 ok((await p.locator('#key-table td').first().innerText()).length<340,'default long value bounded');const toggle=p.locator('#key-table td details summary').first();await toggle.focus();await p.keyboard.press('Enter');
 await p.getByText(long+'A',{exact:true}).waitFor();eq(await p.locator('#key-table .key-full').first().textContent(),long+'A','long differences inspectable with keyboard');await p.keyboard.press('Enter');
 const records=['K,v',...Array.from({length:25},(_,i)=>'007,'+i),'5,single','008,one','008,two'];await paste(p,records.join('\n'));await sel(p,'key-primary','0');
 eq(await txt(p,'key-page-info'),'1–8 of 25 records');eq(await p.locator('#key-table tbody tr').count(),8);await btn(p,'key-rows-next');eq(await txt(p,'key-page-info'),'9–16 of 25 records');
 await btn(p,'key-rows-next');await btn(p,'key-rows-next');eq(await txt(p,'key-page-info'),'25–25 of 25 records');ok(await p.locator('#key-rows-next').isDisabled(),'group row pages stop');await btn(p,'key-next');eq(await txt(p,'key-page-info'),'1–2 of 2 records','group navigation resets row page');
 await paste(p,'id;id;;'+Array.from({length:17},(_,i)=>'d'+i).join(';')+'\n'+['X',...Array(18).fill('a'),'last'].join(';')+'\n'+['Y',...Array(18).fill('a'),'last'].join(';'));
 eq(await p.locator('#key-primary option').count(),21,'includes all 20 columns');await sel(p,'key-primary','19');eq(await p.locator('#key-table td').allTextContents(),['X','Y'],'keys beyond first 16 preview columns');
 p.once('dialog',d=>d.accept());await btn(p,'key-example');
 for(const width of [320,341,360,390,430,500,570,571,640,700,701,820,1024,1280,1600]){
   await p.setViewportSize({width,height:850});eq(await p.evaluate(()=>document.documentElement.scrollWidth),width,'no horizontal page overflow '+width);
   for(const key of ['key-primary','key-secondary','key-export','key-prev','key-next'])ok(await p.locator('#'+key).evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+.5&&r.width>=31&&r.height>=31;}),'button/select not clipped '+key+' at '+width);
   if([320,570,820,1280].includes(width))await ax(p);
 }
 const phone=await b.newContext({offline:true,acceptDownloads:true,isMobile:true,hasTouch:true,viewport:{width:390,height:844},deviceScaleFactor:1}),m=await watch(phone);
 await m.locator('#key-example').tap();await m.locator('#key-next').tap();eq(await txt(m,'key-tag'),'GROUP 2 OF 2','touch flow');await ax(m);await shot(m,'identity-mobile.png');
 const [dl]=await Promise.all([m.waitForEvent('download'),m.locator('#key-export').tap()]);downloads++;eq(independentCSV(await fs.readFile(await dl.path(),'utf8')),expected,'touch download');
 eq(external,[],'no external requests');eq(errors,[],'no console or page errors');console.log(JSON.stringify({keyReviewAssertions:assertions,axeScans:scans,downloads,layoutWidths:15,externalRequests:external.length,browserErrors:errors.length,browser:b.version()}));
 }finally{await b.close();}
}
go().catch(e=>{console.error(e);process.exitCode=1;});
