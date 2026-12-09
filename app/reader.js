/* Read-only local file viewing. Editing starts in a separate Office session. */
'use strict';
function decodeText(bytes){
  const formats=bytes[0]===0xff&&bytes[1]===0xfe?'utf-16le':bytes[0]===0xfe&&bytes[1]===0xff?'utf-16be':'utf-8';
  try{return new TextDecoder(formats,{fatal:true}).decode(bytes);}
  catch(e){
    if(formats!=='utf-8')throw Error('This text file uses an invalid encoding.');
    return new TextDecoder('windows-1252').decode(bytes);
  }
}
function textPages(text){
  return text.split('\f').flatMap(part=>{
    const lines=part.split(/\r?\n/),pages=[];
    for(let i=0;i<lines.length;i+=46)pages.push(lines.slice(i,i+46).join('\n'));
    return pages.length?pages:[''];
  });
}
async function openReadOnly(payload){
  const {name,bytes}=payload,format=fileExtension(name),path=payload.path||'';
  if(!readerExtensions.includes(format))throw Error('Reader supports PDF, DOC, DOCX, PPT, PPTX, TXT, RTF, PNG and JPEG.');
  const model={kind:'reader',title:bare(name),format,bytes,path,page:1,zoom:100,fit:true,query:'',match:-1};
  if(format==='pdf'){
    if(!native)throw Error('PDF viewing uses the Mac’s PDFKit.');
    model.pdfKey=Office.uid();model.pdfReady=false;
    const info=await callNative('pdfPrepare',{bytes:binaryBase64(bytes),key:model.pdfKey});
    if(!info)return;
    addSession(Object.assign(model,info,{kind:'pdf'}),{path,format,fingerprint:payload.fingerprint});
    if(path)addRecent(path,'pdf');
    return;
  }
  if(['doc','docx','ppt','pptx'].includes(format)){
    const isDocument=format.startsWith('doc'), target=isDocument?'docx':'pptx';
    const source=format===target?bytes:await convertOffice(bytes,format,target);
    const decoded=decodeOfficeBytes(source,target);
    const office=validProject(decoded);
    model.warnings=decoded.warnings||[];
    if(isDocument){
      const holder=documentFromHTML(office.html),pages=[];
      const breaks=$$('br.page-break',holder);
      const range=document.createRange();
      range.setStart(holder,0);
      const append=()=>{
        const page=document.createElement('div');
        page.appendChild(range.cloneContents());
        pages.push(page.innerHTML);
      };
      breaks.forEach(breakNode=>{range.setEndBefore(breakNode);append();range.setStartAfter(breakNode);});
      range.setEnd(holder,holder.childNodes.length);
      append();model.pages=pages;
    }else{model.slides=office.slides;model.ratio=office.ratio;}
  }else if(format==='txt'||format==='rtf'){
    if(format==='rtf'&&!native)throw Error('RTF viewing uses the Mac’s text importer.');
    const decoded=format==='rtf'?await callNative('rtfText',{bytes:binaryBase64(bytes)}):decodeText(bytes);
    if(decoded.includes('\u0000'))throw Error('This file does not contain readable text.');
    model.pages=textPages(decoded).map(p=>'<pre>'+html(p)+'</pre>');
  }else{
    const png=format==='png', valid=png?bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71:bytes[0]===255&&bytes[1]===216;
    if(!valid)throw Error('The image does not match its file format.');
    model.image=Office.toData(bytes,png?'image/png':'image/jpeg');
    const img=new Image();img.src=model.image;
    if(img.decode)await img.decode();
    else await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;});
  }
  const old=sessionForPath(path,true);
  if(old){openSession(old);return;}
  const session=addSession(model,{path,format,fingerprint:payload.fingerprint});
  if(path)addRecent(path,'reader');
  return session;
}
function documentFromHTML(markup){
  const holder=document.createElement('div');holder.innerHTML=safeMarkup(markup);return holder;
}
function readerLength(){return (current.pages||current.slides||[null]).length;}
function renderReader(){
  const searchable=!current.image, canEdit=['doc','docx','ppt','pptx'].includes(current.format);
  appMarkup('<main class="workspace reader">'+header('pdf')+'<div class="toolbar reader-tools">'+
    '<div class="tool-group">'+button('readerPrev','Previous','left',{disabled:current.page<=1})+
    field('Page','<input id="reader-page" type="number" min="1" max="'+readerLength()+'" value="'+current.page+'">',true)+
    '<span class="muted">of '+readerLength()+'</span>'+button('readerNext','Next','right',{disabled:current.page>=readerLength()})+'</div>'+
    '<div class="tool-group">'+button('readerOut','Zoom out','zoomOut')+button('readerIn','Zoom in','zoomIn')+
    button('readerFit','Fit window','frame',{pressed:current.fit})+'<span id="reader-zoom"></span></div>'+
    (searchable?'<div class="tool-group"><input id="reader-query" type="search" aria-label="Find text" placeholder="Find text" value="'+html(current.query)+'">'+button('readerSearch','Find next','search')+'</div>':'')+
    (canEdit?button('readerEdit','Open in editor','write',{className:'primary'}):'')+'</div>'+
    '<div class="stage reader-stage" id="reader-stage" tabindex="0" aria-label="Read-only content"><article id="reader-page-content" class="reader-page"></article></div>'+
    '<div class="footer"><span id="reader-status" role="status">'+html(current.result||'Read-only · '+current.format.toUpperCase())+'</span></div></main>');
  $('#reader-page').onchange=e=>readerGo(+e.target.value);
  const search=$('#reader-query');if(search)search.onkeydown=e=>{if(e.key==='Enter')readerFind();};
  const article=$('#reader-page-content');
  if(current.image)article.innerHTML='<img alt="'+html(current.title)+'" src="'+current.image+'">';
  else if(current.slides){article.classList.add('reader-slide');article.innerHTML='<div class="slide-wrap">'+canvasMarkup(current.slides[current.page-1])+'</div>';}
  else article.innerHTML=current.pages[current.page-1]||'';
  article.addEventListener('click',event=>{
    const link=event.target.closest('a[href]');
    if(link){event.preventDefault();linked(link.getAttribute('href'));}
  });
  sizeReader();
}
function sizeReader(){
  if(route!=='reader')return;
  const article=$('#reader-page-content'),stage=$('#reader-stage');
  if(!article||!stage)return;
  const natural=current.slides?960:780;
  const available=Math.max(100,stage.clientWidth-56);
  const fit=current.slides?Math.min(available/960,(stage.clientHeight-44)/deckHeight(),1.6):Math.min(available/natural,1.3);
  const scale=current.fit?Math.max(.18,fit):current.zoom/100;
  const wrap=$('.slide-wrap',article);
  article.style.width=Math.round(natural*scale)+'px';
  if(wrap)sizeCanvas(wrap,scale);
  else article.style.fontSize=(16*scale)+'px';
  const node=$('#reader-zoom');if(node)node.textContent=Math.round(scale*100)+'%';
}
function readerGo(n){
  if(route!=='reader'||!Number.isFinite(n))return;
  current.page=Math.max(1,Math.min(readerLength(),Math.round(n)));
  renderReader();
}
function readerFind(){
  const field=$('#reader-query');
  if(!field)return;
  const query=field.value.trim().toLocaleLowerCase();
  if(!query){current.query='';current.match=-1;current.result='Read-only';$('#reader-status').textContent=current.result;return;}
  const matching=(current.slides?current.slides.map(s=>s.objects.map(o=>o.text||((o.rows||[]).flat().join(' '))).join(' ')):
    current.pages.map(markup=>documentFromHTML(markup).textContent)).flatMap((source,index)=>source.toLocaleLowerCase().includes(query)?[index+1]:[]);
  current.match=query===current.query?current.match+1:0;current.query=query;
  if(!matching.length){current.result='No matching pages';$('#reader-status').textContent=current.result;return;}
  const index=current.match%matching.length;
  current.result='Matching page '+(index+1)+' of '+matching.length;
  readerGo(matching[index]);
  const root=$('#reader-page-content'),walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,null);
  for(let node=walker.nextNode();node;node=walker.nextNode()){
    const offset=node.data.toLocaleLowerCase().indexOf(query);
    if(offset<0)continue;
    const range=document.createRange();range.setStart(node,offset);range.setEnd(node,offset+query.length);
    const selection=getSelection();selection.removeAllRanges();selection.addRange(range);
    node.parentElement.scrollIntoView({block:'nearest'});
    break;
  }
}
function readerZoom(amount){
  const label=$('#reader-zoom');
  current.zoom=Office.clamp((current.fit?parseInt(label.textContent,10):current.zoom)+amount,35,180);
  current.fit=false;renderReader();
}
Object.assign(commands,{
  readerPrev:()=>readerGo(current.page-1),readerNext:()=>readerGo(current.page+1),
  readerOut:()=>readerZoom(-10),readerIn:()=>readerZoom(10),readerFit:()=>{current.fit=true;renderReader();},
  readerSearch:readerFind,
  readerEdit:()=>{
    const s=activeSession;
    if(!s||s.model.kind!=='reader')return;
    if(native&&s.path)openFromPicker('editor',s.path);
    else openOfficePayload({name:s.model.title+'.'+s.format,bytes:s.model.bytes});
  }
});
window.addEventListener('resize',sizeReader);
