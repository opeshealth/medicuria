"use client";
/**
 * Allergy substance chosen from the published code systems of M30 (W3-04) instead of five free-text boxes: a search over every list that can hold a substance, then the
 * substance by its label in the screen language. The person is never asked which list it stands in. Choosing a substance fills the system, code and display together. Read through the content proxy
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
/** A substance found, with the list it came from: two lists may use the same code. */
type Found=Concept&{system:string};
/** Lists made for other fields (units, how often, by which way, for how long, strengths): nobody is allergic to these. By their published name, as in lib/medication/pick-list.mjs. */
const OTHER_FIELD=/unit|freq|timing|route|voie|duration|dur[ée]e|strength|dosage form/i;
const SEP="\u001f";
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
 const [concepts,setConcepts]=useState<{kind:"loading"|"ok"|"fail";items:Found[]}|null>(null);
 // Free-text mode is an explicit choice, or the state of an entry that already has text and no code.
 const [words,setWords]=useState(()=>!!value.text&&!value.system&&!value.code);
 useEffect(()=>{let live=true;void readSystems().then(v=>{if(live)setSystems(v);});return()=>{live=false;};},[]);
 const usable=systems.kind==="ok"?systems.items.filter(x=>!OTHER_FIELD.test(x.name)||x.systemUri===value.system):[];
 // When the hospital has published a list made for allergies (the set-up names it "allergy-substances"), only that one is offered: the service refuses the others.
 const own=usable.filter(x=>/allergy-substances$/.test(x.systemUri)),lists=own.length?own:usable,listKey=lists.map(x=>x.id).join(",");
 useEffect(()=>{
  if(!lists.length||words){setConcepts(null);return;}
  const controller=new AbortController();
  setConcepts({kind:"loading",items:[]});
  const timer=setTimeout(()=>void (async()=>{
   try{
    // Every list is asked at once. When one of them does not answer, nothing is shown as complete: the screen says the lists could not be read.
    const answers=await Promise.all(lists.map(async list=>{
     const qs=new URLSearchParams({size:"50",systemId:list.id});if(q.trim())qs.set("q",q.trim().slice(0,100));
     const r=await fetch("/api/content/proxy/concepts?"+qs.toString(),{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal:controller.signal});
     const v=r.ok?await r.json() as {items?:Concept[]}:null;
     return v&&Array.isArray(v.items)?v.items.map(c=>({...c,system:list.systemUri})):null;
    }));
    if(!controller.signal.aborted)setConcepts(answers.every(x=>x!==null)?{kind:"ok",items:answers.flatMap(x=>x??[])}:{kind:"fail",items:[]});
   }catch{if(!controller.signal.aborted)setConcepts({kind:"fail",items:[]});}
  })(),250);
  return()=>{clearTimeout(timer);controller.abort();};
  // eslint-disable-next-line react-hooks/exhaustive-deps -- listKey stands for the lists
 },[listKey,q,words]);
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
 const key=(system:string,code:string)=>system+SEP+code,now=value.code?key(value.system,value.code):"";
 const listed=concepts?.items.some(c=>key(c.system,c.code)===now)??false;
 return <>
  <Field label={t.pickSearch} lang={lang} hint={systems.kind==="loading"?t.pickLoading:lists.length===0?t.pickNoSystems:undefined}><input id={id+"-q"} type="search" value={q} disabled={!lists.length} maxLength={100} autoComplete="off" onChange={e=>setQ(e.target.value)}/></Field>
  <Field label={t.pickValue} lang={lang} required hint={concepts?.kind==="loading"?t.pickLoading:concepts?.kind==="ok"&&concepts.items.length===0?t.pickNoConcepts:undefined}>
   <select id={id+"-code"} value={now} disabled={!lists.length} onChange={e=>{const c=concepts?.items.find(x=>key(x.system,x.code)===e.target.value);if(c)onChange({system:c.system,code:c.code,display:label(c),text:""});else if(!e.target.value)onChange({system:"",code:"",display:"",text:""});}}>
    <option value="">{t.pickChoose}</option>{now&&!listed&&<option value={now}>{value.display||t.pickKept}</option>}
    {(concepts?.items??[]).map(c=><option key={key(c.system,c.code)} value={key(c.system,c.code)}>{label(c)}</option>)}</select></Field>
  {toggle}</>;
}
