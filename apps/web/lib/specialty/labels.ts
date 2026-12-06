export function statusLabel(status?: string | null, _lang?: string) { return status ? String(status).replace(/_/g, " ") : "—"; }
export function refusalText(code?: string | null, lang?: string) { return lang === "fr" ? "Accès refusé (" + (code || "503") + ")" : "Request refused (" + (code || "503") + ")"; }
