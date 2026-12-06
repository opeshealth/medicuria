import { useState } from "react";
export function useFacilityCodes(_kind?: string) {
  const [codes] = useState<Array<{ code: string; en: string; fr: string }>>([]);
  return { codes, loading: false, error: null as string | null };
}
export function useFacilityNumber(_key?: string, fallback = 0) { return fallback; }
export function pickCode(codes: Array<{ code: string; en?: string; fr?: string }>, code: string, lang: "en" | "fr" = "en") {
  const found = (codes || []).find(c => c.code === code);
  return found ? (lang === "fr" ? found.fr || found.en : found.en || found.fr) || code : code;
}
