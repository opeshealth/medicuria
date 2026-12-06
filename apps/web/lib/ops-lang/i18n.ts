export type Lang = "en" | "fr";
export type Key = string;
export const MISSING_FR: string[] = [];

const DICT: Record<string, { en: string; fr: string }> = {
  loading: { en: "Loading…", fr: "Chargement…" },
  refresh: { en: "Refresh", fr: "Actualiser" },
  save: { en: "Save", fr: "Enregistrer" },
  cancel: { en: "Cancel", fr: "Annuler" },
  submit: { en: "Submit", fr: "Soumettre" },
  close: { en: "Close", fr: "Fermer" },
  unavailable: { en: "Service unavailable", fr: "Service indisponible" },
};

export function hasKey(key: string): boolean {
  return Object.prototype.hasOwnProperty.call(DICT, key);
}

export function lookup(lang: Lang, key: Key, fallback?: string): string {
  const entry = DICT[key];
  if (entry) return entry[lang] ?? entry.en;
  return fallback ?? key.replace(/[._-]+/g, " ");
}
