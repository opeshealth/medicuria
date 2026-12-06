export type DuplicateFlag = "NONE" | "POSSIBLE" | "CONFIRMED";
export type Row = Record<string, any>;
export const DUPLICATE_CANDIDATE_ROUTE_CONNECTED = false;
export function canRequestCorrection(_row?: Row) { return true; }
export function duplicatePanelMode(_row?: Row) { return "read-only"; }
export function duplicateFlag(_row?: Row): DuplicateFlag { return "NONE"; }
