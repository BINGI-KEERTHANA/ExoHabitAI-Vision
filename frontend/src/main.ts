import "./styles/main.css";
import { api } from "./api/client";
import type { ModelInfo, PlanetDetailResponse, PlanetsResponse, ScreeningResult, StatsResponse } from "./api/types";
import { el, clear, showError, qs } from "./utils/dom";
import { fmt, fmtYear } from "./utils/format";
import type { HeroController } from "./three/hero";
import { renderComparison, type CompareInput } from "./ui/compare";

const coverageLabels: Record<string, string> = {
  pl_bmasse: "Planet mass estimate", pl_eqt: "Equilibrium temperature", pl_insol: "Incident stellar flux",
  pl_orbper: "Orbital period", pl_orbsmax: "Orbital distance", pl_rade: "Planet radius",
  st_lum: "Stellar luminosity", st_mass: "Stellar mass", st_rad: "Stellar radius", st_teff: "Stellar effective temperature",
};
type FieldMeta = { label: string; help: string; unit: string; example: string; min?: number; max?: number; step?: string };
const fieldMeta: Record<string, FieldMeta> = {
  radius: { label: "Planet radius", help: "How wide the planet is compared to Earth. Leave blank if unknown.", unit: "Earth radii (Earth = 1)", example: "1 (Earth)", min: 0.01, step: "any" },
  mass: { label: "Planet mass", help: "How heavy the planet is compared to Earth. Used for density when radius is known. Leave blank if unknown.", unit: "Earth masses (Earth = 1)", example: "1 (Earth)", min: 0.0001, step: "any" },
  temperature: { label: "Host star temperature", help: "How hot the planet's star is at its surface. The current screening rule supports Sun-like stars (5000–6000 K).", unit: "Kelvin (K)", example: "5772 (Sun)", min: 1, step: "any" },
  distance: { label: "Orbital distance", help: "How far the planet orbits from its star. Used to estimate light received if observed flux is not given.", unit: "AU (Earth–Sun distance = 1)", example: "1 (Earth)", min: 0.0001, step: "any" },
  star_radius: { label: "Star radius", help: "How large the host star is compared to the Sun. Used with star temperature to estimate starlight.", unit: "Solar radii (Sun = 1)", example: "1 (Sun)", min: 0.0001, step: "any" },
  star_mass: { label: "Star mass", help: "How massive the host star is compared to the Sun. Used to estimate orbital period.", unit: "Solar masses (Sun = 1)", example: "1 (Sun)", min: 0.0001, step: "any" },
  luminosity: { label: "Star luminosity (optional)", help: "Total light output of the star compared to the Sun. Optional; can be estimated from star temperature and radius.", unit: "Solar units (Sun = 1)", example: "1 (Sun)", min: 0.000001, step: "any" },
  flux: { label: "Observed starlight at planet (optional)", help: "How much starlight the planet receives compared to Earth. Optional; can be estimated from star and orbit values.", unit: "Earth flux (Earth = 1)", example: "1 (Earth)", min: 0, step: "any" },
  albedo: { label: "Reflectivity / albedo (optional)", help: "How much light the planet reflects. 0 means absorbs all light, 1 means reflects all light. If unknown, 0.30 (Earth-like) is assumed for temperature estimate.", unit: "0 to 1", example: "0.3 (Earth)", min: 0, max: 1, step: "any" },
};
const earth: Record<string, number> = { radius: 1, mass: 1, temperature: 5772, distance: 1, star_radius: 1, star_mass: 1, albedo: 0.3 };
const derivedNames: Record<string, string> = {
  stellar_luminosity_solar: "Stellar luminosity (solar)", incident_flux_earth: "Incident flux (Earth)", flux_source: "Flux source",
  equilibrium_temperature_k: "Estimated equilibrium temperature (K)", density_g_cm3: "Estimated density (g/cm³)",
  orbital_period_days: "Estimated orbital period (days)", assumed_albedo: "Assumed albedo",
};
const withheldLabels: Record<string, string> = {
  controversial_catalogue_entry: "controversial catalogue entry", missing_measurements: "missing measurements", unsupported_method_domain: "outside method domain",
};

type Route = "/" | "/explore" | "/screening" | "/analytics" | "/methodology";
const routes: Route[] = ["/", "/explore", "/screening", "/analytics", "/methodology"];
const routeLabels: Record<Route, string> = { "/": "Home", "/explore": "Planet Explorer", "/screening": "Scientific Screening", "/analytics": "Analytics", "/methodology": "Methodology" };

let heroController: HeroController | null = null;
function disposeHero() { if (heroController) { heroController.dispose(); heroController = null; } }
let planetViewerController: { pause():void; resume():void; reset():void; dispose():void; isPaused():boolean } | null = null;
let orbitViewerController: { pause():void; resume():void; reset():void; setSpeed(v:number):void; dispose():void; isPaused():boolean } | null = null;
let compareController: { pause():void; resume():void; reset():void; dispose():void; isPaused():boolean } | null = null;
function disposePlanetViewer(){ if(planetViewerController){ planetViewerController.dispose(); planetViewerController=null; } }
function disposeOrbitViewer(){ if(orbitViewerController){ orbitViewerController.dispose(); orbitViewerController=null; } }
function disposeCompareViewer(){ if(compareController){ compareController.dispose(); compareController=null; } }

async function mountEarthComparison(target: Element, planet: CompareInput, show3d: boolean) {
  disposeCompareViewer();
  const wrap = el('section', undefined, 'compare-panel');
  const dataBox = el('div');
  renderComparison(dataBox, planet);
  wrap.append(dataBox);
  if (show3d) {
    wrap.append(el('h4', 'Side-by-side 3D view (illustrative)'));
    wrap.append(el('p', 'Visual comparison only. Earth uses a generic illustrative texture; the exoplanet uses an artistic impression. Sizes use a visual scale based on radius ratio when available (square-root scaling for visibility). No real exoplanet surface, atmosphere, oceans, or life are shown.', 'help-text'));
    const block = el('div', undefined, 'compare-3d');
    block.innerHTML = `
      <div class="compare-3d-grid">
        <div class="compare-3d-col"><p class="compare-3d-label">Earth (reference)</p><div class="viewer-wrap compare-canvas-wrap"><canvas class="viewer-canvas" id="compare-earth" aria-label="Interactive 3D Earth reference" role="img" tabindex="0"></canvas><div class="viewer-fallback" id="compare-fallback"><p>3D comparison unavailable. Use the cards and chart above.</p></div></div></div>
        <div class="compare-3d-col"><p class="compare-3d-label">${escapeHtml(planet.name)} (illustrative)</p><div class="viewer-wrap compare-canvas-wrap"><canvas class="viewer-canvas" id="compare-planet" aria-label="Interactive 3D planet illustration" role="img" tabindex="0"></canvas></div></div>
      </div>
      <div class="viewer-controls"><button type="button" id="compare-pause">Pause</button><button type="button" id="compare-reset">Reset view</button><span class="help-text" id="compare-status" role="status"></span></div>`;
    wrap.append(block);
  }
  target.append(wrap);
  if (!show3d) return;
  const left = document.getElementById('compare-earth') as HTMLCanvasElement | null;
  const right = document.getElementById('compare-planet') as HTMLCanvasElement | null;
  const fallback = document.getElementById('compare-fallback');
  const status = document.getElementById('compare-status');
  const pauseBtn = document.getElementById('compare-pause') as HTMLButtonElement | null;
  const resetBtn = document.getElementById('compare-reset') as HTMLButtonElement | null;
  if (!left || !right || !fallback || !status || !pauseBtn || !resetBtn) return;
  try {
    const mod = await import('./three/compareViewer');
    if (!mod.webglAvailable()) { fallback.classList.add('visible'); left.style.display='none'; right.style.display='none'; status.textContent='WebGL is not available. Use the cards and size chart above.'; return; }
    compareController = mod.mountCompare(left, right, { leftRadius: 1, rightRadius: planet.radius ?? null, rightLabel: planet.name, onStatus:(s:string)=>{ status.textContent=s; } });
    left.style.display='block'; right.style.display='block'; fallback.classList.remove('visible');
    pauseBtn.textContent = compareController.isPaused() ? 'Resume' : 'Pause';
    pauseBtn.onclick = () => { if(!compareController) return; if(compareController.isPaused()){ compareController.resume(); pauseBtn.textContent='Pause'; status.textContent='Animation resumed.'; } else { compareController.pause(); pauseBtn.textContent='Resume'; status.textContent='Animation paused.'; } };
    resetBtn.onclick = () => { compareController?.reset(); status.textContent='View reset.'; };
  } catch (err) { console.warn('compare viewer unavailable', err); fallback.classList.add('visible'); left.style.display='none'; right.style.display='none'; status.textContent='3D comparison unavailable. Use the cards and chart above.'; }
}
function escapeHtml(s:string): string { return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

async function mountPlanetViewerFor(planet: any) {
  const canvas = document.getElementById('planet-canvas') as HTMLCanvasElement | null;
  const fallback = document.getElementById('planet-fallback');
  const status = document.getElementById('planet-status');
  const pauseBtn = document.getElementById('planet-pause') as HTMLButtonElement | null;
  const resetBtn = document.getElementById('planet-reset') as HTMLButtonElement | null;
  if (!canvas || !fallback || !status || !pauseBtn || !resetBtn) return;
  try {
    const mod = await import('./three/planetViewer');
    if (!mod.webglAvailable()) { fallback.classList.add('visible'); canvas.style.display='none'; status.textContent='WebGL is not available. Static placeholder shown.'; return; }
    planetViewerController = mod.mountPlanetViewer(canvas, { radius: planet.pl_rade, mass: planet.pl_bmasse, temperature: planet.pl_eqt, name: planet.pl_name, onStatus:(s:string)=>{ status.textContent=s; } });
    canvas.style.display='block'; fallback.classList.remove('visible');
    pauseBtn.textContent = planetViewerController.isPaused() ? 'Resume' : 'Pause';
    pauseBtn.onclick = () => { if(!planetViewerController) return; if(planetViewerController.isPaused()){ planetViewerController.resume(); pauseBtn.textContent='Pause'; status.textContent='Animation resumed.'; } else { planetViewerController.pause(); pauseBtn.textContent='Resume'; status.textContent='Animation paused.'; } };
    resetBtn.onclick = () => { planetViewerController?.reset(); status.textContent='View reset.'; };
    canvas.addEventListener('keydown', (e)=>{ if(e.key===' '||e.key==='Enter'){ e.preventDefault(); pauseBtn.click(); } if(e.key==='r'||e.key==='R'){ e.preventDefault(); resetBtn.click(); } });
  } catch (err) { console.warn('planet viewer unavailable', err); fallback.classList.add('visible'); canvas.style.display='none'; status.textContent='3D view unavailable. Static placeholder shown.'; }
}

async function mountOrbitViewerFor(planet: any) {
  const canvas = document.getElementById('orbit-canvas') as HTMLCanvasElement | null;
  const fallback = document.getElementById('orbit-fallback');
  const status = document.getElementById('orbit-status');
  const legend = document.getElementById('orbit-legend');
  const pauseBtn = document.getElementById('orbit-pause') as HTMLButtonElement | null;
  const resetBtn = document.getElementById('orbit-reset') as HTMLButtonElement | null;
  const speed = document.getElementById('orbit-speed') as HTMLInputElement | null;
  if (!canvas || !fallback || !status || !pauseBtn || !resetBtn || !speed || !legend) return;
  try {
    const host = planet.hostname;
    const data = await api<PlanetsResponse>(`/api/v1/planets?${new URLSearchParams({host: host || '', size: '100', sort:'distance', order:'asc'})}`);
    const planets = (data.items || []).map((p:any) => ({ name: p.pl_name, distance_au: p.pl_orbsmax, period_days: p.pl_orbper, radius_re: p.pl_rade, selected: p.pl_name === planet.pl_name }));
    legend.textContent = planets.length ? `System: ${host} · ${planets.length} known planet(s) shown. Selected: ${planet.pl_name}. Distances/periods use NASA values when available; missing values are shown as unknown and placed visually.` : `No host-system planets found for ${host}.`;
    const mod = await import('./three/orbitViewer');
    if (!mod.webglAvailable()) { fallback.classList.add('visible'); canvas.style.display='none'; status.textContent='WebGL is not available. System list shown below.'; return; }
    orbitViewerController = mod.mountOrbitViewer(canvas, { host: host || 'Unknown host', planets, onStatus:(s:string)=>{ status.textContent=s; } });
    canvas.style.display='block'; fallback.classList.remove('visible');
    pauseBtn.textContent = orbitViewerController.isPaused() ? 'Resume' : 'Pause';
    pauseBtn.onclick = () => { if(!orbitViewerController) return; if(orbitViewerController.isPaused()){ orbitViewerController.resume(); pauseBtn.textContent='Pause'; status.textContent='Animation resumed.'; } else { orbitViewerController.pause(); pauseBtn.textContent='Resume'; status.textContent='Animation paused.'; } };
    resetBtn.onclick = () => { orbitViewerController?.reset(); status.textContent='View reset.'; };
    speed.oninput = () => { orbitViewerController?.setSpeed(Number(speed.value)); };
    canvas.addEventListener('keydown', (e)=>{ if(e.key===' '||e.key==='Enter'){ e.preventDefault(); pauseBtn.click(); } if(e.key==='r'||e.key==='R'){ e.preventDefault(); resetBtn.click(); } });
  } catch (err) { console.warn('orbit viewer unavailable', err); fallback.classList.add('visible'); canvas.style.display='none'; status.textContent='Orbital view unavailable.'; }
}

function navigate(path: Route) { if (location.pathname !== path) history.pushState({}, "", path); render(); }
function currentRoute(): Route { const p = location.pathname.replace(/\/+$/, "") || "/"; return (routes as string[]).includes(p) ? (p as Route) : "/"; }

function metric(box: Element, name: string, value: unknown) {
  const r = el("div", undefined, "metric"); r.append(el("span", name), el("strong", fmt(value))); box.append(r);
}

function statCard(label: string, id: string) { const d = el("div"); d.append(el("span", label), Object.assign(el("strong", "—"), { id })); return d; }
function pageShell(title: string, intro: string) {
  const section = el("section", undefined, "page"); const h = el("div", undefined, "heading"); h.append(el("h1", title)); section.append(h, el("p", intro, "lead")); return section;
}

function friendlyCategory(result: ScreeningResult): { title: string; tone: string; explanation: string } {
  const w = result.withheld;
  if (w) {
    const rs = (Array.isArray(w.reasons) && w.reasons.length ? w.reasons : [w.code]).map(r => withheldLabels[r] || r);
    return {
      title: "Screening withheld",
      tone: "warn",
      explanation: `Screening was not run because of ${rs.join(" and ")}. This does not mean the planet is uninhabitable or invalid; it means the current rule cannot make a fair screening decision from the available information.`,
    };
  }
  if (result.category === "Meets selected screening criteria") {
    return { title: "Matches the selected Earth-like screening checks", tone: "good", explanation: "The values you entered fall inside the small set of screening checks used by this tool. This is a screening signal only — it is not evidence of life, water, an atmosphere, or confirmed habitability." };
  }
  if (result.category === "Outside selected screening criteria") {
    return { title: "Outside the selected screening checks", tone: "bad", explanation: "One or more values fall outside this tool's conservative screening window. This does not rule out scientific interest; it only means the inputs do not match this specific Earth-like screening rule." };
  }
  return { title: "Not enough information for screening", tone: "warn", explanation: "The tool needs more information, or the values are outside the supported range for this method." };
}

function statusIcon(result: boolean | null): string { return result === true ? "✓" : result === false ? "✕" : "?"; }
function statusLabel(result: boolean | null): string { return result === true ? "Meets this check" : result === false ? "Outside this check" : "Unknown / not checked"; }

function displayScreen(box: Element, result: ScreeningResult) {
  const w = result.withheld;
  const info = friendlyCategory(result);
  clear(box);
  const badge = el("p", info.title, `result-badge ${info.tone}`);
  box.append(el("h3", "Screening result"), badge, el("p", info.explanation));
  box.append(el("p", result.disclaimer, "disclaimer-note"));

  if (w) {
    const n = el("div", undefined, "criterion warn");
    const rs = (Array.isArray(w.reasons) && w.reasons.length ? w.reasons : [w.code]).map(r => withheldLabels[r] || r).join(", ");
    n.append(el("strong", `Why screening was withheld: ${rs}`), el("small", w.message));
    box.append(n);
  }

  box.append(el("h4", "Check-by-check results"));
  const criteriaList = el("div", undefined, "criteria-list");
  for (const c of result.criteria) {
    const cls = c.result === true ? "good" : c.result === false ? "bad" : "warn";
    const a = el("div", undefined, `criterion ${cls}`);
    const head = el("div", undefined, "criterion-head");
    head.append(el("span", statusIcon(c.result), "criterion-icon"), el("strong", c.name), el("span", statusLabel(c.result), `criterion-status ${cls}`));
    a.append(head, el("small", c.detail));
    criteriaList.append(a);
  }
  box.append(criteriaList);

  box.append(el("h4", "Calculated physical values"));
  box.append(el("p", "These values are calculated from the inputs you provided. “—” means not enough information was available.", "help-text"));
  const grid = el("div", undefined, "derived-grid");
  const earthRefs: Record<string, string> = {
    stellar_luminosity_solar: "Earth reference: 1 solar luminosity",
    incident_flux_earth: "Earth reference: 1 Earth flux",
    equilibrium_temperature_k: "Earth reference: ~255 K (estimated); actual Earth average surface is warmer because of greenhouse effect",
    density_g_cm3: "Earth reference: ~5.51 g/cm³",
    orbital_period_days: "Earth reference: ~365.25 days",
    assumed_albedo: "Earth reference used by default: 0.30 when not provided",
  };
  for (const [key, label] of Object.entries(derivedNames)) {
    const card = el("div", undefined, "derived-card");
    const val = (result.derived as unknown as Record<string, unknown>)[key];
    card.append(el("span", label, "derived-label"), el("strong", fmt(val), "derived-value"));
    if (earthRefs[key]) card.append(el("small", earthRefs[key]));
    grid.append(card);
  }
  box.append(grid);

  box.append(el("p", result.uncertainty, "help-text"));

  const details = document.createElement("details");
  details.className = "technical-details";
  const summary = document.createElement("summary");
  summary.textContent = "Technical details (for developers/researchers)";
  const pre = document.createElement("pre");
  pre.textContent = JSON.stringify(result, null, 2);
  const exportBtn = Object.assign(el("button", "Export result JSON"), { type: "button" });
  exportBtn.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "exohabit-screening-result.json"; a.click(); URL.revokeObjectURL(a.href);
  });
  details.append(summary, el("p", "Raw API response. The visual summary above is the primary view."), exportBtn, pre);
  box.append(details);
}

type SavedPlanet = { name: string; source_sha256?: string; category?: string };
let saved: Record<string, SavedPlanet> = Object.create(null);
try { const parsed = JSON.parse(localStorage.getItem("exohabit-shortlist-v1") || "{}"); if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) { for (const v of Object.values(parsed as Record<string, unknown>)) { if (v && typeof (v as SavedPlanet).name === "string") saved[(v as SavedPlanet).name] = v as SavedPlanet; } } } catch {}
function persist() { try { localStorage.setItem("exohabit-shortlist-v1", JSON.stringify(saved)); } catch {} }

let page = 1; let total = 0; let query = ""; let serial = 0; const size = 12; let detailSerial = 0;
let statsCache: StatsResponse | null = null; let modelCache: ModelInfo | null = null;
type Filters = { method: string; year_min: string; year_max: string; radius_min: string; radius_max: string; mass_min: string; mass_max: string; period_min: string; period_max: string; distance_min: string; distance_max: string; temp_min: string; temp_max: string; sort: string; order: string; host: string; };
const defaultFilters = (): Filters => ({ method:"", year_min:"", year_max:"", radius_min:"", radius_max:"", mass_min:"", mass_max:"", period_min:"", period_max:"", distance_min:"", distance_max:"", temp_min:"", temp_max:"", sort:"name", order:"asc", host:"" });
let filters: Filters = defaultFilters();
let viewMode: "table" | "cards" = "table";

function shell() {
  const app = qs<HTMLDivElement>(document, "#app"); clear(app);
  const header = el("header");
  const brand = el("a", "✦ ExoHabitAI-Vision", "brand"); brand.href = "/"; brand.addEventListener("click", (e) => { e.preventDefault(); navigate("/"); });
  const nav = el("nav"); nav.setAttribute("aria-label", "Main navigation");
  for (const r of routes) { const a = el("a", routeLabels[r]); a.href = r; if (r === currentRoute()) a.setAttribute("aria-current", "page"); a.addEventListener("click", (e) => { e.preventDefault(); navigate(r); }); nav.append(a); }
  const toggle = el("button", "Menu", "menu-toggle"); toggle.type = "button"; toggle.setAttribute("aria-expanded", "false"); toggle.setAttribute("aria-controls", "site-nav"); toggle.setAttribute("aria-label", "Open menu"); nav.id = "site-nav";
  toggle.addEventListener("click", () => { const open = nav.classList.toggle("open"); toggle.setAttribute("aria-expanded", String(open)); toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu"); });
  header.append(brand, toggle, nav);
  const main = el("main"); main.id = "main"; main.tabIndex = -1;
  const footer = el("footer"); footer.append(el("p", "ExoHabitAI-Vision • Explore Beyond Earth. Visualize the Unknown. • No claim of extraterrestrial life"));
  app.append(header, main, footer);
  return main;
}

async function renderHome(main: HTMLElement) {
  disposeHero();
  const hero = el("section", undefined, "hero hero-3d");
  const copy = el("div", undefined, "hero-copy");
  copy.append(
    el("p", "OPEN EXOPLANET SCIENCE", "eyebrow"),
    el("h1", "Explore Worlds Beyond Our Solar System"),
    el("p", "Discover real NASA Exoplanet Archive measurements, compare planets with Earth, and run transparent screening with explicit assumptions and limits.", "lead")
  );
  const actions = el("div", undefined, "hero-actions");
  const primary = el("a", "Explore Exoplanets", "primary"); primary.href = "/explore"; primary.addEventListener("click", (e) => { e.preventDefault(); navigate("/explore"); });
  const secondary = el("a", "Scientific Screening", "secondary"); secondary.href = "/screening"; secondary.addEventListener("click", (e) => { e.preventDefault(); navigate("/screening"); });
  actions.append(primary, secondary);
  copy.append(actions);

  const visual = el("div", undefined, "hero-visual");
  const canvasWrap = el("div", undefined, "hero-canvas-wrap");
  const canvas = document.createElement("canvas");
  canvas.className = "hero-canvas";
  canvas.setAttribute("aria-label", "Interactive artistic impression of an exoplanet");
  canvas.setAttribute("role", "img");
  canvas.tabIndex = 0;
  const fallback = el("div", undefined, "hero-fallback");
  fallback.innerHTML = `<svg viewBox="0 0 600 600" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Artistic impression of a ringed exoplanet"><defs><radialGradient id="p" cx="35%" cy="30%" r="70%"><stop offset="0%" stop-color="#d7e6ef"/><stop offset="25%" stop-color="#7ea8bf"/><stop offset="55%" stop-color="#345d78"/><stop offset="100%" stop-color="#0d1724"/></radialGradient><radialGradient id="g" cx="50%" cy="50%" r="50%"><stop offset="75%" stop-color="#7fd8ff" stop-opacity="0"/><stop offset="100%" stop-color="#7fd8ff" stop-opacity=".35"/></radialGradient></defs><rect width="600" height="600" fill="transparent"/>${Array.from({length:120},(_,i)=>`<circle cx="${(i*97)%600}" cy="${(i*53)%600}" r="${(i%3)+0.5}" fill="#eef5ff" opacity="${0.3+((i%5)/10)}"/>`).join("")}<ellipse cx="300" cy="335" rx="250" ry="60" fill="none" stroke="#b9d7e5" stroke-opacity=".35" stroke-width="10"/><ellipse cx="300" cy="335" rx="230" ry="52" fill="none" stroke="#d6ebf5" stroke-opacity=".18" stroke-width="3"/><circle cx="300" cy="300" r="150" fill="url(#p)"/><circle cx="300" cy="300" r="158" fill="url(#g)"/><ellipse cx="300" cy="335" rx="250" ry="60" fill="none" stroke="#b9d7e5" stroke-opacity=".12" stroke-width="10" clip-path="inset(50% 0 0 0)"/></svg>`;
  const badge = el("p", "Artistic impression only. Not a real exoplanet image or observation.", "hero-badge");
  const status = el("p", "Loading interactive 3D view…", "hero-status");
  status.id = "hero-status";
  status.setAttribute("role", "status");
  const controls = el("div", undefined, "hero-controls");
  const pauseBtn = Object.assign(el("button", "Pause"), { type: "button", id: "hero-pause" });
  const resetBtn = Object.assign(el("button", "Reset view"), { type: "button", id: "hero-reset" });
  const fps = el("span", "", "hero-fps"); fps.id = "hero-fps"; fps.setAttribute("aria-live", "polite");
  controls.append(pauseBtn, resetBtn, fps);
  canvasWrap.append(fallback, canvas, controls, badge, status);
  visual.append(canvasWrap);
  hero.append(copy, visual);

  const stats = el("section", undefined, "stats"); stats.id = "overview"; stats.setAttribute("aria-live", "polite");
  stats.append(statCard("Catalogue planets", "total"), statCard("Host stars", "hosts"), statCard("Data snapshot", "date"));
  const note = el("p", "Loading catalogue…", "note"); note.id = "source-note";

  const features = el("section", undefined, "features");
  features.append(el("h2", "Built for real catalogue exploration"));
  const grid = el("div", undefined, "feature-grid");
  const cards: Array<[string, string, Route, string]> = [
    ["Exoplanet exploration", "Search NASA catalogue planets, inspect measurements, uncertainties, and provenance.", "/explore", "Open explorer"],
    ["Scientific screening", "Run transparent, physics-informed screening with explicit assumptions and withheld cases.", "/screening", "Run screening"],
    ["Research shortlist", "Save planets locally in your browser and export a JSON shortlist for research notes.", "/explore", "View shortlist"],
    ["Catalogue analytics", "See discovery methods, field coverage, and exploratory unsupervised clustering context.", "/analytics", "View analytics"],
  ];
  for (const [title, body, route, label] of cards) {
    const card = el("article", undefined, "feature-card");
    card.append(el("h3", title), el("p", body));
    const link = el("a", label, "text-link"); link.href = route; link.addEventListener("click", (e) => { e.preventDefault(); navigate(route); });
    card.append(link); grid.append(card);
  }
  features.append(grid);

  main.append(hero, stats, note, features);

  // Stats (dynamic, from API)
  try {
    const data = statsCache || await api<StatsResponse>("/api/v1/stats");
    statsCache = data;
    qs<HTMLElement>(main, "#total").textContent = data.total.toLocaleString();
    qs<HTMLElement>(main, "#hosts").textContent = data.hosts.toLocaleString();
    qs<HTMLElement>(main, "#date").textContent = data.source.source_date;
    note.textContent = `Source: ${data.source.source} · Cached snapshot, not live data · ${data.source.selection || "NASA default literature solutions"}`;
  } catch (e) { showError(note, e); }

  // Lazy-load 3D hero
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const load3d = async () => {
    try {
      const mod = await import("./three/hero");
      if (currentRoute() !== "/") return; // navigated away
      if (!mod.webglAvailable()) { status.textContent = "WebGL is not available. Showing static artistic impression."; canvas.style.display = "none"; fallback.classList.add("visible"); return; }
      heroController = mod.mountHero(canvas, { onFps: (v) => { fps.textContent = v ? `${v} FPS (measured)` : ""; } });
      canvas.style.display = "block"; fallback.classList.remove("visible");
      status.textContent = reduced ? "Reduced-motion mode: 3D scene paused. Use Resume to animate." : "Interactive 3D view ready. Drag to rotate, scroll to zoom.";
      pauseBtn.textContent = heroController.isPaused() ? "Resume" : "Pause";
      pauseBtn.addEventListener("click", () => {
        if (!heroController) return;
        if (heroController.isPaused()) { heroController.resume(); pauseBtn.textContent = "Pause"; status.textContent = "Animation resumed."; }
        else { heroController.pause(); pauseBtn.textContent = "Resume"; status.textContent = "Animation paused."; }
      });
      resetBtn.addEventListener("click", () => { heroController?.reset(); status.textContent = "View reset."; });
      canvas.addEventListener("keydown", (e) => {
        if (!heroController) return;
        if (e.key === " " || e.key === "Enter") { e.preventDefault(); pauseBtn.click(); }
        if (e.key === "r" || e.key === "R") { e.preventDefault(); resetBtn.click(); }
      });
    } catch (err) {
      console.warn("3D hero unavailable", err);
      status.textContent = "3D view unavailable. Showing static artistic impression.";
      canvas.style.display = "none"; fallback.classList.add("visible");
    }
  };

  // Defer loading so navigation/first paint is not blocked
  if ("requestIdleCallback" in window) (window as Window & { requestIdleCallback: (cb: () => void, o?: {timeout:number}) => void }).requestIdleCallback(() => { void load3d(); }, { timeout: 1200 });
  else setTimeout(() => { void load3d(); }, 150);
}

async function renderExplorer(main: HTMLElement) {
  disposeHero(); disposePlanetViewer(); disposeOrbitViewer();
  try { if (!statsCache) statsCache = await api<StatsResponse>("/api/v1/stats"); } catch {}
  const section = pageShell("Planet Explorer", "Search and filter real NASA Exoplanet Archive planets. Select a planet to see measurements, screening, and an interactive 3D view.");
  const controls = el("div", undefined, "explorer-controls panel");
  const heading = el("div", undefined, "heading");
  heading.append(el("h2", "Exoplanet catalogue"), Object.assign(el("label", "Search by planet or host star name"), { htmlFor: "search" }));
  const form = el("form", undefined, "search"); form.id = "search-form";
  const input = Object.assign(el("input"), { id: "search", name: "q", type: "search", placeholder: "e.g. Kepler-186 or TRAPPIST-1", maxLength: 100, value: query });
  const submit = el("button", "Search", "primary"); submit.type = "submit"; form.append(input, submit);
  controls.append(heading, form);

  // Filters
  const filterDetails = document.createElement("details"); filterDetails.className = "filters";
  const filterSummary = document.createElement("summary"); filterSummary.textContent = "Filters and sorting (across the full catalogue)";
  filterDetails.append(filterSummary);
  const filterHelp = el("p", "Filters apply to the full NASA catalogue on the server, not just the current page. Leave a field blank to ignore it.", "help-text");
  const filterGrid = el("div", undefined, "filter-grid");
  function addFilter(name: keyof Filters, label: string, type: "text"|"number"|"select", help: string, opts?: string[]) {
    const wrap = el("label", undefined, "filter-field");
    wrap.append(el("span", label, "field-label"));
    let control: HTMLInputElement|HTMLSelectElement;
    if (type === "select") {
      const sel = document.createElement("select"); sel.name = name;
      const any = document.createElement("option"); any.value=""; any.textContent="Any"; sel.append(any);
      for (const o of (opts||[])) { const op=document.createElement("option"); op.value=o; op.textContent=o; if(filters[name]===o) op.selected=true; sel.append(op); }
      control = sel;
    } else {
      const inp = document.createElement("input"); inp.name=name; inp.type=type; inp.value=filters[name];
      if (type==="number") { inp.step="any"; inp.placeholder="Any"; }
      else inp.placeholder="Any";
      control = inp;
    }
    control.id = `filter-${name}`;
    control.addEventListener("change", () => { (filters as any)[name] = (control as HTMLInputElement).value; });
    wrap.append(control, el("small", help, "field-help"));
    filterGrid.append(wrap);
  }
  const methodOptions = Object.keys((statsCache?.methods)||{}).sort();
  addFilter("method","Discovery method","select","How the planet was detected (e.g. Transit, Radial Velocity).", methodOptions.length?methodOptions:["Astrometry","Disk Kinematics","Eclipse Timing Variations","Imaging","Microlensing","Orbital Brightness Modulation","Pulsar Timing","Pulsation Timing Variations","Radial Velocity","Transit","Transit Timing Variations"]);
  addFilter("year_min","Discovery year (from)","number","Earliest discovery year.");
  addFilter("year_max","Discovery year (to)","number","Latest discovery year.");
  addFilter("radius_min","Planet radius min (Earth radii)","number","Minimum planet radius. Earth = 1.");
  addFilter("radius_max","Planet radius max (Earth radii)","number","Maximum planet radius. Earth = 1.");
  addFilter("mass_min","Planet mass min (Earth masses)","number","Minimum planet mass estimate. Earth = 1.");
  addFilter("mass_max","Planet mass max (Earth masses)","number","Maximum planet mass estimate. Earth = 1.");
  addFilter("period_min","Orbital period min (days)","number","Minimum time to orbit the star.");
  addFilter("period_max","Orbital period max (days)","number","Maximum time to orbit the star.");
  addFilter("distance_min","Orbital distance min (AU)","number","Minimum distance from star. Earth = 1 AU.");
  addFilter("distance_max","Orbital distance max (AU)","number","Maximum distance from star. Earth = 1 AU.");
  addFilter("temp_min","Equilibrium temp min (K)","number","Minimum estimated planet temperature in Kelvin.");
  addFilter("temp_max","Equilibrium temp max (K)","number","Maximum estimated planet temperature in Kelvin.");
  addFilter("sort","Sort by","select","Order the full filtered catalogue.", ["name","year","radius","mass","period","distance","temperature","host"]);
  addFilter("order","Sort order","select","Ascending or descending.", ["asc","desc"]);

  const filterActions = el("div", undefined, "actions");
  const applyFilters = Object.assign(el("button", "Apply filters", "primary"), { type:"button" });
  const resetFilters = Object.assign(el("button", "Reset filters"), { type:"button" });
  filterActions.append(applyFilters, resetFilters);
  filterDetails.append(filterHelp, filterGrid, filterActions);
  controls.append(filterDetails);

  const activeFilters = el("div", undefined, "active-filters"); activeFilters.id="active-filters";
  controls.append(activeFilters);

  const statusRow = el("div", undefined, "status-row");
  const status = el("p", "Loading…"); status.id = "catalogue-status"; status.setAttribute("role", "status");
  const viewToggle = el("div", undefined, "view-toggle");
  const tableBtn = Object.assign(el("button", "Table view"), { type:"button" });
  const cardsBtn = Object.assign(el("button", "Card view"), { type:"button" });
  function syncViewButtons(){ tableBtn.className = viewMode==="table"?"primary":""; cardsBtn.className = viewMode==="cards"?"primary":""; }
  syncViewButtons();
  viewToggle.append(tableBtn,cardsBtn);
  statusRow.append(status, viewToggle);
  section.append(controls, statusRow);

  const catalogue = el("div", undefined, "catalogue");
  const listWrap = el("div", undefined, "list-wrap");
  const tableWrap = el("div", undefined, "table-scroll"); tableWrap.id="table-wrap";
  const table = el("table");
  table.innerHTML = "<thead><tr><th>Planet</th><th>Host star</th><th>Radius (R⊕)</th><th>Mass (M⊕)</th><th>Year</th><th></th></tr></thead><tbody id=\"planet-list\"></tbody>";
  tableWrap.append(table);
  const cardsWrap = el("div", undefined, "cards-grid"); cardsWrap.id="cards-wrap";
  listWrap.append(tableWrap, cardsWrap);
  const detail = el("aside", undefined, "detail"); detail.id = "detail"; detail.setAttribute("aria-live", "polite");
  detail.append(el("h3", "Planet details"), el("p", "Select a planet to inspect measurements, screening, and interactive 3D/orbit views."));
  catalogue.append(listWrap, detail);

  const pager = el("div", undefined, "pagination");
  const prev = Object.assign(el("button", "Previous"), { id: "prev" }); const pageLabel = Object.assign(el("span", "1"), { id: "page" }); const next = Object.assign(el("button", "Next"), { id: "next" });
  pager.append(prev, pageLabel, next);

  const shortlist = el("section", undefined, "panel"); shortlist.id = "shortlist";
  shortlist.append(el("h2", "Saved research shortlist"), el("p", "Stored only in this browser. Select planets to add them."));
  const savedList = el("div"); savedList.id = "saved-list"; const exportBtn = Object.assign(el("button", "Export shortlist JSON"), { id: "export-list" });
  shortlist.append(savedList, exportBtn);

  section.append(catalogue, pager, shortlist); main.append(section);

  function renderActiveFilters() {
    clear(activeFilters);
    const entries = Object.entries(filters).filter(([k,v]) => v && !(k==="sort"&&v==="name") && !(k==="order"&&v==="asc"));
    if (query) { const chip=el("span", `Search: ${query}`, "chip"); activeFilters.append(chip); }
    for (const [k,v] of entries) { const chip=el("span", `${k.replace("_"," ")}: ${v}`, "chip"); activeFilters.append(chip); }
    if (!activeFilters.childElementCount) activeFilters.append(el("span","No active filters (showing full catalogue view).","help-text"));
  }

  async function loadCatalogue() {
    const my = ++serial; status.textContent = "Loading…";
    renderActiveFilters();
    try {
      const params = new URLSearchParams({ q: query, page: String(page), size: String(size) });
      for (const [k,v] of Object.entries(filters)) { if (v) params.set(k,v); }
      const data = await api<PlanetsResponse>("/api/v1/planets?" + params.toString());
      if (my !== serial) return;
      total = data.total; pageLabel.textContent = String(page);
      const tbody = qs<HTMLTableSectionElement>(section, "#planet-list"); clear(tbody); clear(cardsWrap);
      if (!data.items.length) {
        const tr=document.createElement("tr"); const td=document.createElement("td"); td.colSpan=6; td.textContent="No planets match these filters. Try removing a filter."; tr.append(td); tbody.append(tr);
        cardsWrap.append(el("p","No planets match these filters. Try removing a filter.","help-text"));
      }
      for (const p of data.items) {
        const tr = document.createElement("tr");
        const btn = el("button", "Details"); btn.type = "button"; btn.addEventListener("click", () => void loadDetail(p.pl_name));
        const cells = [p.pl_name, p.hostname||"Unknown", fmt(p.pl_rade), fmt(p.pl_bmasse), fmtYear(p.disc_year)];
        for (const c of cells) { const td = document.createElement("td"); td.textContent = c; tr.append(td); }
        const action = document.createElement("td"); action.append(btn); tr.append(action); tbody.append(tr);

        const card = el("article", undefined, "planet-card");
        card.append(el("h3", p.pl_name));
        card.append(el("p", `Host star: ${p.hostname || "Unknown"}`, "muted"));
        const mini = el("div", undefined, "mini-metrics");
        [["Radius", fmt(p.pl_rade)+" R⊕"],["Mass", fmt(p.pl_bmasse)+" M⊕"],["Year", fmtYear(p.disc_year)]].forEach(([l,v])=>{ const d=el("div",undefined,"mini-metric"); d.append(el("span",l),el("strong",v)); mini.append(d); });
        card.append(mini);
        const cbtn = el("button", "View details", "primary"); cbtn.type="button"; cbtn.addEventListener("click",()=>void loadDetail(p.pl_name)); card.append(cbtn);
        cardsWrap.append(card);
      }
      tableWrap.style.display = viewMode==="table" ? "block" : "none";
      cardsWrap.style.display = viewMode==="cards" ? "grid" : "none";
      const start = total === 0 ? 0 : (page - 1) * size + 1;
      const end = Math.min(page * size, total);
      status.textContent = total ? `${start}–${end} of ${total.toLocaleString()} planets (full catalogue filter applied)` : "No results.";
      prev.disabled = page <= 1; next.disabled = page * size >= total;
    } catch (e) { showError(status, e); }
  }

  async function loadDetail(name: string) {
    const my = ++detailSerial; detail.innerHTML = "<p>Loading planet…</p>";
    disposePlanetViewer(); disposeOrbitViewer();
    try {
      const data = await api<PlanetDetailResponse>("/api/v1/planet?" + new URLSearchParams({ name }));
      if (my !== detailSerial) return;
      const p = data.planet;
      clear(detail);
      detail.append(el("h3", p.pl_name), el("p", `Host star: ${p.hostname || "Unknown"} · Discovery: ${fmtYear(p.disc_year) || "Unknown"} · Method: ${p.discoverymethod || "Unknown"}`));
      const ref = el("p", "Reference: "); const link = el("a", p.pl_refname || "NASA source"); link.href = "https://exoplanetarchive.ipac.caltech.edu/"; link.target = "_blank"; link.rel = "noopener noreferrer"; ref.append(link); detail.append(ref);
      const prov = el("p", "Provenance: "); const provLink = el("a", "NASA source"); provLink.href = "https://exoplanetarchive.ipac.caltech.edu/"; provLink.target = "_blank"; provLink.rel = "noopener noreferrer";
      prov.append(provLink, document.createTextNode(` · row ${fmt(p.nasa_rowid || "—")} · solution ${p.soltype || "default"} · retrieved ${p.source_date || "—"}`)); detail.append(prov);

      // visual measurement cards
      detail.append(el("h4", "Key measurements"));
      const cards = el("div", undefined, "detail-cards");
      const keyCards: Array<[string, unknown, string, string]> = [
        ["Planet radius", p.pl_rade, "Earth radii (Earth = 1)", "How wide the planet is compared to Earth."],
        ["Planet mass estimate", p.pl_bmasse, "Earth masses (Earth = 1)", "How heavy the planet is compared to Earth (when available)."],
        ["Orbital distance", p.pl_orbsmax, "AU (Earth–Sun = 1)", "Average distance from its host star."],
        ["Orbital period", p.pl_orbper, "days", "How long one orbit around the star takes."],
        ["Equilibrium temperature", p.pl_eqt, "Kelvin (K)", "Estimated temperature from starlight alone (no atmosphere model)."],
        ["Starlight received", p.pl_insol, "Earth = 1", "How much starlight the planet receives compared to Earth."],
      ];
      for (const [label,val,unit,help] of keyCards) { const c=el("div",undefined,"derived-card"); c.append(el("span",label,"derived-label"), el("strong", fmt(val),"derived-value"), el("small",unit), el("small",help)); cards.append(c); }
      detail.append(cards);

      const fieldNames: Record<string,string> = {pl_rade:"Planet radius (Earth radii)",pl_bmasse:"Planet mass estimate (Earth masses)",pl_eqt:"Equilibrium temperature (K)",pl_orbper:"Orbital period (days)",pl_orbsmax:"Orbital distance (AU)",pl_insol:"Starlight received (Earth = 1)",st_teff:"Star temperature (K)",st_rad:"Star radius (Sun = 1)",st_mass:"Star mass (Sun = 1)",st_lum:"Star luminosity (Sun = 1)"};
      detail.append(el("h4", "All measurements"), el("p", "Values from the NASA Exoplanet Archive snapshot. “—” means not available.", "help-text"));
      const m = el("div"); const keys = ["pl_rade","pl_bmasse","pl_eqt","pl_orbper","pl_orbsmax","pl_insol","st_teff","st_rad","st_mass","st_lum"] as const;
      for (const k of keys) metric(m, fieldNames[k] || k, p[k]); detail.append(m);
      detail.append(el("h4", "Measurement uncertainty (when reported)"), el("p", "Uncertainty shows how much the measured value may be higher (+) or lower (−).", "help-text"));
      const u = el("div");
      for (const [key, err1, err2] of [["pl_rade","pl_radeerr1","pl_radeerr2"],["pl_bmasse","pl_bmasseerr1","pl_bmasseerr2"],["pl_eqt","pl_eqterr1","pl_eqterr2"],["pl_orbper","pl_orbpererr1","pl_orbpererr2"],["st_teff","st_tefferr1","st_tefferr2"]] as const) {
        metric(u, fieldNames[key] || key, `+${fmt((p as unknown as Record<string, unknown>)[err1])} / ${fmt((p as unknown as Record<string, unknown>)[err2])}`);
      }
      detail.append(u);

      detail.append(el("h4", "Screening")); const s = el("div"); displayScreen(s, data.screening); detail.append(s);

      const save = el("button", saved[p.pl_name] ? "Saved to shortlist" : "Save to shortlist", "primary"); save.type = "button"; save.disabled = !!saved[p.pl_name];
      save.addEventListener("click", () => { saved[p.pl_name] = { name: p.pl_name, source_sha256: typeof p.source_sha256 === "string" ? p.source_sha256 : undefined, category: data.screening.category }; persist(); renderShortlist(); save.textContent = "Saved to shortlist"; save.disabled = true; });
      detail.append(save);

      // Earth comparison (DEF-04)
      detail.append(el('h4', 'Compare with Earth'));
      detail.append(el('p', 'A simple side-by-side comparison using available measurements. Unknown values are left blank.', 'help-text'));
      const compareTarget = el('div');
      detail.append(compareTarget);
      const compareInput: CompareInput = {
        name: p.pl_name,
        radius: p.pl_rade,
        mass: p.pl_bmasse,
        period: p.pl_orbper,
        distance: p.pl_orbsmax,
        flux: p.pl_insol,
        eqt: p.pl_eqt,
        density: typeof data.screening?.derived?.density_g_cm3 === 'number' ? data.screening.derived.density_g_cm3 : null,
      };
      void mountEarthComparison(compareTarget, compareInput, true);

      // 3D planet viewer
      detail.append(el("h4", "3D planet view (illustrative)"));
      detail.append(el("p", "Artistic impression based on available size/mass data only. It does not show real surface features, colors, oceans, atmosphere, or signs of life.", "help-text"));
      const pv = el("div", undefined, "viewer-block");
      pv.innerHTML = `<div class="viewer-wrap"><canvas class="viewer-canvas" id="planet-canvas" aria-label="Interactive illustrative 3D planet view" role="img" tabindex="0"></canvas><div class="viewer-fallback" id="planet-fallback"><p>3D view unavailable. Showing static placeholder.</p></div></div>
      <div class="viewer-controls"><button type="button" id="planet-pause">Pause</button><button type="button" id="planet-reset">Reset view</button><span class="help-text" id="planet-status" role="status"></span></div>`;
      detail.append(pv);
      void mountPlanetViewerFor(p);

      // Orbital explorer
      detail.append(el("h4", "Host star system (interactive)"));
      detail.append(el("p", "Simplified orbital view using available NASA measurements. Orbits are shown as circular approximations when only distance is known. Distances/periods are real measurements when available; sizes and positions are visually scaled for clarity and are not real-time positions.", "help-text"));
      const ov = el("div", undefined, "viewer-block");
      ov.innerHTML = `<div class="viewer-wrap orbit-wrap"><canvas class="viewer-canvas" id="orbit-canvas" aria-label="Interactive orbital system view" role="img" tabindex="0"></canvas><div class="viewer-fallback" id="orbit-fallback"><p>Orbital view unavailable. Showing system list below.</p></div></div>
      <div class="viewer-controls"><button type="button" id="orbit-pause">Pause</button><button type="button" id="orbit-reset">Reset view</button><label class="inline-control">Speed <input id="orbit-speed" type="range" min="0" max="3" step="0.1" value="1"></label><span class="help-text" id="orbit-status" role="status"></span></div>
      <div id="orbit-legend" class="help-text"></div>`;
      detail.append(ov);
      void mountOrbitViewerFor(p);
    } catch (e) { showError(detail, e); }
  }

  function renderShortlist() {
    clear(savedList);
    const items = Object.values(saved);
    if (!items.length) { savedList.append(el("p", "No planets saved yet.")); return; }
    for (const p of items) {
      const row = el("div", undefined, "metric");
      row.append(el("span", p.name), el("strong", p.category || ""));
      const actions = el("span");
      const open = el("button", "Open"); open.type = "button"; open.addEventListener("click", () => void loadDetail(p.name));
      const compare = el("button", "Compare with Earth"); compare.type = "button"; compare.addEventListener("click", () => void loadDetail(p.name));
      const remove = el("button", "Remove"); remove.type = "button"; remove.addEventListener("click", () => { delete saved[p.name]; persist(); renderShortlist(); });
      actions.append(open, compare, remove); row.append(actions); savedList.append(row);
    }
  }

  form.addEventListener("submit", (e) => { e.preventDefault(); query = input.value.trim(); page = 1; void loadCatalogue(); });
  applyFilters.addEventListener("click", () => { page = 1; void loadCatalogue(); });
  resetFilters.addEventListener("click", () => { filters = defaultFilters(); query=""; input.value=""; page=1; render(); });
  prev.addEventListener("click", () => { if (page > 1) { page--; void loadCatalogue(); } });
  next.addEventListener("click", () => { if (page * size < total) { page++; void loadCatalogue(); } });
  tableBtn.addEventListener("click", ()=>{ viewMode="table"; syncViewButtons(); tableWrap.style.display="block"; cardsWrap.style.display="none"; });
  cardsBtn.addEventListener("click", ()=>{ viewMode="cards"; syncViewButtons(); tableWrap.style.display="none"; cardsWrap.style.display="grid"; });
  exportBtn.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), items: Object.values(saved) }, null, 2)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "exohabit-shortlist.json"; a.click(); URL.revokeObjectURL(a.href);
  });

  renderShortlist();
  await loadCatalogue();
}
async function renderScreening(main: HTMLElement) {
  disposeHero();
  const section = pageShell("Scientific Screening", "Enter known values for a planet and its star. ExoHabitAI-Vision uses transparent physics-based checks to show whether the values fit a small Earth-like screening window. This is not a claim of life or confirmed habitability.");
  const grid = el("div", undefined, "two-col");
  const form = document.createElement("form"); form.id = "screen-form"; form.className = "panel";
  form.append(el("h2", "Planet and star values"));
  form.append(el("p", "You do not need every value. Leave unknown fields blank. Use the Earth example to see a complete sample.", "help-text"));
  const fields = el("div", undefined, "fields");
  const names = ["radius","mass","temperature","distance","star_radius","star_mass","luminosity","flux","albedo"];
  for (const name of names) {
    const meta = fieldMeta[name];
    const label = el("label");
    const labelTop = el("span", meta.label, "field-label");
    const unit = el("span", ` (${meta.unit})`, "field-unit");
    labelTop.append(unit);
    label.append(labelTop);
    const input = document.createElement("input");
    input.name = name; input.type = "number"; input.step = meta.step || "any"; input.placeholder = `Example: ${meta.example}`;
    if (meta.min !== undefined) input.min = String(meta.min);
    if (meta.max !== undefined) input.max = String(meta.max);
    input.setAttribute("aria-describedby", `help-${name}`);
    const help = el("small", meta.help, "field-help"); help.id = `help-${name}`;
    label.append(input, help); fields.append(label);
  }
  const actions = el("div", undefined, "actions");
  const example = Object.assign(el("button", "Load Earth example"), { type: "button", id: "earth" });
  const clearBtn = Object.assign(el("button", "Clear values"), { type: "button", id: "clear-screen" });
  const submit = Object.assign(el("button", "Run screening", "primary"), { type: "submit" });
  actions.append(example, clearBtn, submit);
  form.append(fields, actions);
  const result = el("div", undefined, "panel result-panel"); result.id = "screen-result"; result.setAttribute("aria-live", "polite");
  result.append(el("h3", "Screening result"), el("p", "Enter values and select “Run screening”, or use “Load Earth example”. Results will appear here with plain-English explanations."));
  grid.append(form, result); section.append(grid); main.append(section);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload: Record<string, number> = {};
    const invalid: string[] = [];
    for (const input of Array.from(form.querySelectorAll("input"))) {
      const i = input as HTMLInputElement;
      const v = i.value.trim();
      if (v === "") continue;
      const n = Number(v);
      if (!Number.isFinite(n)) { invalid.push(fieldMeta[i.name]?.label || i.name); continue; }
      if (i.min && n < Number(i.min)) { invalid.push(`${fieldMeta[i.name]?.label || i.name} (must be at least ${i.min})`); continue; }
      if (i.max && n > Number(i.max)) { invalid.push(`${fieldMeta[i.name]?.label || i.name} (must be at most ${i.max})`); continue; }
      payload[i.name] = n;
    }
    if (invalid.length) {
      clear(result);
      result.append(el("h3", "Please check the entered values"), el("p", "Some values need attention before screening can run.", "error"));
      const ul = document.createElement("ul");
      for (const msg of invalid) { const li = document.createElement("li"); li.textContent = msg; ul.append(li); }
      result.append(ul);
      return;
    }
    clear(result);
    result.append(el("h3", "Running screening…"), el("p", "Calculating physical values and checking screening criteria."));
    try {
      const sr = await api<ScreeningResult>("/api/v1/screen", { method: "POST", body: JSON.stringify(payload) });
      displayScreen(result, sr);
      const cmp = el('div', undefined, 'compare-panel');
      const cmpInput: CompareInput = {
        name: 'Your scenario',
        radius: typeof payload.radius === 'number' ? payload.radius : null,
        mass: typeof payload.mass === 'number' ? payload.mass : null,
        period: typeof sr.derived?.orbital_period_days === 'number' ? sr.derived.orbital_period_days : null,
        distance: typeof payload.distance === 'number' ? payload.distance : null,
        flux: typeof sr.derived?.incident_flux_earth === 'number' ? sr.derived.incident_flux_earth : (typeof payload.flux === 'number' ? payload.flux : null),
        eqt: typeof sr.derived?.equilibrium_temperature_k === 'number' ? sr.derived.equilibrium_temperature_k : null,
        density: typeof sr.derived?.density_g_cm3 === 'number' ? sr.derived.density_g_cm3 : null,
      };
      result.append(cmp);
      await mountEarthComparison(cmp, cmpInput, true);
    }
    catch (err) { showError(result, err); }
  });
  example.addEventListener("click", () => {
    for (const input of Array.from(form.querySelectorAll("input"))) {
      const i = input as HTMLInputElement; i.value = earth[i.name] !== undefined ? String(earth[i.name]) : "";
    }
    const note = qs<HTMLElement>(form, "#earth-note") || Object.assign(el("p", "", "help-text"), { id: "earth-note" });
    note.textContent = "Earth example loaded: radius 1, mass 1, Sun temperature 5772 K, distance 1 AU, Sun radius 1, Sun mass 1, albedo 0.30. Optional observed flux/luminosity left blank so the app can estimate them.";
    if (!note.parentElement) actions.insertAdjacentElement("beforebegin", note);
  });
  clearBtn.addEventListener("click", () => {
    for (const input of Array.from(form.querySelectorAll("input"))) (input as HTMLInputElement).value = "";
    clear(result); result.append(el("h3", "Screening result"), el("p", "Values cleared. Enter values and select “Run screening”, or use “Load Earth example”."));
  });
}
async function renderAnalytics(main: HTMLElement) {
  disposeHero(); disposePlanetViewer(); disposeOrbitViewer(); disposeCompareViewer();
  const section = pageShell("Analytics", "Real catalogue statistics and exploratory machine-learning summaries. Charts use the current NASA snapshot and clearly separate full-catalogue counts from ML-sample data.");
  const loading = el("p", "Loading analytics…", "note"); loading.setAttribute("role","status"); section.append(loading);
  main.append(section);
  try {
    const data = statsCache || await api<StatsResponse>("/api/v1/stats"); statsCache = data;
    const info = modelCache || await api<ModelInfo>("/api/v1/model/info").catch(()=>null); if (info) modelCache = info;
    clear(section); section.append(el("div", undefined, "heading").appendChild(el("h1","Analytics")) && section.firstChild!);
    // rebuild heading cleanly
    clear(section);
    const h = el("div", undefined, "heading"); h.append(el("h1","Analytics")); section.append(h);
    section.append(el("p","Real catalogue statistics and exploratory machine-learning summaries. Charts use the current NASA snapshot and clearly separate full-catalogue counts from ML-sample data.", "lead"));

    // summary stats
    const stats = el("section", undefined, "stats");
    stats.append(statCard("Catalogue planets","a-total"),statCard("Host stars","a-hosts"),statCard("Discovery methods","a-methods"),statCard("Snapshot date","a-date"));
    section.append(stats);
    qs<HTMLElement>(stats,"#a-total").textContent = data.total.toLocaleString();
    qs<HTMLElement>(stats,"#a-hosts").textContent = data.hosts.toLocaleString();
    qs<HTMLElement>(stats,"#a-methods").textContent = String(Object.keys(data.methods).length);
    qs<HTMLElement>(stats,"#a-date").textContent = data.source.source_date;
    section.append(el("p", `Source: ${data.source.source}. Snapshot retrieved ${data.source.source_date}. This shows the current cached catalogue, not every exoplanet ever reported outside this snapshot.`, "help-text"));

    // DEF-03 discovery methods chart
    const methodsPanel = el("section", undefined, "panel");
    methodsPanel.append(el("h2","Discovery methods (DEF-03)"), el("p","How planets in this catalogue were detected. Counts and percentages are calculated from the full catalogue ("+data.total.toLocaleString()+" planets).","help-text"));
    const methodEntries = Object.entries(data.methods).sort((a,b)=>b[1]-a[1]);
    methodsPanel.append(svgBarChart(methodEntries.map(([name,value])=>({name,value})), data.total, "planets"));
    const methodTable = makeTable(["Method","Count","Percent of catalogue","What it means"], methodEntries.map(([name,value])=>[name, value.toLocaleString(), ((value/data.total)*100).toFixed(2)+"%", methodExplanation(name)]));
    methodsPanel.append(detailsBlock("Show method table (accessible alternative)", methodTable));
    section.append(methodsPanel);

    // timeline
    const years = Object.entries(data.years).map(([y,c])=>({year:Number(y),count:c})).sort((a,b)=>a.year-b.year);
    const timelinePanel = el("section", undefined, "panel");
    timelinePanel.append(el("h2","Discovery timeline"), el("p","Number of catalogue planets by discovery year. This is based on the snapshot's discovery-year field, not the snapshot retrieval date and not a complete history of all astronomy announcements.","help-text"));
    timelinePanel.append(svgLineBars(years));
    const yearTable = makeTable(["Year","Discoveries in snapshot","Cumulative"], years.map((y,i)=>[String(y.year), y.count.toLocaleString(), String(years.slice(0,i+1).reduce((s,x)=>s+x.count,0))]));
    timelinePanel.append(detailsBlock("Show yearly table", yearTable));
    section.append(timelinePanel);

    // method over time
    if (data.methods_by_year) {
      const mPanel = el("section", undefined, "panel");
      mPanel.append(el("h2","Discovery methods over time"), el("p","Top methods by year (full catalogue). Colors identify methods; values are planet counts.","help-text"));
      mPanel.append(svgMethodTimeline(data.methods_by_year));
      section.append(mPanel);
    }

    // property analytics
    const scatterPanel = el("section", undefined, "panel");
    scatterPanel.append(el("h2","Planetary property analytics"), el("p","Scatter plots use only records where both selected measurements exist. Missing values are excluded (never replaced with zero).","help-text"));
    const controls = el("div", undefined, "filters");
    const pairs: Array<[string,string,string]> = [["pl_rade","pl_bmasse","Radius vs mass"],["pl_rade","pl_eqt","Radius vs temperature"],["pl_orbper","pl_orbsmax","Orbital period vs distance"],["pl_insol","pl_rade","Stellar energy vs radius"]];
    const sel = document.createElement('select'); sel.id='scatter-pair'; pairs.forEach((p,i)=>{ const o=document.createElement('option'); o.value=String(i); o.textContent=p[2]; sel.append(o); });
    const methodSel = document.createElement('select'); methodSel.id='scatter-method';
    const allOpt=document.createElement('option'); allOpt.value=''; allOpt.textContent='All methods (full catalogue)'; methodSel.append(allOpt);
    Object.keys(data.methods).forEach(m=>{ const o=document.createElement('option'); o.value=m; o.textContent=m; methodSel.append(o); });
    const pairLabel = el('label','Chart: '); pairLabel.append(sel);
    const methodLabel = el('label','Method filter: '); methodLabel.append(methodSel);
    controls.append(pairLabel, methodLabel);
    const plotWrap = el("div"); plotWrap.id="scatter-wrap"; scatterPanel.append(controls, plotWrap);
    section.append(scatterPanel);
    async function loadScatter(idx:number){
      clear(plotWrap); plotWrap.append(el("p","Loading chart…","help-text"));
      const [x,y,label]=pairs[idx];
      const method = methodSel.value;
      try {
        const q = new URLSearchParams({x,y,limit:'900'}); if(method) q.set('method', method);
        const res = await api<any>(`/api/v1/analytics/scatter?${q.toString()}`);
        clear(plotWrap);
        const scope = method ? `method "${method}"` : 'full catalogue';
        plotWrap.append(el("p", `${res.count.toLocaleString()} shown of ${res.total.toLocaleString()} ${scope} records with both measurements (${label}).${res.total>res.count ? ' Showing a sampled subset (max 900 points) for performance; filtered totals remain accurate.' : ''}`, "help-text"));
        plotWrap.append(svgScatter((res.points||[]).slice(0,900), x, y));
        const names = (res.points||[]).slice(0,12);
        if (names.length) {
          const links = el('p', 'Sample planets (open detail): ', 'help-text');
          names.forEach((p:any, i:number)=>{
            const a=document.createElement('a'); a.href=`/planet/${encodeURIComponent(p.name)}`; a.textContent=p.name;
            a.addEventListener('click',(e)=>{ e.preventDefault(); navigate(`/planet/${encodeURIComponent(p.name)}` as Route); });
            links.append(a); if(i<names.length-1) links.append(document.createTextNode(', '));
          });
          plotWrap.append(links);
        }
        plotWrap.append(el("p", axisExplanation(x,y) + (method ? ` Filter applied: ${method}.` : '') + ' Tooltip shows planet name and values.', "help-text"));
      } catch(e) { showError(plotWrap,e); }
    }
    sel.addEventListener('change', ()=>void loadScatter(Number(sel.value)));
    methodSel.addEventListener('change', ()=>void loadScatter(Number(sel.value)));
    await loadScatter(0);

    // coverage
    const covPanel = el("section", undefined, "panel");
    covPanel.append(el("h2","Data completeness"), el("p","How many catalogue records include each measurement. Missing values are common because different detection methods and studies report different properties.","help-text"));
    const covEntries = Object.entries(data.coverage).sort((a,b)=>b[1]-a[1]).map(([k,v])=>({key:k,name:coverageLabels[k]||k,value:v}));
    covPanel.append(svgBarChart(covEntries.map(c=>({name:c.name,value:c.value})), data.total, "records"));
    covPanel.append(detailsBlock("Show coverage table", makeTable(["Measurement","Available","Missing","Coverage %"], covEntries.map(c=>[c.name, c.value.toLocaleString(), (data.total-c.value).toLocaleString(), ((c.value/data.total)*100).toFixed(2)+"%"]))));
    section.append(covPanel);

    // ML
    const ml = el("section", undefined, "panel");
    ml.append(el("h2","Machine learning (exploratory)"), el("p","This section explains an existing unsupervised K-means grouping artifact. It is not a habitability classifier and not a life prediction.","help-text"));
    if (info && info.clusters) {
      const clusters = info.clusters as any[];
      ml.append(svgBarChart(clusters.map(c=>({name:`Cluster ${c.group}`, value:c.count})), info.sample_count||clusters.reduce((s,c)=>s+c.count,0), "planets"));
      const clusterSel = document.createElement('select'); clusterSel.id='cluster-select';
      const all=document.createElement('option'); all.value='all'; all.textContent='All clusters'; clusterSel.append(all);
      clusters.forEach((c:any)=>{ const o=document.createElement('option'); o.value=String(c.group); o.textContent=`Cluster ${c.group}`; clusterSel.append(o); });
      const clusterLabel = el('label','Select cluster: '); clusterLabel.append(clusterSel);
      const clusterDetail = el('p','Showing all clusters. Select one to see its summary.', 'help-text'); clusterDetail.id='cluster-detail';
      ml.append(el('div', undefined, 'filters').appendChild(clusterLabel).parentElement as HTMLElement, clusterDetail);
      const renderClusterTable = (sel:string) => {
        const shown = sel==='all' ? clusters : clusters.filter((c:any)=>String(c.group)===sel);
        const existing = ml.querySelector('#cluster-table-wrap'); if (existing) existing.remove();
        const wrap = el('div'); wrap.id='cluster-table-wrap';
        wrap.append(makeTable(["Cluster","Planets in sample","Mean radius (R⊕)","Mean orbital period (days)","Mean starlight (Earth flux)"], shown.map((c:any)=>[`Cluster ${c.group}`, String(c.count), fmt(c.geometric_centres?.pl_rade), fmt(c.geometric_centres?.pl_orbper), fmt(c.geometric_centres?.pl_insol)])));
        clusterDetail.textContent = sel==='all' ? 'Showing all clusters. Select one to see its summary.' : `Showing Cluster ${sel} only. ${shown[0]?.count ?? 0} planets in this exploratory group.`;
        const anchor = ml.querySelector('#cluster-detail');
        anchor?.after(wrap);
      };
      renderClusterTable('all');
      clusterSel.addEventListener('change', ()=>renderClusterTable(clusterSel.value));
      ml.append(el('p','Per-planet cluster assignment IDs are not stored in the current saved ML artifact, so this page cannot honestly link individual planets to clusters. It shows the saved cluster sizes and feature means only.','help-text'));
      ml.append(el("h4","What this means (simple English)"));
      const ul = document.createElement('ul');
      [
        `Machine learning means using computer methods to find patterns in data.`,
        `Unsupervised learning means the computer was not given “habitable/non-habitable” answers. K-means grouped planets by similarity in ${((info.features||[]) as string[]).map(f=>coverageLabels[f]||f).join(', ')}.`,
        `Only ${info.sample_count?.toLocaleString?.() || info.sample_count} planets with all required measurements were included; ${info.excluded_count?.toLocaleString?.() || info.excluded_count} were excluded because data was missing.`,
        `Silhouette score (${typeof info.silhouette==='number'?info.silhouette.toFixed(4):info.silhouette}) measures how separated clusters are (higher can mean clearer groups). It is not prediction accuracy.`,
        `Clusters are exploratory groups only. They do not represent habitability categories and do not indicate life.`
      ].forEach(t=>{ const li=document.createElement('li'); li.textContent=t; ul.append(li); });
      ml.append(ul);
      ml.append(el("p", String(info.limitations || ""), "help-text"));
    } else {
      ml.append(el("p","ML summary unavailable for this snapshot.","help-text"));
    }
    section.append(ml);
  } catch (e) { showError(section, e); }
}

function methodExplanation(name:string): string {
  const map: Record<string,string> = {
    "Transit":"The planet passes in front of its star, causing a small dip in starlight.",
    "Radial Velocity":"The star wobbles slightly because the planet's gravity pulls on it.",
    "Microlensing":"Gravity bends light from a distant star, briefly revealing a planet.",
    "Imaging":"The planet is seen directly in images (very difficult).",
    "Transit Timing Variations":"Changes in a planet's transit timing suggest another planet.",
    "Eclipse Timing Variations":"Changes in eclipse timing suggest a planet in a binary system.",
    "Orbital Brightness Modulation":"The planet's orbit causes small brightness changes.",
    "Pulsar Timing":"Tiny timing changes in a pulsar reveal orbiting planets.",
    "Astrometry":"Precise star-position shifts reveal a planet's pull.",
    "Disk Kinematics":"Planet presence inferred from motion patterns in a disk around a star.",
    "Pulsation Timing Variations":"Changes in a star's pulsation timing suggest a planet."
  };
  return map[name] || "A detection method recorded by NASA.";
}

function svgBarChart(items:{name:string,value:number}[], denom:number, _unit:string): HTMLElement {
  const wrap = el('div', undefined, 'chart-wrap');
  const max = Math.max(1,...items.map(i=>i.value));
  const h = Math.max(120, items.length*34);
  const w = 860; const left=260; const right=80; const inner=w-left-right;
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox',`0 0 ${w} ${h}`);
  svg.setAttribute('role','img');
  svg.setAttribute('aria-label','Bar chart');
  svg.innerHTML = `<rect x="0" y="0" width="${w}" height="${h}" fill="#101a28" rx="10"/>` + items.map((it,i)=>{
    const y=18+i*30; const bw=(it.value/max)*inner; const pct=((it.value/denom)*100).toFixed(1);
    return `<g><title>${escapeSvg(it.name)}: ${it.value.toLocaleString()} (${pct}%)</title>
    <text x="${left-8}" y="${y+12}" text-anchor="end" fill="#d8e7f5" font-size="12">${escapeSvg(it.name)}</text>
    <rect x="${left}" y="${y}" width="${inner}" height="16" fill="#223149" rx="4"/>
    <rect x="${left}" y="${y}" width="${Math.max(2,bw)}" height="16" fill="#79e2d4" rx="4"><title>${escapeSvg(it.name)}: ${it.value.toLocaleString()} (${pct}%)</title></rect>
    <text x="${left+bw+6}" y="${y+12}" fill="#d8e7f5" font-size="11">${it.value.toLocaleString()} (${pct}%)</text></g>`;
  }).join('');
  wrap.append(svg); return wrap;
}

function svgLineBars(years:{year:number,count:number}[]): HTMLElement {
  const wrap = el('div', undefined, 'chart-wrap');
  const w=900,h=320,pad={l:55,r:55,t:20,b:40}; const innerW=w-pad.l-pad.r, innerH=h-pad.t-pad.b;
  const maxY=Math.max(1,...years.map(y=>y.count));
  let cum=0; const cumul=years.map(y=>{cum+=y.count; return {year:y.year,cum};});
  const maxCum=Math.max(1,cum);
  const x = (i:number)=>pad.l + (i/(Math.max(1,years.length-1)))*innerW;
  const yBar=(v:number)=>pad.t + innerH - (v/maxY)*innerH;
  const yCum=(v:number)=>pad.t + innerH - (v/maxCum)*innerH;
  const bw=Math.max(2, innerW/Math.max(1,years.length)-3);
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox',`0 0 ${w} ${h}`); svg.setAttribute('role','img'); svg.setAttribute('aria-label','Discovery timeline chart');
  const bars=years.map((d,i)=>`<rect x="${x(i)-bw/2}" y="${yBar(d.count)}" width="${bw}" height="${Math.max(0,pad.t+innerH-yBar(d.count))}" fill="#5aa7e8" opacity="0.8"><title>${d.year}: ${d.count}</title></rect>`).join('');
  const line=cumul.map((d,i)=>`${i===0?'M':'L'} ${x(i)} ${yCum(d.cum)}`).join(' ');
  const labels=years.filter((_,i)=>i%Math.ceil(years.length/10)===0 || i===years.length-1).map((d)=>{const i=years.indexOf(d); return `<text x="${x(i)}" y="${h-10}" text-anchor="middle" fill="#aab7c8" font-size="10">${d.year}</text>`;}).join('');
  svg.innerHTML = `<rect width="${w}" height="${h}" fill="#101a28" rx="10"/>
    <line x1="${pad.l}" y1="${pad.t+innerH}" x2="${w-pad.r}" y2="${pad.t+innerH}" stroke="#456" />
    <line x1="${pad.l}" y1="${pad.t}" x2="${pad.l}" y2="${pad.t+innerH}" stroke="#456" />
    ${bars}
    <path d="${line}" fill="none" stroke="#79e2d4" stroke-width="2"/>
    ${labels}
    <text x="${pad.l}" y="14" fill="#aab7c8" font-size="11">Yearly count (bars)</text>
    <text x="${w-pad.r}" y="14" text-anchor="end" fill="#79e2d4" font-size="11">Cumulative (line)</text>`;
  wrap.append(svg); return wrap;
}

function svgMethodTimeline(methodsByYear: Record<string, Record<string,number>>): HTMLElement {
  const wrap=el('div',undefined,'chart-wrap');
  const years=Object.keys(methodsByYear).sort();
  const totals: Record<string,number> = {};
  for(const y of years) for(const [m,c] of Object.entries(methodsByYear[y])) totals[m]=(totals[m]||0)+c;
  const top=Object.entries(totals).sort((a,b)=>b[1]-a[1]).slice(0,5).map(x=>x[0]);
  const colors=["#79e2d4","#5aa7e8","#f6c06c","#d989b9","#9fd08a","#c7d3e1"];
  const w=900,h=320,pad={l:55,r:20,t:20,b:40}, innerW=w-pad.l-pad.r, innerH=h-pad.t-pad.b;
  const maxY=Math.max(1,...years.map(y=>Object.entries(methodsByYear[y]).filter(([m])=>top.includes(m)).reduce((s, [,v])=>s+v,0)));
  const x=(i:number)=>pad.l + (i/(Math.max(1,years.length-1)))*innerW;
  const y=(v:number)=>pad.t+innerH-(v/maxY)*innerH;
  let paths='';
  top.forEach((m,mi)=>{
    let d=''; years.forEach((yr,i)=>{ const v=methodsByYear[yr][m]||0; d += `${i===0?'M':'L'} ${x(i)} ${y(v)} `; });
    paths += `<path d="${d}" fill="none" stroke="${colors[mi%colors.length]}" stroke-width="2"><title>${escapeSvg(m)}</title></path>`;
  });
  const legend=top.map((m,i)=>`<rect x="${pad.l+i*150}" y="${h-12}" width="10" height="10" fill="${colors[i%colors.length]}"/><text x="${pad.l+14+i*150}" y="${h-3}" fill="#d8e7f5" font-size="10">${escapeSvg(m)}</text>`).join('');
  const labels=years.filter((_,i)=>i%Math.ceil(years.length/10)===0||i===years.length-1).map((yr)=>{const i=years.indexOf(yr); return `<text x="${x(i)}" y="${h-24}" text-anchor="middle" fill="#aab7c8" font-size="10">${yr}</text>`;}).join('');
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'); svg.setAttribute('viewBox',`0 0 ${w} ${h}`); svg.setAttribute('role','img');
  svg.innerHTML=`<rect width="${w}" height="${h}" fill="#101a28" rx="10"/><line x1="${pad.l}" y1="${pad.t+innerH}" x2="${w-pad.r}" y2="${pad.t+innerH}" stroke="#456"/><line x1="${pad.l}" y1="${pad.t}" x2="${pad.l}" y2="${pad.t+innerH}" stroke="#456"/>${paths}${labels}${legend}`;
  wrap.append(svg); return wrap;
}

function svgScatter(points:any[], xKey:string, yKey:string): HTMLElement {
  const wrap=el('div',undefined,'chart-wrap');
  const w=860,h=420,pad={l:70,r:20,t:20,b:55}, innerW=w-pad.l-pad.r, innerH=h-pad.t-pad.b;
  const xs=points.map(p=>Number(p.x)).filter(Number.isFinite);
  const ys=points.map(p=>Number(p.y)).filter(Number.isFinite);
  const minX=Math.min(...xs), maxX=Math.max(...xs), minY=Math.min(...ys), maxY=Math.max(...ys);
  const useLogX = (xKey==="pl_orbper" || xKey==="pl_orbsmax" || xKey==="pl_bmasse") && minX>0;
  const useLogY = (yKey==="pl_orbper" || yKey==="pl_orbsmax" || yKey==="pl_bmasse") && minY>0;
  const tx=(v:number)=>{ const vv=useLogX?Math.log10(Math.max(v,1e-6)):v; const a=useLogX?Math.log10(Math.max(minX,1e-6)):minX; const b=useLogX?Math.log10(Math.max(maxX,1e-6)):maxX; return pad.l + ((vv-a)/Math.max(1e-9,b-a))*innerW; };
  const ty=(v:number)=>{ const vv=useLogY?Math.log10(Math.max(v,1e-6)):v; const a=useLogY?Math.log10(Math.max(minY,1e-6)):minY; const b=useLogY?Math.log10(Math.max(maxY,1e-6)):maxY; return pad.t+innerH - ((vv-a)/Math.max(1e-9,b-a))*innerH; };
  const dots=points.slice(0,900).map(p=>`<circle cx="${tx(Number(p.x))}" cy="${ty(Number(p.y))}" r="2.5" fill="#79e2d4" opacity="0.55"><title>${escapeSvg(String(p.name))}: ${escapeSvg(String(p.x))}, ${escapeSvg(String(p.y))}</title></circle>`).join('');
  const units: Record<string,string> = { pl_rade:'Earth radii (R⊕)', pl_bmasse:'Earth masses (M⊕)', pl_orbper:'days', pl_orbsmax:'AU', pl_eqt:'K', pl_insol:'Earth flux', st_teff:'K' };
  const xName=coverageLabels[xKey]||xKey; const yName=coverageLabels[yKey]||yKey;
  const xUnit=units[xKey]||''; const yUnit=units[yKey]||'';
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'); svg.setAttribute('viewBox',`0 0 ${w} ${h}`); svg.setAttribute('role','img'); svg.setAttribute('aria-label',`${xName} versus ${yName} scatter plot`);
  svg.innerHTML=`<rect width="${w}" height="${h}" fill="#101a28" rx="10"/>
  <line x1="${pad.l}" y1="${pad.t+innerH}" x2="${w-pad.r}" y2="${pad.t+innerH}" stroke="#456"/><line x1="${pad.l}" y1="${pad.t}" x2="${pad.l}" y2="${pad.t+innerH}" stroke="#456"/>
  ${dots}
  <text x="${pad.l+innerW/2}" y="${h-10}" text-anchor="middle" fill="#d8e7f5" font-size="12">${escapeSvg(xName)}${xUnit?` (${escapeSvg(xUnit)})`:''}${useLogX?' [log scale]':''}</text>
  <text transform="translate(18 ${pad.t+innerH/2}) rotate(-90)" text-anchor="middle" fill="#d8e7f5" font-size="12">${escapeSvg(yName)}${yUnit?` (${escapeSvg(yUnit)})`:''}${useLogY?' [log scale]':''}</text>`;
  wrap.append(svg); return wrap;
}

function axisExplanation(x:string,y:string): string {
  const log = (k:string)=> (k==="pl_orbper"||k==="pl_orbsmax"||k==="pl_bmasse") ? "A log scale is used when values span a wide range so small and large values can both be seen." : "A linear scale is used.";
  return `${log(x)} ${log(y)} Each dot is one planet with both measurements available.`;
}

function makeTable(headers:string[], rows:string[][]): HTMLElement {
  const wrap=el('div',undefined,'table-scroll');
  const table=el('table'); const thead=document.createElement('thead'); const tr=document.createElement('tr');
  headers.forEach(h=>{ const th=document.createElement('th'); th.textContent=h; tr.append(th); }); thead.append(tr); table.append(thead);
  const tbody=document.createElement('tbody'); rows.forEach(r=>{ const trr=document.createElement('tr'); r.forEach(c=>{ const td=document.createElement('td'); td.textContent=c; trr.append(td); }); tbody.append(trr); }); table.append(tbody); wrap.append(table); return wrap;
}
function detailsBlock(summary:string, content:HTMLElement): HTMLElement { const d=document.createElement('details'); d.className='technical-details'; const s=document.createElement('summary'); s.textContent=summary; d.append(s,content); return d; }
function escapeSvg(s:string): string { return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
async function renderMethodology(main: HTMLElement) {
  disposeHero();
  const section = pageShell("Methodology", "How ExoHabitAI-Vision uses NASA catalogue data and transparent screening rules.");
  const panel = el("article", undefined, "panel");
  panel.innerHTML = `
    <h2>What this project does</h2>
    <p>ExoHabitAI-Vision is an open-source educational research prototype. It helps users explore real NASA Exoplanet Archive values and apply a small set of transparent, physics-informed screening checks.</p>
    <h2>What this project does not do</h2>
    <p>It does <strong>not</strong> detect life, confirm habitability, or rank planets as inhabited. Atmospheric composition, surface pressure, water, chemistry, and biosignatures are generally unknown.</p>
    <h2>Data source</h2>
    <p>Catalogue values come from a cached NASA Exoplanet Archive Planetary Systems snapshot (pscomppars). The displayed source date is the snapshot retrieval date, not a live query time.</p>
    <h2>Screening</h2>
    <p>Screening uses conservative checks (stellar temperature domain, incident flux window, rocky-radius proxy, density/context when available). Missing or unsupported inputs are withheld rather than guessed. Controversial catalogue entries are shown but screening is withheld.</p>
    <h2>Limitations</h2>
    <p>Results depend on catalogue completeness and measurement uncertainty. The model summaries are exploratory unsupervised groupings, not habitability labels.</p>
  `;
  section.append(panel); main.append(section);
}

async function render() {
  disposeHero(); disposePlanetViewer(); disposeOrbitViewer(); disposeCompareViewer();
  const main = shell();
  const route = currentRoute();
  const run = async () => {
    if (route === "/") return renderHome(main);
    if (route === "/explore") return renderExplorer(main);
    if (route === "/screening") return renderScreening(main);
    if (route === "/analytics") return renderAnalytics(main);
    if (route === "/methodology") return renderMethodology(main);
    return renderHome(main);
  };
  await run();
  // Focus main for keyboard/screen-reader users after route change (not on first load scroll)
  if (history.state && (history.state as any).__focused !== false) { try { main.focus({ preventScroll: true }); } catch { main.focus(); } }
}

window.addEventListener("popstate", () => { void render(); });
void render();
