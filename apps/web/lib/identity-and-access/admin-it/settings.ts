/**
 * Drawing 15 Settings page: the identity deployable (staff-signin, V434) through the same-origin proxy /api/identity-and-access/workforce/.
 * Read the values in force, the change waiting for a second person and the recent changes; propose a change with a reason; approve or refuse.
 * The person and facility come from the verified session on the server; the service checks authority and the second person.
 */
import {call as access} from "../client";
import {uuidV4} from "../../uuid";
import {mayRead} from "../../app-shell/viewer-access";
import {readSettings as readModule,saveSetting,type SettingsView} from "../../settings/client";
import {MODULE_ROWS,shownValue,storedValue} from "./module-rows.mjs";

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
 if(r.ok||(r.status>0&&r.status<500&&r.status!==401))intents.delete(intent);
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

/** A row whose value belongs to another service: the value as the page shows it, and what is needed to change it there. */
export type ModuleRow={value:string;canEdit:boolean;min:number;max:number;version:number};
/** The rows this person may read and whose service answered; a row that is missing here is shown as "—". */
export async function readModuleRows():Promise<Record<string,ModuleRow>>{
 const bases=[...new Set(Object.values(MODULE_ROWS).filter(x=>mayRead(x.read)).map(x=>x.base))];
 const views=new Map<string,SettingsView>();
 await Promise.all(bases.map(async b=>{const r=await readModule(b);if(r.ok)views.set(b,r.view);}));
 const out:Record<string,ModuleRow>={};
 for(const [k,x] of Object.entries(MODULE_ROWS)){
  const view=views.get(x.base),s=view?.settings.find(y=>y.key===x.key);
  if(view&&s&&typeof s.value==="number")out[k]={value:shownValue(k,s.value),canEdit:view.canEdit,min:s.min,max:s.max,version:s.version};
 }
 return out;
}
/** Changes one such value in its own service, with the reason. It applies at once: that service keeps the history and asks for no second person. */
export async function saveModuleRow(k:string,row:ModuleRow,typed:string,reason:string):Promise<{ok:true}|{ok:false;code:string}>{
 const x=MODULE_ROWS[k],value=storedValue(k,typed);
 if(value===null||value<row.min||value>row.max)return {ok:false,code:"invalid_value"};
 const intent=["module",k,value,row.version,reason].join("|");
 let cmd=intents.get(intent);if(!cmd){cmd=uuidV4();intents.set(intent,cmd);}
 const r=await saveSetting(x.base,x.key,value,row.version,reason,cmd);
 if(r.ok||(r.status>0&&r.status<500&&r.status!==401))intents.delete(intent);
 return r.ok?{ok:true}:{ok:false,code:r.code==="stale_version"?"stale_version":r.status===403?"forbidden":r.code};
}
