export const OPEN_PATIENT_KEY = "medicuria.open.patient.v1";

export function ageYears(dob?: string | null, now = new Date()): number | null {
  if (!dob || typeof dob !== "string") return null;
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return null;
  let years = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) years--;
  return years >= 0 && years <= 130 ? years : null;
}

export function sexLabel(sex?: string | null, lang: "en" | "fr" = "en"): string {
  const s = (sex || "").toUpperCase();
  if (s === "F" || s === "FEMALE") return lang === "fr" ? "Féminin" : "Female";
  if (s === "M" || s === "MALE") return lang === "fr" ? "Masculin" : "Male";
  if (s === "O" || s === "OTHER") return lang === "fr" ? "Autre" : "Other";
  return lang === "fr" ? "Inconnu" : "Unknown";
}

export function recordNumber(row: Record<string, unknown> | null | undefined): string {
  if (!row) return "—";
  for (const k of ["mrn", "recordNumber", "hospitalNumber", "identifier", "patientNumber", "id"]) {
    const v = row[k];
    if (typeof v === "string" && v.trim()) return k === "id" ? v.slice(0, 8).toUpperCase() : v.trim();
  }
  return "—";
}

export function validBirthDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value && d <= new Date();
}

export function classifyQuery(raw: string): { kind: "empty" | "mrn" | "phone" | "date" | "name"; value: string } {
  const value = (raw || "").trim();
  if (!value) return { kind: "empty", value: "" };
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return { kind: "date", value };
  if (/^[+]?[\d\s()-]{6,}$/.test(value)) return { kind: "phone", value };
  if (/^[A-Z]{2,6}-\d{2,}/i.test(value) || /^[0-9a-f-]{8,}$/i.test(value)) return { kind: "mrn", value };
  return { kind: "name", value };
}

export function searchRequest(raw: string, extras?: Record<string, unknown>) {
  const c = classifyQuery(raw);
  return { query: c.value, queryType: c.kind, ...(extras || {}) };
}
