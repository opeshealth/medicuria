export type Lang = "en" | "fr";
export type Slug = string;
export type FinSlug = string;
export type MalSlug = string;
export type SurSlug = string;
export type UhcSlug = string;
export type ProgrammePageDef = { slug: string; en: string; fr: string; endpoint?: string };
export const PAGES: ProgrammePageDef[] = [{ slug: "inbox", en: "Programme inbox", fr: "Boîte de réception des programmes" }];
export const FIN_PAGES: ProgrammePageDef[] = [{ slug: "remittance", en: "Remittances", fr: "Remises" }, { slug: "receivables", en: "Receivables", fr: "Créances" }, { slug: "report", en: "Financing report", fr: "Rapport financier" }];
export const MAL_PAGES: ProgrammePageDef[] = [{ slug: "cases", en: "Malaria cases", fr: "Cas de paludisme" }];
export const SUR_PAGES: ProgrammePageDef[] = [{ slug: "signals", en: "Disease signals", fr: "Signaux épidémiologiques" }, { slug: "notification", en: "Case notifications", fr: "Notifications de cas" }, { slug: "zero-report", en: "Zero reports", fr: "Rapports zéro" }];
export const UHC_PAGES: ProgrammePageDef[] = [{ slug: "eligibility", en: "Coverage check", fr: "Vérification de couverture" }, { slug: "preauthorization", en: "Pre-authorisation", fr: "Accord préalable" }, { slug: "enrolment", en: "Assisted enrolment", fr: "Adhésion assistée" }];
export const pageOf = (slug: string) => PAGES.find(p => p.slug === slug) ?? PAGES[0];
export const finPageOf = (slug: string) => FIN_PAGES.find(p => p.slug === slug) ?? FIN_PAGES[0];
export const malPageOf = (slug: string) => MAL_PAGES.find(p => p.slug === slug) ?? MAL_PAGES[0];
export const surPageOf = (slug: string) => SUR_PAGES.find(p => p.slug === slug) ?? SUR_PAGES[0];
export const uhcPageOf = (slug: string) => UHC_PAGES.find(p => p.slug === slug) ?? UHC_PAGES[0];
export function programmePageReference(slug: string) { return "/workforce/programmes/" + slug; }
export function programmeDisplayText(lang: Lang, item: { en?: string; fr?: string } | string) {
  if (typeof item === "string") return item;
  return (lang === "fr" ? item.fr : item.en) || item.en || "";
}
export function word(lang: Lang, key: string) { return key.replace(/[._-]+/g, " "); }
export function errorText(lang: Lang, code?: string) { return lang === "fr" ? "Service des programmes indisponible (" + (code || "503") + ")" : "Programmes service unavailable (" + (code || "503") + ")"; }
