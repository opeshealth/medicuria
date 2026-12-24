// The NEWS2 early-warning score from the triage readings. A guide: the clinician decides.
// Types only: the code and the reasons are in triage-news.mjs; a change there is made here too.
export type NewsResponse="emergency"|"urgent"|"ward"|"routine";
export type TriageNews={total:number;band:"low"|"low-medium"|"medium"|"high";extreme:boolean;response:NewsResponse;points:Record<string,number>};
export function newsPointsOf(code:string,value:unknown):number;
export function triageNews(readings:{code:string;value:unknown;takenAt?:string|null}[]|null|undefined,who?:NewsPatient|null):TriageNews|null;
/** What decides whether NEWS2 may be used: it is not for under-16s or pregnancy. */
export type NewsPatient={age?:number|null;pregnant?:boolean};
export const NEWS_FROM_AGE:number;
export type PregnancyAnswer=""|"yes"|"no"|"unknown";
export function pregnancyAsked(who?:{sex?:string|null;age?:number|null}|null):boolean;
export function pregnancyInNote(note:string|null|undefined):PregnancyAnswer;
export function noteWithPregnancy(note:string,answer:PregnancyAnswer,lang:"en"|"fr"):string;
export function newsApplies(who?:NewsPatient|null):boolean;
export const NEWS_NOT_FOR:Readonly<{en:string;fr:string}>;
export const NEWS_RESPONSE:Readonly<Record<NewsResponse,{en:string;fr:string}>>;
/** The sign a code belongs to: room-air and on-oxygen saturation are one sign ("SPO2"). */
export function newsSign(code:string):string;
