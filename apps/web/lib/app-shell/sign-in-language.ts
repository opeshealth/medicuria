import {cache} from "react";
import {cookies, headers} from "next/headers";
import {displayLanguage, LANGUAGE_HEADER, LANGUAGE_PREFERENCE, type DisplayLanguage} from "./display-language";
import {requestLanguage} from "./request-language";
import {readPublicIdentity} from "../patient-portal/read-public-identity";

/**
 * The language of the sign-in page: what the person chose, else the language of the hospital's profile, else as on every other page. A computer
 * nobody signed in on yet does not know the hospital's language, so it is read from the public identity.
 */
export const signInLanguage = cache(async (explicit?: unknown): Promise<DisplayLanguage> => {
  const chosen = displayLanguage(explicit);
  if (chosen) return chosen;
  const [asked, saved] = await Promise.all([headers(), cookies()]);
  return displayLanguage(asked.get(LANGUAGE_HEADER)) ?? displayLanguage(saved.get(LANGUAGE_PREFERENCE)?.value) ??
    (await readPublicIdentity(2000)).identity.defaultLanguage ?? requestLanguage();
});
