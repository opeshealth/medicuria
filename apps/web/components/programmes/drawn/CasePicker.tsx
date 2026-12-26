"use client";
/** The case of a programme line, chosen by the patient's name. It is typed only where the list of cases cannot be read, and the form says so. */
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {FolderOpen} from "lucide-react";
import {caseChoices,caseSources,firstCase,type CaseChoice} from "../../../lib/programmes/drawn/cases.ts";
import {dayText,type Lang} from "../../../lib/programmes/drawn/logic.ts";
import {hrefOf} from "../../../lib/programmes/drawn/routes.ts";
import {W} from "../../../lib/programmes/drawn/words";
import {patientLabel,usePatientIdentities} from "../../shared-pickers/pickers";
import {readRegister} from "./useRead";

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const T={
 en:{pick:"Choose the case",none:"No case is open yet. Open the case first, then come back.",cases:"Open the cases",typed:"The list of cases could not be read. Write the case reference."},
 fr:{pick:"Choisir le cas",none:"Aucun cas n’est encore ouvert. Ouvrez d’abord le cas, puis revenez.",cases:"Ouvrir les cas",typed:"La liste des cas n’a pas pu être lue. Écrivez la référence du cas."}};

export function CasePicker({id,name,label,screen,asked,value,onPick,onType,lang}:{id:string;name:string;label:string;screen:string;
 /** The case, or the person, the form was opened for. */
 asked:string;value:string;onPick:(c:CaseChoice|null)=>void;onType:(v:string)=>void;lang:Lang}){
 const t=T[lang],[list,setList]=useState<CaseChoice[]|null>(null),[failed,setFailed]=useState(false);
 const give=useRef(onPick);give.current=onPick;
 useEffect(()=>{
  let live=true;setList(null);setFailed(false);
  const from=caseSources(screen);
  void Promise.all(from.map(f=>readRegister(f))).then(all=>{
   if(!live)return;
   const read=all.map((r,n)=>({from:from[n],items:r.items,ok:r.phase==="ready"})).filter(r=>r.ok);
   if(!read.length){setFailed(true);return;}
   const rows=caseChoices(read);setList(rows);
   const first=value?null:firstCase(rows,asked);
   if(first)give.current(first);
  }).catch(()=>{if(live)setFailed(true);});
  return()=>{live=false;};
 },[screen,asked]);// eslint-disable-line react-hooks/exhaustive-deps -- a case already written stays
 const people=usePatientIdentities((list??[]).map(c=>c.patient).filter(x=>UUID.test(x)));
 const words=(c:CaseChoice)=>[UUID.test(c.patient)?patientLabel(people[c.patient],lang):"",c.what,c.at?dayText(c.at):"",c.value].filter(Boolean).join(" · ");
 const chosen=list?.find(c=>c.value===value);
 if(failed)return <label htmlFor={id}><span>{label} *</span><input id={id} name={name} type="text" value={value} aria-required="true" aria-describedby={id+"n"} onChange={e=>onType(e.target.value)}/><small id={id+"n"} className="fnote">{t.typed}</small></label>;
 return <>
  <label htmlFor={id}><span>{label} *</span><select id={id} name={name} value={chosen?.id??(value?"now":"")} aria-required="true" disabled={!list} onChange={e=>{if(e.target.value!=="now")onPick(list?.find(c=>c.id===e.target.value)??null);}}>
   <option value="">{list?t.pick:W[lang].loading}</option>{value&&!chosen&&<option value="now">{value}</option>}
   {(list??[]).map(c=><option key={c.id} value={c.id}>{words(c)}</option>)}</select></label>
  {list?.length===0&&<p className="fnote" role="status">{t.none} <Link className="button-secondary b" href={hrefOf(caseSources(screen)[0])}><FolderOpen aria-hidden="true"/><span>{t.cases}</span></Link></p>}
 </>;
}
