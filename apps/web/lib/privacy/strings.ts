export type Locale = "en" | "fr";
export function gov(locale: Locale, key: string): string {
  return String(key).replace(/[._-]+/g, " ");
}
export function failureText(locale: Locale, code?: string): string {
  return locale === "fr" ? "Service de confidentialité indisponible (" + (code || "503") + ")" : "Privacy service unavailable (" + (code || "503") + ")";
}
