'use strict';
const $=s=>document.querySelector(s),BOX='rewind-open',root=new URL('./',location.href.split('#')[0]);
const types={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',svg:'image/svg+xml',webp:'image/webp',png:'image/png',mp3:'audio/mpeg',woff2:'font/woff2'};
const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
// Пробелы вместо дефисов и большие буквы не мешают.
const clean=s=>s.trim().toLowerCase().replace(/[\s_–—-]+/g,'-');
const note=t=>{$('#note').textContent=t};
/* Ключ запоминается только в этом браузере и так, что прочитать его обратно нельзя. */
const store=(mode,act)=>new Promise((ok,no)=>{const r=indexedDB.open('rewind-key',1);r.onupgradeneeded=()=>r.result.createObjectStore('k');r.onerror=()=>no(r.error);r.onsuccess=()=>{const q=act(r.result.transaction('k',mode).objectStore('k'));q.onsuccess=()=>{ok(q.result);r.result.close()};q.onerror=()=>no(q.error)}});
const saved=()=>store('readonly',s=>s.get('key')).catch(()=>null),save=k=>store('readwrite',s=>s.put(k,'key')).catch(()=>{}),forget=()=>store('readwrite',s=>s.delete('key')).catch(()=>{});
async function fromPassword(word,site){
 const raw=await crypto.subtle.importKey('raw',new TextEncoder().encode(clean(word)),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:bytes(site.salt),iterations:site.rounds},raw,{name:'AES-GCM',length:256},false,['decrypt'])
}
// Верный ли пароль, видно сразу: им закрыт ключ от сайта.
async function siteKey(key,site){
 try{return await crypto.subtle.importKey('raw',await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(site.keyIv)},key,bytes(site.key)),'AES-GCM',false,['decrypt'])}catch{return null}
}
async function download(site){
 const all=new Uint8Array(site.size),bar=$('.bar i');let at=0;$('.bar').hidden=false;
 for(const name of site.parts){
  const r=await fetch(new URL(name+'?v='+site.version,root));if(!r.ok)throw Error('нет файла '+name);
  const reader=r.body.getReader();
  for(;;){const {done,value}=await reader.read();if(done)break;all.set(value,at);at+=value.length;bar.style.width=Math.max(4,100*at/site.size)+'%'}
 }
 if(at!==site.size)throw Error('файл скачался не целиком');
 return all
}
async function worker(){
 if(!('serviceWorker' in navigator)||!window.caches)throw Error('no-worker');
 const reg=await navigator.serviceWorker.register(new URL('sw.js',root),{scope:root.pathname,updateViaCache:'none'});
 await navigator.serviceWorker.ready;return reg
}
async function unlock(key,site){
 const inner=await siteKey(key,site);if(!inner)return false;
 document.body.classList.add('work');note('');$('#say').textContent='Наряжаем ёлку, это пара секунд.';
 await worker();
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(site.iv)},inner,await download(site));
 const head=new DataView(plain).getUint32(0),list=JSON.parse(new TextDecoder().decode(new Uint8Array(plain,4,head)));let at=4+head;
 await caches.delete(BOX);const box=await caches.open(BOX);
 for(const [name,size] of list){
  await box.put(new URL('open/'+name,root),new Response(new Uint8Array(plain,at,size),{headers:{'Content-Type':types[name.split('.').pop()]||'application/octet-stream','Content-Length':String(size)}}));at+=size
 }
 await save(key);await box.put(new URL('open/version',root),new Response(site.version));
 // В ссылке с ключом может стоять страница, которую надо открыть: #k=пароль&to=/ratings
 const hash=location.hash.startsWith('#k=')?'#'+(location.hash.split('&to=')[1]||'/'):location.hash;
 try{sessionStorage.setItem('rewind-opened',Date.now())}catch{}
 history.replaceState(null,'',root.pathname+hash);location.reload();return true
}
function failed(e){
 document.body.classList.remove('work');$('.bar').hidden=true;$('#pass').disabled=$('form button').disabled=false;$('#say').textContent='Сайт для своих. Введи пароль, и праздник откроется.';
 note(e.message==='no-worker'?'В этом режиме браузера сайт не откроется. Попробуй обычное окно, не приватное.':'Не получилось открыть. Проверь интернет и попробуй ещё раз.')
}
(async()=>{
 let site;try{site=await (await fetch(new URL('site.json',root),{cache:'no-store'})).json()}catch{note('Нет связи. Обнови страницу, когда появится интернет.');return}
 const form=$('#form'),pass=$('#pass');
 form.onsubmit=async e=>{
  e.preventDefault();if(!pass.value.trim())return;
  note('');pass.disabled=form.querySelector('button').disabled=true;
  try{
   if(await unlock(await fromPassword(pass.value,site),site))return;
   pass.disabled=form.querySelector('button').disabled=false;note('Пароль не подошёл. Проверь раскладку: слова латиницей, через дефис.');form.classList.remove('shake');void form.offsetWidth;form.classList.add('shake');pass.select()
  }catch(x){failed(x)}
 };
 // Только что открыли, а страница снова эта: браузер не даёт работать хранилищу. По кругу не ходим.
 let again=0;try{again=Date.now()-Number(sessionStorage.getItem('rewind-opened')||0);sessionStorage.removeItem('rewind-opened')}catch{}
 if(again&&again<15000){failed(Error('no-worker'));return}
 // Ссылка с ключом открывает сайт сама. Иначе пробуем ключ, который остался с прошлого раза.
 const linked=location.hash.startsWith('#k=')?decodeURIComponent(location.hash.slice(3).split('&to=')[0]):'';
 try{
  if(linked){if(await unlock(await fromPassword(linked,site),site))return;note('Ссылка устарела. Попроси новую или введи пароль.')}
  const key=await saved();if(key){if(await unlock(key,site))return;await forget();await caches.delete(BOX);if(!linked)note('Пароль сменили, введи новый.')}
 }catch(x){failed(x);return}
 pass.focus()
})();
// Ссылку с ключом вставили в эту же вкладку.
addEventListener('hashchange',()=>{if(location.hash.startsWith('#k='))location.reload()});
