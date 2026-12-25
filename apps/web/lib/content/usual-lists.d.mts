export type UsualKind="units"|"routes"|"frequencies";
export const USUAL_LISTS:Record<UsualKind,[code:string,en:string,fr:string][]>;
export function usualList(systemUri:unknown):UsualKind|null;
export function usualCsv(kind:UsualKind):string;
export function usualCodeRefs(systems:unknown):{codeRefs:{kind:string;system:string;code:string}[];dependsOn:string[];missing:UsualKind[]};
