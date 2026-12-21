export function asksOwnDocuments(url:string):boolean;
export function ownDocumentsQuery(url:string):string|null;
export function validOwnDocuments(body:unknown):boolean;
export function readOwnDocuments(request:Request,options?:Record<string,unknown>):Promise<Response>;
