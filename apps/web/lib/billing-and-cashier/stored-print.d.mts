export function printDocumentSrc(documentId:string):string;
export function storedPrint(request:Request,params:{documentId:string},deps:{apiOrigin:string;fetch:typeof fetch;bearer:()=>Promise<{ok:true;token:string}|{ok:false;status:number;error:string}>}):Promise<Response>;
