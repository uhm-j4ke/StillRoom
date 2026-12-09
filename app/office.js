/* A deliberately bounded Office Open XML reader/writer. All coordinates are in CSS pixels. */
(function (global) {
  'use strict';
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const pkg = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const pres = 'http://schemas.openxmlformats.org/presentationml/2006/main';
  const drawing = 'http://schemas.openxmlformats.org/drawingml/2006/main';
  const contentTypes = 'http://schemas.openxmlformats.org/package/2006/content-types';
  const maxBytes = 160 * 1024 * 1024;
  const esc = value => String(value == null ? '' : value).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
  const kids = (node, name) => Array.from(node ? node.children : []).filter(child => !name || child.localName === name);
  const child = (node, name) => kids(node,name)[0];
  const all = (node, name) => node ? Array.from(node.getElementsByTagNameNS('*',name)) : [];
  const attr = (node, name, fallback = '') => node ? (Array.from(node.attributes).find(a => a.localName === name) || {}).value || fallback : fallback;
  const relationId = n => n ? n.getAttributeNS(office,"id") || n.getAttribute("r:id") || "" : "";
  const uid = () => 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2,11);
  const safeURL = value => /^(https?:\/\/|mailto:)[^\s]+$/i.test(String(value)) ? String(value) : '';
  const blank = value => value == null ? '' : value;
  const units = (value, factor) => Math.round((Number(value) || 0) * factor);
  const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
  const TYPES = {png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp'};
  const color = value => {
    const s = String(value || '');
    if (/^#?[0-9a-f]{6}$/i.test(s)) return s.replace('#','').toUpperCase();
    const m = s.match(/^rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/);
    return m ? m.slice(1,4).map(v => clamp(+v,0,255).toString(16).padStart(2,'0')).join('').toUpperCase() : '';
  };
  function parse(bytes) {
    const files = {};
    let expanded = 0;
    const entries = fflate.unzipSync(bytes, {filter(entry) {
      expanded += entry.originalSize;
      if (expanded > maxBytes) throw Error('This Office file expands beyond 160 MB.');
      return !entry.name.endsWith('/');
    }});
    Object.keys(entries).forEach(name => { if (!name.includes('..')) files[name] = entries[name]; });
    return files;
  }
  function load(files, path) {
    if (!files[path]) return null;
    const doc = new DOMParser().parseFromString(fflate.strFromU8(files[path]),'application/xml');
    if (doc.querySelector('parsererror')) throw Error('An Office XML part is damaged: ' + path);
    return doc.documentElement;
  }
  function resolve(base, relative) {
    if (relative.startsWith('/')) return relative.slice(1);
    const parts = base.split('/').slice(0,-1);
    relative.split('/').forEach(p => { if (p === '..') parts.pop(); else if (p && p !== '.') parts.push(p); });
    return parts.join('/');
  }
  function rels(files, path) {
    const i = path.lastIndexOf('/');
    const root = load(files, path.slice(0,i+1) + '_rels/' + path.slice(i+1) + '.rels');
    const result = Object.create(null);
    kids(root,'Relationship').forEach(r => {
      const target = attr(r,'Target');
      result[attr(r,'Id')] = {target:attr(r,'TargetMode') === 'External' ? safeURL(target) : resolve(path,target), type:attr(r,'Type').split('/').pop()};
    });
    return result;
  }
  function toData(bytes, mime) {
    let data = '';
    for (let i=0; i<bytes.length; i+=8192) data += String.fromCharCode.apply(null,bytes.subarray(i,i+8192));
    return 'data:' + mime + ';base64,' + btoa(data);
  }
  function asset(files, name) {
    const mime = TYPES[String(name).split('.').pop().toLowerCase()];
    return mime && files[name] ? toData(files[name],mime) : '';
  }
  function container() {
    const files = Object.create(null), overrides = [], media = new Map();
    const save = (path,data,type) => { files[path] = typeof data === 'string' ? fflate.strToU8(xml + data) : data; if (type) overrides.push([path,type]); };
    const links = () => {
      const rows = [];
      return {
        add(type,target,external) {
          const old = rows.findIndex(row => row[0] === type && row[1] === target && row[2] === external);
          if (old !== -1) return 'rId' + (old + 1);
          rows.push([type,target,external]); return 'rId' + rows.length;
        },
        write(path) {
          save(path,'<Relationships xmlns="' + pkg + '">' + rows.map(([type,target,external],i) => '<Relationship Id="rId'+(i+1)+'" Type="'+office+'/'+type+'" Target="'+esc(target)+'"'+(external?' TargetMode="External"':'')+'/>').join('')+'</Relationships>');
        }
      };
    };
    function image(data, kind) {
      const match = String(data).match(/^data:image\/(png|jpe?g|gif|webp);base64,([A-Za-z0-9+/=]+)$/i);
      if (!match) return '';
      const key = kind + ':' + data;
      if (!media.has(key)) {
        const ext = match[1].toLowerCase();
        if (ext === 'webp') return '';
        const name = 'image' + (media.size+1) + '.' + ext;
        save(kind+'/media/'+name, Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0)));
        media.set(key,name);
      }
      return media.get(key);
    }
    function finish(path) {
      const root = links(); root.add('officeDocument',path); root.write('_rels/.rels');
      save('[Content_Types].xml','<Types xmlns="'+contentTypes+'"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+Object.keys(TYPES).map(ext=>'<Default Extension="'+ext+'" ContentType="'+TYPES[ext]+'"/>').join('')+overrides.map(([p,t])=>'<Override PartName="/'+p+'" ContentType="'+t+'"/>').join('')+'</Types>');
      return fflate.zipSync(files,{level:3});
    }
    return {save,links,image,finish};
  }

  function readDoc(bytes) {
    const files = parse(bytes), name = 'word/document.xml', root = load(files,name);
    if (!root) throw Error('This package does not contain a Word document.');
    const relationships = rels(files,name), body = child(root,'body'), warnings = new Set();
    const styles = load(files,'word/styles.xml');
    const styleMap = Object.create(null);
    kids(styles,'style').forEach(s=>{ styleMap[attr(s,'styleId')] = s; });
    const numbering = load(files,'word/numbering.xml');
    const abstracts = new Map(kids(numbering,'abstractNum').map(n=>[attr(n,'abstractNumId'),n]));
    const numbers = new Map(kids(numbering,'num').map(n=>[attr(n,'numId'),abstracts.get(attr(child(n,'abstractNumId'),'val'))]));
    function inline(node) {
      return kids(node).map(n => {
        if (n.localName === 'hyperlink') {
          const link = relationships[relationId(n)];
          if(!link&&attr(n,'anchor'))warnings.add('Internal Word bookmarks and links may change when saved.');
          return link && link.target ? '<a href="'+esc(link.target)+'">'+inline(n)+'</a>' : inline(n);
        }
        if (n.localName !== 'r') {
          if (['ins','smartTag','sdt','sdtContent'].includes(n.localName)) return inline(n);
          if (!['pPr','bookmarkStart','bookmarkEnd','proofErr'].includes(n.localName)) warnings.add('Some fields, revision markup, or embedded elements were simplified.');
          return '';
        }
        const rp = child(n,'rPr'), css = [];
        const val = name => attr(child(rp,name),'val');
        const active = name => child(rp,name) && !['false','0','none','off'].includes(val(name));
        if (active('b')) css.push('font-weight:bold');
        if (active('i')) css.push('font-style:italic');
        const deco = [active('u')?'underline':'', active('strike')?'line-through':''].filter(Boolean);
        if (deco.length) css.push('text-decoration:'+deco.join(' '));
        if (color(val('color'))) css.push('color:#'+color(val('color')));
        if (color(attr(child(rp,'shd'),'fill'))) css.push('background-color:#'+color(attr(child(rp,'shd'),'fill')));
        else if (/^(yellow|green|cyan|magenta|blue|red|darkBlue|darkCyan|darkGreen|darkMagenta|darkRed|darkYellow|darkGray|lightGray|black|white)$/i.test(val('highlight'))) css.push('background-color:'+val('highlight'));
        if (+val('sz')) css.push('font-size:'+clamp(+val('sz')/2,4,160)+'pt');
        const font = attr(child(rp,'rFonts'),'ascii');
        if (/^[\w .-]{1,70}$/.test(font)) css.push('font-family:'+font);
        if (val('vertAlign') === 'superscript') css.push('vertical-align:super');
        if (val('vertAlign') === 'subscript') css.push('vertical-align:sub');
        const content = kids(n).map(piece => {
          if (piece.localName === 't') return esc(piece.textContent);
          if (piece.localName === 'tab') return '&#9;';
          if (piece.localName === 'br') return attr(piece,'type') === 'page' ? '<br class="page-break">' : '<br>';
          if (piece.localName === 'drawing') {
            if(all(piece,'anchor').length)warnings.add('Floating Word pictures are imported as inline pictures.');
            const rel = relationships[attr(all(piece,'blip')[0],'embed')], ext=all(piece,'extent')[0];
            const data = rel && asset(files,rel.target);
            if (data) return '<img alt="'+esc(attr(all(piece,'docPr')[0],'descr','Document image'))+'" src="'+data+'" width="'+clamp(Math.round(+attr(ext,'cx')/9525)||240,12,1600)+'" data-height="'+clamp(Math.round(+attr(ext,'cy')/9525)||160,1,4000)+'">';
            warnings.add('Some drawing formats were unavailable.');
          }
          return '';
        }).join('');
        return css.length ? '<span style="'+esc(css.join(';'))+'">'+content+'</span>' : content;
      }).join('');
    }
    function paragraphs(nodes) {
      let openList = '';
      let html = '';
      nodes.forEach(n => {
        const pp = child(n,'pPr'), sty = attr(child(pp,'pStyle'),'val');
        const style = styleMap[sty], styleName = attr(child(style,'name'),'val',sty);
        const num = child(pp,'numPr') || child(child(style,'pPr'),'numPr');
        let list = '';
        if (num) {
          const level = attr(child(num,'ilvl'),'val','0');
          const def = kids(numbers.get(attr(child(num,'numId'),'val')),'lvl').find(n => attr(n,'ilvl') === level);
          list = attr(child(def,'numFmt'),'val') === 'bullet' ? 'ul' : 'ol';
          if (+level) warnings.add('Nested list levels were flattened.');
        }
        if (list !== openList || n.localName !== 'p') {
          if (openList) html += '</'+openList+'>';
          if (list && n.localName === 'p') html += '<'+list+'>';
          openList = n.localName === 'p' ? list : '';
        }
        if (n.localName === 'tbl') {
          html += '<table><tbody>'+kids(n,'tr').map(row=>'<tr>'+kids(row,'tc').map(cell=>'<td>'+paragraphs(kids(cell).filter(c=>c.localName!=='tcPr'))+'</td>').join('')+'</tr>').join('')+'</tbody></table>'; return;
        }
        if (n.localName !== 'p') { if (n.localName!=='sectPr') warnings.add('An unsupported document block was omitted.'); return; }
        const cs = [];
        const value = (p,a) => attr(child(pp,p),a) || attr(child(child(style,'pPr'),p),a);
        const align = value('jc','val');
        if (['left','right','center','both','justify'].includes(align)) cs.push('text-align:'+(align==='both'?'justify':align));
        const indent = value('ind','left') || value('ind','start');
        if (+indent) cs.push('margin-left:'+clamp(+indent/15,0,500)+'px');
        for (const [attribute,property] of [['before','margin-top'],['after','margin-bottom']]) {
          const spacing = value('spacing',attribute);
          if (spacing) cs.push(property+':'+clamp(+spacing/20,0,200)+'pt');
        }
        const line = value('spacing','line');
        if (+line && ['','auto'].includes(value('spacing','lineRule'))) cs.push('line-height:'+clamp(+line/240,0.8,4));
        const heading = styleName.match(/^heading\s*([1-6])$/i);
        const tag = list ? 'li' : heading ? 'h'+heading[1] : 'p';
        html += '<'+tag+(cs.length?' style="'+cs.join(';')+'"':'')+'>'+(inline(n)||'<br>')+'</'+tag+'>';
      });
      if (openList) html += '</'+openList+'>';
      return html;
    }
    const section = child(body,'sectPr'), page = child(section,'pgSz'), margins = child(section,'pgMar');
    const height = Math.max(+attr(page,'w'),+attr(page,'h'));
    if (kids(body,'p').some(p=>child(child(p,'pPr'),'sectPr'))) warnings.add('Multiple sections use the final section’s page setup.');
    function band(tag) {
      const ref = relationships[relationId(child(section,tag+'Reference'))];
      const element = ref && load(files,ref.target);
      return element ? all(element,'t').map(n=>n.textContent).join(' ') : '';
    }
    return {kind:'doc',html:paragraphs(kids(body)),paper:height>19000?'Legal':height>16200?'A4':'Letter',
      orientation:+attr(page,'w')>+attr(page,'h')?'landscape':'portrait',
      margins:attr(margins,'left')?clamp(+attr(margins,'left')/1440,0.3,2):0.8,
      header:band('header'),footer:band('footer'),numbers:kids(section,'footerReference').some(ref=>{
        const rel=relationships[relationId(ref)]; const root=rel && load(files,rel.target); return all(root,'fldSimple').some(n=>/\bPAGE\b/.test(attr(n,'instr'))) || all(root,'instrText').some(n=>/\bPAGE\b/.test(n.textContent));
      }), warnings:Array.from(warnings)};
  }
  function writeDoc(doc) {
    const pack = container(), relationships = pack.links();
    const wrapper = new DOMParser().parseFromString('<body>'+doc.html+'</body>','text/html').body;
    let imageID = 0;
    function inline(n, style) {
      if (n.nodeType === 3) return n.data.split('\t').map((t,i)=>(i?'<w:r><w:tab/></w:r>':'')+(t?'<w:r>'+(style.length?'<w:rPr>'+style.join('')+'</w:rPr>':'')+'<w:t xml:space="preserve">'+esc(t)+'</w:t></w:r>':'')).join('');
      if (n.nodeType !== 1) return '';
      const tag = n.tagName, s = n.style;
      if (tag === 'BR') return '<w:r><w:br'+(n.classList.contains('page-break')?' w:type="page"':'')+'/></w:r>';
      if (tag === 'IMG') {
        const media = pack.image(n.getAttribute('src'),'word');
        if (!media) return '';
        const rid=relationships.add('image','media/'+media), id=++imageID;
        const w=units(parseInt(n.getAttribute('width') || s.width,10)||240,9525);
        const h=units(parseInt(n.getAttribute('height') || s.height,10)||Number(n.dataset.height)||160,9525);
        return '<w:r><w:drawing><wp:inline><wp:extent cx="'+w+'" cy="'+h+'"/><wp:docPr id="'+id+'" name="Picture '+id+'" descr="'+esc(n.alt)+'"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="'+id+'" name="'+media+'"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="'+rid+'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+w+'" cy="'+h+'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
      }
      const next = style.slice();
      if (['B','STRONG'].includes(tag)||s.fontWeight==='bold'||+s.fontWeight>=600) next.push('<w:b/>');
      if (['I','EM'].includes(tag)||s.fontStyle==='italic') next.push('<w:i/>');
      if (tag==='U'||s.textDecoration.includes('underline')) next.push('<w:u w:val="single"/>');
      if (['STRIKE','DEL','S'].includes(tag)||s.textDecoration.includes('line-through')) next.push('<w:strike/>');
      if (tag==='SUP'||s.verticalAlign==='super') next.push('<w:vertAlign w:val="superscript"/>');
      if (tag==='SUB'||s.verticalAlign==='sub') next.push('<w:vertAlign w:val="subscript"/>');
      const fg=color(s.color || n.getAttribute('color')), bg=color(s.backgroundColor);
      const font=s.fontFamily||n.getAttribute('face');
      const size=parseFloat(s.fontSize);
      if (font) next.push('<w:rFonts w:ascii="'+esc(font.split(',')[0].replace(/["']/g,''))+'" w:hAnsi="'+esc(font.split(',')[0].replace(/["']/g,''))+'"/>');
      if (fg) next.push('<w:color w:val="'+fg+'"/>');
      if (size) next.push('<w:sz w:val="'+units(size,s.fontSize.endsWith('px')?1.5:2)+'"/>');
      if (bg) next.push('<w:shd w:val="clear" w:fill="'+bg+'"/>');
      if (tag === 'A' && safeURL(n.getAttribute('href'))) {
        const id=relationships.add('hyperlink',n.getAttribute('href'),true);
        return '<w:hyperlink r:id="'+id+'">'+Array.from(n.childNodes).map(c=>inline(c,next.concat(['<w:rStyle w:val="Hyperlink"/>']))).join('')+'</w:hyperlink>';
      }
      return Array.from(n.childNodes).map(c=>inline(c,next)).join('');
    }
    const paragraph = (n, list=0, level=0) => {
      const props = [], s=n.style||{};
      if (/^H[1-6]$/.test(n.tagName)) props.push('<w:pStyle w:val="Heading'+n.tagName[1]+'"/>');
      if (list) props.push('<w:numPr><w:ilvl w:val="'+level+'"/><w:numId w:val="'+list+'"/></w:numPr>');
      const margin = parseFloat(s.marginLeft);
      const spacing = [['before',s.marginTop],['after',s.marginBottom]].map(([key,v])=>v?' w:'+key+'="'+units(parseFloat(v),v.endsWith('pt')?20:15)+'"':'').join('');
      const line=parseFloat(s.lineHeight);
      if (spacing||line) props.push('<w:spacing'+spacing+(line?' w:line="'+units(line,240)+'" w:lineRule="auto"':'')+'/>');
      if (margin) props.push('<w:ind w:left="'+units(margin,15)+'"/>');
      if (['left','right','center','justify'].includes(s.textAlign)) props.push('<w:jc w:val="'+(s.textAlign==='justify'?'both':s.textAlign)+'"/>');
      const content = n.nodeType===3?inline(n,[]):Array.from(n.childNodes).filter(c=>!['UL','OL'].includes(c.tagName)).map(c=>inline(c,[])).join('');
      return '<w:p>'+(props.length?'<w:pPr>'+props.join('')+'</w:pPr>':'')+content+'</w:p>';
    };
    function blocks(parent, level=0) {
      return Array.from(parent.childNodes).map(n=>{
        if (n.tagName==='TABLE') return '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>'+['top','left','bottom','right','insideH','insideV'].map(side=>'<w:'+side+' w:val="single" w:sz="6" w:color="B3BAD0"/>').join('')+'</w:tblBorders></w:tblPr>'+Array.from(n.rows).map(r=>'<w:tr>'+Array.from(r.cells).map(c=>'<w:tc>'+((c.querySelector('p,div,ol,ul,table')?blocks(c):paragraph(c))||'<w:p/>')+'</w:tc>').join('')+'</w:tr>').join('')+'</w:tbl>';
        if (['OL','UL'].includes(n.tagName)) return Array.from(n.children).map(li=>paragraph(li,n.tagName==='OL'?2:1,Math.min(8,level))+Array.from(li.children).filter(c=>['OL','UL'].includes(c.tagName)).map(c=>blocks({childNodes:[c]},level+1)).join('')).join('');
        if (n.nodeType===3) return n.data.trim()?paragraph(n):'';
        if (!n.tagName) return '';
        if (['P','DIV','BLOCKQUOTE','PRE','H1','H2','H3','H4','H5','H6'].includes(n.tagName)) return n.querySelector('div,p,table')?blocks(n):paragraph(n);
        return '<w:p>'+inline(n,[])+'</w:p>';
      }).join('');
    }
    const wordType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
    relationships.add('styles','styles.xml');
    relationships.add('numbering','numbering.xml');
    pack.save('word/styles.xml','<w:styles xmlns:w="'+word+'"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="'+esc(doc.font||'Georgia')+'" w:hAnsi="'+esc(doc.font||'Georgia')+'"/><w:sz w:val="'+units(doc.fontSize||12,2)+'"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>'+Array.from({length:6},(_,i)=>'<w:style w:type="paragraph" w:styleId="Heading'+(i+1)+'"><w:name w:val="heading '+(i+1)+'"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:outlineLvl w:val="'+i+'"/></w:pPr><w:rPr><w:b/><w:sz w:val="'+(40-i*4)+'"/></w:rPr></w:style>').join('')+'<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="3948B2"/><w:u w:val="single"/></w:rPr></w:style></w:styles>',wordType+'styles+xml');
    const levels = (fmt,ch) => Array.from({length:9},(_,i)=>'<w:lvl w:ilvl="'+i+'"><w:start w:val="1"/><w:numFmt w:val="'+fmt+'"/><w:lvlText w:val="'+(fmt==='bullet'?ch:'%'+(i+1)+'.')+'"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="'+(540+i*360)+'" w:hanging="270"/></w:pPr></w:lvl>').join('');
    pack.save('word/numbering.xml','<w:numbering xmlns:w="'+word+'"><w:abstractNum w:abstractNumId="1">'+levels('bullet','•')+'</w:abstractNum><w:abstractNum w:abstractNumId="2">'+levels('decimal','')+'</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="2"/></w:num></w:numbering>',wordType+'numbering+xml');
    let bands='';
    for (const [key,tag] of [['header','hdr'],['footer','ftr']]) {
      const hasNumber=key==='footer' && doc.numbers;
      if (!doc[key]&&!hasNumber) continue;
      const id=relationships.add(key,key+'1.xml');
      bands+='<w:'+key+'Reference w:type="default" r:id="'+id+'"/>';
      pack.save('word/'+key+'1.xml','<w:'+tag+' xmlns:w="'+word+'"><w:p><w:r><w:t xml:space="preserve">'+esc(doc[key])+(hasNumber?'  ':'')+'</w:t></w:r>'+(hasNumber?'<w:fldSimple w:instr="PAGE"><w:r><w:t>1</w:t></w:r></w:fldSimple>':'')+'</w:p></w:'+tag+'>',wordType+key+'+xml');
    }
    const size = ({A4:[11906,16838],Letter:[12240,15840],Legal:[12240,20160]}[doc.paper]||[11906,16838]).slice();
    if (doc.orientation==='landscape') size.reverse();
    const pad=units(doc.margins||0.8,1440);
    const data=blocks(wrapper);
    pack.save('word/document.xml','<w:document xmlns:w="'+word+'" xmlns:r="'+office+'" xmlns:a="'+drawing+'" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>'+(data||'<w:p/>')+'<w:sectPr>'+bands+'<w:pgSz w:w="'+size[0]+'" w:h="'+size[1]+'"'+(doc.orientation==='landscape'?' w:orient="landscape"':'')+'/><w:pgMar w:top="'+pad+'" w:right="'+pad+'" w:bottom="'+pad+'" w:left="'+pad+'" w:header="360" w:footer="360" w:gutter="0"/></w:sectPr></w:body></w:document>',wordType+'document.main+xml');
    relationships.write('word/_rels/document.xml.rels');
    return pack.finish('word/document.xml');
  }

  const officeSize = 9525;
  const transitions={
    none:{label:'None'}, fade:{label:'Fade',tag:'fade'},
    push:{label:'Push left',tag:'push',dir:'l'}, 'push-right':{label:'Push right',tag:'push',dir:'r'},
    wipe:{label:'Wipe right',tag:'wipe',dir:'r'}, 'wipe-down':{label:'Wipe down',tag:'wipe',dir:'d'},
    cover:{label:'Cover up',tag:'cover',dir:'u'}, reveal:{label:'Uncover left',tag:'pull',dir:'l'},
    split:{label:'Split',tag:'split',dir:'out',orient:'vert'}, zoom:{label:'Zoom',tag:'zoom',dir:'in'},
    checker:{label:'Checkerboard',tag:'checker',dir:'horz'}, smart:{label:'Smart Animate',tag:'fade'}
  };
  function transitionXML(name) {
    const t=transitions[name];
    if(!t||!t.tag)return '';
    return '<p:'+t.tag+(t.dir?' dir="'+t.dir+'"':'')+(t.orient?' orient="'+t.orient+'"':'')+'/>';
  }
  function readTransition(element) {
    const t=kids(element)[0];if(!t)return 'none';
    return Object.keys(transitions).find(key=>{
      const match=transitions[key];return match.tag===t.localName&&(!match.dir||attr(t,'dir')===match.dir);
    })||Object.keys(transitions).find(key=>transitions[key].tag===t.localName)||'none';
  }
  function readDeck(bytes) {
    const files=parse(bytes), p='ppt/presentation.xml', root=load(files,p);
    if (!root) throw Error('This package does not contain a PowerPoint presentation.');
    const links=rels(files,p), sz=child(root,'sldSz'), width=+attr(sz,'cx')/officeSize || 960, height=+attr(sz,'cy')/officeSize || 540;
    const warnings = new Set();
    if (width/height<1.25 || width/height>1.85) warnings.add('The source aspect ratio is unusual and uses the closest editor format.');
    const ratio=width/height>1.5?'16:9':'4:3', targetHeight=ratio==='16:9'?540:720;
    if(Math.abs(width/height-960/targetHeight)>.02)warnings.add('The original custom slide size was adapted to a standard slide ratio.');
    const palette = {};
    const themeRoot=load(files,'ppt/theme/theme1.xml');
    kids(all(themeRoot,'clrScheme')[0]).forEach(entry=>{
      palette[entry.localName]=attr(kids(entry)[0],'lastClr')||attr(kids(entry)[0],'val');
    });
    Object.assign(palette,{tx1:palette.dk1,tx2:palette.dk2,bg1:palette.lt1,bg2:palette.lt2});
    const fill = node => {
      const raw=attr(child(node,'srgbClr'),'val')||palette[attr(child(node,'schemeClr'),'val')];
      return color(raw)?'#'+color(raw):'';
    };
    const ids=kids(child(root,'sldIdLst'),'sldId').map(id=>links[relationId(id)] && links[relationId(id)].target).filter(Boolean);
    const slideIndex = new Map(ids.map((name,i)=>[name,i]));
    const metadata=load(files,'customXml/stillroom-effects.xml');
    const slides=ids.map((path,index)=>{
      const slide=load(files,path), relations=rels(files,path), cs=child(slide,'cSld'), tree=child(cs,'spTree');
      const extLink=rp=>{
        const rel=relations[relationId(child(rp,'hlinkClick'))];
        return rel ? rel.type==='slide'?'slide:'+(slideIndex.get(rel.target)+1):safeURL(rel.target) : '';
      };
      const text = tx => kids(tx,'p').map(para=>kids(para).filter(r=>['r','fld','br'].includes(r.localName)).map(r => r.localName==='br'?'\n':(child(r,'t')||r).textContent).join('')).join('\n');
      const layoutRel=Object.values(relations).find(r=>r.type==='slideLayout');
      const layout=layoutRel && load(files,layoutRel.target);
      const placeholders=all(child(child(layout,'cSld'),'spTree'),'sp');
      const notesRel=Object.values(relations).find(r=>r.type==='notesSlide');
      const notesRoot=notesRel && load(files,notesRel.target);
      const notesShape=all(notesRoot,'sp').find(s=>attr(all(s,'ph')[0],'type')==='body');
      const bg=child(child(cs,'bg'),'bgPr'), bgImage=relations[attr(all(bg,'blip')[0],'embed')];
      const transition=child(slide,'transition');
      if (all(slide,'timing').length) warnings.add('PowerPoint object effects were omitted from the editable import.');
      const slideResult={id:uid(),bg:fill(child(bg,'solidFill'))||'#ffffff',backgroundImage:bgImage?asset(files,bgImage.target):'',notes:text(child(notesShape,'txBody')),transition:readTransition(transition),duration:({fast:.28,med:.5,slow:1})[attr(transition,'spd')]||.5,objects:[],animations:[]};
      const shapeIds=new Map();
      kids(tree).forEach((shape,idx)=>{
        const type=shape.localName;
        if (['nvGrpSpPr','grpSpPr','extLst'].includes(type)) return;
        if (!['sp','pic','cxnSp','graphicFrame'].includes(type)) { warnings.add('Groups and advanced slide objects were omitted.'); return; }
        const sp=child(shape,'spPr'), tx=child(shape,'txBody'), ph=all(shape,'ph')[0];
        const style=child(shape,'style'), referencedFill=child(style,'fillRef');
        const placeholder=ph && placeholders.find(p=>{const q=all(p,'ph')[0];return q && (attr(ph,'idx')?attr(ph,'idx')===attr(q,'idx'):attr(ph,'type','body')===attr(q,'type','body'));});
        const xfrm=child(sp,'xfrm')||child(shape,'xfrm')||child(child(placeholder,'spPr'),'xfrm');
        const off=child(xfrm,'off'), ext=child(xfrm,'ext'), prop=all(shape,'cNvPr')[0];
        const o={id:uid(),match:uid(),type:'shape',name:attr(prop,'name','Object '+(idx+1)), x:off?+attr(off,'x')/officeSize*960/width:70, y:off?+attr(off,'y')/officeSize*targetHeight/height:55+idx*36,
          w:ext?Math.max(2,+attr(ext,'cx')/officeSize*960/width):800, h:ext?Math.max(2,+attr(ext,'cy')/officeSize*targetHeight/height):70,
          rotation:(+attr(xfrm,'rot')||0)/60000, opacity:1, fill:fill(child(sp,'solidFill'))||(!child(sp,'noFill')&&Number(attr(referencedFill,'idx'))>0?fill(referencedFill):''), color:'#17213b', font:'Arial', size:32, text:'', link:extLink(prop)};
        if (type==='pic') {
          const rel=relations[attr(all(shape,'blip')[0],'embed')];
          o.type='image'; o.src=rel && asset(files,rel.target);
          if (!o.src) { warnings.add('Some pictures use unsupported image formats.'); return; }
        } else if (type==='graphicFrame') {
          const table=all(shape,'tbl')[0];
          if (!table) { warnings.add('Charts, media, and other advanced frames were omitted.'); return; }
          o.type='table'; o.rows=kids(table,'tr').map(row=>kids(row,'tc').map(cell=>text(child(cell,'txBody'))));
        } else {
          o.text=text(tx);
          const geom=attr(child(sp,'prstGeom'),'prst','rect');
          o.type=type==='cxnSp'?'line':o.text&&!o.fill?'text':geom==='ellipse'?'ellipse':geom==='rightArrow'?'arrow':'shape';
          if (type==='cxnSp') o.fill=fill(child(child(sp,'ln'),'solidFill'))||'#4f58bd';
          const para=kids(tx,'p').find(p=>p.textContent.trim())||child(tx,'p');
          const rp=child(child(para,'r'),'rPr')||child(child(para,'pPr'),'defRPr');
          o.size=clamp((+attr(rp,'sz')||(+attr(ph,'idx')?2200:2800))/75,8,120);
          o.font=attr(child(rp,'latin'),'typeface','Arial');
          o.color=fill(child(rp,'solidFill'))||o.color;
          o.bold=attr(rp,'b')==='1'; o.italic=attr(rp,'i')==='1';
          const align=attr(child(para,'pPr'),'algn');
          o.align=({l:'left',ctr:'center',r:'right',just:'justify'})[align]||'left';
          o.link=o.link||extLink(rp);
          if (all(tx,'r').length>1 && new Set(all(tx,'rPr').map(n=>new XMLSerializer().serializeToString(n))).size>1) warnings.add('Mixed formatting in a text box uses the first run’s formatting.');
        }
        shapeIds.set(attr(prop,'id'),o);
        slideResult.objects.push(o);
      });
      const record=kids(metadata,'slide').find(n=>attr(n,'path')===path);
      if(record){
        const nativeEffect=attr(record,'effect');
        if(transitions[nativeEffect]&&(nativeEffect===slideResult.transition||(nativeEffect==='smart'&&slideResult.transition==='fade'))){
          slideResult.transition=nativeEffect;
          slideResult.duration=clamp(+attr(record,'duration')||.5,.05,5);
        }
        kids(record,'object').forEach(n=>{
          const object=shapeIds.get(attr(n,'shape'));
          if(object&&attr(n,'name')===object.name){
            object.match=attr(n,'match')||object.match;
            object.opacity=attr(n,'opacity')===''?1:clamp(Number(attr(n,'opacity'))||0,0,1);
          }
        });
        slideResult.animations=kids(record,'effect').flatMap(n=>{
          const object=shapeIds.get(attr(n,'shape'));
          if(!object||attr(n,'name')!==object.name)return [];
          return [{id:uid(),target:object.id,effect:attr(n,'type'),start:attr(n,'start'),duration:+attr(n,'duration'),delay:+attr(n,'delay')}];
        });
      }
      if(transition&&slideResult.transition==='none')warnings.add('At least one slide transition is unsupported and will be removed on save.');
      return slideResult;
    });
    if (!slides.length) throw Error('No readable slides were found.');
    return {kind:'deck',ratio,slides,warnings:Array.from(warnings)};
  }
  function writeDeck(deck) {
    const pack=container();
    const type='application/vnd.openxmlformats-officedocument.presentationml.';
    const height=deck.ratio==='4:3'?720:540;
    const ns=' xmlns:a="'+drawing+'" xmlns:r="'+office+'" xmlns:p="'+pres+'"';
    const tree='<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
    const clr=value=>'<a:solidFill><a:srgbClr val="'+(color(value)||'FFFFFF')+'"/></a:solidFill>';
    const transform=o=>'<a:xfrm'+(o.rotation?' rot="'+units(o.rotation,60000)+'"':'')+'><a:off x="'+units(o.x,officeSize)+'" y="'+units(o.y,officeSize)+'"/><a:ext cx="'+Math.max(1,units(o.w,officeSize))+'" cy="'+Math.max(1,units(o.h,officeSize))+'"/></a:xfrm>';
    const main=pack.links();
    Object.keys(global.OfficeTemplate || {}).forEach(path=>{
      const data=global.OfficeTemplate[path], matching=path.match(/\/(slideMaster|slideLayout|notesMaster)\d+\.xml$/);
      const mime=matching?type+matching[1]+'+xml':/\/theme\d+\.xml$/.test(path)?'application/vnd.openxmlformats-officedocument.theme+xml':undefined;
      pack.save(path,data,mime);
    });
    const master=main.add('slideMaster','slideMasters/slideMaster1.xml');
    const notesMaster=main.add('notesMaster','notesMasters/notesMaster1.xml');
    function hyperlink(o,relationships) {
      if (safeURL(o.link)) return '<a:hlinkClick r:id="'+relationships.add('hyperlink',o.link,true)+'"/>';
      const link=String(o.link||'').match(/^slide:(\d+)$/);
      if (link && +link[1]>=1 && +link[1]<=deck.slides.length) return '<a:hlinkClick r:id="'+relationships.add('slide','slide'+link[1]+'.xml')+'" action="ppaction://hlinksldjump"/>';
      return '';
    }
    function tx(text,o) {
      const align=({left:'l',right:'r',center:'ctr',justify:'just'})[o.align]||'l';
      const rp=' sz="'+clamp(units(o.size||24,75),600,12000)+'"'+(o.bold?' b="1"':'')+(o.italic?' i="1"':'');
      return String(text||'').split('\n').map(line=>'<a:p><a:pPr algn="'+align+'"/><a:r><a:rPr'+rp+'>'+clr(o.color||'#17213b')+'<a:latin typeface="'+esc(o.font||'Arial')+'"/></a:rPr><a:t>'+esc(line)+'</a:t></a:r></a:p>').join('');
    }
    const effectMetadata=[];
    const refs=deck.slides.map((s,i)=>{
      const path='slides/slide'+(i+1)+'.xml', note='notesSlide'+(i+1)+'.xml', r=pack.links();
      r.add('slideLayout','../slideLayouts/slideLayout7.xml');
      r.add('notesSlide','../notesSlides/'+note);
      const background=pack.image(s.backgroundImage,'ppt');
      const bg='<p:bg><p:bgPr>'+(background?'<a:blipFill><a:blip r:embed="'+r.add('image','../media/'+background)+'"/><a:stretch><a:fillRect/></a:stretch></a:blipFill>':clr(s.bg))+'<a:effectLst/></p:bgPr></p:bg>';
      const content=s.objects.map((o,j)=>{
        const id=j+2, nv='<p:cNvPr id="'+id+'" name="'+esc(o.name||o.type)+'">'+hyperlink(o,r)+'</p:cNvPr>';
        if (o.type==='image') {
          const image=pack.image(o.src,'ppt');
          if (!image) return '';
          return '<p:pic><p:nvPicPr>'+nv+'<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="'+r.add('image','../media/'+image)+'"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>'+transform(o)+'<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>';
        }
        if (o.type==='table' && o.rows.length) {
          const cols=Math.max(...o.rows.map(row=>row.length),1);
          const frame='<p:xfrm><a:off x="'+units(o.x,officeSize)+'" y="'+units(o.y,officeSize)+'"/><a:ext cx="'+units(o.w,officeSize)+'" cy="'+units(o.h,officeSize)+'"/></p:xfrm>';
          const table='<a:tbl><a:tblPr firstRow="1" bandRow="1"/><a:tblGrid>'+Array.from({length:cols},()=>'<a:gridCol w="'+units(o.w/cols,officeSize)+'"/>').join('')+'</a:tblGrid>'+o.rows.map(row=>'<a:tr h="'+units(o.h/o.rows.length,officeSize)+'">'+Array.from({length:cols},(_,k)=>'<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>'+tx(row[k],o)+'</a:txBody><a:tcPr/></a:tc>').join('')+'</a:tr>').join('')+'</a:tbl>';
          return '<p:graphicFrame><p:nvGraphicFramePr>'+nv+'<p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>'+frame+'<a:graphic><a:graphicData uri="'+drawing+'/table">'+table+'</a:graphicData></a:graphic></p:graphicFrame>';
        }
        const geom=({ellipse:'ellipse',line:'line',arrow:'rightArrow'})[o.type]||'rect';
        const line=o.type==='line'?'<a:ln w="25400">'+clr(o.fill||'#4f58bd')+'</a:ln>':'<a:ln><a:noFill/></a:ln>';
        return '<p:sp><p:nvSpPr>'+nv+'<p:cNvSpPr'+(o.type==='text'?' txBox="1"':'')+'/><p:nvPr/></p:nvSpPr><p:spPr>'+transform(o)+'<a:prstGeom prst="'+geom+'"><a:avLst/></a:prstGeom>'+(o.fill&&o.type!=='line'?clr(o.fill):'<a:noFill/>')+line+'</p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0"/><a:lstStyle/>'+tx(o.text,o)+'</p:txBody></p:sp>';
      }).join('');
      const effect=transitionXML(s.transition);
      const shapes=new Map(s.objects.map((o,j)=>[o.id,{object:o,number:j+2}]));
      effectMetadata.push('<slide path="ppt/'+path+'" effect="'+esc(s.transition)+'" duration="'+esc(s.duration)+'">'+
        Array.from(shapes.values(),({object:o,number})=>'<object shape="'+number+'" name="'+esc(o.name||o.type)+'" match="'+esc(o.match)+'" opacity="'+esc(o.opacity)+'"/>').join('')+
        (s.animations||[]).flatMap(a=>{
          const matched=shapes.get(a.target);if(!matched)return [];
          return ['<effect shape="'+matched.number+'" name="'+esc(matched.object.name||matched.object.type)+'" type="'+esc(a.effect)+'" start="'+esc(a.start)+'" duration="'+esc(a.duration)+'" delay="'+esc(a.delay)+'"/>'];
        }).join('')+'</slide>');
      pack.save('ppt/'+path,'<p:sld'+ns+' showMasterSp="0"><p:cSld>'+bg+'<p:spTree>'+tree+content+'</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>'+(effect?'<p:transition spd="'+(s.duration<0.35?'fast':s.duration>0.8?'slow':'med')+'">'+effect+'</p:transition>':'')+'</p:sld>',type+'slide+xml');
      r.write('ppt/slides/_rels/slide'+(i+1)+'.xml.rels');
      const nr=pack.links(); nr.add('notesMaster','../notesMasters/notesMaster1.xml'); nr.add('slide','../'+path);
      pack.save('ppt/notesSlides/'+note,'<p:notes'+ns+'><p:cSld><p:spTree>'+tree+'<p:sp><p:nvSpPr><p:cNvPr id="2" name="Notes"/><p:cNvSpPr/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>'+tx(s.notes,{size:18})+'</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>',type+'notesSlide+xml');
      nr.write('ppt/notesSlides/_rels/'+note+'.rels');
      return '<p:sldId id="'+(256+i)+'" r:id="'+main.add('slide',path)+'"/>';
    }).join('');
    pack.save('ppt/presentation.xml','<p:presentation'+ns+'><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="'+master+'"/></p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="'+notesMaster+'"/></p:notesMasterIdLst><p:sldIdLst>'+refs+'</p:sldIdLst><p:sldSz cx="'+960*officeSize+'" cy="'+height*officeSize+'"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>',type+'presentation.main+xml');
    pack.save('customXml/stillroom-effects.xml','<effects xmlns="urn:stillroom:effects:1">'+effectMetadata.join('')+'</effects>','application/xml');
    main.add('customXml','../customXml/stillroom-effects.xml');
    main.write('ppt/_rels/presentation.xml.rels');
    return pack.finish('ppt/presentation.xml');
  }

  global.Office = {readDoc,writeDoc,readDeck,writeDeck,safeURL,uid,toData,clamp,transitions:Object.freeze(transitions)};
})(window);
