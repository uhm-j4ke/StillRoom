/* Slides use one editable object model across the canvas, presenter and exports. */
'use strict';
const themeColors={
  'Ink & Iris':{bg:'#f5f1ff',ink:'#292153',accent:'#6252c4',soft:'#c8c0f0'},
  'Paper & Pine':{bg:'#f1f7f2',ink:'#1a4238',accent:'#348273',soft:'#b6dcd0'},
  'Sand & Ink':{bg:'#fff6e8',ink:'#4b2f2c',accent:'#ae694a',soft:'#eec9a7'},
  Midnight:{bg:'#22223d',ink:'#f5edff',accent:'#ab99f3',soft:'#484674'}
};
let deckRibbonTab='Edit';
let slideAt=0, selected=new Set(), deckResize=null, slideScale=1, inspectorTab='object', animPick='', deckDrag=null, showState=null, dragSlide=-1;
let deckUndo=[],deckRedo=[],deckFrame=0;
const slideNow=()=>current.slides[slideAt];
const deckHeight=()=>current.ratio==='4:3'?720:540;
const themeNow=()=>themeColors[current.theme]||themeColors['Ink & Iris'];
const chosen=()=>slideNow().objects.filter(o=>selected.has(o.id));
function createObject(type,attrs={}) {
  return Object.assign({id:Office.uid(),match:Office.uid(),group:'',type,name:({text:'Text box',image:'Image',shape:'Rectangle',ellipse:'Ellipse',line:'Line',arrow:'Arrow',table:'Table'})[type],x:110,y:105,w:275,h:105,
    rotation:0,opacity:1,fill:'',color:'#292153',font:'Arial',size:38,text:'',src:'',lock:true,bold:false,italic:false,align:'left',link:'',rows:[]},attrs);
}
function newSlide(layout='title', theme=themeNow(), height=deckHeight()){
  const s={id:Office.uid(),bg:theme.bg,backgroundImage:'',notes:'',transition:'none',duration:.5,objects:[],animations:[]};
  const title=(text,props={})=>createObject('text',Object.assign({name:'Title',text,color:theme.ink,font:'Georgia',size:66,x:64,y:Math.round(height*.25),w:820,h:158},props));
  const body=(text,props={})=>createObject('text',Object.assign({name:'Body',text,color:theme.ink,size:27,x:67,y:Math.round(height*.60),w:620,h:98},props));
  if(layout==='title')s.objects.push(title('Presentation title'),body('Add a subtitle or a short introduction.'));
  else if(layout==='content')s.objects.push(title('Slide title',{y:47,size:51,h:76}),body('Add your main point here.',{y:157,w:800,h:300}));
  else if(layout==='columns')s.objects.push(title('Two-column layout',{y:45,size:51,h:72}),body('First point',{y:158,w:368,h:300}),body('Second point',{x:510,y:158,w:370,h:300}));
  return s;
}
function presentationTemplate(template){
  const theme=template==='studio'?'Paper & Pine':template==='seminar'?'Midnight':prefs.theme,h=prefs.ratio==='4:3'?720:540,c=themeColors[theme];
  const first=newSlide('title',c,h);
  const project={kind:'deck',title:({pitch:'Project brief',studio:'Photo essay',seminar:'Seminar'})[template]||'Untitled presentation',ratio:prefs.ratio,theme,slides:[first]};
  if(template){
    first.objects[0].text=template==='pitch'?'The quiet\nworkspace':template==='seminar'?'Learning\nin public':'On the coast';
    first.objects[0].name='Main title';first.objects[0].w=560;first.objects[0].y=134;
    first.objects[1].text=template==='pitch'?'A brief for the Stillroom project.':template==='seminar'?'An outline for a research seminar.':'A short visual field journal.';
    first.objects[1].y=355;first.objects[1].size=26;first.objects[1].w=470;
    first.objects.unshift(createObject('ellipse',{name:'Orb',x:660,y:114,w:221,h:221,fill:c.soft}));
    first.objects.push(createObject('text',{name:'Series label',x:68,y:74,w:470,h:30,text:'STILLROOM STUDIO  /  FIELD NOTES',color:c.accent,bold:true,size:18}));
    first.notes='Introduce the idea and leave time for questions.';
    const second=duplicateSlideData(first);second.transition='smart';second.objects[0].x=580;second.objects[0].w=310;second.objects[0].h=310;second.objects[0].y=90;
    second.objects[1].text=template==='pitch'?'A place to begin':'A line of light';
    second.objects[2].text='Collect observations, compare ideas, and decide what to keep.';
    const end=newSlide('columns',c,h);end.objects[0].text='Next steps';end.objects[1].text='Observe\n\nReview the field notes.';end.objects[2].text='Decide\n\nChoose the next question.';
    const agenda=newSlide('content',c,h);agenda.objects[0].text='Agenda';agenda.objects[1].text='01  Context\n\n02  Evidence\n\n03  Discussion';
    const section=newSlide('title',c,h);section.objects[0].text='The evidence';section.objects[1].text='Introduce the key theme or finding.';
    const picture=newSlide('columns',c,h);
    picture.objects[0].text='Evidence and example';picture.objects[1].text='Place your explanation here.';
    picture.objects[2]=createObject('shape',{x:516,y:162,w:340,h:240,fill:c.soft,color:c.ink,text:'Insert a picture or diagram',size:25,align:'center'});
    project.slides.push(agenda,section,second,picture,end);
  }
  return project;
}
function newPresentation(template){
  startProject(validProject(presentationTemplate(template)));if(template)edited();
}
function initDeck(){
  slideAt=0;deckRibbonTab='Edit';selected.clear();inspectorTab='object';animPick='';deckUndo=[];deckRedo=[];deckDrag=null;
}
function checkpoint(){
  deckUndo.push({slides:JSON.stringify(current.slides),index:slideAt,ratio:current.ratio,theme:current.theme});
  let size=0;
  deckUndo=deckUndo.reverse().filter((frame,index)=>{size+=frame.slides.length;return index<22&&(size<28*1024*1024||index===0);}).reverse();
  deckRedo=[];
}
function historyMove(from,to){
  if(!from.length)return;
  to.push({slides:JSON.stringify(current.slides),index:slideAt,ratio:current.ratio,theme:current.theme});
  const frame=from.pop();current.slides=JSON.parse(frame.slides);current.ratio=frame.ratio;current.theme=frame.theme;slideAt=frame.index;
  selected.clear();animPick='';edited();renderDeck();
}
function enoughObjects(){if(slideNow().objects.length>=500){toast('This slide already has 500 objects.');return false;}return true;}
function duplicateSlideData(source) {
  const s=JSON.parse(JSON.stringify(source)), match={};
  s.id=Office.uid();s.objects.forEach(o=>{const old=o.id;o.id=Office.uid();match[old]=o.id;});
  s.animations.forEach(a=>{a.id=Office.uid();a.target=match[a.target];});
  return s;
}
function styledItem(o,interactive){
  const size=o.type==='line'?Math.max(o.h,3):o.h;
  const styles='left:'+o.x+'px;top:'+o.y+'px;width:'+o.w+'px;height:'+size+'px;transform:rotate('+o.rotation+'deg);opacity:'+o.opacity+';'+
    'color:'+o.color+';font-family:'+html(o.font)+';font-size:'+o.size+'px;font-weight:'+(o.bold?'700':'400')+';font-style:'+(o.italic?'italic':'normal')+';text-align:'+o.align+';'+
    (o.fill?'background-color:'+o.fill+';':'');
  const classes='slide-item '+o.type;
  let body='';
  if(o.type==='image'&&o.src)body='<img draggable="false"'+(o.lock?'':' style="object-fit:fill"')+' alt="'+html(o.name)+'" src="'+o.src+'">';
  else if(o.type==='table')body='<table><tbody>'+o.rows.map(row=>'<tr>'+row.map(c=>'<td>'+html(c)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  else if(o.text||o.type==='text')body='<div class="text-item">'+html(o.text)+'</div>';
  const active=interactive&&selected.has(o.id);
  return '<div class="'+classes+'" style="'+styles+'" data-object="'+o.id+'" data-match="'+o.match+'"'+(o.link?' data-link="'+html(o.link)+'"':'')+
    (interactive?' tabindex="0" role="group" aria-label="'+html(o.name)+'" data-selected="'+active+'"':'')+'>'+body+
    (active&&selected.size===1?slideHandles():'')+'</div>';
}
function canvasMarkup(s,interactive=false,height=deckHeight()){
  return '<div class="slide'+(interactive?' editing-slide':'')+'" style="height:'+height+'px;background-color:'+s.bg+';'+
    (s.backgroundImage?'background-image:url(&quot;'+s.backgroundImage+'&quot;)':'')+'">'+s.objects.map(o=>styledItem(o,interactive)).join('')+'</div>';
}
function slideHandles(){
  return ['nw','ne','sw','se'].map(edge=>'<span class="handle '+edge+'" data-slide-edge="'+edge+'" aria-hidden="true"></span>').join('');
}
function deckToolbar(){
  const grp=toolGroup;
  const tools={
    Slides:grp('Slide actions',button('deckUndo','Undo','undo',{iconOnly:true,disabled:!deckUndo.length})+button('deckRedo','Redo','redo',{iconOnly:true,disabled:!deckRedo.length})+
      button('slideAdd','Add slide','plus')+button('slideActions','Slide actions')),
    Insert:grp('Insert objects',button('slideText','Text')+button('slideImage','Picture','image')+button('slideShape','Shape')+
      button('slideTable','Table','table')+button('slideLink','Link','link',{disabled:chosen().length!==1})),
    Playback:grp('Start and preview',button('present','Present','play',{className:'primary'})+
      button('presentFirst','From start','play')+button('previewEffect','Preview')),
    Workspace:grp('Workspace',button('deckSidebar','Slides','panel',{pressed:prefs.deckSidebar&&!focusMode})+
      button('deckNotes','Notes',null,{pressed:prefs.deckNotes&&!focusMode}))
  };
  const groups=prefs.deckOrder.split(',').filter(key=>!prefs.deckHidden.includes(key));
  const tabs=[
    {name:'Edit',icon:'write',tools:groups.filter(k=>['Slides','Workspace'].includes(k)).map(k=>tools[k]).join('')},
    {name:'Insert',icon:'plus',tools:groups.includes('Insert')?tools.Insert:''},
    {name:'Format',icon:'shape',tools:'<div class="unified-inspector" id="slide-inspector" aria-label="Slide formatting"></div>'},
    {name:'Transitions',icon:'magic',tools:'<div class="unified-inspector" id="slide-inspector" aria-label="Slide transitions"></div>'},
    {name:'Slide show',icon:'play',tools:groups.includes('Playback')?tools.Playback:''}
  ];
  const one=chosen();
  if(one.length===1&&one[0].type==='image')tabs.push({name:'Picture',icon:'image',context:true,tools:
    grp('Size and position',button('slidePictureSize','Size')+button('slidePicturePosition','Position')+
      button('slidePictureLock','Lock proportions','lock',{pressed:one[0].lock}))+
    grp('Arrange picture',button('objectArrange','Arrange')+button('objectDuplicate','Duplicate')+button('objectDelete','Remove'))});
  return ribbon('deck',tabs.filter(tab=>tab.tools),deckRibbonTab);
}
function updateDeckRibbon(){
  const mount=$('#presentation-ribbon');
  if(mount){mount.innerHTML=deckToolbar();renderInspector();}
}
let thumbObserver;
function renderThumbs(){
  const list=$('#slide-thumbs');if(!list)return;
  const ids=current.slides.map(s=>s.id).join(' ');
  const fill=el=>{
    const slide=current.slides[+el.dataset.slide];
    if(slide)$('.thumb-frame',el).innerHTML=canvasMarkup(slide);
  };
  if(ids===list.dataset.slides){
    $$('.thumb',list).forEach(el=>el.setAttribute('aria-pressed',String(+el.dataset.slide===slideAt)));
    const active=$('.thumb[aria-pressed=true]',list);
    if(active)fill(active);
    return;
  }
  if(thumbObserver){thumbObserver.disconnect();thumbObserver=null;}
  list.dataset.slides=ids;
  list.innerHTML=current.slides.map((s,i)=>'<div class="thumb-row"><span class="muted small">'+(i+1)+'</span><button class="thumb" data-slide="'+i+'" draggable="true" aria-label="Slide '+(i+1)+'" aria-pressed="'+(i===slideAt)+'"><div class="thumb-frame"></div><span class="thumb-icon">'+icon('deck')+'</span></button></div>').join('');
  if(typeof IntersectionObserver==='function'){
    thumbObserver=new IntersectionObserver(entries=>{
      if(!list.isConnected||route!=='deck')return;
      entries.forEach(({target,isIntersecting})=>{
        if(isIntersecting)fill(target);
        else $('.thumb-frame',target).textContent='';
      });
    },{root:$('#deck-sidebar'),rootMargin:'100px 0px'});
  }
  $$('.thumb',list).forEach(el=>{
    if(thumbObserver)thumbObserver.observe(el);else fill(el);
    el.onclick=()=>selectSlide(+el.dataset.slide);
    el.ondragstart=e=>{dragSlide=+el.dataset.slide;e.dataTransfer.setData('text/plain','stillroom-slide');e.dataTransfer.effectAllowed='move';};
    el.ondragover=e=>{if(dragSlide>=0){e.preventDefault();e.dataTransfer.dropEffect='move';}};
    el.ondrop=e=>{if(dragSlide<0)return;e.preventDefault();e.stopPropagation();moveSlide(dragSlide,+el.dataset.slide);dragSlide=-1;};
    el.ondragend=()=>{dragSlide=-1;};
  });
  sizeThumbs();
}
function sizeThumbs(){
  $$('.thumb').forEach(t=>{
    const z=Math.max(.01,t.clientWidth/960);
    t.style.height=Math.round(deckHeight()*z)+'px';$('.thumb-frame',t).style.transform='scale('+z+')';
  });
}
function fitDeck(){
  const stage=$('#deck-stage'), wrap=$('#editing-canvas');
  if(stage&&wrap){
    slideScale=Math.max(.10,Math.min((stage.clientWidth-152)/960,(stage.clientHeight-132)/deckHeight(),1.8));
    sizeCanvas(wrap,slideScale);
    sizePasteboard();
  }
  sizeThumbs();if(showState)sizeShow();
}
function sizePasteboard(){
  const board=$('#slide-pasteboard'), stage=$('#deck-stage');
  if(!board||!stage)return;
  const width=960*slideScale,height=deckHeight()*slideScale;
  const x=Math.max(76,(stage.clientWidth-width)/2),y=Math.max(66,(stage.clientHeight-height)/2);
  const pad=[y,x,y,x];
  for(const o of slideNow().objects){
    const rotation=o.rotation*Math.PI/180,sin=Math.abs(Math.sin(rotation)),cos=Math.abs(Math.cos(rotation));
    const hw=(cos*o.w+sin*o.h)/2,hh=(sin*o.w+cos*o.h)/2,cx=o.x+o.w/2,cy=o.y+o.h/2;
    const span=[hh-cy,cx+hw-960,cy+hh-deckHeight(),hw-cx];
    span.forEach((overflow,i)=>{if(overflow>0)pad[i]=Math.max(pad[i],overflow*slideScale+36);});
  }
  const old=board._pad;
  board.style.padding=pad.map(value=>Math.ceil(value)+'px').join(' ');
  board._pad=pad;
  if(old){stage.scrollLeft+=Math.round(pad[3])-Math.round(old[3]);stage.scrollTop+=Math.round(pad[0])-Math.round(old[0]);}
  else{stage.scrollLeft=Math.max(0,pad[3]-x);stage.scrollTop=Math.max(0,pad[0]-y);}
}
function sizeCanvas(wrap,scale){
  wrap.style.width=Math.round(960*scale)+'px';wrap.style.height=Math.round(deckHeight()*scale)+'px';
  $$('.slide',wrap).forEach(slide=>slide.style.transform='scale('+scale+')');
}
function renderDeck(){
  if(deckResize)deckResize.disconnect();
  const open=!focusMode;
  appMarkup('<main class="workspace">'+header('deck')+'<div class="editor-layout" data-dock="'+prefs.deckDock+'"><div id="presentation-ribbon" class="ribbon">'+deckToolbar()+'</div>'+
    '<div class="workspace-body">'+(open&&prefs.deckSidebar?'<aside class="sidebar" id="deck-sidebar" aria-label="Slide thumbnails"><h2>Slides</h2><div id="slide-thumbs"></div></aside>':'')+
    '<div class="deck-center"><div class="stage slide-stage" id="deck-stage"><div id="slide-pasteboard" class="slide-pasteboard"><div class="slide-wrap" id="editing-canvas"></div></div></div>'+
    (open&&prefs.deckNotes?'<label class="notes"><span>Speaker notes</span><textarea id="notes-input" rows="2">'+html(slideNow().notes)+'</textarea></label>':'')+'</div>'+
    '</div></div>'+
    '<div class="footer"><span id="deck-status"></span><span>'+current.ratio+' · '+html(current.theme)+'</span></div></main>');
  const board=$('#slide-pasteboard');
  board.addEventListener(window.PointerEvent?'pointerdown':'mousedown',e=>{
    if(e.target===board){selected.clear();paintSelection();}
  });
  const note=$('#notes-input');
  if(note){note.onfocus=()=>checkpoint();note.oninput=()=>{slideNow().notes=note.value;edited();};}
  renderCanvas();renderThumbs();renderInspector();
  if(typeof ResizeObserver==='function'){deckResize=new ResizeObserver(fitDeck);deckResize.observe($('#deck-stage'));if($('#deck-sidebar'))deckResize.observe($('#deck-sidebar'));}
  fitDeck();
}
function updateDeckStatus(){
  const status=$('#deck-status');if(status)status.textContent='Slide '+(slideAt+1)+' of '+current.slides.length+(selected.size?' · '+selected.size+' selected':'');
}
function paintSelection(){
  const root=$('#editing-canvas');if(!root)return;
  $$('[data-object]',root).forEach(el=>{
    const active=selected.has(el.dataset.object);
    el.dataset.selected=String(active);
    const handles=$$('.handle',el);
    if(handles.length&&(!active||selected.size!==1))handles.forEach(h=>h.remove());
    if(!handles.length&&active&&selected.size===1)el.insertAdjacentHTML('beforeend',slideHandles());
  });
  const picked=chosen();
  if(deckRibbonTab==='Picture'&&(picked.length!==1||picked[0].type!=='image'))deckRibbonTab='Edit';
  updateDeckRibbon();updateDeckStatus();renderInspector();
}
function renderCanvas(){
  const wrap=$('#editing-canvas');if(!wrap)return;
  wrap.innerHTML=canvasMarkup(slideNow(),true);
  const area=$('.slide',wrap);
  area.addEventListener(window.PointerEvent?'pointerdown':'mousedown',pointerStart);
  area.ondblclick=e=>{
    const node=e.target.closest('[data-object]');if(!node)return;
    const o=slideNow().objects.find(x=>x.id===node.dataset.object);
    if(o.type==='table'){editSlideTable(o);return;}
    if(o.type==='image'){editSlidePicture('size');return;}
    if(!['text','shape','ellipse','arrow'].includes(o.type))return;
    let text=$('.text-item',node);
    if(!text){text=document.createElement('div');text.className='text-item';node.prepend(text);}
    checkpoint();text.contentEditable='true';text.setAttribute('role','textbox');text.setAttribute('aria-label','Edit slide text');text.focus();
    const range=document.createRange();range.selectNodeContents(text);range.collapse(false);const sel=getSelection();sel.removeAllRanges();sel.addRange(range);
    text.oninput=()=>{o.text=text.innerText;edited();};
    text.onpaste=e=>{e.preventDefault();document.execCommand('insertText',false,e.clipboardData.getData('text/plain'));};
    text.onblur=()=>{text.contentEditable='false';renderThumbs();};
    text.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();text.blur();}};
  };
  area.onfocusin=e=>{
    if(e.target.dataset.object&&!selected.has(e.target.dataset.object)){selected=new Set([e.target.dataset.object]);paintSelection();}
  };
  fitDeck();updateDeckRibbon();updateDeckStatus();
}
function pointerStart(event){
  if(event.button!==0||event.target.closest('[contenteditable=true]'))return;
  const node=event.target.closest('[data-object]');
  if(!node){selected.clear();paintSelection();return;}
  const o=slideNow().objects.find(x=>x.id===node.dataset.object);
  const handle=event.target.closest('.handle');
  const edge=handle?handle.dataset.slideEdge:'';
  const set=o.group?slideNow().objects.filter(other=>other.group===o.group).map(x=>x.id):[o.id];
  if(event.shiftKey){set.forEach(id=>selected.has(id)?selected.delete(id):selected.add(id));paintSelection();return;}
  if(!selected.has(o.id)){selected=new Set(set);if(set.length===1&&o.type==='image')deckRibbonTab='Picture';paintSelection();}
  if(o.type==='image'&&selected.size===1&&deckRibbonTab!=='Picture'){deckRibbonTab='Picture';updateDeckRibbon();}
  event.preventDefault();
  const pointer=event.type==='pointerdown';
  const events=pointer?['pointermove','pointerup','pointercancel']:['mousemove','mouseup'];
  deckDrag={x:event.clientX,y:event.clientY,edge,o,events,initial:chosen().map(other=>({other,x:other.x,y:other.y,w:other.w,h:other.h})),moved:false};
  window.addEventListener(events[0],pointerMove);
  window.addEventListener(events[1],pointerEnd);
  if(events[2])window.addEventListener(events[2],pointerEnd);
}
function snapValue(value,others,size,axis){
  const extent=axis==='x'?960:deckHeight();
  const tolerance=6;
  const key=axis==='x'?'w':'h';
  const targets=[0,extent/2,extent].concat(others.flatMap(o=>[o[axis],o[axis]+o[key]/2,o[axis]+o[key]]));
  let best=tolerance+1, offset=0, guide=null;
  for(const target of targets) for(const anchor of [0,size/2,size]){
    const gap=target-(value+anchor);
    if(Math.abs(gap)<best&&Math.abs(gap)<=tolerance){best=Math.abs(gap);offset=gap;guide=target;}
  }
  return {value:value+offset,guide};
}
function pointerMove(event){
  if(!deckDrag)return;
  const p=deckDrag, dx=(event.clientX-p.x)/slideScale,dy=(event.clientY-p.y)/slideScale;
  if(!p.moved&&Math.abs(dx)+Math.abs(dy)<3)return;
  if(!p.moved){checkpoint();p.moved=true;}
  const area=$('#editing-canvas .slide');$$('.guide',area).forEach(g=>g.remove());
  if(p.edge&&p.initial.length===1){
    const q=p.initial[0],o=q.other;
    const radians=o.rotation*Math.PI/180,cos=Math.cos(radians),sin=Math.sin(radians);
    const right=p.edge.endsWith('e')?1:-1,bottom=p.edge.startsWith('s')?1:-1;
    const horizontal=(dx*cos+dy*sin)*right,vertical=(-dx*sin+dy*cos)*bottom;
    const locked=o.type==='image'&&o.lock&&!event.altKey;
    if(locked){
      const ratio=q.w/q.h;
      const dw=Math.abs(horizontal)>Math.abs(vertical*ratio)?horizontal:vertical*ratio;
      o.w=Office.clamp(q.w+dw,Math.max(16,4*ratio),Math.max(16,Math.min(1800,1300*ratio)));
      o.h=o.w/ratio;
    }else{
      o.w=Office.clamp(q.w+horizontal,16,1800);
      o.h=Office.clamp(q.h+vertical,4,1300);
    }
    const centerX=right*(o.w-q.w)/2,centerY=bottom*(o.h-q.h)/2;
    o.x=Office.clamp(q.x+(q.w-o.w)/2+centerX*cos-centerY*sin,-3000,3000);
    o.y=Office.clamp(q.y+(q.h-o.h)/2+centerX*sin+centerY*cos,-3000,3000);
  } else {
    const active=p.initial.find(i=>i.other===p.o)||p.initial[0], others=slideNow().objects.filter(o=>!selected.has(o.id));
    const x=event.altKey?{value:active.x+dx}:snapValue(active.x+dx,others,active.w,'x');
    const y=event.altKey?{value:active.y+dy}:snapValue(active.y+dy,others,active.h,'y');
    for(const [axis,position] of [['x',x.guide],['y',y.guide]])if(position!==null&&position!==undefined){
      const g=document.createElement('div');g.className='guide '+axis;g.style[axis==='x'?'left':'top']=position+'px';area.appendChild(g);
    }
    p.initial.forEach(q=>{q.other.x=Office.clamp(q.x+x.value-active.x,-3000,3000);q.other.y=Office.clamp(q.y+y.value-active.y,-3000,3000);});
  }
  p.initial.forEach(q=>{
    const el=$('[data-object="'+q.other.id+'"]',area);if(!el)return;
    for(const [key,prop] of [['x','left'],['y','top'],['w','width'],['h','height']])el.style[prop]=q.other[key]+'px';
  });
}
function pointerEnd(event){
  if(!deckDrag)return;
  const drag=deckDrag;deckDrag=null;
  window.removeEventListener(drag.events[0],pointerMove);
  window.removeEventListener(drag.events[1],pointerEnd);
  if(drag.events[2])window.removeEventListener(drag.events[2],pointerEnd);
  $$('.guide').forEach(g=>g.remove());
  if(drag.moved){
    sizePasteboard();
    if(event.type==='pointercancel'){
      drag.initial.forEach(({other,x,y,w,h})=>Object.assign(other,{x,y,w,h}));
      renderCanvas();
    }else edited();
    renderThumbs();renderInspector();updateDeckRibbon();
  }
}
function selectSlide(i){
  if(i<0||i>=current.slides.length)return;
  slideAt=i;selected.clear();if(deckRibbonTab==='Picture')deckRibbonTab='Edit';animPick='';
  const notes=$('#notes-input');if(notes)notes.value=slideNow().notes;
  renderCanvas();renderThumbs();renderInspector();
}
function remapSlideLinks(before){
  const index=new Map(current.slides.map((s,i)=>[s.id,i+1]));
  current.slides.forEach(s=>s.objects.forEach(o=>{
    const link=String(o.link||'').match(/^slide:(\d+)$/);
    if(link){const p=index.get(before[+link[1]-1]);o.link=p?'slide:'+p:'';}
  }));
}
function moveSlide(from,to){
  if(from===to||from<0||to<0||to>=current.slides.length)return;
  checkpoint();const ids=current.slides.map(s=>s.id);const v=current.slides.splice(from,1)[0];current.slides.splice(to,0,v);remapSlideLinks(ids);
  edited();selectSlide(to);
}
function deckChange(fn,full=false){
  checkpoint();fn();edited();
  if(full)renderDeck();else{renderCanvas();renderThumbs();renderInspector();}
}
const objectField=(label,key,value,min,max,step=1)=>field(label,'<input type="number" data-object-prop="'+key+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+Math.round(value*100)/100+'">');
const inspectGroup=(x)=>'<div class="field-row">'+x+'</div>';
function renderInspector(){
  const root=$('#slide-inspector');if(!root)return;
  const s=slideNow(), list=chosen(), o=list[0];
  const effectMode=deckRibbonTab==='Transitions';
  const active=effectMode?'effects':inspectorTab==='slide'?'slide':'object';
  const options=effectMode?'':'<div class="actions inspector-mode">'+button('tab:object','Object',null,{pressed:active==='object'})+
    button('tab:slide','Slide',null,{pressed:active==='slide'})+'</div>';
  const draw={
    object:()=>{
      if(!o)return '<h2>Object properties</h2><p class="muted small">Select an object to change its size, position, or style.</p>'+
        (s.objects.length?'<h2>Objects on this slide</h2>'+s.objects.map(o=>button('pickObject:'+o.id,o.name,null,{className:'side-item subtle'})).join(''):'');
      if(list.length>1)return '<h2>'+list.length+' objects</h2>'+button('objectArrange','Arrange selection')+'<hr>'+button('group','Group')+' '+button('ungroup','Ungroup');
      return '<h2>'+html(o.name)+'</h2>'+
        inspectGroup(objectField('X','x',o.x,-2000,2000)+objectField('Y','y',o.y,-2000,2000))+
        inspectGroup(objectField('Width','w',o.w,2,1800)+objectField('Height','h',o.h,2,1300))+
        inspectGroup(objectField('Rotation','rotation',o.rotation,-360,360)+objectField('Opacity %','opacity',o.opacity*100,0,100))+
        (o.type==='image'?field('Preserve proportions','<input data-object-prop="lock" type="checkbox"'+(o.lock?' checked':'')+'>',true):
          field('Fill','<input type="color" data-object-prop="fill" value="'+(o.fill||'#6252c4')+'">',true))+
        (['text','table','shape','ellipse','arrow'].includes(o.type)?'<hr>'+field('Font',select('Font',Array.from(new Set(fonts.concat(o.font))),o.font,'data-object-prop="font"'))+
          inspectGroup(objectField('Size','size',o.size,8,130)+field('Text color','<input type="color" data-object-prop="color" value="'+o.color+'">'))+
          field('Alignment',select('Alignment',['left','center','right','justify'],o.align,'data-object-prop="align"'))+
          '<div class="actions">'+button('toggleBold','Bold',null,{pressed:o.bold})+button('toggleItalic','Italic',null,{pressed:o.italic})+'</div>':'')+
        '<hr><div class="actions">'+button('objectArrange','Arrange')+button('objectDuplicate','Duplicate')+button('objectDelete','Delete')+'</div>';
    },
    slide:()=>'<h2>Slide appearance</h2>'+field('Theme',select('Theme',themes,current.theme,'data-slide-prop="theme"'))+
      field('Size',select('Slide size',['16:9','4:3'],current.ratio,'data-slide-prop="ratio"'))+
      field('Background color','<input type="color" data-slide-prop="bg" value="'+s.bg+'">',true)+
      '<div class="actions">'+button('slideBackground','Background image','image')+(s.backgroundImage?button('clearBackground','Clear image'):'')+'</div><hr>'+
      '<h2>Transition</h2>'+transitionControls(s),
    effects:()=>{
      const a=s.animations.find(x=>x.id===animPick);
      return '<h2>Object animations</h2><div class="actions">'+button('animationAdd','Add effect','plus')+button('previewEffect','Preview','play')+'</div>'+
        (s.animations.length?s.animations.map(x=>{
          const target=s.objects.find(p=>p.id===x.target);
          return '<div class="list-row">'+button('animationPick:'+x.id,(target?target.name:'Object')+' · '+x.effect,null,{pressed:x.id===animPick})+
          button('animationUp:'+x.id,'↑',null,{title:'Move effect earlier'})+button('animationDown:'+x.id,'↓',null,{title:'Move effect later'})+'</div>';
        }).join(''):'<p class="muted small">Select an object, then add an effect.</p>')+
        (a?'<hr>'+field('Effect',select('Effect',effectNames,a.effect,'data-animation="effect"'))+
          field('Start',select('Start',startNames,a.start,'data-animation="start"'))+
          inspectGroup(field('Duration (s)','<input type="number" min=".05" max="5" step=".05" data-animation="duration" value="'+a.duration+'">')+
          field('Delay (s)','<input type="number" min="0" max="10" step=".1" data-animation="delay" value="'+a.delay+'">'))+button('animationDelete','Remove effect'):'')+
        '<hr><h2>Slide transition</h2>'+transitionControls(s);
    }
  };
  root.innerHTML=options+'<div class="inspector-fields">'+draw[active]()+'</div>';
  $$('[data-object-prop]',root).forEach(n=>n.onchange=()=>{
    const key=n.dataset.objectProp,value=n.type==='checkbox'?n.checked:n.type==='number'?bounded(n.value,+n.min,+n.max,o[key]):n.value;
    deckChange(()=>{
      if(key==='w'&&o.type==='image'&&o.lock)o.h*=value/o.w;
      if(key==='h'&&o.type==='image'&&o.lock)o.w*=value/o.h;
      o[key]=key==='opacity'?value/100:value;
    });
  });
  $$('[data-slide-prop]',root).forEach(n=>n.onchange=()=>{
    const key=n.dataset.slideProp,value=n.type==='number'?bounded(n.value,+n.min,+n.max,.5):n.value;
    deckChange(()=>{
      if(key==='theme'){
        const old=themeNow();current.theme=value;const palette=themeNow();
        current.slides.forEach(page=>{if(page.bg===old.bg)page.bg=palette.bg;page.objects.forEach(o=>{if(o.color===old.ink)o.color=palette.ink;if(o.fill===old.soft)o.fill=palette.soft;if(o.fill===old.accent)o.fill=palette.accent;});});
      }else if(key==='ratio')current.ratio=value;
      else s[key]=value;
    },key==='theme'||key==='ratio');
  });
  $$('[data-animation]',root).forEach(n=>n.onchange=()=>{
    const item=s.animations.find(x=>x.id===animPick), key=n.dataset.animation;
    if(item)deckChange(()=>{item[key]=n.type==='number'?bounded(n.value,+n.min,+n.max,item[key]):n.value;});
  });
}
const effectNames=[['appear','Appear'],['fade','Fade in'],['slide-in','Slide in'],['slide-out','Slide out'],['scale','Scale emphasis']];
const startNames=[['click','On click'],['with','With previous'],['after','After previous']];
function transitionControls(s){
  return field('Transition',select('Transition',Object.entries(Office.transitions).map(([key,t])=>[key,t.label]),s.transition,'data-slide-prop="transition"'))+
    field('Duration (s)','<input type="number" data-slide-prop="duration" min=".05" max="5" step=".05" value="'+s.duration+'">');
}
function addObject(o){
  if(!enoughObjects())return;
  deckChange(()=>{slideNow().objects.push(o);selected=new Set([o.id]);inspectorTab='object';if(o.type==='image')deckRibbonTab='Picture';});
}
function editSlidePicture(mode){
  const list=chosen(),o=list[0];
  if(list.length!==1||o.type!=='image')return;
  const number=(key,label,min,max)=>field(label,'<input name="'+key+'" type="number" min="'+min+'" max="'+max+'" step="0.01" value="'+(Math.round(o[key]*100)/100)+'" required>');
  if(mode==='position'){
    dialog('Picture position','<div class="field-row">'+number('x','Horizontal',-3000,3000)+number('y','Vertical',-3000,3000)+'</div>',
      'Apply',data=>deckChange(()=>{o.x=+data.x;o.y=+data.y;}));
    return;
  }
  dialog('Picture size','<div class="field-row">'+number('w','Width',2,1800)+(o.lock?'':number('h','Height',2,1300))+'</div>',
    'Apply',data=>deckChange(()=>{const height=o.lock?o.h*(+data.w/o.w):+data.h;o.w=+data.w;o.h=Math.min(1300,Math.max(2,height));}));
}
function editSlideTable(o){
  const rows=o.rows.length||2, cols=(o.rows[0]||[]).length||2;
  dialog('Edit slide table',field('Rows of comma-separated cells','<textarea name="cells" rows="7" style="width:100%">'+html(o.rows.map(r=>r.join(', ')).join('\n'))+'</textarea>')+
    '<p class="small muted">Use one line per row and commas between cells.</p>','Apply',data=>{
    const contents=data.cells.split('\n').slice(0,20).map(line=>line.split(',').slice(0,12).map(c=>c.trim()));
    if(!contents.length||!contents[0].length){toast('Enter at least one cell.');return false;}
    deckChange(()=>{o.rows=contents;o.h=Math.max(o.h,contents.length*22);o.w=Math.max(o.w,Math.max(cols,contents[0].length)*40);});
  });
}

function timeline(s){
  const groups=[];let end=0,lastStart=0,group=null;
  for(const a of s.animations){
    if(!group||a.start==='click'){group={effects:[],click:a.start==='click',duration:0};groups.push(group);end=0;lastStart=0;}
    const at=(a.start==='after'?end:a.start==='with'?lastStart:0)+a.delay;
    group.effects.push({a,at});end=Math.max(end,at+a.duration);lastStart=at;group.duration=end;
  }
  return groups;
}
function tween(time,fn,done){
  const token=++deckFrame;
  if(motionReduced()||time<=0){fn(1,1);if(done)done();return;}
  const start=performance.now();
  function run(now){
    if(token!==deckFrame)return;
    const ratio=Office.clamp((now-start)/(time*1000),0,1);
    fn(ratio,ratio*ratio*(3-2*ratio));
    if(ratio<1)requestAnimationFrame(run);
    else if(done)done();
  }
  requestAnimationFrame(run);
}
function showNode(o,shift=0,scale=1){return 'translateX('+shift+'px) rotate('+o.rotation+'deg) scale('+scale+')';}
function seedAnimations(root,slide){
  const first=new Map();slide.animations.forEach(a=>{if(!first.has(a.target))first.set(a.target,a);});
  for(const [target,a] of first)if(['appear','fade','slide-in'].includes(a.effect)){
    const node=$('[data-object="'+target+'"]',root);if(node)node.style.opacity='0';
  }
}
function playGroup(group,root,slide,done){
  const tasks=group.effects.map(({a,at})=>({a,at,o:slide.objects.find(x=>x.id===a.target),node:$('[data-object="'+a.target+'"]',root)})).filter(x=>x.o&&x.node);
  const duration=group.duration;
  tween(duration,ratio=>{
    const now=ratio*duration;
    tasks.forEach(({a,at,o,node})=>{
      if(now<at)return;
      const p=Office.clamp((now-at)/a.duration,0,1), t=p*p*(3-2*p);
      if(a.effect==='appear'){node.style.opacity=o.opacity;return;}
      if(a.effect==='fade'){node.style.opacity=t*o.opacity;return;}
      if(a.effect==='slide-in'){node.style.opacity=o.opacity*t;node.style.transform=showNode(o,-90*(1-t));return;}
      if(a.effect==='slide-out'){node.style.opacity=o.opacity*(1-t);node.style.transform=showNode(o,90*t);return;}
      if(a.effect==='scale'){node.style.opacity=o.opacity;node.style.transform=showNode(o,0,1+Math.sin(t*Math.PI)*.20);}
    });
  },done);
}
function drawTransition(wrap,oldSlide,newSlide,scale,done){
  wrap.innerHTML=canvasMarkup(newSlide);
  sizeCanvas(wrap,scale);
  const live=$('.slide',wrap);
  if(!oldSlide||newSlide.transition==='none'||motionReduced()){done(live);return;}
  wrap.insertAdjacentHTML('afterbegin',canvasMarkup(oldSlide));
  sizeCanvas(wrap,scale);
  const old=$('.slide',wrap);
  if(newSlide.transition==='smart'){
    const previous=new Map(oldSlide.objects.map(o=>[o.match,o]));
    const incoming=new Map(newSlide.objects.map(o=>[o.match,o]));
    const compatible=(a,b)=>a&&b&&a.type===b.type&&(b.type!=='image'||a.src===b.src);
    const matchNodes=newSlide.objects.map(o=>[o,previous.get(o.match),$('[data-object="'+o.id+'"]',live)]);
    const oldNodes=oldSlide.objects.map(o=>[o,incoming.get(o.match),$('[data-object="'+o.id+'"]',old)]);
    const oldOverlay=$('.slide',wrap);
    oldOverlay.style.zIndex='2';oldOverlay.style.background='transparent';oldOverlay.style.pointerEvents='none';
    oldNodes.forEach(([o,next,el])=>{if(compatible(o,next))el.style.opacity='0';});
    const mix=(a,b,t)=>a+(b-a)*t;
    tween(newSlide.duration,(_ratio,t)=>{
      matchNodes.forEach(([o,before,el])=>{
        if(compatible(before,o)){
          for(const [p,css] of [['x','left'],['y','top'],['w','width'],['h','height']])el.style[css]=mix(before[p],o[p],t)+'px';
          el.style.opacity=mix(before.opacity,o.opacity,t);el.style.transform='rotate('+mix(before.rotation,o.rotation,t)+'deg)';
        }else el.style.opacity=t*o.opacity;
      });
      oldNodes.forEach(([o,next,el])=>{if(!compatible(o,next))el.style.opacity=(1-t)*o.opacity;});
    },()=>{old.remove();done(live);});
  }else{
    const mode=newSlide.transition;
    const checker=mode==='checker'?live.cloneNode(true):null;
    if(checker){
      checker.style.pointerEvents='none';checker.setAttribute('aria-hidden','true');
      const first='conic-gradient(#000 25%,transparent 0 50%,#000 0 75%,transparent 0)';
      const second='conic-gradient(transparent 25%,#000 0 50%,transparent 0 75%,#000 0)';
      for(const [layer,pattern] of [[live,first],[checker,second]]){
        layer.style.webkitMaskImage=pattern;layer.style.maskImage=pattern;
        layer.style.webkitMaskSize='25% 33.333%';layer.style.maskSize='25% 33.333%';
      }
      wrap.appendChild(checker);
    }
    const scaleTo=(node,x=0,y=0,amount=scale)=>node.style.transform='translate('+x+'px,'+y+'px) scale('+amount+')';
    const clipped=(node,shape)=>{node.style.clipPath=shape;node.style.webkitClipPath=shape;};
    tween(newSlide.duration,(_p,t)=>{
      const w=wrap.clientWidth,h=wrap.clientHeight;
      if(mode==='push'||mode==='push-right'){
        const direction=mode==='push'?1:-1;
        scaleTo(live,(1-t)*w*direction);scaleTo(old,-t*w*direction);
      }else if(mode==='wipe'||mode==='wipe-down'){
        const left=mode==='wipe'?(1-t)*100:0,down=mode==='wipe-down'?(1-t)*100:0;
        clipped(live,'inset(0 '+left+'% '+down+'% 0)');
      }else if(mode==='cover')scaleTo(live,0,(1-t)*h);
      else if(mode==='reveal'){old.style.zIndex='2';scaleTo(old,-t*w);}
      else if(mode==='split')clipped(live,'inset(0 '+(1-t)*50+'% 0 '+(1-t)*50+'%)');
      else if(mode==='zoom'){scaleTo(live,(1-t)*w*.2,(1-t)*h*.2,scale*(.6+t*.4));live.style.opacity=t;}
      else if(checker){live.style.opacity=Office.clamp(t*2,0,1);checker.style.opacity=Office.clamp((t-.5)*2,0,1);}
      else live.style.opacity=t;
    },()=>{
      if(checker){checker.remove();live.style.maskImage='';live.style.webkitMaskImage='';}
      old.remove();
      live.style.opacity='';clipped(live,'');scaleTo(live);done(live);
    });
  }
}
function sizeShow(){
  const wrap=$('#show-canvas');
  if(!wrap)return;
  showState.scale=Math.min(innerWidth/960,innerHeight/deckHeight());sizeCanvas(wrap,showState.scale);
}
function previewSource(index){return current.slides[index-1]||{bg:'#111827',objects:[]};}
function enterShow(index,preview=false){
  if(route!=='deck'||showState)return;
  const root=document.createElement('div');root.className='show';root.id='show';
  root.innerHTML='<div class="slide-wrap" id="show-canvas"></div><div class="show-controls"><div class="actions">'+
    (preview?button('previewAgain','Replay','reset'):button('showBack','Previous')+button('showAdvance','Next')+button('showNotes','Speaker notes')+button('showFullscreen','Full screen'))+'</div>'+
    '<div class="actions"><span id="show-count" style="color:#fff"></span>'+button('exitShow','Exit','close')+'</div></div><aside class="presenter-notes" id="presenter-notes" hidden></aside>';
  document.body.appendChild(root);
  showState={index,preview,scale:1,step:0,groups:[],busy:false,notes:false,full:false,initiator:document.activeElement};
  $('#show-canvas').onclick=e=>{
    const link=e.target.closest('[data-link]');
    if(link){
      const value=link.dataset.link;
      if(value.startsWith('slide:'))showSlide(+value.slice(6)-1);else linked(value);
    }else advanceShow();
  };
  sizeShow();showSlide(index,preview?previewSource(index):null);
  $('[data-action=exitShow]',root).focus();
  if(!preview&&native)run('showFullscreen');
}
function showSlide(index,prior=null){
  if(!showState||index<0||index>=current.slides.length)return;
  deckFrame++;const state=showState,slide=current.slides[index];
  state.index=index;state.step=0;state.busy=true;state.groups=timeline(slide);
  $('#show-count').textContent=(index+1)+' / '+current.slides.length;
  $('#presenter-notes').textContent=slide.notes||'No speaker notes for this slide.';
  drawTransition($('#show-canvas'),prior,slide,state.scale,root=>{
    if(showState!==state)return;state.busy=false;state.root=root;seedAnimations(root,slide);
    if(state.groups[0]&&(!state.groups[0].click||state.preview))advanceShow();
  });
}
function advanceShow(){
  const state=showState;if(!state||state.busy)return;
  const group=state.groups[state.step];
  if(group){
    state.busy=true;state.step++;
    playGroup(group,state.root,current.slides[state.index],()=>{
      if(showState!==state)return;state.busy=false;
      if(state.preview&&state.groups[state.step])advanceShow();
    });
    return;
  }
  if(state.preview)return;
  if(state.index+1<current.slides.length)showSlide(state.index+1,current.slides[state.index]);
  else exitShow();
}
async function toggleShowFull(){
  if(!showState)return;
  const state=showState;
  if(native){
    try{state.full=Boolean(await callNative('fullscreen'));}catch(e){toast(e.message);}
  }else{
    const root=$('#show');
    if(document.fullscreenElement&&document.exitFullscreen)await document.exitFullscreen();
    else if(root.requestFullscreen)await root.requestFullscreen();
  }
}
function exitShow(){
  if(!showState)return;
  const state=showState;showState=null;deckFrame++;$('#show').remove();
  if(native&&state.full)callNative('exitFullscreen').catch(()=>{});
  if(state.initiator&&document.contains(state.initiator))state.initiator.focus();
}
document.addEventListener('keydown',e=>{
  if(showState){
    if(e.key==='Escape'){e.preventDefault();exitShow();}
    else if([' ','ArrowRight','ArrowDown','PageDown'].includes(e.key)&&!(e.key===' '&&e.target.tagName==='BUTTON')){e.preventDefault();advanceShow();}
    else if(['ArrowLeft','ArrowUp','PageUp'].includes(e.key)){e.preventDefault();run('showBack');}
    return;
  }
  if(route!=='deck'||!$('#dialog').hidden||e.target.closest('input,textarea,select,[contenteditable=true]'))return;
  if(e.key==='Delete'||e.key==='Backspace'){if(selected.size){e.preventDefault();run('objectDelete');}}
  if(e.defaultPrevented)return;
  const directions={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
  if(selected.size&&directions[e.key]){
    e.preventDefault();const [dx,dy]=directions[e.key];deckChange(()=>chosen().forEach(o=>{o.x=Office.clamp(o.x+dx*(e.shiftKey?10:1),-3000,3000);o.y=Office.clamp(o.y+dy*(e.shiftKey?10:1),-3000,3000);}));
  }
});
function orderObjects(action){
  if(!selected.size)return;
  const objects=slideNow().objects;
  deckChange(()=>{
    if(action==='forward'||action==='backward'){
      const picked=objects.filter(o=>selected.has(o.id)), other=objects.filter(o=>!selected.has(o.id));
      slideNow().objects=action==='forward'?other.concat(picked):picked.concat(other);
      return;
    }
    const set=chosen();
    if(set.length<2)return;
    const vertical=action==='top'||action==='vspread', axis=vertical?'y':'x';
    const arranged=set.slice().sort((a,b)=>a[axis]-b[axis]);
    if(action==='left'||action==='top')arranged.forEach(o=>o[axis]=arranged[0][axis]);
    if(action==='hspread'||action==='vspread'){
      const min=arranged[0][axis], delta=(arranged[arranged.length-1][axis]-min)/(arranged.length-1);
      arranged.forEach((o,i)=>o[axis]=min+i*delta);
    }
  });
}
function animationMove(id,by){
  const arr=slideNow().animations, ix=arr.findIndex(a=>a.id===id);
  if(ix<0||ix+by<0||ix+by>=arr.length)return;
  deckChange(()=>{const x=arr.splice(ix,1)[0];arr.splice(ix+by,0,x);});
}
Object.assign(commands,{
  deckRibbon:tab=>{deckRibbonTab=tab;updateDeckRibbon();const active=$('.ribbon-tab[aria-pressed=true]');if(active)active.focus();},
  slidePictureSize:()=>editSlidePicture('size'),
  slidePicturePosition:()=>editSlidePicture('position'),
  slidePictureLock:()=>{const o=chosen()[0];if(o&&o.type==='image')deckChange(()=>{o.lock=!o.lock;});},
  deckUndo:()=>historyMove(deckUndo,deckRedo),deckRedo:()=>historyMove(deckRedo,deckUndo),
  tab:name=>{inspectorTab=name;if(name==='effects')deckRibbonTab='Transitions';updateDeckRibbon();},
  pickObject:id=>{selected=new Set([id]);paintSelection();},
  deckSidebar:()=>{keepPrefs(Object.assign({},prefs,{deckSidebar:!prefs.deckSidebar}));renderDeck();},
  deckNotes:()=>{keepPrefs(Object.assign({},prefs,{deckNotes:!prefs.deckNotes}));renderDeck();},
  slideAdd:()=>dialog('Add slide',field('Layout','<select name="layout"><option value="title">Title</option><option value="content" selected>Title and content</option><option value="columns">Two columns</option><option value="blank">Blank</option></select>'),'Add slide',data=>{
    if(current.slides.length>=400){toast('This presentation already contains 400 slides.');return false;}
    deckChange(()=>{const ids=current.slides.map(s=>s.id);current.slides.splice(slideAt+1,0,newSlide(data.layout));remapSlideLinks(ids);slideAt++;selected.clear();animPick='';},true);
  }),
  slideActions:()=>dialog('Slide actions','<div class="actions">'+button('slideDuplicate','Duplicate slide')+button('slideEarlier','Move earlier',null,{disabled:slideAt===0})+
    button('slideLater','Move later',null,{disabled:slideAt>=current.slides.length-1})+button('slideDelete','Delete slide',null,{disabled:current.slides.length<=1})+'</div><div class="actions">'+button('presentFirst','Present from first slide','play')+button('present','Present from current slide','play')+'</div>','Done',()=>true,false),
  slideDuplicate:()=>{
    if(current.slides.length>=400){toast('This presentation already contains 400 slides.');return;}
    deckChange(()=>{const ids=current.slides.map(s=>s.id);current.slides.splice(slideAt+1,0,duplicateSlideData(slideNow()));remapSlideLinks(ids);slideAt++;selected.clear();animPick='';},true);
  },
  slideEarlier:()=>moveSlide(slideAt,slideAt-1),slideLater:()=>moveSlide(slideAt,slideAt+1),
  slideDelete:()=>{
    if(current.slides.length===1){toast('Keep at least one slide in the presentation.');return;}
    deckChange(()=>{const ids=current.slides.map(s=>s.id);current.slides.splice(slideAt,1);remapSlideLinks(ids);slideAt=Math.min(slideAt,current.slides.length-1);selected.clear();animPick='';},true);
  },
  slideText:()=>addObject(createObject('text',{text:'Type your text',color:themeNow().ink})),
  slideShape:()=>dialog('Insert shape',field('Shape','<select name="type"><option value="shape">Rectangle</option><option value="ellipse">Ellipse</option><option value="line">Line</option><option value="arrow">Arrow</option></select>'),'Insert',data=>{
    addObject(createObject(data.type,{fill:themeNow().accent,h:data.type==='line'?3:105}));
  }),
  slideImage:()=>pickImage((src,name,w,h)=>{const scale=Math.min(370/w,300/h,1);addObject(createObject('image',{src,name,w:Math.max(2,w*scale),h:Math.max(2,h*scale)}));}),
  slideBackground:()=>pickImage(src=>deckChange(()=>{slideNow().backgroundImage=src;})),
  clearBackground:()=>deckChange(()=>{slideNow().backgroundImage='';}),
  slideTable:()=>dialog('Insert table','<div class="field-row">'+field('Rows','<input type="number" min="1" max="20" name="rows" value="3" required>')+
    field('Columns','<input type="number" min="1" max="12" name="cols" value="3" required>')+'</div>','Insert',data=>{
    addObject(createObject('table',{w:440,h:150,size:19,rows:Array.from({length:+data.rows},()=>Array.from({length:+data.cols},()=>''))}));
  }),
  slideLink:()=>{
    const o=chosen()[0];if(!o){toast('Select a slide object to link.');return;}
    dialog('Object hyperlink',field('Address or slide number','<input name="link" value="'+html(o.link)+'" placeholder="https://example.com or slide:2">')+
      '<p class="small muted">A link is active during presentation playback. Leave it empty to remove it.</p>','Apply',data=>{
      const link=data.link.trim(), jump=link.match(/^slide:(\d+)$/);
      if(link&&!Office.safeURL(link)&&!(jump&&+jump[1]>=1&&+jump[1]<=current.slides.length)){toast('Enter a valid web address or a slide number in this presentation.');return false;}
      deckChange(()=>{o.link=link;});
    });
  },
  toggleBold:()=>deckChange(()=>chosen().forEach(o=>{o.bold=!o.bold;})),
  toggleItalic:()=>deckChange(()=>chosen().forEach(o=>{o.italic=!o.italic;})),
  objectArrange:()=>dialog('Arrange objects','<div class="actions">'+[['left','Align left'],['top','Align top'],['hspread','Distribute horizontally'],['vspread','Distribute vertically'],['forward','Bring to front'],['backward','Send to back'],['stepForward','Bring forward'],['stepBack','Send backward']].map(([k,l])=>button('arrange:'+k,l)).join('')+'</div>','Done',()=>true,false),
  arrange:action=>{
    if(!['stepForward','stepBack'].includes(action)){orderObjects(action);return;}
    deckChange(()=>{
      const list=slideNow().objects;const direction=action==='stepForward'?1:-1;
      const order=direction===1?list.slice().reverse():list.slice();
      order.filter(o=>selected.has(o.id)).forEach(o=>{const at=list.indexOf(o),to=at+direction;if(list[to]&&!selected.has(list[to].id)){list[at]=list[to];list[to]=o;}});
    });
  },
  group:()=>{if(selected.size<2)return;const group=Office.uid();deckChange(()=>chosen().forEach(o=>{o.group=group;}));},
  ungroup:()=>{const groups=new Set(chosen().map(o=>o.group).filter(Boolean));deckChange(()=>slideNow().objects.forEach(o=>{if(groups.has(o.group))o.group='';}));},
  objectDuplicate:()=>{
    const set=chosen();if(!set.length||slideNow().objects.length+set.length>500)return;
    deckChange(()=>{const copies=set.map(o=>Object.assign({},JSON.parse(JSON.stringify(o)),{id:Office.uid(),match:Office.uid(),group:'',x:o.x+18,y:o.y+18}));slideNow().objects.push(...copies);selected=new Set(copies.map(o=>o.id));});
  },
  objectDelete:()=>{if(!selected.size)return;deckChange(()=>{slideNow().objects=slideNow().objects.filter(o=>!selected.has(o.id));slideNow().animations=slideNow().animations.filter(a=>!selected.has(a.target));selected.clear();animPick='';});},
  animationAdd:()=>{
    const target=chosen()[0];if(!target){toast('Select an object first.');return;}
    if(slideNow().animations.length>=300){toast('This slide already has 300 effects.');return;}
    deckChange(()=>{animPick=Office.uid();slideNow().animations.push({id:animPick,target:target.id,effect:'fade',duration:.45,delay:0,start:'click'});inspectorTab='effects';});
  },
  animationPick:id=>{animPick=id;renderInspector();},
  animationUp:id=>animationMove(id,-1),animationDown:id=>animationMove(id,1),
  animationDelete:()=>deckChange(()=>{slideNow().animations=slideNow().animations.filter(a=>a.id!==animPick);animPick='';}),
  previewEffect:()=>enterShow(slideAt,true),
  previewAgain:()=>{if(showState&&showState.preview)showSlide(showState.index,previewSource(showState.index));},
  present:()=>enterShow(slideAt),
  presentFirst:()=>enterShow(0),
  showAdvance:advanceShow,showBack:()=>{if(showState&&showState.index>0)showSlide(showState.index-1);},
  showNotes:()=>{if(showState){showState.notes=!showState.notes;$('#presenter-notes').hidden=!showState.notes;}},
  showFullscreen:()=>toggleShowFull().catch(e=>toast(e.message)),exitShow
});

function drawImageURL(src){
  return new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(Error('A slide image could not be rendered.'));image.src=src;});
}
function imageRect(context,image,x,y,w,h,cover){
  const scale=cover?Math.max(w/image.width,h/image.height):Math.min(w/image.width,h/image.height);
  const sw=image.width*scale,sh=image.height*scale;
  context.drawImage(image,x+(w-sw)/2,y+(h-sh)/2,sw,sh);
}
function canvasText(ctx,text,width,height,lineHeight,align){
  const lines=[];
  for(const para of String(text||'').split('\n')){
    let line='';
    for(const word of para.split(/\s+/)){
      const next=(line?line+' ':'')+word;
      if(line&&ctx.measureText(next).width>width){lines.push(line);line=word;}
      else line=next;
    }
    lines.push(line);
  }
  ctx.textAlign=align==='center'?'center':align==='right'?'right':'left';
  ctx.textBaseline='top';
  const x=ctx.textAlign==='center'?width/2:ctx.textAlign==='right'?width:0;
  lines.slice(0,Math.max(1,Math.floor(height/lineHeight)+1)).forEach((line,i)=>ctx.fillText(line,x,i*lineHeight,width));
}
async function rasterSlide(s,height,cache){
  const canvas=document.createElement('canvas');canvas.width=1440;canvas.height=height*1.5;
  const ctx=canvas.getContext('2d');ctx.scale(1.5,1.5);
  const image=src=>{if(!cache.has(src))cache.set(src,drawImageURL(src));return cache.get(src);};
  ctx.fillStyle=s.bg;ctx.fillRect(0,0,960,height);
  if(s.backgroundImage)imageRect(ctx,await image(s.backgroundImage),0,0,960,height,true);
  for(const o of s.objects){
    ctx.save();ctx.translate(o.x+o.w/2,o.y+o.h/2);ctx.rotate(o.rotation*Math.PI/180);ctx.translate(-o.w/2,-o.h/2);ctx.globalAlpha=o.opacity;
    if(o.type==='image'&&o.src){const source=await image(o.src);if(o.lock)imageRect(ctx,source,0,0,o.w,o.h,false);else ctx.drawImage(source,0,0,o.w,o.h);}
    else {
      if(o.fill){
        ctx.fillStyle=o.fill;
        if(o.type==='ellipse'){ctx.beginPath();ctx.ellipse(o.w/2,o.h/2,o.w/2,o.h/2,0,0,Math.PI*2);ctx.fill();}
        else if(o.type==='arrow'){
          ctx.beginPath();[[0,.25],[.65,.25],[.65,0],[1,.5],[.65,1],[.65,.75],[0,.75]].forEach(([x,y],i)=>i?ctx.lineTo(x*o.w,y*o.h):ctx.moveTo(x*o.w,y*o.h));ctx.closePath();ctx.fill();
        }else ctx.fillRect(0,0,o.w,Math.max(o.type==='line'?3:0,o.h));
      }
      ctx.font=(o.italic?'italic ':'')+(o.bold?'bold ':'')+o.size+'px "'+o.font+'"';ctx.fillStyle=o.color;
      if(o.type==='table'&&o.rows.length){
        const columns=Math.max(1,...o.rows.map(r=>r.length)), cw=o.w/columns,ch=o.h/o.rows.length;
        ctx.strokeStyle='#8e93ad';ctx.lineWidth=1;
        o.rows.forEach((row,j)=>row.forEach((cell,i)=>{
          ctx.strokeRect(i*cw,j*ch,cw,ch);ctx.save();ctx.translate(i*cw+4,j*ch+4);canvasText(ctx,cell,cw-8,ch-8,o.size*1.12,o.align);ctx.restore();
        }));
      }else if(o.text)canvasText(ctx,o.text,o.w,o.h,o.size*1.14,o.align);
    }
    ctx.restore();
  }
  return canvas.toDataURL('image/jpeg',0.94).split(',')[1];
}
async function deckPrint(exportPDF){
  if(!native){toast('Slide PDF export and printing use the macOS app.');return;}
  const project=snapshot(),height=deckHeight(),job=Office.uid(),cache=new Map();
  const filename=suggested('pdf');
  toast('Rendering '+project.slides.length+' slides…');
  try{
    await callNative('slidesBegin',{job,width:720,height:height*.75});
    for(const slide of project.slides){
      const bytes=await rasterSlide(slide,height,cache);
      await callNative('slidesPage',{job,bytes});
    }
    await callNative('slidesFinish',{job,exportPDF,name:filename,location:prefs.location});
  }catch(e){await callNative('slidesAbort',{job}).catch(()=>{});toast('Slide PDF failed. '+e.message);}
}
window.addEventListener('resize',fitDeck);
