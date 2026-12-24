"use client";
/** Pick lists of the clinical content pages: a coded term of a published version, and the item to put into use. Read from the content service through
 * lib/content/client, so nobody types an internal number. */
import {useState} from "react";
import {call} from "../../lib/content/client";
import type {Page} from "../../lib/content/client";
import {enumLabel} from "../../lib/content/i18n";
import {FailureView,Field,styles,useContent,useLoad} from "./ui";

/** M30 pick lists: terminology concepts and activation candidates are chosen from the service's own lists, never typed as identifiers. */
type Sys={id:string;name:string};
type Hit={id:string;code:string;displayEn:string;displayFr:string|null;versionId:string;versionLabel:string};
const NONE=Promise.resolve({ok:true as const,status:200,data:{items:[],page:0,size:50,total:0}});

export function ConceptPicker({id,label,versionId,code,onChange,disabled}:{id:string;label:string;versionId:string;code:string;onChange:(versionId:string,code:string)=>void;disabled?:boolean}){
 const {t,lang}=useContent();
 const [system,setSystem]=useState("");const [q,setQ]=useState("");
 const systems=useLoad<Page<Sys>>(s=>call("GET","code-systems",{signal:s,query:{page:0,size:100}}),[]);
 const hits=useLoad<Page<Hit>>(s=>system?call("GET","concepts",{signal:s,query:{systemId:system,q:q.trim()||undefined,page:0,size:50}}):NONE,[system,q]);
 const rows=system?hits.data?.items??[]:[];
 const value=versionId&&code?versionId+"|"+code:"";
 return <>
  <Field id={id+"-sys"} label={t("tm.systems")}><select id={id+"-sys"} className={styles.input} disabled={disabled} value={system} onChange={e=>{setSystem(e.target.value);onChange("","");}}>
   <option value="">—</option>{(systems.data?.items??[]).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
  <Field id={id+"-q"} label={lang==="fr"?"Chercher un concept":"Search concepts"}><input id={id+"-q"} type="search" className={styles.input} maxLength={100} disabled={disabled||!system} value={q} onChange={e=>setQ(e.target.value)}/></Field>
  <Field id={id} label={label} wide><select id={id} className={styles.input} disabled={disabled||(!system&&!value)} value={value} onChange={e=>{const [v="",c=""]=e.target.value.split("|");onChange(v,c);}}>
   <option value="">—</option>
   {value&&!rows.some(r=>r.versionId+"|"+r.code===value)&&<option value={value}>{code}</option>}
   {rows.map(r=><option key={r.id} value={r.versionId+"|"+r.code}>{r.code} · {(lang==="fr"?r.displayFr:null)??r.displayEn} · {r.versionLabel}</option>)}
  </select></Field>
  {systems.phase==="failed"&&systems.failure&&<FailureView failure={systems.failure} onRetry={systems.reload}/>}
  {system&&hits.phase==="failed"&&hits.failure&&<FailureView failure={hits.failure} onRetry={hits.reload}/>}
 </>;
}

type Item={id:string;packageKey?:string;entryKey?:string;versionNo?:number;versionLabel?:string;status?:string};
/** The record to activate: approved rule packages, approved formulary entries, or the versions of a code system. */
export function SubjectPicker({id,type,value,onChange}:{id:string;type:string;value:string;onChange:(subjectId:string)=>void}){
 const {t,lang}=useContent();
 const [system,setSystem]=useState("");
 const codes=type==="CODE_SYSTEM";
 const systems=useLoad<Page<Sys>>(s=>codes?call("GET","code-systems",{signal:s,query:{page:0,size:100}}):NONE,[codes]);
 const list=useLoad<Page<Item>|Item[]>(s=>codes?(system?call("GET",`code-systems/${system}/versions`,{signal:s}):NONE)
  :call("GET",type==="FORMULARY"?"formulary":"packages",{signal:s,query:{status:"APPROVED",page:0,size:100}}),[type,system]);
 const rows=Array.isArray(list.data)?list.data:list.data?.items??[];
 const name=(x:Item)=>codes?`${x.versionLabel} · ${enumLabel(lang,"vstatus",x.status??"")}`:`${x.packageKey??x.entryKey} v${x.versionNo}`;
 return <>
  {codes&&<Field id={id+"-sys"} label={t("tm.systems")}><select id={id+"-sys"} className={styles.input} value={system} onChange={e=>{setSystem(e.target.value);onChange("");}}>
   <option value="">—</option>{(systems.data?.items??[]).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>}
  <Field id={id} label={t("ac.subject")}><select id={id} className={styles.input} value={value} onChange={e=>onChange(e.target.value)}>
   <option value="">—</option>{rows.map(x=><option key={x.id} value={x.id}>{name(x)}</option>)}</select></Field>
  {codes&&systems.phase==="failed"&&systems.failure&&<FailureView failure={systems.failure} onRetry={systems.reload}/>}
  {list.phase==="failed"&&list.failure&&<FailureView failure={list.failure} onRetry={list.reload}/>}
 </>;
}
