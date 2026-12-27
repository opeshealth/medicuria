"use client";
/** Search field for a member of staff on the HR pages. Reads the staff list of the HR service through lib/hr/client. */
import {useState} from "react";
import {call} from "../../lib/hr/client";
import type {Page} from "../../lib/hr/client";
import {Empty,FailureView,Field,Loading,styles,useHr,useLoad} from "./ui";
import {idOf} from "../../lib/hr/people/source";

export type StaffHit={id:string;staffId?:string|null;staffNumber:string;givenName:string;familyName:string};

/** Pick a staff member by name or number. A failed search says so; the chosen person stays named. */
export function StaffPicker({id,label,value,onPick,onQuery,status,required,disabled}:{
 id:string;label:string;value:string;onPick:(row:StaffHit)=>void;onQuery?:()=>void;status?:string;required?:boolean;disabled?:boolean;
}){
 const {t}=useHr();
 const [q,setQ]=useState("");const [chosen,setChosen]=useState<StaffHit|null>(null);
 const term=q.trim();
 const hits=useLoad<Page<StaffHit>>(s=>term.length>=2?call("GET","staff",{signal:s,query:{q:term,status,size:8}}):Promise.resolve({ok:true,status:200,data:{items:[],page:0,size:8,total:0}}),[term,status]);
 const items=term.length>=2?hits.data?.items??[]:[];
 return <div className={styles.pick}>
  <Field id={id} label={label} hint={t("common.searchHint")} required={required}><input type="search" maxLength={80} autoComplete="off" disabled={disabled} value={q} onChange={e=>{setQ(e.target.value);onQuery?.();}}/></Field>
  {term.length>=2&&hits.phase==="loading"&&items.length===0&&<Loading/>}
  {term.length>=2&&hits.phase==="failed"&&hits.failure&&<FailureView failure={hits.failure} onRetry={hits.reload}/>}
  {term.length>=2&&hits.phase==="ready"&&items.length===0&&<Empty message="common.noMatch"/>}
  {hits.phase!=="failed"&&items.length>0&&<ul className={styles.list}>{items.map(x=><li key={x.id}>
   <button type="button" className={styles.row} disabled={disabled} aria-pressed={value===x.id} onClick={()=>{setChosen(x);onPick(x);}}>{x.familyName}, {x.givenName} <span className={styles.mono}>{idOf(x)}</span></button></li>)}</ul>}
  {chosen&&chosen.id===value&&<p className={styles.hint} role="status">{t("common.selected",{name:`${chosen.familyName}, ${chosen.givenName} (${idOf(chosen)})`})}</p>}
 </div>;
}
