/* One geographic frame for all selected territories; no individual resizing. */
const unionHistorical=code=>typeof unionHistoricalMapData!=='undefined'?unionHistoricalMapData[code]:undefined;
const unionGeometry=code=>unionHistorical(code)?.[1]||(typeof unionMapData!=='undefined'?unionMapData[code]:null);
const unionHas=code=>!!unionGeometry(code);
const unionYear=code=>unionHistorical(code)?.[0];
const unionEra=art=>art.year||Number.POSITIVE_INFINITY;

const unionTurn=3600000,unionHalfTurn=unionTurn/2;
function unionBounds(rings){
 const outer=rings[0];let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
 for(let i=0;i<outer.length;i+=2){const x=outer[i],y=outer[i+1];x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y)}
 return {x0,y0,x1,y1};
}
function unionCut(bounds){
 if(!bounds.length)return -unionHalfTurn;
 const ordered=bounds.map(({x0,x1})=>[x0,x1]).sort((a,b)=>a[0]-b[0]), bands=[];
 for(const [lo,hi] of ordered){
  const last=bands[bands.length-1];
  if(last&&lo<=last[1])last[1]=Math.max(last[1],hi);else bands.push([lo,hi]);
 }
 let gap=0,cut=-unionHalfTurn;
 for(let i=0;i<bands.length;i++){
  const right=bands[i][1],next=bands[(i+1)%bands.length][0]+(i===bands.length-1?unionTurn:0);
  if(next-right>gap){gap=next-right;cut=right+gap/2;}
 }
 return ((cut+unionHalfTurn)%unionTurn+unionTurn)%unionTurn-unionHalfTurn;
}
function unionLayout(codes,width,height,geometries=null){
 const groups=codes.flatMap(code=>{const geometry=geometries?geometries.get(code):unionGeometry(code);return geometry?.length?[{code,parts:geometry.map(rings=>({rings,...unionBounds(rings)}))}]:[]});
 if(!groups.length)return null;
 const parts=groups.flatMap(g=>g.parts),cut=unionCut(parts);
 let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
 for(const p of parts){
  const mid=(p.x0+p.x1)/2;
  p.shift=Math.ceil((cut-mid)/unionTurn)*unionTurn;
  if(p.shift===0)p.shift=0;
  x0=Math.min(x0,p.x0+p.shift);x1=Math.max(x1,p.x1+p.shift);y0=Math.min(y0,p.y0);y1=Math.max(y1,p.y1);
 }
 const ratio=Math.max(.32,Math.cos((y0+y1)/20000*Math.PI/180));
 const scale=Math.min(width*.86/(Math.max(1,x1-x0)*ratio),height*.77/Math.max(1,y1-y0));
 return {groups,x0,y0,x1,y1,scale,ratio,px:(x,shift=0)=>width/2+(x+shift-(x0+x1)/2)*ratio*scale,py:y=>height/2+((y0+y1)/2-y)*scale};
}
function drawUnionMap(ctx,art,width,height,seed,snapshotYear=null){
 const schemes=[
  {water:'#e9eef1',frame:'#354654',grid:'#aebbc4',line:'#2a3d4c',under:'#a1aeb7'},
  {water:'#142c40',frame:'#e4c881',grid:'#345369',line:'#f2e7cb',under:'#d8e6e9'},
  {water:'#f0e2bf',frame:'#745a3d',grid:'#c9b286',line:'#57442e',under:'#bca47d'}
 ];
 const s=schemes[((Math.trunc(seed)%schemes.length)+schemes.length)%schemes.length]||schemes[0];
 const historical=!!snapshotYear||art.some(a=>a.year),mixed=!snapshotYear&&historical&&new Set(art.map(a=>a.year||'now')).size>1;
 const columns=art.length>6?3:2,rows=Math.ceil(art.length/columns);
 const plotHeight=historical?height-62-rows*30:height;
 const order=[...art].sort((a,b)=>unionEra(a)-unionEra(b));
 const geometry=snapshotYear?new Map(order.map(a=>[a.code,a.geometry])):null;
 const layout=unionLayout(order.map(a=>a.code),width,plotHeight,geometry);

 ctx.save();
 ctx.fillStyle=s.water;ctx.fillRect(0,0,width,height);
 ctx.strokeStyle=s.frame;ctx.lineWidth=2;ctx.strokeRect(26,26,width-52,height-52);
 ctx.strokeStyle=s.grid;ctx.lineWidth=1;ctx.beginPath();
 for(let i=1;i<12;i++){const x=i*width/12;ctx.moveTo(x,27);ctx.lineTo(x,plotHeight-27)}
 for(let i=1;i<8;i++){const y=i*plotHeight/8;ctx.moveTo(27,y);ctx.lineTo(width-27,y)}
 ctx.stroke();
 if(!layout){
  if(snapshotYear){ctx.fillStyle=s.frame;ctx.textAlign='center';ctx.font='700 36px system-ui, sans-serif';ctx.fillText(atlasDateLabel(snapshotYear),width/2,height*.43);ctx.font='25px system-ui, sans-serif';ctx.fillText('Нет границ для выбранных флагов',width/2,height*.52);}
  ctx.restore();return [];
 }
 const {px,py,groups}=layout;
 const arts=new Map(art.map(a=>[a.code,a]));
 for(const group of groups){
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(const p of group.parts){
   left=Math.min(left,px(p.x0,p.shift));right=Math.max(right,px(p.x1,p.shift));
   top=Math.min(top,py(p.y1));bottom=Math.max(bottom,py(p.y0));
  }
  group.bounds=[left,top,Math.max(1,right-left),Math.max(1,bottom-top)];
  group.path=new Path2D();
  for(const p of group.parts){
   for(const ring of p.rings){
    group.path.moveTo(px(ring[0],p.shift),py(ring[1]));
    for(let i=2;i<ring.length;i+=2)group.path.lineTo(px(ring[i],p.shift),py(ring[i+1]));
    group.path.closePath();
   }
  }
 }
 ctx.lineJoin='round';
 for(const group of groups){ctx.strokeStyle=s.line;ctx.lineWidth=3.0;ctx.stroke(group.path);}
 for(const group of groups){
  const a=arts.get(group.code),[x,y,w,h]=group.bounds;
  ctx.save();
  ctx.clip(group.path,'evenodd');
  ctx.fillStyle=s.under;ctx.fillRect(x-1,y-1,w+2,h+2);
  ctx.globalAlpha=(.28+.72*a.weight/100)*(mixed&&a.year?.85:1);
  if(a.img)ctx.drawImage(a.img,x,y,w,h);
  else{ctx.fillStyle=a.color||s.line;ctx.fillRect(x,y,w,h);}
  ctx.restore();
 }
 for(const group of groups){
  const a=arts.get(group.code);
  ctx.strokeStyle=s.line;ctx.lineWidth=a.year?2.4:1.35;
  ctx.setLineDash(a.year&&mixed?[8,4]:[]);ctx.stroke(group.path);
 }
 ctx.setLineDash([]);
 if(historical){
  ctx.strokeStyle=s.frame;ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(27,plotHeight-19);ctx.lineTo(width-27,plotHeight-19);ctx.stroke();
  ctx.fillStyle=s.frame;ctx.textBaseline='middle';ctx.font='700 18px system-ui, sans-serif';
  ctx.fillText(snapshotYear?'Срез: '+atlasDateLabel(snapshotYear)+' · заливка выбранными флагами':mixed?'Границы разных лет · не карта одного года':'Исторический срез',49,plotHeight+4);
  const columnWidth=(width-92)/columns;
  for(let i=0;i<art.length;i++){
   const a=art[i],x=49+(i%columns)*columnWidth,y=plotHeight+37+Math.floor(i/columns)*30;
   ctx.fillStyle=s.line;ctx.font='700 16px system-ui, sans-serif';
   const date=a.year?String(a.year):'сейчас';ctx.fillText(date,x,y);
   ctx.font='16px system-ui, sans-serif';
   let title=a.label||a.code.toUpperCase(),cap=columnWidth-77;
   if(ctx.measureText(title).width>cap){while(title.length>1&&ctx.measureText(title+'…').width>cap)title=title.slice(0,-1);title+='…';}
   ctx.fillText(title,x+64,y);
  }
 }
 ctx.restore();
 return groups.map(g=>({code:g.code,bounds:g.bounds}));
}
