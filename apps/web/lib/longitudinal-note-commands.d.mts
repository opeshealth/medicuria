// The commands that write and sign clinical notes.
// Types only: the code and the reasons are in longitudinal-note-commands.mjs; a change there is made here too.
export const NOTE_COMMANDS:Readonly<Record<string,{in:string[];cap:string[]}>>;
export type NoteCommand={commandId:string;expectedRevision:number;operation:string;inputs:Readonly<Record<string,string>>};
export function parseNoteCommand(value:unknown):NoteCommand|null;
export function writeNoteCommand(request:Request,patientId:string,encounterId:string,options?:{env?:Record<string,string|undefined>;fetcher?:typeof fetch;nowMs?:number}):Promise<Response>;
export const NOTE_SEQUENCE_MAX:number;
export function parseNoteCommandSequence(value:unknown):readonly NoteCommand[]|null;
/** 200: {steps:[{operation,revision,auditDigest,replay}],stopped:null|{step,status,code}}; the steps before `stopped` are saved. */
export function writeNoteCommandSequence(request:Request,patientId:string,encounterId:string,options?:{env?:Record<string,string|undefined>;fetcher?:typeof fetch;nowMs?:number}):Promise<Response>;
