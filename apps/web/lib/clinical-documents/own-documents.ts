"use client";
/**
 * The documents the signed-in clinician wrote, over all patients, and the document number of a patient's notes (D285, D286).
 * One read, GET /api/clinical/notes/awaiting-signature?scope=mine|numbers. It carries no title: titles stay in the encrypted record and are
 * read visit by visit with the note index the page already uses, under the same authorization as opening the document.
 */
import {useEffect,useState} from "react";
import {documentRows} from "./clinical-documents.mjs";

export type OwnDocument={patientId:string;encounterId:string;noteId:string;status:string|null;documentNumber:number;writtenAt:string;signedAt:string|null};
export type OwnDocuments={items:OwnDocument[];page:number;size:number;total:number;counts:{all:number;draft:number;signed:number}};
export const OWN_DOCUMENTS_API="/api/clinical/notes/awaiting-signature";
/** "DOC-12": the number the hospital's database gave the document. */
export const documentNo=(n:number|null|undefined)=>typeof n==="number"&&n>0?"DOC-"+n:"—";

export function ownDocumentsUrl(o:{state?:"all"|"draft"|"signed";page?:number;size?:number;from?:string;to?:string}={}):string{
 const q=new URLSearchParams({scope:"mine",state:o.state??"all",page:String(o.page??0),size:String(o.size??25)});
 if(o.from)q.set("from",o.from);if(o.to)q.set("to",o.to);
 return OWN_DOCUMENTS_API+"?"+q.toString();
}
export function parseOwnDocuments(body:unknown):OwnDocuments|null{
 const b=body as OwnDocuments|null;
 return b&&typeof b==="object"&&Array.isArray(b.items)&&!!b.counts&&typeof b.total==="number"?b:null;
}

const get=async(url:string,signal:AbortSignal)=>{
 try{const r=await fetch(url,{headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store",redirect:"error",signal});return r.ok?await r.json() as unknown:null;}catch{return null;}
};
/** The document number of every note of one patient; empty until read, or when the read is refused. */
export function useDocumentNumbers(patient:string|null,again=0):Record<string,number>{
 const [found,setFound]=useState<Record<string,number>>({});
 useEffect(()=>{
  setFound({});if(!patient)return;
  const c=new AbortController();
  void (async()=>{
   const all:Record<string,number>={};
   for(let page=0;page<20;page++){
    const b=parseOwnDocuments(await get(OWN_DOCUMENTS_API+"?scope=numbers&patient="+encodeURIComponent(patient.toLowerCase())+"&page="+page+"&size=100",c.signal));
    if(!b||c.signal.aborted)break;
    for(const x of b.items)all[x.noteId.toLowerCase()]=x.documentNumber;
    if((page+1)*100>=b.total)break;
   }
   if(!c.signal.aborted)setFound(all);
  })();
  return()=>c.abort();
 },[patient,again]);
 return found;
}
export type TitleRow={title:string;confidential:boolean};
/** The titles of the documents on screen, one note-index read per visit, four at a time. A visit that cannot be read leaves its rows untitled. */
export function useDocumentTitles(items:readonly OwnDocument[]):Record<string,TitleRow>{
 const [found,setFound]=useState<Record<string,TitleRow>>({});
 const key=[...new Set(items.map(x=>x.patientId+"/"+x.encounterId))].sort().join(",");
 useEffect(()=>{
  if(!key)return;
  const c=new AbortController(),queue=key.split(",");
  const work=async()=>{for(let v=queue.shift();v&&!c.signal.aborted;v=queue.shift()){
   const [patient,encounterId]=v.split("/");let after="";
   for(let page=0;page<20;page++){
    const body=await get("/api/clinical/longitudinal/"+v+"/note-index?limit=100"+(after?"&afterId="+encodeURIComponent(after):""),c.signal);
    const rows=body?documentRows(body,patient,{encounterId}) as {id:string;title:string;confidential?:boolean}[]|null:null;
    if(!rows||c.signal.aborted)break;
    setFound(p=>({...p,...Object.fromEntries(rows.map(r=>[r.id.toLowerCase(),{title:r.title.trim(),confidential:r.confidential===true}]))}));
    const next=(body as {data?:{nextId?:unknown}}).data?.nextId;
    if(typeof next!=="string"||!next)break;
    after=next;
   }
  }};
  for(let i=0;i<4;i++)void work();
  return()=>c.abort();
 },[key]);
 return found;
}
