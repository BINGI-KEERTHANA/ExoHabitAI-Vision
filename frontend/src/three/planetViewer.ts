import * as THREE from "three";
export type PlanetViewerController = { pause():void; resume():void; reset():void; dispose():void; isPaused():boolean; };
type Opts = { radius?: number|null; mass?: number|null; temperature?: number|null; name?: string; onStatus?: (s:string)=>void };
export function mountPlanetViewer(canvas: HTMLCanvasElement, opts: Opts): PlanetViewerController {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const small = window.matchMedia("(max-width: 800px)").matches;
  const dpr = Math.min(window.devicePixelRatio||1, small?1.25:1.75);
  const renderer = new THREE.WebGLRenderer({canvas, antialias: !small, alpha:true, powerPreference:"high-performance"});
  renderer.setPixelRatio(dpr); renderer.setClearColor(0x000000,0); renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45,1,0.1,100);
  const base = new THREE.Vector3(0,0,4.6); camera.position.copy(base); camera.lookAt(0,0,0);
  scene.add(new THREE.AmbientLight(0x9db7d8,0.45));
  const key = new THREE.DirectionalLight(0xfff1d6,2.0); key.position.set(4,2,3); scene.add(key);
  const rim = new THREE.PointLight(0x7fd8ff,0.8,20); rim.position.set(-4,1,-3); scene.add(rim);

  // size is illustrative: map radius to visual scale (Earth=1)
  const r = typeof opts.radius === "number" && opts.radius>0 ? opts.radius : 1;
  const visualR = Math.max(0.7, Math.min(1.8, 0.9 + Math.log10(Math.max(r,0.2)) * 0.35));
  const tex = makeTexture(opts);
  const geo = new THREE.SphereGeometry(visualR, small?36:56, small?36:56);
  const mat = new THREE.MeshStandardMaterial({map:tex, roughness:0.82, metalness:0.04});
  const planet = new THREE.Mesh(geo,mat); scene.add(planet);
  const glow = new THREE.Mesh(new THREE.SphereGeometry(visualR*1.05,32,32), new THREE.MeshBasicMaterial({color:0x7fd8ff, transparent:true, opacity:0.08, side:THREE.BackSide}));
  scene.add(glow);
  const stars = makeStars(small?300:700); scene.add(stars);

  let dragging=false,lx=0,ly=0,yaw=0,pitch=0,ty=0,tp=0,zoom=1,user=false;
  const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
  function onDown(e:PointerEvent){dragging=true;user=true;lx=e.clientX;ly=e.clientY;canvas.setPointerCapture(e.pointerId);}
  function onMove(e:PointerEvent){if(!dragging)return; const dx=(e.clientX-lx)/Math.max(canvas.clientWidth,1); const dy=(e.clientY-ly)/Math.max(canvas.clientHeight,1); ty+=dx*2.2; tp=clamp(tp+dy*1.2,-0.7,0.7); lx=e.clientX; ly=e.clientY;}
  function onUp(e:PointerEvent){dragging=false; if(canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);}
  function onWheel(e:WheelEvent){e.preventDefault(); user=true; zoom=clamp(zoom+e.deltaY*0.0012,0.7,1.5);}
  canvas.addEventListener('pointerdown',onDown); canvas.addEventListener('pointermove',onMove); canvas.addEventListener('pointerup',onUp); canvas.addEventListener('pointerleave',onUp); canvas.addEventListener('wheel',onWheel,{passive:false});

  let paused=reduced, visible=true, raf=0, last=performance.now(), contextLost=false;
  function resize(){ const r=canvas.getBoundingClientRect(); const w=Math.max(1,Math.floor(r.width)); const h=Math.max(1,Math.floor(r.height)); renderer.setSize(w,h,false); camera.aspect=w/h; camera.updateProjectionMatrix(); }
  const ro=new ResizeObserver(resize); ro.observe(canvas); resize();
  function onVis(){ visible=document.visibilityState==='visible'; if(visible && !paused && !contextLost){last=performance.now(); raf=requestAnimationFrame(tick);} }
  function onLost(e:Event){e.preventDefault(); contextLost=true; cancelAnimationFrame(raf); opts.onStatus?.('3D rendering paused (context lost).');}
  function onRestored(){contextLost=false; if(!paused&&visible){last=performance.now(); raf=requestAnimationFrame(tick);} }
  canvas.addEventListener('webglcontextlost', onLost as EventListener); canvas.addEventListener('webglcontextrestored', onRestored as EventListener); document.addEventListener('visibilitychange', onVis);
  function tick(now:number){ if(paused||!visible||contextLost) return; const dt=Math.min(0.05,(now-last)/1000); last=now; if(!user) ty+=dt*0.18; yaw+=(ty-yaw)*0.08; pitch+=(tp-pitch)*0.08; planet.rotation.y += dt*0.18; planet.rotation.x = pitch*0.2; stars.rotation.y += dt*0.003; camera.position.set(Math.sin(yaw)*0.35, 0.2+pitch*0.4, base.z*zoom); camera.lookAt(0,0,0); renderer.render(scene,camera); raf=requestAnimationFrame(tick); }
  function start(){ if(contextLost||!visible) return; cancelAnimationFrame(raf); last=performance.now(); raf=requestAnimationFrame(tick); }
  if(!paused) start(); else renderer.render(scene,camera);
  opts.onStatus?.(reduced ? 'Reduced-motion mode: animation paused.' : 'Drag to rotate. Scroll/pinch to zoom.');
  return {
    pause(){paused=true; cancelAnimationFrame(raf);}, resume(){if(!paused)return; paused=false; start();}, reset(){ty=0;tp=0;yaw=0;pitch=0;zoom=1;user=false; camera.position.copy(base); camera.lookAt(0,0,0); if(paused) renderer.render(scene,camera);}, isPaused(){return paused;},
    dispose(){paused=true; cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange',onVis); canvas.removeEventListener('pointerdown',onDown); canvas.removeEventListener('pointermove',onMove); canvas.removeEventListener('pointerup',onUp); canvas.removeEventListener('pointerleave',onUp); canvas.removeEventListener('wheel',onWheel); canvas.removeEventListener('webglcontextlost',onLost as EventListener); canvas.removeEventListener('webglcontextrestored',onRestored as EventListener); geo.dispose(); mat.dispose(); tex.dispose(); glow.geometry.dispose(); (glow.material as THREE.Material).dispose(); stars.geometry.dispose(); (stars.material as THREE.Material).dispose(); renderer.dispose(); }
  };
}
function makeTexture(opts:Opts){
  const c=document.createElement('canvas'); c.width=1024; c.height=512; const ctx=c.getContext('2d')!;
  // choose palette by rough mass/radius (illustrative only)
  const mass = typeof opts.mass==='number'?opts.mass:null; const rad = typeof opts.radius==='number'?opts.radius:null;
  let top='#8ea4b8', mid='#56758c', low='#2f4e64';
  if (rad !== null && rad > 6) { top='#d8c7a0'; mid='#b89a6a'; low='#8a6a45'; } // giant-ish (illustrative)
  else if (mass !== null && rad !== null && mass/(Math.pow(rad,3)) > 1.2) { top='#9aa3ad'; mid='#6f7a86'; low='#4a555f'; } // dense/rocky-ish
  const g=ctx.createLinearGradient(0,0,0,512); g.addColorStop(0,top); g.addColorStop(0.5,mid); g.addColorStop(1,low); ctx.fillStyle=g; ctx.fillRect(0,0,1024,512);
  for(let i=0;i<1400;i++){ const x=Math.random()*1024,y=Math.random()*512,r=Math.random()*16+2,a=Math.random()*0.08; ctx.fillStyle=`rgba(255,255,255,${a})`; ctx.beginPath(); ctx.ellipse(x,y,r*(1+Math.random()),r*0.5,Math.random()*Math.PI,0,Math.PI*2); ctx.fill(); }
  for(let i=0;i<90;i++){ const x=Math.random()*1024,y=80+Math.random()*352; ctx.strokeStyle=`rgba(20,30,40,${Math.random()*0.08})`; ctx.lineWidth=Math.random()*10+2; ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x+260*Math.random()+40,y+(Math.random()-0.5)*20); ctx.stroke(); }
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.wrapS=THREE.RepeatWrapping; return t;
}
function makeStars(n:number){ const pos=new Float32Array(n*3); for(let i=0;i<n;i++){ const r=12+Math.random()*20; const th=Math.random()*Math.PI*2; const ph=Math.acos(2*Math.random()-1); pos[i*3]=r*Math.sin(ph)*Math.cos(th); pos[i*3+1]=r*Math.sin(ph)*Math.sin(th); pos[i*3+2]=r*Math.cos(ph)-8; } const g=new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos,3)); return new THREE.Points(g,new THREE.PointsMaterial({color:0xf4f8ff,size:0.04,transparent:true,opacity:0.9})); }
export function webglAvailable(): boolean { try { const c=document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl')||c.getContext('experimental-webgl'))); } catch { return false; } }
