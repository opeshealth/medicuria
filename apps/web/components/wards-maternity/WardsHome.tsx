"use client";
/**
 * "My work" of the five ward roles of 14-wards-maternity.html (Ward nurse, Ward manager, Ward doctor, Midwife, Admissions clerk), drawn as the
 * drawing does: welcome block with three big buttons, four count tiles, the role's main list, then "Beds used by ward" and "Needs attention".
 * Beds, patients and overdue rounds are read from the bed board (occupancy and board reads); discharges to authorise from M04 adt/outcomes and
 * vital-sign alerts from M06 observation alerts. Women in labour (midwife) come from the maternity service. Requests
 * waiting for a bed come from M04 adt/admission-requests (V1163): approval first (Open), then Give a bed. A list that cannot be read says so.
 */
import {RESULTS_GO_TO,resultsDoctor,stayReason,type StayReasonRead} from "../../lib/beds/stay-reason";
import {readOpenAlerts} from "../../lib/nursing/patient-alerts.mjs";
import {Bed,BedDouble,Clock,DoorOpen,HeartPulse,NotebookPen,Play,Siren,UserPlus,Users} from "lucide-react";
import {BedMark} from "../ui/BedMark";
import Link from "next/link";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {bff} from "../../lib/clinical-bff";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {readBoards} from "../../lib/beds/read-boards";
import {facilityDay} from "../../lib/facility-format";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {alertVerdict,listState} from "../../lib/dashboards/alert-verdict.mjs";
import {maternity,type Birth,type Labour} from "../../lib/maternity/client";
import {motherNeedsLook} from "../../lib/maternity/birth-reading";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {WardRecordLink} from "../beds/WardRecordLink";
import {StateMessage} from "../dashboards/kit";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {Bars,Card,Empty,Kpis,Pill,Table,glassClass} from "../drawn-work/DrawnWork";
import {DueRow,Grid2,Hero,HeroLink,NotConnected,Stack,pick,type L} from "../drawn-work/DrawnKit";
import {w14} from "../drawn-work/words14";
import {WardShell} from "./WardShell";
import {useWardNames} from "./use-ward-names";
import {PageMore} from "../dashboards/doctor/PageMore";
import {askForAttendance} from "../app-shell/HomeOrWorkday";
import {WARD_ROUTES,wardViewPath} from "./ward-routes";
import {NO_WARDS} from "./ward-words";
import {useMayRead} from "../../lib/app-shell/viewer-access";

import {wardRoleFor,type WardRole} from "./ward-routes";
export {wardRoleFor,type WardRole};
const roleWord:Record<WardRole,[string,string]>={nurse:["Ward nurse","Infirmier de service"],manager:["Ward manager","Cadre de service"],doctor:["Ward doctor","Médecin de service"],midwife:["Midwife","Sage-femme"],clerk:["Admissions clerk","Agent des admissions"]};

type WardRow={wardId:string;ward:string;name?:string;occupied:number;free:number;bedsInService:number};
type BedRow={bedId:string;bed:string;status:string;assignmentId:string|null;patientId:string|null;encounterId:string|null;assignedAt:string|null;nextRoundDueAt?:string|null;lastNews2?:number|null};
/** One admission waiting for approval or for a bed (GET adt/admission-requests). */
type BedRequest={encounterId:string;patientId:string;state:"AWAITING_APPROVAL"|"WAITING_FOR_BED";wardAsked:string|null;reason:string|null;ownRequest:boolean};
type Phase="loading"|"ready"|"denied"|"unavailable";

/**
 * Home of each ward job: beds, patients, alerts and discharges. The bed boards of all wards are read, a few at a time; one that could not be read is named.
 */
export function WardRoleHome({role,user}:{role:WardRole;user?:string|null}){
 const profile=useFacilityProfile();
 const [lang]=useShellLanguage();const l:L=lang==="fr"?"fr":"en";const w=(s:string)=>w14(l,s);
 const [phase,setPhase]=useState<Phase>("loading");
 const [wards,setWards]=useState<WardRow[]>([]);
 const [beds,setBeds]=useState<(BedRow&{wardLabel:string})[]>([]);
 const [unreadWards,setUnreadWards]=useState<string[]>([]);
 /** The boards read last, per ward: a ward that does not answer on a later beat keeps its patients on the page, and is named as not read. */
 const boardsRead=useRef<Record<string,BedRow[]>>({});const wardNames=useRef<string[]>([]);
 const load=useCallback(async()=>{
  const occ=await bff<{wards:WardRow[]}>("beds","GET","occupancy");
  if(!occ.ok){
   if(occ.status===401||occ.status===403){setPhase("denied");return;}
   // The patients already on the page stay; the wards are named as not read.
   setPhase(p=>p==="ready"?p:"unavailable");setUnreadWards(u=>wardNames.current.length?wardNames.current:u);return;
  }
  const ws=Array.isArray(occ.data.wards)?occ.data.wards:[];
  const all:(BedRow&{wardLabel:string})[]=[];
  const boards=await readBoards(ws.map(x=>x.wardId),id=>bff<{beds:BedRow[]}>("beds","GET","board/"+id));
  ws.forEach((x,i)=>{if(boards[i])boardsRead.current[x.wardId]=boards[i]!;for(const bed of boardsRead.current[x.wardId]??[])all.push({...bed,wardLabel:x.ward});});
  setUnreadWards(ws.filter((_,i)=>boards[i]===null).map(x=>x.name||x.ward));
  wardNames.current=ws.map(x=>x.name||x.ward);setWards(ws);setBeds(all);setPhase("ready");
 },[]);
 /** Every ward not read now was read earlier on this page: its patients are still listed, as they were then. */
 const unreadKept=wards.filter(x=>unreadWards.includes(x.name||x.ward)).every(x=>boardsRead.current[x.wardId]);
 useEffect(()=>{void load();},[load]);
 useAutoRefresh(load,phase!=="loading"&&phase!=="denied");
/* M06 unresolved observation alerts of the facility and M04 outcomes awaiting a second person. Each read is optional: a refusal or a failure
    keeps the drawn line saying so, never an empty list or a zero. */
 const [alerts,setAlerts]=useState<{alertId:string;patientId:string;kind:string;reason:string|null}[]|"off"|null>(null);
 const [toAuthorise,setToAuthorise]=useState<number|null>(null),mayOutcomes=useMayRead("bedOutcomes");
 const [turn,setTurn]=useState(0);useAutoRefresh(()=>setTurn(x=>x+1),phase!=="denied");
 useEffect(()=>{
  let live=true;
  void (async()=>{
   try{
    // The service gives them oldest first, a page at a time: every page is read, and the newest stand first.
    const all=await readOpenAlerts() as {alertId:string;patientId:string;kind:string;reason:string|null;raisedAt?:string}[]|null;
    if(live)setAlerts(all?all.filter(a=>typeof a?.alertId==="string"&&typeof a?.patientId==="string").sort((a,b)=>String(b.raisedAt??"").localeCompare(String(a.raisedAt??""))):"off");
   }catch{if(live)setAlerts("off");}
   if(!mayOutcomes)return;// a job that neither proposes nor confirms a discharge does not ask for the list
   const o=await bff<{items:unknown[]}>("beds","GET","outcomes-pending");
   if(live)setToAuthorise(o.ok&&Array.isArray(o.data?.items)?o.data.items.length:null);
  })();
  return()=>{live=false;};
 },[mayOutcomes,turn]);
 /* Admissions asked for and not yet in a bed. "off": not readable for this role or not answered; never shown as nobody waiting. */
 const [requests,setRequests]=useState<BedRequest[]|"off"|null>(null);
 useEffect(()=>{
  let live=true;
  void bff<{items:BedRequest[]}>("beds","GET","admission-requests").then(r=>{if(live)setRequests(r.ok&&Array.isArray(r.data?.items)?r.data.items:"off");});
  return()=>{live=false;};
 },[turn]);
 const requestWho=usePatientIdentities(role==="clerk"&&Array.isArray(requests)?requests.map(x=>x.patientId):[]);
 // The clerk is never given the maternity lists; any other job only when it holds the right to read them. The page then says so instead of asking.
 const mayMaternity=useMayRead("maternity"),readsMaternity=role!=="clerk"&&mayMaternity,writesMaternity=useMayRead("maternityForms")&&role!=="clerk";
 /* Mothers to check now (blood loss at the limit, or placenta not complete) after a birth of the last 24 hours, for everyone who may read maternity. */
 const [mothers,setMothers]=useState<Birth[]>([]);
 const [mothersRead,setMothersRead]=useState<"off"|"read"|null>(null);
 const loadMothers=useCallback(async()=>{
  const r=await maternity<{items:Birth[]}>("GET","births");const items=r.ok&&Array.isArray(r.data?.items)?r.data.items:null;
  setMothers(items?items.filter(b=>motherNeedsLook(b,Date.now())):[]);setMothersRead(items?"read":"off");
 },[]);
 useEffect(()=>{if(readsMaternity)void loadMothers();},[readsMaternity,loadMothers]);
 /* Women in labour (the midwife's list, and the danger signs under "Needs attention" for the nurse, the manager and the doctor), from the maternity service (V524/V900). A refusal or failure keeps the drawn place with one honest line. */
 const [labours,setLabours]=useState<Labour[]|"off"|null>(null);
 const loadLabours=useCallback(async()=>{
  const r=await maternity<{items:Labour[]}>("GET","labours",{query:{state:"ACTIVE"}});
  setLabours(r.ok&&Array.isArray(r.data?.items)?r.data.items:"off");
 },[]);
 useEffect(()=>{
  if(readsMaternity)void loadLabours();else if(role!=="clerk")setLabours("off");
 },[role,readsMaternity,loadLabours]);
 // Women in labour and mothers after birth are read again on the common beat; a failed read says so.
 useAutoRefresh(()=>Promise.all([loadLabours(),loadMothers()]),readsMaternity);
 const labourWho=usePatientIdentities([...(Array.isArray(labours)?labours.map(x=>x.patientId):[]),...mothers.map(b=>b.motherPatientId)]);
 const alertWho=usePatientIdentities(Array.isArray(alerts)?alerts.map(a=>a.patientId):[]);
 const occupied=useMemo(()=>beds.filter(b=>b.patientId&&b.assignmentId),[beds]);
 const identities=usePatientIdentities(occupied.map(b=>b.patientId as string));
 /* The drawn Reason column: the admission reason with the responsible doctor under it, from each stay's details (GET beds stay-details, the read
    the ward record uses). Read four at a time; a stay whose details cannot be read keeps "—". */
 const staff=useWardNames();
 const [stayWhy,setStayWhy]=useState<Record<string,{reason:string;doctor:string|null;results:string|null}>>({});
 // The reasons are read again only when another patient lies in a bed, not on every beat.
 const stayKey=[...new Set(occupied.map(b=>b.encounterId).filter((x):x is string=>!!x))].sort().join(",");
 useEffect(()=>{
  let live=true;const ids=stayKey?stayKey.split(","):[];
  void (async()=>{
   const found:Record<string,{reason:string;doctor:string|null;results:string|null}>={};
   for(let i=0;i<ids.length;i+=4){
    await Promise.all(ids.slice(i,i+4).map(async id=>{
     const r=await bff<StayReasonRead&{visitDoctorId?:string|null;details?:{responsibleDoctorId?:string|null;visitDoctorId?:string|null}|null}>("beds","GET","stay-details/"+id.toLowerCase());
     const why=r.ok?stayReason(r.data):null,doctor=r.ok?r.data?.details?r.data.details.responsibleDoctorId:r.data?.visitDoctorId:null;
     if(why)found[id]={reason:why,doctor:typeof doctor==="string"?doctor:null,results:r.ok?resultsDoctor(r.data?.details):null};
    }));
    if(!live)return;
   }
   if(live)setStayWhy(found);
  })();
  return()=>{live=false;};
 },[stayKey]);
 const who=(id:string|null)=>id?patientLabel(identities[id],l):"—";
 const now=Date.now();
 // 24 hours, not the calendar day: a mother who gave birth just before midnight stays on the list.
 const mothersToday=mothers.filter(b=>now-Date.parse(b.bornAt)<86_400_000);
 const labourDanger=Array.isArray(labours)?labours.filter(x=>x.lastAlert||x.theatreCalledAt):[];
 const overdue=occupied.filter(b=>b.nextRoundDueAt&&Date.parse(b.nextRoundDueAt)<now);
 // T8: "Nothing urgent" only when vital-sign alerts, women in labour and today's mothers were all read (maternity counts only for a job that may read it; the card says when it may not).
 const attn=alertVerdict([listState(alerts),phase==="loading"?"loading" as const:phase!=="ready"||unreadWards.length>0?"unread" as const:"ok" as const,...(!readsMaternity?[]:[listState(labours),mothersRead===null?"loading" as const:mothersRead==="off"?"unread" as const:"ok" as const])]);
 const freeBeds=wards.reduce((n,x)=>n+x.free,0);
 const roleLine=pick(l,roleWord[role][0],roleWord[role][1]);
 const dateLine=facilityDay(Date.now(),profile.timeZone).split("-").reverse().join("/");
 // The drawing has no visible page title: the one h1 names the page "My work" in every state, as on the other drawn homes.
 const frame=(c:React.ReactNode)=><div lang={l} data-ward-home={role}><h1 id="my-work" className="visually-hidden">{pick(l,"My work","Mon travail")}</h1><WardShell glass={glassClass}>{c}</WardShell></div>;
 // The midwife's work is the women in labour: a bed board that is slow, refused or failed never closes this page to them. It is said on its own card.
 const goesOn=role==="midwife";
 if(phase==="loading"&&!goesOn)return frame(<StateMessage kind="loading" message={pick(l,"Loading the wards…","Chargement des services…")} lang={l}/>);
 if(phase==="denied"&&!goesOn)return frame(<StateMessage kind="denied" message={pick(l,"Your role cannot view the wards.","Votre rôle ne permet pas de consulter les services.")} lang={l}/>);
 if(phase==="unavailable"&&!goesOn)return frame(<StateMessage kind="unavailable" message={pick(l,"The wards could not be loaded. Nothing was changed.","Les services n'ont pas pu être chargés. Rien n'a été modifié.")} lang={l} onRetry={()=>{setPhase("loading");void load();}} retryLabel={pick(l,"Try again","Réessayer")}/>);

 // The next patient is the one whose round is latest, else the first bed with a patient: their record opens, not a board to search.
 const first=[...overdue].sort((a,b)=>Date.parse(a.nextRoundDueAt!)-Date.parse(b.nextRoundDueAt!))[0]??occupied[0];
 const recordHref=(b:BedRow)=>"/workforce/wards/views/record?"+new URLSearchParams({patientId:(b.patientId as string).toLowerCase(),bed:b.bed,...(b.encounterId?{encounter:b.encounterId.toLowerCase()}:{})}).toString();
 const m=role==="midwife",c=role==="clerk";
 const count=(n:number)=>phase==="ready"?n:phase==="loading"?"…":"—";
 // Open goes to the patient's ward record, as drawn; the record needs the patient and the stay to read and save.
 const patientRows=occupied.map(b=>({key:b.bedId,urgent:Boolean(b.nextRoundDueAt&&Date.parse(b.nextRoundDueAt)<now),cells:[
  <span key="b"><BedMark/>{b.bed}</span>,<b key="n">{who(b.patientId)}</b>,
  b.encounterId&&stayWhy[b.encounterId]?.reason?<span key="r">{stayWhy[b.encounterId].reason}{stayWhy[b.encounterId].doctor&&<><br/><small>{staff(stayWhy[b.encounterId].doctor!)}{stayWhy[b.encounterId].results&&" · "+pick(l,...RESULTS_GO_TO)+" "+staff(stayWhy[b.encounterId].results!)}</small></>}</span>:"—",
  b.nextRoundDueAt&&Date.parse(b.nextRoundDueAt)<now?<Pill key="a" tone="waiting">{pick(l,"Round overdue","Tournée en retard")}</Pill>:b.lastNews2!=null?"NEWS2 "+b.lastNews2:"—",
  <Pill key="s" tone="info">{pick(l,"Admitted","Admis")}</Pill>,
  b.patientId?<Link key="o" className="button-secondary b" style={{whiteSpace:"nowrap"}} href={recordHref(b)}><Play aria-hidden="true"/><span>{w("Open")}</span></Link>:null]}));
 return frame(<>
  <Hero welcome={w("Welcome back,")} name={user??undefined} role={roleLine+" · "+dateLine}>
   <HeroLink primary icon={m?HeartPulse:c?UserPlus:Play} label={m?w("Labour ward"):c?w("Admissions"):w("Next patient")} href={m?WARD_ROUTES.maternity+"?view=labour":c?screenPath("M04-S03"):first?recordHref(first):screenPath("M04-S04")}/>
   <HeroLink icon={BedDouble} label={w("Bed board")} href={screenPath("M04-S04")}/>
   {!c&&<HeroLink icon={m?HeartPulse:UserPlus} label={m?w("Antenatal clinic"):w("Admissions")} href={m?WARD_ROUTES.maternity+"?view=anc":screenPath("M04-S03")}/>}
   <PageMore always lang={l} items={[{key:"attendance",icon:Clock,label:pick(l,"My shifts and attendance","Mes postes et ma présence"),onClick:askForAttendance}]}/></Hero>
  <Kpis label={w("On the wards")} items={[
   // "On the wards" counts from the occupancy totals of every ward, not from the bed lists read below (those stop at 12 wards).
   {key:"on",icon:Users,label:w("On the wards"),value:count(wards.reduce((n,x)=>n+x.occupied,0)),href:screenPath("M04-S01")},
   {key:"free",icon:Bed,label:w("Free beds"),value:count(freeBeds),tone:"ok",href:screenPath("M04-S04")},
   {key:"wait",icon:Clock,label:w("Waiting for a bed"),value:Array.isArray(requests)?requests.length>=100?"100+":requests.length:"—",tone:"warn",href:screenPath("M04-S03")},
   m?{key:"lab",icon:HeartPulse,label:w("In labour"),value:Array.isArray(labours)?labours.length:"—",tone:"urg",href:WARD_ROUTES.maternity+"?view=labour"}:{key:"dc",icon:DoorOpen,label:w("Discharges to authorise"),value:toAuthorise??"—",tone:"warn",href:wardViewPath("discharges")}]}/>
  <Stack>
   {m?<Card id="wh-labour" title={w("In labour")}>
     {labours===null?<StateMessage kind="loading" message={pick(l,"Loading…","Chargement…")} lang={l}/>:
      labours==="off"?<NotConnected lang={l} why={pick(l,"Women in labour could not be read for your role.","Les femmes en travail n'ont pas pu être lues pour votre rôle.")}/>:
      labours.length===0?<Empty>{pick(l,"Nobody in labour.","Personne en travail.")}</Empty>:
      <Table caption={w("In labour")} cols={[w("Woman"),w("Since"),w("Dilation"),w("Fetal heart"),w("State"),""]} rows={labours.map(x=>({key:x.labourId,urgent:Boolean(x.lastAlert||x.theatreCalledAt),cells:[
       <b key="w">{patientLabel(labourWho[x.patientId],l)}</b>,showTime(x.startedAt),x.lastDilationCm==null?"—":x.lastDilationCm+" cm",x.lastFetalHeartRate==null?"—":String(x.lastFetalHeartRate),
       x.lastAlert?<Pill key="s" tone="waiting">{pick(l,"Out of range","Hors limites")}</Pill>:x.theatreCalledAt?<Pill key="s" tone="waiting">{w("Sent to theatre")}</Pill>:<Pill key="s" tone="info">{w("In labour")}</Pill>,
       <span key="o" className="cx-row"><Link className="button-primary b" style={{whiteSpace:"nowrap"}} href={WARD_ROUTES.maternity+"?view=labour&do=reading&id="+x.labourId}><HeartPulse aria-hidden="true"/><span>{w("Labour reading")}</span></Link>
        <Link className="button-secondary b" style={{whiteSpace:"nowrap"}} href={WARD_ROUTES.maternity+"?view=labour&id="+x.labourId}><Play aria-hidden="true"/><span>{w("Open")}</span></Link></span>]}))}/>}
    </Card>
   :c?<Card id="wh-wait" title={w("Waiting for a bed")}>
     {requests===null?<StateMessage kind="loading" message={pick(l,"Loading…","Chargement…")} lang={l}/>:
      requests==="off"?<NotConnected lang={l} why={pick(l,"The admission requests could not be read. This does not mean that nobody is waiting.","Les demandes d'admission n'ont pas pu être lues. Cela ne veut pas dire que personne n'attend.")}/>:
      requests.length===0?<Empty>{w("Nobody is waiting.")}</Empty>:
      <Table caption={w("Waiting for a bed")} cols={[w("Patient"),w("Ward asked"),w("Reason"),""]} rows={requests.map(x=>({key:x.encounterId,cells:[
       <b key="p">{patientLabel(requestWho[x.patientId],l)}</b>,x.wardAsked??"—",
       <span key="r">{x.reason??"—"}{x.state==="AWAITING_APPROVAL"&&<> <Pill tone="waiting">{x.ownRequest?pick(l,"Another person must approve","Une autre personne doit approuver"):pick(l,"To approve","À approuver")}</Pill></>}</span>,
       <span key="a" className="cx-row"><PatientTaskLink screen="M04-S03" patient={x.patientId} encounter={x.encounterId} className="button-secondary b"><Play aria-hidden="true"/><span>{w("Open")}</span></PatientTaskLink>
        {x.state==="WAITING_FOR_BED"&&<PatientTaskLink screen="M04-S04" patient={x.patientId} encounter={x.encounterId} query={{asked:x.wardAsked??undefined}} className="button-primary b"><Bed aria-hidden="true"/><span>{w("Give a bed")}</span></PatientTaskLink>}</span>]}))}/>}
    </Card>
   :<Card id="wh-pat" title={w("Patients on the ward")}>{patientRows.length===0?(unreadWards.length>0?null:<Empty>{wards.length===0?NO_WARDS[l]:w("Nobody here.")}</Empty>):<Table caption={w("Patients on the ward")} cols={[w("Bed"),w("Patient"),w("Reason"),w("Alerts"),w("State"),""]} rows={patientRows}/>}
     {/* A bed board that could not be read is named: its patients are missing from the list, the ward is not empty. */}
     {unreadWards.length>0&&<StateMessage kind="unavailable" lang={l} message={(unreadKept?pick(l,"These wards could not be read again, so what is listed for them may be old: ","Ces services n'ont pas pu être relus, ce qui est listé pour eux peut donc être ancien : "):pick(l,"These wards could not be read, so their patients are not listed: ","Ces services n'ont pas pu être lus, leurs patients ne sont donc pas listés : "))+unreadWards.join(", ")} onRetry={()=>void load()} retryLabel={pick(l,"Try again","Réessayer")}/>}{wards.length>12&&<p className="fnote">{pick(l,"Patients of the first 12 wards are listed; open the bed board for the others.","Les patients des 12 premiers services sont listés ; ouvrez le tableau des lits pour les autres.")}</p>}</Card>}
   <Grid2>
    <Card id="wh-beds" title={w("Beds used by ward")}>{phase==="loading"?<StateMessage kind="loading" message={pick(l,"Loading the wards…","Chargement des services…")} lang={l}/>
     :phase==="denied"?<p className="fnote" role="status">{pick(l,"Your job does not read the bed board.","Votre poste ne lit pas le tableau des lits.")}</p>
     :phase==="unavailable"?<StateMessage kind="unavailable" message={pick(l,"The beds could not be read.","Les lits n'ont pas pu être lus.")} lang={l} onRetry={()=>{setPhase("loading");void load();}} retryLabel={pick(l,"Try again","Réessayer")}/>
     :wards.length===0?<Empty>{w("Nothing here.")}</Empty>:<Bars label={w("Beds used by ward")} data={wards.map(x=>[x.name||x.ward,x.occupied] as [string,number])}/>}</Card>
    <Card id="wh-attn" title={w("Needs attention")}>
     {/* danger signs of maternity first: the drawing tells the doctor and the midwife at once */}
     {labourDanger.map(x=><DueRow key={x.labourId} title={patientLabel(labourWho[x.patientId],l)} sub={(x.theatreCalledAt?pick(l,"Emergency caesarean requested","Césarienne demandée")+(x.theatreIndication?" · "+x.theatreIndication:""):pick(l,"Labour reading out of range","Mesure du travail hors limites"))+" · "+w("Bed")+" "+x.bed}
      action={<span className="cx-row">{writesMaternity&&!x.theatreCalledAt&&<Link className="button-primary b" href={WARD_ROUTES.maternity+"?view=labour&do=caesarean&id="+x.labourId}><Siren aria-hidden="true"/><span>{w("Call for caesarean")}</span></Link>}<Link className="button-secondary b" href={WARD_ROUTES.maternity+"?view=labour&id="+x.labourId}><Play aria-hidden="true"/><span>{w("Open")}</span></Link></span>}/>)}
     {mothersToday.map(b=><DueRow key={b.birthId} title={patientLabel(labourWho[b.motherPatientId],l)} sub={pick(l,"Check the mother now","Voir la mère maintenant")+(b.bloodLossMl==null?"":" · "+b.bloodLossMl+" mL")}
      action={<Link className="button-secondary b" href={WARD_ROUTES.maternity+"?view=births&id="+b.birthId}><Play aria-hidden="true"/><span>{w("Open")}</span></Link>}/>)}
     {overdue.length===0&&labourDanger.length===0&&mothersToday.length===0&&!(Array.isArray(alerts)&&alerts.length>0)?(attn==="clear"?<Empty>{w("Nothing urgent.")}</Empty>:attn==="loading"?<StateMessage kind="loading" message={pick(l,"Loading…","Chargement…")} lang={l}/>:null):overdue.map(b=><DueRow key={b.bedId} title={who(b.patientId)} sub={b.bed+" · "+pick(l,"Round overdue","Tournée en retard")}
      action={b.patientId&&b.encounterId?<WardRecordLink patient={b.patientId} encounter={b.encounterId} bed={b.bed} lang={l} act="note" icon={NotebookPen} label={pick(l,"Record the round","Noter la visite")} className="button-secondary b"/>:undefined}/>)}
     {Array.isArray(alerts)&&alerts.slice(0,8).map(a=>{const b=occupied.find(x=>x.patientId?.toLowerCase()===a.patientId.toLowerCase());return <DueRow key={a.alertId} title={patientLabel(alertWho[a.patientId],l)} sub={pick(l,"Vital-sign alert","Alerte de constantes")+(a.reason?" · "+a.reason:"")}
      action={b?.encounterId?<span className="cx-row"><WardRecordLink patient={a.patientId} encounter={b.encounterId} bed={b.bed} lang={l} act="vitals" icon={HeartPulse} label={pick(l,"Vital signs","Signes vitaux")} className="button-secondary b"/><WardRecordLink patient={a.patientId} encounter={b.encounterId} bed={b.bed} lang={l} className="button-secondary b"/></span>:undefined}/>;})}
     {Array.isArray(alerts)&&alerts.length>8&&<p className="fnote">{pick(l,"The 8 newest alerts are shown. "+(alerts.length-8)+" more are waiting.","Les 8 alertes les plus récentes sont affichées. "+(alerts.length-8)+" autres attendent.")}</p>}
     {role!=="clerk"&&!readsMaternity&&<p className="fnote">{pick(l,"The danger signs of maternity are not shown to your job. The maternity team follows them.","Les signes de danger de la maternité ne sont pas montrés à votre poste. L’équipe de maternité les suit.")}</p>}
     {readsMaternity&&(labours==="off"||mothersRead==="off")&&<NotConnected lang={l} why={pick(l,"The danger signs of maternity could not be read. This does not mean there are none.","Les signes de danger de la maternité n'ont pas pu être lus. Cela ne signifie pas qu'il n'y en a pas.")}/>}
     {(unreadWards.length>0||(phase!=="ready"&&phase!=="loading"))&&<NotConnected lang={l} why={pick(l,"Overdue rounds could not be read on every ward.","Les tournées en retard n'ont pas pu être lues dans tous les services.")}/>}
     {alerts==="off"&&<NotConnected lang={l} why={pick(l,"Vital-sign alerts could not be read for your role; only overdue rounds are shown.","Les alertes de constantes n'ont pas pu être lues pour votre rôle ; seules les tournées en retard sont affichées.")}/>}
    </Card>
   </Grid2>
  </Stack></>);
}
