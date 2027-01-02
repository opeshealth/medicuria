"use client";
/**
 * The parts of 14-wards-maternity.html that existing reads answer: "Waiting for a bed" on Admissions, "Nurse assignments" with "Load per nurse",
 * the settings card "Wards, beds and ward access", the four documents of Registers and reports, and Print list with Export under a ward list.
 * Every figure is counted from a service answer; a list that cannot be read says so and is never shown as empty.
 */
import {stayReason,type StayReasonRead} from "../../lib/beds/stay-reason";
import {Bed,Play,Printer} from "lucide-react";
import {BedMark} from "../ui/BedMark";
import {useCallback,useEffect,useMemo,useState} from "react";
import {bff} from "../../lib/clinical-bff";
import {readBoards} from "../../lib/beds/read-boards";
import {maternity,type Birth} from "../../lib/maternity/client";
import {showTime} from "../../lib/facility-profile";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {useMayRead} from "../../lib/app-shell/viewer-access";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {NurseAssignmentsPanel} from "../beds/NurseAssignmentsPanel";
import {WardAdminPanel} from "../beds/WardAdminPanel";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {DualPreview} from "../drawn-support/DualPreview";
import {DeathRegister} from "../deaths/DeathRegister";
import {ListButtons} from "../drawn-support/ListButtons";
import {Bars,Card,Empty,Pill,Table} from "../drawn-work/DrawnWork";
import {w14} from "../drawn-work/words14";
import {WardShell} from "./WardShell";
import {nurseLoad,nurseOfBed,type RunningAssignment} from "../../lib/beds/nurse-load";

type L="en"|"fr";type Bi=[string,string];
const tr=(l:L,x:Bi)=>l==="fr"?x[1]:x[0];
type BoardBed={bedId:string;bed:string;patientId?:string|null;encounterId?:string|null;meta?:{iso?:string;acuity?:string}|null};
type Ward={wardId:string;name:string};

/** The wards this person may read, or "failed". */
async function readWards():Promise<Ward[]|"failed">{
 const r=await bff<{wards?:Ward[]}>("beds","GET","occupancy");
 return r.ok&&Array.isArray(r.data?.wards)?r.data.wards.map(w=>({wardId:w.wardId.toLowerCase(),name:w.name})):"failed";
}
function useWards(n=0):Ward[]|"failed"|null{
 const [wards,setWards]=useState<Ward[]|"failed"|null>(null);
 useEffect(()=>{let live=true;void readWards().then(w=>{if(live)setWards(w);});return()=>{live=false;};},[n]);
 return wards;
}
function WardChoice({l,id,wards,value,onChange}:{l:L;id:string;wards:Ward[];value:string;onChange:(v:string)=>void}){
 return <p className="cx-row"><label htmlFor={id}>{w14(l,"Ward")}</label><select id={id} value={value} onChange={e=>onChange(e.currentTarget.value)}>{wards.map(w=><option key={w.wardId} value={w.wardId}>{w.name}</option>)}</select></p>;
}

/** What the drawn patient table shows beside the name: bed, alerts of the bed, and the reason of the admission. Read from the ward boards and the stay details. */
export type StayFacts={bed:string|null;alerts:string[];reason:string|null};
const ISO:Record<string,Bi>={CONTACT:["Contact isolation","Isolement contact"],DROPLET:["Droplet isolation","Isolement gouttelettes"],AIRBORNE:["Airborne isolation","Isolement air"]};
/** Bed and ward of many stays, from the boards of up to 50 wards. */
export function useStayFacts(l:L,encounters:string[],withBeds=true,withReasons=true):Record<string,StayFacts>{
 const [facts,setFacts]=useState<Record<string,StayFacts>>({});
 const key=[...new Set(encounters.map(e=>e.toLowerCase()))].sort().join(",");
 useEffect(()=>{
  if(!key)return;let live=true;const ids=key.split(",");
  void (async()=>{
   const out:Record<string,StayFacts>=Object.fromEntries(ids.map(id=>[id,{bed:null,alerts:[],reason:null}]));
   if(withBeds){
    const wards=await readWards();
    if(wards!=="failed"){
     const some=wards.slice(0,50),boards=await readBoards(some.map(w=>w.wardId),id=>bff<{beds?:BoardBed[]}>("beds","GET","board/"+id));
     some.forEach((w,i)=>(boards[i]??[]).forEach(b=>{const f=b.encounterId?out[b.encounterId.toLowerCase()]:undefined;if(!f)return;
      f.bed=w.name+" · "+b.bed;
      if(b.meta?.iso&&b.meta.iso!=="NONE")f.alerts.push(tr(l,ISO[b.meta.iso]??[b.meta.iso,b.meta.iso]));
      if(b.meta?.acuity&&b.meta.acuity!=="STANDARD")f.alerts.push(tr(l,b.meta.acuity==="CRITICAL"?["Critical","Critique"]:["High acuity","Soins renforcés"]));}));
    }
   }
   // Four stays at a time; a stay whose details cannot be read keeps "—".
   if(withReasons)for(let i=0;i<ids.length&&live;i+=4)await Promise.all(ids.slice(i,i+4).map(async id=>{
    const r=await bff<StayReasonRead>("beds","GET","stay-details/"+id);
    if(r.ok)out[id].reason=stayReason(r.data);}));
   if(live)setFacts(out);
  })();
  return()=>{live=false;};
 },[key,l,withBeds,withReasons]);
 return facts;
}

type BedRequest={encounterId:string;patientId:string;state:"AWAITING_APPROVAL"|"WAITING_FOR_BED";wardAsked:string|null;reason:string|null;ownRequest:boolean};
/** Drawn card "Waiting for a bed" of Admissions (M04 admission-requests): Open for the approval, Give a bed on the bed board. */
export function WaitingForBed(){
 const [lang]=useShellLanguage();const l:L=lang==="fr"?"fr":"en",w=(s:string)=>w14(l,s);
 const [rows,setRows]=useState<BedRequest[]|"off"|null>(null);
 const [turn,setTurn]=useState(0);useAutoRefresh(()=>setTurn(x=>x+1));
 useEffect(()=>{let live=true;void bff<{items:BedRequest[]}>("beds","GET","admission-requests").then(r=>{if(live)setRows(r.ok&&Array.isArray(r.data?.items)?r.data.items:"off");});return()=>{live=false;};},[turn]);
 const list=Array.isArray(rows)?rows:[];const who=usePatientIdentities(list.map(x=>x.patientId));
 const note=(x:BedRequest)=>x.state!=="AWAITING_APPROVAL"?null:x.ownRequest?tr(l,["Another person must approve","Une autre personne doit approuver"]):tr(l,["To approve","À approuver"]);
 const cols:Bi[]=[["Patient","Patient"],["Ward asked","Service demandé"],["Reason","Motif"]];
 return <WardShell><Card id="adm-wait" title={w("Waiting for a bed")} actions={<div className="cx-row"><ListButtons l={l} file="admissions" title={["Waiting for a bed","Attendent un lit"]} cols={cols}
   rows={Array.isArray(rows)?list.map(x=>[patientLabel(who[x.patientId],l),x.wardAsked??"—",[x.reason??"—",note(x)].filter(Boolean).join(" · ")]):undefined}/></div>}>
  {rows===null?<Empty>{tr(l,["Loading…","Chargement…"])}</Empty>:rows==="off"?<p className="fnote" role="status">{tr(l,["The admission requests could not be read. This does not mean that nobody is waiting.","Les demandes d’admission n’ont pas pu être lues. Cela ne veut pas dire que personne n’attend."])}</p>
   :list.length===0?<Empty>{w("Nobody is waiting.")}</Empty>
   :<>{list.length>=100&&<p className="fnote">{tr(l,["Only 100 requests are shown. There may be more.","Seules 100 demandes sont affichées. Il peut y en avoir d’autres."])}</p>}<Table caption={w("Waiting for a bed")} cols={[...cols.map(c=>tr(l,c)),""]} rows={list.map(x=>({key:x.encounterId,cells:[
     <b key="p">{patientLabel(who[x.patientId],l)}</b>,x.wardAsked??"—",<span key="r">{x.reason??"—"}{note(x)&&<> <Pill tone="waiting">{note(x)}</Pill></>}</span>,
     <span key="a" className="cx-row"><PatientTaskLink screen="M04-S03" patient={x.patientId} encounter={x.encounterId} className="button-secondary b"><Play aria-hidden="true"/><span>{w("Open")}</span></PatientTaskLink>
      {x.state==="WAITING_FOR_BED"&&<PatientTaskLink screen="M04-S04" patient={x.patientId} encounter={x.encounterId} query={{asked:x.wardAsked??undefined}} className="button-primary b"><Bed aria-hidden="true"/><span>{w("Give a bed")}</span></PatientTaskLink>}</span>]}))}/></>}
 </Card></WardShell>;
}

/** Drawn "Nurse assignments": bed, patient and nurse of one ward now, the assignment form, and "Load per nurse" counted from the running
 *  assignments (a nurse given the whole ward has every occupied bed). Shown only to whoever may read the ward's assignments. */
export function WardNurses(){
 const [lang]=useShellLanguage();const l:L=lang==="fr"?"fr":"en",w=(s:string)=>w14(l,s);
 const wards=useWards();const [chosen,setChosen]=useState("");
 const ward=chosen||(Array.isArray(wards)?wards[0]?.wardId??"":"");
 const [data,setData]=useState<{ward:string;beds:BoardBed[]|null;running:RunningAssignment[]}|"denied"|"failed"|null>(null);
 const load=useCallback(async()=>{
  if(!ward)return;
  const a=await bff<{assignments:RunningAssignment[]}>("beds","GET","nurse-assignments/"+ward);
  if(!a.ok||!Array.isArray(a.data?.assignments)){setData(!a.ok&&(a.status===401||a.status===403)?"denied":"failed");return;}
  const b=await bff<{beds?:BoardBed[]}>("beds","GET","board/"+ward);
  setData({ward,beds:b.ok&&Array.isArray(b.data?.beds)?b.data.beds:null,running:a.data.assignments.filter(x=>x.running)});
 },[ward]);
 useEffect(()=>{setData(null);void load();},[load]);
 const now=data&&typeof data==="object"&&data.ward===ward?data:null;
 const beds=useMemo(()=>now?.beds??[],[now]);
 const taken=useMemo(()=>beds.filter(b=>b.patientId),[beds]);
 const who=usePatientIdentities(taken.map(b=>b.patientId as string));const staff=useStaffDirectory();
 const nurse=(id:string)=>staff.find(id)?.displayName??tr(l,["Name not found","Nom introuvable"]);
 if(data==="denied"||wards==="failed"||(data===null&&!chosen))return null;
 const cols:Bi[]=[["Bed","Lit"],["Patient","Patient"],["Nurse","Infirmier"]];
 const names=(b:BoardBed)=>nurseOfBed(b.bedId,now?.running??[]).map(nurse).join(", ")||"—";
 const loads=nurseLoad(taken.map(b=>b.bedId),now?.running??[]);
 return <WardShell><Card id="wn-list" title={w("Nurse assignments")} actions={<div className="cx-row"><ListButtons l={l} file="nurse-assignments" title={["Nurse assignments","Affectations infirmières"]} cols={cols}
   rows={now?.beds?taken.map(b=>[b.bed,patientLabel(who[b.patientId as string],l),names(b)]):undefined}/></div>}>
  <p className="fnote">{w("Who looks after whom this shift.")}</p>
  {Array.isArray(wards)&&wards.length>0&&<WardChoice l={l} id="wn-ward" wards={wards} value={ward} onChange={setChosen}/>}
  {data==="failed"||(now&&!now.beds)?<p className="fnote" role="alert">{tr(l,["The assignments of this ward could not be read. Try again later.","Les affectations de ce service n’ont pas pu être lues. Réessayez plus tard."])}</p>
   :!now?<Empty>{tr(l,["Loading…","Chargement…"])}</Empty>:taken.length===0?<Empty>{w("Nobody here.")}</Empty>
   :<Table caption={w("Nurse assignments")} cols={cols.map(c=>tr(l,c))} rows={taken.map(b=>({key:b.bedId,cells:[<span key="b"><BedMark/>{b.bed}</span>,<b key="p">{patientLabel(who[b.patientId as string],l)}</b>,names(b)]}))}/>}
 </Card>
 {now?.beds&&<Card id="wn-load" title={w("Load per nurse")}>{loads.length===0?<Empty>{tr(l,["No nurse is assigned to this ward now.","Aucun infirmier n’est affecté à ce service en ce moment."])}</Empty>:<Bars label={w("Load per nurse")} data={loads.map(([id,n])=>[nurse(id),n] as [string,number])}/>}</Card>}
 {now?.beds&&<NurseAssignmentsPanel key={ward} wardId={ward} beds={beds.map(b=>({bedId:b.bedId,bed:b.bed}))} lang={l} onChanged={()=>void load()}/>}
 </WardShell>;
}

/** Drawn settings card "Wards, beds and ward access": the ward setup of the bed board (add a ward, add a bed, give and remove access) for a chosen ward. */
export function WardAccessCard({l}:{l:L}){
 const [n,setN]=useState(0);const wards=useWards(n);const [chosen,setChosen]=useState("");
 const ward=chosen||(Array.isArray(wards)?wards[0]?.wardId??"":"");
 return <Card id="ws-access" title={w14(l,"Wards, beds and ward access")}>
  {wards===null?<Empty>{tr(l,["Loading…","Chargement…"])}</Empty>:wards==="failed"?<p className="fnote" role="status">{tr(l,["The wards could not be read. Open this page again.","Les services n’ont pas pu être lus. Rouvrez cette page."])}</p>:<>
   {wards.length>0&&<WardChoice l={l} id="ws-access-ward" wards={wards} value={ward} onChange={setChosen}/>}
   <WardAdminPanel lang={l} ward={ward} onChanged={async()=>{setN(x=>x+1);}}/></>}
 </Card>;
}

type Doc={title:Bi;cols:Bi[];rows:string[][];patients:string[];note?:Bi};
const LEFT:Record<string,Bi>={ABSCONDED:["Left without telling anyone","Parti sans prévenir"],TRANSFERRED_OUT:["Sent to another hospital","Transféré vers un autre hôpital"],DISCHARGED:["Discharged","Sorti"],LEFT_AGAINST_ADVICE:["Left against advice","Sortie contre avis"],DECEASED:["Deceased","Décédé"],ADMISSION_CANCELLED:["Admission cancelled","Admission annulée"]};
const BIRTH:Record<string,Bi>={LIVE_BIRTH:["Live birth","Naissance vivante"],STILLBIRTH:["Stillbirth","Mort-né"]};
/** Rows name a patient as "@id"; the name is written when the identities are read. */
const at=(id:string)=>"@"+id.toLowerCase();
/** Rows of the printed admission, birth or census register. "failed" when a part could not be read, so half a register is not printed. */
async function readDoc(kind:"admission"|"birth"|"census",l:L):Promise<Doc|"failed">{
 if(kind==="birth"){
  const r=await maternity<{items:Birth[]}>("GET","births");if(!r.ok||!Array.isArray(r.data?.items))return "failed";
  return {title:["Birth register","Registre des naissances"],cols:[["Number","N°"],["Mother","Mère"],["Date","Date"],["Sex","Sexe"],["Weight","Poids"],["Outcome","Issue"]],patients:r.data.items.map(b=>b.motherPatientId),
   rows:r.data.items.map(b=>[b.babyRecordNo??"—",at(b.motherPatientId),showTime(b.bornAt),tr(l,b.babySex==="F"?["Female","Féminin"]:["Male","Masculin"]),b.weightGrams+" g",tr(l,BIRTH[b.outcome]??[b.outcome,b.outcome])])};
 }
 const wards=await readWards();if(wards==="failed")return "failed";
 const some=wards.slice(0,50),boards=await readBoards(some.map(w=>w.wardId),id=>bff<{beds?:(BoardBed&{assignedAt?:string|null})[]}>("beds","GET","board/"+id));
 if(boards.some(b=>!b))return "failed";
 const stays=some.flatMap((w,i)=>boards[i]!.filter(b=>b.patientId).map(b=>({ward:w.name,b})));
 const patients=stays.map(s=>s.b.patientId as string);
 const inWard=stays.map(s=>[at(s.b.patientId as string),s.ward+" · "+s.b.bed,s.b.assignedAt?showTime(s.b.assignedAt):"—",tr(l,["In hospital","Hospitalisé"])]);
 const cols:Bi[]=[["Patient","Patient"],["Ward and bed","Service et lit"],["Since","Depuis"],["State","État"]];
 if(kind==="census")return {title:["Daily ward census","Recensement journalier"],cols,rows:inWard,patients};
 const r=await bff<{items:{patientId:string;outcome:string;confirmedAt:string}[];truncated?:boolean}>("beds","GET","outcomes-confirmed/30");if(!r.ok||!Array.isArray(r.data?.items))return "failed";
 return {title:["Admission and discharge register","Registre des admissions"],cols,patients:[...patients,...r.data.items.map(x=>x.patientId)],
  note:r.data.truncated?["Patients in a bed now, and the 100 latest who left in the last 30 days.","Patients hospitalisés, et les 100 derniers sortis des 30 derniers jours."]:["Patients in a bed now, and those who left in the last 30 days.","Patients hospitalisés, et ceux sortis dans les 30 derniers jours."],
  rows:[...inWard,...r.data.items.map(x=>[at(x.patientId),"—",showTime(x.confirmedAt),tr(l,LEFT[x.outcome]??[x.outcome,x.outcome])])]};
}
/** The four drawn documents of Registers and reports, opened in the shared print preview. */
export function RegisterButtons({l}:{l:L}){
 const [open,setOpen]=useState<Bi|null>(null);const [doc,setDoc]=useState<Doc|"failed"|null>(null);
 const mayMaternity=useMayRead("maternity");
 const who=usePatientIdentities(doc&&doc!=="failed"?doc.patients:[]);
 const [deaths,setDeaths]=useState(false);
 const show=async(kind:"admission"|"birth"|"death"|"census",title:Bi)=>{if(kind==="death"){setDeaths(true);return;}setDoc(null);setOpen(title);const d=await readDoc(kind,l);setDoc(d);};
 const items:["admission"|"birth"|"death"|"census",Bi][]=[["admission",["Admission and discharge register","Registre des admissions"]],["birth",["Birth register","Registre des naissances"]],["death",["Death register","Registre des décès"]],["census",["Daily ward census","Recensement journalier"]]];
 const ready=doc&&doc!=="failed"?doc:null;
 const warning=doc===null?tr(l,["Loading…","Chargement…"]):doc==="failed"?tr(l,["This register could not be read. This does not mean that it is empty. Close it and open it again.","Ce registre n’a pas pu être lu. Cela ne veut pas dire qu’il est vide. Fermez-le et rouvrez-le."]):ready?.note?tr(l,ready.note):undefined;
 return <>
  {items.map(([k,title])=>{const off=k==="birth"&&!mayMaternity;return <button key={k} type="button" className="button-secondary b" aria-haspopup="dialog" disabled={off} title={off?tr(l,["Your job may not read maternity records.","Votre poste ne peut pas lire les dossiers de maternité."]):undefined} onClick={()=>void show(k,title)}><Printer aria-hidden="true"/><span>{tr(l,title)}</span></button>;})}
  <DeathRegister lang={l} open={deaths} onClose={()=>setDeaths(false)}/>
  <DualPreview lang={l} onClose={()=>setOpen(null)} content={open?{title:tr(l,open),table:{columns:(ready?.cols??[]).map(c=>tr(l,c)),rows:(ready?.rows??[]).map(r=>r.map(c=>c.startsWith("@")?patientLabel(who[c.slice(1)],l):c))},warning}:null}/>
 </>;
}
