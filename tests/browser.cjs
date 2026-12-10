/* Run with Playwright, Chromium, and a local server serving app/index.html. */
const {chromium}=require(process.env.STILLROOM_PLAYWRIGHT||'playwright');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks');
const dir=process.env.STILLROOM_FIXTURES||'/workspace/work/qa';
const fixtures=name=>Array.from(fs.readFileSync(path.join(dir,name)));
const out=process.env.STILLROOM_RENDERS;
const date=Date.now();

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.STILLROOM_CHROMIUM||undefined,headless:true,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:1360,height:850},deviceScaleFactor:1.25,acceptDownloads:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const t0=performance.now();
  await page.goto(process.env.STILLROOM_URL||'http://127.0.0.1:8765/index.html');
  await page.getByRole('heading',{name:'Documents',exact:true}).waitFor();
  const initialView=Math.round(performance.now()-t0);
  const render=async(name)=>{if(out){await page.waitForTimeout(110);await page.screenshot({path:path.join(out,name+'.png')});}};
  const reset=()=>page.evaluate(()=>{sessions.length=0;activeSession=null;safeWrite('stillroom.recoveries.3',{});dirty=false;current=null;focusMode=false;clearTimeout(toastTimer);document.getElementById('toast').hidden=true;show('home');});
  try{
    await page.evaluate(date=>{
      recents=[
        {path:'Field report.docx',kind:'doc',name:'Field report.docx',date,pinned:true},
        {path:'Project brief.pptx',kind:'deck',name:'Project brief.pptx',date:date-86400000,pinned:false},
        {path:'Studio field guide.pdf',kind:'pdf',name:'Studio field guide.pdf',date:date-172800000,pinned:false}
      ];recentRows();
    },date);
    await render('home');
    await page.getByRole('button',{name:'Report',exact:true}).click();
    await page.getByRole('button',{name:'Layout',exact:true}).click();
    await page.getByRole('button',{name:'Outline',exact:true}).click();
    await page.getByRole('button',{name:'Write',exact:true}).click();
    await render('document');
    const editing=page.locator('#document-content');
    await editing.locator('h1').click();
    await page.keyboard.press('End');await page.keyboard.type(' reviewed');
    assert.match(await editing.innerText(),/Quarterly field report reviewed/);
    await page.getByRole('button',{name:'Insert',exact:true}).click();
    await page.getByRole('button',{name:'Link',exact:true}).click();
    await page.getByLabel('Display text').fill('Project reference');await page.getByLabel('Destination').fill('https://example.com');
    await page.getByRole('button',{name:'Apply',exact:true}).click();
    assert.equal(await editing.locator('a').first().getAttribute('href'),'https://example.com');
    await page.evaluate(()=>{const node=$('#document-content h1'), range=document.createRange();range.selectNodeContents(node);range.collapse(false);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);captureSelection();});
    await page.getByRole('button',{name:'Table',exact:true}).click();
    await page.getByRole('dialog').getByRole('button',{name:'Insert',exact:true}).click();
    assert.ok(await editing.locator('table').count()>=2);
    const save=page.waitForEvent('download');
    await page.getByRole('button',{name:'Save',exact:true}).click();
    const saved=await save;await saved.saveAs(path.join(dir,'browser.docx'));
    const serialized=await page.evaluate(data=>Office.readDoc(Uint8Array.from(data)),fixtures('browser.docx'));
    assert.match(serialized.html,/Project reference/);
    await reset();
    await page.evaluate(bytes=>openPayload({bytes:Uint8Array.from(bytes),name:'browser.docx'}),fixtures('browser.docx'));
    await page.locator('#document-content').getByText('Project reference').waitFor();
    await page.evaluate(async()=>{current.html+='<p>Recovery marker</p>';edited();await persistRecovery(activeSession);});
    await page.reload();
    await page.getByRole('button',{name:'Recover',exact:true}).click();
    await page.getByText('Recovery marker',{exact:true}).waitFor();
    await page.evaluate(async()=>openPayload({bytes:Uint8Array.from([0,1,2]),name:'damaged.docx'}));
    await page.getByText('Recovery marker',{exact:true}).waitFor();
    assert.match(await page.locator('#toast').innerText(),/Open failed/);
    await reset();
    await page.getByRole('button',{name:'Presentations',exact:true}).click();
    await page.getByRole('button',{name:'Project brief',exact:true}).click();
    await page.locator('#editing-canvas [data-object]').first().click();
    await page.getByRole('button',{name:'Transitions',exact:true}).click();
    await page.getByRole('button',{name:'Add effect',exact:true}).click();
    await render('presentation');
    await page.getByRole('button',{name:'Slide show',exact:true}).click();
    await page.getByRole('button',{name:'Present',exact:true}).click();
    await page.getByRole('button',{name:'Next',exact:true}).click();
    await page.waitForTimeout(540);
    await page.getByRole('button',{name:'Next',exact:true}).click();
    await page.waitForTimeout(630);
    assert.match(await page.locator('#show-count').innerText(),/2 \/ 6/);
    await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'Edit',exact:true}).click();
    await page.getByRole('button',{name:'Slide actions',exact:true}).click();
    await page.getByRole('button',{name:'Duplicate slide',exact:true}).click();
    assert.equal(await page.locator('.thumb').count(),7);
    await page.getByRole('button',{name:'Slide actions',exact:true}).click();
    await page.getByRole('button',{name:'Move later',exact:true}).click();
    assert.match(await page.locator('#deck-status').innerText(),/Slide 3 of 7/);
    const original=await page.evaluate(()=>snapshot().slides);
    const slidesSaved=page.waitForEvent('download');
    await page.getByRole('button',{name:'Save',exact:true}).click();
    await page.getByRole('button',{name:'Continue to Save',exact:true}).click();
    await (await slidesSaved).saveAs(path.join(dir,'browser-deck.pptx'));
    const player=await page.evaluate(data=>Office.readDeck(Uint8Array.from(data)),fixtures('browser-deck.pptx'));
    assert.equal(player.slides.length,7);
    assert.ok(player.slides.some(s=>s.animations.length));
    assert.match(player.slides[0].notes,/Introduce/);
    await page.getByRole('button',{name:'Settings',exact:true}).click();
    await page.getByLabel('Color mode',{exact:true}).selectOption('dark');
    await render('settings');
    await page.getByRole('button',{name:'Restore defaults',exact:true}).click();
    await page.getByRole('dialog').getByRole('button',{name:'Restore defaults',exact:true}).click();
    await page.getByRole('button',{name:'Done',exact:true}).click();
    assert.deepEqual(await page.evaluate(()=>snapshot().slides),original);
    await page.evaluate(()=>{dirty=false;current={kind:'pdf',title:'Studio field guide',demo:true,pages:3,searchable:true};show('pdf');});
    await render('pdf-viewer');
    const exports=await page.evaluate(({doc,deck,longDoc,longDeck})=>{
      const started=performance.now();
      const d=Office.readDoc(Uint8Array.from(doc));d.html+='<p>Edited in Stillroom</p>';
      const dw=Office.writeDoc(d);
      const p=Office.readDeck(Uint8Array.from(deck));p.slides[0].objects.find(o=>o.type==='text').text+=' edited in Stillroom';
      p.slides[0].transition='smart';
      const pw=Office.writeDeck(p);
      const ld=[];
      const lp=[];
      for(let i=0;i<5;i++){
        let t=performance.now();Office.readDoc(Uint8Array.from(longDoc));ld.push(performance.now()-t);
        t=performance.now();Office.readDeck(Uint8Array.from(longDeck));lp.push(performance.now()-t);
      }
      return {doc:d,deck:p,dw:Array.from(dw),pw:Array.from(pw),ld,lp,elapsed:performance.now()-started};
    },{doc:fixtures('input.docx'),deck:fixtures('input.pptx'),longDoc:fixtures('long.docx'),longDeck:fixtures('long.pptx')});
    assert.match(exports.doc.html,/<h1[^>]*>.*Independent DOCX fixture/);
    assert.match(exports.doc.html,/<ul>/);
    assert.match(exports.doc.html,/<table>/);
    assert.match(exports.doc.html,/<a href="https:\/\/example.com"/);
    assert.match(exports.doc.html,/<img/);
    assert.equal(exports.deck.slides[0].objects.length,4);
    assert.ok(exports.deck.slides[0].objects.some(o=>o.type==='ellipse'));
    assert.equal(exports.deck.slides[0].notes,'Editable speaker notes');
    fs.writeFileSync(path.join(dir,'output.docx'),Buffer.from(exports.dw));
    fs.writeFileSync(path.join(dir,'output.pptx'),Buffer.from(exports.pw));
    assert.deepEqual(errors,[]);
    const median=items=>items.slice().sort((a,b)=>a-b)[2].toFixed(1);
    console.log(JSON.stringify({initialView,docxMedianMs:median(exports.ld),pptxMedianMs:median(exports.lp),browser:browser.version()},null,2));
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
