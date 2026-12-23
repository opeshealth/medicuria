"use client";
/** Keeps the sign-in page in the language this browser used last, unless the address names one. */

import {useLayoutEffect} from "react";
import {readShellLang, setShellLang} from "../../lib/app-shell/lang-sync";

type Language = "en" | "fr";

export function LoginLanguagePreference({language, explicit}: {language: Language; explicit: boolean}) {
  useLayoutEffect(() => {
    if (explicit) {
      setShellLang(language);
      return;
    }

    const saved = readShellLang();
    if (saved && saved !== language) {
      const url = new URL(window.location.href);
      url.searchParams.set("lang", saved);
      window.location.replace(url.href);
      return;
    }
    document.documentElement.lang = language;
  }, [language, explicit]);
  return null;
}
