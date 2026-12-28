/**
 * Writing in the operations service, for the registers of templates, messages and hospital structure and for the recorded steps. A step keeps one
 * command id until the service answers, so trying again after a lost reply makes no duplicate.
 */
import type {Row} from "../model.ts";
import {uuidV4} from "../../../uuid";
import {call as operations,OperationsError} from "../../../facility-configuration/api";
import {row,versions,fromThrown,type ActResult,type R,type Kind} from "./shared";

const opsIntents=new Map<string,string>();
export const opsTransition=async(module:string,row:Row,action:string,fields:Record<string,unknown>={}):Promise<ActResult>=>{
 const intent=module+"|"+row.key+"|"+action;let cmd=opsIntents.get(intent);if(!cmd){cmd=uuidV4();opsIntents.set(intent,cmd);}
 try{const now=await operations<{version?:unknown}>(module+"/items/"+row.key+"/transitions",
   {method:"POST",body:{action,expectedVersion:versions.get("o:"+row.key)??0,commandId:cmd,fields}});opsIntents.delete(intent);
  // A second step may follow at once (check, then put in force), so it must name the version this one made.
  versions.set("o:"+row.key,typeof now?.version==="number"?now.version:(versions.get("o:"+row.key)??0)+1);return {ok:true};}
 catch(e){if(e instanceof OperationsError&&e.status>0&&e.status<500&&e.status!==401)opsIntents.delete(intent);
  return {ok:false,code:e instanceof OperationsError?e.message:"unavailable"};}
};
export const opsPost=async(path:string,body:unknown):Promise<ActResult>=>{
 try{await operations(path,{method:"POST",body});return {ok:true};}catch(e){return {ok:false,code:e instanceof OperationsError?e.message:"unavailable"};}};
export const opsCreate=async(module:string,recordType:string,fields:R,intentKey:string):Promise<ActResult>=>{
 const intent=module+"|"+intentKey;let cmd=opsIntents.get(intent);if(!cmd){cmd=uuidV4();opsIntents.set(intent,cmd);}
 try{await operations(module+"/items",{method:"POST",body:{recordType,commandId:cmd,fields}});opsIntents.delete(intent);return {ok:true};}
 catch(e){if(e instanceof OperationsError&&e.status>0&&e.status<500&&e.status!==401)opsIntents.delete(intent);
  return {ok:false,code:e instanceof OperationsError?e.message:"unavailable"};}
};

/** One command id per intended step, kept until the service answers, so a retry after a lost reply makes no duplicate. */
const intentOf=(k:string)=>{let c=opsIntents.get(k);if(!c){c=uuidV4();opsIntents.set(k,c);}return c;};
export const opsOnce=async(intent:string,path:string,body:R):Promise<ActResult>=>{
 const r=await opsPost(path,{...body,commandId:intentOf(intent)});if(r.ok||!/unavailable|answer_lost|^5/.test(r.code))opsIntents.delete(intent);return r;};
export const opsRead=async<T,>(path:string):Promise<{ok:true;data:T}|{ok:false;kind:Kind;code:string}>=>{
 try{return {ok:true,data:await operations<T>(path)};}catch(e){return fromThrown(e);}};
