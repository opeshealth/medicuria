"use client";
/**
 * Allergy substance chosen from the published code systems of M30 (W3-04) instead of five free-text boxes: the list by its name, a search, then the
 * substance by its label in the screen language. Choosing a substance fills the system, code and display together. Read through the content proxy
 * under the reader's own sign-in. A failed or refused read is never shown as an empty list: the screen says so and offers typed entry. When the
 * substance is in no list, the clinician describes it in words and is warned that an uncoded allergy cannot be checked automatically.
 * Nothing is preselected and no clinical vocabulary lives here; which systems are accepted stays governed configuration on the server.
 */
import {useEffect,useState} from "react";
import {TextCursorInput,ListTree,TriangleAlert} from "lucide-react";
import {Field} from "../dashboards/kit/Form";
import actions from "../shared-pickers/actions.module.css";
import {dict,type Lang} from "./allergy-i18n";

type Sys={id:string;systemUri:string;name:string;effectiveVersion:{id:string}|null};
type Concept={code:string;displayEn:string;displayFr:string|null};
export type Substance={system:string;code:string;display:string;text:string};
let systemsRead:Promise<{kind:"ok";items:Sys[]}|{kind:"denied"|"fail"}>|null=null;
function readSystems(){
 return systemsRead??=(async()=>{
  try{
   const r=await fetch("/api/content/proxy/code-systems?size=100",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
   if(r.status===403)return {kind:"denied" as const};
   const v=r.ok?await r.json() as {items?:Sys[]}:null;
   return v&&Array.isArray(v.items)?{kind:"ok" as const,items:v.items.filter(s=>s.effectiveVersion)}:{kind:"fail" as const};
  }catch{return {kind:"fail" as const};}
 })().then(v=>{if(v.kind!=="ok")systemsRead=null;return v;});
}
export function SubstancePicker({id,lang,value,onChange}:{id:string;lang:Lang;value:Substance;onChange:(next:Substance)=>void}){
 const t=dict[lang];
 const [systems,setSystems]=useState<{kind:"loading"}|{kind:"ok";items:Sys[]}|{kind:"denied"|"fail"}>({kind:"loading"});
 const [q,setQ]=useState("");
 const [concepts,setConcepts]=useState<{kind:"loading"|"ok"|"fail";items:Concept[]}|null>(null);
 // Free-text mode is an explicit choice, or the state of an entry that already has text and no code.
 const [words,setWords]=useState(()=>!!value.text&&!value.system&&!value.code);
 useEffect(()=>{let live=true;void readSystems().then(v=>{if(live)setSystems(v);});return()=>{live=false;};},[]);
 const chosen=systems.kind==="ok"?systems.items.find(s=>s.systemUri===value.system)??null:null;
 useEffect(()=>{
  if(!chosen||words){setConcepts(null);return;}
  const controller=new AbortController();
  setConcepts({kind:"loading",items:[]});
  const timer=setTimeout(()=>void (async()=>{
   try{
    const qs=new URLSearchParams({size:"50",systemId:chosen.id});if(q.trim())qs.set("q",q.trim().slice(0,100));
    const r=await fetch("/api/content/proxy/concepts?"+qs.toString(),{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal:controller.signal});
    const v=r.ok?await r.json() as {items?:Concept[]}:null;
    if(!controller.signal.aborted)setConcepts(v&&Array.isArray(v.items)?{kind:"ok",items:v.items}:{kind:"fail",items:[]});
   }catch{if(!controller.signal.aborted)setConcepts({kind:"fail",items:[]});}
  })(),250);
  return()=>{clearTimeout(timer);controller.abort();};
 },[chosen?.id,q,words]);
 const label=(c:Concept)=>lang==="fr"&&c.displayFr?c.displayFr:c.displayEn;
 const switchTo=(free:boolean)=>{setWords(free);setQ("");onChange(free?{system:"",code:"",display:"",text:value.text}:{system:"",code:"",display:"",text:""});};
 const warning=<p role="note" className="form-note field-wide"><TriangleAlert className="icon-md" aria-hidden="true"/> {t.uncodedWarning}</p>;
 const toggle=<div className="field-wide"><button type="button" className={actions.secondary} onClick={()=>switchTo(!words)}>
  {words?<ListTree className="icon-md" aria-hidden="true"/>:<TextCursorInput className="icon-md" aria-hidden="true"/>}{words?t.codedSwitch:t.uncodedSwitch}</button></div>;
 if(words)return <>
  <Field label={t.uncoded} lang={lang} required><input id={id+"-text"} value={value.text} maxLength={200} spellCheck autoComplete="off" onChange={e=>onChange({system:"",code:"",display:"",text:e.target.value})}/></Field>
  {warning}{toggle}</>;
 const typed=systems.kind==="denied"||systems.kind==="fail"||concepts?.kind==="fail";
 if(typed)return <>
  <p role="status" className="form-note field-wide">{systems.kind==="denied"?t.pickDenied:t.pickFail}</p>
  <Field label={t.system} lang={lang} required><input id={id+"-sys"} value={value.system} spellCheck={false} autoComplete="off" onChange={e=>onChange({...value,system:e.target.value,text:""})}/></Field>
  <Field label={t.code} lang={lang} required><input id={id+"-code"} value={value.code} spellCheck={false} autoComplete="off" onChange={e=>onChange({...value,code:e.target.value,text:""})}/></Field>
  <Field label={t.display} lang={lang}><input id={id+"-disp"} value={value.display} maxLength={200} autoComplete="off" onChange={e=>onChange({...value,display:e.target.value,text:""})}/></Field>
  {toggle}</>;
 const items=systems.kind==="ok"?systems.items:[];
 const listed=concepts?.items.some(c=>c.code===value.code)??false;
 return <>
  <Field label={t.pickList} lang={lang} required hint={systems.kind==="loading"?t.pickLoading:items.length===0?t.pickNoSystems:undefined}>
   <select id={id+"-sys"} value={value.system} onChange={e=>{setQ("");onChange({system:e.target.value,code:"",display:"",text:""});}}>
    <option value="">{t.pickChoose}</option>{value.system&&!chosen&&<option value={value.system}>{t.pickKept}</option>}
    {items.map(s=><option key={s.id} value={s.systemUri}>{s.name}</option>)}</select></Field>
  <Field label={t.pickSearch} lang={lang}><input id={id+"-q"} type="search" value={q} disabled={!chosen} maxLength={100} autoComplete="off" onChange={e=>setQ(e.target.value)}/></Field>
  <Field label={t.pickValue} lang={lang} required hint={concepts?.kind==="loading"?t.pickLoading:concepts?.kind==="ok"&&concepts.items.length===0?t.pickNoConcepts:undefined}>
   <select id={id+"-code"} value={value.code} disabled={!chosen} onChange={e=>{const c=concepts?.items.find(x=>x.code===e.target.value);onChange({system:value.system,code:e.target.value,display:c?label(c):"",text:""});}}>
    <option value="">{t.pickChoose}</option>{value.code&&!listed&&<option value={value.code}>{value.display||t.pickKept}</option>}
    {(concepts?.items??[]).map(c=><option key={c.code} value={c.code}>{label(c)}</option>)}</select></Field>
  {toggle}</>;
}
