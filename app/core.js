/* Shared window routing, settings, project persistence and native bridge. */
'use strict';
const $ = (s, n=document) => n.querySelector(s);
const $$ = (s, n=document) => Array.from(n.querySelectorAll(s));
const html = v => String(v == null ? '' : v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const paths = {
  logo:'<path d="M4 6.5 11.9 3 20 6.5l-8.1 3.6zM4 11.5l7.9 3.6 8.1-3.6M4 16.5l7.9 3.6 8.1-3.6"/>',
  doc:'<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6"/>',
  deck:'<rect x="3" y="5" width="18" height="13" rx="2"/><path d="M9 21h6M10 9l5 2.5-5 2.5z"/>',
  pdf:'<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 16c3-1 5-6 3-6s0 6 3 6c3 0-4-2-6 0z"/>',
  open:'<path d="M3 7h7l2 2h8v10H3zM3 7V5h7l2 2h6v2"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="m9 3-.5 2.5L6 7l-2.5-.6-1.5 2.7L4 11v2l-2 1.9 1.5 2.7L6 17l2.5 1.5L9 21h6l.5-2.5L18 17l2.5.6 1.5-2.7L20 13v-2l2-1.9-1.5-2.7L18 7l-2.5-1.5L15 3z"/>',
  home:'<path d="m3 11 9-8 9 8M5 10v10h5v-6h4v6h5V10"/>',
  save:'<path d="M4 4h13l3 3v13H4zM8 4v6h8V4M8 20v-6h8v6"/>',
  plus:'<path d="M5 12h14m-7-7v14"/>',
  undo:'<path d="M9 5 4 10l5 5M4 10h10a5 5 0 0 1 0 10"/>',
  redo:'<path d="m15 5 5 5-5 5m5-5H10a5 5 0 0 0 0 10"/>',
  link:'<path d="m10 14 4-4m-7 7-1 1a4 4 0 0 1-5-5l4-4a4 4 0 0 1 6 0m2 6a4 4 0 0 0 6 0l4-4a4 4 0 0 0-5-5l-1 1" transform="translate(2 0) scale(.85)"/>',
  image:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="9" r="1.6"/><path d="m4 17 5-4 4 3 4-6 4 5"/>',
  table:'<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M3 10h18M3 14.5h18M9 10v9m6-9v9"/>',
  panel:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 4v16m8-16v16"/>',
  play:'<path d="m8 4 12 8-12 8z"/>',
  star:'<path d="m12 3 2.8 5.8 6.4.9-4.6 4.5 1.1 6.3-5.7-3-5.7 3 1.1-6.3-4.6-4.5 6.4-.9z"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  focus:'<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
  search:'<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/>',
  menu:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  check:'<path d="m4 12 5 5L20 6"/>',
  write:'<path d="m4 20 4-.4 11-11-3.6-3.6-11 11zm9.8-13.4 3.6 3.6M11 20h9"/>',
  text:'<path d="M4 6V4h16v2m-8-2v16m-4 0h8"/>',
  layout:'<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 8h8m-8 4h8m-8 4h5"/>',
  frame:'<rect x="5" y="5" width="14" height="14" rx="2"/><path d="M2 8V2h6m8 0h6v6M2 16v6h6m14-6v6h-6"/>',
  move:'<path d="M12 3v18M3 12h18M9 6l3-3 3 3m-6 12 3 3 3-3M6 9l-3 3 3 3m12-6 3 3-3 3"/>',
  up:'<path d="M12 20V4M7 9l5-5 5 5"/>',
  down:'<path d="M12 4v16m-5-5 5 5 5-5"/>',
  left:'<path d="M20 12H4m5-5-5 5 5 5"/>',
  right:'<path d="M4 12h16m-5-5 5 5-5 5"/>',
  layers:'<path d="m3 8 9-5 9 5-9 5-9-5Zm0 4 9 5 9-5M3 16l9 5 9-5"/>',
  trash:'<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7"/>',
  copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H4v13h4"/>',
  printer:'<path d="M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zm12-2h.1"/>',
  export:'<path d="M13 3h6v6m0-6-9 9m-1-7H4v15h15v-5"/>',
  bold:'<path d="M8 12h5a4 4 0 0 1 0 8H8V4h5a4 4 0 0 1 0 8"/>',
  italic:'<path d="M11 4h8m-5 0-4 16m-5 0h8"/>',
  underline:'<path d="M6 4v8a6 6 0 0 0 12 0V4M4 21h16"/>',
  strike:'<path d="M6 17c1 3 11 4 12-1 1-6-12-3-11-9 1-4 9-4 11-1M3 12h18"/>',
  bullets:'<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  numbers:'<path d="M10 7h10m-10 10h10M4 4h1v6m-1 0h3m-3 4a2 2 0 1 1 2 3l-2 2v1h3"/>',
  notes:'<path d="M4 4h16v12H9l-5 4zM8 8h8m-8 4h6"/>',
  shape:'<circle cx="15" cy="9" r="5"/><rect x="4" y="9" width="10" height="10" rx="1"/>',
  magic:'<path d="m4 20 11-11 3 3L7 23m1-10 3 3M18 2v4m-2-2h4M8 3v4m-2-2h4M20 13v4m-2-2h4"/>',
  eye:'<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  reset:'<path d="M5 9a8 8 0 1 1 0 7m0-12v5h5"/>',
  keyboard:'<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M6 10h.1m4 0h.1m4 0h.1m4 0h.1M7 14h10"/>',
  palette:'<path d="M12 3a9 9 0 1 0 0 18c2 0 3-2 1-3s0-3 2-3h2c6 0 5-12-5-12Z M7 9h.1M10 6h.1M15 7h.1M18 10h.1"/>',
  zoomOut:'<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5M7 10h6"/>',
  zoomIn:'<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5M7 10h6m-3-3v6"/>',
  paragraph:'<path d="M14 3H9a5 5 0 0 0 0 10h2m0-10v18m4-18v18m0-18h4"/>'
};
const icon = name => '<span class="icon" aria-hidden="true"><svg viewBox="0 0 24 24">'+(paths[name]||'')+'</svg></span>';
const brand = () => '<div class="brand"><img class="brand-mark" src="stillroom-mark.png" alt="">Stillroom</div>';
const actionIcons={
  resume:'right',openReader:'pdf',chooseLook:'palette',readerEdit:'write',switchFile:'doc',closeFile:'close',fileActions:'menu',saveAs:'save',backup:'save',duplicate:'copy',exportOffice:'export',exportPDF:'pdf',print:'printer',
  docLayout:'layout',docMore:'text',paragraph:'paragraph',fitDoc:'frame',docPictureTab:'image',docImageSize:'frame',docImagePosition:'move',
  docImageBefore:'up',docImageAfter:'down',docImageRemove:'trash',docImageChoose:'image',symbol:'text',docPageBreak:'layout',plainPaste:'copy',
  'doc:bold':'bold','doc:italic':'italic','doc:underline':'underline','doc:strikeThrough':'strike','doc:insertUnorderedList':'bullets','doc:insertOrderedList':'numbers',
  slideActions:'layout',slideText:'text',slideShape:'shape',slideTable:'table',slideLink:'link',slideDuplicate:'copy',slideEarlier:'up',slideLater:'down',slideDelete:'trash',
  objectArrange:'layers',objectDuplicate:'copy',objectDelete:'trash',clearBackground:'trash',slidePicturePosition:'move',slidePictureSize:'frame',
  deckNotes:'notes',deckInspector:'panel',previewEffect:'eye',toggleBold:'bold',toggleItalic:'italic',animationAdd:'plus',animationDelete:'trash',
  group:'layers',ungroup:'shape',animationUp:'up',animationDown:'down',animationPick:'magic',pickObject:'shape',
  showAdvance:'right',showBack:'left',showNotes:'notes',showFullscreen:'focus',exitShow:'close',presentFirst:'play',
  pdfPrev:'left',pdfNext:'right',pdfFit:'frame',pdfWidth:'frame',pdfIn:'zoomIn',pdfOut:'zoomOut',pdfFind:'search',pdfThumbs:'panel',pdfCopy:'save',
  backSettings:'check',resetAll:'reset',resetSection:'reset',layout:'layout',savePreset:'save',exportPreset:'export',importPreset:'open',usePreset:'check',jumpHeading:'paragraph',
  'section:Appearance':'palette','section:Workspace':'panel','section:Editing':'write','section:Documents':'doc','section:Presentations':'deck','section:About':'logo','section:Files':'open','section:Shortcuts':'keyboard','section:Performance':'magic',
  'section:Accessibility':'eye','section:Presets':'star','tab:object':'shape','tab:slide':'deck','tab:effects':'magic',arrange:'layers',tableChange:'table'
};
const actionIcon=action=>actionIcons[action]||actionIcons[action.split(':')[0]]||'menu';
const button = (action, label, glyph, options={}) => {
  const title=options.title||label;
  return '<button type="button" data-action="'+html(action)+'"'+
    (options.className?' class="'+html(options.className)+'"':'')+
    (options.pressed!==undefined?' aria-pressed="'+options.pressed+'"':'')+
    (options.disabled?' disabled':'')+
    (options.iconOnly?' aria-label="'+html(title)+'"':'')+
    (options.title||options.iconOnly?' title="'+html(title)+'"':'')+
    '>'+icon(glyph||actionIcon(action))+(options.iconOnly?'':html(label))+'</button>';
};
const toolGroup=(name,tools)=>'<div class="ribbon-group"><div class="ribbon-tools">'+tools+'</div><span class="ribbon-caption">'+html(name)+'</span></div>';
function ribbon(kind,tabs,active){
  const currentTab=tabs.find(tab=>tab.name===active)||tabs[0];
  return '<div class="ribbon-tabs" role="group" aria-label="'+(kind==='doc'?'Document':'Presentation')+' tabs">'+tabs.map(t=>
    button(kind+'Ribbon:'+t.name,t.name,t.icon,{className:'ribbon-tab'+(t.context?' contextual':''),pressed:t===currentTab})).join('')+
    '</div><div class="toolbar ribbon-body" aria-label="'+html(currentTab.name)+' tools">'+currentTab.tools+'</div>';
}
const select = (label, values, current, data) => '<select aria-label="'+html(label)+'" '+data+'>'+values.map(value=>{
  const [v,text]=Array.isArray(value)?value:[value,value];return '<option value="'+html(v)+'"'+(String(v)===String(current)?' selected':'')+'>'+html(text)+'</option>';
}).join('')+'</select>';
const field = (label, control, inline=false) => '<label class="field'+(inline?' inline':'')+'"><span>'+html(label)+'</span>'+control+'</label>';
const fonts=['Georgia','Helvetica','Arial','Times New Roman','Verdana','Menlo','Courier New','Palatino'];
const fontChoice = font => typeof font==='string'&&/^[a-z0-9 ._-]{1,70}$/i.test(font)?font:'Arial';
const hex = (v,fallback) => /^#[0-9a-f]{6}$/i.test(v||'')?v:fallback;
const bounded = (v,min,max,fallback) => Number.isFinite(+v)&&v!==''&&v!==null&&v!==undefined ? Office.clamp(+v,min,max):fallback;
const choice = (v,values,fallback) => values.includes(v)?v:fallback;
const defaultPrefs=Object.freeze({
  appearance:'system',look:'flat',blueGrid:true,docDock:'top',deckDock:'top',palette:'Lagoon',accent:'',colorA:'',colorB:'',gradient:true,intensity:72,textSize:15,density:'comfortable',effects:'auto',contrast:'auto',motion:'system',
  docOutline:false,deckSidebar:true,deckInspector:true,deckNotes:true,docOrder:'History,Type,Style,Insert,Layout',deckOrder:'Slides,Insert,Playback,Workspace',docHidden:[],deckHidden:[],
  font:'Georgia',fontSize:12,paragraph:'p',paper:'A4',orientation:'portrait',margins:0.8,ratio:'16:9',theme:'Ink & Iris',zoom:90,fit:false,spell:'en',autosave:true,interval:5,location:'Documents',
  shortcuts:{save:'s',open:'o',home:'shift+h',focus:'shift+f',present:'option+p',settings:','},presets:{}
});
const paletteNames=['Lagoon','Orchid','Coast','Custom'];
const themes=['Ink & Iris','Paper & Pine','Sand & Ink','Midnight'];
const shortcutLabels={save:'Save',open:'Open',home:'Home',focus:'Focus mode',present:'Present',settings:'Settings'};
function safeRead(key,fallback) {try {const value=localStorage.getItem(key);return value?JSON.parse(value):fallback;} catch {return fallback;}}
function safeWrite(key,value) {try {localStorage.setItem(key,JSON.stringify(value));return true;} catch {return false;}}
function shortcut(value) {
  const s=String(value||'').trim().toLowerCase();
  return /^(?:(?:shift\+|option\+|shift\+option\+))?[a-z0-9,]$/.test(s)?s:'';
}
function preferences(raw) {
  raw=raw&&typeof raw==='object'?raw:{};
  const p=JSON.parse(JSON.stringify(defaultPrefs));
  const options={appearance:['system','light','dark'],look:['flat','paper','blueprint'],docDock:['top','left','right'],deckDock:['top','left','right'],palette:paletteNames,density:['comfortable','compact'],effects:['auto','low'],contrast:['auto','high'],motion:['system','reduce'],font:fonts,paragraph:['p','h1','h2'],paper:['A4','Letter','Legal'],orientation:['portrait','landscape'],ratio:['16:9','4:3'],theme:themes,spell:['en','en-GB','de','fr','es','off'],location:['Documents','Desktop','Downloads','Last folder']};
  Object.keys(options).forEach(k=>p[k]=choice(raw[k],options[k],p[k]));
  ['blueGrid','gradient','docOutline','deckSidebar','deckInspector','deckNotes','fit','autosave'].forEach(k=>{if(typeof raw[k]==='boolean')p[k]=raw[k];});
  ['accent','colorA','colorB'].forEach(k=>p[k]=hex(raw[k],''));
  const nums={intensity:[0,100],textSize:[13,21],fontSize:[8,32],margins:[0.3,2],zoom:[35,160],interval:[2,50]};
  Object.keys(nums).forEach(k=>p[k]=bounded(raw[k],...nums[k],p[k]));
  for (const k of ['docOrder','deckOrder']) {
    const list=String(raw[k]||'').split(',').map(v=>v.trim());
    const seen=new Set(); p[k]=list.concat(p[k].split(',')).filter(x=>p[k].split(',').includes(x)&&!seen.has(x)&&seen.add(x)).join(',');
  }
  for(const k of ['doc','deck']){
    const groups=p[k+'Order'].split(',');
    const hidden=Array.isArray(raw[k+'Hidden'])?raw[k+'Hidden'].filter(v=>groups.includes(v)):[];
    p[k+'Hidden']=groups.every(g=>hidden.includes(g))?[]:hidden;
  }
  const keys=Object.assign({},p.shortcuts);
  Object.keys(keys).forEach(k=>{
    const proposed=shortcut(raw.shortcuts && raw.shortcuts[k]);
    if (proposed && !['q','w','m','h','tab','z','a','c','v','x','p','f','n'].includes(proposed)) keys[k]=proposed;
  });
  if (new Set(Object.values(keys)).size===Object.keys(keys).length) p.shortcuts=keys;
  if (raw.presets && typeof raw.presets==='object') Object.keys(raw.presets).slice(0,24).forEach(k=>{
    if (/^[\w .-]{1,40}$/.test(k)&&k!=='__proto__'&&raw.presets[k]&&typeof raw.presets[k]==='object') p.presets[k]=Object.assign({},raw.presets[k],{presets:{}});
  });
  return p;
}
let prefs=preferences(safeRead('stillroom.prefs',safeRead('stillroom.prefs.backup',{})));
let recents=safeRead('stillroom.recent',[]);
if (!Array.isArray(recents)) recents=[];
recents=recents.filter(r=>r&&typeof r.path==='string'&&typeof r.name==='string').slice(0,40);
let current=null, dirty=false, saving=false, revision=0, route='home', focusMode=false, uiBack='home';
let zoom=90, zoomFit=false;
const commands=Object.create(null), native=Boolean(window.webkit&&window.webkit.messageHandlers&&window.webkit.messageHandlers.stillroom);
const bridgeWait=new Map();
function callNative(method, data={}) {
  if (!native) return Promise.reject(Error('This action requires the macOS app.'));
  const id=Office.uid();
  return new Promise((resolve,reject)=>{
    bridgeWait.set(id,{resolve,reject});
    window.webkit.messageHandlers.stillroom.postMessage({id,method,data});
  });
}
window.nativeResult=(id,result,error)=>{
  const done=bridgeWait.get(id);
  if (done) {bridgeWait.delete(id);if(error)done.reject(Error(error));else done.resolve(result);}
};
function motionReduced() {return prefs.motion==='reduce'||matchMedia('(prefers-reduced-motion: reduce)').matches;}
function applyPrefs() {
  const root=document.documentElement, css=root.style;
  if(prefs.appearance==='system')delete root.dataset.mode;else root.dataset.mode=prefs.appearance;
  root.dataset.look=prefs.look;root.dataset.grid=prefs.blueGrid?'yes':'no';root.dataset.density=prefs.density;root.dataset.effects=prefs.effects;root.dataset.contrast=prefs.contrast;
  css.setProperty('--ui',prefs.textSize+'px');css.setProperty('--gradient',prefs.gradient?prefs.intensity/100:0);
  const dark=prefs.appearance==='dark'||(prefs.appearance==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);
  const palette=({Lagoon:[],Orchid:dark?['#56426e','#613e56']:['#e7d8ff','#f6dce8'],Coast:dark?['#293b66','#23565c']:['#c9dff9','#d3f4ed'],Custom:[prefs.colorA,prefs.colorB]})[prefs.palette];
  [['--accent',prefs.accent],['--p1',palette[0]],['--p2',palette[1]]].forEach(([key,v])=>v?css.setProperty(key,v):css.removeProperty(key));
  if (native) callNative('appearance',{value:prefs.appearance}).catch(()=>{});
}
function keepPrefs(next) {
  safeWrite('stillroom.prefs.backup',prefs);
  prefs=preferences(next);safeWrite('stillroom.prefs',prefs);applyPrefs();
}
let toastTimer;
function toast(message) {
  const node=$('#toast'); node.hidden=false;node.textContent=message;clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>{node.hidden=true;},6500);
}
let dismissDialog;
function dialog(title, content, action='Apply', callback=()=>true, allowCancel=true, alternative) {
  const layer=$('#dialog'), prev=document.activeElement;
  const modalPDF=route==='pdf'&&pdfVisible;
  if(modalPDF)callNative('pdfHide').catch(()=>{});
  layer.innerHTML='<form class="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><h2 id="dialog-title">'+html(title)+'</h2>'+content+
    '<div class="actions">'+(allowCancel?'<button type="button" data-dialog-close>'+icon('close')+'Cancel</button>':'')+(alternative&&alternative.run?'<button type="button" data-dialog-alt>'+icon(alternative.icon||'trash')+html(alternative.label)+'</button>':'')+
    '<button class="primary" type="submit">'+icon(action==='Save'?'save':'check')+html(action)+'</button></div></form>';
  const form=$('form',layer);layer.hidden=false;
  function close() {
    if(!document.contains(form))return;
    layer.hidden=true;layer.innerHTML='';dismissDialog=null;
    if(modalPDF&&route==='pdf')callNative('pdfShow').catch(()=>{});
    if(prev&&document.contains(prev))prev.focus();
  }
  document.activeElement.blur();
  ($('input:not([type=checkbox]),select,textarea',layer)||$('button[type=submit]',layer)).focus();
  dismissDialog=close;
  const cancel=$('[data-dialog-close]',layer);const cancelAction=()=>{close();if(alternative&&alternative.cancel)alternative.cancel();};
  if(cancel)cancel.onclick=cancelAction;
  const alt=$('[data-dialog-alt]',layer);if(alt)alt.onclick=async()=>{close();await alternative.run();};
  form.onkeydown=e=>{
    if(e.key==='Escape'&&allowCancel){e.preventDefault();e.stopPropagation();cancelAction();}
    if(e.key==='Tab'){
      const order=$$('button,input,select,textarea',form).filter(n=>!n.disabled);const first=order[0],last=order[order.length-1];
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
      if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
    }
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    const result=await callback(Object.fromEntries(new FormData(form)));
    if(result!==false && document.contains(form))close();
  };
  return close;
}
function appMarkup(markup) {$('#app').innerHTML=markup;syncNativePDF();}
const safeAttr=new Set(['width','height','alt','colspan','rowspan','lang']);
const allowedTags=new Set(['P','DIV','SPAN','B','STRONG','EM','I','U','S','DEL','STRIKE','SUP','SUB','H1','H2','H3','H4','H5','H6','BR','A','IMG','OL','UL','LI','TABLE','TBODY','THEAD','TFOOT','TR','TH','TD','BLOCKQUOTE','PRE','FONT']);
const styleProps=['font-family','font-size','font-weight','font-style','color','background-color','text-decoration','vertical-align','text-align','line-height','margin-left','margin-right','margin-top','margin-bottom','width','height','float'];
function safeImage(src) {return /^data:image\/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/=]+$/i.test(String(src||''))?src:'';}
function safeMarkup(value) {
  const source=new DOMParser().parseFromString('<body>'+String(value||'')+'</body>','text/html');
  const output=document.createElement('div');
  function clone(n, parent) {
    if(n.nodeType===3){parent.appendChild(document.createTextNode(n.data));return;}
    if(n.nodeType!==1||['SCRIPT','STYLE','IFRAME','OBJECT','FORM','META','LINK','SVG','NOSCRIPT'].includes(n.tagName))return;
    if(!allowedTags.has(n.tagName)){Array.from(n.childNodes).forEach(c=>clone(c,parent));return;}
    if(n.tagName==='IMG'&&!safeImage(n.getAttribute('src')))return;
    const copy=document.createElement(n.tagName);
    for(const a of Array.from(n.attributes))if(safeAttr.has(a.name))copy.setAttribute(a.name,a.value.slice(0,140));
    if(n.tagName==='A'&&Office.safeURL(n.getAttribute('href')))copy.setAttribute('href',n.getAttribute('href'));
    if(n.tagName==='IMG'){copy.src=n.getAttribute('src');copy.alt=n.alt||'Inserted image';if(n.dataset.height)copy.dataset.height=bounded(n.dataset.height,1,4000,160);}
    if(n.tagName==='BR'&&n.classList.contains('page-break'))copy.className='page-break';
    if(n.tagName==='FONT')for(const k of ['color','face','size'])if(n.hasAttribute(k))copy.setAttribute(k,n.getAttribute(k).slice(0,80));
    styleProps.forEach(key=>{
      const val=n.style.getPropertyValue(key);
      if(val&&!/url|expression|var\(|[{}]/i.test(val))copy.style.setProperty(key,val);
    });
    parent.appendChild(copy);Array.from(n.childNodes).forEach(c=>clone(c,copy));
  }
  Array.from(source.body.childNodes).forEach(n=>clone(n,output));
  return output.innerHTML;
}
function validProject(input) {
  if(!input||typeof input!=='object'||!['doc','deck'].includes(input.kind))throw Error('This file is missing a valid Stillroom project.');
  if(input.version!==undefined&&input.version!==1)throw Error('This project version requires a newer Stillroom release.');
  const base={kind:input.kind,version:1,title:String(input.title||'').slice(0,180)};
  if(input.kind==='doc')return Object.assign(base,{
    html:safeMarkup(input.html),paper:choice(input.paper,['A4','Letter','Legal'],'A4'),orientation:choice(input.orientation,['portrait','landscape'],'portrait'),
    margins:bounded(input.margins,0.3,2,0.8),font:fontChoice(input.font||'Georgia'),fontSize:bounded(input.fontSize,8,64,12),header:String(input.header||'').slice(0,300),footer:String(input.footer||'').slice(0,300),numbers:Boolean(input.numbers)
  });
  if(!Array.isArray(input.slides)||!input.slides.length||input.slides.length>400)throw Error('The presentation must contain 1 to 400 slides.');
  const ids=new Set();
  const key=value=>typeof value==='string'&&/^[\w-]{1,80}$/.test(value)?value:Office.uid();
  const unique=value=>{const candidate=key(value);const result=ids.has(candidate)?Office.uid():candidate;ids.add(result);return result;};
  const slides=input.slides.map(s=>{
    if(!s||!Array.isArray(s.objects)||s.objects.length>500)throw Error('A slide contains too many objects or is damaged.');
    const objects=s.objects.map(o=>{
      if(!o)throw Error('This presentation contains a damaged object.');
      return {
        id:unique(o.id),match:key(o.match),group:o.group?key(o.group):'',type:choice(o.type,['shape','text','ellipse','image','line','arrow','table'],'shape'),name:String(o.name||o.type||'Object').slice(0,100),
        x:bounded(o.x,-3000,3000,0),y:bounded(o.y,-3000,3000,0),w:bounded(o.w,2,2400,200),h:bounded(o.h,2,2400,80),
        rotation:bounded(o.rotation,-360,360,0),opacity:bounded(o.opacity,0,1,1),fill:hex(o.fill,''),color:hex(o.color,'#1c2342'),font:fontChoice(o.font),
        size:bounded(o.size,8,130,32),text:String(o.text||'').slice(0,12000),src:safeImage(o.src),lock:o.lock!==false,bold:Boolean(o.bold),italic:Boolean(o.italic),align:choice(o.align,['left','center','right','justify'],'left'),
        link:Office.safeURL(o.link)||(/^slide:\d{1,3}$/.test(o.link||'')?o.link:''),rows:Array.isArray(o.rows)?o.rows.slice(0,20).map(r=>Array.isArray(r)?r.slice(0,12).map(c=>String(c).slice(0,1000)):[]):[]
      };
    });
    const objectsById=new Set(objects.map(o=>o.id));
    const animations=Array.isArray(s.animations)?s.animations.slice(0,300).filter(a=>a&&objectsById.has(a.target)).map(a=>({
      id:unique(a.id),target:a.target,effect:choice(a.effect,['appear','fade','slide-in','slide-out','scale'],'fade'),start:choice(a.start,['click','with','after'],'click'),duration:bounded(a.duration,0.05,5,0.45),delay:bounded(a.delay,0,10,0)
    })):[];
    return {id:unique(s.id),bg:hex(s.bg,'#ffffff'),backgroundImage:safeImage(s.backgroundImage),notes:String(s.notes||'').slice(0,12000),
      transition:choice(s.transition,Object.keys(Office.transitions),'none'),duration:bounded(s.duration,0.05,5,0.45),objects,animations};
  });
  return Object.assign(base,{ratio:choice(input.ratio,['16:9','4:3'],'16:9'),theme:choice(input.theme,themes,themes[0]),slides});
}
function snapshot(){return fileSnapshot(current);}
function statusText(){return statusFor(activeSession);}
let lastNativeDirty;
function setStatus(){
  const node=$('#save-state');
  if(node)node.textContent=statusText();
  refreshWorkspaceTabs();
  rememberUpdateWorkspace();
  const needsSave=workspaceEdited();
  if(native&&needsSave!==lastNativeDirty){
    lastNativeDirty=needsSave;
    callNative('documentEdited',{value:needsSave}).catch(()=>{lastNativeDirty=undefined;});
  }
}
function edited(){editSession();}
const basename=path=>String(path||'').split(/[\\/]/).pop();
const bare=path=>basename(path).replace(/\.[^.]+$/,'');
function addRecent(path,kind,name){
  if(!path)return;
  const older=recents.find(r=>r.path===path);
  recents=[{path,kind,name:name||basename(path),date:Date.now(),pinned:Boolean(older&&older.pinned)}].concat(recents.filter(r=>r.path!==path)).slice(0,40);
  safeWrite('stillroom.recent',recents);
}
function binaryBase64(bytes) {return Office.toData(bytes,'application/octet-stream').split(',')[1];}
function unbase64(value) {return Uint8Array.from(atob(value),c=>c.charCodeAt(0));}
function browserDownload(bytes,name,type) {
  const url=URL.createObjectURL(new Blob([bytes],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
}
function suggested(extension){return (String(current&&current.title||'Untitled').replace(/[/:\\]/g,'-').trim()||'Untitled')+'.'+extension;}
async function saveBytes(bytes,name,path,format) {
  if(!native){browserDownload(bytes,name,'application/octet-stream');return '';}
  return callNative('save',{bytes:binaryBase64(bytes),name,path:path||'',format,location:prefs.location});
}
function startProject(project,path='',source='',restore=false){
  return addSession(project,{path:path||source,title:path||source?bare(path||source):undefined,dirty:restore});
}
function openPayload(payload){return openOfficePayload(payload);}
function readFile(file){
  return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(new Uint8Array(reader.result));reader.onerror=()=>reject(reader.error);reader.readAsArrayBuffer(file);});
}
async function pickImage(callback) {
  const chooser=native?null:$('#files');
  try{
    let bytes,name;
    if(native){const payload=await callNative('image');if(!payload)return;bytes=unbase64(payload.bytes);name=payload.name;}
    else {
      const file=await new Promise(resolve=>{chooser.accept='image/png,image/jpeg,image/gif,image/webp';chooser.value='';chooser.onchange=()=>resolve(chooser.files[0]);chooser.click();});
      if(!file)return;name=file.name;bytes=await readFile(file);
    }
    if(bytes.length>20*1024*1024)throw Error('Choose an image smaller than 20 MB.');
    const ext=name.split('.').pop().toLowerCase(), mime=({png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp'})[ext];
    if(!mime)throw Error('Choose a PNG, JPEG, GIF, or WebP image.');
    let src=Office.toData(bytes,mime);
    const image=new Image();await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('This image cannot be decoded.'));image.src=src;});
    if(ext==='webp'){
      const c=document.createElement('canvas');c.width=image.naturalWidth;c.height=image.naturalHeight;c.getContext('2d').drawImage(image,0,0);src=c.toDataURL('image/png');
    }
    callback(src,name,image.naturalWidth,image.naturalHeight);
  }catch(e){toast(e.message);}
}
async function linked(url){
  if(!Office.safeURL(url))return;
  try{if(native)await callNative('link',{url});else window.open(url,'_blank','noopener,noreferrer');}catch(e){toast(e.message);}
}
function header(glyph){
  return '<header class="top workspace-top"><div class="top-left">'+button('home','Home','home',{className:'home-control'})+
    '<div class="file-identity">'+icon(glyph)+'<strong id="file-title">'+html(current.title)+'</strong>'+
    (!editable(current)?'':'<span id="save-state" class="status" role="status">'+statusText()+'</span>')+'</div></div><div class="actions workspace-actions">'+
    (editable(current)?button('save','Save','save')+button('fileActions','File actions','menu',{iconOnly:true}):'')+
    (editable(current)?button('focus','Focus mode','focus',{iconOnly:true,pressed:focusMode}):'')+button('settings','Settings','settings',{iconOnly:true})+
    (native?button('closeWindow','Close window','close',{iconOnly:true}):'')+'</div></header><div id="workspace-tab-mount">'+workspaceTabs()+'</div>';
}
let recentQuery='',filterKind='all',homeMode='doc',templateQuery='';
const homeTemplates={
  doc:[['report','Report'],['letter','Letter'],['notes','Meeting notes'],['essay','Essay'],['revision','Revision notes'],['lab','Lab report'],['cv','CV']],
  deck:[['pitch','Project brief'],['studio','Photo essay'],['seminar','Seminar']]
};
function templatePreview(name,kind){
  if(!name&&kind==='doc'){
    return '<span class="template-preview document-preview" aria-hidden="true"><span class="template-paper blank-paper">'+icon('plus')+'</span></span>';
  }
  if(kind==='deck'){
    if(!name)return '<span class="template-preview slide-preview" aria-hidden="true"><span class="template-paper blank-slide">'+icon('plus')+'</span></span>';
    const model=presentationTemplate(name),height=model.ratio==='4:3'?720:540;
    return '<span class="template-preview slide-preview" aria-hidden="true"><span class="template-slide" data-height="'+height+'">'+canvasMarkup(model.slides[0],false,height)+'</span></span>';
  }
  const preview=documentFromHTML(docTemplates[name].html);
  const lines=Array.from(preview.children).slice(0,7).map(node=>
    '<span class="preview-'+node.tagName.toLowerCase()+'">'+html(node.textContent)+'</span>').join('');
  return '<span class="template-preview document-preview" aria-hidden="true"><span class="template-paper">'+lines+'</span></span>';
}
function fitTemplateSlides(){
  $$('.template-slide').forEach(node=>{
    const frame=node.parentElement;
    const scale=Math.min((frame.clientWidth-24)/960,(frame.clientHeight-24)/Number(node.dataset.height));
    if(scale<=0)return;
    node.style.transform='translate(-50%, -50%) scale('+scale+')';
    node.style.height=node.dataset.height+'px';
  });
}
function templateRows(){
  const gallery=$('#template-list'),isDeck=homeMode==='deck';
  const blank=isDeck?'New presentation':'New document';
  const entries=[['',blank]].concat(homeTemplates[homeMode]);
  const query=templateQuery.trim().toLowerCase();
  gallery.innerHTML=entries.filter(([,label])=>label.toLowerCase().includes(query)).map(([key,label])=>{
    const action=key?'template:'+key:(isDeck?'newDeck':'newDoc');
    return '<button type="button" class="template" data-action="'+action+'">'+
      templatePreview(key,homeMode)+'<span class="template-label">'+icon(homeMode)+label+'</span></button>';
  }).join('');
  $('#template-empty').hidden=!!gallery.firstElementChild;
  fitTemplateSlides();
}
function setHomeMode(kind){
  if(kind===homeMode||(kind!=='doc'&&kind!=='deck'))return;
  homeMode=kind;
  const isDeck=kind==='deck';
  const name=isDeck?'Presentations':'Documents';
  $$('.home-modes button').forEach(node=>node.setAttribute('aria-pressed',node.dataset.action==='homeMode:'+kind));
  $('#home-title').textContent=name;
  $('#home-create').innerHTML=isDeck?button('newDoc','New document','doc'):button('newDeck','New presentation','deck');
  const search=$('#template-search');
  templateQuery='';
  search.value='';
  search.setAttribute('aria-label','Search '+(isDeck?'presentation':'document')+' templates');
  filterKind=isDeck?'deck':'all';
  $('#recent-filter').value=filterKind;
  recentRows();
  templateRows();
}
function home() {
  const isDeck=homeMode==='deck';
  appMarkup('<main class="home"><aside class="home-sidebar" aria-label="Start and recent files">'+brand()+
    '<nav class="home-modes" aria-label="Home mode">'+
    button('homeMode:doc','Documents','doc',{pressed:!isDeck})+button('homeMode:deck','Presentations','deck',{pressed:isDeck})+'</nav>'+
    '<section class="home-recents" aria-labelledby="recent-title"><div class="home-recent-head"><h2 id="recent-title">Recent files</h2>'+
    select('Filter recent files',[['all','All files'],['doc','Documents'],['deck','Presentations'],['pdf','PDFs'],['pinned','Pinned']],filterKind,'id="recent-filter"')+'</div>'+
    '<label class="home-search">'+icon('search')+'<input type="search" id="recent-search" aria-label="Search recent files" placeholder="Search recent files" value="'+html(recentQuery)+'"></label>'+
    '<div id="recent-list" class="recents"></div></section>'+
    '<div class="home-open">'+button('open','Open file','open')+button('openReader','Open in Reader','pdf')+'</div></aside>'+
    '<section class="home-gallery" aria-labelledby="home-title"><div class="home-gallery-inner">'+
    '<header class="home-heading"><h1 id="home-title">'+(isDeck?'Presentations':'Documents')+'</h1><div class="actions"><span id="home-create">'+
    (isDeck?button('newDoc','New document','doc'):button('newDeck','New presentation','deck'))+'</span>'+
    button('settings','Settings','settings',{iconOnly:true})+'</div></header>'+
    '<div id="workspace-tab-mount">'+workspaceTabs()+'</div>'+
    (current?'<section class="resume-file" aria-label="Open workspace"><span class="badge">'+icon(current.kind==='reader'?'pdf':current.kind)+'</span><div><strong>'+html(current.title)+'</strong><span class="muted small">'+(editable(current)?statusText():'Read-only')+'</span></div>'+button('resume',editable(current)?'Resume editing':'Resume viewing','right')+'</section>':'')+
    '<section class="home-template-section" aria-labelledby="template-title"><div class="home-template-head"><h2 id="template-title">Templates</h2>'+
    '<label class="home-search">'+icon('search')+'<input type="search" id="template-search" aria-label="Search '+(isDeck?'presentation':'document')+' templates" placeholder="Search templates" value="'+html(templateQuery)+'"></label></div>'+
    '<div id="template-list" class="templates"></div><p id="template-empty" class="muted" role="status" hidden>No templates match your search.</p></section>'+
    '</div></section></main>');
  $('#template-search').oninput=e=>{templateQuery=e.target.value;templateRows();};
  $('#recent-search').oninput=e=>{recentQuery=e.target.value;recentRows();};
  $('#recent-filter').onchange=e=>{filterKind=e.target.value;recentRows();};
  recentRows();
  templateRows();
}
function recentRows(){
  const list=$('#recent-list');
  if(!list)return;
  const query=recentQuery.trim().toLowerCase();
  const items=recents.filter(item=>{
    const kind=item.kind==='reader'?'pdf':item.kind;
    const matchesFilter=filterKind==='all'||filterKind===kind||(filterKind==='pinned'&&item.pinned);
    return matchesFilter&&item.name.toLowerCase().includes(query);
  }).sort((a,b)=>b.date-a.date);
  const today=new Date().setHours(0,0,0,0);
  const groups={'Pinned':[], 'Today':[], 'Earlier':[]};
  items.forEach(item=>groups[item.pinned?'Pinned':item.date>=today?'Today':'Earlier'].push(item));
  const recentRow=r=>{
    const i=recents.indexOf(r),when=new Date(r.date);
    const date=Number.isFinite(when.getTime())?'<time datetime="'+when.toISOString()+'">'+html(when.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'}))+'</time>':'';
    const glyph=r.kind==='deck'?'deck':r.kind==='doc'?'doc':'pdf';
    return '<div class="recent"><button type="button" class="file" data-action="recent:'+i+'" aria-label="'+html(r.name)+'" title="'+html(r.path)+'"><span class="file-badge">'+icon(glyph)+'</span><span class="recent-info"><strong>'+html(r.name)+'</strong>'+date+'</span></button><div class="actions">'+
      button('pin:'+i,r.pinned?'Unpin':'Pin','star',{iconOnly:true,pressed:!!r.pinned})+button('forget:'+i,'Remove from recents','close',{iconOnly:true})+'</div></div>';
  };
  list.innerHTML=items.length?Object.entries(groups).map(([label,entries])=>entries.length?
    '<section aria-label="'+label+'"><h3>'+label+'</h3>'+entries.map(recentRow).join('')+'</section>':'').join(''):
    '<p class="recent-empty">'+(!recents.length?'Files you open or save will appear here.':'No recent files match this filter.')+'</p>';
}

const settingsSections={
  Appearance:['appearance','look','blueGrid','textSize','density'],
  Workspace:['docDock','deckDock','docOutline','deckSidebar','deckNotes','docOrder','deckOrder','docHidden','deckHidden'],
  Documents:['font','fontSize','paragraph','paper','orientation','margins','zoom','fit','spell'],
  Presentations:['ratio','theme'],
  Files:['location','autosave'],
  Shortcuts:['shortcuts'],
  Accessibility:['contrast','motion','effects'],
  Presets:['presets'],
  About:[]
};
const settingLabels={Workspace:'Workspace and Toolbars',Files:'Files and Autosave',Shortcuts:'Keyboard Shortcuts'};
const dockingOptions=[['top','Top'],['left','Left'],['right','Right']];

let section='Appearance';
const opt=(k,label,list)=>field(label,select(label,list,prefs[k],'data-pref="'+k+'"'));
const check=(k,label)=>field(label,'<input type="checkbox" data-pref="'+k+'"'+(prefs[k]?' checked':'')+'>',true);
const number=(k,label,min,max,step=1)=>field(label,'<input type="number" data-pref="'+k+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+prefs[k]+'">');
const txt=(k,label)=>field(label,'<input type="text" data-pref="'+k+'" value="'+html(prefs[k])+'">');
const colorPref=(k,label,fallback)=>field(label,'<input type="color" data-pref="'+k+'" value="'+(prefs[k]||fallback)+'">',true);
function toolbarSettings(key,label){
  return '<fieldset><legend>'+label+'</legend>'+prefs[key+'Order'].split(',').map(group=>
    '<label style="display:inline-block;margin-right:10px"><input type="checkbox" data-toolbar="'+key+'" value="'+group+'"'+
    (prefs[key+'Hidden'].includes(group)?'':' checked')+'> '+group+'</label>').join('')+'</fieldset>';
}
function settings(){
  const layouts={
    Appearance:()=>'<p class="muted">Choose how Stillroom looks. Document colors and exported files stay the same.</p>'+
      '<div class="appearance-previews">'+[['flat','Flat','Solid surfaces'],['paper','Paper and Wood','Paper grain and a wood command area'],['blueprint','Blueprint','Slate and cyan']].map(([key,title,label])=>
        '<button type="button" class="appearance-tile" data-action="chooseLook:'+key+'" data-look="'+key+'" aria-pressed="'+(prefs.look===key)+'"><span class="appearance-chip">'+icon('layout')+'</span><span><strong>'+title+'</strong><small>'+label+'</small></span></button>').join('')+'</div>'+
      '<div class="field-row">'+opt('appearance','Color mode',[['system','Follow system'],['light','Light'],['dark','Dark']])+number('textSize','Interface text size',13,21)+opt('density','Control spacing',[['comfortable','Comfortable'],['compact','Compact']])+'</div>'+
      (prefs.look==='blueprint'?check('blueGrid','Show the faint Blueprint grid'):''),
    Workspace:()=>'<p class="muted">Dock each editor’s command area independently.</p><div class="field-row">'+
      opt('docDock','Document toolbar position',dockingOptions)+opt('deckDock','Presentation toolbar position',dockingOptions)+'</div>'+
      check('docOutline','Show document outline')+check('deckSidebar','Show slide thumbnails')+check('deckNotes','Show speaker notes')+
      '<details><summary>Advanced toolbar groups</summary>'+txt('docOrder','Document toolbar group order')+txt('deckOrder','Presentation toolbar group order')+
      toolbarSettings('doc','Document tools')+toolbarSettings('deck','Presentation tools')+'</details>',
    Documents:()=>'<p class="muted">Set the defaults used when you create a new document.</p><div class="field-row">'+opt('font','Document font',fonts)+number('fontSize','Font size (pt)',8,32)+'</div>'+
      opt('paragraph','Starting paragraph style',[['p','Body'],['h1','Heading 1'],['h2','Heading 2']])+
      '<div class="field-row">'+opt('paper','Paper',['A4','Letter','Legal'])+opt('orientation','Orientation',['portrait','landscape'])+number('margins','Margin (in)',0.3,2,0.1)+'</div>'+
      '<div class="field-row">'+number('zoom','Zoom (%)',35,160)+opt('spell','Spelling language',[['en','English'],['en-GB','English (UK)'],['de','German'],['fr','French'],['es','Spanish'],['off','Off']])+'</div>'+check('fit','Fit new documents to width'),
    Presentations:()=>'<p class="muted">Set the theme and canvas proportions for new presentations.</p><div class="field-row">'+opt('theme','Slide theme',themes)+opt('ratio','Slide size',['16:9','4:3'])+'</div>',
    Files:()=>opt('location','Default file dialog location',['Documents','Desktop','Downloads','Last folder'])+check('autosave','Autosave open files every minute')+
      '<p class="muted">Named files save to their current location. Unnamed drafts get separate recovery copies. Files with compatibility warnings use recovery until you review their first save.</p>',
    Accessibility:()=>opt('contrast','Interface contrast',[['auto','Automatic'],['high','Increased']])+opt('motion','Motion',[['system','Follow system'],['reduce','Reduce motion']])+opt('effects','Surface texture',[['auto','Theme default'],['low','Reduce surface effects']]),
    Shortcuts:()=>'<p class="muted">Document formatting uses ⌘B, ⌘I, ⌘U and ⌘K. Undo uses ⌘Z and Redo uses ⇧⌘Z. Save uses ⌘S by default.</p>'+
      Object.keys(shortcutLabels).map(k=>field(shortcutLabels[k],'<input aria-label="'+shortcutLabels[k]+'" data-shortcut="'+k+'" value="'+html(prefs.shortcuts[k])+'">',true)).join(''),
    About:()=>'<div class="about-mark"><img src="stillroom-mark.png" alt=""><div><strong>Stillroom'+(nativeAppVersion?' '+html(nativeAppVersion):'')+'</strong><p>Documents, presentations and a read-only Reader.</p></div></div>'+
      '<p>New documents save as DOCX and new presentations as PPTX. Legacy DOC and PPT require LibreOffice installed in Applications.</p>'+
      '<p class="muted">Intel macOS Catalina 10.15 or later. Apple silicon macOS Big Sur 11 or later.</p>',
    Presets:()=>'<div class="actions">'+button('savePreset','Save current preset')+button('importPreset','Import preset')+'</div>'+
      (Object.keys(prefs.presets).length?Object.keys(prefs.presets).map(n=>'<div class="list-row"><strong>'+html(n)+'</strong>'+button('usePreset:'+n,'Apply')+button('exportPreset:'+n,'Export')+'</div>').join(''):'<p class="muted">Saved appearance and workspace presets appear here.</p>')
  };
  appMarkup('<main class="settings-window"><header class="top"><div class="top-left">'+brand()+'</div>'+button('backSettings','Done',null,{className:'primary'})+'</header>'+
    '<div class="settings"><nav class="settings-nav" aria-label="Settings sections"><h1>Settings</h1>'+Object.keys(settingsSections).map(s=>
      button('section:'+s,settingLabels[s]||s,null,{pressed:s===section})).join('')+'</nav>'+
    '<section class="settings-card"><div class="settings-content"><h2>'+html(settingLabels[section]||section)+'</h2>'+layouts[section]()+ 
    '<hr><div class="actions">'+(settingsSections[section].length?button('resetSection','Reset section'):'')+button('resetAll','Restore defaults')+'</div></div></section></div></main>');
  $$('[data-pref]').forEach(node=>{
    const change=()=>{
      const key=node.dataset.pref,value=node.type==='checkbox'?node.checked:node.type==='number'||node.type==='range'?+node.value:node.value;
      const patch={[key]:value};
      if (key==='colorA'||key==='colorB')patch.palette='Custom';
      keepPrefs(Object.assign({},prefs,patch));
      if(key==='autosave'&&prefs.autosave)nextAutosave=Date.now()+60000;
      if(key==='palette'||key==='colorA'||key==='colorB')settings();
    };
    node.addEventListener(node.type==='range'?'input':'change',change);
  });
  $$('[data-toolbar]').forEach(n=>n.onchange=()=>{
    const group=n.dataset.toolbar, inputs=$$('[data-toolbar="'+group+'"]');
    if(!inputs.some(o=>o.checked)){n.checked=true;toast('Keep at least one toolbar group visible.');return;}
    keepPrefs(Object.assign({},prefs,{[group+'Hidden']:inputs.filter(o=>!o.checked).map(o=>o.value)}));
  });
  $$('[data-shortcut]').forEach(node=>node.onchange=()=>{
    const key=node.dataset.shortcut,value=shortcut(node.value);
    const reserved=['q','w','m','h','tab','z','a','c','v','x','p','f','n'];
    if(!value||reserved.includes(value)||Object.keys(prefs.shortcuts).some(k=>k!==key&&prefs.shortcuts[k]===value)){toast('Choose an available Command shortcut.');node.value=prefs.shortcuts[key];return;}
    keepPrefs(Object.assign({},prefs,{shortcuts:Object.assign({},prefs.shortcuts,{[key]:value})}));
  });
}
function presetFrom(values){
  const keys=settingsSections.Appearance.concat(settingsSections.Workspace);
  return Object.fromEntries(keys.map(k=>[k,values[k]]));
}
function exportPreset(name){
  if(!prefs.presets[name])return;
  const file=fflate.strToU8(JSON.stringify({type:'stillroom-preset',version:1,values:prefs.presets[name]},null,2));
  saveBytes(file,name+'.json','','json').catch(e=>toast(e.message));
}

let pdfInfo={page:1,pages:1};
let pdfVisible=false;
function pdfViewer(){
  pdfInfo={page:current.page||1,pages:current.pages||1};
  appMarkup('<main class="workspace">'+header('pdf')+
    '<div class="toolbar" aria-label="PDF tools"><div class="tool-group">'+button('pdfPrev','Previous page')+button('pdfNext','Next page')+
    '<label class="actions">Page <input id="pdf-page" type="number" min="1" max="'+pdfInfo.pages+'" value="'+pdfInfo.page+'" style="width:66px"> <span>of '+pdfInfo.pages+'</span></label></div><div class="tool-group">'+
    button('pdfFit','Fit page')+button('pdfWidth','Fit width')+button('pdfOut','Zoom out')+button('pdfIn','Zoom in')+button('pdfThumbs','Thumbnails','panel')+'</div><div class="tool-group">'+
    '<input type="search" id="pdf-search" placeholder="Find text" aria-label="Find text in PDF">'+button('pdfFind','Find','search')+button('print','Print')+'</div></div>'+
    '<div id="pdf-native" class="stage"></div><div class="footer"><span id="pdf-status">'+ (current.searchable?'Selectable text available':'No selectable text was detected on the sampled pages.')+'</span><span>PDF viewer</span></div></main>');
  $('#pdf-page').onchange=e=>pdfAction('page',+e.target.value);
  $('#pdf-search').onkeydown=e=>{if(e.key==='Enter')pdfAction('find',e.target.value);};
  if(current.demo)$('#pdf-native').innerHTML='<article class="pdf-sample"><p>STILLROOM STUDIO / FIELD GUIDE</p><hr><h1>A quieter<br>way to work</h1><p>A short guide to making the most of your document and presentation workspace.</p><p>01 &nbsp; Start with a clear outline</p><p>02 &nbsp; Choose a visual rhythm</p><p>03 &nbsp; Keep your working files together</p></article>';
}
function syncNativePDF(){
  if(!native)return;
  const panel=route==='pdf'&&current&&current.pdfReady&&$('#pdf-native');
  if(!panel){
    if(pdfVisible){pdfVisible=false;callNative('pdfHide').catch(()=>{});}
    return;
  }
  if(!pdfVisible){pdfVisible=true;callNative('pdfShow').catch(e=>toast(e.message));}
  positionPDF();
}
function positionPDF(){
  if(!native||!pdfVisible||!$('#pdf-native'))return;
  const b=$('#pdf-native').getBoundingClientRect();
  callNative('pdfFrame',{x:b.x,y:b.y,w:b.width,h:b.height}).catch(()=>{});
}
async function pdfAction(action,value){
  if(!native)return;
  try{
    const key=current&&current.pdfKey;
    if(!key||!current.pdfReady)return;
    const state=await callNative('pdfAction',{key,action,value:value===undefined?'':value});
    if(state&&route==='pdf'&&current&&current.pdfKey===key){
      current.page=state.page;$('#pdf-page').value=state.page;
      if(state.message)$('#pdf-status').textContent=state.message;
    }
    positionPDF();
  }catch(e){toast(e.message);}
}
window.pdfPageChanged=(key,page)=>{if(current&&current.pdfKey===key&&current.pdfReady){current.page=page;if($('#pdf-page'))$('#pdf-page').value=page;}};
function show(next){
  route=next;
  if(next==='home')home();
  if(next==='settings')settings();
  if(next==='doc')renderDoc();
  if(next==='deck')renderDeck();
  if(next==='pdf')pdfViewer();
  if(next==='reader')renderReader();
  const tabs=$('.workspace-tabs'), tab=$('.workspace-tab.active');
  if(tabs&&tab){const d=tab.getBoundingClientRect(),t=tabs.getBoundingClientRect();if(d.left<t.left)tabs.scrollLeft+=d.left-t.left;else if(d.right>t.right)tabs.scrollLeft+=d.right-t.right;}
  if(native)callNative('zoomEnabled',{value:next==='doc'}).catch(()=>{});
  setStatus();
}
function run(action){
  if(commands[action])return commands[action]();
  const ix=action.indexOf(':');if(ix!==-1&&commands[action.slice(0,ix)])return commands[action.slice(0,ix)](action.slice(ix+1));
}
window.nativeCommand=action=>{
  if(!$('#dialog').hidden)return;
  const target=document.activeElement;
  if(target&&target.matches('input,textarea,select')&&['formatBold','formatItalic','formatUnderline','docLink','editUndo','editRedo'].includes(action))return;
  run(action);
};
Object.assign(commands,{
  home:()=>{captureWorkspace();unloadWorkspace();show('home');},
  homeMode:setHomeMode,
  closeWindow:()=>callNative('closeWindow').catch(e=>toast(e.message)),
  pin:i=>{const item=recents[+i];if(item){item.pinned=!item.pinned;safeWrite('stillroom.recent',recents);recentRows();}},
  forget:i=>{recents.splice(+i,1);safeWrite('stillroom.recent',recents);recentRows();},
  exportPDF:()=>{if(route==='doc')docPrint(true);if(route==='deck')deckPrint(true);if(route==='pdf')run('pdfCopy');},
  print:()=>{if(route==='doc')docPrint(false);if(route==='deck')deckPrint(false);if(route==='pdf')pdfAction('print');},
  editUndo:()=>{if(route==='doc')executeDoc('undo');if(route==='deck')run('deckUndo');},
  editRedo:()=>{if(route==='doc')executeDoc('redo');if(route==='deck')run('deckRedo');},
  find:()=>{if(route==='doc')run('docFind');if(route==='pdf')$('#pdf-search').focus();if(route==='reader'&&$('#reader-query'))$('#reader-query').focus();},
  formatBold:()=>{if(route==='doc')executeDoc('bold');if(route==='deck'&&chosen().length)run('toggleBold');},
  formatItalic:()=>{if(route==='doc')executeDoc('italic');if(route==='deck'&&chosen().length)run('toggleItalic');},
  formatUnderline:()=>{if(route==='doc')executeDoc('underline');},
  pdfCopy:()=>saveBytes(current.bytes,suggested('pdf'),'','pdf').catch(e=>toast(e.message)),
  pdfPrev:()=>pdfAction('prev'),pdfNext:()=>pdfAction('next'),pdfFit:()=>pdfAction('fit'),pdfWidth:()=>pdfAction('width'),pdfOut:()=>pdfAction('out'),pdfIn:()=>pdfAction('in'),pdfThumbs:()=>pdfAction('thumbs'),pdfFind:()=>pdfAction('find',$('#pdf-search').value),
  focus:()=>{if(!current)return;focusMode=!focusMode;show(route);},
  settings:()=>{if(route!=='settings'){captureWorkspace();unloadWorkspace();uiBack=route;show('settings');}},
  backSettings:()=>{if(uiBack!=='home'&&activeSession)openSession(activeSession);else show('home');},
  section:s=>{if(settingsSections[s]){section=s;settings();}},
  chooseLook:name=>{keepPrefs(Object.assign({},prefs,{look:name}));settings();},
  resetSection:()=>{const next=Object.assign({},prefs);settingsSections[section].forEach(k=>next[k]=defaultPrefs[k]);keepPrefs(next);settings();},
  resetAll:()=>dialog('Restore default settings?','<p>This resets Stillroom’s preferences and saved presets. Your files stay in place.</p>','Restore defaults',()=>{keepPrefs(defaultPrefs);settings();}),
  layout:key=>{const active=key==='editor';keepPrefs(Object.assign({},prefs,{docOutline:active,deckSidebar:active,deckInspector:active,deckNotes:active}));settings();},
  savePreset:()=>dialog('Save workspace preset',field('Name','<input name="name" maxlength="40" required>'),'Save',data=>{
    const name=data.name.trim();if(!/^[\w .-]{1,40}$/.test(name)||name==='__proto__'){toast('Use up to 40 letters, numbers, spaces, dots or hyphens.');return false;}
    keepPrefs(Object.assign({},prefs,{presets:Object.assign({},prefs.presets,{[name]:presetFrom(prefs)})}));settings();
  }),
  usePreset:name=>{if(prefs.presets[name]){keepPrefs(Object.assign({},prefs,presetFrom(preferences(prefs.presets[name]))));settings();}},
  exportPreset,
  importPreset:async()=>{
    function load(bytes){
      try{const p=JSON.parse(fflate.strFromU8(bytes));if(p.type!=='stillroom-preset'||p.version!==1||!p.values||typeof p.values!=='object')throw Error('Choose a Stillroom preset file.');
        keepPrefs(Object.assign({},prefs,presetFrom(preferences(p.values))));settings();toast('Preset applied.');
      }catch(e){toast(e.message);}
    }
    if(native){try{const item=await callNative('preset');if(item)load(unbase64(item.bytes));}catch(e){toast(e.message);}}
    else {const f=$('#files');f.accept='.json';f.value='';f.onchange=async()=>{if(f.files[0])load(await readFile(f.files[0]));};f.click();}
  }
});
document.addEventListener('click',event=>{
  const control=event.composedPath?event.composedPath().find(node=>node instanceof HTMLButtonElement&&node.hasAttribute('data-action')):event.target.closest('button[data-action]');
  if(!control)return;
  if(control.disabled)return;
  if(control.closest('#dialog')&&control.type==='button'&&dismissDialog)dismissDialog();
  const result=run(control.dataset.action);
  if(result&&typeof result.catch==='function')result.catch(e=>toast(e.message));
});
document.addEventListener('keydown',e=>{
  if(!$('#dialog').hidden||e.isComposing)return;
  if((e.metaKey||(!native&&e.ctrlKey))&&!e.repeat){
    const keyChar=e.key.toLowerCase();
    const ordinaryField=e.target&&e.target.matches&&e.target.matches('input,textarea,select');
    const editing={b:'formatBold',i:'formatItalic',u:'formatUnderline',k:'docLink',z:e.shiftKey?'editRedo':'editUndo'};
    if(!e.altKey&&!ordinaryField&&editing[keyChar]&&((route==='doc')||(route==='deck'&&keyChar==='z'))){
      e.preventDefault();run(editing[keyChar]);return;
    }
    const key=(e.shiftKey?'shift+':'')+(e.altKey?'option+':'')+e.key.toLowerCase();
    const action=Object.keys(prefs.shortcuts).find(k=>prefs.shortcuts[k]===key);
    if(action){e.preventDefault();run(action);}
  }
});
document.addEventListener('dragover',e=>{if(e.dataTransfer&&Array.from(e.dataTransfer.types).includes('Files'))e.preventDefault();});
document.addEventListener('drop',async e=>{
  const file=e.dataTransfer&&e.dataTransfer.files[0];if(!file)return;e.preventDefault();
  await openPayload({bytes:await readFile(file),name:file.name,path:file.path||''});
});
window.addEventListener('resize',positionPDF);
window.addEventListener('resize',fitTemplateSlides);
window.addEventListener('beforeunload',()=>{if(!native&&prefs.autosave)sessions.forEach(s=>{if(editable(s.model)&&s.revision>s.savedRevision)persistRecovery(s).catch(()=>{});});});
function detectFlexGap(){
  const probe=document.createElement('div');
  probe.style.cssText='display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden;';
  probe.append(document.createElement('div'),document.createElement('div'));
  document.body.appendChild(probe);
  document.documentElement.classList.toggle('no-flex-gap',probe.scrollHeight!==1);
  probe.remove();
}
document.addEventListener('DOMContentLoaded',()=>{
  detectFlexGap();
  applyPrefs();
  const media=matchMedia('(prefers-color-scheme: dark)');
  if(media.addEventListener)media.addEventListener('change',applyPrefs);else media.addListener(applyPrefs);
  show('home');
  if(native)window.nativeReady();
  else {const old=safeRead('stillroom.recovery',null);if(old&&!Object.keys(browserRecoveries()).length)offerRecovery([old]);}
});
