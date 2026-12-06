export type DefinitionRequest = { id: string; status: string };
export class DefinitionRequests {
  private map = new Map<string, DefinitionRequest>();
  get(id: string) { return this.map.get(id); }
  set(id: string, req: DefinitionRequest) { this.map.set(id, req); }
}
export function editorValueKey(item: any) { return String(item?.id || item?.code || "new"); }
export function isStoredDefinition(v: any) { return Boolean(v && typeof v === "object" && "sections" in v); }
export function isTemplateItem(v: any) { return Boolean(v && typeof v === "object"); }
export function languageLinesComplete(en?: string, fr?: string) { return Boolean(en?.trim() && fr?.trim()); }
