// Guarda a página no celular para abrir mesmo sem sinal. Nunca toca nas chamadas ao GitHub.
const V='v4',A=['./','estilo.css','app.js','mapa.json','manifest.json','icone.svg'];
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(A.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
 e.respondWith((async()=>{const c=await caches.open(V),g=await c.match(r,{ignoreSearch:true});
  const rede=fetch(r).then(x=>{if(x.ok)c.put(r,x.clone());return x});rede.catch(()=>{});
  if(!g)return rede;
  return Promise.race([rede.catch(()=>g),new Promise(k=>setTimeout(k,3000,g))])})())});
