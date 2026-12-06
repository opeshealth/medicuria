export const PREFERENCE_KEY = "medicuria.ui.preferences.v1";

export function defaultPreferences() {
  return {
    density: "comfortable",
    hourCycle: "24h",
    reducedMotion: false,
    highContrast: false,
    fontSize: "standard",
  };
}

export function decodePreferences(raw) {
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== "object") return defaultPreferences();
    return { ...defaultPreferences(), ...parsed };
  } catch {
    return defaultPreferences();
  }
}

export function encodePreferences(prefs) {
  return JSON.stringify({ ...defaultPreferences(), ...(prefs || {}) });
}

export function formatTime(iso, prefs = defaultPreferences(), lang = "en") {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: prefs?.hourCycle === "12h",
  }).format(d);
}
