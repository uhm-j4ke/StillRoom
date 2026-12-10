/* Exercises Stillroom's actual editor DOM with an isolated stand-in for AppKit file pickers and storage. */
const {chromium,webkit}=require(process.env.STILLROOM_PLAYWRIGHT||'playwright');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const crypto=require('node:crypto');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const assert=require('node:assert/strict');
const exec=promisify(execFile);
const target=process.env.STILLROOM_URL||'http://127.0.0.1:8765/index.html';
const output=process.env.STILLROOM_RENDERS;
const fixtures=path.join(__dirname,'fixtures');
const runFile=process.env.STILLROOM_SOFFICE||'soffice';
const filters={doc:'doc:MS Word 97',docx:'docx:Office Open XML Text',ppt:'ppt:MS PowerPoint 97',pptx:'pptx:Impress MS PowerPoint 2007 XML'};
const files=new Map(), recoveries=new Map();
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const marker=bytes=>bytes.subarray(0,8).toString('hex');
const errorMessages=[];
let nextSave='', nextOpen='', failWrite=false, savePause=null;
let reopenAfterUpdate=null;
let restoredWorkspaces=0;
const notices=[];
async function convert(inBytes,from,to){
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'stillroom-test-'));
  try{
    const input=path.join(temp,'Input.'+from);
    fs.writeFileSync(input,inBytes);
    await exec(runFile,['-env:UserInstallation=file://'+path.join(temp,'profile'),'--headless','--convert-to',filters[to],'--outdir',temp,input],{timeout:30000,maxBuffer:1024*1024});
    return fs.readFileSync(path.join(temp,'Input.'+to));
  }finally{fs.rmSync(temp,{recursive:true,force:true});}
}
const shot=async(p,name)=>{if(output)await p.screenshot({path:path.join(output,name+'.png')});};
const click=(p,name)=>p.getByRole('button',{name,exact:true}).click({timeout:7000});
const buttonAction=(p,key)=>p.locator('button[data-action="'+key+'"]');
const choose=(p,key)=>buttonAction(p,key).click({timeout:7000});
const checkActions=async(page)=>{
  const active=await page.locator('#dialog').isVisible()?'#dialog button:visible':'#app button:visible';
  const list=page.locator(active);
  const broken=await list.evaluateAll(nodes=>nodes.filter(n=>!n.querySelector('.icon svg') || (n.dataset.action&&!commands[n.dataset.action]&&!commands[n.dataset.action.split(':')[0]])).map(n=>n.textContent));
  assert.deepEqual(broken,[]);
  for(let i=0;i<await list.count();i++){
    const loc=list.nth(i);
    if(await loc.isEnabled())await loc.click({trial:true,timeout:5000});
  }
};
const activePath=page=>page.evaluate(()=>activeSession.path);
async function bridge(page){
  await page.exposeFunction('officeTestBridge',async method=>{
    const {data}=method;
    notices.push(method.method);
    switch(method.method){
      case 'ready': return {recoveries:Array.from(recoveries.values()),reopenAfterUpdate};
      case 'updateWorkspaceRestored': restoredWorkspaces++;reopenAfterUpdate=null;return true;
      case 'open':
      case 'openReader': {
        const key=data.path||nextOpen, bytes=files.get(key);
        return bytes?{path:key,name:path.basename(key),fingerprint:digest(bytes),bytes:bytes.toString('base64')}:null;
      }
      case 'chooseOfficeSave': return nextSave?{path:nextSave,fingerprint:files.has(nextSave)?digest(files.get(nextSave)):''}:null;
      case 'officeStat': return {path:data.path,fingerprint:files.has(data.path)?digest(files.get(data.path)):''};
      case 'officeWrite': {
        if(savePause){const pause=savePause;savePause=null;await pause;}
        if(failWrite)throw Error('Simulated disk full');
        const previous=files.get(data.path);
        if((previous?digest(previous):'')!==data.fingerprint)throw Error('The file changed on disk');
        const bytes=Buffer.from(data.bytes,'base64');
        if(data.format.endsWith('x'))assert.ok(marker(bytes).startsWith('504b0304'));
        else assert.equal(marker(bytes),'d0cf11e0a1b11ae1');
        files.set(data.path,bytes);
        return {path:data.path,fingerprint:digest(bytes)};
      }
      case 'officeConvert': return {bytes:(await convert(Buffer.from(data.bytes,'base64'),data.from,data.to)).toString('base64')};
      case 'recoveryWrite':recoveries.set(data.key,data.record);return true;
      case 'recoveryClear':recoveries.delete(data.key);return true;
      case 'rtfText':return 'Reader content from the platform text bridge.';
      case 'pdfPrepare':return {pages:2,searchable:true};
      case 'pdfAction':return {page:2,message:'1 match found'};
      default:return true;
    }
  });
  await page.addInitScript(()=>{
    window.webkit=window.webkit||{};
    Object.defineProperty(window.webkit,'messageHandlers',{configurable:true,value:{stillroom:{postMessage(m){
      window.officeTestBridge(m).then(value=>{
        if(m.method==='startupComplete')window.startupCompleteForTest=true;
        window.nativeResult(m.id,value,null);
      },error=>window.nativeResult(m.id,null,error.message));
    }}}});
  });
}
function inject(text,page){
  return page.locator('#document-content').pressSequentially(text);
}
async function writeBrowser(page,key){
  await page.waitForFunction(key=>sessions.some(s=>s.path===key&&!s.writing&&s.savedRevision===s.revision),key,{timeout:30000});
}
async function home(page){await click(page,'Home');}
async function drag(page,loc,dx,dy){
  const box=await loc.boundingBox();
  assert.ok(box);
  const x=box.x+box.width/2,y=box.y+box.height/2;
  await page.mouse.move(x,y);await page.mouse.down();
  await page.mouse.move(x+dx,y+dy,{steps:15});await page.mouse.up();
}
(async()=>{
  const engine=process.env.STILLROOM_BROWSER==='webkit'?webkit:chromium;
  const browser=await engine.launch(engine===chromium?{executablePath:process.env.STILLROOM_CHROMIUM,headless:true,args:['--no-sandbox']}:{headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:820}});
  page.on('pageerror',e=>errorMessages.push(e.message));
  await bridge(page);
  try{
    const bytes=fs.readFileSync(path.join(fixtures,'input.docx'));
    const deck=fs.readFileSync(path.join(fixtures,'input.pptx'));
    files.set('/docs/Original.docx',bytes);files.set('/docs/Original.pptx',deck);
    if(process.env.STILLROOM_SKIP_LEGACY!=='1'){
      files.set('/docs/Legacy.doc',await convert(bytes,'docx','doc'));
      files.set('/docs/Legacy.ppt',await convert(deck,'pptx','ppt'));
    }
    await page.goto(target);await checkActions(page);await shot(page,'home');
    const templates=page.locator('#template-list');
    await page.getByRole('searchbox',{name:'Search document templates'}).fill('meeting');
    assert.deepEqual(await templates.locator('.template-label').allTextContents(),['Meeting notes']);
    await click(page,'Presentations');
    assert.equal(await page.getByRole('button',{name:'Presentations',exact:true}).getAttribute('aria-pressed'),'true');
    assert.equal(await page.getByRole('combobox',{name:'Filter recent files'}).inputValue(),'deck');
    assert.ok(await templates.getByRole('button',{name:'Project brief',exact:true}).isVisible());
    await click(page,'Documents');
    assert.ok(await templates.getByRole('button',{name:'New document',exact:true}).isVisible());
    await click(page,'New document');await inject('Draft one original',page);
    const a=await page.evaluate(()=>activeSession.id);
    await home(page);await choose(page,'switchFile:'+a);
    assert.match(await page.locator('#document-content').innerText(),/Draft one original/);
    await home(page);await click(page,'New document');await inject('Draft two unique',page);
    const b=await page.evaluate(()=>activeSession.id);
    assert.notEqual(a,b);
    await choose(page,'switchFile:'+a);
    assert.match(await page.locator('#document-content').innerText(),/Draft one original/);
    await page.locator('#document-content').press('End');await page.waitForTimeout(1050);await inject(' revised',page);
    await page.keyboard.press('Meta+z');
    assert.equal((await page.locator('#document-content').innerText()).trim(),'Draft one original');
    await page.keyboard.press('Meta+Shift+z');
    assert.match(await page.locator('#document-content').innerText(),/revised/);
    await page.evaluate(()=>{
      const p=document.querySelector('#document-content p');
      const r=document.createRange();r.setStart(p.firstChild,0);r.setEnd(p.firstChild,5);
      const sel=getSelection();sel.removeAllRanges();sel.addRange(r);
    });
    await page.keyboard.press('Meta+b');
    await page.waitForFunction(()=>document.querySelector('[data-action="doc:bold"]').getAttribute('aria-pressed')==='true');
    await checkActions(page);await shot(page,'document-flat');
    await page.evaluate(()=>{
      const range=document.createRange();range.selectNodeContents(document.querySelector('#document-content'));
      const sel=getSelection();sel.removeAllRanges();sel.addRange(range);
    });
    await page.waitForFunction(()=>document.querySelector('[data-action="doc:bold"]').getAttribute('aria-pressed')==='mixed');
    const zoom=await page.locator('#doc-zoom-label').innerText();
    await page.evaluate(()=>window.nativeMagnify(.16,580,390));
    assert.notEqual(await page.locator('#doc-zoom-label').innerText(),zoom);
    await page.getByLabel('Document zoom mode').selectOption('page');
    nextSave='/docs/Draft one.docx';
    await click(page,'Save');await writeBrowser(page,nextSave);
    await page.locator('#document-content').press('End');await inject(' delayed change',page);
    await choose(page,'switchFile:'+b);
    assert.match(await page.locator('#document-content').innerText(),/Draft two unique/);
    await home(page);await click(page,'New document');await inject('Draft three distinct',page);
    const c=await page.evaluate(()=>activeSession.id);
    await page.evaluate(()=>autosaveWorkspace(nextAutosave-1));
    assert.equal(recoveries.size,0);
    await page.evaluate(()=>autosaveWorkspace(nextAutosave));
    assert.ok(recoveries.has(b)&&recoveries.has(c));
    assert.match(JSON.parse(recoveries.get(b)).project.html,/Draft two unique/);
    assert.match(JSON.parse(recoveries.get(c)).project.html,/Draft three distinct/);
    const written=files.get('/docs/Draft one.docx');
    const roundtrip=await page.evaluate(bytes=>Office.readDoc(Uint8Array.from(bytes)).html,Array.from(written));
    assert.match(roundtrip,/delayed change/);
    await shot(page,'tabs-and-recovery');
    // Concurrent edit completion must keep the new revision dirty and recoverable.
    await choose(page,'switchFile:'+a);
    await inject(' first save revision',page);
    let resume;savePause=new Promise(resolve=>{resume=resolve;});
    await click(page,'Save');
    await page.waitForFunction(()=>activeSession.writing);
    await inject(' newer revision',page);resume();
    await page.waitForFunction(()=>!activeSession.writing);
    assert.equal(await page.evaluate(()=>activeSession.revision>activeSession.savedRevision),true);
    assert.match(JSON.parse(recoveries.get(a)).project.html,/newer revision/);
    // Conflict and a failing write each leave disk contents unchanged.
    files.set('/docs/Draft one.docx',bytes);
    await click(page,'Save');await page.waitForFunction(()=>!activeSession.writing&&activeSession.error.includes('changed on disk'));
    assert.deepEqual(files.get('/docs/Draft one.docx'),bytes);
    failWrite=true;
    await choose(page,'switchFile:'+b);nextSave='/docs/Failure.docx';
    await click(page,'Save');await page.waitForFunction(()=>!activeSession.writing&&activeSession.error.includes('disk full'));
    assert.equal(files.has(nextSave),false);
    failWrite=false;
    // A repeat open selects the existing tab.
    nextOpen='/docs/Original.docx';await home(page);await click(page,'Open file');
    await page.waitForFunction(()=>activeSession.path==='/docs/Original.docx');
    const existing=await page.evaluate(()=>activeSession.id);
    await home(page);await click(page,'Open file');
    await page.waitForFunction(id=>activeSession.id===id,existing);
    assert.equal(await page.evaluate(()=>sessions.filter(s=>s.path==='/docs/Original.docx').length),1);
    if(process.env.STILLROOM_SKIP_LEGACY!=='1'){
      for(const [format,m] of [['doc','doc'],['ppt','deck']]){
        nextOpen='/docs/Legacy.'+format;
        await home(page);await click(page,'Open file');
        await page.waitForFunction(format=>activeSession.format===format,format);
        if(m==='doc')await inject(' Retained legacy content',page);
        else{
          await click(page,'Transitions');
          await page.getByLabel('Transition',{exact:true}).selectOption('wipe');
        }
        await click(page,'Save');await click(page,'Continue to Save');await writeBrowser(page,nextOpen);
        const binary=files.get(nextOpen);
        assert.equal(marker(binary),'d0cf11e0a1b11ae1');
        const normalized=await convert(binary,format,format+'x');
        assert.ok(marker(normalized).startsWith('504b0304'));
      }
      await choose(page,'switchFile:'+existing);
      await choose(page,'fileActions');await click(page,'Save As…');
      await page.getByLabel('File format').selectOption('doc');
      await click(page,'Continue');
      nextSave='/docs/Converted.doc';
      await click(page,'Continue to Save');
      await writeBrowser(page,nextSave);
      assert.equal(marker(files.get(nextSave)),'d0cf11e0a1b11ae1');
      assert.deepEqual(files.get('/docs/Original.docx'),bytes);
    }
    nextOpen='/docs/Original.pptx';
    await home(page);await click(page,'Open file');await page.waitForFunction(()=>activeSession.path==='/docs/Original.pptx');
    await click(page,'Insert');await click(page,'Text');
    const shape=page.locator('#editing-canvas [data-selected=true]');
    const slide=await page.locator('#editing-canvas').boundingBox();
    const bounds=await shape.boundingBox();
    await drag(page,shape,-(bounds.x+bounds.width*.17-slide.x)-26,0);
    assert.ok(await page.evaluate(()=>chosen()[0].x<0),'off-slide object has negative model coordinates');
    assert.equal(await page.locator('#editing-canvas .editing-slide').evaluate(el=>getComputedStyle(el).overflow),'visible');
    await click(page,'Transitions');
    const choices=await page.getByLabel('Transition',{exact:true}).locator('option').count();
    assert.ok(choices>=10);
    for(const effect of ['push-right','wipe','wipe-down','cover','reveal','split','zoom','checker']){
      await page.getByLabel('Transition',{exact:true}).selectOption(effect);
      assert.equal(await page.evaluate(()=>slideNow().transition),effect);
    }
    const map=await page.evaluate(()=>Office.readDeck(Office.writeDeck(current)).slides[0].transition);
    assert.equal(map,'checker');
    await click(page,'Preview');
    await page.waitForFunction(()=>document.querySelectorAll('#show-canvas .slide').length===3);
    await click(page,'Exit');
    await page.getByLabel('Transition',{exact:true}).selectOption('wipe-down');
    await click(page,'Preview');
    await page.waitForFunction(()=>Array.from(document.querySelectorAll('#show-canvas .slide')).some(node=>node.style.clipPath.startsWith('inset(')));
    await click(page,'Replay');
    await click(page,'Exit');
    await click(page,'Add effect');
    assert.equal(await page.evaluate(()=>Office.readDeck(Office.writeDeck(current)).slides[0].animations.length),1);
    await shot(page,'presentation-pasteboard');
    await click(page,'Slide show');await click(page,'Present');
    assert.equal(await page.locator('#show-canvas .slide').first().evaluate(el=>getComputedStyle(el).overflow),'hidden');
    await click(page,'Exit');
    await click(page,'Save');
    await click(page,'Continue to Save');
    await writeBrowser(page,'/docs/Original.pptx');
    assert.equal(await activePath(page),'/docs/Original.pptx');
    // Reader must display and hand off without a write.
    const beforeReader=notices.filter(x=>x==='officeWrite').length;
    await home(page);nextOpen='/docs/Original.docx';await click(page,'Open in Reader');
    await page.locator('#reader-page-content').waitFor();
    assert.ok(await page.locator('#reader-page-content').innerText());
    assert.equal(await page.locator('#reader-page-content').getAttribute('contenteditable'),null);
    await page.getByLabel('Find text',{exact:true}).fill('Independent');
    await click(page,'Find next');
    await checkActions(page);await shot(page,'reader');
    await click(page,'Open in editor');
    await page.locator('#document-content').waitFor();
    assert.equal(notices.filter(x=>x==='officeWrite').length,beforeReader);
    files.set('/docs/Two pages.txt',Buffer.from('Alpha\fOmega'));
    nextOpen='/docs/Two pages.txt';await home(page);await click(page,'Open in Reader');
    await page.getByText('Alpha',{exact:true}).waitFor();
    await click(page,'Next');await page.getByText('Omega',{exact:true}).waitFor();
    files.set('/docs/Picture.png',fs.readFileSync(path.join(fixtures,'image.png')));
    nextOpen='/docs/Picture.png';await home(page);await click(page,'Open in Reader');
    await page.locator('#reader-page-content img').waitFor();
    await choose(page,'switchFile:'+a);
    for(const [dock,look] of [['left','paper'],['right','blueprint'],['top','flat']]){
      await click(page,'Settings');
      await click(page,'Appearance');
      await choose(page,'chooseLook:'+look);
      if(look==='paper')await shot(page,'settings-paper');
      await click(page,'Workspace and Toolbars');
      await page.getByLabel('Document toolbar position').selectOption(dock);
      await page.getByLabel('Presentation toolbar position').selectOption(dock);
      await click(page,'Done');
      assert.equal(await page.locator('.editor-layout').getAttribute('data-dock'),dock);
      assert.match(await page.locator('#document-content').innerText(),/Draft one/);
      await shot(page,'document-'+dock+'-'+look);
      if(dock==='left'||dock==='right'){
        await choose(page,'switchFile:'+await page.evaluate(()=>sessions.find(s=>s.path==='/docs/Original.pptx').id));
        assert.equal(await page.locator('.editor-layout').getAttribute('data-dock'),dock);
        await click(page,'Transitions');
        await shot(page,'presentation-'+dock+'-'+look);
        await choose(page,'switchFile:'+a);
      }
    }
    await page.setViewportSize({width:680,height:510});
    await click(page,'Settings');await click(page,'Appearance');
    await page.getByLabel('Interface text size').fill('21');await page.getByLabel('Interface text size').press('Tab');
    await checkActions(page);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await click(page,'Done');
    const draftRecords=new Map(recoveries);
    assert.ok(draftRecords.size>=2);
    await page.reload();await click(page,'Recover');
    await page.waitForFunction(()=>sessions.length>=2);
    assert.equal(await page.evaluate(()=>sessions.some(s=>s.model.html&&s.model.html.includes('Draft two unique'))),true);
    assert.equal(await page.evaluate(()=>sessions.some(s=>s.model.html&&s.model.html.includes('Draft three distinct'))),true);
    assert.equal(await page.evaluate(()=>sessions.some(s=>s.path==='/docs/Draft one.docx'&&s.model.html.includes('newer revision'))),false);
    recoveries.clear();
    reopenAfterUpdate={
      paths:[
        {path:'/docs/Original.docx',reader:true},
        {path:'/docs/Missing.docx',reader:false},
        {path:'/docs/Original.docx',reader:false},
        {path:'/docs/Original.pptx',reader:false}
      ],
      active:'/docs/Original.docx',
      activeReader:true
    };
    await page.reload();
    await page.waitForFunction(()=>window.startupCompleteForTest===true);
    await page.locator('#reader-page-content').waitFor();
    assert.deepEqual(await page.evaluate(()=>sessions.map(s=>[s.path,s.readOnly])),[
      ['/docs/Original.docx',true],['/docs/Original.docx',false],['/docs/Original.pptx',false]
    ]);
    assert.equal(await page.evaluate(()=>activeSession.readOnly),true);
    assert.equal(restoredWorkspaces,1);
    assert.deepEqual(errorMessages,[]);
    console.log(JSON.stringify({engine:browser.version(),workflow:'pass',legacy:process.env.STILLROOM_SKIP_LEGACY!=='1',writes:notices.filter(x=>x==='officeWrite').length}));
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
