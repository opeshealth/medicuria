export const NOTE_COMMANDS:Readonly<Record<string,{in:string[];cap:string[]}>>;
export type NoteCommand={commandId:string;expectedRevision:number;operation:string;inputs:Readonly<Record<string,string>>};
export function parseNoteCommand(value:unknown):NoteCommand|null;
export function writeNoteCommand(request:Request,patientId:string,encounterId:string,options?:{env?:Record<string,string|undefined>;fetcher?:typeof fetch;nowMs?:number}):Promise<Response>;
