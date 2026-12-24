// Worklists of the clinician: notes to sign, notes signed today, consultations.
// Types only: the code and the reasons are in staff-worklists.mjs; a change there is made here too.
export function pageQuery(url:string):string|null;
export function validSignaturePage(body:unknown):boolean;
export function readNoteSignatureWorklist(request:Request,options?:Record<string,unknown>):Promise<Response>;
export function validSignedTodayPage(body:unknown):boolean;
export function readNotesSignedToday(request:Request,options?:Record<string,unknown>):Promise<Response>;
export function validConsultationSummary(body:unknown):boolean;
export function readConsultationSummary(request:Request,options?:Record<string,unknown>):Promise<Response>;
export function validConsultationProgress(body:unknown):boolean;
export function readConsultationProgress(request:Request,options?:Record<string,unknown>):Promise<Response>;
export function validConsultationHistory(body:unknown):boolean;
export function readConsultationHistory(request:Request,options?:Record<string,unknown>):Promise<Response>;
