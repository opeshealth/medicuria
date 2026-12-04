export function pageQuery(url:string):string|null;
export function validSignaturePage(body:unknown):boolean;
export function readNoteSignatureWorklist(request:Request,options?:Record<string,unknown>):Promise<Response>;
