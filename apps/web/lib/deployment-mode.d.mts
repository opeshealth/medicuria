// Types only: the code and the reasons are in deployment-mode.mjs; a change there is made here too.
type Env=Record<string,string|undefined>;
export const TEST_SWITCHES:readonly string[];
export function hospitalMode(env:Env):boolean;
export function startRefusals(env:Env,now?:Date):string[];
export function refuseMixedStart(env:Env,io?:{exit?:(code:number)=>void;log?:(line:string)=>void}):void;
