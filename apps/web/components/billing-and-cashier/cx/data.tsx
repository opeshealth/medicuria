"use client";
/** What the drawn cashier pages read from the billing service, and how its codes become the drawn words. No sample figure is ever used. */
import {useCallback,useEffect,useMemo,useState} from "react";
import type {ReactNode} from "react";
import {Baby,Bandage,Bed,Ellipsis,FlaskConical,Pill,Radiation,Scissors,Siren,Stethoscope} from "lucide-react";
import {call,search} from "../../../lib/billing-and-cashier/client";
import type {Failure,Result} from "../../../lib/billing-and-cashier/client";
import type {SearchedList} from "../../../lib/billing-and-cashier/proxy-policy";
import type {Page} from "../../../lib/billing-and-cashier/price-list";
import {receiptNo} from "../../../lib/billing-and-cashier/totals";
import {everyRow} from "../../../lib/billing-and-cashier/every-row";
import type {EveryRow} from "../../../lib/billing-and-cashier/every-row";
import {formatMinor} from "../../../lib/billing-and-cashier/format";
import {decimalsFor} from "../../../lib/billing-and-cashier/amount";
import {ACCOUNT_MISSING,accountMissing} from "../../../lib/billing-and-cashier/posting-account";
import type {PostingRole} from "../../../lib/billing-and-cashier/posting-account";
import {facilityZone,showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {shortestReference} from "../../../lib/billing-and-cashier/hospital-choices";
import {useW} from "./words";
import {readStaffNames} from "../../../lib/hr/staff-names";
import {fullAddress} from "../../../lib/patient-context/plain-address.ts";
import {READS_BACK} from "../../../lib/steady-reads.mjs";
import {useBilling,useOptionLabel} from "../ui";
/** A list that failed is read again by itself as soon as the services answer again (lib/steady-reads.mjs); a list that was read is left alone. */
function useReadsBack(failed:boolean,again:()=>void){
 useEffect(()=>{if(!failed)return;window.addEventListener(READS_BACK,again);return()=>window.removeEventListener(READS_BACK,again);},[failed,again]);
}
const FALLBACK_ZONE = "Africa/Douala"; // until the hospital profile, which holds the time zone, is read

export type Row={[k:string]:unknown};
export const str=(x:unknown)=>typeof x==="string"?x:x==null?"":String(x);
export const numv=(x:unknown)=>{const n=Number(x);return Number.isFinite(n)?n:0;};

/** The drawn categories and their rule are in lib/billing-and-cashier/categories.ts; here only their drawn icons. */
export {CATS,catOf,shareByCategory} from "../../../lib/billing-and-cashier/categories";
export type {Cat} from "../../../lib/billing-and-cashier/categories";
export const CAT_ICON:Record<string,ReactNode>={Consultation:<Stethoscope aria-hidden="true"/>,Laboratory:<FlaskConical aria-hidden="true"/>,Imaging:<Radiation aria-hidden="true"/>,Pharmacy:<Pill aria-hidden="true"/>,
 Procedures:<Bandage aria-hidden="true"/>,Ward:<Bed aria-hidden="true"/>,Theatre:<Scissors aria-hidden="true"/>,Maternity:<Baby aria-hidden="true"/>,Other:<Ellipsis aria-hidden="true"/>,Emergency:<Siren aria-hidden="true"/>};
/** Service status codes, read as the drawn state words (the badge picks the drawn tone from the word). */
export const STATE:Record<string,string>={CONFIRMED:"Paid",PAID:"Paid",SETTLED:"Settled",ISSUED:"Issued",DRAFT:"Draft",CANCELLED:"Cancelled",VOID:"Cancelled",DISPUTED:"Disputed",
 REQUESTED:"Waiting",PENDING:"Waiting",APPROVED:"Approved",REJECTED:"Refused",REFUSED:"Refused",REFUNDED:"Refunded",OPEN:"Open",SUBMITTED:"Counted",CLOSED:"Closed",
 ACTIVE:"Active",PROPOSED:"Proposed",RETIRED:"Retired",POSTED:"Posted",CAPTURED:"Captured",REVERSED:"Reversed",NOT_TAKEN:"Refused",PENDING_CONFIRMATION:"Waiting"};
export const stateWord=(s:unknown)=>STATE[str(s).toUpperCase()]??(str(s)?str(s).charAt(0)+str(s).slice(1).toLowerCase().replace(/_/g," "):"—");

/** Money as drawn ("13 000 FCFA"): the decimal places and the currency name are the hospital's; unknown decimals are never guessed. */
export function useFmt(){
 const {digits,lang,currencyName}=useBilling();const zone=useFacilityProfile().timeZone||FALLBACK_ZONE;
 const money=useCallback((minor:unknown,cur:unknown)=>{const c=str(cur);const d=decimalsFor(digits,c);if(d===null)return "—";return formatMinor(numv(minor),d,c?currencyName(c):"",lang);},[digits,lang,currencyName]);
 const bare=useCallback((minor:unknown,cur:unknown)=>{const c=str(cur);const d=decimalsFor(digits,c);if(d===null)return "—";return formatMinor(numv(minor),d,"",lang).trim();},[digits,lang]);
 const short=useCallback((minor:number,cur:string)=>{const d=decimalsFor(digits,cur)??0;const n=minor/Math.pow(10,d);return n>=1e6?(n/1e6).toFixed(1)+" M":n>=1000?Math.round(n/1000)+" k":String(Math.round(n));},[digits]);
 // One form for every date of the cashier pages, the hospital's own (control panel: date and time format; DD/MM/YYYY HH:mm as shipped), in the
 // hospital's time zone: the desk said "25 Dec 19:23" while the receipt said "28/12/2026 05:23".
 const time=useCallback((iso:unknown)=>{const s=str(iso);if(!s||Number.isNaN(new Date(s).getTime()))return "";return showTime(s,{part:"time"});},[zone,lang]); // eslint-disable-line react-hooks/exhaustive-deps
 const day=useCallback((iso:unknown)=>{const s=str(iso);if(!s||Number.isNaN(new Date(s).getTime()))return "";return showTime(s,{part:"date"});},[zone,lang]); // eslint-disable-line react-hooks/exhaustive-deps
 /** The clock of today, with the day in front for anything older: a bill or a shift of two days ago must not look like one of today. */
 const when=useCallback((iso:unknown)=>isToday(iso)||!str(iso)?time(iso):day(iso)+" "+time(iso),[time,day]);
 return {money,bare,short,time,day,when};
}
/** The name of a member of staff by account reference, from the names read every member of staff may use (HR GET /staff-names: name and job only).
 * A cashier may not always read the staff directory, and the receipt then named nobody. "" until the names are read, and for a person not in them. */
export function useStaffName(){
 const [names,setNames]=useState<Map<string,string>>(()=>new Map());
 useEffect(()=>{let live=true;void readStaffNames().then(l=>{if(live&&l.length)setNames(new Map(l.map(e=>[e.userRef.toLowerCase(),e.displayName])));});return()=>{live=false;};},[]);
 return useCallback((ref:unknown)=>names.get(str(ref).toLowerCase())??"",[names]);
}
/** "Today" in the hospital's time zone, for "Received today". */
export function isToday(iso:unknown,tz=facilityZone()??FALLBACK_ZONE){const s=str(iso);if(!s)return false;const f=(d:Date)=>d.toLocaleDateString("en-CA",{timeZone:tz});const t=new Date(s);return !Number.isNaN(t.getTime())&&f(t)===f(new Date());}

/** GET with a reload; failures are kept so the page shows the drawn "service is not answering" state. */
export function useGet<T>(path:string|null,query?:Record<string,string|number|undefined>,deps:unknown[]=[]){
 const [s,setS]=useState<{loading:boolean;data?:T;failure?:Failure;/** The address the data or the failure answers: while another one is read, the old answer is still here. */of?:string}>({loading:!!path});const [tick,setTick]=useState(0);
 const q=JSON.stringify(query??{});
 useEffect(()=>{if(!path){setS({loading:false});return;}const ctl=new AbortController();setS(o=>({...o,loading:true}));
  void call<T>("GET",path,{signal:ctl.signal,query:JSON.parse(q)}).then(r=>{if(ctl.signal.aborted)return;setS(r.ok?{loading:false,data:r.data,of:path}:{loading:false,failure:r,of:path});});
  return()=>ctl.abort();},[path,q,tick,...deps]); // eslint-disable-line react-hooks/exhaustive-deps
 const reload=useCallback(()=>setTick(x=>x+1),[]);useReadsBack(!!s.failure,reload);
 return {...s,reload};
}
/** Every row of a list, read in parts (lib/billing-and-cashier/every-row.ts): for a figure that is the sum of the whole list. */
export function useEvery(path:string,query:Record<string,string|number|undefined>,id:string,deps:unknown[]=[]){
 const [s,setS]=useState<{loading:boolean;data?:EveryRow;failure?:Failure}>({loading:true});const q=JSON.stringify(query);
 useEffect(()=>{const ctl=new AbortController();setS(o=>({...o,loading:true}));
  void everyRow<Failure>(part=>call<unknown>("GET",path,{signal:ctl.signal,query:{...JSON.parse(q),...part}}),id).then(r=>{if(!ctl.signal.aborted)setS(r.ok?{loading:false,data:r.data}:{loading:false,failure:r});});
  return()=>ctl.abort();},[path,q,id,...deps]); // eslint-disable-line react-hooks/exhaustive-deps
 return s;
}
/** What the hospital switched off for this reader (M19 finance_manager_may_*; the service names it in closedToYou). Nothing is closed while it is not read. */
export const isClosed=(answer:{closedToYou?:string[]}|undefined,key:string)=>answer?.closedToYou?.includes(key)===true;
export function useClosedToMe(){const {data}=useGet<{closedToYou?:string[]}>("settings");return (key:string)=>isClosed(data,key);}
type PartOf={items?:Row[];total?:number}|Row[];
/** How one part of a list is asked for: in the address, or, for typed words, in the body (useSeek). */
type AskPart=(path:string,query:Record<string,string|number|undefined>,part:{offset:number;limit:number},signal:AbortSignal)=>Promise<Result<PartOf>>;
const inAddress:AskPart=(path,query,part,signal)=>call<PartOf>("GET",path,{signal,query:{...query,...part}});
const inBody:AskPart=(path,query,part,signal)=>search<PartOf>(path as SearchedList,{q:str(query.q),...part},signal);
/** How far back a search reads a list that the service does not search itself: the newest rows, as many as this. */
export const SEARCH_ROWS=2000;
/** A server-paged list (offset, limit): pages already read stay; "more" reads the next one. Every record stays reachable. */
export function usePaged(path:string|null,query:Record<string,string|number|undefined>={},deps:unknown[]=[],limit=50,ask:AskPart=inAddress){
 const [pages,setPages]=useState(1);const [tick,setTick]=useState(0);
 const [s,setS]=useState<{loading:boolean;items:Row[];total:number;failure?:Failure;of?:string}>({loading:true,items:[],total:0});
 const q=JSON.stringify(query);
 useEffect(()=>{if(!path)return;const ctl=new AbortController();setS(o=>({...o,loading:true}));
  void (async()=>{const want=limit*pages;const items:Row[]=[];let total=0;
   // The service gives at most 200 rows a request, so a longer list is read in parts.
   for(let at=0;at<want;at+=200){const size=Math.min(200,want-at);
    const r=await ask(path,JSON.parse(q),{offset:at,limit:size},ctl.signal);if(ctl.signal.aborted)return;
    if(!r.ok){setS(o=>({...o,loading:false,failure:r,of:q}));return;}
    const part=Array.isArray(r.data)?r.data:Array.isArray(r.data?.items)?r.data.items:[];
    // A list the service does not page answers its first rows again: that is all it can give.
    if(at&&part.length&&JSON.stringify(part[0])===JSON.stringify(items[0])){total=items.length;break;}
    items.push(...part);
    // A plain list has no total: a full page means there may be more, so "Next" reads on.
    total=Array.isArray(r.data)?(part.length>=size?items.length+1:items.length):Number(r.data?.total??items.length);
    if(part.length<size)break;}
   setS({loading:false,items,total,of:q});})();
  return()=>ctl.abort();},[path,q,pages,tick,limit,...deps]); // eslint-disable-line react-hooks/exhaustive-deps
 const reload=useCallback(()=>setTick(x=>x+1),[]);useReadsBack(!!s.failure,reload);
 return {...s,more:{has:s.total>s.items.length,load:()=>setPages(p=>p+1),all:()=>setPages(p=>Math.max(p,Math.ceil(SEARCH_ROWS/limit))),busy:s.loading,failed:!!s.failure},reload};
}
/**
 * The words typed in a paged list, searched on the service after a short pause: what is not on the pages already read is found too. Each search is
 * written to the audit, so it waits for two letters and a pause, never for each key. The words can be a patient's name: they are sent in the body,
 * never in the address. `q` is the search that `items` answer.
 */
export function useSeek(path:SearchedList,deps:unknown[]=[],limit=50){
 const [typed,onQ]=useState("");const [q,setQ]=useState("");
 useEffect(()=>{const t=setTimeout(()=>setQ(typed.trim()),600);return()=>clearTimeout(t);},[typed]);
 const on=q.length>1;const r=usePaged(on?path:null,{q},deps,limit,inBody);const mine=on&&r.of===JSON.stringify({q});
 return {onQ,q:mine&&!r.failure?q:"",items:mine&&!r.failure?r.items:[],more:r.more,busy:typed.trim().length>1&&(typed.trim()!==q||!mine),failure:mine?r.failure:undefined};
}
/**
 * One page at a time of a list the service pages by cursor. The words typed are searched on the service after a short pause; a new search, filter or
 * order starts again at the first page. The cursor of each page already seen is kept, so "Previous" goes back.
 */
export function useCursorList<T=Row>(path:string|null,query:Record<string,string|number|undefined>={},deps:unknown[]=[],per=12){
 const [typed,setTyped]=useState("");const [q,setQ]=useState("");
 useEffect(()=>{const t=setTimeout(()=>setQ(typed.trim()),250);return()=>clearTimeout(t);},[typed]);
 const key=JSON.stringify([path,query,q,per]);
 const [at,setAt]=useState<{key:string;page:number;cursors:string[]}>({key,page:0,cursors:[""]});
 const here=at.key===key?at:{key,page:0,cursors:[""]};
 const [s,setS]=useState<{key:string;path:string|null;busy:boolean;data?:Page<T>;failure?:Failure}>({key:"",path:null,busy:true});
 useEffect(()=>{if(!path)return;const ctl=new AbortController();setS(o=>({...o,busy:true}));
  void call<Page<T>>("GET",path,{signal:ctl.signal,query:{...query,q:q||undefined,limit:per,after:here.cursors[here.page]||undefined}}).then(r=>{if(ctl.signal.aborted)return;
   // The row a page started after is no longer in the list: start again rather than show an empty page.
   if(!r.ok&&r.code==="invalid_cursor"&&here.page>0){setAt({key,page:0,cursors:[""]});return;}
   setS(r.ok?{key,path,busy:false,data:r.data}:{key,path,busy:false,failure:r});});
  return()=>ctl.abort();},[key,here.page,...deps]); // eslint-disable-line react-hooks/exhaustive-deps
 // The rows of the same list stay on screen while the next answer is read; their cursor is not used for it.
 const fresh=s.key===key;const data=s.path===path?s.data:undefined;
 const onPage=(n:number)=>{const next=fresh?data?.nextCursor:null;if(n>here.page&&!next)return;setAt({key,page:n,cursors:n>here.page?[...here.cursors.slice(0,here.page+1),next!]:here.cursors});};
 return {rows:data?.items??[],counts:data?.counts,failure:fresh?s.failure:undefined,typed,setTyped,page:here.page,onPage,total:data?.total??0,hasNext:fresh&&!!data?.hasMore,busy:s.busy||!fresh||typed.trim()!==q};
}
/** What the link that opened this page asked to see first ("view" in the address), read once the page is on screen; "" when it asked for nothing. */
export function useStartView():string{
 const [view,setView]=useState("");
 useEffect(()=>{setView(new URL(fullAddress().href).searchParams.get("view")??"");},[]);
 return view;
}
export const listOf=(d:unknown):Row[]=>Array.isArray(d)?d as Row[]:Array.isArray((d as {items?:unknown})?.items)?(d as {items:Row[]}).items:[];

/** The words that close a money form while the account it books on is not chosen; undefined when the form may be used. */
export function useAccountMissing(role:PostingRole):string|undefined{
 const w=useW();const g=useGet<Row[]>("config/system-accounts");
 return accountMissing(g.data,role)?w(ACCOUNT_MISSING[role]):undefined;
}
/**
 * Refuses a transaction number shorter than the hospital accepts (M19 transaction_number_min_length) before anything is sent. The answer is the words for
 * the cashier, with the length, or "" when the number is long enough.
 */
export function useReferenceShort(words:string){
 const {lang}=useBilling();const least=shortestReference(useGet<{settings?:Row[]}>("settings").data?.settings);
 return (ref:string|undefined)=>(ref??"").trim().length<least?`${words} (${lang==="fr"?`${least} caractères au moins`:`at least ${least} characters`})`:"";
}
/** The hospital's ways to pay, from its tender list: the codes are saved, the names shown. */
export function useTenders(){
 const t=useGet<Row[]>("config/tender-types");
 const opt=useOptionLabel();
 const active=useMemo(()=>listOf(t.data).filter(x=>str(x.status)==="ACTIVE"),[t.data]);
 const name=useCallback((code:unknown)=>opt(str(code)),[opt]);
 /** False while the list is being read: a money form opened before then would have no way to pay in it. */
 const known=t.data!==undefined||!!t.failure;
 return {active,name,known,failure:t.failure,reload:t.reload};
}
/** The accounts money can be moved between, as the service accepts them: assets of class 5, or the account of a way of paying. */
export function moneyAccounts(accounts:Row[],tenders:Row[]):Row[]{
 const paid=new Set(tenders.map(accountOf));
 return accounts.filter(x=>str(x.status)==="ACTIVE"&&str(x.account_type??x.accountType)==="ASSET"&&(str(x.code).startsWith("5")||paid.has(str(x.code))));
}
const accountOf=(t:Row)=>str(t.ledger_account_code??t.ledgerAccountCode);
/** True when the hospital's cash is kept in this account: money leaving it comes from a drawer or from cash already counted. */
export const isCashAccount=(tenders:Row[],code:unknown)=>tenders.some(t=>str(t.kind)==="CASH"&&accountOf(t)===str(code));
/** The hospital may want a second person for a correction: the service then answers with a request instead of doing it. */
export const isRequest=(d:unknown)=>str((d as Row|null|undefined)?.status)==="REQUESTED"&&!!(d as Row).requestId;
export const sentOrSaved=(w:(s:string)=>string,d:unknown)=>w(isRequest(d)?"Sent. Another person approves it under Approvals.":"Saved");
export {receiptNo};
export type Fail={failure?:Failure};
