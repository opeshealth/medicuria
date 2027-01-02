"use client";
/**
 * "Results" of My department: today and the last 7 days, for the head and the assistant head. It only reads what the services already let this person
 * read: a refused figure is left out, a read that failed is said once in words with "Try again", and a period without anything says so.
 */
import {ClipboardCheck,Clock,RefreshCw,UserCheck,UserMinus,type LucideIcon} from "lucide-react";
import {useContext,useEffect,useState,type ReactNode} from "react";
import {mayRead,ViewerAccess} from "../../../lib/app-shell/viewer-access";
import {decimalsFromCurrencyList} from "../../../lib/billing-and-cashier/amount";
import {currencyDisplayName,formatMinor} from "../../../lib/billing-and-cashier/format";
import {totalsOf,type CurrencyTotals} from "../../../lib/billing-and-cashier/totals";
import {SOURCES,readPhase,type Reads} from "../../../lib/dashboards/diagnostics.mjs";
import {facilityDayOf,facilityToday,facilityZone,useFacilityProfile} from "../../../lib/facility-profile";
import {call as hrCall} from "../../../lib/hr/client";
import {AREAS,OWN_AREAS,WORK_MODULE,coverOf,figuresOf,kindOf,lastSevenDays,rostersOf,tasksDone,teamDays,teamNow,waitingOf,type Area,type DayResult,type Duty,type Figure,type Kind,type Waiting} from "../../../lib/hr/department-results";
import type {MyDepartment,RosterRow} from "../../../lib/hr/my-department";
import type {DepartmentTask} from "../../../lib/nursing/department-tasks";
import {nursingCall as nursingOnce} from "../../../lib/nursing/client";
import {isModuleDisabled,loadArea} from "../../../lib/statistics/client";
import {departmentName} from "../../../lib/service-names";
import {readTwice} from "../../../lib/read-again.mjs";
import type {StatArea} from "../../../lib/statistics/types";
import {DwCard,DwEmpty,DwNote,DwTable,DwTools} from "../dw/Dw";
import {Btn,Kpis,PrintTable} from "./blocks";
import {usePeople} from "./Frame";
import {fmtDate} from "./lists";

type Done={done:number;late:number};
type Tasks={open:number;overdue:number;today:Done;week:Done;atLeast:boolean};
type Money={currency:string;/** Whole smallest units; the page writes them in its language with the hospital's name of the currency. */today:number;week:number;digits:number;names:{en:string;fr:string}};
export type Results={days:DayResult[];now:ReturnType<typeof teamNow>|null;tasks:Tasks|null;hospital:Figure[];own:Figure[];waiting:Waiting[];money:Money[];
 /** A read that did not answer (not one that was refused): the page is not complete. */
 failed:boolean;
 /** Statistics this hospital has not switched on or connected yet: said with who does it, never as a failure. */
 notSetUp?:boolean};
/** Finished tasks are read page by page; after this many the count is "at least". */
const TASK_PAGES=5;
const refused=(status:number)=>status===401||status===403||status===404||status===422;

/** Every read of the tab. `allowed` says which work lists the person can open; nothing is asked that would be refused. */
export async function loadResults(d:MyDepartment,allowed:(module:string)=>boolean,signal:AbortSignal):Promise<Results>{
 const today=facilityToday(),days=lastSevenDays(today),kind:Kind=kindOf(d.name);let failed=false,notSetUp=false;
 // Reads only: one that got no answer the first time (a service that has just started) is asked once more.
 const again={stopped:()=>signal.aborted};
 const call=<T,>(method:"GET",path:string,opts:{signal:AbortSignal;query?:Record<string,string|number>})=>readTwice(()=>hrCall<T>(method,path,opts),again);
 const nursingCall=(method:"GET",route:string,body:undefined,query:string)=>readTwice(()=>nursingOnce(method,route,body,query),again);
 const get1=(address:string)=>readTwice(()=>fetch(address,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",signal}),again);
 const note=(status:number)=>{if(!refused(status))failed=true;return null;};
 const duty=async(date:string):Promise<Duty[]|null>=>{const r=await call<{items:Duty[]}>("GET","rosters/shifts",{signal,query:{unit:d.code,date}});return r.ok?r.data.items:note(r.status);};
 const cover=async()=>{
  const list=await call<{items:RosterRow[]}>("GET","rosters",{signal,query:{departmentId:d.id,status:"PUBLISHED",size:100}});
  if(!list.ok){note(list.status);return new Map<string,{open:number;short:number}>();}
  const read=await Promise.all(rostersOf(list.data.items,d.id,days).map(async roster=>{
   const [one,check]=await Promise.all([call<{shifts:{startsAt:string;staffId:string|null}[]}>("GET",`rosters/${roster.id}`,{signal}),call<{cover?:{day:string}[]}>("GET",`rosters/${roster.id}/check`,{signal})]);
   if(!one.ok)return note(one.status);
   if(!check.ok)return note(check.status);
   return {roster,shifts:one.data.shifts,cover:check.data.cover??[]};
  }));
  return coverOf(read.flatMap(x=>x?[x]:[]),days,facilityDayOf);
 };
 const tasks=async():Promise<Tasks|null>=>{
  const route=`departments/${d.id.toLowerCase()}/tasks`,all:DepartmentTask[]=[];
  const open=await nursingCall("GET",route,undefined,"scope=open&limit=1");
  if(!open.ok)return note(open.status);
  let after:string|null=null;
  for(let page=0;page<TASK_PAGES;page++){
   const r:Awaited<ReturnType<typeof nursingCall>>=await nursingCall("GET",route,undefined,`scope=finished&limit=100${after?"&after="+after:""}`);
   if(!r.ok||!Array.isArray(r.data.tasks))return note(r.status);
   all.push(...r.data.tasks as DepartmentTask[]);after=(r.data.nextAfter as string|null)??null;
   if(!after)break;
  }
  const n=open.data.counts as {open?:number;overdue?:number}|undefined;
  if(typeof n?.open!=="number"||typeof n.overdue!=="number")return null;
  return {open:n.open,overdue:n.overdue,...tasksDone(all,days,facilityDayOf),atLeast:!!after};
 };
 const area=async(name:string,from:string):Promise<Area|null>=>{const r=await readTwice(()=>loadArea(name as StatArea,{from,to:today,zone:facilityZone()??undefined,signal}),again);
  if(r.ok)return r.data as Area;
  // Not switched on or not connected is a matter of set-up; a service that gave no answer is a failed read.
  if(isModuleDisabled(r)||r.kind==="notconfigured"){notSetUp=true;return null;}
  return note(r.status);};
 // Totals of the whole hospital for this kind of work (one laboratory, one pharmacy); the page says so.
 const rule=AREAS[kind];
 const hospital=async()=>{if(!rule||!mayRead(rule.read))return [];const [a,b]=await Promise.all([area(rule.area,today),area(rule.area,days[0]!)]);return figuresOf(a,b,rule.keys);};
 // Figures the statistics give for this ward or clinic itself.
 const own=async()=>!mayRead("statistics")||!["care","maternity"].includes(kind)?[]:(await Promise.all(OWN_AREAS.map(async o=>{
  const [a,b]=await Promise.all([area(o.area,today),area(o.area,days[0]!)]);return figuresOf(a,b,o.keys,{dim:o.dim,names:[d.code,d.name]});}))).flat();
 const waiting=async()=>{
  const module=WORK_MODULE[kind];
  if(!module||!allowed(module))return [];
  const queue="/api/clinical/triage/facility-queue?view=";
  const sources=kind==="emergency"?[{id:"queue",module,api:queue+"FACILITY_QUEUE",list:"items"},{id:"doctor",module,api:queue+"CONSULTATION_WAITING",list:"items"}]
   :kind==="laboratory"?SOURCES.laboratory:kind==="imaging"?SOURCES.imaging:kind==="pharmacy"?SOURCES.pharmacy.filter(s=>s.id==="queue"):SOURCES.bloodbank.filter(s=>s.id==="units-AVAILABLE"||s.id==="units-RESERVED");
  const reads:Reads={};
  await Promise.all(sources.map(async s=>{
   try{const r=await get1(s.api);const body:unknown=await r.json().catch(()=>null);
    const got=readPhase(r.status,body,s);if(got.phase==="unavailable")failed=true;
    // The triage queue says itself when it is cut.
    reads[s.id]=kind==="emergency"&&(body as {truncated?:boolean}|null)?.truncated?{...got,capped:true}:got;
   }catch{failed=true;}}));
  return waitingOf(kind,reads,Date.now());
 };
 const money=async():Promise<Money[]>=>{
  if(kind!=="money"||!mayRead("billing"))return [];
  const get=async(path:string)=>{try{const r=await get1("/api/billing-and-cashier/proxy/"+path);return r.ok?await r.json() as unknown:note(r.status);}catch{failed=true;return null;}};
  const [totals,list,setup]=await Promise.all([get("payments/totals?days=7"),get("config/currencies"),get("settings")]);
  const digits=decimalsFromCurrencyList(list);
  // An amount whose currency has no known number of decimals is left out rather than shown a hundred times too large.
  return totalsOf(totals).flatMap((c:CurrencyTotals)=>{const n=digits[c.currency];if(n===undefined)return [];
   return [{currency:c.currency,today:c.receivedMinor,week:c.byDay.reduce((s,x)=>s+x.amountMinor,0),digits:n,names:{en:currencyDisplayName(setup,c.currency,"en"),fr:currencyDisplayName(setup,c.currency,"fr")}}];});
 };
 const [shifts,covered,done,h,o,w,m]=await Promise.all([Promise.all(days.map(duty)),cover(),tasks(),hospital(),own(),waiting(),money()]);
 const last=shifts[shifts.length-1];
 return {days:teamDays(days,shifts,covered,facilityDayOf),now:last?teamNow(last):null,tasks:done,hospital:h,own:o,waiting:w,money:m,failed,...(notSetUp?{notSetUp}:{})};
}

function Tile({icon:Icon,label,value,tone}:{icon:LucideIcon;label:string;value:ReactNode;tone?:"ok"|"warn"}){
 return <div className={tone?`cx-kpi ${tone}`:"cx-kpi"}><span aria-hidden="true"><Icon/></span><div><small>{label}</small><b>{value}</b></div></div>;
}

export function DepartmentResults({d}:{d:MyDepartment}){
 const {t,lang}=usePeople();
 const access=useContext(ViewerAccess),{timeZone}=useFacilityProfile();
 const [state,setState]=useState<{id:string;data:Results|null}>({id:d.id,data:null});const [tick,setTick]=useState(0);
 useEffect(()=>{
  const c=new AbortController();
  void loadResults(d,m=>access?.[m]==="available"||access?.[m]==="check",c.signal).then(data=>{if(!c.signal.aborted)setState({id:d.id,data});});
  return()=>c.abort();
 },[d.id,tick,timeZone]);// eslint-disable-line react-hooks/exhaustive-deps
 const r=state.id===d.id?state.data:null;
 return r?<ResultsView r={r} name={departmentName(d.name,lang)} again={()=>setTick(n=>n+1)}/>:<p className="fnote" role="status">{t("Loading…","Chargement…")}</p>;
}
/** What was read, in words and tables. */
export function ResultsView({r,again,name=""}:{r:Results;again:()=>void;/** The department, for the paper. */name?:string}){
 const {t,lang}=usePeople();
 const number=(v:string|number|null)=>v===null?"—":Number.isFinite(Number(v))?Number(v).toLocaleString(lang==="fr"?"fr-FR":"en-GB",{maximumFractionDigits:1}):String(v);
 const least=(n:number,more:boolean)=>more?t("at least ","au moins ")+number(n):number(n);
 const day=t("Today","Aujourd’hui"),week=t("Last 7 days","7 derniers jours");
 const nobodyPlanned=!r.days.some(x=>x.planned>0||x.open!==null),k=r.tasks;
 const work=(rows:Figure[],label:string)=><DwTable label={label} cols={[t("Figure","Chiffre"),day,week]} keys={rows.map(f=>f.key)} rows={rows.map(f=>[lang==="fr"?f.fr:f.en,number(f.today),number(f.week)])}/>;
 // The paper shows the tables of this page: the team, and every figure in one table.
 const word=(x:{fr:string;en:string})=>lang==="fr"?x.fr:x.en,all=t("Whole hospital","Tout l’hôpital"),own=t("Department","Service");
 const figures:string[][]=[
  ...(k&&(k.open||k.week.done)?[[t("Tasks open now","Tâches ouvertes"),own,number(k.open),"—"],[t("Tasks late now","Tâches en retard"),own,number(k.overdue),"—"],[t("Tasks finished","Tâches terminées"),own,least(k.today.done,k.atLeast),least(k.week.done,k.atLeast)],[t("Tasks finished after the due time","Tâches terminées après l’échéance"),own,least(k.today.late,k.atLeast),least(k.week.late,k.atLeast)]]:[]),
  ...r.waiting.map(x=>[`${word(x)} (${t("now","maintenant")})`,all,least(x.count,x.atLeast),"—"]),
  ...r.own.map(f=>[word(f),own,number(f.today),number(f.week)]),...r.hospital.map(f=>[word(f),all,number(f.today),number(f.week)]),
  ...r.money.map(x=>[t("Money received","Encaissements"),all,...[x.today,x.week].map(n=>formatMinor(n,x.digits,x.names[lang==="fr"?"fr":"en"],lang==="fr"?"fr":"en"))])];
 return <>
  <DwTools><PrintTable label={t("Print the results","Imprimer les résultats")} name={t("Results of the department","Résultats du service")} no={[name,fmtDate(facilityToday(),lang)].filter(Boolean).join(" · ")} tables={[
   {title:t("The team, last 7 days","L’équipe, 7 derniers jours"),cols:[t("Day","Jour"),t("On the roster","Au planning"),t("On leave","En congé"),t("Shifts nobody has","Vacations sans personne"),t("Shifts below the minimum","Vacations sous le minimum")],rows:nobodyPlanned?[]:[...r.days].reverse().map(x=>[fmtDate(x.day,lang),number(x.planned),number(x.onLeave),number(x.open),number(x.short)])},
   {title:t("Figures","Chiffres"),cols:[t("Figure","Chiffre"),t("Counted for","Compté pour"),day,week],rows:figures}]}
   note={r.failed?t("Some figures could not be read, so this report is not complete.","Certains chiffres n’ont pas pu être lus ; ce rapport n’est pas complet."):undefined}/></DwTools>
  {r.failed&&<DwNote tone="warn"><p>{t("Some figures could not be read just now, so this page is not complete.","Certains chiffres n’ont pas pu être lus ; cette page n’est pas complète.")}</p>
   <Btn label={t("Try again","Réessayer")} icon={RefreshCw} onClick={again}/></DwNote>}
  {r.notSetUp&&<DwNote><p>{t("The statistics of this department are not switched on in this hospital yet, so its work figures are not shown. The administrator switches them on.","Les statistiques de ce service ne sont pas encore activées dans cet hôpital : ses chiffres d’activité ne s’affichent pas. L’administrateur les active.")}</p></DwNote>}
  {!!r.days.length&&<DwCard title={t("The team","L’équipe")}>
   {nobodyPlanned?<DwEmpty>{t("No approved roster in the last 7 days, so there is nothing to compare. Prepare the week in the Roster tab; it counts here once it is approved.","Aucun planning approuvé ces 7 derniers jours : rien à comparer. Préparez la semaine dans l’onglet Planning ; elle compte ici une fois approuvée.")}</DwEmpty>:<>
    {r.now&&<Kpis><Tile icon={UserCheck} tone="ok" label={t("At work now","Au travail maintenant")} value={number(r.now.atWork)}/>
     <Tile icon={Clock} tone={r.now.late?"warn":undefined} label={t("Expected, not clocked in","Attendus, pas pointés")} value={number(r.now.late)}/>
     <Tile icon={UserMinus} label={t("On leave today","En congé aujourd’hui")} value={number(r.now.onLeave)}/></Kpis>}
    <DwTable label={t("The team, last 7 days","L’équipe, 7 derniers jours")} cols={[t("Day","Jour"),t("On the roster","Au planning"),t("On leave","En congé"),t("Shifts nobody has","Vacations sans personne"),t("Shifts below the minimum","Vacations sous le minimum")]} keys={r.days.map(x=>x.day)}
     rows={[...r.days].reverse().map(x=>[fmtDate(x.day,lang),number(x.planned),number(x.onLeave),number(x.open),number(x.short)])}/>
    <p className="fnote">{t("A night shift counts on the day it starts.","Une vacation de nuit compte le jour où elle commence.")} {t("Late arrivals of past days are not shown: only today’s clocking is open to a head of department.","Les retards des jours passés ne s’affichent pas : seul le pointage du jour est ouvert au chef de service.")}</p></>}</DwCard>}
  {k&&<DwCard title={t("Tasks","Tâches")}>
   {!k.open&&!k.week.done?<DwEmpty>{t("No task open, and none finished in the last 7 days.","Aucune tâche ouverte, et aucune terminée ces 7 derniers jours.")}</DwEmpty>:<>
    <Kpis><Tile icon={ClipboardCheck} label={t("Open now","Ouvertes")} value={number(k.open)}/><Tile icon={Clock} tone={k.overdue?"warn":undefined} label={t("Late now","En retard")} value={number(k.overdue)}/></Kpis>
    <DwTable label={t("Tasks finished","Tâches terminées")} cols={[t("Tasks","Tâches"),day,week]} keys={["done","late"]} rows={[[t("Finished","Terminées"),least(k.today.done,k.atLeast),least(k.week.done,k.atLeast)],[t("Finished after the due time","Terminées après l’échéance"),least(k.today.late,k.atLeast),least(k.week.late,k.atLeast)]]}/></>}</DwCard>}
  {!!r.waiting.length&&<DwCard title={t("Work now","Travail en cours")}>
   <DwTable label={t("Work now","Travail en cours")} cols={[t("Figure","Chiffre"),t("Now","Maintenant")]} keys={r.waiting.map(x=>x.key)} rows={r.waiting.map(x=>[lang==="fr"?x.fr:x.en,least(x.count,x.atLeast)])}/>
   <p className="fnote">{t("Counted over the whole hospital for this kind of work.","Compté sur tout l’hôpital pour ce type de travail.")}</p></DwCard>}
  {!!r.own.length&&<DwCard title={t("Work of the department","Travail du service")}>{work(r.own,t("Work of the department","Travail du service"))}</DwCard>}
  {!!r.hospital.length&&<DwCard title={t("Work done","Travail effectué")}>{work(r.hospital,t("Work done","Travail effectué"))}
   <p className="fnote">{t("Counted over the whole hospital for this kind of work.","Compté sur tout l’hôpital pour ce type de travail.")}</p></DwCard>}
  {!!r.money.length&&<DwCard title={t("Money received","Encaissements")}><DwTable label={t("Money received","Encaissements")} cols={[t("Currency","Devise"),day,week]} keys={r.money.map(x=>x.currency)} rows={r.money.map(x=>[x.names[lang==="fr"?"fr":"en"],...[x.today,x.week].map(n=>formatMinor(n,x.digits,x.names[lang==="fr"?"fr":"en"],lang==="fr"?"fr":"en"))])}/>
   <p className="fnote">{t("Payments and deposits of the whole hospital, before money given back.","Paiements et acomptes de tout l’hôpital, avant remboursements.")}</p></DwCard>}
  {!r.days.length&&!k&&!r.waiting.length&&!r.own.length&&!r.hospital.length&&!r.money.length&&!r.failed&&!r.notSetUp&&<DwEmpty>{t("There are no figures your job may read for this department.","Aucun chiffre de ce service n’est ouvert à votre poste.")}</DwEmpty>}
 </>;
}
