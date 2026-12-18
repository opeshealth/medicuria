"use client";
/**
 * Team & roster, exactly as drawn (2-doctor.html, menu "Team & roster", 13 Dec 2026): Messages above the head, the head "Team & roster" with the
 * department, the tabs On duty now / Week roster / All staff / Cover & swaps, the lists (Staff, Area, Shift today, Phone, Action: Assign task;
 * the week grid with Print roster; My swap requests with Ask for a swap) and "Who is on this week".
 *
 * Reads (HR, M24): the staff directory (/api/hr/proxy/staff-directory), the published rosters and the shifts of the roster covering today.
 * Area and phone are not sent: "—" with the reason. Assign task, Ask for a swap and Messages have no service for a doctor: drawn, disabled.
 */
import {useEffect,useMemo,useState} from "react";
import {CalendarDays,Clock,MapPin,MessageSquare,MousePointerClick,Phone,Printer,Repeat,User,UsersRound,ListChecks} from "lucide-react";
import {cachedGetJson} from "../../../../lib/request-cache.mjs";
import {facilityDay} from "../../../../lib/facility-format";
import {facilityToday,showTime,useFacilityProfile} from "../../../../lib/facility-profile";
import {useJsonRead} from "../DrawnMore";
import {Btn,Card,Chart,Charts,Cols,Drawer,Head,Links,ListBar,Page,Panel,Table,Tabs,Unread,Who,cx,dayWords,fill,matches,useLang,useToast,type Lang} from "./Kit";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {useStaffDirectory} from "../../../../lib/hr/staff-directory";
import {NewTask} from "./DoctorTasks";

type Staff={id:string;name:string;role:string;department:string};
type Roster={id:string;start:string;end:string};
type Shift={id:string;staffId:string|null;startsAt:string;endsAt:string|null};
const items=(body:unknown)=>body&&typeof body==="object"&&Array.isArray((body as {items?:unknown}).items)?((body as {items:unknown[]}).items.filter(x=>!!x&&typeof x==="object") as Record<string,unknown>[]):null;
const str=(v:unknown)=>typeof v==="string"?v:"";
function parseStaff(body:unknown):Staff[]|null{const l=items(body);return l?l.map(x=>({id:str(x.id),name:str(x.displayName),role:str(x.role),department:str(x.department)})).filter(x=>x.id&&x.name):null;}
function parseRosters(body:unknown):Roster[]|null{const l=items(body);return l?l.map(x=>({id:str(x.id),start:str(x.periodStart).slice(0,10),end:str(x.periodEnd).slice(0,10)})).filter(x=>x.id):null;}
type Tab="duty"|"week"|"all"|"cover";
const TEXT={
 en:{title:"Team & roster",dept:"{d} department.",messages:"Messages",tabs:"Team lists",duty:"On duty now",week:"Week roster",all:"All staff",cover:"Cover & swaps",staff:"Staff",area:"Area",shift:"Shift today",
  phone:"Phone",action:"Action",assign:"Assign task",off:"Off",weekOf:"Week of {d}",print:"Print roster",mySwaps:"My swap requests",askSwap:"Ask for a swap",date:"Date",myShift:"My shift",coverBy:"Cover by",state:"State",
  chart:"Who is on this week",people:"people",what:"the staff and the roster",noArea:"Not connected yet: the staff directory sends no area or phone number.",noTask:"Not connected yet: a doctor's task to a colleague has no service.",
  noSwap:"Not connected yet: swap requests have no service for a doctor.",noMsg:"Not connected yet: messages have no service.",noRoster:"No published roster covers today.",roster:"Department roster",printNow:"Print"},
 fr:{title:"Équipe et planning",dept:"Service de {d}.",messages:"Messages",tabs:"Listes de l’équipe",duty:"De garde maintenant",week:"Planning de la semaine",all:"Tout le personnel",cover:"Remplacements et échanges",staff:"Personnel",area:"Lieu",shift:"Garde du jour",
  phone:"Téléphone",action:"Action",assign:"Confier une tâche",off:"Repos",weekOf:"Semaine du {d}",print:"Imprimer le planning",mySwaps:"Mes demandes d’échange",askSwap:"Demander un échange",date:"Date",myShift:"Ma garde",coverBy:"Remplacé par",state:"État",
  chart:"Qui travaille cette semaine",people:"personnes",what:"le personnel et le planning",noArea:"Pas encore relié : l’annuaire du personnel n’envoie ni lieu ni téléphone.",noTask:"Pas encore relié : une tâche d’un médecin à un collègue n’a pas de service.",
  noSwap:"Pas encore relié : les demandes d’échange n’ont pas de service pour un médecin.",noMsg:"Pas encore relié : la messagerie n’a pas de service.",noRoster:"Aucun planning publié ne couvre aujourd’hui.",roster:"Planning du service",printNow:"Imprimer"},
} as const;
const DAYS={en:["Sun","Mon","Tue","Wed","Thu","Fri","Sat"],fr:["dim.","lun.","mar.","mer.","jeu.","ven.","sam."]};

export function DoctorTeam({lang:asked,initialTab="duty"}:{lang?:Lang;initialTab?:Tab}){
 const hospital=useFacilityProfile();
 const lang=useLang(asked),t=TEXT[lang];
 const zone=hospital.timeZone??null,today=facilityToday();
 const staff=useJsonRead<Staff[]>("/api/hr/proxy/staff-directory",parseStaff);
 const rosters=useJsonRead<Roster[]>("/api/hr/proxy/rosters?status=PUBLISHED&size=25",parseRosters);
 const current=(rosters.data??[]).find(r=>r.start<=today&&today<=r.end)??null;
 const [shifts,setShifts]=useState<Shift[]|null|"failed">(null);
 useEffect(()=>{if(!current){setShifts(null);return;}const c=new AbortController();
  void cachedGetJson("/api/hr/proxy/rosters/"+encodeURIComponent(current.id),{signal:c.signal,ttlMs:30000}).then((r:{status:number;body:unknown})=>{if(c.signal.aborted)return;
   const b=r.status===200&&r.body&&typeof r.body==="object"?r.body as {shifts?:unknown}:null;
   setShifts(b&&Array.isArray(b.shifts)?(b.shifts as Record<string,unknown>[]).filter(x=>!!x&&typeof x==="object"&&typeof x.startsAt==="string").map(x=>({id:str(x.id),staffId:str(x.staffId)||null,startsAt:str(x.startsAt),endsAt:str(x.endsAt)||null})):"failed");});
  return()=>c.abort();},[current]);
 const [tab,setTab]=useState<Tab>(initialTab),[q,setQ]=useState(""),[dlg,setDlg]=useState<"print"|null>(null);
 const directory=useStaffDirectory();
 const [assignTo,setAssignTo]=useState<{ref:string;name:string}|null>(null);
 const [toast,say]=useToast();
 const [now]=useState(()=>Date.now());
 const list=Array.isArray(shifts)?shifts:[];
 const people=staff.data??[];
 const span=(x:Shift)=>showTime(x.startsAt,{part:"time"})+(x.endsAt?"–"+showTime(x.endsAt,{part:"time"}):"");
 const todayShift=(id:string)=>list.find(x=>x.staffId===id&&facilityDay(x.startsAt,zone)===today);
 const onDuty=people.filter(p=>list.some(x=>x.staffId===p.id&&Date.parse(x.startsAt)<=now&&(!x.endsAt||Date.parse(x.endsAt)>now)));
 const week=useMemo(()=>{const d=new Date(),out:{key:string;date:Date}[]=[];const mon=new Date(d.getFullYear(),d.getMonth(),d.getDate()-((d.getDay()+6)%7),12);for(let i=0;i<7;i++){const x=new Date(mon.getFullYear(),mon.getMonth(),mon.getDate()+i,12);out.push({key:facilityDay(x,zone),date:x});}return out;},[zone]);
 const dept=people[0]?.department??"";
 const ready=staff.phase==="ready";
 const rows=(tab==="duty"?onDuty:people).filter(p=>matches(q,p.name,p.role));
 const staffTable=<Table lang={lang} caption={tab==="duty"?t.duty:t.all} empty={rows.length===0} cols={[{icon:User,label:t.staff},{icon:MapPin,label:t.area},{icon:Clock,label:t.shift},{icon:Phone,label:t.phone},{icon:MousePointerClick,label:t.action}]}>
  {rows.map(p=>{const s=todayShift(p.id);return <tr key={p.id}><td><Who name={p.name} line={p.role}/></td><td><span aria-hidden="true">—</span><span className={cx.why}>{t.noArea}</span></td>
   <td>{s?span(s):t.off}</td><td><span aria-hidden="true">—</span></td><td><span data-row-actions=""><Btn primary icon={ListChecks} onClick={()=>{const ref=directory.find(p.id)?.userRef??null;setAssignTo(ref?{ref,name:p.name}:null);}}>{t.assign}</Btn></span></td></tr>;})}
 </Table>;
 const weekTable=<Table lang={lang} caption={t.week} empty={people.length===0} cols={[{icon:User,label:t.staff},...week.map(d=>({icon:CalendarDays,label:DAYS[lang][d.date.getDay()]+" "+d.date.getDate()}))]}>
  {people.filter(p=>matches(q,p.name,p.role)).map(p=><tr key={p.id}><td><Who name={p.name} line={p.role}/></td>{week.map(d=>{const s=list.find(x=>x.staffId===p.id&&facilityDay(x.startsAt,zone)===d.key);return <td key={d.key}>{s?span(s):t.off}</td>;})}</tr>)}
 </Table>;
 return <Page data-drawn-doctor="team">
  <Links label={t.messages}><Btn icon={MessageSquare} href={screenPath("M37-S03")}>{t.messages}</Btn></Links>
  <Head icon={UsersRound} title={t.title} line={dept?fill(t.dept,{d:dept}):undefined} id="tm-title"/>
  <Tabs variant="screens" idPrefix="tm" label={t.tabs} active={tab} onChange={setTab} tabs={[
   {key:"duty",label:t.duty,icon:Clock,count:ready&&Array.isArray(shifts)?onDuty.length:null},{key:"week",label:t.week,icon:CalendarDays},{key:"all",label:t.all,icon:UsersRound,count:ready?people.length:null},{key:"cover",label:t.cover,icon:Repeat}]}/>
  <Panel idPrefix="tm" active={tab}>
   {tab==="cover"?<Card icon={Repeat} title={t.mySwaps} id="tm-swaps" actions={<Btn primary icon={Repeat} why={t.noSwap}>{t.askSwap}</Btn>}>
     <Table lang={lang} caption={t.mySwaps} cols={[{icon:CalendarDays,label:t.date},{icon:Clock,label:t.myShift},{icon:User,label:t.coverBy},{icon:ListChecks,label:t.state}]}><tr><td colSpan={4}><p className={cx.empty}>{t.noSwap}</p></td></tr></Table></Card>
   :<Card icon={tab==="week"?CalendarDays:Clock} title={tab==="week"?fill(t.weekOf,{d:dayWords(week[0].key,lang,false)}):tab==="duty"?t.duty:t.all} id="tm-list" actions={tab==="week"?<Btn icon={Printer} onClick={()=>setDlg("print")}>{t.print}</Btn>:undefined}>
     <ListBar q={q} onQ={setQ} shown={tab==="week"?people.length:rows.length} total={tab==="week"?people.length:rows.length} lang={lang}/>
     <Unread phase={staff.phase} lang={lang} what={t.what}/>
     {rosters.phase==="ready"&&!current&&<p className={cx.empty}>{t.noRoster}</p>}
     {ready&&(tab==="week"?weekTable:staffTable)}
    </Card>}
  </Panel>
  {ready&&Array.isArray(shifts)&&<Charts label={t.chart}><Chart icon={CalendarDays} title={t.chart}>
   <Cols label={t.chart} rows={week.map(d=>({key:d.key,label:DAYS[lang][d.date.getDay()],value:new Set(list.filter(x=>facilityDay(x.startsAt,zone)===d.key).map(x=>x.staffId)).size,tone:"blue" as const}))}/></Chart></Charts>}
  <div className={cx.end}/>
  {assignTo&&<NewTask lang={lang} people={directory.entries.filter(e=>e.userRef).map(e=>({ref:e.userRef!,name:e.displayName}))} prefill={{assignee:assignTo.ref}} onClose={()=>setAssignTo(null)} onDone={m=>{setAssignTo(null);say(m);}}/>}
  {toast}
  {dlg==="print"&&<Drawer title={t.roster} onClose={()=>setDlg(null)} lang={lang} width={900}>
   <Btn primary icon={Printer} onClick={()=>window.print()}>{t.printNow}</Btn><div className={cx.gap10}/>
   <div className={cx.sheet}><b className={cx.sheetTitle}>{t.roster}</b><small>{fill(t.weekOf,{d:dayWords(week[0].key,lang)})}{dept?" · "+dept:""}</small>{weekTable}</div>
  </Drawer>}
 </Page>;
}
export default DoctorTeam;
