"use client";
/**
 * Team & roster, exactly as drawn (2-doctor.html, menu "Team & roster", 13 Dec 2026): Messages under the head, the head "Team & roster" with the
 * department, the tabs On duty now / Week roster / All staff / Cover & swaps, the lists (Staff, Area, Shift today, Phone, Action: Assign task;
 * the week grid with Print roster; My swap requests with Ask for a swap) and "Who is on this week".
 *
 * Reads (HR, M24): the staff directory (/api/hr/proxy/staff-directory), the shifts of every published roster of this week (at most 8, as on the nurse's page;
 * the page says so when there are more) and who is on approved leave today (rosters/shifts): that person is not on duty, whatever the roster says.
 * Area is the department; Phone is the WORK phone only, when the hospital setting staff_work_phone_in_directory is on (never a personal number). Cover & swaps: the doctor's own staff record (me/profile), the swap requests that name it
 * (GET roster-swaps?staffId=) and Ask for a swap (POST roster-swaps, one idempotency key per request; the server checks it is the caller's own
 * shift and a roster reviewer decides).
 */
import {useEffect,useMemo,useState} from "react";
import {CalendarDays,Clock,MapPin,MessageSquare,MousePointerClick,Phone,Printer,Repeat,User,UsersRound,ListChecks} from "lucide-react";
import {cachedGetJson} from "../../../../lib/request-cache.mjs";
import {facilityDay} from "../../../../lib/facility-format";
import {facilityToday,showTime,useFacilityProfile} from "../../../../lib/facility-profile";
import {useJsonRead} from "../DrawnMore";
import {Btn,Card,Chart,Charts,Cols,Drawer,Field,Head,ListBar,Page,Panel,Table,Tabs,Unread,Who,cx,dayWords,fill,matches,useLang,useToast,type Lang} from "./Kit";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {useStaffDirectory} from "../../../../lib/hr/staff-directory";
import {NewTask} from "./DoctorTasks";
import {call,newKey} from "../../../../lib/hr/client";
import {printDocument} from "../../../print/PrintPreview";
import {departmentName,jobTitle} from "../../../../lib/service-names";
import {ON_LEAVE,shiftsOnLeave} from "../../../../lib/hr/on-leave";


type Staff={id:string;name:string;role:string;department:string;phone:string};
type Roster={id:string;unit:string;start:string;end:string};
type Shift={id:string;staffId:string|null;startsAt:string;endsAt:string|null;onLeave?:boolean};
/** The rosters read for one page, as on the nurse's page. */
const MOST_ROSTERS=8;
const items=(body:unknown)=>body&&typeof body==="object"&&Array.isArray((body as {items?:unknown}).items)?((body as {items:unknown[]}).items.filter(x=>!!x&&typeof x==="object") as Record<string,unknown>[]):null;
const str=(v:unknown)=>typeof v==="string"?v:"";
function parseStaff(body:unknown):Staff[]|null{const l=items(body);return l?l.map(x=>({id:str(x.id),name:str(x.displayName),role:str(x.role),department:str(x.department),phone:str(x.workPhone)})).filter(x=>x.id&&x.name):null;}
function parseRosters(body:unknown):Roster[]|null{const l=items(body);return l?l.map(x=>({id:str(x.id),unit:str(x.departmentCode),start:str(x.periodStart).slice(0,10),end:str(x.periodEnd).slice(0,10)})).filter(x=>x.id):null;}
type Tab="duty"|"week"|"all"|"cover";
type Swap={id:string;startsAt:string;endsAt:string|null;status:string;colleague:string};
const SWAP_STATE={en:{REQUESTED:"Waiting",APPROVED:"Approved",REJECTED:"Refused",CANCELLED:"Cancelled"},fr:{REQUESTED:"En attente",APPROVED:"Approuvée",REJECTED:"Refusée",CANCELLED:"Annulée"}} as const;
const TEXT={
 en:{title:"Team & roster",dept:"{d} department.",messages:"Messages",tabs:"Team lists",duty:"On duty now",week:"Week roster",all:"All staff",cover:"Cover & swaps",staff:"Staff",area:"Area",shift:"Shift today",
  phone:"Phone",action:"Action",assign:"Assign task",off:"Off",weekOf:"Week of {d}",print:"Print roster",mySwaps:"My swap requests",askSwap:"Ask for a swap",date:"Date",myShift:"My shift",coverBy:"Cover by",state:"State",
  chart:"Who is on this week",people:"people",what:"the staff and the roster",noArea:"No department is recorded for this person in the staff directory.",noTask:"Not available yet: a doctor's task to a colleague has no service.",
  noSwap:"Your swap requests could not be read. This does not mean there are none.",noSwaps:"No swap request.",swapShift:"Shift to give",swapTo:"Colleague who covers",swapWhy:"Reason (at least 5 characters)",swapSend:"Send the request",swapSent:"Swap request sent. A roster reviewer decides.",swapFailed:"Not sent: ",noOwn:"Your account is not linked to a staff record, so no swap can be asked.",noShift:"You have no shift on the current published roster.",noMsg:"Not available yet: messages have no service.",noRoster:"No published roster covers today.",moreRosters:"Not every roster is shown: more than {n} are published for this week.",roster:"Department roster",printNow:"Print"},
 fr:{title:"Équipe et planning",dept:"Service de {d}.",messages:"Messages",tabs:"Listes de l’équipe",duty:"En service maintenant",week:"Planning de la semaine",all:"Tout le personnel",cover:"Remplacements et échanges",staff:"Personnel",area:"Zone",shift:"Poste aujourd’hui",
  phone:"Téléphone",action:"Action",assign:"Attribuer une tâche",off:"Repos",weekOf:"Semaine du {d}",print:"Imprimer le planning",mySwaps:"Mes demandes d’échange",askSwap:"Demander un échange",date:"Date",myShift:"Mon poste",coverBy:"Remplacé par",state:"État",
  chart:"Qui est de service cette semaine",people:"personnes",what:"le personnel et le planning",noArea:"Aucun service n’est enregistré pour cette personne dans l’annuaire du personnel.",noTask:"Pas encore disponible : une tâche d’un médecin à un collègue n’a pas de service.",
  noSwap:"Vos demandes d’échange n’ont pas pu être lues. Cela ne veut pas dire qu’il n’y en a aucune.",noSwaps:"Aucune demande d’échange.",swapShift:"Garde à céder",swapTo:"Collègue qui remplace",swapWhy:"Motif (au moins 5 caractères)",swapSend:"Envoyer la demande",swapSent:"Demande d’échange envoyée. Un responsable du planning décide.",swapFailed:"Non envoyée : ",noOwn:"Votre compte n’est pas lié à une fiche du personnel : aucun échange ne peut être demandé.",noShift:"Vous n’avez aucune garde sur le planning publié en cours.",noMsg:"Pas encore disponible : la messagerie n’a pas de service.",noRoster:"Aucun planning publié ne couvre aujourd’hui.",moreRosters:"Tous les plannings ne sont pas affichés : plus de {n} sont publiés pour cette semaine.",roster:"Planning du département",printNow:"Imprimer"},
} as const;
const DAYS={en:["Sun","Mon","Tue","Wed","Thu","Fri","Sat"],fr:["dim.","lun.","mar.","mer.","jeu.","ven.","sam."]};

export function DoctorTeam({lang:asked,initialTab="duty"}:{lang?:Lang;initialTab?:Tab}){
 const hospital=useFacilityProfile();
 const lang=useLang(asked),t=TEXT[lang];
 const zone=hospital.timeZone??null,today=facilityToday();
 const staff=useJsonRead<Staff[]>("/api/hr/proxy/staff-directory",parseStaff);
 const rosters=useJsonRead<Roster[]>("/api/hr/proxy/rosters?status=PUBLISHED&size=25",parseRosters);
 const week=useMemo(()=>{const d=new Date(facilityToday(zone)+"T12:00:00"),out:{key:string;date:Date}[]=[];const mon=new Date(d.getFullYear(),d.getMonth(),d.getDate()-((d.getDay()+6)%7),12);for(let i=0;i<7;i++){const x=new Date(mon.getFullYear(),mon.getMonth(),mon.getDate()+i,12);out.push({key:facilityDay(x),date:x});}return out;},[zone]);
 // Every department's published roster of this week, those of today first.
 const ofWeek=useMemo(()=>{const all=(rosters.data??[]).filter(r=>r.start<=week[6].key&&r.end>=week[0].key),covers=(r:Roster)=>r.start<=today&&today<=r.end;return [...all.filter(covers),...all.filter(r=>!covers(r))];},[rosters.data,week,today]);
 const current=ofWeek.some(r=>r.start<=today&&today<=r.end);
 const [shifts,setShifts]=useState<Shift[]|null|"failed">(null);
 useEffect(()=>{if(!ofWeek.length){setShifts(null);return;}const c=new AbortController();
  const get=(path:string)=>cachedGetJson("/api/hr/proxy/"+path,{signal:c.signal,ttlMs:30000}) as Promise<{status:number;body:unknown}>;
  void Promise.all(ofWeek.slice(0,MOST_ROSTERS).map(r=>get("rosters/"+encodeURIComponent(r.id)).then(({status,body})=>{
   const b=status===200&&body&&typeof body==="object"?body as {shifts?:unknown}:null;
   return b&&Array.isArray(b.shifts)?{unit:r.unit,shifts:(b.shifts as Record<string,unknown>[]).filter(x=>!!x&&typeof x==="object"&&typeof x.startsAt==="string")
    .map((x):Shift=>({id:str(x.id),staffId:str(x.staffId)||null,startsAt:str(x.startsAt),endsAt:str(x.endsAt)||null,...(typeof x.onLeave==="boolean"?{onLeave:x.onLeave}:{})}))}:null;}))).then(async all=>{
   if(c.signal.aborted)return;
   const read=all.filter(x=>x!==null);
   if(read.length!==all.length){setShifts("failed");return;}
   const away=await shiftsOnLeave(read,today,zone,(unit,day)=>get("rosters/shifts?"+new URLSearchParams({unit,date:day})).then(r=>r.status===200?r.body:null));
   if(!c.signal.aborted)setShifts(read.flatMap(x=>x.shifts).map(x=>({...x,onLeave:away.has(x.id)})).sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt)));
  }).catch(()=>{if(!c.signal.aborted)setShifts("failed");});
  return()=>c.abort();},[ofWeek,today,zone]);
 const [tab,setTab]=useState<Tab>(initialTab),[q,setQ]=useState("");
 const directory=useStaffDirectory();
 const [assignTo,setAssignTo]=useState<{ref:string;name:string}|null>(null);
 const [toast,say]=useToast();
 const [now]=useState(()=>Date.now());
 const [own,setOwn]=useState<string|null>(null),[ownDept,setOwnDept]=useState("");
 const [swaps,setSwaps]=useState<Swap[]|null|"failed">(null);
 const [ask,setAsk]=useState(false),[swapTick,setSwapTick]=useState(0);
 // The reader's own record: the department of the heading, and whose swaps these are.
 useEffect(()=>{const c=new AbortController();
  void call<{linked:boolean;employment?:{id?:string;departmentName?:string|null}}>("GET","me/profile",{signal:c.signal}).then(r=>{if(c.signal.aborted)return;setOwnDept(r.ok&&r.data.linked?str(r.data.employment?.departmentName).trim():"");setOwn(r.ok&&r.data.linked&&typeof r.data.employment?.id==="string"?r.data.employment.id:"");});
  return()=>c.abort();},[]);
 useEffect(()=>{if(tab!=="cover"||own===null)return;if(!own){setSwaps("failed");return;}const c=new AbortController();
  void call<{items?:Record<string,unknown>[]}>("GET","roster-swaps",{query:{staffId:own,size:50},signal:c.signal}).then(r=>{if(c.signal.aborted)return;
   setSwaps(r.ok&&Array.isArray(r.data.items)?r.data.items.map(x=>({id:str(x.id),startsAt:str(x.startsAt),endsAt:str(x.endsAt)||null,status:str(x.status),
    colleague:str(x.staffId)===own?[str(x.colleagueGivenName),str(x.colleagueFamilyName)].filter(Boolean).join(" "):[str(x.givenName),str(x.familyName)].filter(Boolean).join(" ")})):"failed");});
  return()=>c.abort();},[tab,own,swapTick]);
 const list=Array.isArray(shifts)?shifts:[];
 const people=staff.data??[];
 const span=(x:Shift)=>showTime(x.startsAt,{part:"time"})+(x.endsAt?"–"+showTime(x.endsAt,{part:"time"}):"");
 /** What a person does on one day: the hours of every shift, "On leave", or "Off". */
 const onDay=(id:string,day:string)=>{const found=list.filter(x=>x.staffId===id&&facilityDay(x.startsAt,zone)===day),works=found.filter(x=>!x.onLeave);return works.length?works.map(span).join(", "):found.length?ON_LEAVE[lang]:t.off;};
 const job=(p:Staff)=>jobTitle(p.role,lang),area=(p:Staff)=>departmentName(p.department,lang);
 const onDuty=people.filter(p=>list.some(x=>x.staffId===p.id&&!x.onLeave&&Date.parse(x.startsAt)<=now&&(!x.endsAt||Date.parse(x.endsAt)>now)));
 const dept=departmentName(ownDept||people.find(p=>p.id===own)?.department||"",lang);
 const mine=own?list.filter(x=>x.staffId===own&&Date.parse(x.startsAt)>now):[];
 const ready=staff.phase==="ready";
 const rows=(tab==="duty"?onDuty:people).filter(p=>matches(q,p.name,p.role,job(p)));
 const staffTable=<Table lang={lang} caption={tab==="duty"?t.duty:t.all} empty={rows.length===0} cols={[{icon:User,label:t.staff},{icon:MapPin,label:t.area},{icon:Clock,label:t.shift},{icon:Phone,label:t.phone},{icon:MousePointerClick,label:t.action}]}>
  {rows.map(p=><tr key={p.id}><td><Who name={p.name} line={job(p)}/></td><td>{area(p)||<><span aria-hidden="true">—</span><span className={cx.why}>{t.noArea}</span></>}</td>
   <td>{onDay(p.id,today)}</td><td>{p.phone?<a href={"tel:"+p.phone.replace(/[^0-9+]/g,"")} className="tabular">{p.phone}</a>:<span aria-hidden="true">—</span>}</td><td><span data-row-actions=""><Btn primary icon={ListChecks} onClick={()=>{const ref=directory.find(p.id)?.userRef??null;setAssignTo(ref?{ref,name:p.name}:null);}}>{t.assign}</Btn></span></td></tr>)}
 </Table>;
 const weekTable=<Table lang={lang} caption={t.week} empty={people.length===0} cols={[{icon:User,label:t.staff},...week.map(d=>({icon:CalendarDays,label:DAYS[lang][d.date.getDay()]+" "+d.date.getDate()}))]}>
  {people.filter(p=>matches(q,p.name,p.role,job(p))).map(p=><tr key={p.id}><td><Who name={p.name} line={job(p)}/></td>{week.map(d=><td key={d.key}>{onDay(p.id,d.key)}</td>)}</tr>)}
 </Table>;
 const print=()=>printDocument({kind:"list",title:t.roster,period:fill(t.weekOf,{d:dayWords(week[0].key,lang)}),filters:dept?[dept]:undefined,orientation:"landscape",record:{kind:"DUTY_ROSTER",ref:"ROSTER-"+week[0].key},
  sections:[{type:"table",columns:[t.staff,...week.map(d=>({label:DAYS[lang][d.date.getDay()]+" "+d.date.getDate(),align:"center" as const,nowrap:true}))],
   rows:people.filter(p=>matches(q,p.name,p.role,job(p))).map(p=>[{text:p.name,strong:true,note:job(p)},...week.map(d=>onDay(p.id,d.key))])}]},lang);
 return <Page data-drawn-doctor="team">
  <Head icon={UsersRound} title={t.title} line={dept?fill(t.dept,{d:dept}):undefined} id="tm-title" actions={<Btn icon={MessageSquare} href={screenPath("M37-S03")}>{t.messages}</Btn>}/>
  {/* Page buttons under the title, at the right (drawn .mc-actions). */}
  <Tabs variant="screens" idPrefix="tm" label={t.tabs} active={tab} onChange={setTab} tabs={[
   {key:"duty",label:t.duty,icon:Clock,count:ready&&Array.isArray(shifts)?onDuty.length:null},{key:"week",label:t.week,icon:CalendarDays},{key:"all",label:t.all,icon:UsersRound,count:ready?people.length:null},{key:"cover",label:t.cover,icon:Repeat}]}/>
  <Panel idPrefix="tm" active={tab}>
   {tab==="cover"?<Card icon={Repeat} title={t.mySwaps} id="tm-swaps" actions={<Btn primary icon={Repeat} onClick={own&&mine.length?()=>setAsk(true):undefined} why={own===""?t.noOwn:own&&!mine.length?t.noShift:null}>{t.askSwap}</Btn>}>
     {swaps==="failed"?<p className={cx.empty}>{t.noSwap}</p>:swaps===null?<p className={cx.empty}>…</p>:
     <Table lang={lang} caption={t.mySwaps} empty={!swaps.length} cols={[{icon:CalendarDays,label:t.date},{icon:Clock,label:t.myShift},{icon:User,label:t.coverBy},{icon:ListChecks,label:t.state}]}>
      {swaps.map(w=><tr key={w.id}><td>{dayWords(facilityDay(w.startsAt,zone),lang)}</td><td>{showTime(w.startsAt,{part:"time"})+(w.endsAt?"–"+showTime(w.endsAt,{part:"time"}):"")}</td><td>{w.colleague||"—"}</td><td>{SWAP_STATE[lang][w.status as keyof typeof SWAP_STATE.en]??w.status}</td></tr>)}
     </Table>}</Card>
   :<Card icon={tab==="week"?CalendarDays:Clock} title={tab==="week"?fill(t.weekOf,{d:dayWords(week[0].key,lang,false)}):tab==="duty"?t.duty:t.all} id="tm-list" actions={tab==="week"?<Btn icon={Printer} onClick={print}>{t.print}</Btn>:undefined}>
     <ListBar q={q} onQ={setQ} shown={rows.length} total={tab==="duty"?onDuty.length:people.length} lang={lang}/>
     <Unread phase={staff.phase} lang={lang} what={t.what}/>
     {rosters.phase==="ready"&&!current&&<p className={cx.empty}>{t.noRoster}</p>}
     {ofWeek.length>MOST_ROSTERS&&<p className={cx.empty} role="status">{fill(t.moreRosters,{n:String(MOST_ROSTERS)})}</p>}
     {ready&&(tab==="week"?weekTable:staffTable)}
    </Card>}
  </Panel>
  {ready&&Array.isArray(shifts)&&<Charts label={t.chart}><Chart icon={CalendarDays} title={t.chart}>
   <Cols label={t.chart} rows={week.map(d=>({key:d.key,label:DAYS[lang][d.date.getDay()],value:new Set(list.filter(x=>!x.onLeave&&facilityDay(x.startsAt,zone)===d.key).map(x=>x.staffId)).size,tone:d.key===facilityDay(new Date(),zone)?"navy" as const:"blue" as const}))}/></Chart></Charts>}
  <div className={cx.end}/>
  {assignTo&&<NewTask lang={lang} people={directory.entries.filter(e=>e.userRef).map(e=>({ref:e.userRef!,name:e.displayName}))} prefill={{assignee:assignTo.ref}} onClose={()=>setAssignTo(null)} onDone={m=>{setAssignTo(null);say(m);}}/>}
  {toast}
  {ask&&own&&<SwapForm lang={lang} own={own} shifts={mine} people={people.filter(p=>p.id!==own)} span={span} zone={zone} onClose={()=>setAsk(false)} onDone={m=>{setAsk(false);say(m);setSwapTick(n=>n+1);}}/>}
 </Page>;
}
/** Ask for a swap: one of the doctor's own coming shifts, the colleague, the reason. One idempotency key per open form (a retry after a lost reply makes no duplicate). */
function SwapForm({lang,own,shifts,people,span,zone,onClose,onDone}:{lang:Lang;own:string;shifts:Shift[];people:Staff[];span:(x:Shift)=>string;zone:string|null;onClose:()=>void;onDone:(m:string)=>void}){
 const t=TEXT[lang];
 const [key]=useState(()=>newKey());
 const [shift,setShift]=useState(shifts[0]?.id??""),[to,setTo]=useState(""),[why,setWhy]=useState(""),[busy,setBusy]=useState(false),[err,setErr]=useState("");
 const ok=!!shift&&!!to&&why.trim().length>=5&&why.trim().length<=300;
 const send=async()=>{if(!ok||busy)return;setBusy(true);setErr("");
  const r=await call("POST","roster-swaps",{key,body:{staffId:own,shiftId:shift,colleagueStaffId:to,reason:why.trim()}});
  setBusy(false);if(r.ok)onDone(t.swapSent);else setErr(t.swapFailed+r.code);};
 return <Drawer title={t.askSwap} onClose={onClose} lang={lang}>
  <Field id="tm-sw-shift" label={t.swapShift}><select id="tm-sw-shift" className={cx.in} value={shift} onChange={e=>setShift(e.target.value)}>{shifts.map(x=><option key={x.id} value={x.id}>{dayWords(facilityDay(x.startsAt,zone),lang)+" · "+span(x)}</option>)}</select></Field>
  <Field id="tm-sw-to" label={t.swapTo}><select id="tm-sw-to" className={cx.in} value={to} onChange={e=>setTo(e.target.value)}><option value="">—</option>{people.map(p=><option key={p.id} value={p.id}>{p.name}{p.role?" · "+p.role:""}</option>)}</select></Field>
  <Field id="tm-sw-why" label={t.swapWhy}><textarea id="tm-sw-why" className={cx.in} value={why} maxLength={300} onChange={e=>setWhy(e.target.value)}/></Field>
  {err&&<p role="alert" className={cx.why}>{err}</p>}
  <Btn primary icon={Repeat} onClick={()=>void send()} busy={busy}>{t.swapSend}</Btn>
 </Drawer>;
}
export default DoctorTeam;
