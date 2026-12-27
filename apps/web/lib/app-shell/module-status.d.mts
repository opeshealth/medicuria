// Whether a module is available, switched off, not set up or not permitted for the signed-in person, for the menu.
// Types only: the code and the reasons are in module-status.mjs; a change there is made here too.
export type ModuleStatus="available"|"off"|"setup"|"role"|"unreachable"|"check"|"signin";
export type RefusalKind="off"|"signin"|"role"|"shift"|"setup"|"unreachable";
export type ExchangeResult={ok:true;permissions:string[]|null}|{ok:false;status?:number;error?:string};
export const STATUS:{readonly AVAILABLE:"available";readonly OFF:"off";readonly SETUP:"setup";readonly ROLE:"role";readonly UNREACHABLE:"unreachable";readonly CHECK:"check";readonly SIGNIN:"signin"};
export function moduleStatus(module:{id:string;gated:boolean;originEnv:string;service:string|null;permissionPrefixes:string[]},env:Record<string,string|undefined>,session:{signedIn:boolean;identityReady:boolean},exchange:Record<string,ExchangeResult|undefined>,switchedOff?:readonly string[]):ModuleStatus;
export function refusalKind(status:number|undefined,code:string|undefined):RefusalKind;
export function isRefusalCode(code:string|undefined):boolean;
export function screenOffered(statuses:Record<string,ModuleStatus|undefined>|undefined,id:string):boolean;
export function featureStatuses(exchange:Record<string,ExchangeResult|undefined>,switchedOff?:readonly string[]):Record<string,ModuleStatus>;
