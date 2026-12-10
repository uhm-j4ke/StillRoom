/* Open-file sessions, Office saving and per-file recovery. */
'use strict';

const sessions=[];
const officeFormats={doc:['docx','doc'],deck:['pptx','ppt']};
const readerExtensions=['pdf','doc','docx','ppt','pptx','txt','rtf','png','jpg','jpeg'];
const editable=model=>!!model&&Object.prototype.hasOwnProperty.call(officeFormats,model.kind);
const fileExtension=name=>String(name||'').toLowerCase().split('.').pop();
const pathKey=path=>String(path||'').normalize('NFC').toLowerCase();
let activeSession=null, untitledCounter=0, autosaveRunning=false, dialogSave=false, nextAutosave=0;

function sessionForPath(path,readOnly=false){
  return path&&sessions.find(s=>pathKey(s.path)===pathKey(path)&&s.readOnly===readOnly);
}
function makeSession(model,options={}){
  const isEditable=editable(model), path=options.path||'';
  if(!path&&isEditable&&!options.title)model.title='Untitled '+(++untitledCounter);
  else if(options.title)model.title=options.title;
  return {
    id:options.id||Office.uid(),model,path,format:options.format||(isEditable?officeFormats[model.kind][0]:''),
    fingerprint:options.fingerprint||'',readOnly:!isEditable,revision:options.dirty?1:0,savedRevision:0,
    time:options.time||0,recoveryRevision:-1,writing:false,error:'',losses:options.losses||[],
    requiresReview:!!options.requiresReview,accepted:new Set(),closing:false,view:null,zoom:prefs.zoom,zoomFit:prefs.fit?'width':false
  };
}
function getSession(id){return sessions.find(s=>s.id===id);}
function captureWorkspace(){
  const s=activeSession;
  if(!s||current!==s.model||!editable(current)||route!==current.kind)return;
  const stage=$(route==='doc'?'#document-stage':'#deck-stage');
  const scroll=stage?[stage.scrollLeft,stage.scrollTop]:[0,0];
  s.zoom=zoom;s.zoomFit=zoomFit;
  const view=route==='doc'?captureDocWorkspace():{slideAt,selected:Array.from(selected),deckUndo,deckRedo,deckRibbonTab,inspectorTab,animPick};
  s.view=Object.assign(view,{scroll,focusMode});
}
function unloadWorkspace(){
  if(docResize){docResize.disconnect();docResize=null;}
  if(deckResize){deckResize.disconnect();deckResize=null;}
  if(thumbObserver){thumbObserver.disconnect();thumbObserver=null;}
  if(showState)exitShow();
}
function openSession(s,options={}){
  captureWorkspace();
  unloadWorkspace();
  activeSession=s;
  current=s.model;
  current.path=s.path;
  dirty=s.revision!==s.savedRevision;
  revision=s.revision;saving=s.writing;zoom=s.zoom;zoomFit=s.zoomFit;
  focusMode=!!(s.view&&s.view.focusMode);
  if(current.kind==='doc'){
    initDoc();
    if(s.view)restoreDocWorkspace(s.view);
  }else if(current.kind==='deck'){
    initDeck();
    if(s.view){
      ({slideAt,deckUndo,deckRedo,deckRibbonTab,inspectorTab,animPick}=s.view);
      selected=new Set(s.view.selected);
    }
  }
  if(current.kind==='pdf')current.pdfReady=false;
  show(current.kind);
  if(current.kind==='doc'&&s.view)restoreDocViewSelection(s.view);
  if(s.view&&s.view.scroll){
    const stage=$(current.kind==='doc'?'#document-stage':'#deck-stage');
    if(stage){stage.scrollLeft=s.view.scroll[0];stage.scrollTop=s.view.scroll[1];}
  }
  if(current.kind==='pdf'&&options.activate!==false)activatePDFSession(s);
}
function addSession(model,options={}){
  const s=makeSession(model,options);
  sessions.push(s);
  openSession(s,options);
  return s;
}
function workspaceTabs(){
  if(!sessions.length)return '';
  return '<nav class="workspace-tabs" aria-label="Open files">'+sessions.map(s=>{
    const selected=s===activeSession, unsaved=editable(s.model)&&s.savedRevision!==s.revision;
    return '<div class="workspace-tab'+(selected?' active':'')+'">'+
      button('switchFile:'+s.id,s.model.title,s.model.kind==='reader'?'pdf':s.model.kind,{pressed:selected,className:'subtle',title:s.model.title+(unsaved?' · Unsaved changes':'')})+
      '<span class="tab-indicator" aria-hidden="true">'+(s.writing?'○':unsaved?'●':'')+'</span>'+
      button('closeFile:'+s.id,'Close '+s.model.title,'close',{iconOnly:true,className:'subtle'})+'</div>';
  }).join('')+'</nav>';
}
function refreshWorkspaceTabs(){
  const mount=$('#workspace-tab-mount');
  if(!mount)return;
  const focused=document.activeElement&&document.activeElement.dataset.action,
    old=$('.workspace-tabs',mount), left=old?old.scrollLeft:0;
  if(old){
    const tabs=$$('.workspace-tab',old);
    if(tabs.length===sessions.length){
      tabs.forEach((tab,i)=>{
        const s=sessions[i], mark=$('.tab-indicator',tab), title=$('[data-action^="switchFile:"]',tab);
        const unsaved=editable(s.model)&&s.revision!==s.savedRevision;
        if(title&&title.dataset.action==='switchFile:'+s.id){
          mark.textContent=s.writing?'○':unsaved?'●':'';
          const desired=s.model.title;
          if(title.textContent!==desired){
            title.lastChild.textContent=desired;
            const close=$('[data-action^="closeFile:"]',tab);
            close.setAttribute('aria-label','Close '+desired);close.title='Close '+desired;
          }
          title.title=desired+(unsaved?' · Unsaved changes':'');
        }
      });
      return;
    }
  }
  mount.innerHTML=workspaceTabs();
  const list=$('.workspace-tabs',mount);if(list)list.scrollLeft=left;
  if(focused){const btn=$$('button',mount).find(b=>b.dataset.action===focused);if(btn)btn.focus();}
}
function workspaceEdited(){
  return sessions.some(s=>editable(s.model)&&s.revision!==s.savedRevision);
}
function statusFor(s){
  if(!s||!editable(s.model))return '';
  if(s.writing)return 'Saving…';
  if(s.error)return 'Save failed'+(s.recoveryRevision===s.revision?' · Recovery copy available':'');
  if(s.revision!==s.savedRevision||!s.path){
    if(s.recoveryRevision===s.revision)return s.path?'Unsaved changes · Recovery copy available':'Unnamed · Recovery copy available';
    return s.revision!==s.savedRevision?'Unsaved changes':'Unnamed';
  }
  return s.time?'Saved · '+new Date(s.time).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}):'Open · '+s.format.toUpperCase();
}
function notifySession(s){
  if(activeSession===s){
    dirty=s.revision!==s.savedRevision;revision=s.revision;saving=s.writing;
    const title=$('#file-title');if(title)title.textContent=s.model.title;
  }
  setStatus();
}
function editSession(){
  const s=activeSession;
  if(!s||current!==s.model||!editable(s.model))return;
  s.revision++;s.error='';
  notifySession(s);
}
function fileSnapshot(model){
  const value=Object.assign({},model);
  for(const key of ['path','source','bytes','demo'])delete value[key];
  if(model.kind==='deck')value.slides=model.slides.map(slide=>Object.assign({},slide,{
    animations:slide.animations.map(effect=>Object.assign({},effect)),
    objects:slide.objects.map(o=>Object.assign({},o,{rows:o.rows.map(row=>row.slice())}))
  }));
  return value;
}
function browserRecoveries(){const value=safeRead('stillroom.recoveries.3',{});return value&&typeof value==='object'?value:{};}
async function persistRecovery(s,checkedRevision=s.revision,project=fileSnapshot(s.model)){
  if(!editable(s.model)||!getSession(s.id)||s.closing||checkedRevision<=s.savedRevision||s.recoveryRevision>=checkedRevision)return true;
  const record={id:s.id,project,path:s.path,format:s.format,fingerprint:s.fingerprint,revision:checkedRevision,time:Date.now(),requiresReview:s.requiresReview,losses:s.losses};
  if(native)await callNative('recoveryWrite',{key:s.id,record:JSON.stringify(record)});
  else{
    const records=browserRecoveries();
    records[s.id]=record;
    if(!safeWrite('stillroom.recoveries.3',records))throw Error('Browser recovery storage is full.');
  }
  if(getSession(s.id)&&s.savedRevision<checkedRevision)s.recoveryRevision=Math.max(s.recoveryRevision,checkedRevision);
  notifySession(s);
  return true;
}
async function deleteRecovery(s,upTo=Infinity){
  if(s.recoveryRevision>upTo)return;
  if(native)await callNative('recoveryClear',{key:s.id});
  else{
    const records=browserRecoveries();
    delete records[s.id];
    safeWrite('stillroom.recoveries.3',records);
  }
  if(s.recoveryRevision<=upTo)s.recoveryRevision=-1;
}
function formatIssues(s,format){
  const reasons=s.losses.slice();
  if(s.requiresReview)reasons.unshift('Stillroom saves the content shown in this editor. Complex Office layouts, formatting and embedded features may change. Use Save As to keep the original intact.');
  if(format==='doc'||format==='ppt')reasons.push('The legacy format can change advanced layout, formatting and effects.');
  if(s.model.kind==='deck'){
    if(s.model.slides.some(slide=>slide.animations.length||slide.transition==='smart')){
      if(format==='ppt')reasons.push('This conversion can remove custom object animations or Smart Animate.');
      else reasons.push('Other editors use Fade for Smart Animate and may ignore Stillroom’s object effects. Stillroom retains these effects in PPTX.');
    }
  }
  return Array.from(new Set(reasons));
}
function compatibilityToken(s,format){return format+'|'+formatIssues(s,format).join('|');}
function chooseLosses(s,format,automatic){
  const feedback=formatIssues(s,format),key=compatibilityToken(s,format);
  if(!feedback.length||s.accepted.has(key))return Promise.resolve(key);
  if(automatic)return Promise.resolve(false);
  return new Promise(resolve=>{
    dialog('Review '+format.toUpperCase()+' compatibility','<ul>'+feedback.map(reason=>'<li>'+html(reason)+'</li>').join('')+'</ul>',
      'Continue to Save',()=>resolve(key),true,{cancel:()=>resolve(false)});
  });
}
function chooseFormat(s,initial){
  return new Promise(resolve=>dialog('Save As',field('File format',select('File format',officeFormats[s.model.kind].map(f=>[f,f.toUpperCase()]),initial,'name="format"')),
    'Continue',data=>resolve(data.format),true,{cancel:()=>resolve(null)}));
}
async function saveSession(s,options={}){
  if(!s||!editable(s.model)||s.writing||s.closing||!getSession(s.id))return false;
  const automatic=!!options.automatic, separate=!!(options.as||options.backup);
  if(automatic&&(!s.path||s.revision===s.savedRevision||s.error))return false;
  if(!automatic&&dialogSave)return false;
  if(!automatic)dialogSave=true;
  s.writing=true;notifySession(s);
  let ownedPath='';
  try{
    const format=options.as?await chooseFormat(s,s.format):s.format;
    if(!format)return false;
    let approval=await chooseLosses(s,format,automatic);
    if(approval===false)return false;
    let dest=separate?'':s.path, fingerprint=dest?s.fingerprint:'';
    const suggestion=(String(s.model.title||'Untitled').replace(/[/:\\]/g,'-').trim()||'Untitled')+(options.backup?' Backup':'')+'.'+format;
    if(native&&!dest){
      const picked=await callNative('chooseOfficeSave',{name:suggestion,format,location:prefs.location});
      if(!picked)return false;
      dest=picked.path;fingerprint=picked.fingerprint;
    }
    if(dest){
      const key=pathKey(dest);
      if(sessions.some(other=>other!==s&&editable(other.model)&&(pathKey(other.path)===key||other.writingPath===key))){
        throw Error('That file is already open in another tab. Choose a different destination.');
      }
      s.writingPath=ownedPath=key;
    }
    const seq=s.revision, model=fileSnapshot(s.model), review=Object.assign({},s,{model});
    if(compatibilityToken(review,format)!==approval){
      approval=await chooseLosses(review,format,automatic);
      if(approval===false)return false;
    }
    await new Promise(resolve=>setTimeout(resolve,0));
    let bytes=model.kind==='doc'?Office.writeDoc(model):Office.writeDeck(model);
    if(format==='doc'||format==='ppt')bytes=await convertOffice(bytes,officeFormats[model.kind][0],format);
    if(native){
      const result=await callNative('officeWrite',{bytes:binaryBase64(bytes),path:dest,fingerprint,format});
      if(!result||!result.fingerprint)throw Error('The save could not be verified.');
      if(!options.backup){
        s.path=result.path;
        s.fingerprint=result.fingerprint;
        s.model.path=result.path;
        s.model.title=bare(result.path);
        addRecent(result.path,s.model.kind);
      }
    }else{
      browserDownload(bytes,suggestion,'application/octet-stream');
      toast('Downloaded an Office copy. This browser keeps the draft open.');
      return true;
    }
    if(!options.backup){
      s.accepted.add(approval);
      s.requiresReview=false;s.format=format;s.savedRevision=seq;s.time=Date.now();s.error='';
      s.accepted.add(compatibilityToken(Object.assign({},review,{requiresReview:false}),format));
      try{
        if(s.revision===seq)await deleteRecovery(s,seq);
        else await persistRecovery(s);
      }catch(e){
        toast('File saved. Recovery metadata could not be updated. '+e.message);
      }
    }
    return true;
  }catch(e){
    s.error=e.message;
    if(!automatic)toast('Save failed. '+e.message);
    try{await persistRecovery(s);}catch(recoveryError){if(!automatic)toast('Save failed. '+e.message+' Recovery failed. '+recoveryError.message);}
    return false;
  }finally{
    if(ownedPath)s.writingPath='';
    s.writing=false;
    if(!automatic)dialogSave=false;
    notifySession(s);
  }
}
async function autosaveWorkspace(now=Date.now()){
  if(autosaveRunning||!prefs.autosave||now<nextAutosave)return;
  nextAutosave=now+60000;autosaveRunning=true;
  try{
    for(const s of sessions.slice()){
      if(!editable(s.model)||!getSession(s.id)||s.revision===s.savedRevision||s.writing||s.closing)continue;
      if(s.path&&!s.error)await saveSession(s,{automatic:true});
      if(getSession(s.id)&&s.revision!==s.savedRevision&&!s.writing){
        try{await persistRecovery(s);}
        catch(e){s.error='Recovery failed. '+e.message;notifySession(s);}
      }
    }
  }finally{autosaveRunning=false;}
}
function closeFile(id){
  const s=getSession(id);
  if(!s)return;
  if(s.writing){toast('Wait for this file to finish saving.');return;}
  async function close(){
    const closingRevision=s.revision;
    s.closing=true;
    try{await deleteRecovery(s);}catch(e){s.closing=false;toast('Recovery cleanup failed. '+e.message);return;}
    if(s.revision!==closingRevision){
      s.closing=false;
      try{await persistRecovery(s);}catch(e){toast('Recovery failed. '+e.message);}
      toast('The file changed while closing and remains open.');
      return;
    }
    const index=sessions.indexOf(s);
    if(index<0)return;
    sessions.splice(index,1);
    if(native&&s.model.pdfKey)callNative('pdfDrop',{key:s.model.pdfKey}).catch(()=>{});
    if(s===activeSession){
      activeSession=null;current=null;dirty=false;
      if(sessions.length)openSession(sessions[Math.min(index,sessions.length-1)]);
      else{unloadWorkspace();show('home');}
    }else notifySession(s);
  }
  if(s.revision===s.savedRevision||!editable(s.model)){close();return;}
  dialog('Save changes to '+s.model.title+'?','<p>This closes only the selected file.</p>','Save',async()=>{
    if(!await saveSession(s)||s.revision!==s.savedRevision)return false;
    await close();
  },true,{label:'Discard Changes',run:close});
}
async function restoreWorkspace(records){
  if(!Array.isArray(records))return;
  for(const serialized of records){
    try{
      const record=typeof serialized==='string'?JSON.parse(serialized):serialized;
      if(!record||!record.project)continue;
      const model=validProject(record.project), acceptedPath=record.path&&!record.path.endsWith('.stillroom')?record.path:'';
      let path='',fingerprint='';
      if(native&&acceptedPath&&record.fingerprint&&!sessionForPath(acceptedPath)){
        const state=await callNative('officeStat',{path:acceptedPath}).catch(()=>null);
        if(state&&state.fingerprint===record.fingerprint){path=state.path;fingerprint=state.fingerprint;}
      }
      const recoverId=/^[a-zA-Z0-9_-]{1,100}$/.test(record.id||'')&&!getSession(record.id)?record.id:undefined;
      const s=addSession(model,{id:recoverId,path,fingerprint,format:officeFormats[model.kind].includes(record.format)?record.format:undefined,
        title:model.title+(path?'':' (Recovered)'),dirty:true,requiresReview:!!record.requiresReview||!!path,losses:Array.isArray(record.losses)?record.losses:[]});
      s.revision=Math.max(1,Number(record.revision)||1);
      if(recoverId)s.recoveryRevision=s.revision;
      else {
        await persistRecovery(s);
        if(native)await callNative('legacyRecoveryClear');
        else safeWrite('stillroom.recovery',null);
      }
      notifySession(s);
    }catch(e){toast('A recovery copy could not be opened. '+e.message);}
  }
}
function offerRecovery(records){
  if(!records.length)return;
  dialog('Recover open files','<p>Stillroom has '+records.length+' recovery '+(records.length===1?'copy':'copies')+'. An original changed outside the app opens as a separate draft.</p>',
    'Recover',()=>{restoreWorkspace(records);},true);
}
async function convertOffice(bytes,from,to){
  if(!native)throw Error('Legacy conversion requires the Mac application and LibreOffice.');
  const result=await callNative('officeConvert',{bytes:binaryBase64(bytes),from,to});
  return unbase64(result.bytes);
}
function decodeOfficeBytes(bytes,format){
  if(bytes[0]===0xd0&&bytes[1]===0xcf&&bytes[2]===0x11&&bytes[3]===0xe0)
    throw Error('This '+format.toUpperCase()+' is password-protected or mislabeled. Open a correctly named, unlocked copy.');
  return format==='docx'?Office.readDoc(bytes):Office.readDeck(bytes);
}
async function openOfficePayload(payload,mode='editor'){
  try{
    const {name,bytes}=payload;
    const format=fileExtension(name),path=payload.path||'';
    if(bytes.length>125*1024*1024)throw Error('Files over 125 MB exceed the import limit.');
    const readOnly=mode==='reader'||!['doc','docx','ppt','pptx','stillroom'].includes(format);
    if(!readOnly&&path&&sessions.some(s=>s.writingPath===pathKey(path))){toast('That destination is being saved. Open it after the save finishes.');return;}
    const old=sessionForPath(path,readOnly);
    if(old){openSession(old);return;}
    if(readOnly){await openReadOnly(payload);return;}
    let model,warnings=[];
    if(format==='stillroom')model=validProject(JSON.parse(fflate.strFromU8(bytes)));
    else{
      const normalized=format==='doc'?'docx':format==='ppt'?'pptx':format;
      const source=normalized===format?bytes:await convertOffice(bytes,format,normalized);
      const decoded=decodeOfficeBytes(source,normalized);
      warnings=decoded.warnings||[];
      model=validProject(decoded);
    }
    const already=sessionForPath(path);
    if(already){openSession(already);return;}
    const s=addSession(model,{path:format==='stillroom'?'':path,format:format==='stillroom'?undefined:format,
      fingerprint:payload.fingerprint,title:bare(name),dirty:format==='stillroom',losses:warnings,requiresReview:format!=='stillroom'});
    if(path)addRecent(path,model.kind);
    if(warnings.length)toast('Opened with compatibility notes. Review them before saving.');
    if(format==='stillroom')toast('Older Stillroom file opened as an unsaved Office draft.');
    return s;
  }catch(e){toast('Open failed. '+e.message);}
}
async function openFromPicker(mode='editor',path=''){
  if(native){
    try{
      const result=await callNative(mode==='reader'?'openReader':'open',{path,location:prefs.location});
      if(result)await openOfficePayload({bytes:unbase64(result.bytes),path:result.path,name:result.name,fingerprint:result.fingerprint},mode);
    }catch(e){toast('Open failed. '+e.message);}
  }else{
    const file=$('#files');file.value='';file.accept=(mode==='reader'?readerExtensions:['doc','docx','ppt','pptx']).map(x=>'.'+x).join(',');
    file.onchange=async()=>{if(file.files[0])await openOfficePayload({bytes:await readFile(file.files[0]),name:file.files[0].name},mode);};
    file.click();
  }
}
function activatePDFSession(s){
  if(!native)return;
  const page=s.model.page;
  const key=s.model.pdfKey;
  const task=async()=>{
    let active=await callNative('pdfActivate',{key});
    if(activeSession!==s||route!=='pdf')return;
    if(!active){
      const info=await callNative('pdfPrepare',{bytes:binaryBase64(s.model.bytes),key});
      if(activeSession!==s||route!=='pdf'||!info)return;
      Object.assign(s.model,info);
      active=await callNative('pdfActivate',{key});
    }
    if(activeSession!==s||route!=='pdf'||!active)return;
    s.model.pdfReady=true;
    s.model.page=page;
    pdfViewer();
    if(page>1)await pdfAction('page',page);
  };
  task().catch(e=>toast('PDF could not be opened. '+e.message));
}

Object.assign(commands,{
  open:()=>openFromPicker(),
  openReader:()=>openFromPicker('reader'),
  newDoc:()=>newDocument(),
  newDeck:()=>newPresentation(),
  template:name=>['report','letter','notes','essay','revision','lab','cv'].includes(name)?newDocument(name):newPresentation(name),
  switchFile:id=>{const s=getSession(id);if(s&&(s!==activeSession||route!==s.model.kind))openSession(s);},
  closeFile,
  closeCurrent:()=>{if(activeSession)closeFile(activeSession.id);},
  resume:()=>{if(activeSession)openSession(activeSession);else if(current)show(current.kind);},
  recent:i=>{const item=recents[+i];if(item&&native)openFromPicker(['pdf','reader'].includes(item.kind)?'reader':'editor',item.path);},
  duplicate:()=>{if(editable(current))addSession(validProject(fileSnapshot(current)),{dirty:true});},
  save:()=>saveSession(activeSession),
  saveAs:()=>saveSession(activeSession,{as:true}),
  backup:()=>saveSession(activeSession,{backup:true}),
  fileActions:()=>{
    if(!editable(current))return;
    dialog('File actions','<div class="actions">'+button('saveAs','Save As…')+button('backup','Save backup')+button('duplicate','Duplicate')+'</div>'+
      '<div class="actions">'+button('exportPDF','Export PDF')+button('print','Print / Preview')+'</div>','Done',()=>true,false);
  }
});
window.nativeOpenPath=path=>openFromPicker(['pdf','txt','rtf','png','jpg','jpeg'].includes(fileExtension(path))?'reader':'editor',path);
window.nativeOpenPaths=async paths=>{
  for(const path of paths)await window.nativeOpenPath(path);
};
window.nativeCloseSave=async()=>{
  for(const s of sessions.slice()){
    if(!editable(s.model)||s.revision===s.savedRevision)continue;
    openSession(s);
    if(!await saveSession(s)||s.revision!==s.savedRevision){await callNative('closeCancel');return;}
  }
  await callNative('close');
};
window.nativeCloseDiscard=async()=>{
  const initial=sessions.slice();
  const version=new Map(initial.map(s=>[s,s.revision]));
  try{
    initial.forEach(s=>{if(editable(s.model))s.closing=true;});
    for(const s of initial)if(editable(s.model))await deleteRecovery(s);
    if(sessions.length!==initial.length||sessions.some(s=>version.get(s)!==s.revision)){
      initial.forEach(s=>{s.closing=false;});
      await Promise.allSettled(sessions.filter(s=>editable(s.model)).map(s=>persistRecovery(s)));
      toast('An open file changed while closing. Review your changes before closing again.');
      await callNative('closeCancel');return;
    }
    sessions.length=0;activeSession=null;current=null;dirty=false;unloadWorkspace();show('home');
    await callNative('closeDiscarded');
  }catch(e){initial.forEach(s=>{s.closing=false;});toast('Could not remove recovery copies. '+e.message);await callNative('closeCancel');}
};
let lastUpdateWorkspace='';
let nativeAppVersion='';
function rememberUpdateWorkspace(){
  if(!native)return;
  const paths=sessions.filter(s=>s.path).map(s=>({path:s.path,reader:s.readOnly}));
  const active=(activeSession&&activeSession.path)||'';
  const activeReader=!!(activeSession&&activeSession.readOnly);
  const fingerprint=JSON.stringify([active,activeReader,paths]);
  if(fingerprint===lastUpdateWorkspace)return;
  lastUpdateWorkspace=fingerprint;
  callNative('updateWorkspaceState',{paths,active,activeReader}).catch(()=>{
    if(lastUpdateWorkspace===fingerprint)lastUpdateWorkspace='';
  });
}
async function reopenAfterUpdate(state){
  if(!state||!Array.isArray(state.paths))return;
  for(const item of state.paths){
    if(item&&typeof item.path==='string')await openFromPicker(item.reader?'reader':'editor',item.path);
  }
  const previous=sessions.find(s=>s.path===state.active&&!!s.readOnly===!!state.activeReader);
  if(previous)openSession(previous);
  await callNative('updateWorkspaceRestored');
}
window.nativeReady=()=>{
  callNative('ready').then(async state=>{
    if(state&&typeof state.appVersion==='string')nativeAppVersion=state.appVersion;
    if(state&&state.reopenAfterUpdate)await reopenAfterUpdate(state.reopenAfterUpdate);
    const records=state&&Array.isArray(state.recoveries)?state.recoveries.slice():[];
    if(state&&state.recovery)records.push(state.recovery);
    offerRecovery(records);
  }).catch(e=>toast(e.message))
    .finally(()=>callNative('startupComplete').catch(()=>{}));
};
window.addEventListener('focus',()=>autosaveWorkspace());
document.addEventListener('visibilitychange',()=>{if(!document.hidden)autosaveWorkspace();});
document.addEventListener('DOMContentLoaded',()=>{
  nextAutosave=Date.now()+60000;
  setInterval(()=>autosaveWorkspace(),5000);
  if(!native)offerRecovery(Object.values(browserRecoveries()));
});
window.nativeWake=()=>{autosaveWorkspace();};
