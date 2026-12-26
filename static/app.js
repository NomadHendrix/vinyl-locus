import {deck} from './deck.js'
const $=s=>document.querySelector(s)
const audio=$('audio'),seek=$('input'),pin=$('#pin'),sheet=$('dialog'),crate=$('#crate')
let albums=[],current,index=0,cache,busy=false,online=false,timer,changeDisc,active=false
const pins=new Map()
const path=t=>'/audio/'+t.id
const marker=a=>'/pinned/'+a.id
const assets=a=>[...a.tracks.map(path),...(a.has_art&&a.art_url?[a.art_url]:[])]
function message(text){
 const out=$('output')
 ;(sheet.open?sheet:document.body).append(out);out.hidden=false;out.textContent=text;clearTimeout(timer)
 timer=setTimeout(()=>out.hidden=true,4500)
}
function flip(){audio.paused?play():audio.pause()}
try{
 changeDisc=deck($('canvas'),audio,{flip,stop,step,drop:i=>select(current,i,true)})
}catch{message('3D requires WebGL 2')}
function sleeve(a){
 const c=document.createElement('canvas')
 c.width=c.height=320
 const g=c.getContext('2d'),seed=parseInt(a.id.slice(0,4),16)
 g.fillStyle=['#c44a2d','#2e5c55','#495a63','#8a6d3b'][seed%4]
 g.fillRect(0,0,320,320)
 g.fillStyle='#faf7f1';g.font='bold 27px Georgia';g.fillText(a.album,19,45,282)
 g.font='16px system-ui';g.fillText(a.artist,20,73,280)
 return c.toDataURL()
}

// Synchronized Gaussian-hill edge Crate sidebar (dot-free, single-screen all albums)
const dots=$('#dots')
let opened=false,drag=null,hot=-1,focusT=.5
const TOP=.16,SPAN=.68,SIGMA=.15
const gauss=t=>Math.exp(-Math.pow((t-focusT)/SIGMA,2))
const depth=(t,expanded)=>expanded?14+30*gauss(t):10+6*gauss(t)
function updateCurve(){
 const w=crate.clientWidth,h=crate.clientHeight
 if(!w||!h)return
 const point=t=>[(w-depth(t,opened)).toFixed(1),(h*(TOP+SPAN*t)).toFixed(1)]
 $('#crate path').setAttribute('d','M'+Array.from({length:81},(_,i)=>point(i/80)).join(' L'))
 if(!opened)return
 const kids=Array.from(dots.children),n=kids.length
 kids.forEach((btn,i)=>{
   const t=n<=1?.5:i/(n-1),g=gauss(t)
   const isHot=i===hot
   btn.style.top=(h*(TOP+SPAN*t))+'px'
   btn.style.right=(depth(t,true)+10)+'px'
   btn.style.fontSize=(9.5+11.5*g).toFixed(2)+'px'
   btn.style.opacity=isHot?'1':(0.38+0.55*g).toFixed(2)
   btn.classList.toggle('hot',isHot)
 })
}
function render(){
 dots.replaceChildren(...albums.map(a=>{
   const btn=document.createElement('button')
   btn.tabIndex=opened?0:-1
   btn.title=a.album
   btn.append(Object.assign(document.createElement('span'),{textContent:a.album}))
   if(pins.has(a.id))btn.append(Object.assign(document.createElement('small'),{textContent:'✓'}))
   btn.onclick=()=>choose(a)
   return btn
 }))
 updateCurve()
 mark()
}
function showArc(open){
 drag=null;hot=-1
 opened=open
 const idx=Math.max(0,albums.indexOf(current))
 focusT=albums.length<=1?.5:idx/(albums.length-1)
 if(open)hot=idx
 crate.classList.toggle('open',open)
 $('main').inert=open
 render()
}
function choose(a){
 showArc(false)
 if(!a||a===current||a.id===current?.id)return
 select(a,0,true)
}
window.addEventListener('resize',updateCurve)
document.addEventListener('keydown',e=>{if(opened&&e.key==='Escape')showArc(false)})
function slide(e){
 const t=(e.clientY/crate.clientHeight-TOP)/SPAN
 const clamp=x=>Math.max(0,Math.min(1,x))
 focusT=clamp(t)
 const away=crate.clientWidth-e.clientX-depth(focusT,true)>crate.clientWidth*.48
 hot=away||!albums.length?-1:Math.round(focusT*(albums.length-1))
 updateCurve()
}
crate.onpointerdown=e=>{
 if(!e.isPrimary||e.button!==0)return
 if(e.target.id!=='strip'){
   if(!e.target.closest('button'))showArc(false)
   return
 }
 if(!opened)showArc(true)
 drag=e.pointerId
 crate.setPointerCapture(drag)
 slide(e)
}
crate.onpointermove=e=>{if(e.pointerId===drag)slide(e)}
crate.onpointerup=e=>{
 if(e.pointerId!==drag)return
 slide(e)
 if(hot<0||!albums[hot])showArc(false)
 else choose(albums[hot])
}
crate.onpointercancel=crate.onlostpointercapture=e=>{if(e.pointerId===drag)showArc(false)}

function mark(){
 Array.from(dots.children).forEach((btn,i)=>btn.setAttribute('aria-current',albums[i]===current))
 const pinned=pins.has(current?.id)
 if(!busy)pin.textContent=pinned?'✓ Remove Offline Copy':'Pin LP Offline'
}
function select(a,i,start=false,pos=0){
 if(!a)return
 const track=a.tracks[i],cover=(a.has_art&&a.art_url)?a.art_url:sleeve(a)
 current=a;index=i;active=false
 audio.dataset.stopped=String(!start&&!pos)
 audio.src=path(track)
 if(pos>0)audio.currentTime=pos
 if(start)play()
 changeDisc?.(a,i)
 $('#title').textContent=track.title
 mark();clock()
 $('article').replaceChildren(...a.tracks.map((t,j)=>{
   const btn=document.createElement('button')
   btn.textContent=String(j+1).padStart(2,'0')+'   '+t.title
   btn.setAttribute('aria-current',j===i)
   btn.onclick=()=>{sheet.close();select(a,j,true)}
   return btn
 }))
 if('mediaSession' in navigator&&window.MediaMetadata){
   navigator.mediaSession.metadata=new MediaMetadata({title:track.title,artist:a.artist,album:a.album,artwork:[{src:cover}]})
 }
}
function play(){
 if(!current)return
 audio.dataset.stopped='false'
 audio.play().catch(e=>{if(e.name==='AbortError')return;report();message('Playback unavailable. Check connection or audio format.')})
}
function step(delta){
 if(!current)return
 const i=index+delta
 if(current.tracks[i])return select(current,i,true)
 const a=albums[(albums.indexOf(current)+delta+albums.length)%albums.length]
 select(a,delta>0?0:a.tracks.length-1,true)
}
function report(){
 if(!active||!current)return
 const state={track_id:current.tracks[index].id,pos:audio.currentTime,updated_at:Date.now()/1000,
 playlist:current.tracks.map(t=>t.id)}
 try{localStorage.setItem('playback',JSON.stringify(state))}catch{}
 if(online)fetch('/state',{method:'POST',body:JSON.stringify(state),keepalive:true}).catch(()=>{})
}
function clock(){
 const fmt=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')
 seek.style.setProperty('--p',(100*audio.currentTime/audio.duration||0)+'%')
 seek.max=audio.duration||0;seek.value=audio.currentTime
 $('time').textContent=fmt(audio.currentTime);$('#end').textContent=fmt(audio.duration||0)
}
audio.onplaying=()=>{active=true;report()}
audio.onpause=report
audio.onplay=()=>{audio.dataset.stopped='false';report()}
audio.onended=()=>step(1)
audio.ontimeupdate=audio.ondurationchange=clock
audio.onseeked=report
setInterval(()=>{if(!audio.paused)report()},5000)
window.onpagehide=report
seek.oninput=()=>{if(audio.duration)audio.currentTime=+seek.value}
function stop(){
 if(!current)return
 audio.dataset.stopped='true'
 audio.pause();audio.currentTime=0
 audio.dispatchEvent(new Event('park'))
 report();clock()
}
const titles={tracks:'Tracklist',settings:'Deck Settings'}
for(const btn of document.querySelectorAll('[data-sheet]'))btn.onclick=()=>{
 const name=btn.dataset.sheet
 for(const id in titles)$('#'+id).hidden=id!==name
 $('#heading').textContent=titles[name]
 sheet.showModal();sheet.scrollTop=0
}
sheet.onclick=e=>{if(e.clientY<sheet.getBoundingClientRect().top)sheet.close()}
$('#close').onclick=()=>sheet.close()
if('mediaSession' in navigator){
 for(const [action,fn] of Object.entries({play,stop,pause:()=>audio.pause(),previoustrack:()=>step(-1),
 nexttrack:()=>step(1),seekto:e=>{audio.currentTime=e.seekTime}})){
   try{navigator.mediaSession.setActionHandler(action,fn)}catch{}
 }
}
async function offlineSetup(){
 if(!isSecureContext||!navigator.serviceWorker||!window.caches)return
 try{
   await navigator.serviceWorker.register('/sw.js')
   cache=await caches.open('spiral-offline-v1')
   for(const req of await cache.keys()){
     if(new URL(req.url).pathname.startsWith('/pinned/')){
       const a=await (await cache.match(req)).json()
       pins.set(a.id,a)
     }
   }
 }catch{message('Offline storage unavailable')}
}
pin.onclick=async()=>{
 if(!cache)return message(isSecureContext?'Offline storage unavailable':'Use HTTPS on your tailnet to pin LPs')
 if(busy||!current)return
 const a=current,stored=pins.get(a.id),added=[]
 busy=pin.disabled=$('#scan').disabled=true
 try{
   if(stored){
     await cache.delete(marker(a));pins.delete(a.id)
     for(const url of assets(stored))await cache.delete(url)
     message('Removed offline copy')
   }else{
     if(!navigator.serviceWorker.controller){message('Offline player is starting. Try again shortly.');return}
     const urls=assets(a)
     for(const url of urls){
       pin.textContent='Pin LP Offline · '+added.length+'/'+a.tracks.length
       const r=await fetch(url,{cache:'no-store'})
       if(r.status!==200)throw Error()
       await cache.put(url,r);added.push(url)
     }
     await cache.put(marker(a),new Response(JSON.stringify(a)))
     pins.set(a.id,a);message('Saved offline')
   }
 }catch{
   message('Storage or network error. Check available space.')
   await Promise.allSettled(added.map(url=>cache.delete(url)))
 }finally{
   busy=pin.disabled=$('#scan').disabled=false
   render()
 }
}
async function json(url,options){
 const r=await fetch(url,options)
 if(!r.ok)throw Error()
 return r.json()
}
async function load(){
 let data
 try{data=await json('/api/albums');online=true}catch{online=false}
 $('#status').textContent=online?(data.notice||location.hostname==='127.0.0.1'?'Local':'Tailscale'):'Offline'
 albums=data?.albums||[...pins.values()]
 if(data)for(const a of pins.values())if(!albums.some(b=>b.id===a.id))albums.push(a)
 const match=albums.find(a=>a.id===current?.id)
 const i=match?.tracks.findIndex(t=>t.id===current.tracks[index].id)
 if(i>=0){
   current=match;index=i
   if(audio.paused)select(match,i,false,audio.currentTime)
 }else{
   audio.pause();current=null
   let state
   try{state=JSON.parse(localStorage.getItem('playback'))}catch{}
   if(online)try{
     const remote=(await json('/sync/pull')).playback_state
     if(remote.updated_at>(state?.updated_at||0))state=remote
   }catch{}
   const a=albums.find(a=>a.tracks.some(t=>t.id===state?.track_id))
   if(a)select(a,a.tracks.findIndex(t=>t.id===state.track_id),false,state.pos)
   else if(albums.length)select(albums[0],0)
   else{$('article').replaceChildren();$('#title').textContent=online?'No records found':'No pinned records';changeDisc?.(null,0)}
 }
 render()
}
$('#scan').onclick=async()=>{
 if(busy)return
 $('#scan').disabled=pin.disabled=true
 try{
   const result=await json('/api/rescan',{method:'POST'})
   await load();message(result.albums+' LPs · '+result.tracks+' tracks')
 }catch{message('Could not rescan the library')}
 finally{$('#scan').disabled=pin.disabled=false}
}
window.onoffline=()=>{online=false;$('#status').textContent='Offline'}
window.ononline=load
offlineSetup().then(load)
