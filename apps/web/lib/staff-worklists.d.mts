export function pageQuery(url:string):string|null;
export function validSignaturePage(body:unknown):boolean;
export function readNoteSignatureWorklist(request:Request,options?:Record<string,unknown>):Promise<Response>;
export function validSignedTodayPage(body:unknown):boolean;
export function readNotesSignedToday(request:Request,options?:Record<string,unknown>):Promise<Response>;
export function validConsultationSummary(body:unknown):boolean;
export function readConsultationSummary(request:Request,options?:Record<string,unknown>):Promise<Response>;
