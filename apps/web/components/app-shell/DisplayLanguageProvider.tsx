"use client";
/** Gives every page the language the server chose, so the first drawing is already in English or French. */

import type {ReactNode} from "react";
import type {DisplayLanguage} from "../../lib/app-shell/display-language";
import {InitialShellLanguage} from "../../lib/app-shell/lang-sync";

export function DisplayLanguageProvider({language, children}: {language: DisplayLanguage; children: ReactNode}) {
  return <InitialShellLanguage.Provider value={language}>{children}</InitialShellLanguage.Provider>;
}
