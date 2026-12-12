export type NewsResponse="emergency"|"urgent"|"ward"|"routine";
export type TriageNews={total:number;band:"low"|"low-medium"|"medium"|"high";extreme:boolean;response:NewsResponse;points:Record<string,number>};
export function newsPointsOf(code:string,value:unknown):number;
export function triageNews(readings:{code:string;value:unknown;takenAt?:string|null}[]|null|undefined):TriageNews|null;
export const NEWS_RESPONSE:Readonly<Record<NewsResponse,{en:string;fr:string}>>;
/** The sign a code belongs to: room-air and on-oxygen saturation are one sign ("SPO2"). */
export function newsSign(code:string):string;
