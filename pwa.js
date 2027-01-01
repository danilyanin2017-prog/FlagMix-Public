(() => {
 const byId=id=>document.getElementById(id);
 const dialog=byId('appDialog'),status=byId('offlineStatus'),download=byId('offlineDownload'),progress=byId('offlineProgress'),guide=byId('installGuide'),promptButton=byId('nativeInstall');
 let promptEvent=null,registration=null,downloading=false,lastTotal=0,lastDone=0,workerReady=false;
 const standalone=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
 const ios=()=>/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 function updateInstall(){
  const installed=standalone();byId('appButtonText').textContent=installed?'Приложение':'Установить';byId('installedMark').hidden=!installed;byId('installSection').hidden=installed;promptButton.hidden=installed||!promptEvent;
  if(installed)return;
  if(promptEvent){guide.innerHTML='<p>Нажми «Установить приложение», чтобы добавить ФлагМикс на домашний экран.</p>';return}
  if(ios())guide.innerHTML='<strong>На iPhone или iPad</strong><ol><li>Открой сайт именно в Safari.</li><li>Нажми «Поделиться».</li><li>Выбери «На экран Домой».</li><li>Включи «Открыть как веб-приложение» и нажми «Добавить».</li></ol>';
  else guide.innerHTML='<strong>На Android или компьютере</strong><ol><li>Открой сайт в Chrome или другом браузере с поддержкой веб-приложений.</li><li>В меню браузера выбери «Установить приложение» или «Добавить на главный экран».</li></ol>';
 }
 function activeWorker(){return navigator.serviceWorker?.controller||registration?.active}
 function send(type){const w=activeWorker();if(!w)return false;w.postMessage({type});return true}
 function updateOffline(done,total,failed=0,finished=false){
  lastDone=done;lastTotal=total;
  progress.hidden=false;progress.max=Math.max(1,total);progress.value=done;
  if(total>0&&done===total){downloading=false;status.textContent='Готово! Все '+total+' изображений доступны без интернета.';download.textContent='✓ Всё скачано';download.disabled=true;return}
  if(downloading){status.textContent='Загружено '+done+' из '+total+' изображений…';download.disabled=true;download.textContent='Загрузка…'}
  else{status.textContent=(total?done+' из '+total+' изображений сохранено. ':'')+(failed?'Часть изображений не удалось скачать. Можно повторить.':'Скачай каталог один раз, чтобы пользоваться всеми флагами офлайн.');download.disabled=!workerReady||!navigator.onLine;download.textContent=done?'Скачать остальные изображения':'Скачать все флаги и символы'}
 }
 byId('appButton').onclick=()=>{updateInstall();if(!dialog.open)dialog.showModal();if(workerReady)send('FLAGMIX_STATUS')};byId('appClose').onclick=()=>dialog.close();dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});
 window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();promptEvent=event;updateInstall()});
 promptButton.onclick=async()=>{if(!promptEvent)return;const p=promptEvent;promptEvent=null;try{await p.prompt();await p.userChoice}catch{}updateInstall()};
 window.addEventListener('appinstalled',()=>{promptEvent=null;updateInstall()});
 window.matchMedia('(display-mode: standalone)').addEventListener?.('change',updateInstall);
 download.onclick=()=>{if(downloading||!workerReady)return;downloading=true;updateOffline(lastDone,lastTotal);if(!send('FLAGMIX_DOWNLOAD')){downloading=false;updateOffline(lastDone,lastTotal,1)}};
 window.addEventListener('online',()=>{if(workerReady)send('FLAGMIX_STATUS')});window.addEventListener('offline',()=>{if(!downloading)download.disabled=true});
 if('serviceWorker' in navigator){
  navigator.serviceWorker.addEventListener('message',event=>{
   const d=event.data;if(!d||!d.type?.startsWith('FLAGMIX_'))return;
   if(d.type==='FLAGMIX_PROGRESS')downloading=true;
   if(d.type==='FLAGMIX_COMPLETE')downloading=false;
   updateOffline(d.done||0,d.total||0,d.failed||0,d.type==='FLAGMIX_COMPLETE')
  });
  (async()=>{const alreadyControlled=!!navigator.serviceWorker.controller;try{registration=await navigator.serviceWorker.register('./sw.js');await navigator.serviceWorker.ready;workerReady=true;send('FLAGMIX_STATUS');let hadController=alreadyControlled,refreshing=false;navigator.serviceWorker.addEventListener('controllerchange',()=>{send('FLAGMIX_STATUS');if(hadController&&!refreshing){refreshing=true;location.reload()}hadController=true});registration.update().catch(()=>{})}catch{status.textContent='Офлайн-режим недоступен в этом браузере. Попробуй открыть сайт в Safari или Chrome.';download.disabled=true}})();
 }else status.textContent='Этот браузер не поддерживает офлайн-режим. Открой сайт в Safari или Chrome.';
 const exportButton=byId('backupExport'),importButton=byId('backupImport'),fileInput=byId('backupFile');
 exportButton.onclick=()=>{try{const data={format:'flagmix-backup',version:1,draft:state,collection:saved};const blob=new Blob([JSON.stringify(data)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='flagmix-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);toast('Резервная копия готова')}catch{toast('Не удалось создать копию')}};
 importButton.onclick=()=>fileInput.click();
 fileInput.onchange=async()=>{const file=fileInput.files?.[0];fileInput.value='';if(!file)return;try{if(file.size>20*1024*1024)throw Error('Размер файла слишком большой');const d=JSON.parse(await file.text());if(d.format!=='flagmix-backup'||!Array.isArray(d.collection))throw Error('Выбери резервную копию ФлагМикс');let added=0;for(const item of d.collection){if(!item?.id||!item.state||typeof item.image!=='string'||!item.image.startsWith('data:image/png;base64,')||item.image.length>3000000)continue;const norm=normalized(item.state);if(!validDraft(norm)||saved.some(x=>x.id===item.id))continue;saved.push(item);added++}const ok=persist();drawGallery();if(validDraft(d.draft)){state=d.draft;controls();render()}toast(ok?'Импортировано: '+added:'Коллекция импортирована, но хранилище переполнено')}catch(e){toast(e.message||'Не удалось открыть копию')}};
 updateInstall();
})();
