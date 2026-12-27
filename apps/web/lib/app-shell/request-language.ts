import {cache} from "react";
import {cookies, headers} from "next/headers";
import {browserLanguage, displayLanguage, HOSPITAL_LANGUAGE, LANGUAGE_HEADER, LANGUAGE_PREFERENCE, type DisplayLanguage} from "./display-language";

/** This user-controlled presentation preference never participates in authorization. */
export const requestLanguage = cache(async (explicit?: unknown): Promise<DisplayLanguage> => {
  const chosen = displayLanguage(explicit);
  if (chosen) return chosen;
  const [requestHeaders, preferences] = await Promise.all([headers(), cookies()]);
  return displayLanguage(requestHeaders.get(LANGUAGE_HEADER)) ??
    displayLanguage(preferences.get(LANGUAGE_PREFERENCE)?.value) ??
    displayLanguage(preferences.get(HOSPITAL_LANGUAGE)?.value) ?? browserLanguage(requestHeaders.get("accept-language"));
});
