/* Manual flag editor: independent, non-destructive layers and source crops. */
const manualAssets=new Map(),cropCache=new Map(),customArtImages=new Map();
let selectedLayer=null,drag=null,cropState=null,cropDrag=null,cropLoad=0,cropImage=null,shapeColor='#e43a49';
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const newManual=()=>({bg:{type:'flag',code:state.sources[0].code},layers:[]});
const manualHistory=createManualHistory(40);
let historyOwner=null;
function ensureManual(){
 if(!state.manual||!Array.isArray(state.manual.layers))state.manual=newManual();
 if(historyOwner!==state.manual){
  historyOwner=state.manual;
  selectedLayer=state.manual.layers.at(-1)?.id||null;
  manualHistory.reset(state.manual,selectedLayer);
 }
 return state.manual;
}
function syncHistoryButtons(){
 $('manualUndo').disabled=!!drag||!manualHistory.canUndo;
 $('manualRedo').disabled=!!drag||!manualHistory.canRedo;
}
function stepManualHistory(direction){
 if(state.mode!=='manual'||drag)return false;
 ensureManual();
 const snapshot=manualHistory[direction]();if(!snapshot)return false;
 state.manual=historyOwner=snapshot.manual;selectedLayer=snapshot.selected;
 syncHistoryButtons();scheduleRender();
 toast(direction==='undo'?'Действие отменено':'Действие повторено');
 return true;
}
$('manualUndo').onclick=()=>stepManualHistory('undo');
$('manualRedo').onclick=()=>stepManualHistory('redo');
document.addEventListener('keydown',e=>{
 if(e.defaultPrevented||e.isComposing||e.repeat||!(e.ctrlKey||e.metaKey)||e.altKey||document.querySelector('dialog[open]'))return;
 const target=e.target;
 if(target?.closest?.('textarea,[contenteditable="true"],input:not([type="range"])'))return;
 const key=e.key.toLowerCase(),direction=(key==='z'||e.code==='KeyZ')?(e.shiftKey?'redo':'undo'):(key==='y'||e.code==='KeyY')?'redo':null;
 if(direction&&stepManualHistory(direction))e.preventDefault();
});
const customArtInput=$('customArtFile'),customArtButton=$('addCustomArt');
customArtButton.onclick=()=>customArtInput.click();
customArtInput.onchange=async()=>{
 const file=customArtInput.files?.[0];customArtInput.value='';
 if(!file||state.mode!=='manual'||customArtButton.disabled)return;
 const owner=ensureManual();
 customArtButton.disabled=true;
 try{
  const {data,aspect}=await normalizeCustomArt(file);
  if(state.mode!=='manual'||state.manual!==owner)return;
  if(owner.layers.length>=200||owner.layers.reduce((n,l)=>n+(l.type==='customArt'?l.art.length:0),data.length)>customArtDraftLimit)
   throw Error('В этом флаге уже много картинок. Удали один из гербов и попробуй снова.');
  await loadCustomArt(data);
  if(state.mode!=='manual'||state.manual!==owner)return;
  const title=(file.name.replace(/\.[^.]+$/,'').trim()||'Картинка').slice(0,56);
  const layer={id:uid(),type:'customArt',art:data,title:'Герб · '+title,aspect,scale:Math.min(32,40/aspect),x:.5,y:.5,rotation:0,opacity:100};
  owner.layers.push(layer);selectedLayer=layer.id;manualEdit();toast('Герб добавлен');
 }catch(e){if(state.mode==='manual'&&state.manual===owner)toast(e.message||'Не удалось добавить герб')}
 finally{customArtButton.disabled=false}
};
async function loadCustomArt(data){
 if(!validCustomArt(data))return null;
 if(customArtImages.has(data))return customArtImages.get(data);
 const image=await decodeCustomArt(data);
 customArtImages.set(data,image);
 return image;
}
async function addRealSymbol(code){
 if(state.mode!=='manual')enterManual();
 const owner=ensureManual();
 try{let im=await getSymbol(code),kind=im?'symbol':'crop';
  if(!im){im=await getFlag(code);manualAssets.set(code,im)}
  if(state.mode!=='manual'||state.manual!==owner)return;
  const aspect=(im.naturalHeight||im.height)/(im.naturalWidth||im.width);
  const l={id:uid(),type:kind,code,title:(kind==='symbol'?'Символ · ':'Рисунок · ')+name(code),aspect,scale:Math.min(35,42/aspect),x:.5,y:.5,rotation:0,opacity:100};
  if(kind==='crop'){l.rect={x:0,y:0,w:1,h:1};l.remove=[];l.tolerance=35}
  ensureManual().layers.push(l);selectedLayer=l.id;manualEdit()
 }catch(e){toast('Не удалось загрузить элемент')}
}
async function addTerritory(code){
 if(!hasTerritory(code)){toast('Контур этой территории пока недоступен');return}
 if(state.mode!=='manual')enterManual();
 const owner=ensureManual();
 try{const img=await getFlag(code);if(state.mode!=='manual'||state.manual!==owner)return;manualAssets.set(code,img);
 const art=territoryArtwork(code,img,'flag'),aspect=art.height/art.width;
 const l={id:uid(),type:'territory',code,title:'Территория · '+name(code)+(territoryYear(code)?' ('+territoryYear(code)+')':''),style:'flag',color:'#d6ae47',aspect,scale:Math.min(38,42/aspect),x:.5,y:.5,rotation:0,opacity:100};
 ensureManual().layers.push(l);selectedLayer=l.id;manualEdit()
 }catch(e){toast('Не удалось загрузить территорию')}
}
function enterManual(){state.mode='manual';delete state.legacy;ensureManual();controls();render()}
const activeLayer=()=>state.manual?.layers.find(l=>l.id===selectedLayer);
function setSelected(id){selectedLayer=id;manualHistory.select(id);drawManualUI();updateOutline()}
function cropKey(layer){return JSON.stringify([layer.code,layer.rect,layer.remove,layer.tolerance])}
function extractCrop(img,rect,remove=[],tol=35){
 const c=document.createElement('canvas'),iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;
 const sx=clamp(Math.round(rect.x*iw),0,iw-1),sy=clamp(Math.round(rect.y*ih),0,ih-1),sw=clamp(Math.round(rect.w*iw),1,iw-sx),sh=clamp(Math.round(rect.h*ih),1,ih-sy);
 c.width=sw;c.height=sh;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,sx,sy,sw,sh,0,0,sw,sh);
 if(remove.length){const data=x.getImageData(0,0,sw,sh),d=data.data;for(let i=0;i<d.length;i+=4){let best=Infinity;for(const col of remove){const ds=(d[i]-col[0])**2+(d[i+1]-col[1])**2+(d[i+2]-col[2])**2;best=Math.min(best,ds)}const distance=Math.sqrt(best);if(distance<=tol)d[i+3]=0;else if(distance<tol+17)d[i+3]=Math.round(d[i+3]*(distance-tol)/17)}x.putImageData(data,0,0)}
 return c
}
function getCrop(layer){const key=cropKey(layer);let result=cropCache.get(key);if(!result){const im=manualAssets.get(layer.code);if(!im)return null;result=extractCrop(im,layer.rect,layer.remove,layer.tolerance);cropCache.set(key,result);if(cropCache.size>100)cropCache.delete(cropCache.keys().next().value)}return result}
async function prepareManual(s){if(!s.manual)return;const m=s.manual,codes=[...(m.bg?.type==='flag'?[m.bg.code]:[]),...m.layers.filter(l=>l.type==='crop'||l.type==='territory').map(l=>l.code)];await Promise.all([...new Set(codes)].map(async code=>{if(!manualAssets.has(code))manualAssets.set(code,await getFlag(code))}));for(const l of m.layers)if(l.type==='crop')getCrop(l);await Promise.all(m.layers.filter(l=>l.type==='symbol').map(l=>getSymbol(l.code)));const art=new Set(m.layers.filter(l=>l.type==='customArt').map(l=>l.art));await Promise.all([...art].map(data=>loadCustomArt(data).catch(()=>null)));for(const data of customArtImages.keys()){if(customArtImages.size<=32)break;if(!art.has(data))customArtImages.delete(data)}}
function layerDimensions(l){const w=W*l.scale/100;return{w,h:w*(l.aspect||1)}}
function renderManual(s){const m=s.manual;if(!m)return;ctx.clearRect(0,0,W,H);ctx.fillStyle=m.bg.type==='color'?m.bg.color:'#ffffff';ctx.fillRect(0,0,W,H);if(m.bg.type==='flag'){const im=manualAssets.get(m.bg.code);if(im)ctx.drawImage(im,0,0,W,H)}
 for(const l of m.layers){const {w,h}=layerDimensions(l);ctx.save();ctx.translate(l.x*W,l.y*H);ctx.rotate(l.rotation*Math.PI/180);ctx.globalAlpha=(l.opacity??100)/100;
  if(l.type==='customArt'){const img=customArtImages.get(l.art);if(img)ctx.drawImage(img,-w/2,-h/2,w,h)}
  else if(l.type==='crop'||l.type==='symbol'||l.type==='territory'){const img=l.type==='territory'?territoryArtwork(l.code,manualAssets.get(l.code),l.style,l.color):l.type==='symbol'?symbolAssets.get(l.code):getCrop(l);if(img)ctx.drawImage(img,-w/2,-h/2,w,h)}
  else{ctx.fillStyle=l.color||'#fff';ctx.beginPath();
   if(l.shape==='circle')ctx.ellipse(0,0,w/2,h/2,0,0,Math.PI*2);
   else if(l.shape==='star'){for(let i=0;i<10;i++){let a=-Math.PI/2+i*Math.PI/5,rad=i%2?.42:1;let x=Math.cos(a)*w/2*rad,y=Math.sin(a)*h/2*rad;i?ctx.lineTo(x,y):ctx.moveTo(x,y)}ctx.closePath()}
   else if(l.shape==='triangle'){ctx.moveTo(-w/2,-h/2);ctx.lineTo(w/2,0);ctx.lineTo(-w/2,h/2);ctx.closePath()}
   else if(l.shape==='cross'){ctx.rect(-w/6,-h/2,w/3,h);ctx.rect(-w/2,-h/6,w,h/3)}
   else if(l.shape==='diamond'){ctx.moveTo(0,-h/2);ctx.lineTo(w/2,0);ctx.lineTo(0,h/2);ctx.lineTo(-w/2,0);ctx.closePath()}
   else ctx.rect(-w/2,-h/2,w,h);
   ctx.fill()
  }ctx.restore()
 }ctx.globalAlpha=1
}
function updateOutline(){const el=$('selectionOutline'),l=state.mode==='manual'?activeLayer():null;if(!l){el.hidden=true;return}const {w,h}=layerDimensions(l);el.hidden=false;el.style.left=(l.x*100-w/W*50)+'%';el.style.top=(l.y*100-h/H*50)+'%';el.style.width=w/W*100+'%';el.style.height=h/H*100+'%';el.style.transform='rotate('+l.rotation+'deg)'}
function redrawManual(){if(state.mode!=='manual')return;renderManual(state);updateOutline()}
function syncManual(){const manual=state.mode==='manual';$('manualTools').hidden=!manual;$('manualMode').classList.toggle('active',manual);$('manualQuick').hidden=manual;$('variant').hidden=manual;$('autoDesign').hidden=manual;document.querySelector('.canvas-wrap').classList.toggle('editing',manual);if(manual){ensureManual();if(!activeLayer())selectedLayer=state.manual.layers.at(-1)?.id||null;manualHistory.select(selectedLayer);drawManualUI();syncHistoryButtons()}updateOutline()}
function manualEdit(){
 if(state.mode!=='manual')return;
 manualHistory.commit(ensureManual(),selectedLayer);
 syncHistoryButtons();
 scheduleRender();
}
function drawManualUI(){
 if(state.mode!=='manual')return;const m=ensureManual(),sourceButtons=$('sourceElements');sourceButtons.replaceChildren();
 for(const s of state.sources){let b=document.createElement('button');b.className='tool-btn';b.textContent=name(s.code);b.onclick=()=>openCrop(s.code);sourceButtons.append(b)}
 $('bgColor').value=m.bg.type==='color'?m.bg.color:'#ffffff';const list=$('layerList');list.replaceChildren();
 if(!m.layers.length){let d=document.createElement('div');d.className='manual-alert';d.textContent='Выбери флаг, вырежи нужный элемент и добавь его сюда.';list.append(d)}
 for(let i=m.layers.length-1;i>=0;i--){const l=m.layers[i],row=document.createElement('div');row.className='layer-item'+(selectedLayer===l.id?' active':'');row.tabIndex=0;row.setAttribute('role','button');row.setAttribute('aria-label','Выбрать слой '+l.title);row.onclick=()=>setSelected(l.id);row.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSelected(l.id)}};const im=document.createElement('img');im.alt='';if(l.type==='customArt'){if(validCustomArt(l.art))im.src=l.art;im.style.objectFit='contain'}else if(l.type==='territory'){const preview=manualAssets.has(l.code)?territoryArtwork(l.code,manualAssets.get(l.code),l.style,l.color):null;if(preview)im.src=preview.toDataURL('image/png')}else if(l.type==='crop'||l.type==='symbol'){const preview=l.type==='crop'?getCrop(l):null;im.src=l.type==='symbol'?'symbols/'+l.code+'.png':preview?preview.toDataURL('image/png'):url(l.code)}else{im.style.background=l.color;im.style.border='1px solid #14213a22'};
  const title=document.createElement('strong');title.textContent=l.title;
  const actions=document.createElement('div');actions.className='layer-actions';
  const btn=(text,label,disabled,fn)=>{const b=document.createElement('button');b.textContent=text;b.title=label;b.setAttribute('aria-label',label);b.disabled=disabled;b.onclick=e=>{e.stopPropagation();fn()};return b};
  actions.append(btn('↑','Поднять слой',i===m.layers.length-1,()=>{[m.layers[i],m.layers[i+1]]=[m.layers[i+1],m.layers[i]];manualEdit()}),btn('↓','Опустить слой',i===0,()=>{[m.layers[i],m.layers[i-1]]=[m.layers[i-1],m.layers[i]];manualEdit()}),btn('×','Удалить слой',false,()=>{m.layers.splice(i,1);if(selectedLayer===l.id)selectedLayer=m.layers.at(-1)?.id||null;manualEdit()}));
  row.append(im,title,actions);list.append(row)
 }
 const props=$('layerProperties');props.replaceChildren();let l=activeLayer();if(!l){const d=document.createElement('div');d.className='manual-alert';d.textContent='Добавь или выбери элемент.';props.append(d);return}
 const defs=[['x','По X',0,100,Math.round(l.x*100),'%'],['y','По Y',0,100,Math.round(l.y*100),'%'],['scale','Размер',3,150,l.scale,'%'],['rotation','Поворот',-180,180,l.rotation,'°'],['opacity','Прозрачность',10,100,l.opacity??100,'%']];
 defs.forEach(([key,label,min,max,value,unit])=>{const row=document.createElement('div');row.className='prop-row';const lab=document.createElement('label');lab.htmlFor='prop-'+key;lab.textContent=label;const range=document.createElement('input');range.type='range';range.min=min;range.max=max;range.value=value;range.id='prop-'+key;const out=document.createElement('output');out.textContent=Math.round(value)+unit;range.oninput=()=>{l[key]=['x','y'].includes(key)?+range.value/100:+range.value;out.textContent=range.value+unit;redrawManual()};range.onchange=()=>manualEdit();row.append(lab,range,out);props.append(row)});
 if(l.type==='territory'){
  const wrap=document.createElement('div');wrap.className='editor-toolbar';
  for(const [style,label] of [['flag','Флаг внутри'],['solid','Один цвет']]){const b=document.createElement('button');b.className='tool-btn'+(l.style===style?' active':'');b.textContent=label;b.onclick=()=>{l.style=style;manualEdit()};wrap.append(b)}
  props.append(wrap)
 }
 if(l.type==='shape'||l.type==='territory'){let label=document.createElement('label');label.className='color-control';label.textContent='Цвет элемента ';let color=document.createElement('input');color.type='color';color.value=l.color;color.oninput=()=>{l.color=color.value;if(l.type==='territory')l.style='solid';redrawManual()};color.onchange=manualEdit;label.append(color);props.append(label)}
}
$('manualMode').onclick=enterManual;$('manualQuick').onclick=enterManual;
$('addElement').onclick=()=>openCrop(state.sources[0].code);
$('baseBackground').onclick=()=>{ensureManual().bg={type:'flag',code:state.sources[0].code};manualEdit()};
$('bgColor').oninput=e=>{ensureManual().bg={type:'color',color:e.target.value};redrawManual()};$('bgColor').onchange=manualEdit;
const shapes=[['rectangle','▬','Полоса',.25,85],['circle','●','Круг',1,22],['star','★','Звезда',1,25],['triangle','◀','Треугольник',1,35],['cross','✚','Крест',1,28],['diamond','◆','Ромб',.8,28]];
const shapeLabel=document.createElement('label');shapeLabel.className='color-control';shapeLabel.textContent='Фигуры ';let shapePicker=document.createElement('input');shapePicker.type='color';shapePicker.value=shapeColor;shapePicker.oninput=()=>shapeColor=shapePicker.value;shapeLabel.append(shapePicker);$('shapeOptions').append(shapeLabel);
for(const [shape,icon,label,aspect,scale] of shapes){let b=document.createElement('button');b.className='tool-btn';b.textContent=icon;b.title=label;b.setAttribute('aria-label','Добавить '+label);b.onclick=()=>{const l={id:uid(),type:'shape',shape,title:label,color:shapeColor,aspect,scale,x:.5,y:.5,rotation:0,opacity:100};ensureManual().layers.push(l);selectedLayer=l.id;manualEdit()};$('shapeOptions').append(b)}
function point(event,c){const r=c.getBoundingClientRect();return{x:clamp((event.clientX-r.left)/r.width,0,1),y:clamp((event.clientY-r.top)/r.height,0,1)}}
function hitLayer(p,l){const dx=(p.x-l.x)*W,dy=(p.y-l.y)*H,a=-l.rotation*Math.PI/180,x=dx*Math.cos(a)-dy*Math.sin(a),y=dx*Math.sin(a)+dy*Math.cos(a),{w,h}=layerDimensions(l);return Math.abs(x)<=w/2&&Math.abs(y)<=h/2}
canvas.addEventListener('pointerdown',e=>{if(state.mode!=='manual'||!e.isPrimary)return;const p=point(e,canvas),m=ensureManual();const l=[...m.layers].reverse().find(l=>hitLayer(p,l));if(!l){setSelected(null);return}setSelected(l.id);drag={id:l.id,owner:m,x:l.x,y:l.y,dx:p.x-l.x,dy:p.y-l.y,pointer:e.pointerId};syncHistoryButtons();canvas.setPointerCapture(e.pointerId);document.querySelector('.canvas-wrap').classList.add('dragging');e.preventDefault()});
canvas.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.pointer||state.mode!=='manual'||state.manual!==drag.owner)return;const l=drag.owner.layers.find(x=>x.id===drag.id);if(!l)return;const p=point(e,canvas);l.x=clamp(p.x-drag.dx,0,1);l.y=clamp(p.y-drag.dy,0,1);redrawManual();const rx=$('prop-x'),ry=$('prop-y');if(rx){rx.value=Math.round(l.x*100);rx.nextElementSibling.textContent=rx.value+'%'}if(ry){ry.value=Math.round(l.y*100);ry.nextElementSibling.textContent=ry.value+'%'}});
function finishDrag(e){
 if(!drag||e.pointerId!==drag.pointer)return;
 const moving=drag;drag=null;
 document.querySelector('.canvas-wrap').classList.remove('dragging');
 if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
 if(state.mode!=='manual'||state.manual!==moving.owner){syncHistoryButtons();return;}
 if(e.type==='pointercancel'){
  const l=moving.owner.layers.find(x=>x.id===moving.id);
  if(l){l.x=moving.x;l.y=moving.y;}
 }
 manualEdit();
}
canvas.addEventListener('pointerup',finishDrag);canvas.addEventListener('pointercancel',finishDrag);
canvas.addEventListener('lostpointercapture',finishDrag);
// Source crop dialog
const cropCanvas=$('cropCanvas'),cropCtx=cropCanvas.getContext('2d',{willReadFrequently:true});
async function openCrop(code){if(state.mode!=='manual')enterManual();const id=++cropLoad;cropImage=null;cropState={code,rect:{x:.25,y:.2,w:.5,h:.6},remove:[],tolerance:35,sampling:false};$('cropTitle').textContent='Элемент: '+name(code);$('tolerance').value='35';$('toleranceValue').textContent='35';$('insertCrop').disabled=true;$('insertSymbol').hidden=false;$('insertTerritory').hidden=!hasTerritory(code);$('insertTerritory').textContent='Контур территории'+(territoryYear(code)?' · '+territoryYear(code):'');$('insertSymbol').textContent=symbolIndex[code]&&!fieldOnlySymbols.has(code)?'Готовый символ':'Весь рисунок';$('cropPreview').removeAttribute('src');cropCtx.clearRect(0,0,cropCanvas.width,cropCanvas.height);const selector=$('cropCountries');selector.replaceChildren();for(const s of state.sources){let b=document.createElement('button');b.className='tool-btn'+(s.code===code?' active':'');b.textContent=name(s.code);b.onclick=()=>openCrop(s.code);selector.append(b)}if(!$('cropDialog').open)$('cropDialog').showModal();try{const im=await getFlag(code);if(id!==cropLoad)return;cropImage=im;manualAssets.set(code,im);cropCanvas.width=640;cropCanvas.height=Math.round(640*im.naturalHeight/im.naturalWidth);drawCrop()}catch(e){if(id===cropLoad)toast(e.message)}}
function drawCrop(){if(!cropImage||!cropState)return;const w=cropCanvas.width,h=cropCanvas.height,r=cropState.rect;cropCtx.clearRect(0,0,w,h);cropCtx.drawImage(cropImage,0,0,w,h);if(!cropState.sampling){cropCtx.fillStyle='rgba(10,16,30,.5)';cropCtx.fillRect(0,0,w,r.y*h);cropCtx.fillRect(0,(r.y+r.h)*h,w,h-(r.y+r.h)*h);cropCtx.fillRect(0,r.y*h,r.x*w,r.h*h);cropCtx.fillRect((r.x+r.w)*w,r.y*h,w-(r.x+r.w)*w,r.h*h);cropCtx.strokeStyle='#fff';cropCtx.lineWidth=3;cropCtx.strokeRect(r.x*w,r.y*h,r.w*w,r.h*h);cropCtx.strokeStyle='#5149e7';cropCtx.lineWidth=1.5;cropCtx.setLineDash([6,3]);cropCtx.strokeRect(r.x*w,r.y*h,r.w*w,r.h*h);cropCtx.setLineDash([])}$('sampleMode').classList.toggle('active',cropState.sampling);$('sampleMode').textContent=cropState.sampling?'Нажми на цвет на флаге':'Удалить цвет фона';const samples=$('cropSamples');samples.replaceChildren(...cropState.remove.map(c=>{let s=document.createElement('span');s.className='sample';s.style.background=css(c);s.title=hex(c);return s}));$('clearSamples').disabled=!cropState.remove.length;
 if(cropDrag)return;if(r.w>.008&&r.h>.008){try{const result=extractCrop(cropImage,r,cropState.remove,cropState.tolerance);$('cropPreview').src=result.toDataURL('image/png');$('insertCrop').disabled=false}catch{$('insertCrop').disabled=true}}else $('insertCrop').disabled=true
}
const presets=[['Весь флаг',{x:0,y:0,w:1,h:1}],['Центр',{x:.25,y:.2,w:.5,h:.6}],['Левый угол',{x:0,y:0,w:.5,h:.5}],['Верхняя треть',{x:0,y:0,w:1,h:1/3}],['Нижняя треть',{x:0,y:2/3,w:1,h:1/3}]];
for(const [label,rect] of presets){let b=document.createElement('button');b.className='tool-btn';b.textContent=label;b.onclick=()=>{if(!cropState)return;cropState.rect={...rect};cropState.sampling=false;drawCrop()};$('cropPresets').append(b)}
$('sampleMode').onclick=()=>{if(!cropState)return;cropState.sampling=!cropState.sampling;drawCrop()};
$('clearSamples').onclick=()=>{if(!cropState)return;cropState.remove=[];cropState.sampling=false;drawCrop()};
$('tolerance').oninput=e=>{if(!cropState)return;cropState.tolerance=+e.target.value;$('toleranceValue').textContent=e.target.value;drawCrop()};
cropCanvas.addEventListener('pointerdown',e=>{if(!cropImage||!e.isPrimary)return;const p=point(e,cropCanvas);if(cropState.sampling){const w=cropCanvas.width,h=cropCanvas.height,d=cropCtx.getImageData(clamp(Math.floor(p.x*w),0,w-1),clamp(Math.floor(p.y*h),0,h-1),1,1).data;let col=[d[0],d[1],d[2]];if(!cropState.remove.some(v=>dist(v,col)<8))cropState.remove.push(col);cropState.sampling=false;drawCrop();return}cropDrag={x:p.x,y:p.y,pointer:e.pointerId};cropCanvas.setPointerCapture(e.pointerId);e.preventDefault()});
cropCanvas.addEventListener('pointermove',e=>{if(!cropDrag||e.pointerId!==cropDrag.pointer)return;const p=point(e,cropCanvas);cropState.rect={x:Math.min(p.x,cropDrag.x),y:Math.min(p.y,cropDrag.y),w:Math.abs(p.x-cropDrag.x),h:Math.abs(p.y-cropDrag.y)};drawCrop()});
function finishCrop(e){if(!cropDrag||e.pointerId!==cropDrag.pointer)return;cropDrag=null;if(cropCanvas.hasPointerCapture(e.pointerId))cropCanvas.releasePointerCapture(e.pointerId);drawCrop()}
cropCanvas.addEventListener('pointerup',finishCrop);cropCanvas.addEventListener('pointercancel',finishCrop);
$('cropClose').onclick=()=>$('cropDialog').close();
$('cropDialog').addEventListener('close',()=>{cropLoad++;cropDrag=null});
$('insertTerritory').onclick=()=>{if(!cropState)return;const code=cropState.code;$('cropDialog').close();addTerritory(code)};
$('insertSymbol').onclick=()=>{if(!cropState)return;const code=cropState.code;$('cropDialog').close();addRealSymbol(code)};
$('cropAsBackground').onclick=()=>{if(!cropState)return;ensureManual().bg={type:'flag',code:cropState.code};$('cropDialog').close();manualEdit()};
$('insertCrop').onclick=()=>{if(!cropImage||!cropState)return;const crop=extractCrop(cropImage,cropState.rect,cropState.remove,cropState.tolerance),aspect=crop.height/crop.width;const l={id:uid(),type:'crop',code:cropState.code,title:'Элемент · '+name(cropState.code),rect:{...cropState.rect},remove:clone(cropState.remove),tolerance:cropState.tolerance,aspect,scale:Math.min(42,45/aspect),x:.5,y:.5,rotation:0,opacity:100};cropCache.set(cropKey(l),crop);ensureManual().layers.push(l);selectedLayer=l.id;$('cropDialog').close();manualEdit()};
function manualAfterRender(imgs,s){if(state.mode!=='manual')return;drawManualUI();updateOutline();const target=$('manualPalette'),seen=[];target.replaceChildren();let label=document.createElement('span');label.textContent='Цвета исходных флагов:';target.append(label);for(let i=0;i<imgs.length;i++)for(const p of palette(imgs[i],s.sources[i].code).slice(0,4)){if(seen.some(c=>dist(c,p.c)<35))continue;seen.push(p.c);const b=document.createElement('button');const color=hex(p.c);b.style.background=color;b.title=name(s.sources[i].code)+': '+color;b.setAttribute('aria-label','Выбрать цвет '+color);b.onclick=()=>{shapeColor=color;shapePicker.value=color;const l=activeLayer();if(l?.type==='shape'||l?.type==='territory'){l.color=color;if(l.type==='territory')l.style='solid';redrawManual();manualEdit()}else toast('Цвет выбран для следующей фигуры')};target.append(b)}}
syncManual();
