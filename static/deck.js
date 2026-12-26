import * as T from './vendor/three.module.min.js'

const TAU=2*Math.PI, R=416, R_OUT=405, R_IN=115
const cx=-62, px=367, py=266, length=500, rest=.055
const distance=Math.hypot(px-cx,py)

export function band(r,n){
 return Math.max(0,Math.min(n-1,Math.floor((R_OUT-r)/(R_OUT-R_IN)*n)))
}
function angle(r){
 // Law of Cosines: intersect the stylus sweep with the selected spiral radius.
 const cos=T.MathUtils.clamp((distance**2+length**2-r**2)/(2*distance*length),-1,1)
 return Math.acos(cos)-Math.atan2(px-cx,py)
}
function spiralBounds(n){
 const secTurns=.72, headTurns=.45, tailTurns=.35
 const turns=Math.max(2,n-1)+secTurns+headTurns+tailTurns
 const pitch=(R_OUT-R_IN)/turns
 const fontSize=Math.min(24,Math.max(11,pitch*.78))
 const radialLift=Math.min(fontSize*.65,pitch*.22)
 const rStart=Math.min(R_OUT-fontSize-radialLift-6, n<=2?R_OUT-38:R_OUT-14)
 const rEnd=R_IN+10
 return {turns,pitch,fontSize,radialLift,rStart,rEnd,headTurns,tailTurns}
}
function spiralU(i,n){
 const {turns,headTurns,tailTurns}=spiralBounds(n)
 const u0=headTurns/turns, u1=(turns-tailTurns)/turns
 if(n<=1)return u0
 const ci=Math.max(0,Math.min(n-1,i))
 return u0+(ci/(n-1))*(u1-u0)
}
function trackRadius(i,n,frac=0){
 if(!n)return R_OUT
 const ci=Math.max(0,Math.min(n-1,i))
 const f=Math.max(0,Math.min(1,frac||0))
 const {rStart,rEnd}=spiralBounds(n)
 const uStart=spiralU(ci,n)
 const uEnd=ci<n-1?spiralU(ci+1,n):1
 const u=uStart+(uEnd-uStart)*f
 return rStart-(rStart-rEnd)*u
}
function drawSpiralDisc(c,tracks,index){
 const n=tracks.length
 // Clean circular outer rim & inner run-out circle
 c.beginPath();c.arc(0,0,R,0,TAU);c.fillStyle='#faf7f1';c.fill()
 c.lineWidth=2.6;c.strokeStyle='rgba(26,25,23,.22)';c.stroke()
 c.beginPath();c.arc(0,0,111,0,TAU);c.lineWidth=1.4;c.strokeStyle='rgba(26,25,23,.15)';c.stroke()
 if(!n)return

 const {turns,fontSize,radialLift,rStart,rEnd}=spiralBounds(n)
 const maxTheta=turns*TAU, startTheta=-Math.PI*.4
 const drPerRad=(rStart-rEnd)/maxTheta

 // Physically accurate CCW inward Archimedes spiral (matches CW platter rotation)
 const steps=Math.max(720,Math.round(turns*72))
 c.beginPath()
 for(let s=0;s<=steps;s++){
   const u=s/steps, th=startTheta-u*maxTheta, r=rStart-(rStart-rEnd)*u
   const x=r*Math.cos(th), y=r*Math.sin(th)
   if(s===0)c.moveTo(x,y); else c.lineTo(x,y)
 }
 c.lineWidth=1.2;c.strokeStyle='rgba(26,25,23,.16)';c.stroke()

 // Plot each track title ONCE along the CCW spiral (text reads naturally left-to-right / CW)
 c.textAlign='center';c.textBaseline='middle'
 tracks.forEach(({title},i)=>{
   const active=i===index
   const u=spiralU(i,n)
   let th=startTheta-u*maxTheta
   let r=rStart-(rStart-rEnd)*u

   c.beginPath();c.arc(r*Math.cos(th),r*Math.sin(th),active?5.5:3.4,0,TAU)
   c.fillStyle=active?'#c44a2d':'rgba(26,25,23,.45)';c.fill()

   // Step slightly CW from the start node so text reads left-to-right while hugging the CCW groove
   const pad=12/Math.max(r,40)
   th+=pad; r+=pad*drPerRad
   c.font=(active?'700 ':'400 ')+fontSize+'px -apple-system,BlinkMacSystemFont,sans-serif'
   c.fillStyle=active?'#c44a2d':'rgba(26,25,23,.68)'
   const label=String(i+1).padStart(2,'0')+' '+title
   for(const ch of Array.from(label)){
     const w=c.measureText(ch).width+fontSize*.04
     const half=w/(2*Math.max(r,40))
     th+=half; r+=half*drPerRad
     const rr=Math.min(R-fontSize*.7-4, r+radialLift)
     c.save()
     c.translate(rr*Math.cos(th),rr*Math.sin(th))
     c.rotate(th+Math.PI/2)
     c.fillText(ch,0,0)
     c.restore()
     th+=half; r+=half*drPerRad
   }
 })
}

export function deck(canvas,audio,actions){
 const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true})
 renderer.setPixelRatio(Math.min(devicePixelRatio,2))
 const scene=new T.Scene(),cam=new T.OrthographicCamera(-500,500,500,-500,1,2000)
 cam.position.z=1000
 const ink='#1a1917',paper='#faf7f1',accent='#c44a2d'
 function add(parent,geometry,color,x,y,z){
   const obj=new T.Mesh(geometry,new T.MeshBasicMaterial({color}))
   obj.position.set(x,y,z);parent.add(obj)
   return obj
 }
 function dot(parent,r,color,x,y,z){
   return add(parent,new T.CircleGeometry(r,96),color,x,y,z)
 }
 function layer(size,res,x,z){
   const surface=document.createElement('canvas')
   surface.width=surface.height=res
   const c=surface.getContext('2d')
   c.translate(res/2,res/2);c.scale(res/size,res/size)
   const map=new T.CanvasTexture(surface)
   map.colorSpace=T.SRGBColorSpace
   const plane=add(scene,new T.PlaneGeometry(size,size),'white',x,0,z)
   Object.assign(plane.material,{map,transparent:true,depthWrite:false})
   plane.renderOrder=z
   return {plane,c,map}
 }

 const disc=layer(840,2048,cx,2)
 let album,index=0

 function paint(){
   const c=disc.c,tracks=album?.tracks||[]
   c.clearRect(-420,-420,840,840)
   c.save()
   drawSpiralDisc(c,tracks,index)
   c.beginPath();c.arc(0,0,105,0,TAU);c.fillStyle=accent;c.fill()
   c.beginPath();c.arc(0,0,11,0,TAU);c.fillStyle=ink;c.fill()
   c.beginPath();c.arc(0,0,6,0,TAU);c.fillStyle=paper;c.fill()
   c.restore();disc.map.needsUpdate=true;wake()
 }

 // Offset tonearm with smooth inward bend toward stylus (0, -length)
 const arm=new T.Group()
 scene.add(arm);arm.position.set(px,py,60);arm.rotation.z=rest
 function bar(w,h,y,z,color=ink){
   const m=add(arm,new T.BoxGeometry(w,h,3),color,0,y,z)
   m.renderOrder=20+z
   return m
 }
 const armCurve=new T.CatmullRomCurve3([
   new T.Vector3(0,118,0),
   new T.Vector3(0,0,0),
   new T.Vector3(14,-210,0),
   new T.Vector3(24,-358,0),
   new T.Vector3(22,-396,0),
   new T.Vector3(8,-456,0),
   new T.Vector3(0,-496,0),
 ])
 add(arm,new T.TubeGeometry(armCurve,48,11,12,false),'#999994',0,0,0).renderOrder=20
 add(arm,new T.TubeGeometry(armCurve,48,9,12,false),ink,0,0,4).renderOrder=24
 bar(58,76,102,4)
 for(const y of [64,140])dot(arm,29,ink,0,y,6).renderOrder=26
 dot(arm,62,ink,0,0,8).renderOrder=28;dot(arm,46,'#747471',0,0,9).renderOrder=29
 dot(arm,43,ink,0,0,10).renderOrder=30;dot(arm,9,paper,0,0,11).renderOrder=31
 const headGroup=new T.Group()
 headGroup.position.set(6,-468,6)
 headGroup.rotation.z=-.22
 arm.add(headGroup)
 const head=new T.Shape()
 head.moveTo(-14,36);head.lineTo(14,36);head.lineTo(10,-32);head.lineTo(-10,-32);head.closePath()
 add(headGroup,new T.ExtrudeGeometry(head,{depth:4,bevelEnabled:false}),ink,0,0,0).renderOrder=26
 dot(arm,7,accent,0,-length,12).renderOrder=32

 let frame=null,last=null,liftVal=1
 function wake(){
   if(!document.hidden&&frame===null)frame=requestAnimationFrame(draw)
 }
 function draw(now){
   frame=null
   if(document.hidden)return
   const dt=last===null?1/60:Math.min(.05,(now-last)/1000)
   last=now
   const n=album?.tracks.length||0
   const parked=!n||audio.dataset.stopped==='true'
   const frac=audio.duration?audio.currentTime/audio.duration:0
   const rawTarget=parked?rest:angle(trackRadius(index,n,frac))
   const target=Number.isFinite(rawTarget)?rawTarget:rest
   if(!Number.isFinite(arm.rotation.z))arm.rotation.z=rest
   const delta=target-arm.rotation.z
   const wantLift=parked||audio.paused||Math.abs(delta)>.01?1:0
   liftVal=T.MathUtils.damp(liftVal,wantLift,20,dt)
   arm.scale.setScalar(1+liftVal*.018)
   if(!parked||liftVal>.65)
     arm.rotation.z=Math.abs(delta)<.0001?target:T.MathUtils.damp(arm.rotation.z,target,16,dt)
   if(!audio.paused)disc.plane.rotation.z-=dt*TAU*10/60
   renderer.render(scene,cam)
   if(!audio.paused||arm.rotation.z!==target||Math.abs(wantLift-liftVal)>.002)wake()
   else last=null
 }
 document.addEventListener('visibilitychange',()=>{
   if(document.hidden){cancelAnimationFrame(frame);frame=last=null}
   else wake()
 })
 for(const event of ['play','pause','park','seeked','durationchange'])audio.addEventListener(event,wake)

 function updateCamera(){
   const w=canvas.clientWidth,h=canvas.clientHeight
   if(!w||!h)return
   const unit=1000/Math.min(w*.88,h*.96)
   Object.assign(cam,{left:-w*unit/2,right:w*unit/2,top:h*unit/2,bottom:-h*unit/2})
   cam.updateProjectionMatrix();renderer.setSize(w,h,false);wake()
 }
 new ResizeObserver(updateCamera).observe(canvas)

 function hit(e){
   const rect=canvas.getBoundingClientRect()
   const x=cam.left+(e.clientX-rect.left)/rect.width*(cam.right-cam.left)
   const y=cam.top-(e.clientY-rect.top)/rect.height*(cam.top-cam.bottom)
   if(Math.hypot(x-px,y-py)<=67)return 'stop'
   const r=Math.hypot(x-cx,y)
   if(r>=R_IN&&r<=R_OUT&&album?.tracks.length)return band(r,album.tracks.length)
   if(r<=R)return 'flip'
 }
 let press
 canvas.onpointerdown=e=>{
   if(!e.isPrimary||e.button!==0)return
   const key=hit(e)
   if(key===undefined)return
   press={key,id:e.pointerId,x:e.clientX,y:e.clientY}
   canvas.setPointerCapture(e.pointerId)
 }
 canvas.onpointermove=e=>{
   const key=hit(e)
   canvas.style.cursor=key===undefined?'default':'pointer'
   if(press?.id!==e.pointerId||typeof press.key!=='number'||typeof key!=='number')return
   if(!press.drag&&Math.hypot(e.clientX-press.x,e.clientY-press.y)<4)return
   press.drag=true
   if(key!==index)actions.drop(key)
   else if(audio.paused)actions.flip()
 }
 canvas.onpointerup=e=>{
   if(press?.id!==e.pointerId)return
   const {key,drag}=press,end=hit(e)
   press=null
   if(typeof key==='number'&&typeof end==='number'){
     if(end!==index)actions.drop(end)
     else if(!drag)actions.flip()
   }else if(key===end){
     actions[key]()
   }
 }
 canvas.onlostpointercapture=canvas.onpointercancel=()=>{press=null}
 canvas.onkeydown=e=>{
   const fn={' ':actions.flip,Home:actions.stop,ArrowLeft:()=>actions.step(-1),ArrowRight:()=>actions.step(1)}[e.key]
   if(fn){e.preventDefault();fn()}
 }
 return (a,i)=>{
   album=a;index=i
   updateCamera()
   paint()
 }
}
