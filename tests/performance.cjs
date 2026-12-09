/* Real one-minute browser tick and repeatable Linux/Chromium performance observations. */
const {chromium}=require(process.env.STILLROOM_PLAYWRIGHT||'playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.STILLROOM_CHROMIUM,headless:true,args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1440,height:820}});
 const connection=await page.context().newCDPSession(page);
 await connection.send('Performance.enable');
 const metric=async name=>(await connection.send('Performance.getMetrics')).metrics.find(v=>v.name===name).value;
 try{
  await page.goto(process.env.STILLROOM_URL||'http://127.0.0.1:8765/index.html');
  await page.getByRole('button',{name:'New document',exact:true}).click();
  await page.locator('#document-content').pressSequentially('First untitled draft');
  const first=await page.evaluate(()=>activeSession.id);
  await page.getByRole('button',{name:'Home',exact:true}).click();
  await page.getByRole('button',{name:'New document',exact:true}).click();
  await page.locator('#document-content').pressSequentially('Second untitled draft');
  const second=await page.evaluate(()=>activeSession.id);
  const start=await page.evaluate(()=>nextAutosave-60000);
  assert.deepEqual(await page.evaluate(()=>Object.keys(browserRecoveries())),[]);
  const idleStart=await metric('TaskDuration');
  await new Promise(resolve=>setTimeout(resolve,3500));
  const idleMs=Math.round(((await metric('TaskDuration'))-idleStart)*1000);
  await page.waitForFunction(ids=>ids.every(id=>Object.prototype.hasOwnProperty.call(browserRecoveries(),id)),[first,second],{timeout:70000,polling:250});
  const duration=Date.now()-start;
  assert.ok(duration>=59700&&duration<=66000,'The two drafts recover on the first real autosave interval.');
  const recovered=await page.evaluate(()=>Object.values(browserRecoveries()).map(record=>record.project.html));
  assert.ok(recovered.some(markup=>markup.includes('First untitled draft')));
  assert.ok(recovered.some(markup=>markup.includes('Second untitled draft')));
  await connection.send('HeapProfiler.collectGarbage');
  const heapBefore=await metric('JSHeapUsedSize');
  const times=await page.evaluate(async()=>{
    const times=[];
    for(let i=0;i<20;i++){
      const start=performance.now();
      newDocument();const id=activeSession.id;
      closeFile(id);
      await new Promise(resolve=>setTimeout(resolve,0));
      times.push(performance.now()-start);
    }
    return times.sort((a,b)=>a-b);
  });
  await connection.send('HeapProfiler.collectGarbage');
  const heapAfter=await metric('JSHeapUsedSize');
  assert.equal(await page.evaluate(()=>sessions.length),2);
  console.log(JSON.stringify({
    runtime:browser.version(),twoDraftsRecoveredAfterMs:duration,
    idleBrowserMainThreadMsPer3500ms:idleMs,
    medianOpenAndCloseNewTabMs:+times[10].toFixed(1),
    jsHeapBeforeMiB:+(heapBefore/(1024*1024)).toFixed(2),jsHeapAfterMiB:+(heapAfter/(1024*1024)).toFixed(2)
  },null,2));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
