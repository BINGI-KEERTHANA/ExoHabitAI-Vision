export type EarthRef = { label: string; value: number; unit: string; note: string };
export const EARTH = {
  radius: { label: "Planet radius", value: 1, unit: "Earth radii (R⊕)", note: "Earth = 1 R⊕ (6,371 km)." },
  mass: { label: "Planet mass", value: 1, unit: "Earth masses (M⊕)", note: "Earth = 1 M⊕." },
  period: { label: "Orbital period", value: 365.25, unit: "days", note: "Earth orbits the Sun in about 365.25 days." },
  distance: { label: "Orbital distance", value: 1, unit: "AU", note: "Earth is 1 astronomical unit (AU) from the Sun." },
  flux: { label: "Starlight received", value: 1, unit: "Earth flux", note: "Earth receives 1 Earth-flux of solar energy." },
  eqt: { label: "Equilibrium temperature", value: 255, unit: "K", note: "Earth's equilibrium temperature is about 255 K (a no-greenhouse estimate). This is not Earth's average surface temperature (~288 K)." },
  density: { label: "Density", value: 5.514, unit: "g/cm³", note: "Earth's mean density is about 5.51 g/cm³." },
} as const;

export type CompareRow = { key: string; label: string; earth: number; planet: number|null|undefined; unit: string; earthNote: string; planetNote?: string; higherIs?: "bigger"|"hotter"|"more"|"closer" };
