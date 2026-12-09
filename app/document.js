/* Shared document content remains editable HTML, independent of application appearance. */
'use strict';
let docSelection=null, docResize=null, docImage=null, docRibbonTab="Write", imageGesture=null;
let textUndo=[],textRedo=[],lastEdit=0,historyApplying=false,renderSelection=null,formatFrame=0,pendingSize=null;
const paperPixels={A4:[794,1123],Letter:[816,1056],Legal:[816,1344]};
const docTemplates={
  essay:{title:'Essay',html:'<h1>Essay title</h1><p>Name · Course · Date</p><h2>Introduction</h2><p>Frame the question and state your thesis.</p><h2>Argument</h2><p>Make a claim, cite evidence, and explain how it supports the thesis.</p><h2>Conclusion</h2><p>Summarize what the evidence shows.</p>'},
  revision:{title:'Revision notes',html:'<h1>Revision notes</h1><p>Subject · Topic</p><h2>Key ideas</h2><ul><li>Define a concept in your own words.</li><li>Connect it to an example.</li></ul><h2>Test yourself</h2><table><tbody><tr><th>Question</th><th>Answer</th></tr><tr><td>What would change if…?</td><td>Explain why.</td></tr></tbody></table>'},
  lab:{title:'Laboratory report',html:'<h1>Laboratory report</h1><p>Experiment · Date · Partner</p><h2>Question and hypothesis</h2><p>Describe what you tested and what you expected.</p><h2>Method</h2><ol><li>Record your setup and controls.</li><li>Write the steps another person could repeat.</li></ol><h2>Results</h2><table><tbody><tr><th>Trial</th><th>Measurement</th><th>Observation</th></tr><tr><td>1</td><td>Value and units</td><td>Note conditions</td></tr></tbody></table><h2>Discussion</h2><p>Interpret the result and describe uncertainty.</p>'},
  cv:{title:'CV',html:'<h1>Your name</h1><p>Email · City · Portfolio</p><h2>Profile</h2><p>Describe the work you do and the value you bring.</p><h2>Experience</h2><p><strong>Role · Organization</strong><br>Dates</p><ul><li>Describe an achievement with a concrete result.</li></ul><h2>Education</h2><p>Qualification · Institution · Year</p><h2>Skills</h2><p>List relevant tools and capabilities.</p>'},
  report:{title:'Project report',html:'<p style="color:#5145ae;font-family:Arial;font-size:11pt;font-weight:bold">STILLROOM STUDIO / RESEARCH</p><h1>Quarterly field report</h1><p style="color:#626984;font-style:italic">Observations, decisions, and next steps</p><h2>Overview</h2><p>Summarise the work and the questions that shaped it. Use this opening to give readers enough context to understand the decisions that follow.</p><h2>Key findings</h2><ul><li>Describe a result and its supporting evidence.</li><li>Capture an open question for the next review.</li></ul><h2>Next steps</h2><table><tbody><tr><th>Action</th><th>Owner</th><th>Due</th></tr><tr><td>Review findings</td><td>Project team</td><td>Next meeting</td></tr><tr><td>Update delivery plan</td><td>Project lead</td><td>Next week</td></tr></tbody></table>'},
  letter:{title:'Letter',html:'<p>Your name<br>Street and city<br>Contact information</p><p>Date</p><p>Dear recipient,</p><p>Begin with the purpose of your letter.</p><p>Kind regards,<br>Your name</p>'},
  notes:{title:'Meeting notes',html:'<h1>Meeting notes</h1><p>Date · Participants</p><h2>Agenda</h2><ul><li>Discussion topic</li></ul><h2>Decisions</h2><p>Record decisions and their context.</p><h2>Actions</h2><p>Assign an owner and a due date to each action.</p>'}
};
function newDocument(template){
  const item=docTemplates[template]||{title:'Untitled document',html:'<'+prefs.paragraph+'><br></'+prefs.paragraph+'>'};
  startProject(validProject(Object.assign({kind:'doc',paper:prefs.paper,orientation:prefs.orientation,margins:prefs.margins,font:prefs.font,fontSize:prefs.fontSize},item)));
  if(template)edited();
  else $('#document-content').focus();
}
function initDoc(){docSelection=null;docImage=null;docRibbonTab='Write';textUndo=[];textRedo=[];lastEdit=0;renderSelection=null;pendingSize=null;if(docResize)docResize.disconnect();docResize=null;}
function content(){return $('#document-content');}
function captureSelection(){
  const editor=content(), sel=getSelection();
  if(editor&&sel.rangeCount&&editor.contains(sel.getRangeAt(0).commonAncestorContainer)) docSelection=sel.getRangeAt(0).cloneRange();
}
function restoreSelection(){
  const editor=content();if(!editor)return;
  editor.focus();
  const sel=getSelection();
  if(docSelection&&editor.contains(docSelection.commonAncestorContainer)){sel.removeAllRanges();sel.addRange(docSelection);}
  else if(!sel.rangeCount||!editor.contains(sel.getRangeAt(0).commonAncestorContainer)){
    const range=document.createRange();range.selectNodeContents(editor);range.collapse(false);sel.removeAllRanges();sel.addRange(range);
  }
}
function snapshotSelection(){
  const root=content(),range=docSelection;
  if(!root||!range||!root.contains(range.commonAncestorContainer))return null;
  function indexes(node){
    const steps=[];
    while(node!==root){const parent=node.parentNode;steps.unshift(Array.prototype.indexOf.call(parent.childNodes,node));node=parent;}
    return steps;
  }
  return {start:indexes(range.startContainer),end:indexes(range.endContainer),startOffset:range.startOffset,endOffset:range.endOffset};
}
function restoreTextRange(position){
  const root=content();if(!root||!position)return;
  const nodeFor=steps=>steps.reduce((node,i)=>node&&node.childNodes[i],root);
  const start=nodeFor(position.start),end=nodeFor(position.end);
  if(!start||!end)return;
  const max=node=>node.nodeType===3?node.data.length:node.childNodes.length;
  const range=document.createRange();
  range.setStart(start,Math.min(max(start),position.startOffset));range.setEnd(end,Math.min(max(end),position.endOffset));
  docSelection=range;restoreSelection();scheduleFormatState();
}
function captureDocWorkspace(){
  captureSelection();
  return {docRibbonTab,image:docImage?$$('img',content()).indexOf(docImage):-1,textUndo,textRedo,selection:snapshotSelection(),
    editorFocused:document.activeElement===content()};
}
function restoreDocWorkspace(view){
  docRibbonTab=view.docRibbonTab||'Write';
  textUndo=view.textUndo||[];textRedo=view.textRedo||[];
  renderSelection=view;
}
function restoreDocViewSelection(view){
  const editor=content();if(!editor)return;
  if(view.image>=0){
    const image=$$('img',editor)[view.image];
    if(image){selectDocImage(image);if(view.docRibbonTab!=='Picture'){docRibbonTab=view.docRibbonTab;updateDocRibbon();}}
  }
  if(view.selection){
    if(view.editorFocused)restoreTextRange(view.selection);
    else{
      const before=document.activeElement;
      restoreTextRange(view.selection);
      if(before&&before!==editor&&before!==document.body)before.focus();
    }
  }
  renderSelection=null;
}
function syncDocument(event){
  const root=content();
  if(!root||!current||current.kind!=='doc')return;
  normalizeFontSize(root);
  const source=root.innerHTML;
  if(source!==current.html){
    if(!historyApplying){
      const typing=!!event&&event.inputType==='insertText';
      const now=Date.now();
      if(!typing||!lastEdit||now-lastEdit>1000){
        textUndo.push({markup:current.html,selection:beforeDocInput});
        let budget=0;
        textUndo=textUndo.reverse().filter((entry,i)=>{
          budget+=entry.markup.length;
          return i===0||(i<60&&budget<16000000);
        }).reverse();
      }
      textRedo=[];
      lastEdit=typing?now:0;
    }
    current.html=source;edited();updateDocMeta();
  }
  captureSelection();scheduleFormatState();
  if(docImage&&!root.contains(docImage))selectDocImage(null);
  positionPictureFrame();
}
let beforeDocInput=null;
function documentHistory(name){
  const undo=name==='undo',from=undo?textUndo:textRedo,to=undo?textRedo:textUndo;
  const entry=from.pop();if(!entry)return;
  to.push({markup:current.html,selection:snapshotSelection()});
  const selectedImage=docImage?$$('img',content()).indexOf(docImage):-1,tab=docRibbonTab;
  historyApplying=true;
  content().innerHTML=entry.markup;
  docSelection=null;lastEdit=0;
  if(selectedImage>=0){
    selectDocImage($$('img',content())[selectedImage]||null);
    if(tab!=='Picture'){docRibbonTab=tab;updateDocRibbon();}
  }
  syncDocument();historyApplying=false;
  restoreTextRange(entry.selection);
}
function executeDoc(name,arg){
  if(!content())return;
  if(name==='undo'||name==='redo'){documentHistory(name);return;}
  captureSelection();restoreSelection();
  beforeDocInput=snapshotSelection();
  lastEdit=0;
  document.execCommand('styleWithCSS',false,true);
  document.execCommand(name,false,arg);
  syncDocument();
}
function scheduleFormatState(){
  if(formatFrame)return;
  formatFrame=requestAnimationFrame(()=>{
    formatFrame=0;
    const root=content();
    if(route!=='doc'||!root)return;
    const buttons=['bold','italic','underline','strikeThrough'].map(name=>$('[data-action="doc:'+name+'"]'));
    if(!buttons.some(Boolean))return;
    const selection=getSelection(),range=selection&&selection.rangeCount?selection.getRangeAt(0):null;
    const valid=range&&root.contains(range.commonAncestorContainer),mixed=[0,0,0,0];
    if(valid&&!range.collapsed){
      const node=range.commonAncestorContainer;
      const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT,null);
      let text=node.nodeType===3?node:walker.nextNode();
      while(text){
        if(text.data.length&&range.intersectsNode(text)&&
          !(text===range.startContainer&&range.startOffset===text.length)&&!(text===range.endContainer&&range.endOffset===0)){
          const style=getComputedStyle(text.parentElement);
          let under=false,strike=false;
          for(let p=text.parentElement;p&&p!==root;p=p.parentElement){
            const decoration=getComputedStyle(p).textDecorationLine||getComputedStyle(p).textDecoration;
            under=under||decoration.includes('underline');strike=strike||decoration.includes('line-through');
          }
          [style.fontWeight==='bold'||+style.fontWeight>=600,style.fontStyle==='italic'||style.fontStyle==='oblique',under,strike]
            .forEach((value,i)=>{mixed[i]|=value?1:2;});
          if(mixed.every(value=>value===3))break;
        }
        text=walker.nextNode();
      }
    }
    buttons.forEach((button,i)=>{
      if(!button)return;
      const key=['bold','italic','underline','strikeThrough'][i];
      let value=mixed[i]===3?'mixed':mixed[i]===1?'true':mixed[i]===2?'false':String(valid&&document.queryCommandState(key)||false);
      button.setAttribute('aria-pressed',value);
    });
  });
}
function docToolbar(){
  const grp=toolGroup;
  const tools={
    History:grp('History',button('doc:undo','Undo','undo',{iconOnly:true})+button('doc:redo','Redo','redo',{iconOnly:true})),
    Type:grp('Font',select('Paragraph style',[['p','Body'],['h1','Heading 1'],['h2','Heading 2'],['h3','Heading 3'],['blockquote','Quote']],prefs.paragraph,'data-doc-select="formatBlock"')+
      select('Font family',fonts,current.font,'data-doc-select="fontName"')+
      '<input type="number" id="font-size" aria-label="Font size in points" min="6" max="120" value="'+current.fontSize+'" style="width:58px">'+
      [['bold','B','Bold'],['italic','I','Italic'],['underline','U','Underline'],['strikeThrough','S','Strikethrough']].map(([cmd,letter,title])=>button('doc:'+cmd,letter,null,{title:['Bold','Italic','Underline'].includes(title)?title+' (⌘'+title[0]+')':title,iconOnly:true})).join('')+
      '<input type="color" value="#252839" aria-label="Text color" title="Text color" data-doc-select="foreColor"><input type="color" value="#fff1a7" aria-label="Highlight color" title="Highlight color" data-doc-select="hiliteColor">'),
    Style:grp('Paragraph',select('Alignment',[['','Align'],['justifyLeft','Left'],['justifyCenter','Center'],['justifyRight','Right'],['justifyFull','Justify']],'','data-doc-align')+
      button('doc:insertUnorderedList','Bullets')+button('doc:insertOrderedList','Numbering')+button('paragraph','Paragraph')+button('docMore','Format')),
    Insert:grp('Insert objects',button('docImage','Picture','image')+button('docTable','Table','table')+button('docLink','Link','link',{title:'Insert or edit a link (⌘K)'})),
    Layout:grp('Page tools',button('docLayout','Page setup')+button('docFind','Find','search')+button('docOutline','Outline','panel',{pressed:prefs.docOutline&&!focusMode})+button('docImageChoose','Select picture','image'))
  };
  const groups=prefs.docOrder.split(',').filter(key=>!prefs.docHidden.includes(key));
  const tabs=[
    {name:'Write',icon:'write',tools:groups.filter(k=>['History','Type','Style'].includes(k)).map(k=>tools[k]).join('')},
    {name:'Insert',icon:'plus',tools:groups.includes('Insert')?tools.Insert:''},
    {name:'Layout',icon:'layout',tools:groups.includes('Layout')?tools.Layout:''}
  ];
  if(docImage)tabs.push({name:'Picture',icon:'image',context:true,tools:
    grp('Size and wrapping',button('docImageSize','Size')+button('docImagePosition','Wrapping'))+
    grp('Position in document',button('docImageBefore','Move up')+button('docImageAfter','Move down')+button('docImageRemove','Remove'))});
  return ribbon('doc',tabs.filter(t=>t.tools),docRibbonTab);
}
function updateDocRibbon(){
  const mount=$('#document-ribbon');
  if(!mount)return;
  mount.innerHTML=docToolbar();
  bindDocTools();scheduleFormatState();
}
function bindDocTools(){
  $$('[data-doc-select]').forEach(c=>c.onchange=()=>executeDoc(c.dataset.docSelect,c.value));
  const align=$('[data-doc-align]');if(align)align.onchange=e=>{if(e.target.value)executeDoc(e.target.value);};
  const size=$('#font-size');if(size)size.onchange=e=>formatSize(bounded(e.target.value,6,120,12));
}
function renderDoc(){
  if(docResize)docResize.disconnect();
  const cm=current;
  const selectedIndex=content()&&docImage?$$('img',content()).indexOf(docImage):-1;
  docImage=null;
  if(docRibbonTab==='Picture'&&!renderSelection&&selectedIndex<0)docRibbonTab='Write';
  appMarkup('<main class="workspace">'+header('doc')+'<div class="editor-layout" data-dock="'+prefs.docDock+'"><div id="document-ribbon" class="ribbon">'+docToolbar()+'</div>'+
    '<div class="workspace-body">'+(!focusMode&&prefs.docOutline?'<aside class="sidebar" aria-label="Document outline"><h2>Outline</h2><div id="doc-outline"></div></aside>':'')+
    '<div class="stage" id="document-stage"><div class="doc-scroll"><div class="paper-shell"><article class="paper" style="font-family:'+html(cm.font)+';font-size:'+cm.fontSize+'pt">'+
    (cm.header?'<header class="page-band">'+html(cm.header)+'</header>':'')+
    '<div id="document-content" contenteditable="true" role="textbox" aria-label="Document text" aria-multiline="true" spellcheck="'+(prefs.spell!=='off')+'" lang="'+html(prefs.spell==='off'?'en':prefs.spell)+'">'+cm.html+'</div>'+
    (cm.footer||cm.numbers?'<footer class="page-band page-foot">'+html(cm.footer)+(cm.numbers?' <span>1</span>':'')+'</footer>':'')+
    '</article><div class="picture-frame" id="picture-frame" hidden aria-hidden="true">'+
    ['nw','ne','sw','se'].map(edge=>'<span class="picture-handle '+edge+'" data-picture-edge="'+edge+'"></span>').join('')+
    '</div><div id="picture-drop" class="picture-drop" hidden aria-hidden="true"></div></div></div></div></div></div><div class="footer"><span id="document-count"></span><div class="actions">'+
    select('Document zoom mode',[['100','100%'],['width','Fit Width'],['page','Fit Page'],['custom','Custom zoom']],zoomFit===true?'width':zoomFit||(zoom===100?'100':'custom'),'id="doc-fit"')+
    '<label class="actions">Zoom <input class="zoom" id="doc-zoom" type="range" min="35" max="160" value="'+zoom+'"> <span id="doc-zoom-label"></span></label></div></div></main>');
  const editor=content();
  editor.addEventListener('beforeinput',event=>{
    captureSelection();beforeDocInput=snapshotSelection();
    if(event.inputType==='historyUndo'||event.inputType==='historyRedo'){
      event.preventDefault();documentHistory(event.inputType==='historyUndo'?'undo':'redo');
    }
  });
  editor.addEventListener('input',syncDocument);
  editor.addEventListener('load',positionPictureFrame,true);
  editor.addEventListener('paste',e=>{
    const raw=e.clipboardData.getData('text/html');
    e.preventDefault();
    if(raw)document.execCommand('insertHTML',false,safeMarkup(raw));
    else document.execCommand('insertText',false,e.clipboardData.getData('text/plain'));
    syncDocument();
  });
  editor.addEventListener('click',e=>{const link=e.target.closest('a');if(link&&(e.metaKey||e.ctrlKey)){e.preventDefault();linked(link.getAttribute('href'));}});
  editor.addEventListener('dblclick',e=>{if(e.target.tagName==='IMG'){selectDocImage(e.target);editDocImage(e.target,'size');}});
  editor.addEventListener('dragstart',e=>{if(e.target.tagName==='IMG')e.preventDefault();});
  const down=window.PointerEvent?'pointerdown':'mousedown';
  editor.addEventListener(down,e=>{
    pendingSize=null;
    if(e.target.tagName==='IMG'&&!e.metaKey&&!e.ctrlKey)beginPictureGesture(e,e.target);
    else if(e.target.tagName!=='IMG'&&docImage)selectDocImage(null);
  });
  $('#picture-frame').addEventListener(down,e=>{
    if(e.target.dataset.pictureEdge&&docImage)beginPictureGesture(e,docImage,e.target.dataset.pictureEdge);
  });
  $('#document-ribbon').addEventListener('mousedown',e=>{
    captureSelection();
    if(e.target.closest&&e.target.closest('[data-action^="doc:"]'))e.preventDefault();
  });
  bindDocTools();
  if(selectedIndex>=0){
    const image=$$('img',editor)[selectedIndex];
    if(image)selectDocImage(image);
  }
  $('#doc-zoom').oninput=e=>{zoom=+e.target.value;zoomFit=false;setDocScale();};
  $('#doc-fit').onchange=e=>{
    if(e.target.value==='100'){zoom=100;zoomFit=false;}
    else zoomFit=e.target.value==='custom'?false:e.target.value;
    setDocScale();
  };
  $('#document-stage').addEventListener('wheel',e=>{
    if(!e.ctrlKey)return;
    e.preventDefault();documentZoomAt(Math.exp(-e.deltaY*.012),e.clientX,e.clientY);
  },{passive:false});
  if(typeof ResizeObserver==='function'){
    docResize=new ResizeObserver(setDocScale);
    docResize.observe($('.paper'));docResize.observe($('#document-stage'));
  }
  setDocScale();updateDocMeta();scheduleFormatState();
}
function setDocScale(){
  const stage=$('#document-stage'), shell=$('.paper-shell'), paper=$('.paper');if(!stage||!paper||!current||current.kind!=='doc')return;
  const size=paperPixels[current.paper].slice();if(current.orientation==='landscape')size.reverse();
  const available=(stage.clientWidth-36)/size[0];
  const z=zoomFit?Math.min(1.6,Math.max(.25,zoomFit==='page'?Math.min(available,(stage.clientHeight-46)/size[1]):available)):zoom/100;
  const css=shell.style;
  css.setProperty('--paper-w',size[0]+'px');css.setProperty('--paper-h',size[1]+'px');css.setProperty('--pad',Math.round(current.margins*96)+'px');css.setProperty('--zoom',z);
  $('.doc-scroll').style.setProperty('--scaled-width',Math.ceil(size[0]*z)+'px');
  css.setProperty('--scaled-height',Math.ceil(paper.offsetHeight*z)+'px');
  $('#doc-zoom-label').textContent=Math.round(z*100)+'%';
  const fit=$('#doc-fit');if(fit)fit.value=zoomFit===true?'width':zoomFit||(zoom===100?'100':'custom');
  const slider=$('#doc-zoom');if(slider)slider.value=Math.round(100*z);
  positionPictureFrame();
}
function documentZoomAt(factor,x,y){
  if(route!=='doc'||!Number.isFinite(factor))return;
  const stage=$('#document-stage'),paper=$('#document-stage .paper');
  if(!stage||!paper)return;
  const old=paper.getBoundingClientRect(),scale=old.width/paper.offsetWidth;
  if(!scale)return;
  const anchorX=(x-old.left)/scale,anchorY=(y-old.top)/scale;
  zoom=Office.clamp(scale*factor*100,35,160);zoomFit=false;
  setDocScale();
  const next=paper.getBoundingClientRect(),z=next.width/paper.offsetWidth;
  stage.scrollLeft+=next.left+anchorX*z-x;
  stage.scrollTop+=next.top+anchorY*z-y;
}
window.nativeMagnify=(amount,x,y)=>documentZoomAt(1+amount,x,y);
function updateDocMeta(){
  const editor=content(), display=$('#document-count');if(!editor||!display)return;
  const text=editor.innerText.trim(), count=text?text.split(/\s+/u).length:0;
  display.textContent=count+' '+(count===1?'word':'words')+' · '+Array.from(text).length+' characters · '+current.paper;
  const outline=$('#doc-outline');
  if(outline)outline.innerHTML=$$('h1,h2,h3,h4,h5,h6',editor).map((n,i)=>button('jumpHeading:'+i,n.textContent.trim().slice(0,55)||'Untitled heading',null,{className:'side-item subtle'})).join('')||'<p class="muted small">Add a heading to build your outline.</p>';
}
function fontSizeMarkers(root){
  return $$('font[size="7"],span[style*="font-size"]',root).filter(node=>
    node.tagName==='FONT'||['xxx-large','-webkit-xxx-large','48px'].includes(node.style.fontSize));
}
function normalizeFontSize(root){
  if(!pendingSize)return;
  const changes=fontSizeMarkers(root).filter(node=>!pendingSize.existing.has(node));
  for(const node of changes){node.removeAttribute('size');node.style.fontSize=pendingSize.size+'pt';}
  if(changes.length)pendingSize=null;
}
function formatSize(size){
  restoreSelection();
  const editor=content();
  if(!editor||!getSelection().rangeCount)return;
  pendingSize={size,existing:new Set(fontSizeMarkers(editor))};
  document.execCommand('styleWithCSS',false,false);
  document.execCommand('fontSize',false,'7');
  document.execCommand('styleWithCSS',false,true);
  syncDocument();
}
function linkAtSelection(){
  const n=docSelection&&docSelection.startContainer;
  return n&&(n.nodeType===1?n:n.parentElement).closest('a');
}
function nodeAtSelection(selector){
  const n=docSelection&&docSelection.startContainer;
  return n&&(n.nodeType===1?n:n.parentElement).closest(selector);
}
function savePictureChange(){
  beforeDocInput=snapshotSelection();
  syncDocument();
}
function selectDocImage(image){
  if(docImage===image)return;
  docImage=image;
  if(image)docRibbonTab='Picture';
  else if(docRibbonTab==='Picture')docRibbonTab='Write';
  updateDocRibbon();
  positionPictureFrame();
}
function positionPictureFrame(){
  const frame=$('#picture-frame');
  if(!frame)return;
  const shell=frame.parentElement.getBoundingClientRect();
  frame.hidden=!docImage||!document.contains(docImage);
  if(frame.hidden)return;
  const image=docImage.getBoundingClientRect();
  Object.assign(frame.style,{left:(image.left-shell.left)+'px',top:(image.top-shell.top)+'px',width:image.width+'px',height:image.height+'px'});
}
function pictureWidth(image){
  return parseFloat(image.style.width)||image.offsetWidth||+image.getAttribute('width')||220;
}
function applyPictureWidth(image,width){
  const limit=Math.max(24,Math.floor(content().clientWidth));
  const pixels=Math.round(Office.clamp(width,24,limit));
  image.style.removeProperty('width');image.style.removeProperty('height');image.removeAttribute('height');
  image.setAttribute('width',pixels);
  const ratio=image.naturalWidth?image.naturalHeight/image.naturalWidth:1;
  image.dataset.height=Math.max(1,Math.round(pixels*ratio));
}
function editDocImage(image,mode){
  if(!image||!document.contains(image))return;
  if(mode==='size'){
    dialog('Picture size',field('Width (px)','<input name="size" type="number" min="24" max="'+Math.max(24,content().clientWidth)+'" value="'+Math.min(content().clientWidth,Math.round(pictureWidth(image)))+'" required>'),
      'Apply',data=>{const before=current.html;applyPictureWidth(image,+data.size);savePictureChange(before);});
    return;
  }
  dialog('Picture wrapping',field('Wrap text','<select name="position"><option value="inline">In line with text</option><option value="left"'+(image.style.float==='left'?' selected':'')+'>Wrap to the right</option><option value="right"'+(image.style.float==='right'?' selected':'')+'>Wrap to the left</option></select>'),
    'Apply',data=>{const before=current.html;image.style.float=data.position==='inline'?'':data.position;savePictureChange(before);});
}
function pictureDropRange(x,y,image){
  const editor=content();
  const hit=document.elementFromPoint(x,y);
  if(!hit||!editor.contains(hit)||hit===image)return null;
  const caret=document.caretRangeFromPoint ? document.caretRangeFromPoint(x,y) : null;
  if(!caret||!editor.contains(caret.startContainer)||image.contains(caret.startContainer))return null;
  caret.collapse(true);
  return caret;
}
function beginPictureGesture(event,image,edge=''){
  if(event.button!==0||imageGesture)return;
  event.preventDefault();
  selectDocImage(image);
  const startBounds=image.getBoundingClientRect();
  const proposed=pictureWidth(image);
  const scale=$('.paper').getBoundingClientRect().width/$('.paper').offsetWidth||1;
  imageGesture={image,edge,x:event.clientX,y:event.clientY,width:Math.min(proposed,startBounds.width/scale),scale,moved:false,target:null,before:current.html,
    attributes:['width','height','style','data-height'].map(name=>[name,image.getAttribute(name)])};
  const pointer=event.type==='pointerdown';
  const names=pointer?['pointermove','pointerup','pointercancel']:['mousemove','mouseup'];
  const move=e=>{
    if(!imageGesture)return;
    const g=imageGesture,dx=e.clientX-g.x,dy=e.clientY-g.y;
    if(!g.moved&&Math.hypot(dx,dy)<3)return;
    g.moved=true;
    if(g.edge){
      const x=(g.edge.endsWith('w')?-dx:dx)/g.scale;
      const y=(g.edge.startsWith('n')?-dy:dy)/g.scale;
      const ratio=image.naturalHeight?image.naturalWidth/image.naturalHeight:1;
      applyPictureWidth(image,g.width+(Math.abs(x)>Math.abs(y*ratio)?x:y*ratio));
      positionPictureFrame();
      return;
    }
    g.target=pictureDropRange(e.clientX,e.clientY,image);
    const marker=$('#picture-drop');
    if(!marker)return;
    marker.hidden=!g.target;
    if(g.target){
      const shell=marker.parentElement.getBoundingClientRect();
      const rect=g.target.getBoundingClientRect();
      marker.style.left=((rect.height?rect.left:e.clientX)-shell.left)+'px';
      marker.style.top=((rect.height?rect.top:e.clientY-9)-shell.top)+'px';
      marker.style.height=Math.max(16,rect.height)+'px';
    }
  };
  const stop=e=>{
    const g=imageGesture;imageGesture=null;
    window.removeEventListener(names[0],move);
    window.removeEventListener(names[1],stop);
    if(names[2])window.removeEventListener(names[2],stop);
    window.removeEventListener('keydown',cancel);
    const marker=$('#picture-drop');if(marker)marker.hidden=true;
    if(!g||!content()||!content().contains(image))return;
    if(e.type==='pointercancel'||e.type==='keydown'){
      if(g.edge)g.attributes.forEach(([name,val])=>val===null?image.removeAttribute(name):image.setAttribute(name,val));
    }else if(g.moved){
      if(g.target){
        const oldBlock=image.closest('p,div,li,h1,h2,h3,td,th,blockquote');
        g.target.insertNode(image);
        if(oldBlock&&oldBlock!==content()&&!oldBlock.childNodes.length)oldBlock.appendChild(document.createElement('br'));
      }
      if(g.edge||g.target)savePictureChange(g.before);
    }
    positionPictureFrame();
  };
  const cancel=e=>{if(e.key==='Escape'){e.preventDefault();stop(e);}};
  window.addEventListener(names[0],move);window.addEventListener(names[1],stop);
  if(names[2])window.addEventListener(names[2],stop);
  window.addEventListener('keydown',cancel);
}
function movePictureToParagraph(direction){
  const image=docImage,editor=content();
  if(!image||!editor)return;
  const blocks=$$('p,h1,h2,h3,h4,h5,h6,li,blockquote,td,th',editor);
  const block=image.closest('p,h1,h2,h3,h4,h5,h6,li,blockquote,td,th');
  const index=blocks.indexOf(block);
  const target=index>=0?blocks[index+direction]:blocks.find(p=>direction<0?
    image.compareDocumentPosition(p)&Node.DOCUMENT_POSITION_PRECEDING:image.compareDocumentPosition(p)&Node.DOCUMENT_POSITION_FOLLOWING);
  if(!target){toast(direction<0?'Picture is at the beginning of the document.':'Picture is at the end of the document.');return;}
  const before=current.html;
  if(direction<0)target.insertBefore(image,target.firstChild);else target.appendChild(image);
  if(block&&!block.childNodes.length)block.appendChild(document.createElement('br'));
  savePictureChange(before);
  image.scrollIntoView({block:'nearest'});
}
function tableChange(operation){
  const cell=nodeAtSelection('td,th');
  if(!cell){toast('Place the cursor in a table cell first.');return;}
  const row=cell.parentElement, table=cell.closest('table'), column=cell.cellIndex;
  if(operation==='rowAdd'){
    const next=table.insertRow(row.rowIndex+1); for(let i=0;i<row.cells.length;i++)next.insertCell().innerHTML='<br>';
  }
  if(operation==='rowDelete'){table.deleteRow(row.rowIndex);if(!table.rows.length)table.remove();}
  if(operation==='colAdd')Array.from(table.rows).forEach(r=>{r.insertCell(Math.min(column+1,r.cells.length)).innerHTML='<br>';});
  if(operation==='colDelete'){Array.from(table.rows).forEach(r=>{if(r.cells[column])r.deleteCell(column);});if(!table.rows[0]||!table.rows[0].cells.length)table.remove();}
  if(operation==='header')Array.from(row.cells).forEach(c=>{const next=document.createElement(c.tagName==='TH'?'td':'th');next.innerHTML=c.innerHTML;c.replaceWith(next);});
  syncDocument();
}
function paragraphSetup(){
  if(!content())return;
  captureSelection();
  const block=nodeAtSelection('p,div,h1,h2,h3,li,blockquote');
  dialog('Paragraph spacing',field('Line height','<input type="number" name="line" min="1" max="4" step="0.1" value="'+bounded(block&&block.style.lineHeight,1,4,1.6)+'" required>')+
    '<div class="field-row">'+field('Before (pt)','<input type="number" name="before" min="0" max="120" value="'+(parseInt(block&&block.style.marginTop,10)||0)+'">')+
    field('After (pt)','<input type="number" name="after" min="0" max="120" value="'+(parseInt(block&&block.style.marginBottom,10)||8)+'">')+
    field('Left indent (px)','<input type="number" name="indent" min="0" max="400" value="'+(parseInt(block&&block.style.marginLeft,10)||0)+'">')+'</div>','Apply',data=>{
    if(!block||block===content()){toast('Place the cursor in a paragraph.');return false;}
    block.style.lineHeight=data.line;block.style.marginTop=data.before+'pt';block.style.marginBottom=data.after+'pt';block.style.marginLeft=data.indent+'px';syncDocument();
  });
}
function docFindDialog(){
  dialog('Find and replace',field('Find','<input name="find" required>')+field('Replace with','<input name="replace">')+
    field('Action','<select name="mode"><option value="find">Find next</option><option value="one">Replace next</option><option value="all">Replace all</option></select>'),'Continue',data=>{
    const editor=content(), walkers=[], walker=document.createTreeWalker(editor,NodeFilter.SHOW_TEXT);
    for(let n=walker.nextNode();n;n=walker.nextNode())walkers.push(n);
    const escaped=data.find.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    const pattern=new RegExp(escaped,'giu'),found=[];
    walkers.forEach(n=>{
      pattern.lastIndex=0;
      let match;
      while((match=pattern.exec(n.data)))found.push([n,match.index,match[0].length]);
    });
    if(!found.length){toast('No matching text.');return false;}
    if(data.mode==='all'){
      found.reverse().forEach(([n,i,length])=>n.replaceData(i,length,data.replace));syncDocument();toast(found.length+' matches replaced.');
    }else{
      const result=found.find(([n,i])=>docSelection&&((n===docSelection.endContainer&&i>=docSelection.endOffset)||(docSelection.endContainer.compareDocumentPosition(n)&Node.DOCUMENT_POSITION_FOLLOWING)))||found[0];
      const [n,i,length]=result, r=document.createRange();r.setStart(n,i);r.setEnd(n,i+length);
      docSelection=r;
      if(data.mode==='one')executeDoc('insertText',data.replace);
      else setTimeout(()=>{restoreSelection();n.parentElement.scrollIntoView({block:'center'});},0);
    }
  });
}
function docPrint(exportPDF){
  if(!native){if(!exportPDF)window.print();else toast('PDF export uses the macOS print engine.');return;}
  const p=snapshot(), size=paperPixels[p.paper].slice();if(p.orientation==='landscape')size.reverse();
  callNative('printDoc',{html:safeMarkup(p.html),font:p.font,size:p.fontSize,paper:[size[0]*0.75,size[1]*0.75],margin:p.margins*72,
    header:p.header,footer:p.footer,numbers:p.numbers,exportPDF,name:suggested('pdf'),location:prefs.location}).catch(e=>toast(e.message));
}
document.addEventListener('selectionchange',()=>{captureSelection();scheduleFormatState();});
Object.assign(commands,{
  doc:command=>executeDoc(command),
  docRibbon:tab=>{docRibbonTab=tab;updateDocRibbon();const active=$('.ribbon-tab[aria-pressed=true]');if(active)active.focus();},
  docImageSize:()=>editDocImage(docImage,'size'),
  docImagePosition:()=>editDocImage(docImage,'wrap'),
  docImageBefore:()=>movePictureToParagraph(-1),
  docImageAfter:()=>movePictureToParagraph(1),
  docImageRemove:()=>{if(docImage){const before=current.html;docImage.remove();selectDocImage(null);savePictureChange(before);}},
  docImageChoose:()=>{
    const images=$$('img',content());
    if(!images.length){toast('There are no pictures in this document.');return;}
    dialog('Select picture',field('Picture',select('Picture',images.map((image,i)=>[i,(i+1)+'. '+(image.alt||'Picture')]),0,'name="picture"')),
      'Select',data=>{const image=images[+data.picture];if(image){selectDocImage(image);image.scrollIntoView({block:'nearest'});}});
  },
  fitDoc:()=>{zoomFit=!zoomFit;setDocScale();},
  docOutline:()=>{keepPrefs(Object.assign({},prefs,{docOutline:!prefs.docOutline}));renderDoc();},
  jumpHeading:i=>{const heading=$$('h1,h2,h3,h4,h5,h6',content())[+i];if(heading)heading.scrollIntoView({block:'start'});},
  paragraph:paragraphSetup,
  docFind:docFindDialog,
  docLink:()=>{
    if(route!=='doc'||!content())return;
    captureSelection();const prior=linkAtSelection();
    const picked=prior?prior.textContent:docSelection?docSelection.toString():'';
    dialog('Hyperlink',field('Display text','<input name="display" value="'+html(picked)+'">')+
      field('Destination','<input name="url" placeholder="https://example.com" value="'+html(prior&&prior.getAttribute('href')||'')+'">'),
      'Apply',data=>{
        const url=data.url.trim();
        if(!Office.safeURL(url)){toast('Enter an HTTPS, HTTP, or mailto address.');return false;}
        const anchor='<a href="'+html(url)+'">'+html(data.display||url)+'</a>';
        if(prior&&content().contains(prior)){prior.href=url;prior.textContent=data.display||url;syncDocument();}
        else executeDoc('insertHTML',anchor);
      },true,prior?{label:'Remove link',run:()=>{prior.replaceWith(document.createTextNode(prior.textContent));syncDocument();}}:null);
  },
  docImage:()=>{
    captureSelection();
    pickImage((src,name,w,h)=>{const width=Math.min(380,w);const id=Office.uid();executeDoc('insertHTML','<img alt="'+html(name)+'" src="'+src+'" width="'+width+'" data-height="'+Math.round(h*width/w)+'" id="'+id+'">');
      const image=document.getElementById(id);if(image){image.removeAttribute('id');selectDocImage(image);syncDocument();}});
  },
  docTable:()=>{
    captureSelection();const cell=nodeAtSelection('td,th');
    if(cell){
      dialog('Edit table','<div class="actions">'+[['rowAdd','Add row'],['rowDelete','Delete row'],['colAdd','Add column'],['colDelete','Delete column'],['header','Toggle header']].map(([k,l])=>button('tableChange:'+k,l)).join('')+'</div>','Done',()=>true,false);
    }else dialog('Insert table','<div class="field-row">'+field('Rows','<input name="rows" type="number" min="1" max="30" value="3" required>')+
      field('Columns','<input name="cols" type="number" min="1" max="12" value="3" required>')+'</div>','Insert',data=>{
      executeDoc('insertHTML','<table><tbody>'+Array.from({length:+data.rows},()=>'<tr>'+'<td><br></td>'.repeat(+data.cols)+'</tr>').join('')+'</tbody></table><p><br></p>');
    });
  },
  tableChange,
  docMore:()=>dialog('Document formatting','<div class="actions">'+[
    ['doc:superscript','Superscript'],['doc:subscript','Subscript'],['doc:removeFormat','Clear formatting'],['doc:indent','Indent'],['doc:outdent','Outdent'],
    ['docPageBreak','Page break'],['symbol','Insert symbol'],['plainPaste','Paste plain text']
  ].map(([k,l])=>button(k,l)).join('')+'</div>','Done',()=>true,false),
  plainPaste:()=>{
    if(!content())return;
    if(native)callNative('clipboard').then(text=>executeDoc('insertText',text||'')).catch(e=>toast(e.message));
    else if(navigator.clipboard)navigator.clipboard.readText().then(text=>executeDoc('insertText',text)).catch(()=>toast('Use your browser’s Paste as plain text shortcut.'));
  },
  docPageBreak:()=>executeDoc('insertHTML','<br class="page-break"><p><br></p>'),
  symbol:()=>dialog('Insert symbol',field('Symbol','<select name="symbol">'+['©','®','™','°','§','¶','—','–','…','✓','→','×','÷','€','£','•','½'].map(s=>'<option>'+s+'</option>').join('')+'</select>'),'Insert',data=>executeDoc('insertText',data.symbol)),
  docLayout:()=>route==='doc'&&dialog('Page setup','<div class="field-row">'+field('Paper',select('Paper',['A4','Letter','Legal'],current.paper,'name="paper"'))+
    field('Orientation',select('Orientation',['portrait','landscape'],current.orientation,'name="orientation"'))+
    field('Margins (in)','<input name="margins" required type="number" min="0.3" max="2" step="0.05" value="'+current.margins+'">')+'</div>'+
    field('Header','<input name="header" maxlength="300" value="'+html(current.header)+'">')+field('Footer','<input name="footer" maxlength="300" value="'+html(current.footer)+'">')+
    field('Page numbers','<input name="numbers" type="checkbox"'+(current.numbers?' checked':'')+'>',true),'Apply',data=>{
      Object.assign(current,data,{margins:+data.margins,numbers:data.numbers==='on'});edited();renderDoc();
    })
});
window.addEventListener('resize',setDocScale);
