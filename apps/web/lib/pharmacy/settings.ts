export type PharmacySettingKind = "FORMULARY" | "DISPENSE_RULE" | "CONTROLLED";
export const CODE = /^[A-Z0-9_-]{2,32}$/;
export const PHARMACY_SETTING_KINDS: PharmacySettingKind[] = ["FORMULARY", "DISPENSE_RULE", "CONTROLLED"];
export function pharmacySettingBody(input: Record<string, unknown>) { return input; }
