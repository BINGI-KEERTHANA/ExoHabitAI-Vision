export const fmt = (v: unknown): string => {
  if (v === null || v === undefined || v === "") return "Unknown";
  if (typeof v === "number") return Number(v.toPrecision(4)).toLocaleString();
  return String(v);
};

export const fmtYear = (v: unknown): string => {
  if (v === null || v === undefined || v === "") return "Unknown";
  const n = Number(v);
  return Number.isFinite(n) ? String(Math.trunc(n)) : String(v);
};

export const escapeText = (s: string): string => s.replace(/<[^>]*>/g, "");
