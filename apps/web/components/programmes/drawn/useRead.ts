"use client";
import {useCallback,useEffect,useMemo,useState} from "react";
import {READS_BACK} from "../../../lib/steady-reads.mjs";
import {call,readVia} from "../../../lib/programmes/client";
import {connectorOf,type Item,type Read as ReadDef} from "../../../lib/programmes/drawn/connectors.ts";
import {reasonOf,rightFor} from "../../../lib/programmes/drawn/rights.ts";
import {mayRead} from "../../../lib/app-shell/viewer-access";
import {caseChoices,caseSources,type CaseChoice} from "../../../lib/programmes/drawn/cases.ts";

export type Phase="loading"|"ready"|"login"|"denied"|"off"|"offline"|"unavailable"|"owner"|"none";
/** total: what the service says the whole list holds. more: a further page can still be read. */
export type Read={phase:Phase;items:Item[];total?:number;more?:boolean};
const PAGE=/([?&])page=0&size=(\d+)/;
/** The address of a further page of a list that is given page by page; null when the service gives its list whole. */
export const pagePath=(path:string,page:number):string|null=>PAGE.test(path)?path.replace(PAGE,(_m,sep:string,size:string)=>sep+"page="+page+"&size="+size):null;
const GATE=/not_authorized|not_enabled|gate|programmes_not_configured|real_data_not_authorized|module_not_authorized|billing_not_configured/;

/** Reads one drawn register through the programmes BFF. A read that failed is never shown as an empty list. "none" means no service gives the list yet. */
async function readOne(read:ReadDef,pages=1):Promise<Read>{
 // A list this job is known to have no right to is not asked for: the answer is the one a refusal gives.
 const right=rightFor(read);if(right&&!mayRead(right))return {phase:"denied",items:[]};
 const get=(path:string)=>read.via?readVia<unknown>(read.via,path):call<unknown>("GET",path);
 const r=await get(read.path);
 if(r.ok){
  const rows=read.list(r.data);
  // The programmes service answered, but billing or insurance gave it nothing: said as such, never shown as empty.
  if(!rows)return {phase:(r.data as {state?:unknown}|null)?.state==="UNAVAILABLE"?"owner":"unavailable",items:[]};
  const size=Number(PAGE.exec(read.path)?.[2]??0),said=(r.data as {total?:unknown}|null)?.total,whole=typeof said==="number"?said:0;
  if(!size||whole<=size)return {phase:"ready",items:rows.map(read.row),total:rows.length};
  const all=[...rows];
  for(let p=1;p<pages&&p*size<whole;p++){
   const next=await get(pagePath(read.path,p)!),part=next.ok?read.list(next.data):null;
   if(!part)return {phase:"unavailable",items:[]};   // half a list is not shown as the list
   all.push(...part);
  }
  // A line that moved to the next page meanwhile is shown once.
  const seen=new Set<string>(),items=all.map(read.row).filter(x=>!seen.has(x.id)&&!!seen.add(x.id)),more=pages*size<whole;
  return {phase:"ready",items,total:more?whole:items.length,more};
 }
 const phase:Phase=r.code==="offline"?"offline":r.status===401?"login":r.status===403||r.status===404?"denied":GATE.test(r.code)?"off":"unavailable";
 return {phase,items:[]};
}
/** A merged page (connector "also") lists the rows of every source that answered; it fails only when none did (a failure is told before a refusal). */
export async function readRegister(id:string,pages=1):Promise<Read>{
 const conn=connectorOf(id);
 if(!conn)return {phase:"none",items:[]};
 const all=await Promise.all([conn.read,...(conn.also??[]).map(a=>a.read)].map(r=>readOne(r,pages)));
 const ok=all.filter(x=>x.phase==="ready");
 return ok.length?{phase:"ready",items:ok.flatMap(x=>x.items),total:ok.reduce((n,x)=>n+(x.total??x.items.length),0),more:ok.some(x=>x.more)}:reasonOf(all);
}

/** Reads again when the services answer again after a failure. */
function useReadsBack(again:()=>void){
 useEffect(()=>{window.addEventListener(READS_BACK,again);return()=>window.removeEventListener(READS_BACK,again);},[again]);
}

/** Reads the register behind a drawn page. A page without a service answers "none", never an empty list. */
export function useRegisterRead(id:string|null){
 const [state,setState]=useState<Read>({phase:id&&connectorOf(id)?"loading":"none",items:[]});
 const [turn,setTurn]=useState(0),[pages,setPages]=useState({id,n:1});
 const n=pages.id===id?pages.n:1;
 useEffect(()=>{
  if(!id||!connectorOf(id)){setState({phase:"none",items:[]});return;}
  let live=true;setState(s=>({phase:"loading",items:n>1?s.items:[],total:n>1?s.total:undefined}));
  void readRegister(id,n).then(r=>{if(live)setState(r);});
  return()=>{live=false;};
 },[id,turn,n]);
 const reload=useCallback(()=>setTurn(n=>n+1),[]);useReadsBack(reload);
 return {...state,reload,next:()=>setPages({id,n:n+1})};
}

const NO_CASES:CaseChoice[]=[];
/** The cases behind the lines of a page that keep only a case reference. Read once there is a line to name; a refused list leaves the references. */
export function useCasesOf(screen:string,wanted:boolean):CaseChoice[]{
 const [list,setList]=useState<CaseChoice[]>(NO_CASES);
 useEffect(()=>{
  const from=wanted?caseSources(screen):[];
  if(!from.length){setList(NO_CASES);return;}
  let live=true;
  void Promise.all(from.map(f=>readRegister(f))).then(all=>{if(live)setList(caseChoices(all.map((r,i)=>({from:from[i],items:r.phase==="ready"?r.items:[]}))));}).catch(()=>{});
  return()=>{live=false;};
 },[screen,wanted]);
 return list;
}

/** Several registers at once (the home and the reports). */
export function useMultiRead(ids:string[]){
 const key=ids.join(",");
 const list=useMemo(()=>key?key.split(","):[],[key]);
 const [all,setAll]=useState<Record<string,Read>>({});
 const [turn,setTurn]=useState(0);
 useEffect(()=>{
  let live=true;setAll({});
  list.forEach(id=>void readRegister(id).then(r=>{if(live)setAll(p=>({...p,[id]:r}));}));
  return()=>{live=false;};
 },[list,turn]);
 const reload=useCallback(()=>setTurn(n=>n+1),[]);useReadsBack(reload);
 return {all,reload};
}
