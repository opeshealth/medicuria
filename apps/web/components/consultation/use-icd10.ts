"use client";
/** Diagnosis code search of the consultation page and its drawers, from the content service (lib/content/client). The page must always say whether the
 * hospital's own list or the short common list is shown. */
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {call} from "../../lib/content/client";
import {icd10Of,type CodeSystem,type Concept} from "../../lib/print-lists/administration";

/**
 * The diagnosis search of the consultation: the hospital's own ICD-10 list (terminology service), searched on the server by code, English or French name
 * and synonym. While the hospital has loaded none, or the list cannot be read, the short common list is offered and the page says which of the two it is.
 */
export type DxOption={code:string;en:string;fr:string};
export type Icd10Search={
 /** reading: not known yet. full: the hospital's list is searched. short: the hospital has loaded none. unread: it could not be read. */
 source:"reading"|"full"|"short"|"unread";
 /** How many codes the hospital's list holds, when the service says so. */
 codes:number|null;
 /** What answers the words; "reading" and "failed" are never shown as "nothing matches". */
 rows:readonly DxOption[]|"reading"|"failed";
 /** More codes match than are shown. */
 more:boolean;
 find:(words:string)=>void;
 /**
  * Is this code on the hospital's list? version is the label of that list, kept with the diagnosis. "off": the list was read and does not hold it.
  * null: there is no list, or it could not be asked, so nothing is said about the code.
  */
 check:(code:string)=>Promise<{version:string|null}|"off"|null>;
};
const SHOWN=50;
export function useIcd10(common:readonly DxOption[]):Icd10Search{
 const [system,setSystem]=useState<CodeSystem|null|"reading"|"unread">("reading");
 const [words,setWords]=useState(""),[found,setFound]=useState<{for:string;rows:readonly DxOption[]|"failed";more:boolean}|null>(null);
 const run=useRef(0);
 useEffect(()=>{const c=new AbortController();
  void call<{items:CodeSystem[]}>("GET","code-systems",{query:{size:100},signal:c.signal}).then(r=>{if(!c.signal.aborted)setSystem(r.ok&&Array.isArray(r.data?.items)?icd10Of(r.data.items):"unread");});
  return()=>c.abort();},[]);
 const id=system&&typeof system==="object"?system.id:null;
 useEffect(()=>{
  const mine=++run.current;
  // One letter matches almost every code: the common list stays until there is something to search.
  if(!id||words.length<2)return;
  const c=new AbortController(),wait=setTimeout(()=>{void call<{items:Concept[];total:number}>("GET","concepts",{query:{systemId:id,q:words,size:SHOWN},signal:c.signal}).then(r=>{
   if(mine!==run.current||c.signal.aborted)return;
   setFound(r.ok&&Array.isArray(r.data?.items)?{for:words,rows:r.data.items.map(x=>({code:x.code,en:x.displayEn,fr:x.displayFr?.trim()||x.displayEn})),more:r.data.total>r.data.items.length}:{for:words,rows:"failed",more:false});
  });},300);
  return()=>{clearTimeout(wait);c.abort();};
 },[id,words]);
 const find=useCallback((q:string)=>setWords(q.trim().toLowerCase().slice(0,100)),[]);
 const label=system&&typeof system==="object"?system.effectiveVersion?.versionLabel?.trim().slice(0,80)||null:null;
 const check=useCallback(async(code:string)=>{
  if(!id)return null;
  const r=await call<{items:Concept[];total:number}>("GET","concepts",{query:{systemId:id,q:code,size:SHOWN}});
  if(!r.ok||!Array.isArray(r.data?.items))return null;
  if(r.data.items.some(x=>x.code.toUpperCase()===code.toUpperCase()))return {version:label};
  // More answers than were read: the code may be among the rest.
  return r.data.total>r.data.items.length?null:"off" as const;
 },[id,label]);
 const short=useMemo(()=>words?common.filter(d=>(d.code+" "+d.en+" "+d.fr).toLowerCase().includes(words)):common,[common,words]);
 const searched=id!==null&&words.length>=2,answer=searched&&found?.for===words?found:null;
 return {source:system==="reading"||system==="unread"?system:id?"full":"short",codes:system&&typeof system==="object"?system.effectiveVersion?.conceptCount??null:null,
  rows:searched?answer?.rows??"reading":short,more:answer?.more??false,find,check};
}
/** Which list is searched, said plainly beside the search. "" while it is not known yet. */
export function icd10Words(s:Pick<Icd10Search,"source"|"codes"|"more">,fr:boolean):string{
 if(s.source==="short")return fr?"La liste CIM-10 complète de l’hôpital n’est pas encore chargée : seuls les diagnostics courants sont proposés. Pour un autre, saisissez son code et son libellé."
  :"The hospital’s full ICD-10 list is not loaded yet: only common diagnoses are offered. For any other, type its code and name.";
 if(s.source==="unread")return fr?"La liste CIM-10 de l’hôpital n’a pas pu être lue : seuls les diagnostics courants sont proposés. Pour un autre, saisissez son code et son libellé."
  :"The hospital’s ICD-10 list could not be read: only common diagnoses are offered. For any other, type its code and name.";
 if(s.source==="full"&&s.more)return fr?"D’autres codes correspondent. Précisez votre recherche.":"More codes match. Add a word to narrow the search.";
 if(s.source==="full"&&s.codes!==null)return fr?`Recherche dans la liste CIM-10 de l’hôpital (${s.codes} codes).`:`Searches the hospital’s ICD-10 list (${s.codes} codes).`;
 return "";
}
