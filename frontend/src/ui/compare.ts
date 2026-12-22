import { el, clear } from "../utils/dom";
import { fmt } from "../utils/format";
import { EARTH } from "../utils/earth";

export type CompareInput = {
  name: string;
  radius?: number | null;
  mass?: number | null;
  period?: number | null;
  distance?: number | null;
  flux?: number | null;
  eqt?: number | null;
  density?: number | null;
};

type Row = { label: string; earth: number; planet: number | null | undefined; unit: string; earthNote: string; explain: (p:number)=>string };

function rows(p: CompareInput): Row[] {
  return [
    { label: "Planet radius", earth: EARTH.radius.value, planet: p.radius, unit: "Earth radii (Earth = 1)", earthNote: EARTH.radius.note, explain: (v)=> v === 1 ? "Same radius as Earth." : v > 1 ? `About ${pct(v-1)} larger than Earth's radius.` : `About ${pct(1-v)} smaller than Earth's radius.` },
    { label: "Planet mass", earth: EARTH.mass.value, planet: p.mass, unit: "Earth masses (Earth = 1)", earthNote: EARTH.mass.note, explain: (v)=> v === 1 ? "Same mass as Earth." : v > 1 ? `About ${pct(v-1)} more massive than Earth.` : `About ${pct(1-v)} less massive than Earth.` },
    { label: "Orbital period (year length)", earth: EARTH.period.value, planet: p.period, unit: "days", earthNote: EARTH.period.note, explain: (v)=> v === EARTH.period.value ? "Same orbital period as Earth." : v > EARTH.period.value ? `About ${pct((v-EARTH.period.value)/EARTH.period.value)} longer than Earth's year.` : `About ${pct((EARTH.period.value-v)/EARTH.period.value)} shorter than Earth's year.` },
    { label: "Distance from star", earth: EARTH.distance.value, planet: p.distance, unit: "AU", earthNote: EARTH.distance.note, explain: (v)=> v === 1 ? "Same distance as Earth from its star." : v > 1 ? `About ${pct(v-1)} farther from its star than Earth is from the Sun.` : `About ${pct(1-v)} closer to its star than Earth is to the Sun.` },
    { label: "Starlight received", earth: EARTH.flux.value, planet: p.flux, unit: "Earth flux", earthNote: EARTH.flux.note, explain: (v)=> v === 1 ? "Similar amount of starlight as Earth receives." : v > 1 ? `Receives about ${pct(v-1)} more starlight than Earth.` : `Receives about ${pct(1-v)} less starlight than Earth.` },
    { label: "Equilibrium temperature (estimate)", earth: EARTH.eqt.value, planet: p.eqt, unit: "K", earthNote: EARTH.eqt.note, explain: (v)=> v === EARTH.eqt.value ? "Similar equilibrium temperature estimate to Earth." : v > EARTH.eqt.value ? `About ${(v-EARTH.eqt.value).toFixed(1)} K warmer (equilibrium estimate) than Earth's 255 K reference.` : `About ${(EARTH.eqt.value-v).toFixed(1)} K cooler (equilibrium estimate) than Earth's 255 K reference.` },
    { label: "Density", earth: EARTH.density.value, planet: p.density, unit: "g/cm³", earthNote: EARTH.density.note, explain: (v)=> Math.abs(v-EARTH.density.value)<0.05 ? "Very close to Earth's density." : v > EARTH.density.value ? `About ${pct((v-EARTH.density.value)/EARTH.density.value)} denser than Earth.` : `About ${pct((EARTH.density.value-v)/EARTH.density.value)} less dense than Earth.` },
  ];
}

function pct(v:number): string { return (v*100).toFixed(1) + "%"; }

export function renderComparison(container: Element, planet: CompareInput) {
  clear(container);
  container.append(el("h3", `Earth vs ${planet.name}`));
  container.append(el("p", "Comparison uses available measurements only. Missing values are shown as unknown (not zero). Equilibrium temperature is compared to Earth's equilibrium estimate (255 K), not Earth's actual surface temperature.", "help-text"));

  // size visual
  const sizeWrap = el("div", undefined, "compare-size");
  const earthR = 1;
  const pR = typeof planet.radius === "number" && planet.radius > 0 ? planet.radius : null;
  const maxR = Math.max(earthR, pR || 1);
  const scale = 90 / maxR; // px radius max
  const earthPx = Math.max(20, earthR*scale);
  const planetPx = pR ? Math.max(12, pR*scale) : 36;
  const svg = document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("viewBox","0 0 520 240"); svg.setAttribute("role","img"); svg.setAttribute("aria-label",`Size comparison: Earth and ${planet.name}`);
  svg.innerHTML = `
    <rect x="0" y="0" width="520" height="240" rx="12" fill="#101a28"/>
    <text x="130" y="28" text-anchor="middle" fill="#d8e7f5" font-size="14">Earth</text>
    <text x="390" y="28" text-anchor="middle" fill="#d8e7f5" font-size="14">${escapeXml(planet.name)}</text>
    <circle cx="130" cy="125" r="${earthPx}" fill="#4f93d2" stroke="#9fd0ff" stroke-width="2"/>
    <circle cx="130" cy="${125-earthPx*0.35}" r="${earthPx*0.25}" fill="#8fd3ff" opacity="0.15"/>
    ${pR ? `<circle cx="390" cy="125" r="${planetPx}" fill="#79d8c8" stroke="#b6fff2" stroke-width="2"/>` : `<circle cx="390" cy="125" r="36" fill="none" stroke="#8aa0b8" stroke-width="2" stroke-dasharray="6 4"/><text x="390" y="130" text-anchor="middle" fill="#aab7c8" font-size="13">Unknown</text>`}
    <text x="130" y="220" text-anchor="middle" fill="#aab7c8" font-size="13">1 R⊕</text>
    <text x="390" y="220" text-anchor="middle" fill="#aab7c8" font-size="13">${pR ? fmt(pR)+" R⊕" : "Radius unavailable"}</text>
  `;
  sizeWrap.append(svg);
  const sizeNote = el("p", pR ? `Size shown by radius ratio (visual scale). ${planet.name} radius is ${fmt(pR)} Earth radii.` : "Planet radius is unavailable, so size cannot be compared.", "help-text");
  sizeWrap.append(sizeNote);
  container.append(sizeWrap);

  // cards/bars
  const list = el("div", undefined, "compare-list");
  for (const r of rows(planet)) {
    const row = el("div", undefined, "compare-row");
    const head = el("div", undefined, "compare-head");
    head.append(el("strong", r.label), el("span", r.unit, "muted"));
    row.append(head);
    const grid = el("div", undefined, "compare-values");
    const earthBox = el("div", undefined, "compare-value");
    earthBox.append(el("span", "Earth"), el("strong", fmt(r.earth)));
    const planetBox = el("div", undefined, "compare-value");
    planetBox.append(el("span", planet.name), el("strong", r.planet === null || r.planet === undefined ? "Unknown" : fmt(r.planet)));
    grid.append(earthBox, planetBox);
    row.append(grid);
    // bar
    const max = Math.max(r.earth, typeof r.planet === 'number' ? r.planet : 0, 1);
    const barWrap = el("div", undefined, "compare-bars");
    barWrap.append(makeBar("Earth", r.earth, max, "earth"));
    if (typeof r.planet === 'number') barWrap.append(makeBar(planet.name, r.planet, max, "planet"));
    else { const m = el("div", undefined, "compare-bar-row"); m.append(el("span","Comparison"), el("span","Unavailable (missing measurement)","muted")); barWrap.append(m); }
    row.append(barWrap);
    const explanation = (typeof r.planet === 'number') ? r.explain(r.planet) : "Cannot compare because this measurement is unavailable.";
    row.append(el("p", explanation, "help-text"));
    list.append(row);
  }
  container.append(list);
}

function makeBar(label:string, value:number, max:number, cls:string): HTMLElement {
  const row = el("div", undefined, "compare-bar-row");
  row.append(el("span", label));
  const track = el("div", undefined, "compare-track");
  const fill = el("div", undefined, `compare-fill ${cls}`);
  fill.style.width = `${Math.max(2, (value/max)*100)}%`;
  track.append(fill);
  row.append(track);
  row.append(el("span", fmt(value)));
  return row;
}

function escapeXml(s:string): string { return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/\"/g,"&quot;"); }
