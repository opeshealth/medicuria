"use client";
/**
 * Allergy substance chosen from the published code systems of M30 (W3-04) instead of five free-text boxes: a search over every list that can hold a substance, then the
 * substance by its label in the screen language. The person is never asked which list it stands in. Choosing a substance fills the system, code and display together. Read through the content proxy
 * under the reader's own sign-in. A failed or refused read is never shown as an empty list: the screen says so and the substance is written in words. When the
 * substance is in no list, the clinician describes it in words and is warned that an uncoded allergy cannot be checked automatically.
 * Nothing is preselected and no clinical vocabulary lives here; which systems are accepted stays governed configuration on the server.
 */
import {useEffect,useRef,useState} from "react";
import {ListTree,RefreshCcw,TextCursorInput,TriangleAlert} from "lucide-react";
import {Field} from "../dashboards/kit/Form";
import actions from "../shared-pickers/actions.module.css";
import {dict,type Lang} from "./allergy-i18n";
import css from "./allergy-pick.module.css";

type Sys={id:string;systemUri:string;name:string;effectiveVersion:{id:string}|null};
type Concept={code:string;displayEn:string;displayFr:string|null};
/** A substance found, with the list it came from: two lists may use the same code. */
type Found=Concept&{system:string;medicine:boolean};
/** Lists made for other fields (units, how often, by which way, for how long, strengths): nobody is allergic to these. By their published name, as in lib/medication/pick-list.mjs. */
const OTHER_FIELD=/unit|freq|timing|route|voie|duration|dur[ée]e|strength|dosage form/i;
/** Lists of medicines, by their published name or address: most allergies recorded by a doctor are to a medicine, so these are offered first. */
const MEDICINES=/medic|médic|drug|formular|pharma/i;
const isMedicine=(x:Sys)=>MEDICINES.test(x.name)||MEDICINES.test(x.systemUri.replace(/^urn:medicuria:/,""));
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
 // Raised to ask the lists again after a read that failed.
 const [turn,setTurn]=useState(0);
 // After a choice the list closes; the keyboard then stands on "Change", not nowhere.
 const chosenHere=useRef(false);
 const [concepts,setConcepts]=useState<{kind:"loading"|"ok"|"fail";items:Found[]}|null>(null);
 // Free-text mode is an explicit choice, or the state of an entry that already has text and no code.
 const [words,setWords]=useState(()=>!!value.text&&!value.system&&!value.code);
 useEffect(()=>{let live=true;void readSystems().then(v=>{if(live)setSystems(v);});return()=>{live=false;};},[turn]);
 const usable=systems.kind==="ok"?systems.items.filter(x=>!OTHER_FIELD.test(x.name)||x.systemUri===value.system):[];
 // When the hospital has published a list made for allergies (the set-up names it "allergy-substances"), only that one is offered: the service refuses the others.
 const own=usable.filter(x=>/allergy-substances$/.test(x.systemUri)),lists=(own.length?own:usable).slice().sort((a,b)=>Number(isMedicine(b))-Number(isMedicine(a))),listKey=lists.map(x=>x.id).join(",");
 useEffect(()=>{
  // Not read while a substance is already chosen or written in words.
  if(!lists.length||words||value.code){setConcepts(null);return;}
  const controller=new AbortController();
  setConcepts({kind:"loading",items:[]});
  const timer=setTimeout(()=>void (async()=>{
   try{
    // Every list is asked at once. When one of them does not answer, nothing is shown as complete: the screen says the lists could not be read.
    const answers=await Promise.all(lists.map(async list=>{
     const qs=new URLSearchParams({size:"50",systemId:list.id});if(q.trim())qs.set("q",q.trim().slice(0,100));
     const r=await fetch("/api/content/proxy/concepts?"+qs.toString(),{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal:controller.signal});
     const v=r.ok?await r.json() as {items?:Concept[]}:null;
     return v&&Array.isArray(v.items)?v.items.map(c=>({...c,system:list.systemUri,medicine:isMedicine(list)})):null;
    }));
    if(!controller.signal.aborted)setConcepts(answers.every(x=>x!==null)?{kind:"ok",items:answers.flatMap(x=>x??[])}:{kind:"fail",items:[]});
   }catch{if(!controller.signal.aborted)setConcepts({kind:"fail",items:[]});}
  })(),250);
  return()=>{clearTimeout(timer);controller.abort();};
  // eslint-disable-next-line react-hooks/exhaustive-deps -- listKey stands for the lists
 },[listKey,q,words,value.code,turn]);
 const mixed=!!concepts&&concepts.items.some(c=>c.medicine)&&concepts.items.some(c=>!c.medicine);
 const label=(c:Concept)=>lang==="fr"&&c.displayFr?c.displayFr:c.displayEn;
 const nothing={system:"",code:"",display:"",text:""},said=q.trim().slice(0,200);
 // What was typed in the search is kept when the person goes on in words, so nothing is typed twice.
 const inWords=(text:string)=>{setWords(true);setQ("");onChange({...nothing,text});};
 // No list to choose from (not allowed, not answering, none published): the substance is written in words at once. Nobody is asked for a system or a code.
 const noList=systems.kind==="denied"?t.pickDenied:systems.kind==="fail"||concepts?.kind==="fail"?t.pickFail:systems.kind==="ok"&&!lists.length?t.pickNoSystems:"";
 if(value.code)return <div className="field-wide" data-substance-chosen="">
  <span className="field-hint">{t.pickValue}</span>
  <div className={css.one}><strong>{value.display||t.pickKept+": "+value.code}</strong>
   <button type="button" autoFocus={chosenHere.current} className={actions.secondary} onClick={()=>{chosenHere.current=false;onChange(nothing);}}><RefreshCcw className="icon-md" aria-hidden="true"/>{t.pickChange}</button></div></div>;
 if(words||noList)return <>
  <Field label={t.uncoded} lang={lang} required hint={noList||undefined}><input id={id+"-text"} value={value.text} maxLength={200} spellCheck autoComplete="off" onChange={e=>onChange({...nothing,text:e.target.value})}/></Field>
  <p role="note" className="form-note field-wide"><TriangleAlert className="icon-md" aria-hidden="true"/> {t.uncodedWarning}</p>
  {systems.kind!=="denied"&&(lists.length>0||systems.kind==="fail")&&<div className="field-wide"><button type="button" className={actions.secondary} onClick={()=>{setWords(false);setConcepts(null);setTurn(n=>n+1);if(!noList)onChange(nothing);}}><ListTree className="icon-md" aria-hidden="true"/>{t.codedSwitch}</button></div>}</>;
 const found=concepts?.items??[];
 return <div className="field-wide">
  <Field label={t.pickSearch} lang={lang} required hint={!concepts||concepts.kind==="loading"?t.pickLoading:!found.length?t.pickNoConcepts:undefined}><input id={id+"-q"} type="search" value={q} maxLength={100} autoComplete="off" onChange={e=>setQ(e.target.value)}/></Field>
  {found.length>0&&<ul className={css.found} aria-label={t.pickValue}>{found.map((c,i)=>[
   // Medicines stand first; the headings are needed only when there is something else too.
   mixed&&c.medicine!==found[i-1]?.medicine?<li key={"h"+i} className={css.group}>{c.medicine?t.pickMedicines:t.pickOthers}</li>:null,
   <li key={c.system+SEP+c.code}><button type="button" className={css.pick} data-substance={c.code} onClick={()=>{chosenHere.current=true;setQ("");onChange({system:c.system,code:c.code,display:label(c),text:""});}}>{label(c)}</button></li>])}</ul>}
  <button type="button" className={actions.secondary} onClick={()=>inWords(said)}><TextCursorInput className="icon-md" aria-hidden="true"/>{said?t.pickWrite.replace("{q}",said):t.uncodedSwitch}</button>
 </div>;
}
