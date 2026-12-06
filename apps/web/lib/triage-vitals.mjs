export const VITAL_FIELDS = [
  { code: "TEMP", unit: "°C", en: "Temperature", fr: "Température" },
  { code: "HR", unit: "/min", en: "Heart rate", fr: "Fréquence cardiaque" },
  { code: "RR", unit: "/min", en: "Respiratory rate", fr: "Fréquence respiratoire" },
  { code: "SPO2", unit: "%", en: "SpO2", fr: "SpO2" },
  { code: "SBP", unit: "mmHg", en: "Systolic BP", fr: "PA systolique" },
  { code: "DBP", unit: "mmHg", en: "Diastolic BP", fr: "PA diastolique" },
];
export const AVPU = ["A", "V", "P", "U"];
export function bodyMassIndex(weightKg, heightCm) {
  const w = Number(weightKg), h = Number(heightCm) / 100;
  if (!w || !h || w <= 0 || h <= 0) return null;
  return Number((w / (h * h)).toFixed(1));
}
export function buildObservations(values) { return Object.entries(values || {}).filter(([, v]) => v !== "" && v != null).map(([code, value]) => ({ code, value })); }
export function readDeepLink(search) { const p = new URLSearchParams(search || ""); return { patientId: p.get("patientId"), caseId: p.get("caseId") }; }
