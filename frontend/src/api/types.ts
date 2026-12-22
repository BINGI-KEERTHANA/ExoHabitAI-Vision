export type Planet = Record<string, string | number | null> & {
  pl_name: string;
  hostname: string;
  discoverymethod: string | null;
  disc_year: number | null;
  pl_rade: number | null;
  pl_bmasse: number | null;
  pl_bmassprov: string | null;
  pl_orbsmax: number | null;
  pl_orbper: number | null;
  pl_eqt: number | null;
  pl_insol: number | null;
  st_teff: number | null;
  st_rad: number | null;
  st_mass: number | null;
  st_lum: number | null;
  pl_controv_flag: number | null;
  pl_refname: string | null;
};

export interface PlanetsResponse {
  items: Planet[];
  total: number;
  page: number;
  size: number;
}

export interface Criteria { name: string; result: boolean | null; detail: string; }
export interface Derived {
  stellar_luminosity_solar: number | null;
  incident_flux_earth: number | null;
  flux_source: string | null;
  equilibrium_temperature_k: number | null;
  density_g_cm3: number | null;
  orbital_period_days: number | null;
  assumed_albedo: number | null;
}
export interface WithheldReason {
  code: string;
  reasons: string[];
  message: string;
  missing: string[];
}
export interface ScreeningResult {
  category: string;
  criteria: Criteria[];
  version: string;
  disclaimer: string;
  derived: Derived;
  uncertainty: string;
  withheld: WithheldReason | null;
}
export interface PlanetDetailResponse { planet: Planet; screening: ScreeningResult; source: SnapshotMeta; }
export interface SnapshotMeta { source: string; source_date: string; retrieved_at: string; query: string; endpoint: string; attribution: string; row_count: number; sha256: string; selection?: string; }
export interface StatsResponse { total: number; hosts: number; methods: Record<string, number>; years: Record<string, number>; methods_by_year?: Record<string, Record<string, number>>; coverage: Record<string, number>; source: SnapshotMeta; }
export interface ClusterGroup { group: number; count: number; geometric_centres: Record<string, number>; }
export interface ModelInfo { status?: string; description?: string; disclaimer?: string; snapshot_sha256?: string; features?: string[]; sample_count?: number; excluded_count?: number; silhouette?: number; clusters?: ClusterGroup[]; limitations?: string; seed?: number; }
export interface ScreenPayload { [k: string]: number | undefined; }
