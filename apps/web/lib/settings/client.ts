export type Code = { code: string; label?: string; en?: string; fr?: string; active?: boolean };
export type Setting = { key: string; value: unknown; codes?: Code[] };
export type SettingsView = { settings: Setting[]; codes?: Code[] };
export function parseCodes(raw: unknown): Code[] { return Array.isArray(raw) ? raw : []; }
export function showCodes(codes: Code[]) { return (codes || []).map(c => c.code).join(", "); }
export async function readSettings(_key?: string): Promise<SettingsView> { return { settings: [], codes: [] }; }
export async function saveSetting(_key: string, _value: unknown) { return { ok: false, status: 503 }; }
