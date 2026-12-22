import * as THREE from "three";
export type OrbitViewerController = { pause():void; resume():void; reset():void; setSpeed(v:number):void; dispose():void; isPaused():boolean; };
export type OrbitPlanet = { name:string; distance_au:number|null; period_days:number|null; radius_re:number|null; selected?:boolean; };
type Opts = { host:string; planets: OrbitPlanet[]; onStatus?:(s:string)=>void };
export function mountOrbitViewer(canvas: HTMLCanvasElement, opts: Opts): OrbitViewerController {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const small = window.matchMedia("(max-width: 800px)").matches;
  const renderer = new THREE.WebGLRenderer({canvas, antialias: !small, alpha:true, powerPreference:"high-performance"});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1, small?1.25:1.75)); renderer.setClearColor(0x000000,0); renderer.outputColorSpace=THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50,1,0.1,500);
  const base = new THREE.Vector3(0,8,14); camera.position.copy(base); camera.lookAt(0,0,0);
  scene.add(new THREE.AmbientLight(0xcad8ee,0.55));
  const light = new THREE.PointLight(0xfff2cc,2.2,0); light.position.set(0,0,0); scene.add(light);
  const star = new THREE.Mesh(new THREE.SphereGeometry(1.1,32,32), new THREE.MeshStandardMaterial({color:0xffd48a, emissive:0xffb84d, emissiveIntensity:1.2, roughness:0.4}));
  scene.add(star);
  const glow = new THREE.Mesh(new THREE.SphereGeometry(1.5,24,24), new THREE.MeshBasicMaterial({color:0xffd48a, transparent:true, opacity:0.12}));
  scene.add(glow);

  // visual distance scaling (not to physical scale): keep system readable
  const planets = opts.planets.slice(0,12);
  const maxDist = Math.max(1, ...planets.map(p=>p.distance_au || 0));
  function visualDistance(au:number|null, idx:number){
    if (typeof au === 'number' && au>0) return 2.2 + (au / maxDist) * 7.5;
    return 2.2 + (idx+1) * (7.5/Math.max(planets.length,1));
  }
  function visualRadius(re:number|null){
    if (!(typeof re==='number') || re<=0) return 0.18;
    return Math.max(0.12, Math.min(0.55, 0.16 + Math.log10(Math.max(re,0.2))*0.18));
  }

  const bodies: Array<{mesh:THREE.Mesh; orbit:number; period:number; angle:number; name:string; selected:boolean; distanceAu:number|null; periodDays:number|null}> = [];
  planets.forEach((p, idx) => {
    const orbit = visualDistance(p.distance_au, idx);
    const ringGeo = new THREE.RingGeometry(orbit-0.01, orbit+0.01, 96);
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({color:p.selected?0x7fe7d8:0x6d84a3, transparent:true, opacity:p.selected?0.9:0.45, side:THREE.DoubleSide}));
    ring.rotation.x = -Math.PI/2; scene.add(ring);
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(visualRadius(p.radius_re), 24,24), new THREE.MeshStandardMaterial({color:p.selected?0x7fe7d8:0x9fb6d1, roughness:0.8, metalness:0.05, emissive:p.selected?0x1f6f66:0x000000, emissiveIntensity:0.6}));
    const angle = (idx/Math.max(planets.length,1))*Math.PI*2;
    mesh.position.set(Math.cos(angle)*orbit, 0, Math.sin(angle)*orbit);
    scene.add(mesh);
    const period = (typeof p.period_days==='number' && p.period_days>0) ? p.period_days : 365;
    bodies.push({mesh, orbit, period, angle, name:p.name, selected:!!p.selected, distanceAu:p.distance_au, periodDays:p.period_days});
  });

  const starsGeo = new THREE.BufferGeometry(); const n=small?350:900; const pos=new Float32Array(n*3);
  for(let i=0;i<n;i++){ const r=30+Math.random()*70; const th=Math.random()*Math.PI*2; const ph=Math.acos(2*Math.random()-1); pos[i*3]=r*Math.sin(ph)*Math.cos(th); pos[i*3+1]=r*Math.cos(ph); pos[i*3+2]=r*Math.sin(ph)*Math.sin(th)-10; }
  starsGeo.setAttribute('position', new THREE.BufferAttribute(pos,3)); scene.add(new THREE.Points(starsGeo,new THREE.PointsMaterial({color:0xf4f8ff,size:0.08,transparent:true,opacity:0.85})));

  let dragging=false,lx=0,ly=0,yaw=0,pitch=0.7,ty=0,tp=0.7,zoom=1,user=false;
  const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
  function onDown(e:PointerEvent){dragging=true;user=true;lx=e.clientX;ly=e.clientY;canvas.setPointerCapture(e.pointerId);}
  function onMove(e:PointerEvent){if(!dragging)return; const dx=(e.clientX-lx)/Math.max(canvas.clientWidth,1); const dy=(e.clientY-ly)/Math.max(canvas.clientHeight,1); ty+=dx*2.0; tp=clamp(tp+dy*1.2,0.2,1.2); lx=e.clientX; ly=e.clientY;}
  function onUp(e:PointerEvent){dragging=false; if(canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);}
  function onWheel(e:WheelEvent){e.preventDefault(); user=true; zoom=clamp(zoom+e.deltaY*0.0012,0.55,1.8);}
  canvas.addEventListener('pointerdown',onDown); canvas.addEventListener('pointermove',onMove); canvas.addEventListener('pointerup',onUp); canvas.addEventListener('pointerleave',onUp); canvas.addEventListener('wheel',onWheel,{passive:false});

  let paused=reduced, visible=true, raf=0, last=performance.now(), contextLost=false, speed=1;
  function resize(){ const rect=canvas.getBoundingClientRect(); const w=Math.max(1,Math.floor(rect.width)); const h=Math.max(1,Math.floor(rect.height)); renderer.setSize(w,h,false); camera.aspect=w/h; camera.updateProjectionMatrix(); }
  const ro=new ResizeObserver(resize); ro.observe(canvas); resize();
  function onVis(){ visible=document.visibilityState==='visible'; if(visible && !paused && !contextLost){last=performance.now(); raf=requestAnimationFrame(tick);} }
  function onLost(e:Event){e.preventDefault(); contextLost=true; cancelAnimationFrame(raf); opts.onStatus?.('3D rendering paused (context lost).');}
  function onRestored(){contextLost=false; if(!paused&&visible){last=performance.now(); raf=requestAnimationFrame(tick);} }
  canvas.addEventListener('webglcontextlost', onLost as EventListener); canvas.addEventListener('webglcontextrestored', onRestored as EventListener); document.addEventListener('visibilitychange', onVis);

  function tick(now:number){ if(paused||!visible||contextLost) return; const dt=Math.min(0.05,(now-last)/1000); last=now;
    if(!user) ty += dt*0.08;
    yaw += (ty-yaw)*0.06; pitch += (tp-pitch)*0.06;
    for(const b of bodies){ b.angle += dt * speed * (60 / Math.max(b.period,1)) * 0.25; b.mesh.position.set(Math.cos(b.angle)*b.orbit,0,Math.sin(b.angle)*b.orbit); }
    star.rotation.y += dt*0.1;
    const radius = 16*zoom;
    camera.position.set(Math.sin(yaw)*radius*Math.cos(pitch-0.2), 4+Math.sin(pitch)*8*zoom, Math.cos(yaw)*radius*Math.cos(pitch-0.2));
    camera.lookAt(0,0,0);
    renderer.render(scene,camera);
    raf=requestAnimationFrame(tick);
  }
  function start(){ if(contextLost||!visible) return; cancelAnimationFrame(raf); last=performance.now(); raf=requestAnimationFrame(tick); }
  if(!paused) start(); else renderer.render(scene,camera);
  opts.onStatus?.(reduced ? 'Reduced-motion mode: animation paused.' : 'Drag to rotate. Scroll to zoom. Animation uses measured periods/distances when available; orbits shown as circular approximations.');
  return {
    pause(){paused=true; cancelAnimationFrame(raf);}, resume(){if(!paused)return; paused=false; start();}, reset(){ty=0;tp=0.7;yaw=0;pitch=0.7;zoom=1;user=false; if(paused) renderer.render(scene,camera);}, setSpeed(v:number){speed=Math.max(0,Math.min(5,v));}, isPaused(){return paused;},
    dispose(){paused=true; cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange',onVis); canvas.removeEventListener('pointerdown',onDown); canvas.removeEventListener('pointermove',onMove); canvas.removeEventListener('pointerup',onUp); canvas.removeEventListener('pointerleave',onUp); canvas.removeEventListener('wheel',onWheel); canvas.removeEventListener('webglcontextlost',onLost as EventListener); canvas.removeEventListener('webglcontextrestored',onRestored as EventListener); scene.traverse(obj=>{ const m=obj as any; if(m.geometry) m.geometry.dispose?.(); if(m.material){ if(Array.isArray(m.material)) m.material.forEach((x:any)=>x.dispose?.()); else m.material.dispose?.(); } }); renderer.dispose(); }
  };
}
export function webglAvailable(): boolean { try { const c=document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl')||c.getContext('experimental-webgl'))); } catch { return false; } }
