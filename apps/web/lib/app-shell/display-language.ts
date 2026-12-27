/** Which language a page is shown in: the address, then the saved choice, then the hospital's default, then the browser. Only English and French exist. */
export type DisplayLanguage = "en" | "fr";
export const LANGUAGE_PREFERENCE = "synq_lang";
/** The hospital's own default language, kept for the server. A cookie of its own: it is never taken for the person's choice. */
export const HOSPITAL_LANGUAGE = "synq_hospital_lang";
export const LANGUAGE_HEADER = "x-medicuria-display-language";

export function displayLanguage(value: unknown): DisplayLanguage | null {
  return value === "en" || value === "fr" ? value : null;
}

export function queryLanguage(params: URLSearchParams): DisplayLanguage | null {
  const choices = params.getAll("lang");
  return choices.length === 1 ? displayLanguage(choices[0]) : null;
}

export function browserLanguage(header: string | null): DisplayLanguage {
  let chosen: DisplayLanguage = "en", bestQuality = 0;
  for (const entry of (header ?? "").split(",")) {
    const [tag, weight] = entry.trim().toLowerCase().split(";");
    const language = displayLanguage(tag.split("-")[0]);
    const quality = weight === undefined ? 1 : Number(/^q=(0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/.exec(weight.trim())?.[1]);
    if (language && quality > bestQuality) {
      chosen = language;
      bestQuality = quality;
    }
  }
  return chosen;
}
