"use client";
import {useCallback,useEffect,useState,type ReactNode} from "react";
import {Plus,Trash2} from "lucide-react";
import {api,type Row} from "../../lib/insurance/client";
import {EncounterPicker,type EncounterRow} from "../shared-pickers/pickers";
import {Field} from "../dashboards/kit";
import {UnreadList} from "../app-shell/ListRead";
import actions from "../shared-pickers/actions.module.css";
import styles from "./insurance.module.css";

export type Lang="en"|"fr";
export const text=(v:unknown)=>v===null||v===undefined?"":String(v);

export type Read={rows:Row[];ready:boolean;failure:{status:number;code:string}|null};
/** One authorised list read. `route` null means nothing is asked yet. A failed read is never an empty list. */
export function useInsuranceList(route:string|null,query?:string,stamp=0):Read{
 const [result,setResult]=useState<Read&{key:string}>({key:"",rows:[],ready:false,failure:null});
 const key=route===null?"":route+"?"+(query??"");
 useEffect(()=>{
  if(route===null)return;
  let live=true;
  void (async()=>{
   const r=await api<Row[]>("GET",route,{query:Object.fromEntries(new URLSearchParams(query??""))});
   if(!live)return;
   setResult(r.ok&&Array.isArray(r.data)?{key,rows:r.data,ready:true,failure:null}:{key,rows:[],ready:false,failure:{status:r.status,code:r.ok?"invalid_response":r.error}});
  })();
  return()=>{live=false;};
 },[route,query,key,stamp]);
 return route!==null&&result.key===key?result:{rows:[],ready:false,failure:null};
}
/** Says why a choice list holds nothing: still reading, failed, or truly empty. */
export function ListNote({read,empty,asked=true}:{read:Read;empty:string;asked?:boolean}){
 if(!asked)return null;
 if(!read.ready)return <UnreadList failure={read.failure} reading={!read.failure}/>;
 return read.rows.length?null:<p role="status">{empty}</p>;
}

const visitText={
 en:{visit:"Visit",manual:"Visit reference",hint:"No visit could be listed for you. Copy the reference from the patient's visit record."},
 fr:{visit:"Consultation",manual:"Référence de la consultation",hint:"Aucune consultation n'a pu vous être listée. Copiez la référence depuis le dossier de la consultation."}};
/** The patient's visit, picked from the list. Staff whose role cannot list visits can still enter the reference. */
export function VisitField({id,patient,value,onChange,lang,error}:{id:string;patient:string;value:string;onChange:(v:string)=>void;lang:Lang;error?:string}){
 const t=visitText[lang];
 const [none,setNone]=useState(false);
 const loaded=useCallback((rows:EncounterRow[])=>setNone(rows.length===0),[]);
 return <div className="field-wide">
  <EncounterPicker id={id} patient={patient} value={value} onChange={onChange} lang={lang} label={t.visit+" *"} onLoaded={loaded}/>
  {patient&&none?<Field label={t.manual} lang={lang} required hint={t.hint} error={error}><input value={value} autoComplete="off" spellCheck={false} onChange={e=>onChange(e.target.value.trim())}/></Field>
   :error?<span className="field-error" role="alert">{error}</span>:null}
 </div>;
}

export type Line=Record<string,string>;
/** Repeatable group of fields (services, supporting documents). Each line keeps its own labelled inputs. */
export function Lines({lines,onChange,blank,add,remove,render}:{lines:Line[];onChange:(l:Line[])=>void;blank:Line;add:string;remove:string;
 render:(line:Line,set:(key:string,value:string)=>void)=>ReactNode}){
 return <div className="field-wide">
  {lines.map((line,i)=><div className={styles.line} key={i}>
   {render(line,(k,v)=>onChange(lines.map((l,n)=>n===i?{...l,[k]:v}:l)))}
   {lines.length>1&&<button type="button" className={actions.secondary} onClick={()=>onChange(lines.filter((_,n)=>n!==i))}><Trash2 size={18} aria-hidden="true"/>{remove} {i+1}</button>}
  </div>)}
  <button type="button" className={actions.secondary} onClick={()=>onChange([...lines,{...blank}])}><Plus size={18} aria-hidden="true"/>{add}</button>
 </div>;
}
