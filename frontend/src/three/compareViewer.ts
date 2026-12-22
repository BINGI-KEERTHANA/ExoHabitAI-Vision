import * as THREE from "three";
export type CompareController = { pause():void; resume():void; reset():void; dispose():void; isPaused():boolean; };
type Opts = { leftRadius?: number|null; rightRadius?: number|null; rightLabel?: string; onStatus?:(s:string)=>void };

function makePlanet(radius:number, colorA:string, colorB:string){
  const geo = new THREE.SphereGeometry(radius, 40, 40);
  const c=document.createElement('canvas'); c.width=512; c.height=256; const ctx=c.getContext('2d')!;
  const g=ctx.createLinearGradient(0,0,0,256); g.addColorStop(0,colorA); g.addColorStop(1,colorB); ctx.fillStyle=g; ctx.fillRect(0,0,512,256);
  for(let i=0;i<800;i++){ ctx.fillStyle=`rgba(255,255,255,${Math.random()*0.06})`; ctx.beginPath(); ctx.ellipse(Math.random()*512,Math.random()*256,Math.random()*10+2,Math.random()*4+1,Math.random()*Math.PI,0,Math.PI*2); ctx.fill(); }
  const tex=new THREE.CanvasTexture(c); tex.colorSpace=THREE.SRGBColorSpace; tex.wrapS=THREE.RepeatWrapping;
  const mat=new THREE.MeshStandardMaterial({map:tex, roughness:0.85, metalness:0.04});
  return {mesh:new THREE.Mesh(geo,mat), geo, mat, tex};
}

export function mountCompare(leftCanvas: HTMLCanvasElement, rightCanvas: HTMLCanvasElement, opts: Opts): CompareController {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const small = window.matchMedia("(max-width: 800px)").matches;
  const dpr = Math.min(window.devicePixelRatio||1, small?1.25:1.6);

  function build(canvas: HTMLCanvasElement, radius:number, colors:[string,string]){
    const renderer = new THREE.WebGLRenderer({canvas, antialias:!small, alpha:true, powerPreference:"high-performance"});
    renderer.setPixelRatio(dpr); renderer.setClearColor(0x000000,0); renderer.outputColorSpace=THREE.SRGBColorSpace;
    const scene=new THREE.Scene(); const camera=new THREE.PerspectiveCamera(45,1,0.1,100); camera.position.set(0,0,4.8); camera.lookAt(0,0,0);
    scene.add(new THREE.AmbientLight(0x9db7d8,0.45)); const key=new THREE.DirectionalLight(0xfff1d6,2.0); key.position.set(4,2,3); scene.add(key);
    const p = makePlanet(radius, colors[0], colors[1]); scene.add(p.mesh);
    const starsGeo=new THREE.BufferGeometry(); const n=small?180:350; const pos=new Float32Array(n*3); for(let i=0;i<n;i++){ const rr=10+Math.random()*16; const th=Math.random()*Math.PI*2; const ph=Math.acos(2*Math.random()-1); pos[i*3]=rr*Math.sin(ph)*Math.cos(th); pos[i*3+1]=rr*Math.sin(ph)*Math.sin(th); pos[i*3+2]=rr*Math.cos(ph)-8; } starsGeo.setAttribute('position',new THREE.BufferAttribute(pos,3));
    const stars=new THREE.Points(starsGeo,new THREE.PointsMaterial({color:0xffffff,size:0.04,transparent:true,opacity:0.8})); scene.add(stars);
    return {renderer,scene,camera,p,stars,starsGeo};
  }

  const lR = 1.15; // Earth visual baseline
  const rawR = typeof opts.rightRadius==='number' && opts.rightRadius>0 ? opts.rightRadius : null;
  // relative to Earth (Earth=1). Clamp for visibility but keep ratio meaningful.
  const rightVisual = rawR ? Math.max(0.45, Math.min(2.2, lR * Math.pow(rawR, 0.5))) : 0.9; // sqrt scale for visibility, explained in UI
  const L = build(leftCanvas, lR, ["#6fb4e8","#2f5f8f"]);
  const R = build(rightCanvas, rightVisual, ["#7fdcc8","#2f766b"]);

  let dragging=false,lastX=0,lastY=0,ty=0,tp=0,yaw=0,pitch=0,zoom=1,user=false;
  const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
  function onDown(e:PointerEvent){ dragging=true; user=true; lastX=e.clientX; lastY=e.clientY; (e.target as HTMLElement).setPointerCapture?.(e.pointerId); }
  function onMove(e:PointerEvent){ if(!dragging) return; const dx=(e.clientX-lastX)/250; const dy=(e.clientY-lastY)/250; ty+=dx*2; tp=clamp(tp+dy*1.2,-0.7,0.7); lastX=e.clientX; lastY=e.clientY; }
  function onUp(){ dragging=false; }
  function onWheel(e:WheelEvent){ e.preventDefault(); user=true; zoom=clamp(zoom + e.deltaY*0.0012,0.7,1.6); }
  [leftCanvas,rightCanvas].forEach(c=>{ c.addEventListener('pointerdown',onDown); c.addEventListener('pointermove',onMove); c.addEventListener('pointerup',onUp); c.addEventListener('pointerleave',onUp); c.addEventListener('wheel',onWheel,{passive:false}); });

  let paused=reduced, visible=true, raf=0, last=performance.now(), contextLost=false;
  function resizeOne(renderer:THREE.WebGLRenderer,camera:THREE.PerspectiveCamera,canvas:HTMLCanvasElement){ const r=canvas.getBoundingClientRect(); const w=Math.max(1,Math.floor(r.width)); const h=Math.max(1,Math.floor(r.height)); renderer.setSize(w,h,false); camera.aspect=w/h; camera.updateProjectionMatrix(); }
  function resize(){ resizeOne(L.renderer,L.camera,leftCanvas); resizeOne(R.renderer,R.camera,rightCanvas); }
  const ro=new ResizeObserver(resize); ro.observe(leftCanvas); ro.observe(rightCanvas); resize();
  function onVis(){ visible=document.visibilityState==='visible'; if(visible && !paused && !contextLost){ last=performance.now(); raf=requestAnimationFrame(tick); } }
  function onLost(e:Event){ e.preventDefault(); contextLost=true; cancelAnimationFrame(raf); opts.onStatus?.('3D rendering paused (context lost).'); }
  function onRestored(){ contextLost=false; if(!paused&&visible){ last=performance.now(); raf=requestAnimationFrame(tick);} }
  leftCanvas.addEventListener('webglcontextlost', onLost as EventListener); rightCanvas.addEventListener('webglcontextlost', onLost as EventListener);
  leftCanvas.addEventListener('webglcontextrestored', onRestored as EventListener); rightCanvas.addEventListener('webglcontextrestored', onRestored as EventListener);
  document.addEventListener('visibilitychange', onVis);

  function tick(now:number){ if(paused||!visible||contextLost) return; const dt=Math.min(0.05,(now-last)/1000); last=now; if(!user) ty += dt*0.15; yaw += (ty-yaw)*0.08; pitch += (tp-pitch)*0.08; [L,R].forEach(side=>{ side.p.mesh.rotation.y += dt*0.18; side.p.mesh.rotation.x = pitch*0.2; side.stars.rotation.y += dt*0.003; side.camera.position.set(Math.sin(yaw)*0.35, 0.2+pitch*0.4, 4.8*zoom); side.camera.lookAt(0,0,0); side.renderer.render(side.scene,side.camera); }); raf=requestAnimationFrame(tick); }
  function start(){ if(contextLost||!visible) return; cancelAnimationFrame(raf); last=performance.now(); raf=requestAnimationFrame(tick); }
  if(!paused) start(); else { L.renderer.render(L.scene,L.camera); R.renderer.render(R.scene,R.camera); }
  opts.onStatus?.(reduced ? 'Reduced-motion mode: animation paused.' : 'Drag to rotate. Scroll to zoom. Both planets move together for easier comparison.');
  return {
    pause(){ paused=true; cancelAnimationFrame(raf); },
    resume(){ if(!paused) return; paused=false; start(); },
    reset(){ ty=0;tp=0;yaw=0;pitch=0;zoom=1;user=false; if(paused){ L.renderer.render(L.scene,L.camera); R.renderer.render(R.scene,R.camera);} },
    isPaused(){ return paused; },
    dispose(){ paused=true; cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange',onVis); [leftCanvas,rightCanvas].forEach(c=>{ c.removeEventListener('pointerdown',onDown); c.removeEventListener('pointermove',onMove); c.removeEventListener('pointerup',onUp); c.removeEventListener('pointerleave',onUp); c.removeEventListener('wheel',onWheel); c.removeEventListener('webglcontextlost',onLost as EventListener); c.removeEventListener('webglcontextrestored',onRestored as EventListener); }); [L,R].forEach(side=>{ side.p.geo.dispose(); side.p.mat.dispose(); side.p.tex.dispose(); side.starsGeo.dispose(); (side.stars.material as THREE.Material).dispose(); side.renderer.dispose(); }); }
  };
}
export function webglAvailable(): boolean { try { const c=document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl')||c.getContext('experimental-webgl'))); } catch { return false; } }
