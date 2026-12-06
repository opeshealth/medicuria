export type Locale = "en" | "fr";
export type FieldType = "text" | "textarea" | "number" | "date" | "select" | "checkbox";
export type PreviewMode = "desktop" | "tablet" | "print";
export type TemplateField = { key: string; type: FieldType; labelEn: string; labelFr: string; required?: boolean; options?: string[] };
export type Section = { id: string; titleEn: string; titleFr: string; fields: TemplateField[] };
export type Definition = { code: string; titleEn: string; titleFr: string; sections: Section[] };
export type StoredDefinition = Definition & { id?: string; version?: number; status?: string };
export type Item = StoredDefinition;
export type Strings = Record<string, string>;
export const FIELD_TYPES: FieldType[] = ["text", "textarea", "number", "date", "select", "checkbox"];
export const PREVIEW_MODES: PreviewMode[] = ["desktop", "tablet", "print"];
export const STRINGS: Record<Locale, Strings> = { en: { title: "Template designer" }, fr: { title: "Concepteur de modèles" } };
export function blankField(): TemplateField { return { key: "", type: "text", labelEn: "", labelFr: "" }; }
export function blankSection(): Section { return { id: "sec-1", titleEn: "Section", titleFr: "Section", fields: [] }; }
export function blankDefinition(): Definition { return { code: "", titleEn: "", titleFr: "", sections: [blankSection()] }; }
export function normalise(def: Definition): Definition { return def; }
export function linesOf(v?: string[]) { return (v || []).join("\n"); }
export function optionLines(v?: string[]) { return (v || []).join("\n"); }
export function parseLines(v: string) { return (v || "").split(/\r?\n/).map(s => s.trim()).filter(Boolean); }
export function parseOptions(v: string) { return parseLines(v); }
export function problems(_def: Definition): string[] { return []; }
export function accessibilityChecks(_def: Definition): string[] { return []; }
export function canApprove(_item?: Item) { return false; }
export function nextAction(_item?: Item) { return null; }
export function previewWidth(mode: PreviewMode) { return mode === "tablet" ? 768 : mode === "print" ? 794 : 1120; }
