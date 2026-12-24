// Connects the shared sign-in and patient lookup routes to the runtime the server installs at start.
// Types only: the code and the reasons are in ops001-runtime-bridge.mjs; a change there is made here too.
export type Ops001Operation="login"|"callback"|"logout"|"patient-lookup"|"facility";
export function ops001ServerAction(action:Ops001Operation,request:Request):Promise<Response>;
export function ops001PublicStatusResponse():Response;
export function ops001RuntimeStatus():Readonly<{ready:boolean}>;
export function installOps001VerifiedRuntime(runtime:unknown,env:Record<string,string>,options?:{
 fetcher?:typeof fetch;now?:()=>number;
}):Readonly<{ready:boolean}>;
