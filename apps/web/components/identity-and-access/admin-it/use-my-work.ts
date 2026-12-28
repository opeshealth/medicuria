"use client";
/** The lists behind My work, Reports and Help of administration and IT, and the records in them that wait for this very person. */
import {useCallback,useEffect,useState} from "react";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {BINDINGS} from "../../../lib/identity-and-access/admin-it/bindings";
import type {RoleKey,Row} from "../../../lib/identity-and-access/admin-it/model";
import {readAccounts,readChanges,type AccountChange,type StaffAccount} from "../../../lib/identity-and-access/staff-accounts";
import {personOf} from "../../../lib/identity-and-access/staff-hr";
import {useCurrentStaff} from "../../app-shell/CurrentStaff";
import {pageHref,pharmacyHref} from "./nav";
import {accountsForMe,mySteps,registersOf} from "./my-work";
import {usePharmacyRequests} from "./PharmacyRequests";
import {phaseOf,type Failed} from "./staff-parts";
import {useAuthorities,useMayWork} from "./use-work";
import {useAdminData} from "./useAdminData";

/**
 * The registers of every part of the job. The second part is read only when the first has answered: one person's home must not ask for thirty lists
 * at once. Pages named in `skip` are not read here.
 */
export function useRegisters(roles:readonly RoleKey[],skip:readonly string[]=[]){
 const read=(list:string[])=>list.filter(p=>!skip.includes(p));
 const own=registersOf(roles.slice(0,1)),first=useAdminData(read(own));
 const answered=read(own).every(p=>{const phase=first.reads[p]?.phase;return !!phase&&phase!=="loading";});
 const [further,setFurther]=useState(false);
 useEffect(()=>{if(answered)setFurther(true);},[answered]);
 const second=useAdminData(further?read(registersOf(roles).filter(p=>!own.includes(p))):[]);
 return {lang:first.lang,ctx:first.ctx,reads:{...first.reads,...second.reads},rows:{...first.rows,...second.rows}};
}

/** One line of "Work waiting": where it is done, and its state as a stored code or in words. */
export type Work={key:string;page:string;title:string;href:string;urgent:boolean;state:{code:string}|{words:readonly [string,string]}};
export const PHARMACY="pharmacy";

/** The staff accounts for the counts. A quiet read that fails keeps the list. */
function useAccounts(on:boolean){
 const [st,setSt]=useState<{phase:Failed|"ready";list:StaffAccount[];changes:AccountChange[]}>({phase:"loading",list:[],changes:[]});
 const load=useCallback(async(quiet:boolean)=>{
  if(!on)return;
  const [r,life]=await Promise.all([readAccounts(),readChanges()]);
  if(r.ok)setSt(old=>({phase:"ready",list:r.data.accounts,changes:life.ok?life.data.accountChanges??[]:old.changes}));else if(!quiet)setSt({phase:phaseOf(r),list:[],changes:[]});
 },[on]);
 useEffect(()=>{void load(false);},[load]);
 useAutoRefresh(()=>load(true),true);
 return st;
}

export function useMyWork(roles:readonly RoleKey[]){
 // Accounts and Onboarding show the same requests, so both are counted once, from the list of staff accounts; Onboarding is not read here.
 const data=useRegisters(roles,["onboarding"]);
 const regs=registersOf(roles),hasAccounts=regs.includes("accounts");
 const may=useMayWork(),authorities=useAuthorities(),me=useCurrentStaff();
 const accounts=useAccounts(hasAccounts),answers=may("pharmacy.close"),pharmacy=usePharmacyRequests(answers);
 const work:Work[]=[
  ...accountsForMe(accounts.list,authorities,accounts.changes).map(({account,step}):Work=>({key:account.account_id,page:"accounts",title:personOf(account),href:pageHref("accounts",account.account_id),urgent:false,
   state:step==="decide"?{code:"SUBMITTED"}:{words:["Give the one-time password","Donner le mot de passe à usage unique"]}})),
  ...pharmacy.items.filter(r=>r.status==="SENT"&&r.requestedBy!==me).map((r):Work=>({key:r.requestId,page:PHARMACY,title:r.changeAsked,href:pharmacyHref(r.requestId),urgent:false,state:{code:"SUBMITTED"}})),
  ...regs.filter(p=>p!=="accounts"&&p!=="onboarding").flatMap(p=>(data.rows[p]??[]).flatMap((r:Row,i):Work[]=>
   mySteps(p,r,data.reads[p]?.raws[i],roles,BINDINGS[p]?.acts,{may,authorities,me},BINDINGS[p]?.working).length?[{key:r.key,page:p,title:r.title||Object.values(r.v)[0]||"—",href:pageHref(p,r.key),urgent:!!r.urgent,state:{code:r.st}}]:[])),
 ];
 // The pharmacy's list is named only for a person who answers it; a hospital without the pharmacy has none.
 return {...data,regs,work,accounts,pharmacy:{...pharmacy,shown:answers&&pharmacy.phase!=="forbidden"&&pharmacy.phase!=="off"}};
}
