export const OBSERVATION_REASON_CODES = ["CLINICAL_REVIEW","DEVICE_DRIFT","MANUAL_CORRECTION","TRANSCRIPTION_FIX"];
export function observationReason(code, lang = "en") { return code ? String(code).replace(/_/g, " ") : (lang === "fr" ? "Non précisé" : "Not specified"); }
export function interpretationText(code, lang = "en") {
  const m = { HIGH: { en: "High", fr: "Élevé" }, LOW: { en: "Low", fr: "Bas" }, CRITICAL: { en: "Critical", fr: "Critique" }, NORMAL: { en: "Normal", fr: "Normal" } };
  return m[String(code || "").toUpperCase()]?.[lang] ?? (code || "—");
}
export function handoffText(code, lang = "en") { return observationReason(code, lang); }
