/**
 * Reading and writing in the identity services, for the people and access registers: the screens service (accounts, privileges, sessions, emergency
 * access), the grant-admin service (requests, grants, profiles) and the sign-in service (account changes, role definitions, blocked devices).
 */
import {call as access,SCREENS} from "../../client";
import {call as audit} from "../../../audit/client";
import type {LogLine} from "../model.ts";
import {stateWord as word} from "../../../../components/reliability/state-words";
import {uuidV4} from "../../../uuid";
import {listOf,refusal,s,when,type ReadResult,type Plain,type ActResult,type R,type Ctx} from "./shared";

export const screensList=async(path:string):Promise<ReadResult>=>listOf(await access<unknown>("GET",path,{base:SCREENS}) as Plain);
export const grantList=async(path:string):Promise<ReadResult>=>listOf(await access<unknown>("GET",path) as Plain);
export const post=async(path:string,body:unknown,base?:string):Promise<ActResult>=>{
 const r=await access<unknown>("POST",path,{body,base});
 return r.ok?{ok:true}:refusal(r);
};
export const history=(audit:R[],ref:unknown,ctx:Ctx):LogLine[]=>audit.filter(a=>s(a.subject_ref)===s(ref)).sort((a,
  b)=>s(a.occurred_at).localeCompare(s(b.occurred_at)))
 .map(a=>({at:when(a.occurred_at,ctx.lang),by:ctx.who(a.actor_id),what:word(ctx.lang,a.kind)}));
export const withAudit=async(path:string):Promise<ReadResult>=>{
 const [list,log]=await Promise.all([screensList(path),screensList("audit")]);
 if(!list.ok)return list;
 const entries=log.ok?log.items as R[]:[];
 return {ok:true,items:list.items.map(x=>({...(x as R),_audit:entries}))};
};

/* Drawing 15 account and role lifecycle: the identity deployable (staff-signin) through /api/identity-and-access/workforce. */
const WORKFORCE="/api/identity-and-access/workforce/";
const wfIntents=new Map<string,string>();
export const wfPost=async(intent:string,path:string,body:R):Promise<ActResult>=>{
 let cmd=wfIntents.get(intent);if(!cmd){cmd=uuidV4();wfIntents.set(intent,cmd);}
 const r=await access<unknown>("POST",path,{body:{...body,commandId:cmd},base:WORKFORCE});
 if(r.ok||(r.status>0&&r.status<500&&r.status!==401))wfIntents.delete(intent);
 return r.ok?{ok:true}:refusal(r);
};
/** A list of the sign-in service; an older service that does not have it yet gives null, and the page works as before. */
export const workforceList=async(path:string,key:string):Promise<R[]|null>=>{
 const r=await access<Record<string,unknown>>("GET",path,{base:WORKFORCE}),x=r.ok?r.data[key]:null;return Array.isArray(x)?x as R[]:null;};
type Lifecycle={roles:R[];accountChanges:R[]};
export const lifecycle=async():Promise<Lifecycle|null>=>{const r=await access<Lifecycle>("GET","lifecycle",{base:WORKFORCE});return r.ok?r.data:null;};

/** The service's role code for a drawn job or role name: lower case, words joined by _. */
export const roleCode=(v:unknown)=>s(v).split("|")[0].trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,
 "_").replace(/^_+|_+$/g,"").slice(0,63);
