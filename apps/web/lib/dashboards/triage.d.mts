// The triage station's home page. The order of the queue is the server's.
// Types only: the code and the reasons are in triage.mjs; a change there is made here too.
export type Lang="en"|"fr";
export type Phase="loading"|"ready"|"empty"|"denied"|"login"|"off"|"unavailable";
export type SourceKey="queue"|"reassess"|"holds"|"handovers";
export type QueueRow={caseId:string;patientId:string;stage:string;arrivedAt:string;emergency:boolean;/** Reception sent the patient as an emergency; shown until the first look. */saidEmergency?:boolean;firstLook:"EMERGENCY"|"NO_EMERGENCY_SIGNS"|null;paymentState:string|null;paymentCheckedAt:string|null;/** Billing's present answer; absent when it was not asked. */paymentCleared?:boolean;safetyHold:boolean;paused:boolean;manualEscalation:boolean;assigned:boolean;stationSet:boolean;priorityCode:string|null;consultationPoint:string|null;/** The place in the doctor's queue; absent when the list does not carry it. */ticket?:"withDoctor"|"waiting";/** What the patient came for, one line. */concern?:string|null;arrivalChannel?:"WALK_IN"|"AMBULANCE"|"APPOINTMENT"|"REFERRAL"|"TRANSFER"|"PRIVATE_VEHICLE"|"POLICE"|"OTHER"|null};
export type Read={phase:Phase;rows?:QueueRow[];more?:boolean;
 /** Patients left out because the consent check gave no answer. */unanswered?:number;
 /** Set when the last refresh failed and these are the rows of the read before it. */failed?:Phase;
 /** Set while later views of the department list are still being read. */waiting?:boolean};
export function attentionStates(loaded:Partial<Record<SourceKey,Read>>):("ok"|"loading"|"unread")[];
export function mergeDepartment(first:Read,later:readonly (Read|undefined)[]):Read;
export type Figure={key:string;screen:string;count?:number;more?:boolean;phase?:Phase};
export type RefreshState={lastOk:number|null;misses:number};

export const TRIAGE_AREAS:readonly string[];
export function isTriageArea(area?:string):boolean;
export function validId(v:unknown):v is string;
export const SCREENS:Readonly<{queue:string;intake:string;assess:string;reassess:string;handover:string}>;
export function screenRoute(id:string):string;
export const SOURCES:Readonly<Record<SourceKey,{module:string;url:string;screen:string}>>;
export const SOURCE_KEYS:readonly SourceKey[];
export const REFRESH_MS:number;
export const STALE_AFTER_MISSES:number;
export const PANEL_ROWS:number;
export const QUEUE_ROWS:number;
export function mayRead(statuses:Record<string,string|undefined>|undefined,key:SourceKey):boolean;
export const STAGES:readonly string[];
export function parseQueue(body:unknown):QueueRow[]|null;
export function readPhase(status:number,body:unknown):Read;
export function hasRows(s:Read|undefined):boolean;
export function emergencyWaiting(rows:QueueRow[]|undefined):QueueRow[];
export function urgentFigures(loaded:Partial<Record<SourceKey,Read>>):Figure[];
export function urgentView(figures:Figure[]):{shown:Figure[];allLocked:boolean;hot:boolean};
export function stageCounts(read:Read|undefined):{stage:string;count:number;more:boolean}[]|null;
export const QUICK_ACTIONS:readonly {key:string;screen:string}[];
export function quickActions(statuses:Record<string,string|undefined>|undefined):{key:string;screen:string}[];
export function waitMinutes(iso:string|null|undefined,now?:Date):number|null;
export function durationText(minutes:number|null|undefined,lang:Lang):string;
export function queueLabel(index:number,lang:Lang):string;
export function readinessKey(row:QueueRow):string;
export function afterRefresh(prev:RefreshState|undefined,results:Partial<Record<SourceKey,Read>>|undefined,opts?:{online?:boolean;now?:number}):RefreshState;
export function isStale(state:RefreshState|undefined):boolean;
export function serviceLines(loaded:Partial<Record<SourceKey,Read>>|undefined):{key:SourceKey;phase:Phase}[];
export function caseRoute(caseId:string,patientId:string):string;
export function failedReads(loaded:Partial<Record<SourceKey,Read>>|undefined):SourceKey[];
export const TRIAGE_TEXT:{en:Record<string,string>;fr:Record<string,string>};
/** reassessMinutes: when the policy asks to assess the patient again; null when it gives no time. */
export type AcuityLabel={code:string;rank:number;en:string;fr:string;reassessMinutes?:number|null};
export type EdSegment={key:string;label:string;value:number;tone:"info"|"warning"};
export type EdRow=QueueRow&{priorityName:string|null};
export type EdBoard={total:number;more:boolean;segments:EdSegment[];longestWaitMinutes:number|null;unnamed:boolean;next:EdRow[]};
export const ED_ROWS:number;
export function queueRowTone(row:QueueRow):"urgent"|"warning"|undefined;
export function parseAcuityLabels(body:unknown):AcuityLabel[]|null;
export function priorityBars(rows:readonly {priorityCode:string|null}[]|undefined,labels:readonly {code:string}[]|null|undefined,nameOf:(code:string)=>string|null,unranked:string):[string,number][];
/** The same bars counted from signed triages only; everybody else is "not triaged". */
export function signedPriorityBars(rows:readonly {priorityCode:string|null;stage:string}[]|undefined,labels:readonly {code:string}[]|null|undefined,nameOf:(code:string)=>string|null,unranked:string,everyLevel?:boolean):[string,number][];
export function edBoard(read:Read|undefined,opts?:{labels?:AcuityLabel[]|null;lang?:Lang;now?:Date;unrankedLabel?:string}):EdBoard|null;
