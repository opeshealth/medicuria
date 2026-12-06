export type Locale = "en" | "fr";
export type Label = { en: string; fr: string };
export type Choice = { value: string; label: Label };
export type Field = { key: string; type: string; label: Label; choices?: Choice[]; required?: boolean };
export type Node = { id: string; label: Label; fields?: Field[] };
export type Answer = string | number | boolean | null;
export const VALUE_STATES = ["PRESENT","ABSENT","UNKNOWN","NOT_APPLICABLE"] as const;
export function permittedChoice(field: Field, value: string) { return !field.choices || field.choices.some(c => c.value === value); }
