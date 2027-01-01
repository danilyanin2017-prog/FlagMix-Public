/* FlagMix PWA — only cache local app resources, never sign-in routes. */
// Increment VERSION when publishing changes to the app shell or artwork.
const VERSION='7.2.2';
const SHELL_CACHE='flagmix-pwa-shell-'+VERSION, IMAGE_CACHE='flagmix-pwa-images-6.2.0';
const root=self.registration.scope, absolute=p=>new URL(p,root).href;
const shellFiles=['index.html','countries.js','historical.js','symbols.js','territories.js','historical-territories.js','historical-territories-extra.js','territory-render.js','union-map-data.js','union-map-historical-data.js','union-map.js','atlas-year.js','atlas-year-data.json','custom-art.js','studio.js','manual-history.js','manual.js','pwa.js','manifest.webmanifest','offline-assets.json','historical-sources.html','icons/icon-192.png','icons/icon-512.png','icons/icon-maskable-512.png','icons/icon-180.png'];
const changedImages=new Set(["symbols/ba.png","symbols/bi.png","symbols/by.png","symbols/cd.png","symbols/cl.png","symbols/cx.png","symbols/eh.png","symbols/ge.png","symbols/gg.png","symbols/gl.png","symbols/h-austria-hungary.png","symbols/h-ethiopia.png","symbols/h-hawaii.png","symbols/h-tibet.png","symbols/h-venice.png","symbols/h-yugoslavia.png","symbols/hr.png","symbols/ht.png","symbols/iq.png","symbols/je.png","symbols/ke.png","symbols/ki.png","symbols/km.png","symbols/kn.png","symbols/kr.png","symbols/lc.png","symbols/lr.png","symbols/mk.png","symbols/mr.png","symbols/mt.png","symbols/mv.png","symbols/mz.png","symbols/nu.png","symbols/pa.png","symbols/ph.png","symbols/pm.png","symbols/sb.png","symbols/si.png","symbols/sk.png","symbols/sy.png","symbols/tk.png","symbols/to.png","symbols/tv.png","symbols/um.png","symbols/us.png","symbols/uy.png","symbols/va.png","symbols/vu.png","symbols/wf.png","symbols/ws.png"]);
const initialImages=['flags/fr.png','flags/jp.png','flags/br.png','symbols/jp.png','symbols/br.png'];
const shellSet=new Set(shellFiles.map(absolute)),isImage=path=>/^(flags|symbols)\/[a-z0-9-]+\.png$/.test(path);
function localPath(url){return url.startsWith(root)?url.slice(root.length).split('?')[0]:null}
function validResponse(response,path){
 if(!response||!response.ok||response.redirected||response.type==='opaque')return false;
 const mime=(response.headers.get('content-type')||'').toLowerCase();
 if(path.endsWith('.png'))return mime.startsWith('image/png')||mime.startsWith('image/');
 if(path.endsWith('.js'))return !mime.includes('text/html')&&!mime.startsWith('image/');
 if(path.endsWith('.json')||path.endsWith('.webmanifest'))return !mime.includes('text/html');
 if(path.endsWith('.html'))return mime.includes('text/html');
 return false;
}
const htmlRoutes=new Map([
 ['index.html',{requests:[''],marker:'id="canvas"'}],
 ['historical-sources.html',{requests:['historical-sources','historical-sources.html'],marker:'id="historical-maps"'}]
]);
async function canCacheResponse(response,path){
 if(!validResponse(response,path))return false;
 const page=htmlRoutes.get(path);
 return !page||(await response.clone().text()).includes(page.marker);
}
async function cacheAsset(path,cache,force=false){
 const key=absolute(path);
 if(!force&&await cache.match(key))return true;
 const urls=htmlRoutes.get(path)?.requests||[path];
 // The hosted static files rewrite .html URLs. Use the actual same-origin route,
 // not following redirects, so an auth response is never saved as the app.
 for(const url of urls){
  try{
   const response=await fetch(absolute(url),{credentials:'same-origin',cache:'reload',redirect:'error'});
   if(!await canCacheResponse(response,path))continue;
   await cache.put(key,response);return true;
  }catch{}
 }
 return false;
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const shell=await caches.open(SHELL_CACHE),images=await caches.open(IMAGE_CACHE);
 // Carry over previously downloaded flags and unchanged symbols, refreshing changed artwork.
 const oldKey='flagmix-pwa-images-6.0.0';if((await caches.keys()).includes(oldKey)){const previous=await caches.open(oldKey);const keys=await previous.keys();const refresh=[];await Promise.all(keys.map(async req=>{const path=localPath(req.url);if(!path||!isImage(path))return;if(changedImages.has(path)){refresh.push(path);return}const response=await previous.match(req);if(response)await images.put(req,response)}));let index=0;await Promise.all(Array.from({length:5},async()=>{while(index<refresh.length){const path=refresh[index++];await cacheAsset(path,images,true)}}))}
 const status=await Promise.all(shellFiles.map(p=>cacheAsset(p,shell,true)));if(status.some(v=>!v))throw Error('FlagMix app shell unavailable');
 await Promise.all(initialImages.map(p=>cacheAsset(p,images)));await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 const keys=await caches.keys();await Promise.all(keys.filter(k=>k.startsWith('flagmix-pwa-')&&k!==SHELL_CACHE&&k!==IMAGE_CACHE).map(k=>caches.delete(k)));await self.clients.claim();
})()));
async function appPage(request,path){
 const cache=await caches.open(SHELL_CACHE),key=absolute(path);let response;
 try{response=await fetch(request)}
 catch{
  const stored=await cache.match(key);if(stored)return stored;
  return new Response('ФлагМикс: подключись к интернету для первого запуска.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});
 }
 // Do not replace an online access denial with the offline copy.
 try{if(await canCacheResponse(response,path))await cache.put(key,response.clone())}catch{}
 return response;
}
async function cacheFirst(request,path,cacheName){
 const cache=await caches.open(cacheName),key=absolute(path),stored=await cache.match(key);
 if(stored)return stored;
 const response=await fetch(request);if(validResponse(response,path))try{await cache.put(key,response.clone())}catch{}return response;
}
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return;const path=localPath(event.request.url);if(path===null)return;
 if(event.request.mode==='navigate'){
  const page=path===''?'index.html':path==='historical-sources'?'historical-sources.html':path;
  if(htmlRoutes.has(page)){event.respondWith(appPage(event.request,page));return}
 }
 if(isImage(path)){event.respondWith(cacheFirst(event.request,path,IMAGE_CACHE));return}
 if(shellSet.has(absolute(path))){event.respondWith(cacheFirst(event.request,path,SHELL_CACHE))}
});
async function assetList(){
 const cache=await caches.open(SHELL_CACHE),rsp=await cache.match(absolute('offline-assets.json'));if(!rsp)return [];
 const arr=await rsp.json();return Array.isArray(arr)?arr.filter(isImage):[];
}
async function stats(){
 const [paths,cache]=await Promise.all([assetList(),caches.open(IMAGE_CACHE)]),keys=await cache.keys(),urls=new Set(keys.map(k=>k.url));return {total:paths.length,done:paths.filter(p=>urls.has(absolute(p))).length};
}
async function broadcast(msg){const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});clients.forEach(c=>c.postMessage(msg))}
let downloading=null;
async function downloadAll(){
 if(downloading)return downloading;
 downloading=(async()=>{
  const paths=await assetList(),cache=await caches.open(IMAGE_CACHE),keys=new Set((await cache.keys()).map(k=>k.url)),todo=paths.filter(p=>!keys.has(absolute(p)));let done=paths.length-todo.length,finished=done,failed=0,i=0;
  await broadcast({type:'FLAGMIX_PROGRESS',done,total:paths.length,failed:0,finished});
  async function worker(){while(i<todo.length){const path=todo[i++];const success=await cacheAsset(path,cache);if(success)done++;else failed++;finished++;if(finished%8===0||finished===paths.length)await broadcast({type:'FLAGMIX_PROGRESS',done,total:paths.length,failed,finished})}}
  await Promise.all(Array.from({length:6},worker));
  await broadcast({type:'FLAGMIX_COMPLETE',done,total:paths.length,failed,finished});
 })().finally(()=>{downloading=null});
 return downloading
}
self.addEventListener('message',event=>{
 if(event.data?.type==='FLAGMIX_STATUS'){event.waitUntil(stats().then(s=>event.source?.postMessage({type:'FLAGMIX_STATUS',...s})));return}
 if(event.data?.type==='FLAGMIX_DOWNLOAD')event.waitUntil(downloadAll());
});
