export type NewsResponse="emergency"|"urgent"|"ward"|"routine";
export type TriageNews={total:number;band:"low"|"low-medium"|"medium"|"high";extreme:boolean;response:NewsResponse;points:Record<string,number>};
export function newsPointsOf(code:string,value:unknown):number;
export function triageNews(readings:{code:string;value:unknown}[]|null|undefined):TriageNews|null;
export const NEWS_RESPONSE:Readonly<Record<NewsResponse,{en:string;fr:string}>>;
