"use client";
/**
 * Department and post of one person, as fields: the real department list, the position, member, head or assistant head, who holds the post now and the
 * question before a replacement. Used by the HR dialogs (DepartmentRole.tsx) and by the account form of the access office, so both ask the same thing.
 */
import {useCallback,useEffect,useState,type ReactNode} from "react";
import {call,type Failure,type Result} from "../../../lib/hr/client";
import {errorKey,safetyLabel,translate} from "../../../lib/hr/i18n";
import {loadOrg,type Org} from "../../../lib/hr/people/source";
import {departmentRoleBody,postName,presentHolder,type DepartmentChoice,type DepartmentLeads,type DepartmentPost,type DepartmentRoleReply,type Say} from "../../../lib/hr/department-role";
import {departmentName,jobTitle} from "../../../lib/service-names";
import styles from "./people.module.css";

type Lang="en"|"fr";
/** A refusal in plain words, with what the service named as the cause (never an identifier). */
export function refusalWords(lang:Lang,f:Failure):string{
 const main=translate(lang,errorKey(f.code));
 const causes=f.details.map(d=>({raw:d,word:safetyLabel(lang,d)})).filter(x=>x.word!==x.raw).map(x=>x.word);
 return causes.length?`${main} ${causes.join(". ")}.`:main;
}

export type DepartmentLists={phase:"loading"|"ready"|"failed";failure:Failure|null;org:Org|null;leads:DepartmentLeads[];reload:()=>void};
/** The real department list, its positions, and who heads each department now. */
export function useDepartmentLists(on=true):DepartmentLists{
 const [st,setSt]=useState<Omit<DepartmentLists,"reload">>({phase:"loading",failure:null,org:null,leads:[]});
 const [tick,setTick]=useState(0);
 const reload=useCallback(()=>setTick(n=>n+1),[]);
 useEffect(()=>{
  if(!on)return;
  const c=new AbortController();
  void Promise.all([loadOrg(c.signal),call<{items:DepartmentLeads[]}>("GET","departments/heads",{signal:c.signal})]).then(([org,heads])=>{
   if(c.signal.aborted)return;
   const bad=!org.ok?org:!heads.ok?heads:null;
   setSt(bad||!org.ok||!heads.ok?{phase:"failed",failure:bad,org:null,leads:[]}:{phase:"ready",failure:null,org:org.data,leads:heads.data.items});
  });
  return()=>c.abort();
 },[on,tick]);
 return {...st,reload};
}

type Wrap=(o:{label:string;required:boolean;hint?:string;control:ReactNode})=>ReactNode;
const drawnField:Wrap=o=><label key={o.label}><span>{o.label}{o.required?" *":""}</span>{o.control}{o.hint&&<small className="fnote">{o.hint}</small>}</label>;

/** The fields. `wrap` lets the access office's form put its own labelled field around each control. */
export function DepartmentRoleFields({lists,value,onChange,t,staffId,positionNeeded,starting,disabled,wrap=drawnField,note}:{
 lists:DepartmentLists;value:DepartmentChoice;onChange:(v:DepartmentChoice)=>void;t:Say;staffId?:string|null;positionNeeded:boolean;starting?:boolean;disabled?:boolean;wrap?:Wrap;
 note?:(tone:"warn"|undefined,children:ReactNode)=>ReactNode}){
 const leads=lists.leads.find(d=>d.id===value.departmentId);
 const holder=presentHolder(value,leads,staffId);
 const say=note??((_tone,children)=><div className="cx-note" role="status">{children}</div>);
 const set=(x:Partial<DepartmentChoice>)=>onChange({...value,replace:false,...x});
 const positions=(lists.org?.positions??[]).filter(p=>p.departmentId===value.departmentId);
 const lang:Lang=t("en","fr")==="fr"?"fr":"en";
 const nobody=t("nobody named","personne n’est nommé");
 return <>
  {wrap({label:t("Department","Service"),required:true,control:<select value={value.departmentId} disabled={disabled} required onChange={e=>set({departmentId:e.target.value,positionId:""})}>
   <option value="">{lists.phase==="loading"?t("Loading…","Chargement…"):"—"}</option>{lists.org?.departments.map(d=><option key={d.id} value={d.id}>{departmentName(d.name,lang)}</option>)}</select>})}
  {positionNeeded&&wrap({label:t("Position","Poste"),required:true,hint:value.departmentId&&lists.phase==="ready"&&!positions.length?t("This department has no position yet. HR adds it under Establishment.","Ce service n’a pas encore de poste. Les RH l’ajoutent dans les effectifs."):undefined,
   control:<select value={value.positionId} disabled={disabled||!value.departmentId} required onChange={e=>onChange({...value,positionId:e.target.value})}>
    <option value="">—</option>{positions.map(p=><option key={p.id} value={p.id}>{jobTitle(p.title,lang)}</option>)}</select>})}
  {wrap({label:t("Role in the department","Rôle dans le service"),required:true,control:<select value={value.role} disabled={disabled} required onChange={e=>set({role:e.target.value as DepartmentPost})}>
   {(["MEMBER","HEAD","ASSISTANT"] as const).map(r=><option key={r} value={r}>{postName(r,t)}</option>)}</select>})}
  {leads&&say(undefined,<span>{t("Head now: ","Chef actuel : ")}<b>{leads.headName??(leads.headStaffId?t("name not shown","nom non affiché"):nobody)}</b>. {t("Assistant head now: ","Adjoint actuel : ")}<b>{leads.assistantName??(leads.assistantStaffId?t("name not shown","nom non affiché"):nobody)}</b>.
   {leads.pendingId&&value.role==="HEAD"&&<> {t("Another choice of head is waiting for approval: ","Un autre choix de chef attend l’approbation : ")}{leads.pendingHeadName??"—"}.</>}
   {leads.assistantPendingId&&value.role==="ASSISTANT"&&<> {t("Another choice of assistant is waiting for approval: ","Un autre choix d’adjoint attend l’approbation : ")}{leads.assistantPendingName??"—"}.</>}</span>)}
  {holder&&!starting&&<label className={styles.confirm}><input type="checkbox" checked={value.replace} disabled={disabled} onChange={e=>onChange({...value,replace:e.target.checked})}/> {
   value.role==="HEAD"?t("Replace the present head: ","Remplacer le chef actuel : "):t("Replace the present assistant head: ","Remplacer l’adjoint actuel : ")}{holder.name??t("name not shown","nom non affiché")}</label>}
 </>;
}

/** Sends the department and post of one person to the HR service. The caller keeps the key for a retry. */
export const sendDepartmentRole=(staffId:string,choice:DepartmentChoice,key:string,expectedVersion?:number|null):Promise<Result<DepartmentRoleReply>>=>
 call<DepartmentRoleReply>("POST",`staff/${staffId}/department-role`,{key,body:departmentRoleBody(choice,expectedVersion)});
