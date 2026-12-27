// Which modules the hospital has switched off, for the web server.
// Types only: the code and the reasons are in modules-off.mjs; a change there is made here too.
export type ModulesOff={readonly version:number|null;readonly off:readonly string[]};
export type ModulesOffState={known:ModulesOff;fresh:number;usable:number;silent:boolean;asking:{answer:Promise<void>|null}|null;told:number};
export type ModulesOffOptions={env?:Record<string,string|undefined>;fetcher?:typeof fetch;now?:()=>number;wait?:number;log?:(line:string)=>void;state?:ModulesOffState};
export function newMemory():ModulesOffState;
export function modulesOff(options?:ModulesOffOptions):Promise<ModulesOff>;
export function modulesSwitched(listVersion:unknown,options?:ModulesOffOptions):Promise<ModulesOff>;
export function modulesVersion(options?:ModulesOffOptions):Promise<number|null>;
export function serviceTouched(service:string,off:readonly string[]):boolean;
export {modulesOfPage,switchedOffModule} from "./app-shell/module-pages.mjs";
