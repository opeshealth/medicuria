// Shows a stored document page with no script and no network.
// Types only: the code and the reasons are in stored-view.mjs; a change there is made here too.
export type ViewDeps={bearer:()=>Promise<{ok:true;token:string}|{ok:false;status:number;error:string}>;apiOrigin:string;fetch:typeof fetch};
export const VIEWS:Record<string,{ref:RegExp;policy:string}>;
export function viewHeaders(view:string):Record<string,string>;
export function storedView(request:Request,params:{itemId:string;view:string;ref:string},deps:ViewDeps):Promise<Response>;
