"use client";
import {useEffect,useState} from "react";
import {call,uuid,SCREENS} from "../../lib/m33/client";
import {Field} from "../dashboards/kit";

type Account={account_id:string;subject_id:string;organization:string;status:string};
const TEXT={
 en:{choose:"Select",staff:"Staff member",ref:"Reference",other:"Not in this list: enter the identifier",id:"Staff identifier",
  failed:"The workforce account list could not be read. Enter the staff identifier."},
 fr:{choose:"Choisir",staff:"Membre du personnel",ref:"Référence",other:"Absent de la liste : saisir l'identifiant",id:"Identifiant du personnel",
  failed:"La liste des comptes du personnel n'a pas pu être lue. Saisissez l'identifiant du personnel."}
} as const;

/** Picks a staff member from the workforce accounts the signed-in person may read. Typing stays possible; the database still decides. */
export function StaffField({lang,label,value,onChange}:{lang:"en"|"fr";label:string;value:string;onChange:(subjectId:string)=>void}){
 const t=TEXT[lang];
 const [rows,setRows]=useState<Account[]>([]),[failed,setFailed]=useState(false),[typing,setTyping]=useState(false);
 useEffect(()=>{let live=true;void call<{items:Account[]}>("GET","accounts",{base:SCREENS}).then(r=>{
  if(!live)return;
  if(r.ok&&Array.isArray(r.data.items))setRows(r.data.items.filter(a=>a.status==="ACTIVE"&&uuid.test(a.subject_id)));
  else setFailed(true);
 });return()=>{live=false;};},[]);
 const manual=typing||rows.length===0;
 return <>
  {rows.length>0&&<Field lang={lang} label={label} required={!typing}>
   <select value={typing?"other":value} onChange={e=>{const other=e.target.value==="other";setTyping(other);onChange(other?"":e.target.value);}}>
    <option value="">{t.choose}</option>
    {rows.map(a=><option key={a.account_id} value={a.subject_id}>{t.staff} · {a.organization} · {t.ref} {a.subject_id.slice(0,8)}</option>)}
    <option value="other">{t.other}</option></select></Field>}
  {manual&&<Field lang={lang} label={rows.length?t.id:label} required hint={failed?t.failed:undefined}>
   <input value={value} onChange={e=>onChange(e.target.value.trim())} autoComplete="off" spellCheck={false}/></Field>}
 </>;
}
