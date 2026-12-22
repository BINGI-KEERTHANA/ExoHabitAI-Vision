import * as THREE from "three";

export type HeroController = {
  pause: () => void;
  resume: () => void;
  reset: () => void;
  dispose: () => void;
  isPaused: () => boolean;
};

type Options = { onFps?: (fps: number) => void };

export function mountHero(canvas: HTMLCanvasElement, opts: Options = {}): HeroController {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const small = window.matchMedia("(max-width: 800px)").matches;
  const dpr = Math.min(window.devicePixelRatio || 1, small ? 1.25 : 1.75);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !small, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  const baseCam = new THREE.Vector3(0, 0.2, 5.2);
  camera.position.copy(baseCam);
  camera.lookAt(0, 0, 0);

  const ambient = new THREE.AmbientLight(0x8fb7ff, 0.35);
  scene.add(ambient);
  const key = new THREE.DirectionalLight(0xfff1d6, 2.2);
  key.position.set(4, 2, 4);
  scene.add(key);
  const rim = new THREE.PointLight(0x79e2d4, 1.4, 30);
  rim.position.set(-4, 1.5, -3);
  scene.add(rim);

  // Procedural planet texture (original artistic impression, not a real exoplanet photo)
  const texCanvas = document.createElement("canvas");
  texCanvas.width = 1024; texCanvas.height = 512;
  const ctx = texCanvas.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, "#6f8ea3"); g.addColorStop(0.35, "#3f6d87"); g.addColorStop(0.55, "#2d556f");
  g.addColorStop(0.75, "#6a7f8f"); g.addColorStop(1, "#4a5d72");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 1800; i++) {
    const x = Math.random() * 1024, y = Math.random() * 512;
    const r = Math.random() * 18 + 2;
    const a = Math.random() * 0.08;
    ctx.fillStyle = `rgba(${140 + Math.random()*50}, ${170 + Math.random()*40}, ${185 + Math.random()*30}, ${a})`;
    ctx.beginPath(); ctx.ellipse(x, y, r * (1 + Math.random()), r * 0.5, Math.random() * Math.PI, 0, Math.PI * 2); ctx.fill();
  }
  for (let i = 0; i < 120; i++) {
    const x = Math.random() * 1024, y = Math.random() * 512;
    ctx.strokeStyle = `rgba(220,240,250,${Math.random()*0.06})`;
    ctx.lineWidth = Math.random() * 2 + 0.5;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.bezierCurveTo(x+80*Math.random(), y+20*Math.random()-10, x+160*Math.random(), y+30*Math.random()-15, x+240*Math.random(), y+10*Math.random()-5); ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(texCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;

  const planetGeo = new THREE.SphereGeometry(1.45, small ? 40 : 64, small ? 40 : 64);
  const planetMat = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.85, metalness: 0.05 });
  const planet = new THREE.Mesh(planetGeo, planetMat);
  scene.add(planet);

  // Atmosphere glow (artistic)
  const glowGeo = new THREE.SphereGeometry(1.52, 48, 48);
  const glowMat = new THREE.ShaderMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { c: { value: new THREE.Color(0x7fd8ff) }, p: { value: 3.2 } },
    vertexShader: `varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 c; uniform float p; varying vec3 vN; void main(){ float i = pow(0.55 - dot(vN, vec3(0.0,0.0,1.0)), p); gl_FragColor = vec4(c, clamp(i,0.0,1.0)*0.55); }`,
  });
  const glow = new THREE.Mesh(glowGeo, glowMat);
  scene.add(glow);

  // Ring (artistic)
  const ringGeo = new THREE.RingGeometry(1.95, 2.75, 96);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xb9d7e5, transparent: true, opacity: 0.22, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = Math.PI * 0.58;
  ring.rotation.y = Math.PI * 0.12;
  scene.add(ring);

  // Stars
  const starCount = small ? 600 : 1400;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const r = 18 + Math.random() * 30;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    starPos[i*3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i*3+1] = r * Math.sin(phi) * Math.sin(theta);
    starPos[i*3+2] = r * Math.cos(phi) - 10;
  }
  const starsGeo = new THREE.BufferGeometry();
  starsGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  const starsMat = new THREE.PointsMaterial({ color: 0xf4f8ff, size: small ? 0.05 : 0.06, transparent: true, opacity: 0.9 });
  const stars = new THREE.Points(starsGeo, starsMat);
  scene.add(stars);

  let width = 0, height = 0;
  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(1, Math.floor(rect.width));
    height = Math.max(1, Math.floor(rect.height));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  let dragging = false;
  let lastX = 0, lastY = 0;
  let yaw = 0, pitch = 0;
  let targetYaw = 0, targetPitch = 0;
  let zoom = 1;
  let userInteracted = false;

  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

  function onPointerDown(e: PointerEvent) {
    dragging = true; userInteracted = true; lastX = e.clientX; lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: PointerEvent) {
    if (!dragging) return;
    const dx = (e.clientX - lastX) / Math.max(width, 1);
    const dy = (e.clientY - lastY) / Math.max(height, 1);
    targetYaw += dx * 2.2;
    targetPitch = clamp(targetPitch + dy * 1.2, -0.6, 0.6);
    lastX = e.clientX; lastY = e.clientY;
  }
  function onPointerUp(e: PointerEvent) { dragging = false; if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId); }
  function onWheel(e: WheelEvent) {
    e.preventDefault();
    userInteracted = true;
    zoom = clamp(zoom + e.deltaY * 0.0012, 0.75, 1.35);
  }

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointerleave", onPointerUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });

  let paused = reduced;
  let visible = true;
  let raf = 0;
  let last = performance.now();
  let frames = 0, fpsAccum = 0;
  let contextLost = false;

  function onVisibility() {
    visible = document.visibilityState === "visible";
    if (visible && !paused && !contextLost) { last = performance.now(); raf = requestAnimationFrame(tick); }
  }
  function onContextLost(e: Event) { e.preventDefault(); contextLost = true; cancelAnimationFrame(raf); }
  function onContextRestored() { contextLost = false; if (!paused && visible) { last = performance.now(); raf = requestAnimationFrame(tick); } }

  canvas.addEventListener("webglcontextlost", onContextLost as EventListener, false);
  canvas.addEventListener("webglcontextrestored", onContextRestored as EventListener, false);
  document.addEventListener("visibilitychange", onVisibility);

  const ro = new ResizeObserver(() => resize());
  ro.observe(canvas);
  resize();

  function tick(now: number) {
    if (paused || !visible || contextLost) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    frames++; fpsAccum += dt;
    if (fpsAccum >= 1) { opts.onFps?.(Math.round(frames / fpsAccum)); frames = 0; fpsAccum = 0; }

    if (!userInteracted) targetYaw += dt * 0.08;
    yaw += (targetYaw - yaw) * 0.06;
    pitch += (targetPitch - pitch) * 0.06;
    planet.rotation.y += dt * 0.16;
    planet.rotation.x = pitch * 0.3;
    ring.rotation.z += dt * 0.01;
    stars.rotation.y += dt * 0.005;

    camera.position.set(Math.sin(yaw) * 0.35, baseCam.y + pitch * 0.5, baseCam.z * zoom);
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
    raf = requestAnimationFrame(tick);
  }

  function start() {
    if (contextLost || !visible) return;
    cancelAnimationFrame(raf);
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  if (!paused) start();
  else { renderer.render(scene, camera); }

  return {
    pause() { paused = true; cancelAnimationFrame(raf); },
    resume() { if (!paused) return; paused = false; start(); },
    reset() { targetYaw = 0; targetPitch = 0; yaw = 0; pitch = 0; zoom = 1; userInteracted = false; camera.position.copy(baseCam); camera.lookAt(0,0,0); if (paused) renderer.render(scene,camera); },
    isPaused() { return paused; },
    dispose() {
      paused = true; cancelAnimationFrame(raf);
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointerleave", onPointerUp);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("webglcontextlost", onContextLost as EventListener);
      canvas.removeEventListener("webglcontextrestored", onContextRestored as EventListener);
      planetGeo.dispose(); planetMat.dispose(); texture.dispose();
      glowGeo.dispose(); glowMat.dispose();
      ringGeo.dispose(); ringMat.dispose();
      starsGeo.dispose(); starsMat.dispose();
      renderer.dispose();
    }
  };
}

export function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (c.getContext("webgl") || c.getContext("experimental-webgl")));
  } catch { return false; }
}
