"use client";
/**
 * The full "Write handover" page, exactly as drawn in 3-nurse.html (13 Dec 2026, Handover > Write handover, hoForm()): it replaces the
 * old side panel for the nurse. The bar (Back, Write handover, Save draft), the card "Shift and receiver" (Shift, Ward, Hand over to *,
 * General message), one card per patient of the ward (the patient, Include, the condition Unstable / Watch / Stable, then Situation *,
 * Background, Assessment, What to do *, To do (one per line), Waiting for), the note "Notes are pre-filled from the last handover you
 * received. Update what changed." and Send handover / Cancel.
 *
 * Wiring: the existing M10 handover command (POST encounters/{stay}/handovers through /api/nursing/proxy), one handover per included
 * patient, each to the chosen receiver: the receiver must accept it, as before (nothing is handed over until then). V1642: "Hand over to" starts
 * on "Next shift of <ward>": at shift change the nurse does not know who comes, so one of the nurses of that ward's next shift accepts it; a named
 * nurse can still be chosen. The service keeps four
 * SBAR parts and needs each one, so Background and Assessment are required too (CONFLICTS in FILES.md); the drawn condition, to-do list,
 * waiting-for, shift and general message are written into "What to do" under their own words (lib/nursing/carry-out handoverBody).
 * Patients: the beds of the chosen ward (M04 bed board). Pre-fill: the latest handover this nurse received for the patient (my-handovers).
 * Records: the fields are filled in from the stay (reason, allergies, last NEWS2 and round note, the nurse's own open tasks, doses due; handover-records.mjs).
 * A field the nurse has changed is never written over, a saved draft is left alone, and a record that could not be read is named on the card.
 * "Save draft" is the drawing's own: the draft stays on this screen until it is sent (kept in this tab's memory, restored when the page is
 * opened again, dropped on send or Cancel; nothing is stored or sent). One command id per patient and intent, kept until
 * answered: a retry after a lost answer is a replay, and a patient already sent is not sent again.
 */
import {identityAge} from "../../lib/consultation/queue-row-words.mjs";
import {startWard} from "../../lib/nursing/my-ward";
import {stayReason,type StayReasonRead} from "../../lib/beds/stay-reason";
import {SavedNotice,useSavedNotice} from "../ui/SavedNotice";
import {useEffect,useRef,useState} from "react";
import {ArrowLeft,Bed,Clock,LayoutGrid,NotebookText,Pencil,Save,Send,UserRound,X} from "lucide-react";
import {WordIcon} from "../ui/WordIcon";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {serverMessage} from "../../lib/clinical/server-message";
import {uuidV4} from "../../lib/uuid";
import {nursingCall} from "../../lib/nursing/client";
import {fetchTwice} from "../../lib/read-again.mjs";
import {openHandoverLike,sendSurely} from "../../lib/nursing/lost-reply.mjs";
import {bff} from "../../lib/clinical-bff";
import {medicationCall} from "../../lib/dose-administration/client";
import {allergyCall} from "../../lib/allergies/client";
import {allergyStateFrom} from "../../lib/allergies/use-patient-allergy";
import {allergyWords} from "../../lib/allergies/allergy-reading.mjs";
import {mayRead} from "../../lib/app-shell/viewer-access";
import {confirmAccessible,isoToFacilityInput} from "../dashboards/kit";
import {fillFromRecords,handoverRefusal,openHandover,ownTodo,type StayRecords} from "./handover-records.mjs";
import {commandIds,isId,refusal} from "../../lib/nursing/task-direction";
import {handoverBody} from "../../lib/nursing/carry-out.mjs";
import {usePatientIdentities} from "../shared-pickers/pickers";
import {ReceiverOptions} from "./ReceiverOptions";
import {kit} from "./NurseKit";
import {Dw3Page} from "./Dw3Page";
import s from "./nurse-triage.module.css";
import c from "./nurse-carry-out.module.css";

type Lang="en"|"fr";
type Json=Record<string,unknown>;
const str=(v:unknown)=>typeof v==="string"?v:"";
const rows=(v:unknown):Json[]=>Array.isArray(v)?v.filter((x):x is Json=>!!x&&typeof x==="object"):[];
const WARD_KEY="medicuria.nurse.ward";
/** The value of "Hand over to" that means the next shift of the chosen ward, and not one person (V1642). */
const NEXT_SHIFT="ward";
const LEVELS=["Unstable","Watch","Stable"] as const;
/** How the handover service names the drawn conditions (V612): the list of unstable patients is read from these. */
const STABILITY={Unstable:"UNSTABLE",Watch:"WATCH",Stable:"STABLE"} as const;
type Level=typeof LEVELS[number];

export const WRITE_HANDOVER_TEXT={
 en:{back:"Back",title:"Write handover",draft:"Save draft",draftKept:"Draft kept on this screen. Send it when ready.",shiftCard:"Shift and receiver",shift:"Shift",
  shifts:["Day to Night","Night to Day","Weekend cover"],ward:"Ward",to:"Hand over to *",choose:"Choose…",general:"General message",include:"Include",
  levels:{Unstable:"Unstable",Watch:"Watch",Stable:"Stable"},condition:"Condition of {n}",chooseLevel:"Choose the condition",eLevel:"Choose the condition",levelNotKept:"The handover was sent, but the condition was not kept. Press Send handover again. ",
  sit:"Situation *",bg:"Background *",as:"Assessment *",todo:"What to do *",list:"To do (one per line)",wait:"Waiting for",
  note:"Notes are pre-filled from the last handover you received. Update what changed.",filled:"Filled in from the patient's records. Check it, add what the next nurse must know and choose the condition.",unread:"Could not be read, so not filled in: ",send:"Send handover",cancel:"Cancel",sending:"Sending…",
  years:"years",female:"Female",male:"Male",noWard:"Choose your ward first: the patients of that ward are listed here.",noBeds:"No patient holds a bed on this ward.",noWards:"No ward has been created yet. The ward manager or the hospital administrator adds the wards and their beds on the Bed board.",
  bedsDown:"The ward's beds could not be read. Try again later.",staffDown:"The staff list could not be read. Try again later.",wardsDown:"The wards could not be read.",
  eTo:"Choose who receives it",eNone:"Include at least one patient",eSituation:"Write the situation",eBackground:"Write the background (the handover service needs it)",
  eAssessment:"Write the assessment (the handover service needs it)",eTodo:"Write what to do",eLong:"This part is too long (1000 characters at most)",
  sentAll:"Handover sent to {n}. Nothing is handed over until they accept it.",nextShift:"Next shift of {w}",nextShiftNoWard:"Next shift of the ward",named:"A named person",sentWard:"Handover sent to the next shift of {w}. Nothing is handed over until one of its nurses accepts it; you will see who took it under Sent by me.",sentSome:"{k} of {t} patients sent. Press Send handover again for the others: nothing is sent twice.",
  refused:"Not sent: ",answerLost:"The answer did not come back, so it is not known whether this handover was sent. Press Send handover again: nothing is sent twice.",lvLabel:"Condition",todoLabel:"To do",waitLabel:"Waiting for",shiftLabel:"Shift",generalLabel:"General message",someone:"Not named",
  replaceTitle:"Replace the waiting handover?",replace:"{a} already handed {p} over to {b}, who has not accepted it. Yours takes its place; the earlier one is kept as withdrawn, with your name.",replaceYes:"Replace it"},
 fr:{back:"Retour",title:"Écrire la transmission",draft:"Enregistrer le brouillon",draftKept:"Brouillon gardé sur cet écran. Envoyez-le quand il est prêt.",shiftCard:"Équipe et destinataire",shift:"Équipe",
  shifts:["Jour vers nuit","Nuit vers jour","Garde du week-end"],ward:"Service",to:"Transmettre à *",choose:"Choisir…",general:"Message général",include:"Inclure",
  levels:{Unstable:"Instable",Watch:"À surveiller",Stable:"Stable"},condition:"État de {n}",chooseLevel:"Choisir l’état",eLevel:"Choisissez l’état",levelNotKept:"La transmission est envoyée, mais l’état n’a pas été enregistré. Appuyez de nouveau sur Envoyer la transmission. ",
  sit:"Situation *",bg:"Contexte *",as:"Évaluation *",todo:"À faire *",list:"Tâches (une par ligne)",wait:"En attente de",
  note:"Les notes reprennent la dernière transmission que vous avez reçue. Mettez à jour ce qui a changé.",filled:"Rempli avec le dossier du patient. Vérifiez, ajoutez ce que la relève doit savoir et choisissez l’état.",unread:"Lecture impossible, donc non rempli : ",send:"Envoyer la transmission",cancel:"Annuler",sending:"Envoi…",
  years:"ans",female:"Féminin",male:"Masculin",noWard:"Choisissez d’abord votre service : ses patients sont listés ici.",noBeds:"Aucun patient n’occupe de lit dans ce service.",noWards:"Aucun service n’est encore créé. Le responsable du service ou l’administrateur de l’hôpital ajoute les services et leurs lits sur le tableau des lits.",
  bedsDown:"Les lits du service n’ont pas pu être lus. Réessayez plus tard.",staffDown:"La liste du personnel n’a pas pu être lue. Réessayez plus tard.",wardsDown:"Les services n’ont pas pu être lus.",
  eTo:"Choisissez qui la reçoit",eNone:"Incluez au moins un patient",eSituation:"Écrivez la situation",eBackground:"Écrivez le contexte (le service des transmissions l’exige)",
  eAssessment:"Écrivez l’évaluation (le service des transmissions l’exige)",eTodo:"Écrivez ce qu’il faut faire",eLong:"Cette partie est trop longue (1000 caractères au plus)",
  sentAll:"Transmission envoyée à {n}. Rien n’est transmis tant qu’elle n’est pas acceptée.",nextShift:"Relève du service {w}",nextShiftNoWard:"Relève du service",named:"Une personne nommée",sentWard:"Transmission envoyée à la relève du service {w}. Rien n’est transmis tant qu’un de ses infirmiers ne l’a pas acceptée ; vous verrez qui l’a prise dans Envoyées par moi.",sentSome:"{k} patients sur {t} envoyés. Appuyez de nouveau sur Envoyer la transmission pour les autres : rien n’est envoyé deux fois.",
  refused:"Non envoyé : ",answerLost:"La réponse n’est pas revenue : on ne sait pas si cette transmission est partie. Appuyez de nouveau sur Envoyer la transmission : rien n’est envoyé deux fois.",lvLabel:"État",todoLabel:"À faire",waitLabel:"En attente de",shiftLabel:"Équipe",generalLabel:"Message général",someone:"Non nommé",
  replaceTitle:"Remplacer la transmission en attente ?",replace:"{a} a déjà transmis {p} à {b}, qui ne l’a pas acceptée. La vôtre prend sa place ; la précédente est gardée comme retirée, avec votre nom.",replaceYes:"Remplacer"},
} as const;

type Note={patientId:string;encounterId:string;bed:string;include:boolean;lv:Level|"";s:string;b:string;a:string;r:string;td:string;pd:string};
type Draft={ward:string;shift:number;to:string;general:string;notes:Record<string,Note>};
/** The drawn "Save draft": the unfinished form is kept in this tab's memory only (never written to storage, never sent) and comes back
 *  when the nurse opens Write handover again; sending it, or Cancel, drops it. */
let kept:Draft|null=null;

/** The records of one stay for the handover. null: that part could not be read. */
async function readStay(patientId:string,encounterId:string,tasks:Json[]|null,lang:Lang):Promise<StayRecords>{
 const [stay,rounds,doses,allergy]=await Promise.all([
  bff<StayReasonRead>("beds","GET","stay-details/"+encounterId),
  bff<{rounds?:Json[]}>("beds","GET","stay-rounds/"+encounterId),
  medicationCall<{doses?:Json[]}>("GET","mar/"+patientId),
  mayRead("allergies")?allergyCall<unknown>("GET","summary/"+patientId):null]);
 const state=allergy?.ok?allergyStateFrom(allergy.data,patientId,lang):null;
 return {reason:stay.ok?stayReason(stay.data)??"":null,allergy:state?allergyWords(state,lang):null,
  rounds:rounds.ok&&Array.isArray(rounds.data?.rounds)?rows(rounds.data.rounds).filter(x=>str(x.encounterId).toLowerCase()===encounterId):null,
  doses:doses.ok&&Array.isArray(doses.data?.doses)?rows(doses.data.doses):null,
  tasks:tasks&&tasks.filter(x=>str(x.encounterId).toLowerCase()===encounterId&&str(x.status)==="ASSIGNED")};
}

/** Writes one handover per patient of the ward for the receiving nurse. Patients already sent are not sent again when a later one is refused. */
export function NurseWriteHandover({received,onClose}:{received:Json[];onClose:(message:string)=>void}){
 const zone=useFacilityProfile().timeZone||undefined;
 const [lang]=useShellLanguage();const L:Lang=lang==="fr"?"fr":"en";const t=WRITE_HANDOVER_TEXT[L];
 const staff=useStaffDirectory();
 const cmds=useRef(commandIds(uuidV4)).current,sent=useRef(new Set<string>());
 const [wards,setWards]=useState<{rows:{wardId:string;name:string}[]|null;failed:boolean}>({rows:null,failed:false});
 const [ward,setWard]=useState(kept?.ward??""),[shift,setShift]=useState(()=>kept?.shift??(Number(isoToFacilityInput(new Date(),zone).slice(11,13))>=12?0:1)),[to,setTo]=useState(kept?.to??NEXT_SHIFT),[general,setGeneral]=useState(kept?.general??"");
 const [beds,setBeds]=useState<{rows:{bed:string;patientId:string;encounterId:string}[]|null;failed:boolean}>({rows:null,failed:false});
 const [notes,setNotes]=useState<Note[]>([]),[bad,setBad]=useState(""),[busy,setBusy]=useState(false);
 useEffect(()=>{if(!kept?.ward)try{const w=window.localStorage.getItem(WARD_KEY)??"";if(isId(w))setWard(w.toLowerCase());}catch{/* no storage */}
  void fetchTwice("/api/beds/proxy/occupancy",{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error"}).then(r=>{
   const b=r.status===200?r.body as {wards?:unknown}|null:null;
   // Nothing kept, or a ward kept on this device that is not in the list (any more): the handover starts on the same ward as the nurse's other pages; it can be changed above the patients.
   if(b&&Array.isArray(b.wards))setWard(w=>w&&rows(b.wards).some(x=>str(x.wardId).toLowerCase()===w)?w:startWard(rows(b.wards).filter(x=>isId(x.wardId)) as {wardId:string;occupied?:unknown}[]));
   setWards(b&&Array.isArray(b.wards)?{failed:false,rows:rows(b.wards).filter(w=>isId(w.wardId)).map(w=>({wardId:str(w.wardId).toLowerCase(),name:str(w.name)||str(w.ward)}))}:{rows:null,failed:true});
  }).catch(()=>setWards({rows:null,failed:true}));},[]);
 useEffect(()=>{let live=true;setBeds({rows:null,failed:false});if(!isId(ward))return;
  void fetchTwice("/api/beds/proxy/board/"+encodeURIComponent(ward),{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error"}).then(r=>{
   const b=r.status===200?r.body as {beds?:unknown}|null:null;if(!live)return;
   setBeds(b&&Array.isArray(b.beds)?{failed:false,rows:rows(b.beds).filter(x=>isId(x.patientId)&&isId(x.encounterId)).map(x=>({bed:str(x.bed),patientId:str(x.patientId).toLowerCase(),encounterId:str(x.encounterId).toLowerCase()}))}:{rows:null,failed:true});
  }).catch(()=>{if(live)setBeds({rows:null,failed:true});});
  return()=>{live=false;};},[ward]);
 // One card per patient of the ward, pre-filled from the newest handover this nurse received for that patient.
 useEffect(()=>{if(!beds.rows)return;const latest=(pid:string)=>[...received].filter(h=>str(h.patientId).toLowerCase()===pid).sort((x,y)=>str(y.submittedAt).localeCompare(str(x.submittedAt)))[0];
  const saved:Record<string,Note>=kept&&kept.ward===ward?kept.notes:{};
  // The list of received handovers may be read again while the nurse writes: a card already on screen keeps what it holds.
  setNotes(was=>beds.rows!.map(b=>{const on=was.find(n=>n.patientId===b.patientId&&n.encounterId===b.encounterId);const h=latest(b.patientId);const base:Note={patientId:b.patientId,encounterId:b.encounterId,bed:b.bed,include:true,lv:"",
   s:str(h?.situation),b:str(h?.background),a:str(h?.assessment),r:ownTodo(h?.recommendation),td:"",pd:""};
   if(on)return {...on,bed:b.bed,s:on.s||base.s,b:on.b||base.b,a:on.a||base.a,r:on.r||base.r};
   const d=saved[b.patientId];return d?{...d,encounterId:b.encounterId,bed:b.bed}:base;}));},[beds.rows,received]);
 // What the nurse has changed herself ("patient-field"), and what could not be read, per patient.
 const touched=useRef(new Set<string>());
 const [read,setRead]=useState<Record<string,string[]>>({});
 // The records of each stay, four patients at a time. Only fields nobody has touched are filled; a patient with a saved draft is left as written.
 useEffect(()=>{
  setRead({});touched.current.clear();
  if(!beds.rows?.length)return;let live=true;
  const saved=kept&&kept.ward===ward?kept.notes:{},todo=beds.rows.filter(b=>!saved[b.patientId]);
  void (async()=>{
   const mine=await nursingCall("GET","my-tasks",undefined,"limit=100");
   const tasks=mine.ok&&Array.isArray(mine.data.tasks)?rows(mine.data.tasks):null;
   for(let i=0;i<todo.length&&live;i+=4)await Promise.all(todo.slice(i,i+4).map(async b=>{
    const records=await readStay(b.patientId,b.encounterId,tasks,L);
    if(!live)return;
    setNotes(ns=>ns.map(n=>{
     if(n.patientId!==b.patientId||n.encounterId!==b.encounterId)return n;
     const got=fillFromRecords(n,records,L,x=>showTime(x)),out={...n};
     for(const k of ["s","b","a","td","pd"] as const)if(!touched.current.has(n.patientId+"-"+k))out[k]=got[k];
     return out;}));
    setRead(r=>({...r,[b.patientId]:fillFromRecords({},records,L,x=>x).unread}));
   }));
  })();
  return()=>{live=false;};
 // Not read again when only the language changes: the nurse's own text stays as it is.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[beds.rows,ward]);
 // setToast: what was refused or must be corrected (stays until closed); say: what was saved.
 const notice=useSavedNotice(),setToast=notice.fail,say=notice.say;
 const who=usePatientIdentities(notes.map(n=>n.patientId));
 const setNote=(i:number,k:keyof Note,v:string|boolean)=>{setBad("");touched.current.add(notes[i].patientId+"-"+k);setNotes(ns=>ns.map((n,j)=>j===i?{...n,[k]:v}:n));};
 const name=(pid:string)=>who[pid]?.name??(who[pid]?.loading?"…":t.someone);
 const saveDraft=()=>{kept={ward,shift,to,general,notes:Object.fromEntries(notes.map(n=>[n.patientId,n]))};say(t.draftKept);};
 const cancel=()=>{kept=null;onClose("");};
 /** Another handover of this patient still waits, perhaps for somebody who has gone home. The nurse replaces it here in one press. "" = the way is clear; otherwise what to show. */
 async function replaceOpen(n:Note):Promise<string>{
  const list=await nursingCall("GET","encounters/"+n.encounterId+"/handovers"),old=list.ok?openHandover(list.data.handovers):null;
  if(!old)return handoverRefusal("handover_open_exists",L);
  const named=(v:unknown)=>staff.find(str(v))?.displayName??t.someone;
  if(!await confirmAccessible(t.replace.replace("{a}",named(old.senderId)).replace("{p}",name(n.patientId)).replace("{b}",isId(old.receiverWardId)?t.nextShiftNoWard:named(old.receiverId)),L,{title:t.replaceTitle,confirmLabel:t.replaceYes,cancelLabel:t.cancel,tone:"primary"}))return handoverRefusal("handover_open_exists",L);
  const said={handover:str(old.handoverId).toLowerCase(),reasonCode:"HANDOVER_SUPERSEDED"};
  const w=await nursingCall("POST","handovers/"+said.handover+"/withdraw",{commandId:cmds.id("replace",said),reasonCode:said.reasonCode});
  if(!w.ok)return refusal(w.error,L,serverMessage);
  cmds.done("replace",said);return "";
 }
 async function send(){
  if(busy)return;
  const toWard=to===NEXT_SHIFT;
  if(toWard?!isId(ward):!isId(to)){setBad(toWard?"howa":"hoto");setToast(toWard?t.noWard:t.eTo);document.getElementById(toWard?"howa":"hoto")?.focus();return;}
  const chosen=notes.filter(n=>n.include);
  if(!chosen.length){setToast(t.eNone);return;}
  const noLevel=chosen.find(n=>!n.lv);
  if(noLevel){const id="hol-"+noLevel.patientId;setBad(id);setToast(t.eLevel+" · "+name(noLevel.patientId));document.getElementById(id)?.focus();return;}
  const common={receiver:toWard?"":to,receiverWard:toWard?ward:"",shift:t.shifts[shift],general};
  const words={...t,lvLabel:t.lvLabel} as unknown as Record<string,string>;
  const built=chosen.map(n=>({n,b:handoverBody({...n,lvText:n.lv?t.levels[n.lv]:""},common,words)}));
  const wrong=built.find(x=>!x.b.ok);
  if(wrong&&!wrong.b.ok){const id=wrong.b.field+"-"+wrong.n.patientId;setBad(id);setToast(wrong.b.words+" · "+name(wrong.n.patientId));requestAnimationFrame(()=>{const e=document.getElementById(id);e?.scrollIntoView({block:"center"});e?.focus();});return;}
  setBusy(true);setToast("");
  try{
   for(const {n,b} of built){
    if(!b.ok||sent.current.has(n.patientId))continue;
    // The answer may be lost although the handover was saved: the page looks for it, then repeats the same command, before it says anything.
    const look=async()=>{const l=await nursingCall("GET","encounters/"+n.encounterId+"/handovers");return l.ok?openHandoverLike(l.data.handovers,b.body):null;};
    const put=()=>sendSurely(()=>nursingCall("POST","encounters/"+n.encounterId+"/handovers",{commandId:cmds.id("handover",b.body),...b.body}),{look});
    let r=await put();
    if(!r.ok&&r.error==="handover_open_exists"){const why=await replaceOpen(n);if(why){setToast(t.refused+name(n.patientId)+": "+why);return;}r=await put();}
    // Both commands keep their ids until both are kept, so pressing Send again repeats the handover as a replay and not as a second one.
    if(r.ok&&n.lv){const id=str(r.data.handoverId).toLowerCase(),said={handover:id,stability:STABILITY[n.lv]};
     const k=await sendSurely(()=>nursingCall("POST","handovers/"+id+"/stability",{commandId:cmds.id("stability",said),stability:said.stability}));
     if(!k.ok){setToast(t.levelNotKept+(k.error==="answer_lost"?"":refusal(k.error,L,serverMessage)));return;}
     cmds.done("stability",said);}
    if(!r.ok&&r.error==="answer_lost"){setToast(name(n.patientId)+": "+t.answerLost);return;}
    if(!r.ok){setToast((sent.current.size?t.sentSome.replace("{k}",String(sent.current.size)).replace("{t}",String(built.length))+" ":"")+t.refused+name(n.patientId)+": "+(handoverRefusal(r.error,L)||refusal(r.error,L,serverMessage)));return;}
    cmds.done("handover",b.body);sent.current.add(n.patientId);
   }
   kept=null;
   onClose(toWard?t.sentWard.replace("{w}",wardName||t.nextShiftNoWard):t.sentAll.replace("{n}",staff.find(to)?.displayName??t.someone));
  }finally{setBusy(false);}
 }
 const area=(i:number,k:"s"|"b"|"a"|"r"|"td"|"pd",cls:string,label:string)=>{const n=notes[i],id=cls+"-"+n.patientId;
  return <label className={c.hoArea} htmlFor={id}><WordIcon words={label}/>{label}<textarea id={id} rows={2} maxLength={1000} value={n[k]} aria-invalid={bad===id||undefined} aria-describedby={bad===id?"ho-said":undefined} onChange={e=>setNote(i,k,e.target.value)}/></label>;};
 const wardName=(wards.rows??[]).find(x=>x.wardId===ward)?.name??"";
 const wardWhy=!isId(ward)?wards.failed?t.wardsDown:wards.rows&&!wards.rows.length?t.noWards:t.noWard:beds.failed?t.bedsDown:beds.rows&&!beds.rows.length?t.noBeds:"";
 return <Dw3Page className={kit.page+" "+s.page} data-real-screen-id="M10-S04" data-nurse-write-handover="">
  <div className={c.hoBar}>
   <button type="button" className={"button-secondary "+s.btn} onClick={()=>onClose("")} disabled={busy}><ArrowLeft aria-hidden="true"/>{t.back}</button>
   <h1>{t.title}</h1>
   <button type="button" className={"button-secondary "+s.btn} onClick={saveDraft} data-nurse-handover-draft=""><Save aria-hidden="true"/>{t.draft}</button>
  </div>
  <form className={c.hoGrid} noValidate onSubmit={e=>{e.preventDefault();void send();}}>
   <section className={c.hoCard} aria-labelledby="ho-shift-title">
    <h2 id="ho-shift-title"><Clock aria-hidden="true"/>{t.shiftCard}</h2>
    <div className={c.ho3}>
     <div><label className={s.label} htmlFor="hosh"><Clock aria-hidden="true"/>{t.shift}</label>
      <select className={s.in} id="hosh" value={shift} onChange={e=>setShift(Number(e.target.value))}>{t.shifts.map((x,i)=><option key={x} value={i}>{x}</option>)}</select></div>
     <div><label className={s.label} htmlFor="howa"><Bed aria-hidden="true"/>{t.ward}</label>
      <select className={s.in} id="howa" value={ward} aria-invalid={bad==="howa"||undefined} disabled={wards.failed&&!ward} aria-describedby={bad==="howa"?"ho-said":wards.failed?"howa-why":undefined} onChange={e=>{setWard(e.target.value);sent.current.clear();try{window.localStorage.setItem(WARD_KEY,e.target.value);}catch{/* no storage */}}}>
       <option value="">{t.choose}</option>{(wards.rows??[]).map(w=><option key={w.wardId} value={w.wardId}>{w.name||w.wardId.slice(0,8)}</option>)}
       {ward&&!(wards.rows??[]).some(w=>w.wardId===ward)?<option value={ward}>{ward.slice(0,8)}</option>:null}</select>
      {wards.failed?<span id="howa-why" className={c.sr}>{t.wardsDown}</span>:null}</div>
     <div><label className={s.label} htmlFor="hoto"><Pencil aria-hidden="true"/>{t.to}</label>
      <select className={s.in} id="hoto" value={to} aria-invalid={bad==="hoto"||undefined} aria-describedby={bad==="hoto"?"ho-said":staff.phase==="failed"?"hoto-why":undefined} onChange={e=>{setBad("");setTo(e.target.value);}}>
       <option value={NEXT_SHIFT} data-handover-next-shift="">{wardName?t.nextShift.replace("{w}",wardName):t.nextShiftNoWard}</option><ReceiverOptions entries={staff.entries} lang={L}/></select>
      {staff.phase==="failed"?<span id="hoto-why" className={c.quiet} role="status">{t.staffDown}</span>:null}</div>
    </div>
    <label className={c.hoArea} htmlFor="hogen"><NotebookText aria-hidden="true" className={s.thIcon}/>{t.general}<textarea id="hogen" rows={2} maxLength={500} value={general} onChange={e=>setGeneral(e.target.value)}/></label>
   </section>
   {wardWhy?<p className={c.quiet} role="status">{wardWhy}</p>:null}
   {notes.map((n,i)=>{const pid=n.patientId,ident=who[pid];const sub=[ident?.sex?(/^f/i.test(ident.sex)?t.female:t.male):"",identityAge(ident,L)].filter(Boolean).join(" · ");
    return <section key={pid} className={c.hoCard} aria-labelledby={"ho-p-"+pid} data-handover-patient={pid}>
     <h2 id={"ho-p-"+pid}><LayoutGrid aria-hidden="true"/>{name(pid)}</h2>
     <div className={c.hoTop}>
      <span className={c.hoWho}><b><UserRound aria-hidden="true" className={s.thIcon}/>{name(pid)}</b><small>{sub||"—"}</small></span>
      <span className={c.grow}/>
      <label className={c.hoInclude}><input type="checkbox" checked={n.include} onChange={e=>setNote(i,"include",e.target.checked)}/>{t.include}</label>
      <select id={"hol-"+pid} aria-invalid={bad==="hol-"+pid||undefined} aria-describedby={bad==="hol-"+pid?"ho-said":undefined} required className={s.in+" "+c.hoLevel} aria-label={t.condition.replace("{n}",name(pid))} value={n.lv} onChange={e=>setNote(i,"lv",e.target.value)}><option value="">{t.chooseLevel}</option>{LEVELS.map(l=><option key={l} value={l}>{t.levels[l]}</option>)}</select>
     </div>
     {read[pid]&&<small className={c.hoNote} role="status" data-handover-filled="">{t.filled}{read[pid].length?" "+t.unread+read[pid].join(", ")+".":""}</small>}
     <div className={c.hoSbar}>
      {area(i,"s","hos",t.sit)}{area(i,"b","hob",t.bg)}{area(i,"a","hoa",t.as)}
      {area(i,"r","hor",t.todo)}{area(i,"td","hotd",t.list)}{area(i,"pd","hopd",t.wait)}
     </div>
    </section>;})}
   <small className={c.hoNote}>{t.note}</small>
   <div className={c.acts}>
    <button type="submit" className={"button-primary "+s.btn} disabled={busy} aria-busy={busy||undefined} data-nurse-handover-send=""><Send aria-hidden="true"/>{busy?t.sending:t.send}</button>
    <button type="button" className={"button-secondary "+s.btn} onClick={cancel} disabled={busy}><X aria-hidden="true"/>{t.cancel}</button>
   </div>
  </form>
  <SavedNotice notice={notice} textId="ho-said" className={s.toast} data={{"data-nurse-handover-toast":""}}/>
 </Dw3Page>;
}
export default NurseWriteHandover;
