// Work still open when a stay ends. Types only: the code and the reasons are in stay-work.mjs; a change there is made here too.
export type StayDecision="CANCEL"|"KEEP";
export type StayItem={kind:"lab"|"imaging"|"task"|"theatre"|"blood";id:string;state:string;display?:string;names?:{en:string;fr:string};thisVisit?:boolean;cancellable:boolean;mayCancel:boolean;keptAt?:string|null;version?:number;direct?:boolean};
export type StayWorkRead={items:StayItem[];truncated:boolean;unavailable:{kind:string;reason:string}[]};
export type StayLine=StayItem&{key:string;text:string;why:string|null};
export const BLOOD_OPEN:string[];
export function parseStayWork(body:unknown,patient:string,encounter:string):StayWorkRead|null;
export function theatreLines(body:unknown):StayItem[]|null;
export function bloodLines(body:unknown):StayItem[]|null;
export function stayWork(clinical:StayWorkRead|null,theatre:StayItem[]|null,blood:StayItem[]|null,lang:"en"|"fr"):{lines:StayLine[];gaps:string[];none:boolean};
export function decided(lines:StayLine[],choice:Record<string,StayDecision|undefined>):{kind:string;id:string;decision:StayDecision}[];
export function outcomeText(outcome:string,lang:"en"|"fr"):string;
