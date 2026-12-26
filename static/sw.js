const shell='spiral-shell-v1', offline='spiral-offline-v1'
const files=['/','/static/styles.css','/static/app.js','/static/deck.js',
 '/static/vendor/three.module.min.js','/manifest.webmanifest','/icon-192.png','/icon-512.png']
self.oninstall=e=>e.waitUntil(caches.open(shell).then(c=>c.addAll(files)).then(()=>self.skipWaiting()))
self.onactivate=e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==shell&&k!==offline).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))

async function media(req,path){
 const hit=await (await caches.open(offline)).match(path)
 if(!hit)return fetch(req)
 const range=req.headers.get('Range')
 if(!range||!path.startsWith('/audio/'))return hit
 const buf=await hit.arrayBuffer(), n=buf.byteLength
 const m=/^bytes=(\d*)-(\d*)$/i.exec(range)
 const start=m?.[1]?Number(m[1]):Math.max(0,n-Number(m?.[2]))
 const end=m?.[1]&&m[2]?Math.min(n-1,Number(m[2])):n-1
 if(!(start<=end))return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+n}})
 return new Response(buf.slice(start,end+1),{status:206,headers:{
  'Content-Type':hit.headers.get('Content-Type'),'Accept-Ranges':'bytes',
  'Content-Length':String(end-start+1),'Content-Range':'bytes '+start+'-'+end+'/'+n}})
}
self.onfetch=e=>{
 const r=e.request,u=new URL(r.url)
 if(r.method!=='GET'||u.origin!==location.origin)return
 if(files.includes(u.pathname))e.respondWith(caches.open(shell).then(c=>c.match(u.pathname)).then(h=>h||fetch(r)))
 else if(/^\/(audio|art)\//.test(u.pathname))e.respondWith(media(r,u.pathname))
}
