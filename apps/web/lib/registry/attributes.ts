export type AttributeKind = "IDENTIFICATION" | "CONTACT" | "ADDRESS" | "PROGRAMME";
export type GovernedCode = { code: string; en: string; fr: string; active?: boolean };
export type AttributeItem = { id?: string; kind: AttributeKind; code: string; value: string };
export type AttributeForm = { kind: AttributeKind; code: string; value: string };
export const ATTRIBUTE_KINDS: AttributeKind[] = ["IDENTIFICATION", "CONTACT", "ADDRESS", "PROGRAMME"];
export const EMPTY_FORM: AttributeForm = { kind: "IDENTIFICATION", code: "", value: "" };
export function activeCodes(codes: GovernedCode[]) { return (codes || []).filter(c => c.active !== false); }
export function attributeBody(form: AttributeForm) { return { ...form }; }
export function describe(item: AttributeItem) { return item.code + ": " + item.value; }
export function searchBody(form: Partial<AttributeForm>) { return { ...form }; }
