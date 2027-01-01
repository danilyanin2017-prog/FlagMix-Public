const $=id=>document.getElementById(id);
const displayNames=new Intl.DisplayNames(['ru'],{type:'region'}),englishNames=new Intl.DisplayNames(['en'],{type:'region'});
const countries=[...countryCodes.map(code=>({code,name:displayNames.of(code.toUpperCase()),en:englishNames.of(code.toUpperCase()),historical:false})),...(typeof historicalFlags!=='undefined'?historicalFlags.map(x=>({...x,historical:true})):[])].sort((a,b)=>a.name.localeCompare(b.name,'ru'));
const flagInfo=code=>countries.find(c=>c.code===code);
const name=code=>countries.find(c=>c.code===code)?.name||code.toUpperCase();
const url=code=>'flags/'+code+'.png', fallback=code=>code.startsWith('h-')?url(code):'https://flagcdn.com/w640/'+code+'.png';
const flags=new Map(),palettes=new Map(),canvas=$('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true}),W=canvas.width,H=canvas.height;
const modes=[['fusion','Гибрид','Основа и настоящие символы других стран'],['palette','Перерождение','Новые цвета основы и символы всех стран'],['union','Федерация','Общие цвета и реальные гербы'],['emblem','Новая эмблема','Композиция из оригинальных символов'],['territory','Территории','Силуэты стран в цветах их флагов'],['atlas','Союз на карте','Страны на своих местах и в одном масштабе']];
let state={sources:[{code:'fr',weight:100},{code:'jp',weight:80},{code:'br',weight:80}],mode:'fusion',seed:0},slot=-1,ticket=0,ready=false,toastTimer;let saved=[];
try{const data=JSON.parse(localStorage.getItem('flagmix.collection')||'[]');if(Array.isArray(data))saved=data.filter(x=>x.id&&x.state&&x.image)}catch{}
function saveDraft(){try{localStorage.setItem('flagmix.draft.v1',JSON.stringify(state))}catch{}}
function validDraft(d){
 if(d?.atlasYear!=null&&!atlasYearValid(d.atlasYear))return false;
 if(!d||!Array.isArray(d.sources)||d.sources.length<2||d.sources.length>10||!d.sources.every(s=>s&&flagInfo(s.code)&&Number.isFinite(s.weight)&&s.weight>=0&&s.weight<=100)||new Set(d.sources.map(s=>s.code)).size!==d.sources.length||!['manual',...modes.map(m=>m[0])].includes(d.mode))return false;
 if(d.manual){const m=d.manual;if(!m.bg||!['flag','color'].includes(m.bg.type)||(m.bg.type==='flag'&&!flagInfo(m.bg.code))||!Array.isArray(m.layers)||m.layers.length>200)return false;
  if(!m.layers.every(l=>l&&['crop','symbol','shape','territory','customArt'].includes(l.type)&&[l.x,l.y,l.aspect,l.scale,l.rotation].every(Number.isFinite)&&l.aspect>0&&l.scale>0&&(l.type==='customArt'?validCustomArt(l.art):l.type==='shape'||flagInfo(l.code))&&(l.type!=='territory'||hasTerritory(l.code))&&(l.type!=='crop'||(l.rect&&[l.rect.x,l.rect.y,l.rect.w,l.rect.h].every(Number.isFinite)&&l.rect.w>0&&l.rect.h>0))))return false
  if(m.layers.reduce((n,l)=>n+(l.type==='customArt'?l.art.length:0),0)>customArtDraftLimit)return false;
 }
 return true
}
try{const draft=JSON.parse(localStorage.getItem('flagmix.draft.v1')||'null');if(validDraft(draft))state=draft}catch{}
window.addEventListener('pagehide',saveDraft);

const clone=x=>JSON.parse(JSON.stringify(x));
function imgError(img,code){if(!img.dataset.fallback){img.dataset.fallback='1';img.src=fallback(code)}}
function flagImg(code){const im=new Image();im.alt=name(code);im.src=url(code);im.onerror=()=>imgError(im,code);return im}
function getFlag(code){if(flags.has(code))return flags.get(code);const promise=new Promise((resolve,reject)=>{const img=new Image();img.crossOrigin='anonymous';img.onload=()=>resolve(img);img.onerror=()=>{if(!img.dataset.fallback){img.dataset.fallback='1';img.src=fallback(code)}else reject(Error('Не удалось загрузить флаг: '+name(code)))};img.src=url(code)});flags.set(code,promise);promise.catch(()=>flags.delete(code));return promise}
const dist=(a,b)=>Math.sqrt(a.reduce((sum,n,i)=>sum+(n-b[i])**2,0));
const sat=c=>Math.max(...c)-Math.min(...c);
const lum=c=>.2126*c[0]+.7152*c[1]+.0722*c[2];
const css=c=>'rgb('+c.map(n=>Math.round(n)).join(',')+')';
const hex=c=>'#'+c.map(n=>Math.round(n).toString(16).padStart(2,'0')).join('');
const white=[250,247,233],navy=[21,32,55];
function random(seed){let n=(seed+1)*1013904223>>>0;return()=>{n=(1664525*n+1013904223)>>>0;return n/4294967296}}
function palette(img,code){if(code&&palettes.has(code))return palettes.get(code);const c=document.createElement('canvas');c.width=96;c.height=64;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0,96,64);const pixels=x.getImageData(0,0,96,64).data;let bins=new Map();for(let i=0;i<pixels.length;i+=4){if(pixels[i+3]<128)continue;const col=[pixels[i],pixels[i+1],pixels[i+2]],key=col.map(v=>Math.round(v/32)).join(',');const bin=bins.get(key)||{sum:[0,0,0],n:0};bin.n++;col.forEach((v,j)=>bin.sum[j]+=v);bins.set(key,bin)}let colors=[...bins.values()].map(({sum,n})=>({c:sum.map(v=>Math.round(v/n)),n})).sort((a,b)=>b.n-a.n);let merged=[];for(const col of colors){const near=merged.find(x=>dist(x.c,col.c)<48);if(near){near.c=near.c.map((v,i)=>Math.round((v*near.n+col.c[i]*col.n)/(near.n+col.n)));near.n+=col.n}else merged.push(col)}merged=merged.sort((a,b)=>b.n-a.n).filter((x,i)=>i===0||x.n>18).slice(0,7);if(code)palettes.set(code,merged);return merged}
function signature(p,offset=0){const chrom=p.filter(x=>sat(x.c)>45).sort((a,b)=>(b.n*(.75+sat(b.c)/255))-(a.n*(.75+sat(a.c)/255)));return (chrom.length?chrom[offset%chrom.length]:p[offset%p.length]).c}
function collectPalette(src,ps,seed){const candidates=[];src.forEach((s,i)=>ps[i].forEach((p,j)=>candidates.push({c:p.c,score:p.n*(.25+s.weight/100)*(i===0?1.05:1)+(j===0?90:0),i})));candidates.sort((a,b)=>b.score-a.score);let result=[];const priority=src.map((s,i)=>i).sort((a,b)=>src[b].weight-src[a].weight);for(let j=0;j<src.length;j++){let i=priority[(j+seed)%src.length];const c=signature(ps[i],Math.floor(seed/2));if(!result.some(x=>dist(x,c)<45))result.push(c)}for(const p of candidates){if(!result.some(c=>dist(c,p.c)<58))result.push(p.c)}if(result.length<2)result.push(lum(result[0])>125?navy:white);return result.slice(0,12)}
function contrasting(bg,p){return [...p,white,navy].sort((a,b)=>Math.abs(lum(b)-lum(bg))-Math.abs(lum(a)-lum(bg)))[0]}
function fill(color,x,y,w,h){ctx.fillStyle=css(color);ctx.fillRect(x,y,w,h)}
function poly(points,color){ctx.fillStyle=css(color);ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fill()}
function circle(x,y,r,color){ctx.fillStyle=css(color);ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill()}
const symbolAssets=new Map(),symbolLoads=new Map();
function getSymbol(code){
 if(typeof symbolIndex==='undefined'||!symbolIndex[code]||fieldOnlySymbols.has(code))return Promise.resolve(null);
 if(symbolAssets.has(code))return Promise.resolve(symbolAssets.get(code));
 if(symbolLoads.has(code))return symbolLoads.get(code);
 const promise=new Promise(resolve=>{const img=new Image();img.onload=()=>{symbolAssets.set(code,img);resolve(img)};img.onerror=()=>{symbolLoads.delete(code);resolve(null)};img.src='symbols/'+code+'.png'});symbolLoads.set(code,promise);return promise;
}
function weights(sources){const values=sources.map(s=>Math.max(0,Math.min(100,Number(s.weight)||0))),sum=values.reduce((a,b)=>a+b,0);if(!sum){values[0]=1;return values}return values.map(x=>x/sum)}
function vividBlend(colors,ws){
 let sum=[0,0,0],targetChroma=0;colors.forEach((c,i)=>{for(let j=0;j<3;j++)sum[j]+=c[j]*ws[i];targetChroma+=sat(c)*ws[i]});
 const mid=(Math.max(...sum)+Math.min(...sum))/2,chroma=sat(sum);
 // Counteract muddy, greyish mixtures without losing the continuous weight response.
 if(chroma>5&&targetChroma>chroma*1.1){const factor=Math.min(1.48,(chroma+(targetChroma-chroma)*.46)/chroma);sum=sum.map(v=>mid+(v-mid)*factor)}
 return sum.map(v=>Math.max(0,Math.min(255,Math.round(v))))
}
function weightedMap(sources,ps,seed){
 const ws=weights(sources),base=ps[0];return base.map((p,j)=>{
  const choices=ps.map((pal,i)=>{
   if(i===0)return p.c;
   const sorted=pal.map(x=>x.c).sort((a,b)=>{const score=v=>Math.abs(lum(v)-lum(p.c))*.78+Math.abs(sat(v)-sat(p.c))*.22+(dist(v,p.c)<25?36:0);return score(a)-score(b)});
   return sorted[(seed+j)%Math.min(2,sorted.length)]||p.c
  });
  const col=vividBlend(choices,ws);
  // Preserve the distinction between the base flag's light and dark fields and small details.
  const emphasis=Math.min(.18,ws[0]*.30);
  return col.map((v,k)=>Math.round(v*(1-emphasis)+p.c[k]*emphasis))
 })
}
function dominantTones(ps,seed){return ps.map((p,i)=>signature(p,(seed+i)%Math.max(1,p.length)))}
function weightedTone(tones,ws){return vividBlend(tones,ws)}
function paintBands(tones,ws,x,y,w,h,vertical=false){let pos=0;for(let i=0;i<tones.length;i++){if(ws[i]<=0)continue;const amount=ws[i]*(vertical?w:h);if(vertical)fill(tones[i],x+pos,y,amount+0.5,h);else fill(tones[i],x,y+pos,w,amount+0.5);pos+=amount}}
const patternCache=new Map();
// No invented emblems: if the source has no isolated coat of arms, use its genuine flag pattern.
const fieldOnlySymbols=new Set(['h-orange']);
const crossPatternFields={gb:[[.02,.16]],ax:[[.02,.02]],bv:[[.02,.02]],dk:[[.02,.02]],fi:[[.02,.02]],fo:[[.02,.02]],is:[[.02,.02]],no:[[.02,.02]],se:[[.02,.02]],sj:[[.02,.02]],jm:[[.5,.04],[.04,.5]]};
function actualPattern(code,img){
 if(patternCache.has(code))return patternCache.get(code);
 const samples=crossPatternFields[code];
 if(!samples){const result={img,kind:'field'};patternCache.set(code,result);return result}
 const c=document.createElement('canvas'),iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;c.width=Math.min(iw,640);c.height=Math.max(1,Math.round(c.width*ih/iw));
 const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0,c.width,c.height);const data=x.getImageData(0,0,c.width,c.height),d=data.data;
 const fields=samples.map(([px,py])=>{const i=(Math.round(py*(c.height-1))*c.width+Math.round(px*(c.width-1)))*4;return [d[i],d[i+1],d[i+2]]});let opaque=0;
 for(let i=0;i<d.length;i+=4){let dist2=Infinity;for(const col of fields)dist2=Math.min(dist2,(d[i]-col[0])**2+(d[i+1]-col[1])**2+(d[i+2]-col[2])**2);if(dist2<35**2)d[i+3]=0;else if(dist2<62**2)d[i+3]=Math.round(d[i+3]*Math.max(0,(Math.sqrt(dist2)-35)/27));if(d[i+3]>35)opaque++}
 x.putImageData(data,0,0);
 const good=opaque>c.width*c.height*.025&&opaque<c.width*c.height*.92;const result={img:good?c:img,kind:good?'pattern':'field'};patternCache.set(code,result);return result
}
function assetGroup(sources,ws,imgs,excludeBase=false){
 return sources.map((s,i)=>{const symbol=fieldOnlySymbols.has(s.code)?null:symbolAssets.get(s.code),el=symbol?{img:symbol,kind:'symbol'}:actualPattern(s.code,imgs[i]);return{...el,code:s.code,weight:ws[i],index:i}})
  .filter(x=>x.weight>0&&(!excludeBase||x.index!==0))
}
let renderCoverage=new Map();
function recordElement(item,bounds,kind=item.kind){renderCoverage.set(item.code,{kind,bounds})}
function drawPatternFields(items,ps,y,h){if(!items.length)return;const sum=items.reduce((a,b)=>a+Math.max(.15,Math.sqrt(b.weight)),0);let x=0;for(const it of items){const w=W*Math.max(.15,Math.sqrt(it.weight))/sum;const colors=ps[it.index].slice(0,5),total=colors.reduce((n,c)=>n+c.n,0);let pos=0;for(const color of colors){const band=w*color.n/total;fill(color.c,x+pos,y,band+.5,h);pos+=band}recordElement(it,[x,y,w,h],'field');x+=w}}
function restoreBaseSymbol(item){if(!item||item.kind!=='symbol')return;const b=typeof symbolPlacement!=='undefined'?symbolPlacement[item.code]:null;if(!b)return;const [x0,y0,x1,y1]=b;ctx.drawImage(item.img,x0*W,y0*H,(x1-x0)*W,(y1-y0)*H);recordElement(item,[x0*W,y0*H,(x1-x0)*W,(y1-y0)*H],'base-symbol')}
const symbolLight=new Map();
function symbolBrightness(item){const key=item.code+'|'+item.kind;if(symbolLight.has(key))return symbolLight.get(key);const c=document.createElement('canvas');c.width=32;c.height=32;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(item.img,0,0,32,32);const d=x.getImageData(0,0,32,32).data;let sum=0,n=0;for(let i=0;i<d.length;i+=4){if(d[i+3]>120){sum+=lum([d[i],d[i+1],d[i+2]]);n++}}const val=n?sum/n:128;symbolLight.set(key,val);return val}
function contrast(a,b){const l=c=>c.map(x=>x/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);const x=l(a),y=l(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
const symbolPalettes=new Map(),symbolOutlines=new Map();
function symbolColors(item){const key=item.code+'|'+item.kind;if(symbolPalettes.has(key))return symbolPalettes.get(key);const c=palette(item.img,null).slice(0,5).map(x=>x.c);symbolPalettes.set(key,c);return c}
function motifField(items,fallback,pool=[]){
 if(!items.length)return fallback;
 const candidates=[[250,248,241],[25,39,66],[34,81,112],[157,41,53],[46,91,75],...pool.filter(c=>lum(c)>=35&&(sat(c)<30||lum(c)<105||lum(c)>210))];
 const score=bg=>{const values=items.map(it=>{const colors=symbolColors(it);let average=colors.reduce((sum,c)=>sum+Math.log(contrast(bg,c)),0)/Math.max(1,colors.length);const peak=Math.max(...colors.map(c=>contrast(bg,c)));return average*.65+Math.log(peak)*.35});let worst=Math.min(...items.map(it=>contrast(bg,symbolColors(it)[0]||[127,127,127]))),primary=contrast(bg,symbolColors(items[0])[0]||[127,127,127]);return Math.min(...values)*.48+values.reduce((sum,v)=>sum+v,0)/values.length*.52+Math.log(worst)*.88+Math.log(primary)*.36-(worst<1.6?1.25:0)};
 return candidates.sort((a,b)=>score(b)-score(a))[0]
}
function drawRealSymbol(item,x,y,w,h){const img=item.img,iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;if(!iw||!ih)return;
 const scale=Math.min(w/iw,h/ih),dw=iw*scale,dh=ih*scale;ctx.save();ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
 // Fine contrasting border preserves light/white symbols on pale fields and dark symbols on dark fields.
 const px=ctx.getImageData(Math.max(0,Math.min(W-1,Math.round(x))),Math.max(0,Math.min(H-1,Math.round(y))),1,1).data,bg=[px[0],px[1],px[2]];
 const bright=lum(bg)>140,main=symbolColors(item)[0]||[127,127,127];
 if(contrast(bg,main)<2.05||Math.abs(lum(bg)-symbolBrightness(item))<48){
  const key=item.code+'|'+item.kind+(bright?'-dark':'-light');let mask=symbolOutlines.get(key);
  if(!mask){mask=document.createElement('canvas');mask.width=iw;mask.height=ih;const cx=mask.getContext('2d');cx.drawImage(img,0,0);cx.globalCompositeOperation='source-in';cx.fillStyle=bright?'#17243c':'#f9f7ee';cx.fillRect(0,0,iw,ih);symbolOutlines.set(key,mask)}
  const r=Math.max(1.2,Math.min(3,Math.max(dw,dh)*.012));for(let i=0;i<8;i++){const a=i*Math.PI/4;ctx.drawImage(mask,x-dw/2+Math.cos(a)*r,y-dh/2+Math.sin(a)*r,dw,dh)}
 }
 ctx.drawImage(img,x-dw/2,y-dh/2,dw,dh);ctx.restore();recordElement(item,[x-dw/2,y-dh/2,dw,dh])
}
function placeSymbols(items,x,y,w,h,seed=0){
 if(!items.length||w<20||h<20)return;
 const n=items.length;
 if(n===1){const it=items[0],factor=.34+.66*Math.sqrt(it.weight);drawRealSymbol(it,x+w/2,y+h/2,w*.88*factor,h*.89*factor);return}
 // Aspect-aware weighted grid: every image is fitted to its own reserved, non-overlapping cell.
 const cols=Math.max(1,Math.min(n,Math.ceil(Math.sqrt(n*w/h))));const rows=Math.ceil(n/cols);
 let offset=0;for(let ri=0;ri<rows;ri++){
  const size=Math.ceil((n-offset)/(rows-ri)),row=items.slice(offset,offset+size);offset+=size;const sum=row.reduce((acc,it)=>acc+Math.max(.20,Math.sqrt(it.weight)),0);let pos=0,rowH=h/rows;
  row.forEach(it=>{let cellW=w*Math.max(.20,Math.sqrt(it.weight))/sum;const factor=.55+.45*Math.sqrt(it.weight);drawRealSymbol(it,x+pos+cellW/2,y+rowH*(ri+.5),cellW*.82,rowH*.86*factor);pos+=cellW})
 }
}
function placeComposite(items,x,y,w,h,seed=0){
 if(!items.length)return;
 if(items.length<=2||items.length>=6||seed%3===2){placeSymbols(items,x,y,w,h,seed);return}
 const main=items[0],rest=items.slice(1),slots=[];
 if(items.length===3&&seed%3===0){slots.push([.33,.07,.34,.86],[.02,.16,.29,.68],[.69,.16,.29,.68])}
 else if(items.length===5&&seed%3===0){slots.push([.31,.24,.38,.52],[.02,.02,.27,.44],[.71,.02,.27,.44],[.02,.54,.27,.44],[.71,.54,.27,.44])}
 else{slots.push([.28,.02,.44,.47]);let k=rest.length;for(let i=0;i<k;i++)slots.push([i/k+.012,.53,1/k-.024,.45])}
 ;[main,...rest].forEach((it,i)=>{const [sx,sy,sw,sh]=slots[i],scale=.64+.36*Math.sqrt(it.weight);drawRealSymbol(it,x+(sx+sw/2)*w,y+(sy+sh/2)*h,sw*w*.92*scale,sh*h*.91*scale)})
}
function availableZones(code){
 const b=typeof symbolPlacement!=='undefined'?symbolPlacement[code]:(typeof symbolBounds!=='undefined'?symbolBounds[code]:null);if(!b)return [];
 const [x0,y0,x1,y1]=b;let gap=.025;
 const zones=[[.025,.045,x0-gap-.025,.84],[x1+gap,.045,.975-(x1+gap),.84],[x0,.035,x1-x0,y0-gap-.035],[x0,y1+gap,x1-x0,.89-(y1+gap)]];
 return zones.filter(z=>z[2]>.14&&z[3]>.14).sort((a,b)=>b[2]*b[3]-a[2]*a[3])
}
function zonePlan(items,zones){
 if(!zones.length)return null;
 const use=zones.slice(0,Math.min(items.length,zones.length)),groups=use.map(()=>[]);
 for(const it of items){let i=0,best=-Infinity;use.forEach((z,j)=>{let score=z[2]*z[3]/(groups[j].length+1);if(score>best){best=score;i=j}});groups[i].push(it)}
 for(let i=0;i<use.length;i++){const z=use[i],n=groups[i].length;if(!n)continue;const w=z[2]*W,h=z[3]*H,cols=Math.max(1,Math.min(n,Math.ceil(Math.sqrt(n*w/h)))),rows=Math.ceil(n/cols);if(Math.min(w/cols,h/rows)<92)return null}
 return use.map((zone,i)=>({zone,items:groups[i]}))
}
function drawInZones(plan,seed){for(const {zone:z,items} of plan)if(items.length)placeSymbols(items,z[0]*W,z[1]*H,z[2]*W,z[3]*H,seed)}
function drawTrim(tones,ws,seed,depth=.13){if(seed%3===1){paintBands(tones,ws,0,0,W*depth,H,false);paintBands(tones,ws,W*(1-depth),0,W*depth,H,false)}else{paintBands(tones,ws,0,0,W,H*depth,true);paintBands(tones,ws,0,H*(1-depth),W,H*depth,true)}}
const recolorCache=new Map();
function recolor(img,base,pool,seed,explicitMap=null){
 const originals=base.map(x=>x.c);
 let available=pool.slice(),map=[];
 for(let i=0;i<originals.length;i++){
  const orig=originals[i],choices=available.length?available:pool;
  const score=c=>Math.abs(lum(c)-lum(orig))*.35+Math.abs(sat(c)-sat(orig))*.18+(dist(orig,c)<35?110:0);
  let sorted=[...choices].sort((a,b)=>score(a)-score(b));
  let dest=sorted[seed%Math.min(sorted.length,2)]||orig;
  if(i>0&&map.some(c=>dist(c,dest)<48))dest=sorted.find(c=>map.every(v=>dist(v,c)>48))||dest;
  map.push(dest);available=available.filter(c=>c!==dest);
 }
 if(explicitMap)map=explicitMap;
 const key=img.src+'|'+map.map(hex).join(',');
 let work=recolorCache.get(key);
 if(!work){
  work=document.createElement('canvas');work.width=Math.min(img.naturalWidth||640,640);work.height=Math.round(work.width*H/W);
  const c=work.getContext('2d',{willReadFrequently:true});c.drawImage(img,0,0,work.width,work.height);
  const data=c.getImageData(0,0,work.width,work.height),d=data.data,lookup=new Int16Array(32768);lookup.fill(-1);
  for(let i=0;i<d.length;i+=4){if(d[i+3]===0)continue;const r=d[i],g=d[i+1],b=d[i+2],k=(r>>3)*1024+(g>>3)*32+(b>>3);
   let nearest=lookup[k];if(nearest<0){let min=Infinity;nearest=0;for(let j=0;j<originals.length;j++){let v=originals[j],ds=(r-v[0])**2+(g-v[1])**2+(b-v[2])**2;if(ds<min){min=ds;nearest=j}}lookup[k]=nearest}
   const a=originals[nearest],dest=map[nearest];let deviation=Math.sqrt((r-a[0])**2+(g-a[1])**2+(b-a[2])**2);
   // Preserve the fine details of coats of arms, text and minor colors.
   const mix=deviation>100?.28:deviation>65?.55:1;
   d[i]=r+(dest[0]-a[0])*mix;d[i+1]=g+(dest[1]-a[1])*mix;d[i+2]=b+(dest[2]-a[2])*mix;
  }
  c.putImageData(data,0,0);recolorCache.set(key,work);if(recolorCache.size>20)recolorCache.delete(recolorCache.keys().next().value);
 }
 ctx.drawImage(work,0,0,W,H);return map
}
function legacyDraw(a,b,s){let r=s.ratio/100;ctx.clearRect(0,0,W,H);ctx.drawImage(b,0,0,W,H);if(r===0)return;if(r===1){ctx.drawImage(a,0,0,W,H);return}if(s.mode==='overlay'){ctx.globalAlpha=r;ctx.drawImage(a,0,0,W,H);ctx.globalAlpha=1;return}ctx.save();ctx.beginPath();if(s.mode==='vertical')ctx.rect(0,0,W*r,H);else if(s.mode==='horizontal')ctx.rect(0,0,W,H*r);else if(s.mode==='diagonal'){const shift=r<=.5?Math.sqrt(2*r):2-Math.sqrt(2*(1-r));ctx.moveTo(0,0);ctx.lineTo(W*shift,0);ctx.lineTo(0,H*shift);ctx.closePath()}else if(s.mode==='stripes'){for(let i=0;i<5;i++)ctx.rect(i*W/5,0,W/5*r,H)}else{for(let y=0;y<4;y++)for(let x=0;x<4;x++){let odd=(x+y)%2;if(r<=.5){if(!odd)ctx.rect(x*W/4,y*H/4,W/4*r*2,H/4)}else ctx.rect(x*W/4,y*H/4,W/4*(odd?(r-.5)*2:1),H/4)}}ctx.clip();ctx.drawImage(a,0,0,W,H);ctx.restore()}
function renderTerritories(imgs,s,ps,pool,ws,tones,bg,seed){
 const fallback=assetGroup(s.sources,ws,imgs),items=[],fields=[];
 for(const it of fallback){
  if(hasTerritory(it.code)){
   const style=seed%3===1?'solid':'flag',color=hex(signature(ps[it.index],Math.floor(seed/3)));
   items.push({...it,kind:'territory',img:territoryArtwork(it.code,imgs[it.index],style,color)});
  }else if(it.kind==='field')fields.push(it);else items.push(it);
 }
 const field=motifField(items,bg,pool);
 fill(field,0,0,W,H);drawTrim(tones,ws,seed,.11);
 const height=H*.75,top=H*.125;
 if(items.length)placeComposite(items,W*.055,top,W*.89,height,seed);
 drawPatternFields(fields,ps,H*(items.length?.90:0),H*(items.length?.10:1));
 return pool;
}
function renderDesign(imgs,s){
 ctx.clearRect(0,0,W,H);ctx.globalAlpha=1;renderCoverage=new Map();
 if(s.mode==='manual'&&typeof renderManual==='function'){renderManual(s,imgs);return palette(canvas,null).map(x=>x.c)}
 if(s.legacy){legacyDraw(imgs[0],imgs[1],s.legacy);return palette(canvas,null).map(x=>x.c)}
 // A zero-influence flag cannot silently remain the physical base. Keep selection order in the UI.
 if(!s.sources.some(v=>v.weight>0))s={...s,sources:s.sources.map((v,i)=>({...v,weight:i===0?100:0}))};
 if(s.sources[0].weight<=0){const j=s.sources.findIndex(v=>v.weight>0);const order=[j,...s.sources.map((_,i)=>i).filter(i=>i!==j)];imgs=order.map(i=>imgs[i]);s={...s,sources:order.map(i=>s.sources[i])}}
 const ps=imgs.map((im,i)=>palette(im,s.sources[i].code)),seed=s.seed||0,active=s.sources.map((v,i)=>({v,p:ps[i]})).filter(x=>x.v.weight>0),pool=collectPalette(active.map(x=>x.v),active.map(x=>x.p),seed),ws=weights(s.sources),tones=dominantTones(ps,seed),bg=weightedTone(tones,ws);
 if(s.mode==='atlas'){
  const chosen=atlasYearValid(s.atlasYear)?s.atlasYear:null;
  const art=s.sources.flatMap((src,i)=>{
   if(src.weight<=0)return [];
   const geometry=chosen?atlasGeometryAt(src.code,chosen):unionGeometry(src.code);
   return geometry?.length?[{...src,img:imgs[i],color:hex(signature(ps[i])),geometry,year:chosen||unionYear(src.code),label:name(src.code)}]:[];
  });
  for(const entry of drawUnionMap(ctx,art,W,H,seed,chosen))recordElement(entry,entry.bounds,'atlas');
  return pool;
 }
 if(s.mode==='territory')return renderTerritories(imgs,s,ps,pool,ws,tones,bg,seed);
 const activeAssets=assetGroup(s.sources,ws,imgs),all=activeAssets.filter(it=>it.kind!=='field'),fields=activeAssets.filter(it=>it.kind==='field'),other=all.filter(it=>it.index!==0),base=activeAssets[0],baseSymbol=base?.kind==='symbol'?base:null,mapping=weightedMap(s.sources,ps,seed),influence=ws.slice(1).reduce((a,b)=>a+b,0);
 if(activeAssets.length===1){ctx.drawImage(imgs[0],0,0,W,H);recordElement(base,[0,0,W,H],'base');return pool}
 if(s.mode==='fusion'||s.mode==='palette'){
  recolor(imgs[0],ps[0],pool,seed,mapping);
  recordElement(base,[0,0,W,H],'base');
  // Draw weighted trim first, so it cannot cover any of the emblems drawn later.
  if(influence>.001){const edge=H*(s.mode==='palette'?.025+.035*influence:.035+.08*influence);paintBands(tones,ws,0,H-edge,W,edge,true)}
  const extraFields=fields.filter(it=>it.index!==0);drawPatternFields(extraFields,ps,H*.91,H*.09);
  if(!other.length){if(baseSymbol)restoreBaseSymbol(baseSymbol);return s.mode==='palette'?mapping:pool}
  const plan=baseSymbol&&seed%3!==2?zonePlan(other,availableZones(baseSymbol.code)):null;
  if(plan){restoreBaseSymbol(baseSymbol);drawInZones(plan,seed)}
  else if(baseSymbol){
   // The original emblem is too large or there are too many charges. Give every source a dedicated slot.
   const panel=motifField(all,bg,pool),h=H*.75,w=W*.94;
   fill(panel,0,(H-h)/2,W,h);placeComposite(all,(W-w)/2+w*.04,(H-h)/2+h*.025,w*.92,h*.95,seed);
  }else{
   // A genuine pattern without separate emblem remains the base, and the other original charges get their own field.
   const panel=motifField(other,bg,pool),h=H*(.49+.15*influence),w=W*(.64+.16*influence);
   if(seed%3===1){fill(panel,0,(H-h)/2,W,h);placeComposite(other,W*.09,(H-h)/2,W*.82,h,seed)}
   else{placeComposite(other,(W-w)/2,(H-h)/2,w,h,seed)}
  }
  return s.mode==='palette'?mapping:pool;
 }else if(s.mode==='union'){
  paintBands(tones,ws,0,0,W,H,seed%2===1);
  const size=H*.59,panel=motifField(all,bg,pool);if(all.length){fill(panel,0,(H-size)/2,W,size);placeSymbols(all,W*.055,(H-size)/2+size*.035,W*.89,size*.93,seed)}drawPatternFields(fields,ps,H*(all.length?.90:0),H*(all.length?.10:1))
 }else{
  const panel=motifField(all,bg,pool);fill(panel,0,0,W,H);drawTrim(tones,ws,seed,.12);if(all.length)placeComposite(all,W*.10,H*.13,W*.80,H*.74,seed);drawPatternFields(fields,ps,H*(all.length?.90:0),H*(all.length?.10:1))
 }
 return pool
}
let shareInProgress=false;
function syncExportButtons(){
 $('download').disabled=$('save').disabled=!ready;
 $('shareFlag').disabled=!ready||shareInProgress;
}
let renderFrame=0;function scheduleRender(){ready=false;syncExportButtons();cancelAnimationFrame(renderFrame);renderFrame=requestAnimationFrame(()=>render())}
function updateWeightMeter(){const bar=$('weightMeter');if(!bar)return;bar.hidden=state.mode==='manual';bar.replaceChildren();let ws=weights(state.sources);state.sources.forEach((s,i)=>{const piece=document.createElement('i');piece.style.flexGrow=ws[i];piece.style.flexBasis='0';piece.style.background=palettes.has(s.code)?css(signature(palettes.get(s.code))):['#5149e7','#f7a545','#26816e','#bc386b','#6580d8'][i%5];piece.title=name(s.code)+' '+Math.round(ws[i]*100)+'%';bar.append(piece)})}
function controls(){const list=$('sourceList');list.replaceChildren();state.sources.forEach((s,i)=>{const row=document.createElement('div');row.className='source-row';let top=document.createElement('div');top.className='source-top';let pick=document.createElement('button');pick.className='source-pick';const title=document.createElement('span');title.className='source-title';title.textContent=name(s.code);const meta=flagInfo(s.code);if(meta?.historical){let period=document.createElement('small');period.textContent=meta.period+(territoryYear(s.code)?' · карта '+territoryYear(s.code)+' г.':'');title.append(period)}pick.append(flagImg(s.code),title);pick.onclick=()=>showPicker(i);const base=document.createElement('button');base.className='base-flag'+(i===0?' active':'');base.textContent=i===0?'★':'☆';base.title='Выбрать за основу';base.setAttribute('aria-label','Выбрать '+name(s.code)+' за основу');base.onclick=()=>{const item=state.sources.splice(i,1)[0];state.sources.unshift(item);delete state.legacy;controls();render()};const del=document.createElement('button');del.className='remove-flag';del.title='Удалить флаг';del.textContent='×';del.disabled=state.sources.length<=2;del.setAttribute('aria-label','Удалить '+name(s.code));del.onclick=()=>{state.sources.splice(i,1);if(!state.sources.some(x=>x.weight>0))state.sources[0].weight=100;delete state.legacy;controls();render()};top.append(pick,base,del);const contribution=document.createElement('label');contribution.className='contribution';const label=document.createElement('span');label.textContent='Вклад';const range=document.createElement('input');range.type='range';range.min='0';range.max='100';range.value=s.weight;range.setAttribute('aria-label','Вклад '+name(s.code));const output=document.createElement('output');output.textContent=s.weight+'%';range.oninput=()=>{const v=+range.value;if(v===0&&!state.sources.some(x=>x!==s&&x.weight>0)){range.value=s.weight;toast('Хотя бы один флаг должен иметь вклад');return}s.weight=v;output.textContent=s.weight+'%';updateWeightMeter();delete state.legacy;scheduleRender()};contribution.append(label,range,output);row.append(top,contribution);if(state.mode==='manual'){const eb=document.createElement('button');eb.className='element-btn';eb.textContent='✂ Выбрать элемент';eb.onclick=()=>openCrop(s.code);row.append(eb);{const sb=document.createElement('button');sb.className='symbol-btn';sb.textContent=symbolIndex[s.code]&&!fieldOnlySymbols.has(s.code)?'＋ Настоящий символ':'＋ Рисунок флага';sb.onclick=()=>addRealSymbol(s.code);row.append(sb)}if(hasTerritory(s.code)){const tb=document.createElement('button');tb.className='symbol-btn territory-btn';tb.textContent='＋ Контур'+(territoryYear(s.code)?' ('+territoryYear(s.code)+')':' территории');tb.onclick=()=>addTerritory(s.code);row.append(tb)}}list.append(row)});$('sourceCount').textContent=state.sources.length+' / 10';$('addFlag').disabled=state.sources.length>=10;updateWeightMeter()}
function updatePreview(){
 const atlas=state.mode==='atlas'&&!state.legacy,chosen=atlas&&atlasYearValid(state.atlasYear)?state.atlasYear:null;
 $('mapPreset').hidden=$('mapHistoryPreset').hidden=$('atlasYearControls').hidden=!atlas;
 $('atlasYearMode').textContent=chosen?'Срез: '+atlasDateLabel(chosen):'Разные эпохи';
 $('atlasYearMix').setAttribute('aria-pressed',String(!chosen));
 $('atlasYearControls').querySelectorAll('[data-atlas-year]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.atlasYear===chosen)));
 if(chosen&&document.activeElement!==$('atlasYearValue'))$('atlasYearValue').value=chosen;

 $('sourceHelp').textContent=state.mode==='atlas'?'Вклад меняет яркость флага, а не размеры территории. При 0% страна исчезает с карты.':'★ — выбрать основу. Вклад меняет долю цветов и размер настоящих символов; при 0% страна не добавляет новых элементов.';
 document.querySelectorAll('.design-mode').forEach(el=>{el.classList.toggle('active',!state.legacy&&el.dataset.mode===state.mode);el.setAttribute('aria-pressed',!state.legacy&&el.dataset.mode===state.mode)});const sourceFlags=$('sourceFlags');const key=state.sources.map(s=>s.code).join(',');if(sourceFlags.dataset.key!==key){sourceFlags.dataset.key=key;sourceFlags.replaceChildren(...state.sources.map(s=>flagImg(s.code)))}$('resultName').textContent=state.sources.map(s=>name(s.code)).slice(0,3).join(' × ')+(state.sources.length>3?' +'+(state.sources.length-3):'');$('resultMeta').textContent=(state.mode==='manual'?'Ручной редактор':state.legacy?'Сохранённый старый дизайн':modes.find(x=>x[0]===state.mode)?.[1])+' · '+state.sources.length+' флагов · 1200 × 800 px'}
function updateCoverage(s){
 const el=$('coverageStatus'),legend=$('atlasLegend');if(!el)return;el.hidden=s.mode==='manual'||!!s.legacy;legend.hidden=true;legend.replaceChildren();
 if(el.hidden)return;
 const active=s.sources.filter(x=>x.weight>0),included=active.filter(x=>renderCoverage.has(x.code)),patterns=included.filter(x=>['pattern','field'].includes(renderCoverage.get(x.code)?.kind)).length;
 if(s.mode==='atlas'){
  const chosen=atlasYearValid(s.atlasYear)?s.atlasYear:null;
  const missing=active.filter(x=>!renderCoverage.has(x.code)),dated=!!chosen||included.some(x=>unionYear(x.code));
  const eras=new Set(included.map(x=>chosen||unionYear(x.code)||'now'));
  el.textContent='На карте: '+included.length+' из '+active.length+(chosen?' · '+atlasDateLabel(chosen):missing.length?' · Нет контуров: '+missing.map(x=>name(x.code)).join(', '):dated?(eras.size>1?' · Границы разных лет могут пересекаться':' · Исторический срез'):' · Соседние страны сохраняют общую границу');
  if(dated){
   legend.hidden=false;
   for(const src of included){
    const row=document.createElement('li'),year=document.createElement('strong');
    const date=chosen||unionYear(src.code);year.textContent=date?date+' г.':'Современная';
    row.append(year,document.createTextNode(' '+name(src.code)));legend.append(row);
   }
   if(chosen)for(const src of missing){
    const row=document.createElement('li');row.className='atlas-year-missing';
    row.textContent=name(src.code)+': '+atlasYearExclusion(src.code,chosen);legend.append(row);
   }
  }
 }else if(s.mode==='territory'){
 const count=included.filter(x=>renderCoverage.get(x.code)?.kind==='territory').length,missing=active.length-count;
 el.textContent='Территории: '+count+' из '+active.length+(missing?' · '+missing+' без географических данных — используются исходные символы или цвета':'')+' · '+((s.seed||0)%3===1?'одноцветные силуэты':'силуэты с флагами');
 }else el.textContent='Элементы: '+included.length+' из '+active.length+' активных флагов'+(patterns?' · '+patterns+' оригинальных рисунков без отдельного герба':'');
 el.classList.toggle('coverage-warning',included.length!==active.length);
 const imgs=$('sourceFlags').querySelectorAll('img');imgs.forEach((im,i)=>{const src=s.sources[i],m=renderCoverage.get(src.code);im.title=name(src.code)+(src.weight===0?' — вклад 0%':m?.kind==='atlas'?' — территория на общей карте'+((s.atlasYear||unionYear(src.code))?' ('+(s.atlasYear||unionYear(src.code))+' г.)':''):m?.kind==='territory'?' — силуэт территории'+(territoryYear(src.code)?' ('+territoryYear(src.code)+' г.)':''):m?.kind==='field'?' — цвета исходного флага':m?.kind==='pattern'?' — исходный рисунок':m?.kind?.startsWith('base')?' — флаг-основа':m?' — настоящий символ':' — элемент не добавлен')});
}
async function render(){updatePreview();if(typeof syncManual==='function')syncManual();let id=++ticket,s=clone(state);ready=false;$('stageStatus').hidden=true;syncExportButtons();try{if(s.mode==='atlas'&&atlasYearValid(s.atlasYear))await loadAtlasYears();const imgs=await Promise.all(s.sources.map(x=>getFlag(x.code)));if(s.mode==='manual'&&typeof prepareManual==='function')await prepareManual(s);else if(s.mode!=='atlas')await Promise.all(s.sources.filter(x=>x.weight>0).map(x=>getSymbol(x.code)));if(id!==ticket)return;renderDesign(imgs,s);updateCoverage(s);updateWeightMeter();if(s.mode==='manual'&&typeof manualAfterRender==='function')manualAfterRender(imgs,s);const colors=palette(canvas,null).map(x=>x.c);$('swatches').replaceChildren(...colors.map(c=>{let b=document.createElement('span');b.className='swatch';b.style.background=css(c);b.title=hex(c);return b}));ready=true;saveDraft();$('stageStatus').hidden=true;syncExportButtons()}catch(e){if(id!==ticket)return;$('stageStatus').hidden=false;$('stageStatus').textContent='Не удалось создать флаг. '+e.message}}
modes.forEach(([key,label,desc])=>{let b=document.createElement('button');b.className='design-mode';b.dataset.mode=key;b.innerHTML='<span class="design-icon '+key+'"></span><span><strong>'+label+'</strong><small>'+desc+'</small></span>';b.onclick=()=>{state.mode=key;state.seed=0;delete state.legacy;controls();render()};$('modes').append(b)});
function changeAtlasYear(year){
 if(year!==null&&!atlasYearValid(year))return;
 if(year===null)delete state.atlasYear;else state.atlasYear=year;
 state.mode='atlas';delete state.legacy;
 render();
}
$('atlasYearForm').onsubmit=e=>{
 e.preventDefault();const year=$('atlasYearValue').valueAsNumber;
 if(atlasYearValid(year)){changeAtlasYear(year);$('atlasYearValue').blur();}
};
$('atlasYearMix').onclick=()=>changeAtlasYear(null);
$('atlasYearControls').querySelectorAll('[data-atlas-year]').forEach(b=>b.onclick=()=>changeAtlasYear(+b.dataset.atlasYear));
function useMapPreset(codes){
 state={...state,sources:codes.map(code=>({code,weight:100})),mode:'atlas',seed:0};
 delete state.legacy;delete state.atlasYear;controls();render();
}
$('mapPreset').onclick=()=>useMapPreset(['fr','es','jp']);
$('mapHistoryPreset').onclick=()=>useMapPreset(['h-austria-hungary','h-german-empire','h-ussr']);
$('variant').onclick=()=>{state.seed=(state.seed||0)+1;delete state.legacy;render()};$('addFlag').onclick=()=>showPicker(-1);
function pickComposition(sources){const active=sources.filter(x=>x.weight>0),count=active.filter(x=>symbolIndex[x.code]).length,base=active[0]?.code;
 if(count>=3)return 'emblem';if(count===0)return 'union';if(count===2&&base&&symbolIndex[base]&&!availableZones(base).length)return 'emblem';return 'fusion'
}
$('autoDesign').onclick=()=>{state.mode=pickComposition(state.sources);state.seed=0;delete state.legacy;controls();render();toast('Подобрана композиция с учётом символов')};
$('random').onclick=()=>{let amount=3+Math.floor(Math.random()*3),codes=[],withSymbols=countries.filter(c=>symbolIndex[c.code]);while(codes.length<amount){let pool=codes.length<2?withSymbols:countries;let c=pool[Math.floor(Math.random()*pool.length)].code;if(!codes.includes(c))codes.push(c)}const sources=codes.map((code,i)=>({code,weight:i===0?100:75+Math.floor(Math.random()*20)}));state={sources,mode:pickComposition(sources),seed:Math.floor(Math.random()*3)};controls();render()};
function showPicker(s){slot=s;if(s>=0){catalog=flagInfo(state.sources[s]?.code)?.historical?'historical':'all';document.querySelectorAll('.catalog-tab').forEach(t=>{t.classList.toggle('active',t.dataset.catalog===catalog);t.setAttribute('aria-pressed',String(t.dataset.catalog===catalog))})}$('pickerTitle').textContent=s===-1?'Добавь флаг':'Выбери другой флаг';$('search').value='';showList();$('picker').showModal();$('search').focus()}
$('close').onclick=()=>$('picker').close();$('picker').onclick=e=>{if(e.target===$('picker'))$('picker').close()};
let catalog='all';
function matchesHistoricalYear(c,q){if(!c.historical||!/^\d{4}$/.test(q))return false;let year=Number(q);return (c.period||'').split(',').some(t=>{let a=t.match(/\d{4}/g)?.map(Number)||[];return a.length===1?year===a[0]:a.length>=2&&year>=a[0]&&year<=a[1]})}
function showList(){const q=$('search').value.toLowerCase().trim().replace(/ё/g,'е');const list=$('countryList');list.replaceChildren();let filtered=countries.filter(c=>(catalog==='all'||((catalog==='historical')===c.historical))&&([c.name,c.en,c.code,c.period||'',String(territoryYear(c.code)||'')].some(x=>x.toLowerCase().replace(/ё/g,'е').includes(q))||matchesHistoricalYear(c,q)));$('catalogSummary').textContent=filtered.length+' флагов'+(catalog==='historical'?' · разные эпохи':'');
 if(!filtered.length){list.innerHTML='<div class="no-result">Ничего не найдено</div>';return}
 for(const c of filtered){const b=document.createElement('button');let used=state.sources.some((s,i)=>s.code===c.code&&i!==slot);b.className='option'+(state.sources[slot]?.code===c.code?' selected':'');b.disabled=used;b.style.opacity=used?'.4':'1';const im=flagImg(c.code);im.loading='lazy';const text=document.createElement('span');text.className='catalog-name';const strong=document.createElement('strong');strong.textContent=c.name;text.append(strong);if(c.historical){const period=document.createElement('small');period.textContent=c.period+(territoryYear(c.code)?' · карта '+territoryYear(c.code)+' г.':'');text.append(period)}const code=document.createElement('small');code.textContent=c.historical?'История':c.code.toUpperCase();if(c.historical)code.className='catalog-historical';b.append(im,text,code);b.onclick=()=>{if(slot===-1){if(state.sources.length<10)state.sources.push({code:c.code,weight:80})}else state.sources[slot].code=c.code;delete state.legacy;$('picker').close();controls();render()};list.append(b)}
 list.scrollTop=0
}
document.querySelectorAll('.catalog-tab').forEach(b=>b.onclick=()=>{catalog=b.dataset.catalog;document.querySelectorAll('.catalog-tab').forEach(t=>{t.classList.toggle('active',t===b);t.setAttribute('aria-pressed',String(t===b))});showList()});
$('search').oninput=showList;
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,2600)}
function flagFilename(){return 'flagmix-'+(state.mode==='atlas'&&atlasYearValid(state.atlasYear)?state.atlasYear+'-':'')+state.sources.map(s=>s.code).join('-')+'.png'}
function downloadFlagBlob(blob,filename,message='Флаг готов к скачиванию'){
 const href=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=href;a.download=filename;document.body.append(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(href),30000);toast(message);
}
function downloadCurrentFlag(message){
 if(!ready)return;
 try{
  const filename=flagFilename();
  canvas.toBlob(blob=>{if(blob)downloadFlagBlob(blob,filename,message);else toast('Не удалось создать изображение')},'image/png');
 }catch{toast('Не удалось скачать изображение')}
}
$('download').onclick=()=>downloadCurrentFlag();
$('shareFlag').onclick=async()=>{
 if(!ready||shareInProgress)return;
 const fallback='Меню отправки недоступно. Флаг готов к скачиванию.';
 if(typeof navigator.share!=='function'||typeof navigator.canShare!=='function'||typeof File!=='function'){
  downloadCurrentFlag(fallback);return;
 }
 shareInProgress=true;syncExportButtons();
 try{
  // Export synchronously so the system share picker is opened within the tap's activation.
  const data=canvas.toDataURL('image/png'),prefix='data:image/png;base64,';
  if(!data.startsWith(prefix))throw new Error('Empty PNG');
  const binary=atob(data.slice(prefix.length)),bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  const file=new File([bytes],flagFilename(),{type:'image/png'}),payload={files:[file]};
  if(!navigator.canShare(payload)){downloadFlagBlob(file,file.name,fallback);return;}
  await navigator.share(payload);
 }catch(e){
  if(e?.name!=='AbortError')toast('Не удалось открыть меню отправки. Нажми «Скачать PNG».');
 }finally{
  shareInProgress=false;syncExportButtons();
 }
};
function persist(){try{localStorage.setItem('flagmix.collection',JSON.stringify(saved));return true}catch{return false}}
$('save').onclick=()=>{if(!ready)return;if(saved.some(x=>JSON.stringify(x.state)===JSON.stringify(state))){toast('Этот флаг уже в коллекции');return}const small=document.createElement('canvas');small.width=300;small.height=200;small.getContext('2d').drawImage(canvas,0,0,300,200);saved.unshift({id:Date.now(),state:clone(state),image:small.toDataURL('image/png')});let ok=persist();drawGallery();toast(ok?'Добавлено в коллекцию!':'Добавлено, но не удалось сохранить в браузере')};
function normalized(s){if(Array.isArray(s.sources))return clone(s);return{sources:[{code:s.a,weight:s.ratio},{code:s.b,weight:100-s.ratio}],mode:'fusion',seed:0,legacy:clone(s)}}
function drawGallery(){$('count').textContent=saved.length+' сохранено';const container=$('galleryContent');container.replaceChildren();if(!saved.length){container.innerHTML='<div class="empty">Сохраняй понравившиеся флаги — они появятся здесь.</div>';return}const grid=document.createElement('div');grid.className='gallery-grid';for(const item of saved){const card=document.createElement('div');card.className='saved-card';const load=document.createElement('button');load.className='load';const im=new Image();im.src=item.image;im.alt='Сохраненный флаг';const title=document.createElement('div');title.className='saved-name';let ss=normalized(item.state).sources;title.textContent=ss.map(s=>name(s.code)).join(' × ');load.append(im,title);load.onclick=()=>{state=normalized(item.state);controls();render();window.scrollTo({top:0,behavior:'smooth'})};const del=document.createElement('button');del.className='delete';del.setAttribute('aria-label','Удалить флаг');del.textContent='×';del.onclick=()=>{saved=saved.filter(x=>x.id!==item.id);persist();drawGallery()};card.append(load,del);grid.append(card)}container.append(grid)}
$('galleryButton').onclick=()=>$('gallery').scrollIntoView({behavior:'smooth'});window.addEventListener('DOMContentLoaded',()=>{controls();drawGallery();render()},{once:true});
