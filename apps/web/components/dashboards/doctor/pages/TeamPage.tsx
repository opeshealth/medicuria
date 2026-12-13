"use client";
/**
 * Team & roster as drawn (2-doctor.html, menu "Team & roster", 13 Dec 2026): the page button "Messages" above, the head card "Team & roster"
 * with the department line, the On duty now / Week roster / All staff / Cover & swaps tabs, the list (Staff, Area, Shift today, Phone, Action:
 * Assign task) and the chart "Who is on this week".
 *
 * Reads: the staff directory (/api/hr/proxy/staff-directory: name, position, department), the published rosters
 * (/api/hr/proxy/rosters?status=PUBLISHED) and, for the roster that covers today, its shifts (/api/hr/proxy/rosters/<id>). Phone numbers,
 * the area of a shift and cover and swap requests have no read for this page yet: their drawn places say so.
 */
import {useEffect,useMemo,useState} from "react";
import Link from "next/link";
import {BarChart3,CalendarRange,Clock,MapPin,MousePointerClick,Phone,Repeat,User,Users,UsersRound,ClipboardPlus} from "lucide-react";
import {cachedGetJson} from "../../../../lib/request-cache.mjs";
import {facilityToday,showTime,useFacilityProfile} from "../../../../lib/facility-profile";
import {facilityDay} from "../../../../lib/facility-format";
import {DrawnCard,DrawnHead,DrawnTabs,DrawnTools,ThIcon,drawn} from "../DrawnPage";
import {CountRows,DrawnChart,DrawnCharts,NotConnected,drawnMore,useJsonRead} from "../DrawnMore";
import {ReadLines,dayWords,fill,useOpenable,usePageLang,type Lang} from "./PageKit";

type Staff={id:string;name:string;role:string;department:string};
type Roster={id:string;start:string;end:string};
type Shift={id:string;staffId:string|null;name:string|null;startsAt:string;endsAt:string|null};
const items=(body:unknown)=>body&&typeof body==="object"&&Array.isArray((body as {items?:unknown}).items)?((body as {items:unknown[]}).items.filter(x=>!!x&&typeof x==="object") as Record<string,unknown>[]):null;
const str=(v:unknown)=>typeof v==="string"?v:"";
function parseStaff(body:unknown):Staff[]|null{const l=items(body);return l?l.map(x=>({id:str(x.id),name:str(x.displayName),role:str(x.role),department:str(x.department)})).filter(x=>x.id&&x.name):null;}
function parseRosters(body:unknown):Roster[]|null{const l=items(body);return l?l.map(x=>({id:str(x.id),start:str(x.periodStart).slice(0,10),end:str(x.periodEnd).slice(0,10)})).filter(x=>x.id):null;}
const TEXT={
 en:{title:"Team & roster",tabs:"Team lists",onDuty:"On duty now",week:"Week roster",allStaff:"All staff",cover:"Cover & swaps",
  staff:"Staff",area:"Area",shift:"Shift today",phone:"Phone",action:"Action",assign:"Assign task",search:"Search this list",showing:"Showing {a}–{b} of {n}",
  none:"Nobody in this list.",noRoster:"No published roster covers today.",areaNotYet:"The area of each shift and staff phone numbers are not connected yet.",
  coverNotYet:"Cover and swap requests are not connected yet.",chart:"Who is on this week",charts:"Team charts",srcStaff:"staff directory",srcRoster:"rosters",
  day:"Day",onShift:"On shift"},
 fr:{title:"Équipe et planning",tabs:"Listes de l’équipe",onDuty:"De garde maintenant",week:"Planning de la semaine",allStaff:"Tout le personnel",cover:"Remplacements et échanges",
  staff:"Personnel",area:"Lieu",shift:"Garde du jour",phone:"Téléphone",action:"Action",assign:"Confier une tâche",search:"Rechercher dans cette liste",showing:"Affichage de {a} à {b} sur {n}",
  none:"Personne dans cette liste.",noRoster:"Aucun planning publié ne couvre aujourd’hui.",areaNotYet:"Le lieu de chaque garde et les numéros de téléphone ne sont pas encore reliés.",
  coverNotYet:"Les demandes de remplacement et d’échange ne sont pas encore reliées.",chart:"Qui travaille cette semaine",charts:"Graphiques de l’équipe",srcStaff:"annuaire du personnel",srcRoster:"plannings",
  day:"Jour",onShift:"De garde"},
} as const;
type Tab="duty"|"week"|"all"|"cover";
const DAYS={en:["Sun","Mon","Tue","Wed","Thu","Fri","Sat"],fr:["dim.","lun.","mar.","mer.","jeu.","ven.","sam."]};

export function TeamPage({lang:asked}:{lang?:Lang}){
 const hospital=useFacilityProfile();
 const lang=usePageLang(asked),t=TEXT[lang],open=useOpenable();
 const zone=hospital.timeZone??null,today=facilityToday();
 const staff=useJsonRead<Staff[]>("/api/hr/proxy/staff-directory",parseStaff);
 const rosters=useJsonRead<Roster[]>("/api/hr/proxy/rosters?status=PUBLISHED&size=25",parseRosters);
 const current=(rosters.data??[]).find(r=>r.start<=today&&today<=r.end)??null;
 const [shifts,setShifts]=useState<Shift[]|null|"failed">(null);
 useEffect(()=>{if(!current){setShifts(null);return;}const c=new AbortController();
  void cachedGetJson("/api/hr/proxy/rosters/"+encodeURIComponent(current.id),{signal:c.signal,ttlMs:30000}).then(r=>{if(c.signal.aborted)return;
   const b=r.status===200&&r.body&&typeof r.body==="object"?r.body as {shifts?:unknown}:null;
   setShifts(b&&Array.isArray(b.shifts)?(b.shifts as Record<string,unknown>[]).filter(x=>!!x&&typeof x==="object"&&typeof x.startsAt==="string").map(x=>({id:str(x.id),staffId:str(x.staffId)||null,name:str(x.familyName)||null,startsAt:str(x.startsAt),endsAt:str(x.endsAt)||null})):"failed");});
  return()=>c.abort();},[current]);
 const [tab,setTab]=useState<Tab>("duty"),[query,setQuery]=useState("");
 const [now]=useState(()=>Date.now());
 const list=Array.isArray(shifts)?shifts:[];
 const todayShift=(id:string)=>list.find(x=>x.staffId===id&&facilityDay(x.startsAt,zone)===today);
 const onDuty=(staff.data??[]).filter(p=>list.some(x=>x.staffId===p.id&&Date.parse(x.startsAt)<=now&&(!x.endsAt||Date.parse(x.endsAt)>now)));
 const week=useMemo(()=>{const out:{key:string;label:string;n:number}[]=[];const d0=new Date();
  for(let i=0;i<7;i++){const d=new Date(d0.getFullYear(),d0.getMonth(),d0.getDate()-((d0.getDay()+6)%7)+i,12),key=facilityDay(d,zone);
   out.push({key,label:DAYS[lang][d.getDay()]+" "+dayWords(key,lang,false),n:new Set(list.filter(x=>facilityDay(x.startsAt,zone)===key).map(x=>x.staffId??x.id)).size});}
  return out;},[list,zone,lang]);
 const rows=tab==="duty"?onDuty:tab==="all"?(staff.data??[]):[];
 const q=query.trim().toLocaleLowerCase();
 const shown=rows.filter(p=>!q||[p.name,p.role,p.department].some(x=>x.toLocaleLowerCase().includes(q)));
 const department=(staff.data??[]).find(p=>p.department)?.department;
 const assignHref=open("M10-S03");
 const shiftWords=(p:Staff)=>{const x=todayShift(p.id);return x?showTime(x.startsAt,{part:"time"})+"–"+(x.endsAt?showTime(x.endsAt,{part:"time"}):"—"):"—";};
 const ready=staff.phase==="ready";
 return <div className={drawnMore.page} data-drawn-team="">
  <DrawnHead icon={UsersRound} title={t.title} line={department?department+".":undefined} id="tm-title"/>
  <DrawnTabs idPrefix="tm" label={t.tabs} active={tab} onChange={v=>{setTab(v);setQuery("");}} tabs={[
   {key:"duty",label:t.onDuty,icon:Clock,count:ready&&Array.isArray(shifts)?onDuty.length:undefined},{key:"week",label:t.week,icon:CalendarRange},
   {key:"all",label:t.allStaff,icon:Users,count:ready?(staff.data??[]).length:undefined},{key:"cover",label:t.cover,icon:Repeat}]}/>
  <div id={"tm-panel-"+tab} role="tabpanel" aria-labelledby={"tm-tab-"+tab}>
   <DrawnCard icon={tab==="cover"?Repeat:tab==="week"?CalendarRange:Users} title={{duty:t.onDuty,week:t.week,all:t.allStaff,cover:t.cover}[tab]} titleId="tm-list-h">
    {tab==="cover"?<NotConnected>{t.coverNotYet}</NotConnected>:<>
     <ReadLines reads={[[t.srcStaff,staff.phase],[t.srcRoster,rosters.phase]]} lang={lang}/>
     {tab!=="all"&&rosters.phase==="ready"&&!current&&<NotConnected>{t.noRoster}</NotConnected>}
     {tab==="week"?(Array.isArray(shifts)&&<div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
      <caption className="visually-hidden">{t.week}</caption>
      <thead><tr><th scope="col"><ThIcon icon={CalendarRange}/>{t.day}</th><th scope="col"><ThIcon icon={Users}/>{t.onShift}</th></tr></thead>
      <tbody>{week.map(d=><tr key={d.key}><td data-label={t.day}>{d.label}</td><td data-label={t.onShift}>{d.n}</td></tr>)}</tbody></table></div>)
     :ready&&(rows.length===0?<p className={drawnMore.none}>{t.none}</p>:<>
      <DrawnTools query={query} onQuery={setQuery} searchLabel={t.search} showing={fill(t.showing,{a:shown.length?1:0,b:shown.length,n:rows.length})}/>
      <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
       <caption className="visually-hidden">{t.title}</caption>
       <thead><tr><th scope="col"><ThIcon icon={User}/>{t.staff}</th><th scope="col"><ThIcon icon={MapPin}/>{t.area}</th><th scope="col"><ThIcon icon={Clock}/>{t.shift}</th>
        <th scope="col"><ThIcon icon={Phone}/>{t.phone}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
       <tbody>{shown.map(p=><tr key={p.id}>
        <td data-primary="" data-label={t.staff}><span className={drawnMore.who}><b>{p.name}</b>{p.role&&<small>{p.role}</small>}</span></td>
        <td data-label={t.area}>{p.department||"—"}</td><td data-label={t.shift}>{shiftWords(p)}</td><td data-label={t.phone}>—</td>
        <td data-action="">{assignHref?<Link href={assignHref} prefetch={false} className={"button-primary "+drawn.rowAction}><ClipboardPlus aria-hidden="true"/>{t.assign}</Link>:"—"}</td>
       </tr>)}</tbody>
      </table></div>
      <NotConnected>{t.areaNotYet}</NotConnected>
     </>)}
    </>}
   </DrawnCard>
  </div>
  {Array.isArray(shifts)&&<DrawnCharts label={t.charts}><DrawnChart icon={BarChart3} title={t.chart} data-chart="week"><CountRows label={t.chart} rows={week.map(d=>({key:d.key,label:d.label,value:d.n,tone:"blue" as const}))}/></DrawnChart></DrawnCharts>}
  {shifts==="failed"&&<ReadLines reads={[[t.srcRoster,"failed"]]} lang={lang}/>}
 </div>;
}
export default TeamPage;
