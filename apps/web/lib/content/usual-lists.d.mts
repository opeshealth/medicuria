export type UsualKind="units"|"routes"|"frequencies";
export const USUAL_LISTS:Record<UsualKind,[code:string,en:string,fr:string][]>;
export function usualList(systemUri:unknown):UsualKind|null;
export const USUAL_ROUTE_GROUPS:Record<string,string[]>;
export type PublishedCode={code:string;status:string;displayEn:string;displayFr?:string|null;parentCode?:string|null;synonyms?:string[]};
export function usualCsv(kind:UsualKind,published?:PublishedCode[]):string;
export function usualLacking(kind:UsualKind,published:{code:string}[]):string[];
export function publishedCodes(call:typeof import("./client").call,system:{id:string},synonyms?:boolean):Promise<import("./client").Result<PublishedCode[]>>;
export function usualCodeRefs(systems:unknown,published?:Record<string,{code:string;status:string}[]>):{codeRefs:{kind:string;system:string;code:string}[];dependsOn:string[];missing:UsualKind[]};
