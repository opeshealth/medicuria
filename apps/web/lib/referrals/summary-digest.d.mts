// Fingerprints of the signed notes attached to a referral.
// Types only: the code and the reasons are in summary-digest.mjs; a change there is made here too.
export type NoteRead=(patientId:string,encounterId:string,noteId:string)=>Promise<{status:number;body:unknown}>;
export type Resolved={body:Record<string,unknown>;error?:undefined;status?:undefined}|{error:string;status:number;body?:undefined};
export const DOCUMENT_KINDS:string[];
export function noteDigest(note:Record<string,unknown>):string;
export function digestFor(readNote:NoteRead,patientId:string,encounterId:string,noteId:string):Promise<{sha256:string;error?:undefined}|{error:string;status:number}>;
export function resolveCreate(body:unknown,readNote:NoteRead):Promise<Resolved>;
export function resolveClose(body:unknown,readNote:NoteRead):Promise<Resolved>;
