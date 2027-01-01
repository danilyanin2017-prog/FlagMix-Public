/* Local raster emblems: normalize to a bounded, portable image in the layer model. */
const customArtFileLimit=12*1024*1024,customArtLimit=180000,customArtDraftLimit=900000;
function customArtKind(bytes){
 const match=(offset,signature)=>signature.every((n,i)=>bytes[offset+i]===n);
 if(match(0,[137,80,78,71,13,10,26,10]))return 'image/png';
 if(match(0,[255,216,255]))return 'image/jpeg';
 if(match(0,[82,73,70,70])&&match(8,[87,69,66,80]))return 'image/webp';
 return null;
}
function validCustomArt(data){
 return typeof data==='string'&&data.length<=customArtLimit&&/^data:image\/(?:png;base64,iVBORw0KGgo|webp;base64,UklGR)[A-Za-z0-9+/]*={0,2}$/.test(data);
}
function decodeCustomArt(src){
 return new Promise((resolve,reject)=>{
  const image=new Image();
  image.onload=()=>resolve(image);
  image.onerror=()=>reject(Error('Не удалось открыть картинку. Попробуй другой файл.'));
  image.src=src;
 });
}
async function normalizeCustomArt(file){
 if(!file.size||file.size>customArtFileLimit)throw Error('Выбери картинку размером до 12 МБ.');
 const mime=customArtKind(new Uint8Array(await file.slice(0,12).arrayBuffer()));
 if(!mime)throw Error('Подойдут картинки PNG, JPG или WebP.');
 const src=URL.createObjectURL(new Blob([file],{type:mime}));
 try{
  const image=await decodeCustomArt(src),w=image.naturalWidth,h=image.naturalHeight;
  if(!w||!h)throw Error('У картинки нет размера.');
  const c=document.createElement('canvas'),x=c.getContext('2d');
  for(const maxEdge of [900,720,540,400,300,220,160]){
   const scale=Math.min(1,maxEdge/Math.max(w,h));
   c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale));
   x.imageSmoothingQuality='high';
   x.drawImage(image,0,0,c.width,c.height);
   const data=c.toDataURL('image/webp',.88);
   if(validCustomArt(data))return {data,aspect:c.height/c.width};
  }
  throw Error('Картинку не удалось уменьшить. Попробуй файл поменьше.');
 }finally{URL.revokeObjectURL(src)}
}
