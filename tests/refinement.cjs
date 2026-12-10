/* Functional and layout regression checks for the tabbed UI and native bridge. */
const {chromium,webkit}=require(process.env.STILLROOM_PLAYWRIGHT||'playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const engine=process.env.STILLROOM_BROWSER==='webkit'?webkit:chromium;
const url=process.env.STILLROOM_URL||'http://127.0.0.1:8765/index.html';
const image=path.join(__dirname,'fixtures','image.png');
const screenshotDir=process.env.STILLROOM_RENDERS;

async function checkRenders(page,run,name){
  const selector=await page.locator('#dialog').isVisible()?'#dialog button:visible':
    await page.locator('#show').isVisible()?'#show button:visible':'#app button:visible';
  const controls=await page.locator(selector).evaluateAll(nodes=>nodes.map(b=>({
    text:b.getAttribute('aria-label')||b.textContent.trim(),
    name:b.dataset.action||b.dataset.slide||(b.type==='submit'?'submit':'dialog'),
    icon:!!b.querySelector('svg path,svg rect,svg circle'),
    writable:b.matches('button[data-action]')?!!(commands[b.dataset.action]||commands[b.dataset.action.split(':')[0]]):true,
    disabled:b.disabled,
    enough:b.getBoundingClientRect().height>=24,
  })));
  for(const item of controls){
    assert.ok(item.text,name+' has an unnamed control');
    assert.ok(item.icon,name+' is missing a glyph for '+item.text);
    assert.ok(item.writable,name+' has no handler for '+item.name);
    assert.ok(item.enough,name+' has a small target for '+item.text);
  }
  const clashes=await page.evaluate(()=>{
    const cross=(a,b)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>2&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>2;
    return Array.from(document.querySelectorAll('.workspace-top,.ribbon-tabs,.ribbon-tools,.dialog .actions,.inspector .actions,.settings-nav')).flatMap(group=>{
      const boxes=Array.from(group.querySelectorAll('button')).filter(b=>b.getBoundingClientRect().width);
      return boxes.flatMap((b,i)=>boxes.slice(i+1).filter(o=>cross(b.getBoundingClientRect(),o.getBoundingClientRect())).map(o=>b.textContent+' and '+o.textContent));
    });
  });
  assert.deepEqual(clashes,[],name+' has overlapping controls');
  for(let i=0;i<controls.length;i++){
    const button=controls[i];
    if(!button.disabled)await page.locator(selector).nth(i).click({trial:true,timeout:5000});
    run.checked.add(button.name);
    run.targets++;
  }
}
const click=(p,name)=>p.getByRole('button',{name,exact:true}).click();
const dialogClick=(p,name)=>p.getByRole('dialog').getByRole('button',{name,exact:true}).click();
const capture=async(p,name)=>{if(screenshotDir){await p.locator('.ribbon-body').evaluateAll(nodes=>nodes.forEach(n=>n.scrollLeft=0));await p.screenshot({path:path.join(screenshotDir,name+'.png')});}};
async function chooseImage(page){
  const pending=page.waitForEvent('filechooser');
  await click(page,'Picture');
  await (await pending).setFiles(image);
}
async function drag(page,source,target){
  const a=await source.boundingBox();
  assert.ok(a,'visible source for drag');
  const b=typeof target==='function'?target(a):target;
  await page.mouse.move(a.x+a.width/2,a.y+a.height/2);
  await page.mouse.down();
  await page.mouse.move(b.x,b.y,{steps:12});
  await page.mouse.up();
}
async function mockNative(page){
  const picture=fs.readFileSync(image).toString('base64');
  await page.addInitScript(picture=>{
    window.bridgeLog=[];
    window.mockSavePath='/tmp/Stillroom-check.docx';
    window.mockOpenPayload=null;
    window.webkit=window.webkit||{};
    Object.defineProperty(window.webkit,'messageHandlers',{configurable:true,value:{stillroom:{postMessage(message){
      window.bridgeLog.push({method:message.method,data:message.data});
      let value=true;
      switch(message.method){
        case 'ready': value=null;break;
        case 'image': value={bytes:picture,name:'Sample.png'};break;
        case 'open':case 'openReader': value=window.mockOpenPayload;break;
        case 'chooseOfficeSave': value=window.mockSavePath?{path:window.mockSavePath,fingerprint:''}:null;break;
        case 'officeWrite': value={path:message.data.path,fingerprint:'mock-write'};break;
        case 'pdfPrepare': value={pages:3,searchable:true};break;
        case 'pdfAction': value={page:message.data.action==='next'?2:1,message:message.data.action==='find'?'1 match found':''};break;
        case 'clipboard': value='Pasted without formatting';break;
      }
      queueMicrotask(()=>window.nativeResult(message.id,value,null));
    }}}});
  },picture);
}
(async()=>{
  const launch=engine===chromium?{executablePath:process.env.STILLROOM_CHROMIUM||undefined,headless:true,args:['--no-sandbox']}:{headless:true};
  const browser=await engine.launch(launch);
  const run={checked:new Set(),targets:0};const errors=[];
  const view=await browser.newPage({viewport:{width:1360,height:850}});
  const nativeView=await browser.newPage({viewport:{width:1152,height:800}});
  for(const p of [view,nativeView])p.on('pageerror',e=>errors.push(e.message));
  const scan=(p,title)=>checkRenders(p,run,title);
  try{
    await view.goto(url);await scan(view,'Home');
    await click(view,'Report');await scan(view,'Write');
    await click(view,'Insert');await scan(view,'Document Insert');
    await view.locator('#document-content h1').click();
    await chooseImage(view);
    const pic=view.locator('#document-content img');
    await pic.waitFor();
    await view.locator('.ribbon-tab.contextual[aria-pressed=true]').waitFor();
    await view.waitForFunction(()=>document.querySelector('#picture-frame').offsetHeight>20);
    await scan(view,'Document Picture');
    const w0=+(await pic.getAttribute('width'));
    await drag(view,view.locator('.picture-handle.se'),box=>({x:box.x+82,y:box.y+49}));
    assert.ok(+(await pic.getAttribute('width'))>w0,'Document resize handle updates the width');
    await click(view,'Size');
    await view.getByRole('spinbutton',{name:'Width (px)'}).fill('190');
    await dialogClick(view,'Apply');
    assert.equal(+(await pic.getAttribute('width')),190);
    await click(view,'Write');await click(view,'Undo');
    assert.notEqual(+(await pic.getAttribute('width')),190);
    await click(view,'Redo');assert.equal(+(await pic.getAttribute('width')),190);
    await click(view,'Picture');
    await click(view,'Wrapping');
    await view.getByLabel('Wrap text').selectOption('right');
    await dialogClick(view,'Apply');
    assert.match(await pic.getAttribute('style'),/float: right/);
    await click(view,'Wrapping');
    await view.getByLabel('Wrap text').selectOption('inline');
    await dialogClick(view,'Apply');
    const textTarget=view.locator('#document-content h2').first();
    const end=await textTarget.boundingBox();
    await drag(view,pic,{x:end.x+58,y:end.y+end.height/2});
    assert.ok(await textTarget.locator('img').count(),'Drag puts the document picture in a new paragraph');
    await click(view,'Move down');
    assert.equal(await textTarget.locator('img').count(),0);
    await capture(view,'document-picture');
    await click(view,'Home');await scan(view,'Home with work open');
    await click(view,'Resume editing');assert.equal(await pic.count(),1);
    await click(view,'Layout');await scan(view,'Document Layout');
    await click(view,'Page setup');await scan(view,'Page setup dialog');await dialogClick(view,'Cancel');
    await click(view,'Outline');assert.ok(await view.locator('#doc-outline').count());
    await click(view,'Write');await click(view,'Format');await scan(view,'Document formatting');await dialogClick(view,'Done');
    await click(view,'File actions');await scan(view,'File actions');await dialogClick(view,'Done');
    await click(view,'Home');await click(view,'Presentations');await click(view,'Project brief');
    assert.equal(await view.evaluate(()=>sessions.length),2);
    await scan(view,'Deck Edit');
    await click(view,'Slide actions');await scan(view,'Slide actions');await dialogClick(view,'Done');
    await click(view,'Insert');await scan(view,'Deck Insert');
    await chooseImage(view);
    await view.locator('.ribbon-tab.contextual[aria-pressed=true]').waitFor();
    await scan(view,'Deck Picture and inspector');
    const slideImage=view.locator('#editing-canvas [data-object].image');
    const slideData=()=>view.evaluate(()=>chosen().map(({x,y,w,h})=>({x,y,w,h}))[0]);
    const initial=await slideData();
    await drag(view,slideImage,box=>({x:box.x+box.width/2+85,y:box.y+box.height/2+22}));
    const moved=await slideData();assert.notEqual(moved.x,initial.x);assert.notEqual(moved.y,initial.y);
    await drag(view,slideImage.locator('.handle.nw'),box=>({x:box.x-72,y:box.y-38}));
    const resized=await slideData();assert.ok(resized.w>moved.w);
    assert.ok(Math.abs(resized.w/resized.h-initial.w/initial.h)<.01);
    await click(view,'Position');await view.getByLabel('Horizontal').fill('130');await view.getByLabel('Vertical').fill('95');await dialogClick(view,'Apply');
    const positioned=await slideData();assert.equal(positioned.x,130);assert.equal(positioned.y,95);
    await click(view,'Lock proportions');await click(view,'Size');
    await view.getByRole('dialog').getByLabel('Width',{exact:true}).fill('200');await view.getByRole('dialog').getByLabel('Height',{exact:true}).fill('70');await dialogClick(view,'Apply');
    const stretched=await slideData();assert.equal(stretched.w,200);assert.equal(stretched.h,70);
    await capture(view,'presentation-picture');
    await click(view,'Format');await click(view,'Slide');await scan(view,'Slide inspector');await click(view,'Transitions');await scan(view,'Effects inspector');
    await click(view,'Slide show');await scan(view,'Slide show tools');
    await click(view,'Present');await scan(view,'Slideshow controls');await click(view,'Exit');
    await click(view,'Settings');
    for(const section of ['Appearance','Workspace and Toolbars','Documents','Presentations','Files and Autosave','Accessibility','Keyboard Shortcuts','Presets','About']){
      await click(view,section);await scan(view,'Settings '+section);
    }
    await click(view,'Done');
    await view.setViewportSize({width:570,height:535});
    await view.evaluate(()=>document.documentElement.classList.add('no-flex-gap'));
    await click(view,'Edit');await scan(view,'Compact deck and legacy spacing');
    const viewportOverflow=await view.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+2);
    assert.equal(viewportOverflow,false);

    await mockNative(nativeView);
    await nativeView.goto(url);
    await click(nativeView,'New document');await nativeView.locator('#document-content').pressSequentially('Unclosed work');
    await nativeView.waitForFunction(()=>bridgeLog.some(m=>m.method==='documentEdited'&&m.data.value));
    await click(nativeView,'Home');
    await click(nativeView,'Resume editing');assert.match(await nativeView.locator('#document-content').innerText(),/Unclosed work/);
    await click(nativeView,'Close window');
    await nativeView.waitForFunction(()=>bridgeLog.some(m=>m.method==='closeWindow'));
    await nativeView.evaluate(async()=>{mockSavePath=null;await window.nativeCloseSave();});
    assert.equal(await nativeView.evaluate(()=>bridgeLog.at(-1).method),'closeCancel');
    await nativeView.evaluate(async()=>{mockSavePath='/tmp/Stillroom-check.stillroom';await window.nativeCloseSave();});
    assert.ok(await nativeView.evaluate(()=>bridgeLog.some(m=>m.method==='close')));
    await nativeView.evaluate(async()=>{await window.nativeCloseDiscard();mockOpenPayload={
      name:'Guide.pdf',path:'/tmp/Guide.pdf',bytes:btoa('%PDF-1.4 mock')
    };});
    await click(nativeView,'Open in Reader');await nativeView.locator('#pdf-native').waitFor();
    await scan(nativeView,'PDF toolbar');
    for(const action of ['Next page','Previous page','Fit page','Fit width','Zoom out','Zoom in','Thumbnails','Print']){
      await click(nativeView,action);
    }
    await nativeView.getByLabel('Find text in PDF').fill('Guide');
    await click(nativeView,'Find');await nativeView.getByText('1 match found',{exact:true}).waitFor();
    const requests=await nativeView.evaluate(()=>bridgeLog.filter(m=>m.method==='pdfAction').map(x=>x.data.action));
    for(const method of ['next','prev','fit','width','out','in','thumbs','print','find'])assert.ok(requests.includes(method),method);
    await click(nativeView,'Home');await click(nativeView,'Resume viewing');await nativeView.locator('#pdf-native').waitFor();
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({engine:browser.version(),checkedTargets:run.targets,distinctActions:run.checked.size},null,2));
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
