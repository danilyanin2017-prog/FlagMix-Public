/* Geographic motifs, with true outlines from Natural Earth and dated historical data. */
const territoryCache=new Map();
const extraTerritory=code=>typeof extraHistoricalTerritories!=='undefined'?extraHistoricalTerritories[code]:undefined;
const territoryGeometry=code=>extraTerritory(code)?.[1]||territoryData[code]||(typeof historicalTerritoryData!=='undefined'?historicalTerritoryData[code]:null);
const hasTerritory=code=>!!territoryGeometry(code);
const territoryYear=code=>extraTerritory(code)?.[0]??(typeof historicalTerritoryYears!=='undefined'?historicalTerritoryYears[code]:undefined);
function traceTerritory(ctx,data,x,y,w,h){
 const [tw,th,rings]=data;ctx.beginPath();
 for(const r of rings){if(r.length<6)continue;ctx.moveTo(x+r[0]*w/tw,y+r[1]*h/th);for(let i=2;i<r.length;i+=2)ctx.lineTo(x+r[i]*w/tw,y+r[i+1]*h/th);ctx.closePath()}
}
function territoryArtwork(code,img,style='flag',color='#d6ae47'){
 const data=territoryGeometry(code);if(!data||style==='flag'&&!img)return null;
 const key=[code,style,style==='solid'?color:''].join('|');if(territoryCache.has(key))return territoryCache.get(key);
 const [tw,th]=data,unit=640/Math.max(tw,th),w=Math.max(1,Math.round(tw*unit)),h=Math.max(1,Math.round(th*unit)),pad=12;
 const c=document.createElement('canvas');c.width=w+2*pad;c.height=h+2*pad;const x=c.getContext('2d',{willReadFrequently:true});
 traceTerritory(x,data,pad,pad,w,h);x.lineJoin='round';x.lineCap='round';x.strokeStyle='#15233b';x.lineWidth=7;x.stroke();x.strokeStyle='#f9f7ef';x.lineWidth=3.5;x.stroke();
 x.save();x.clip('evenodd');
 if(style==='flag'&&img){x.imageSmoothingEnabled=true;x.imageSmoothingQuality='high';x.drawImage(img,pad,pad,w,h)}
 else{x.fillStyle=color;x.fillRect(pad,pad,w,h)}
 x.restore();
 territoryCache.set(key,c);if(territoryCache.size>100)territoryCache.delete(territoryCache.keys().next().value);return c
}
