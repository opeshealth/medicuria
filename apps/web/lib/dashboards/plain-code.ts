/** Turns a stored status name into words for the screen. Staff never read names such as CRITICAL_HIGH. */
import { stateLabel } from "../clinical/server-message.ts";
const WORDS: Record<string, [string, string]> = {
  CRITICAL_HIGH: ["Critical high", "Critique élevé"],
  CRITICAL_LOW: ["Critical low", "Critique bas"],
  CRITICAL_MARKED: ["Critical", "Critique"],
  CRITICAL: ["Critical", "Critique"],
  HIGH: ["High", "Élevé"],
  LOW: ["Low", "Bas"],
  NORMAL: ["Normal", "Normal"],
  ABNORMAL: ["Abnormal", "Anormal"],
  OPEN: ["Waiting", "En attente"],
  ACKNOWLEDGED: ["Acknowledged", "Acquitté"],
  ESCALATED: ["Escalated", "Escaladé"],
  CLOSED: ["Closed", "Clos"],
  STAT: ["Urgent", "Urgent"],
  ASAP: ["As soon as possible", "Dès que possible"],
  ROUTINE: ["Routine", "Normal"],
};

export function plainCode(value: unknown, lang: "en" | "fr" = "en"): string {
  if (typeof value !== "string" || !value.trim()) return "—";
  const known = WORDS[value.trim().toUpperCase()];
  if (known) return known[lang === "fr" ? 1 : 0];
  if (!/^[A-Z0-9_]+$/.test(value)) return value;
  return stateLabel(value, lang);
}
