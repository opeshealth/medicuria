export type Lang = "en" | "fr";
export type Key = string;
export const dictionaries: Record<Lang, Record<string, string>> = { en: {}, fr: {} };
export function translate(lang: Lang, key: Key, fallback?: string): string {
  return dictionaries[lang]?.[key] ?? fallback ?? String(key).replace(/[._-]+/g, " ");
}
export function enumLabel(lang: Lang, value?: string | null): string {
  if (!value) return "—";
  return String(value).replace(/_/g, " ").toLowerCase().replace(/^\w/, c => c.toUpperCase());
}
export function safetyLabel(lang: Lang, value?: string | null): string { return enumLabel(lang, value); }
export function errorKey(code?: string | null): string { return code || "service_unavailable"; }
