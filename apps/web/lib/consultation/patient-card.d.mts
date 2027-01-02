// The patient card at the top of the consultation: number, initials, phone, blood group, waiting time.
// Types only: the code and the reasons are in patient-card.mjs; a change there is made here too.
export type BloodGroup={kind:"typed";group:string}|{kind:"none"}|{kind:"beyond"}|{kind:"conflict"};
export const LAB_ROWS:number;
export type QueueVisit={pointEn:string|null;pointFr:string|null;queuedAt:string|null;priorityEn:string|null;priorityFr:string|null;priorityCode:string|null;emergency:boolean;startedBy:string|null};
export function patientQrPayload(patientId:string|null|undefined):string|null;
export function recordNumber(patientId:string|null|undefined):string|null;
export function initials(name:string|null|undefined):string;
export function phoneOf(contacts:{use:string|null;labelEn:string|null;labelFr:string|null;value:string|null}[]|null|undefined):string|null;
export function maskPhone(phone:string|null|undefined):string|null;
export function bloodGroupOf(rows:unknown,patientId:string):BloodGroup|null;
export function sinceText(iso:string|null|undefined,now:number|string,lang:"en"|"fr"):string|null;
export function visitFromQueue(body:unknown,ids?:{entryId?:string|null;patientId?:string|null;encounterId?:string|null}):QueueVisit|null;
