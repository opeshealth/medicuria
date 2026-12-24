"use client";
/** Staff search field of the access screens. Reads the workforce accounts through lib/identity-and-access/client, so that a right is given to a named
 * person and not to a typed number. */
import {useEffect,useState} from "react";
import {call,uuid,SCREENS} from "../../lib/identity-and-access/client";
import {Field} from "../dashboards/kit";
import {useWho} from "./AccessFrame";

type Account={account_id:string;subject_id:string;organization:string;status:string};
const TEXT={
 en:{choose:"Select",other:"Not in this list: enter the sign-in reference",id:"Sign-in reference of the member of staff",
  failed:"The list of workforce accounts could not be read. Enter the sign-in reference instead."},
 fr:{choose:"Choisir",other:"Absent de la liste : saisir la référence de connexion",id:"Référence de connexion du membre du personnel",
  failed:"La liste des comptes du personnel n'a pas pu être lue. Saisissez la référence de connexion."}
} as const;

/** Picks a staff member by name from the workforce accounts the signed-in person may read. A person with no account yet is entered by sign-in reference. */
export function StaffField({lang,label,value,onChange}:{lang:"en"|"fr";label:string;value:string;onChange:(subjectId:string)=>void}){
 const t=TEXT[lang];
 const who=useWho(lang);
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
    {rows.map(a=><option key={a.account_id} value={a.subject_id}>{who(a.subject_id)} · {a.organization}</option>)}
    <option value="other">{t.other}</option></select></Field>}
  {manual&&<Field lang={lang} label={rows.length?t.id:label} required hint={failed?t.failed:undefined}>
   <input value={value} onChange={e=>onChange(e.target.value.trim())} autoComplete="off" spellCheck={false}/></Field>}
 </>;
}
