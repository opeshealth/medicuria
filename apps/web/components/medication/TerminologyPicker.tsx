"use client";
/** Field for a coded unit, route or frequency, used by the prescribing screens and the consultation. Reads the published code lists of the content
 * service (/api/content/proxy). */
import {useEffect,useState} from "react";
import {Field} from "../dashboards/kit";
import {listFor,type ListKind} from "../../lib/medication/pick-list.mjs";
/** A coded value (unit, route, frequency) chosen from the published code systems of M30 instead of typed. Two lists: the code system by its name, then
 * the concept by its label in the screen language. Read through the content proxy under the reader's own sign-in. A failed or refused read is never
 * shown as an empty list: the screen says so and offers the old typed entry. No value is preselected and no clinical vocabulary lives here.
 * With `kind`, the one published list that fits (units, frequencies) is used without asking for it; "Another list…" at the end of the values brings the list question back. */
type Sys={id:string;systemUri:string;name:string;effectiveVersion:{id:string}|null};
type Concept={code:string;displayEn:string;displayFr:string|null};
const text={
 en:{system:"List",code:"Value",none:"Select",loading:"Loading…",noSystems:"No published list of values exists yet. A terminology editor must import and publish one in Terminology.",noConcepts:"This list has no active value.",
  denied:"You are not allowed to read the terminology lists, so the system and code must be typed. Ask an administrator to give your role terminology read access.",fail:"The terminology lists could not be read, so this does not mean they are empty. Type the system and code instead.",typedSystem:"System (typed)",typedCode:"Code (typed)",kept:"Entered value",other:"Another list…"},
 fr:{system:"Liste",code:"Valeur",none:"Choisir",loading:"Chargement…",noSystems:"Aucune liste de valeurs publiée n'existe encore. Un éditeur de terminologie doit en importer et en publier une dans Terminologie.",noConcepts:"Cette liste n'a aucune valeur active.",
  denied:"Vous n'avez pas le droit de lire les listes de terminologie : le système et le code doivent être saisis. Demandez à un administrateur de donner à votre rôle l'accès en lecture à la terminologie.",fail:"Les listes de terminologie n'ont pas pu être lues ; cela ne signifie pas qu'elles sont vides. Saisissez le système et le code.",typedSystem:"Système (saisi)",typedCode:"Code (saisi)",kept:"Valeur saisie",other:"Une autre liste…"}
};
// One read of the code-system list per page view, shared by every picker on the form.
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
/** The names of one published list by code, in the screen language; empty when the list cannot be read (the caller then shows its own words). */
export async function publishedNames(systemUri:string,lang:"en"|"fr"):Promise<Record<string,string>>{
 const all=await readSystems(),sys=all.kind==="ok"?all.items.find(s=>s.systemUri===systemUri):undefined;
 if(!sys)return {};
 try{
  const r=await fetch("/api/content/proxy/concepts?size=100&systemId="+encodeURIComponent(sys.id),{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
  const v=r.ok?await r.json() as {items?:Concept[]}:null;
  return Object.fromEntries((v?.items??[]).map(c=>[c.code,lang==="fr"&&c.displayFr?c.displayFr:c.displayEn]));
 }catch{return {};}
}
/** Not a code: the last line of the values, which brings back the choice of the list. */
const OTHER="__another-list__";
export function TerminologyPicker({id,lang,systemLabel,codeLabel,system,code,onChange,required,kind,preset,onList,error}:{kind?:ListKind;/** A code written by itself while the field is empty, only when the published list holds it (several: the first one the list holds, whatever its capitals). Used for the unit the pharmacy counts and for the unit of the strength written in the medicine's name; never for a route or a time. */preset?:string|readonly string[];
 /** Told the codes of the one published list that fits, once it is read (empty while it is not): a form that works a value out (the times a day of the day boxes) writes only a code this list holds. */onList?:(systemUri:string,codes:string[])=>void;
 /** Said under the field when the form was sent without it. */error?:string;id:string;lang:"en"|"fr";systemLabel?:string;codeLabel?:string;system:string;code:string;onChange:(system:string,code:string)=>void;required?:boolean}){
 const t=text[lang];
 const [systems,setSystems]=useState<{kind:"loading"}|{kind:"ok";items:Sys[]}|{kind:"denied"|"fail"}>({kind:"loading"});
 const [concepts,setConcepts]=useState<{systemUri:string;kind:"loading"|"ok"|"fail";items:Concept[]}|null>(null);
 useEffect(()=>{let live=true;void readSystems().then(v=>{if(live)setSystems(v);});return()=>{live=false;};},[]);
 const [ask,setAsk]=useState(false);
 // The list that fits is used without being asked for; it is written with the value, never before it, so an empty field stays empty.
 const own=systems.kind==="ok"&&!ask?listFor(systems.items,kind):null,quiet=own!==null&&(!system||system===own.systemUri);
 const chosen=quiet?own:systems.kind==="ok"?systems.items.find(s=>s.systemUri===system)??null:null;
 useEffect(()=>{
  if(!chosen){setConcepts(null);return;}
  const controller=new AbortController();
  setConcepts({systemUri:chosen.systemUri,kind:"loading",items:[]});
  void (async()=>{
   try{
    const r=await fetch("/api/content/proxy/concepts?size=100&systemId="+encodeURIComponent(chosen.id),{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal:controller.signal});
    const v=r.ok?await r.json() as {items?:Concept[]}:null;
    if(controller.signal.aborted)return;
    setConcepts(v&&Array.isArray(v.items)?{systemUri:chosen.systemUri,kind:"ok",items:v.items}:{systemUri:chosen.systemUri,kind:"fail",items:[]});
   }catch{if(!controller.signal.aborted)setConcepts({systemUri:chosen.systemUri,kind:"fail",items:[]});}
  })();
  return()=>controller.abort();
 },[chosen?.id,chosen?.systemUri]);
 const ready=quiet&&concepts?.kind==="ok"&&concepts.systemUri===own?.systemUri?concepts.items:null;
 const held=(codes:readonly string[])=>{for(const want of codes){const c=ready?.find(x=>x.code.toUpperCase()===want.toUpperCase());if(c)return c.code;}return "";};
 const presetCode=preset&&!code?held(typeof preset==="string"?[preset]:preset):"",presetOf=presetCode&&own?own.systemUri:"";
 useEffect(()=>{if(presetOf&&presetCode)onChange(presetOf,presetCode);
  // The callback of the form is new at every drawing; the field is written once, when the list is there and the field is empty.
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[presetOf,presetCode]);
 const readOf=ready&&own?own.systemUri:"";
 useEffect(()=>{onList?.(readOf,readOf&&ready?ready.map(c=>c.code):[]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[readOf,ready?.length]);
 const typed=systems.kind==="denied"||systems.kind==="fail"||(concepts?.kind==="fail");
 if(typed)return <>
  <p role="status" className="form-note field-wide">{systems.kind==="denied"?t.denied:t.fail}</p>
  <Field label={systemLabel??t.typedSystem} lang={lang} required={required}><input id={id+"-s"} value={system} spellCheck={false} autoComplete="off" onChange={e=>onChange(e.target.value,code)}/></Field>
  <Field label={codeLabel??t.typedCode} lang={lang} required={required} error={error}><input id={id+"-c"} value={code} spellCheck={false} autoComplete="off" onChange={e=>onChange(system,e.target.value)}/></Field></>;
 const items=systems.kind==="ok"?systems.items:[];
 const listed=concepts?.items.some(c=>c.code===code)??false;
 return <>
  {!quiet&&<Field label={systemLabel??t.system} lang={lang} required={required} hint={systems.kind==="loading"?t.loading:items.length===0?t.noSystems:undefined}>
   <select id={id+"-s"} value={system} onChange={e=>onChange(e.target.value,"")}>
    <option value="">{t.none}</option>{system&&!chosen&&<option value={system}>{t.kept}</option>}
    {items.map(s=><option key={s.id} value={s.systemUri}>{s.name}</option>)}</select></Field>}
  <Field label={codeLabel??t.code} lang={lang} required={required} error={error} hint={concepts?.kind==="loading"?t.loading:concepts?.kind==="ok"&&concepts.items.length===0?t.noConcepts:undefined}>
   <select id={id+"-c"} value={code} disabled={!chosen} onChange={e=>{const v=e.target.value;if(quiet&&v===OTHER){setAsk(true);onChange("","");}else onChange(quiet?(v?own.systemUri:""):system,v);}}>
    <option value="">{t.none}</option>{code&&!listed&&<option value={code}>{t.kept}</option>}
    {(concepts?.items??[]).map(c=><option key={c.code} value={c.code}>{lang==="fr"&&c.displayFr?c.displayFr:c.displayEn}</option>)}{quiet&&items.length>1&&<option value={OTHER}>{t.other}</option>}</select></Field></>;
}
