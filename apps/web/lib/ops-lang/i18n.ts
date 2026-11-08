// EN/FR string table for the operations roots and workbench chrome (M21-M23, M25 workbenches,
// /workforce/operations, /workforce/mortuary, /workforce/clinical).
// Rules: a French value exists ONLY where the same French text was already inline in the source
// before this table. Every other key stays English-only and is rendered visibly as a fallback
// (lang="en", dotted underline). Nothing here is a new translation. Native-speaker review of the
// MISSING_FR list is required before any French is added (see PR body).
export type Lang = "en" | "fr";

export const en = {
 "lang.label": "Language / Langue",
 "lang.fallbackNotice": "French is not yet available for all text on this screen. English text is shown with a dotted underline.",
 // /workforce/operations
 "ops.skip": "Skip to modules", "ops.eyebrow": "SYNQORIA / Hospital operations", "ops.title": "Operations modules",
 "ops.intro": "Seven canonical modules and 35 functional staff workstations, available only after a verified hospital login, authoritative facility/shift grants and database-backed permissions.",
 "ops.warning": "Hospital records and actions remain inaccessible without configured identity, roster, clinical or supplier evidence and a protected operational service.",
 "ops.modulesLabel": "Seven operations modules", "ops.screenCount": "{n} canonical screens", "ops.screenNav": "screen navigation",
 "ops.mortuaryNavLabel": "Mortuary workstream", "ops.mortuaryLink": "M27 — Mortuary", "ops.mortuaryNote": "(five authorized workstations)",
 "ops.footer": "Secure workstations use a server-only session gateway. Orders and approvals require verified institutional authorizations. No automated clinical decisions.",
 // /workforce/mortuary
 "mor.skip": "Skip to screens", "mor.intro": "Five hospital-cell scoped workstations for verified intake, identity, storage, custody, independent release review and final handover.",
 "mor.warning": "Actual identity, legal authority and release evidence must come from independently authorized hospital registries. No self-certified or undocumented release.",
 "mor.screensLabel": "Five mortuary screens",
 "mor.footer": "M27 source implementation is not an authorization for live mortuary operations. All clinical and legal release checks remain institution-controlled.",
 // operations workbench chrome
 "wb.records": "Records", "wb.selectClass": "Select a class", "wb.stockHint": "Non-medication stores only.",
 // /workforce/clinical directory
 "dir.title": "Hospital application screens",
 "dir.intro": "All canonical application URLs are navigable. A navigable route is not proof of a live clinical domain: protected workflows remain locked until authoritative APIs, identity and patient-safety requirements are implemented.",
 "dir.find": "Find a screen", "dir.module": "Module", "dir.implementation": "Implementation", "dir.sort": "Sort",
 "dir.routesTitle": "Canonical screen routes", "dir.open": "Open application route"
} as const;
export type Key = keyof typeof en;

// Only strings whose French text already existed inline in the components/pages/catalogs.
export const fr: Partial<Record<Key, string>> = {
 "lang.label": "Language / Langue",
 "ops.skip": "Passer aux modules", "ops.eyebrow": "SYNQORIA / Gestion hospitalière", "ops.title": "Modules opérationnels",
 "ops.mortuaryLink": "M27 — Gestion mortuaire",
 "mor.skip": "Aller aux écrans",
 "wb.records": "Dossiers", "wb.selectClass": "Choisir une classe", "wb.stockHint": "Magasins non médicaux uniquement."
};

/** Keys with no reviewed French yet. Pinned by tests/ops_lang_parity.test.mjs. */
export const MISSING_FR: Key[] = (Object.keys(en) as Key[]).filter(k => !(k in fr));

export function format(template: string, values?: Record<string, string | number>): string {
 if (!values) return template;
 return template.replace(/\{(\w+)\}/g, (_, k: string) => (k in values ? String(values[k]) : `{${k}}`));
}
/** Returns the text and whether it fell back to English (visibly marked by the caller). */
export function lookup(lang: Lang, key: Key, values?: Record<string, string | number>): { text: string; fellBack: boolean } {
 if (lang === "fr") {
  const value = fr[key];
  if (value !== undefined) return { text: format(value, values), fellBack: false };
  return { text: format(en[key], values), fellBack: true };
 }
 return { text: format(en[key], values), fellBack: false };
}
