// Removes set-up markers from stored names before staff read them.
// Types only: the code and the reasons are in plain-label.mjs; a change there is made here too.
export function plainLabel(text: string): string;
export function plainLabNames<T>(value:T):T;
export function plainFields<T>(value: T, fields: readonly string[]): T;
export const CONTENT_FIELDS: readonly string[];
export const BILLING_FIELDS: readonly string[];
export const LAB_FIELDS: readonly string[];
