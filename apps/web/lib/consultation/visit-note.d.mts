// The doctor's visit note that is saved while it is typed.
// Types only: the code and the reasons are in visit-note.mjs; a change there is made here too.
export type NoteField="title"|"history"|"examination"|"assessment"|"plan";
export type NoteFields=Record<NoteField,string>;
export const NOTE_FIELDS:readonly NoteField[];
export const NOTE_LIMITS:Record<NoteField,number>;
export type VisitNoteState={
 /** loading: being read; ready: nothing written; dirty: not sent yet; saving; saved: confirmed; failed; conflict: changed elsewhere; signed. */
 phase:"loading"|"ready"|"dirty"|"saving"|"saved"|"failed"|"conflict"|"signed";
 fields:NoteFields;confidential:boolean;noteId:string|null;created:boolean;dirty:boolean;signing:boolean;
 refusal:{kind:"refused"|"unknown";status:number;code:string}|null;secondReview:boolean;savedAt:number|null;
};
export type NoteAnswer={status:number;body:unknown};
export type VisitNoteIo={
 read:(path:string)=>Promise<NoteAnswer>;
 send:(body:{commandId:string;expectedRevision:number;operation:string;inputs:Record<string,string>})=>Promise<NoteAnswer>;
 staff:()=>string|null;newId:()=>string;later:(fn:()=>void,ms:number)=>()=>void;now?:()=>number;
};
export type VisitNote={
 get:()=>VisitNoteState;subscribe:(l:()=>void)=>()=>void;open:()=>Promise<boolean>;
 set:(change:Partial<NoteFields>&{confidential?:boolean},options?:{save?:boolean})=>void;
 flush:()=>Promise<boolean>;resolve:(which:"mine"|"stored")=>Promise<boolean>;sign:()=>Promise<boolean>;another:()=>void;leave:()=>void;close:()=>void;
};
export function kept(text:unknown):string;
export function noteChanges(x:{noteId:string|null;created:boolean;fields:NoteFields;base:NoteFields;confidential:boolean;baseConfidential:boolean}):{operation:string;inputs:Record<string,string>;key:string}[];
export function createVisitNote(io:VisitNoteIo,options?:{delay?:number;retry?:number}):VisitNote;
