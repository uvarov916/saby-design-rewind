'use strict';
/* Сайт лежит в репозитории зашифрованным. После верного пароля lock.js кладёт расшифрованные файлы
   в хранилище этого браузера, а этот файл отдаёт их странице, как будто они пришли с сервера. */
const BOX='rewind-open',KEYS=['sw.js','site.json','lock.js','lock.css','404.html'];
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url),root=new URL(self.registration.scope);
 if(e.request.method!=='GET'||u.origin!==root.origin||!u.pathname.startsWith(root.pathname))return;
 const path=u.pathname.slice(root.pathname.length)||'index.html';
 if(KEYS.includes(path)||path.endsWith('.bin'))return;
 e.respondWith(serve(e.request,path,root))
});
async function serve(request,path,root){
 const box=await caches.open(BOX),hit=await box.match(new URL('open/'+path,root));
 if(request.mode==='navigate'){
  if(!hit)return fetch(request);
  // Вышла новая версия или сменили пароль: показываем страницу входа, она сама обновит сайт.
  const mine=await (await box.match(new URL('open/version',root)))?.text();
  try{
   const site=await (await fetch(new URL('site.json',root),{cache:'no-store',signal:AbortSignal.timeout(2500)})).json();
   if(site.version!==mine)return fetch(new URL('index.html',root),{cache:'no-store'})
  }catch{}
  return hit
 }
 if(!hit)return fetch(request);
 // Музыке нужны куски файла: без этого Safari её не играет.
 const range=/^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range')||'');if(!range)return hit;
 const body=await hit.arrayBuffer(),from=Number(range[1]),to=Math.min(range[2]?Number(range[2]):body.byteLength-1,body.byteLength-1);
 return new Response(body.slice(from,to+1),{status:206,headers:{'Content-Type':hit.headers.get('Content-Type'),'Content-Range':`bytes ${from}-${to}/${body.byteLength}`,'Accept-Ranges':'bytes','Content-Length':String(to-from+1)}})
}
