const a=require('node:assert/strict'), fs=require('node:fs/promises'), path=require('node:path');
const {pathToFileURL}=require('node:url'), {chromium}=require('playwright');
const G=require('../src/core.js');
const local=path.resolve(process.argv[2]||path.join(__dirname,'../Gridmend.html'));
let checks=0, scans=0, layouts=0, downloads=0;
function ok(b,m){++checks;a.ok(b,m);}
function same(x,y,m){++checks;a.equal(x,y,m);}
const errors=[],traffic=[];
async function watch(context){
  const page=await context.newPage();
  page.on('request',req=>{if(/^(https?|wss?):/i.test(req.url()))traffic.push(req.url());});
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',line=>{if(line.type()==='error')errors.push(line.text());});
  await page.goto(pathToFileURL(local).href);
  await page.locator('#filename').waitFor();
  return page;
}
async function axe(page){
  await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});
  const errors=await page.evaluate(async()=> (await axe.run({runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']})).violations.map(v=>[v.id,v.nodes.map(n=>n.target)]));
  same(JSON.stringify(errors),'[]','axe');scans++;
}
const count=(page,key)=>page.locator('#m-'+key).textContent();
const click=(page,id)=>page.locator('#'+id).click();
const content=(page,id)=>page.locator('#'+id).textContent();
async function save(page,id){
  const [item]=await Promise.all([page.waitForEvent('download'),click(page,id)]);
  downloads++;
  return {name:item.suggestedFilename(),text:await fs.readFile(await item.path(),'utf8')};
}
async function paste(page,text,shortcut=false){
  await click(page,'paste');await page.locator('#pasted').fill(text);
  if(shortcut)await page.locator('#pasted').press('Control+Enter');
  else await click(page,'inspect-paste');
}
async function run(){
  const browser=await chromium.launch({executablePath:process.env.CHROME||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking']});
  try{
    const ctx=await browser.newContext({offline:true,acceptDownloads:true,viewport:{width:1420,height:1050}});
    const p=await watch(ctx);
    same(await content(p,'filename'),'support-export.csv');
    same(await count(p,'source'),'15');same(await count(p,'ready'),'12');
    same(await count(p,'removed'),'3');same(await count(p,'changed'),'3');
    same(await p.locator('#ribbon i').count(),16);
    same(await p.locator('#ribbon .removed').count(),3);
    same(await p.locator('.tablebox tbody tr').count(),12);
    same(await p.locator('#after').getAttribute('aria-pressed'),'true');
    ok(!await p.locator('#next').isEnabled(),'no second page in clean sample');
    await axe(p);
    if(process.env.SHOTS){
      await p.screenshot({path:path.join(process.env.SHOTS,'preview.png'),animations:'disabled',fullPage:true});
      await p.screenshot({path:path.join(process.env.SHOTS,'social.png'),animations:'disabled',clip:{x:32,y:0,width:1280,height:640}});
    }
    const first=await save(p,'download');
    same(first.name,'support-export-clean.csv');
    ok(first.text.startsWith('\ufeffTicket,Customer,City,Status,Note\r\n'));
    same(G.parse(first.text).length,13);
    ok(first.text.includes("Liverpool,Open,'=1+1"));
    ok(!first.text.includes('  Emi '));
    same(G.parse(first.text).filter(r=>r.fields[0]==='1002').length,1);
    const audit=await save(p,'audit');
    same(audit.name,'support-export-audit.json');
    const t=JSON.parse(audit.text);same(t.totals.removed,3);
    a.deepEqual(t.findings.find(r=>r.line===4),{line:4,header:false,issues:['duplicate'],duplicateOfLine:3,action:'removed'});checks++;
    ok(!audit.text.includes('Ada Morris')&&!audit.text.includes('support-export'),'audit has no values or filenames');
    await click(p,'before');
    same(await p.locator('#before').getAttribute('aria-pressed'),'true');
    same(await p.locator('#page-info').textContent(),'1–12 of 16 records');
    await click(p,'next');same(await p.locator('#page-info').textContent(),'13–16 of 16 records');
    ok(!await p.locator('#next').isEnabled());
    await click(p,'prev');same(await p.locator('#page-info').textContent(),'1–12 of 16 records');
    ok(await p.locator('td').getByText('Emi Tanaka',{exact:false}).textContent()==='  Emi Tanaka  ');
    await p.locator('#filter').selectOption('removed');
    same(await p.locator('tr.dropped').count(),3);
    ok((await p.locator('#page-info').textContent()).includes('Source values shown'));
    await p.locator('#duplicates').uncheck();same(await count(p,'removed'),'1');same(await p.locator('tr.dropped').count(),1);
    await p.locator('#blank').uncheck();same(await count(p,'removed'),'0');
    ok(await p.getByText('No records in this view.',{exact:false}).isVisible());
    await p.locator('#ragged').selectOption('pad');
    const padded=await save(p,'download');
    const skipped=G.parse(padded.text).filter(r=>r.fields[0]==='1005')[0];
    same(skipped.fields.length,5);same(skipped.fields[4],'');
    await click(p,'reset');same(await count(p,'removed'),'3');
    await p.locator('#protect').uncheck();
    const noGuard=await save(p,'download');
    ok(noGuard.text.includes('Open,=1+1'),'toggle is reversible');
    await click(p,'reset');
    await p.locator('#file').setInputFiles({name:'stock.tsv',mimeType:'text/tab-separated-values',buffer:Buffer.from('名\tCode\tNotes\nMika\t001\t"line 1\nline 2"\nMika\t001\t"line 1\nline 2"\nVik\t002\ttrail')});
    await p.getByRole('heading',{name:'stock.tsv'}).waitFor();
    same(await content(p,'detected'),'Tab detected.');
    same(await count(p,'source'),'3');same(await count(p,'ready'),'2');
    same(await p.locator('tbody th').allTextContents().then(x=>x.join(',')),'2,6');
    const tab=await save(p,'download');same(tab.name,'stock-clean.tsv');
    a.deepEqual(G.parse(tab.text,'\t').map(r=>r.fields[1]),['Code','001','002']);checks++;
    await p.locator('#delimiter').selectOption('semi');
    ok(await p.locator('#notice').isVisible());
    same(await p.locator('#delimiter').inputValue(),'auto');
    await paste(p,'A,B\n"unclosed',true);
    ok(await p.locator('#paste-dialog').isVisible());
    ok((await content(p,'paste-error')).includes('Unclosed'));
    await axe(p);
    await p.keyboard.press('Escape');
    ok(!await p.locator('#paste-dialog').isVisible());
    same(await content(p,'filename'),'stock.tsv');
    await paste(p,'id;name;url\n42;Jean;<img src="https://example.test/no.jpg">');
    ok(await p.locator('#paste-dialog').isVisible(),'unquoted quote detected; no upload');
    await p.locator('#pasted').fill('id;name;url\n42;Jean;"<img src=""https://example.test/no.jpg"">"\n43;Óscar;Done');
    await click(p,'inspect-paste');
    same(await content(p,'filename'),'pasted-data.csv');
    same(await content(p,'detected'),'Semicolon detected.');
    same(await p.locator('#preview img').count(),0);
    ok((await p.locator('#preview').textContent()).includes('<img src="https://example.test/no.jpg">'));
    await click(p,'help');ok(await p.locator('#help-dialog').isVisible());
    await axe(p);await p.keyboard.press('Escape');
    same(await p.evaluate(()=>document.activeElement.id),'help');
    await p.locator('#file').setInputFiles({name:'binary.csv',mimeType:'application/octet-stream',buffer:Buffer.from([255,254,0,0])});
    await p.getByRole('alert').filter({hasText:'UTF-8'}).waitFor();
    same(await content(p,'filename'),'pasted-data.csv');
    await p.locator('#file').setInputFiles({name:'large.csv',mimeType:'text/csv',buffer:Buffer.alloc(5*1024*1024+1,65)});
    await p.getByRole('alert').filter({hasText:'exceeds 5 MiB'}).waitFor();
    same(await content(p,'filename'),'pasted-data.csv');
    await p.evaluate(()=>{
      const dt=new DataTransfer();dt.items.add(new File(['ID,City\n01,Kyiv'],'dropped.csv',{type:'text/csv'}));
      for(const type of ['dragenter','dragover','drop'])document.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:dt}));
    });
    await p.getByRole('heading',{name:'dropped.csv'}).waitFor();
    same(await count(p,'ready'),'1');
    ok(!await p.locator('body').evaluate(e=>e.classList.contains('dragging')));
    await paste(p,Array.from({length:19},(_,i)=>'C'+i).join(',')+'\n'+Array.from({length:19},(_,i)=>i).join(','));
    ok((await content(p,'page-info')).includes('First 16 of 19 columns shown'));
    same(G.parse((await save(p,'download')).text)[1].fields.length,19);
    await click(p,'demo');
    for(const width of [320,341,360,375,390,411,430,480,510,560,620,675,699,700,701,740,820,900,975,1024,1190,1280,1420,1700]){
      await p.setViewportSize({width,height:900});
      const sizing=await p.evaluate(()=>({doc:document.documentElement.scrollWidth,viewport:innerWidth,work:document.querySelector('.workbench').getBoundingClientRect().width}));
      same(sizing.doc,sizing.viewport,'page horizontal overflow at '+width);
      const unobstructed=await p.locator('#download').evaluate(e=>e.getBoundingClientRect().right<=document.querySelector('.workbench').getBoundingClientRect().right);
      ok(unobstructed,'export control remains fully inside workbench at '+width);
      ok(sizing.work>=Math.min(width-95,1240),'workspace width at '+width);layouts++;
      if([320,390,700,820,1420].includes(width))await axe(p);
    }
    const mobile=await browser.newContext({offline:true,acceptDownloads:true,isMobile:true,hasTouch:true,deviceScaleFactor:1,viewport:{width:390,height:844}});
    const phone=await watch(mobile);
    same(await phone.locator('#rules-panel').getAttribute('open'),null);
    await phone.locator('#rules-panel summary').tap();
    ok(await phone.locator('#duplicates').isVisible(),'phone rules can be expanded');
    await phone.locator('#rules-panel summary').tap();
    await phone.locator('#paste').tap();await phone.locator('#pasted').fill('Order,Name\n0007,Anna\n0007,Anna');
    await phone.locator('#inspect-paste').tap();
    same(await count(phone,'removed'),'1');
    const [finish]=await Promise.all([phone.waitForEvent('download'),phone.locator('#download').tap()]);
    downloads++;
    ok((await fs.readFile(await finish.path(),'utf8')).includes('0007,Anna'));
    await axe(phone);
    if(process.env.SHOTS){await phone.locator('#demo').tap();await phone.evaluate(()=>document.activeElement.blur());await phone.screenshot({path:path.join(process.env.SHOTS,'mobile.png'),fullPage:true,animations:'disabled'});}
    same(traffic.length,0,'external requests');
    same(errors.join('; '),'','browser errors');
    console.log(JSON.stringify({checks,layouts,scans,downloads,networkRequests:traffic.length,browserErrors:errors.length,file:local}));
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});

