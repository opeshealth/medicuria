/**
 * Drawing 15 Settings page: the identity deployable (staff-signin, V434) through the same-origin proxy /api/identity-and-access/workforce/.
 * Read the values in force, the change waiting for a second person and the recent changes; propose a change with a reason; approve or refuse.
 * The person and facility come from the verified session on the server; the service checks authority and the second person.
 */
import {call as access} from "../client";
import {uuidV4} from "../../uuid";

const BASE="/api/identity-and-access/workforce/";
/** One change as the service returns it: by drawing key, the value before and after. */
export type SettingsChange={proposalId:string;proposedBy:string;changes:Record<string,{from:string;to:string}>;reason:string;proposedAt:string;
 decidedBy?:string;approved?:boolean;note?:string|null;decidedAt?:string};
export type SettingsRead={values:Record<string,string>;secondPersonRequired:boolean;pending:SettingsChange|null;log:SettingsChange[];logTotal:number};
export type SettingsAnswer={ok:true;status:string}|{ok:false;code:string};

/** One command id per intent, kept until a success or a definite refusal, so a retry after a lost answer makes no second change. */
const intents=new Map<string,string>();
async function send(intent:string,path:string,body:Record<string,unknown>):Promise<SettingsAnswer>{
 let cmd=intents.get(intent);if(!cmd){cmd=uuidV4();intents.set(intent,cmd);}
 const r=await access<{status:string}>("POST",path,{body:{...body,commandId:cmd},base:BASE});
 if(r.ok||(r.status>0&&r.status<500))intents.delete(intent);
 return r.ok?{ok:true,status:r.data.status}:{ok:false,code:r.code};
}

export async function readSettings():Promise<{ok:true;data:SettingsRead}|{ok:false;status:number;code:string}>{
 const r=await access<SettingsRead>("GET","settings",{base:BASE});
 return r.ok?{ok:true,data:r.data}:{ok:false,status:r.status,code:r.code};
}
export const proposeSettings=(values:Record<string,string>,reason:string)=>
 send("propose|"+JSON.stringify(values)+"|"+reason,"settings/proposals",{values,reason});
export const decideSettings=(proposalId:string,approve:boolean,note?:string)=>
 send("decide|"+proposalId+"|"+approve,"settings-proposals/"+proposalId+"/decision",{approve,note:note||undefined});
