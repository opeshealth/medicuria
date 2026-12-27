/**
 * The display language (English or French) of every screen, shared by all components of the page.
 * Order of choice: the language in the address, the person's own choice, the hospital's default, the browser. All screens read it here,
 * so the page never shows two languages at once.
 */
"use client";

import {createContext, useContext, useEffect, useSyncExternalStore} from "react";
import {browserLanguage, displayLanguage, HOSPITAL_LANGUAGE, LANGUAGE_PREFERENCE, queryLanguage, type DisplayLanguage} from "./display-language.ts";

export const SHELL_LANG_EVENT = "synq-lang-change";
export const InitialShellLanguage = createContext<DisplayLanguage | null>(null);
let inPageChoice: DisplayLanguage | null = null;
/** Default language of the hospital (M29 facility profile). A person's own choice always comes first. */
let facilityLanguage: DisplayLanguage | null = null;
const FACILITY_LANG_EVENT = "synq-facility-lang";
export function setFacilityLanguage(language: unknown) {
  const next = displayLanguage(language);
  if (!next || next === facilityLanguage) return;
  facilityLanguage = next;
  // The server makes part of every page: without this it wrote those parts in the browser's language and the page showed two languages.
  try {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = HOSPITAL_LANGUAGE + "=" + next + "; Path=/; Max-Age=31536000; SameSite=Lax" + secure;
  } catch { /* A blocked cookie: the server follows the browser's language, as before. */ }
  window.dispatchEvent(new CustomEvent(FACILITY_LANG_EVENT, {detail: next}));
}

function cookieLanguage(): DisplayLanguage | null {
  try {
    const prefix = LANGUAGE_PREFERENCE + "=";
    const item = document.cookie.split(";").map(value => value.trim()).find(value => value.startsWith(prefix));
    return displayLanguage(item?.slice(prefix.length));
  } catch {
    return null;
  }
}

/** A page shown inside a frame of another page (Reception's "Patient phone" shows the patient's page, in the patient's language). Its language is
 * its own: it never becomes the choice of the person whose screen holds the frame. */
function framed(): boolean {
  try { return window.self !== window.top; } catch { return true; }
}

function saveCookie(language: DisplayLanguage) {
  try {
    if (framed()) return;
    if (cookieLanguage() === language) return;
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = LANGUAGE_PREFERENCE + "=" + language + "; Path=/; Max-Age=31536000; SameSite=Lax" + secure;
  } catch { /* A blocked cookie still permits an in-page language change. */ }
}

/** L-08: an explicit ?lang=en|fr in the address sets the language of that view (as the server already rendered it, see proxy.ts), and is kept
 * as the preference cookie, as the sign-in page does. Each address is read once, so a later in-page EN/FR switch still wins on the same
 * address, while a new address carrying ?lang (also after a client-side navigation) is honoured again. */
let checkedSearch: string | null = null;
function addressLanguage(): DisplayLanguage | null {
  let search: string;
  try { search = window.location.search; } catch { return null; }
  if (search === checkedSearch) return null;
  checkedSearch = search;
  return queryLanguage(new URLSearchParams(search));
}

export function readShellLang(): DisplayLanguage | null {
  const fromAddress = addressLanguage();
  if (fromAddress) { inPageChoice = fromAddress; saveCookie(fromAddress); return fromAddress; }
  if (inPageChoice) return inPageChoice;
  const fromCookie = cookieLanguage();
  if (fromCookie) return fromCookie;
  try { return displayLanguage(window.localStorage.getItem(LANGUAGE_PREFERENCE)); }
  catch { return null; }
}

export function setShellLang(language: DisplayLanguage) {
  if (!displayLanguage(language)) return;
  inPageChoice = language;
  saveCookie(language);
  if (!framed()) try { window.localStorage.setItem(LANGUAGE_PREFERENCE, language); } catch { /* Storage is optional. */ }
  document.documentElement.lang = language;
  window.dispatchEvent(new CustomEvent(SHELL_LANG_EVENT, {detail: language}));
}

function subscribeLanguage(notify: (language: DisplayLanguage) => void) {
  const changed = (event: Event) => {
    const next = displayLanguage((event as CustomEvent<unknown>).detail);
    if (next) { inPageChoice = next; notify(next); }
  };
  const otherTab = (event: StorageEvent) => {
    if (event.key !== LANGUAGE_PREFERENCE) return;
    const next = displayLanguage(event.newValue);
    if (next) { inPageChoice = next; saveCookie(next); notify(next); }
  };
  const hospital = () => { if (facilityLanguage && !readShellLang()) notify(facilityLanguage); };
  window.addEventListener(FACILITY_LANG_EVENT, hospital);
  window.addEventListener(SHELL_LANG_EVENT, changed);
  window.addEventListener("storage", otherTab);
  return () => {
    window.removeEventListener(FACILITY_LANG_EVENT, hospital);
    window.removeEventListener(SHELL_LANG_EVENT, changed);
    window.removeEventListener("storage", otherTab);
  };
}

export function useShellLangSync(set: (next: DisplayLanguage) => void) {
  useEffect(() => {
    const saved = readShellLang();
    if (saved) {
      saveCookie(saved); // Carry older, browser-storage-only choices into the next server render.
      set(saved);
    }
    return subscribeLanguage(set);
  }, [set]);
}

/** Server and first browser render share the same preference. Subsequent changes keep the mounted form. */
export function useShellLanguage(explicit?: DisplayLanguage) {
  const initial = useContext(InitialShellLanguage);
  const language = useSyncExternalStore(
    subscribeLanguage,
    () => readShellLang() ?? explicit ?? facilityLanguage ?? initial ?? browserLanguage(navigator.language),
    () => explicit ?? initial ?? "en"
  );
  useEffect(() => {
    const saved = readShellLang();
    if (saved) saveCookie(saved);
    document.documentElement.lang = language;
  }, [language]);
  return [language, setShellLang] as const;
}
