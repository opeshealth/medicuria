const KEY = "medicuria.specialty.episode.v1";
export function handOffEpisode(id: string) { try { sessionStorage.setItem(KEY, id); } catch {} }
export function takeEpisode(): string | null { try { const v = sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY); return v; } catch { return null; } }
