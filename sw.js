// Offline-Speicher für die App. Bei einer neuen Version die Zahl erhöhen.
const C='training-v130';
const M='ltfi-m3d-2';   // 3D-Modell: eigener Speicher, bleibt bei neuen App-Versionen erhalten (Zahl nur bei neuem Modell oder neuem Three.js erhöhen)
const CORE=['./','./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png','./apple-touch-icon.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>/^(training-|ltfi-m3d-)/.test(k)&&k!==C&&k!==M).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET')return;
  const u=new URL(r.url);if(u.origin!==location.origin&&u.hostname!=='cdnjs.cloudflare.com')return;
  // 3D-Dateien: einmal laden, danach nur noch aus dem Speicher (3,5 MB nicht jedes Mal neu)
  if(u.origin===location.origin&&u.pathname.includes('/m3d/')){e.respondWith(caches.open(M).then(async c=>{const h=await c.match(r);if(h)return h;const res=await fetch(r);if(res.status===200)c.put(r,res.clone());return res}));return}
  e.respondWith(caches.open(C).then(async c=>{
    const hit=await c.match(r,{ignoreSearch:true});
    const net=fetch(r).then(res=>{if(res&&(res.ok||res.type==='opaque'))c.put(r,res.clone());return res&&(res.ok||res.type==='opaque')?res:hit||res}).catch(()=>hit||Response.error());   // Fehlerseite (503, 404): lieber die gespeicherte Version
    // Seite selbst: erst Internet (max. 3 s), sonst gespeicherte Version -> neueste Version schon beim 1. Öffnen
    if(r.mode==='navigate'&&hit)return Promise.race([net,new Promise(ok=>setTimeout(()=>ok(hit),3000))]);
    return hit||net;
  }));
});
