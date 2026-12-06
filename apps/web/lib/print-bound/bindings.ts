export const BOUND_CODES = ["P01","P02","P03","P04","P05","P06","P07","P08","P09","P10","P11","P12","P13","P14","P15","P16","P17","P18"] as const;
export type BoundCode = (typeof BOUND_CODES)[number];
export type Letterhead = {
  name: string;
  facilityName: string;
  lines: string[];
  address?: string;
  phone?: string;
  subtitle?: string;
};
export type Cell = { label: string; value: string };
export type Reason = string;
export const STRINGS: Record<"en" | "fr", Record<string, string>> = {
  en: { print: "Print", unavailable: "Record binding unavailable in preview", loading: "Loading…" },
  fr: { print: "Imprimer", unavailable: "Liaison au dossier indisponible en aperçu", loading: "Chargement…" },
};
export function isBoundCode(code: string): code is BoundCode {
  return (BOUND_CODES as readonly string[]).includes(code);
}
export function letterhead(_profile?: unknown, _lang?: string): Letterhead {
  return {
    name: "Hôpital Central Medicuria",
    facilityName: "Hôpital Central Medicuria",
    lines: ["Dakar, Sénégal", "Medicuria HIS"],
    subtitle: "Medicuria HIS",
  };
}
export function at(iso?: string | null) {
  return iso ? new Date(iso).toLocaleString() : "—";
}
export function present(v: unknown) {
  return v !== null && v !== undefined && String(v).trim() !== "";
}
export async function load(_code: BoundCode, _id?: string) {
  return { ok: false as const, reason: "preview_mode" as Reason };
}
