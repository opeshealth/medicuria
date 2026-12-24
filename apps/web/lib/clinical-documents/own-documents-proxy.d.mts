// The clinician's own documents and their document numbers.
// Types only: the code and the reasons are in own-documents-proxy.mjs; a change there is made here too.
export function asksOwnDocuments(url:string):boolean;
export function ownDocumentsQuery(url:string):string|null;
export function validOwnDocuments(body:unknown):boolean;
export function readOwnDocuments(request:Request,options?:Record<string,unknown>):Promise<Response>;
