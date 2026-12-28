"use client";
/**
 * The writing field of the ward round: the last vital signs, today's medicines and the last note stand above it, so the round is written without
 * opening another page. One press on "Save and next patient" records the round at the bed (the ward round command of M04, as in the ward record)
 * and goes on. The six bedside checks are sent as not done: this form asks only for the note, and the service accepts that with a note of five
 * letters or more. A part that could not be read says so; it is never shown as "none".
 */
import {useEffect,useRef,useState,type RefObject} from "react";
import {ArrowRight,Check,HeartPulse,NotebookText,Pencil,Pill} from "lucide-react";
import {bff} from "../../lib/clinical-bff";
import {answerLostText} from "../../lib/clinical/server-message";
import {mayBeSaved} from "../../lib/answer-lost";
import {medicationCall} from "../../lib/dose-administration/client";
import {showTime} from "../../lib/facility-profile";
import {uuidV4} from "../../lib/uuid";
import {observationSessionBoundary} from "../../lib/clinical-notes-and-diagnoses/observation-handoff";
import {useCurrentStaff} from "../app-shell/CurrentStaff";
import {handsSince} from "../app-shell/person-now";
import {isWrittenNote} from "./handover-records.mjs";
import {DOSE_WORD,ROUND_WORD,word} from "../wards-maternity/ward-words";
import styles from "./ward-round.module.css";

type Dose={medication:string;medicationDisplay:string|null;doseValue:string|null;unit:string|null;route:string|null;scheduledAt:string|null;status:string};
type Round={encounterId:string;recordedAt:string;roundType:string;note:string};
const SHOWN=8;
const TEXT={
 en:{title:"Round note",vitals:"Vital signs",medicines:"Medicines",last:"Last note",loading:"Loading…",unread:"could not be read",noVitals:"none recorded yet",noMeds:"none on the medicine chart",noNote:"none yet",more:"{n} more on the medicine chart",
  write:"What did you find and decide?",short:"Write at least 5 letters.",save:"Save",next:"Save and next patient",end:"Save and end the round",saving:"Saving…",saved:"Saved. The round is recorded.",
  refused:"Not saved: your role may not record a round here. Your text is still here.",moved:"Not saved: this patient is no longer in this bed. Go back to the list. Your text is still here.",failed:"Not saved. Press the button again: nothing is recorded twice.",
  other:"Somebody else signed in, so the text was cleared. Write it again under your own name.",wait:"It could not be checked who is signed in. Try again."},
 fr:{title:"Note de visite",vitals:"Signes vitaux",medicines:"Médicaments",last:"Dernière note",loading:"Chargement…",unread:"lecture impossible",noVitals:"aucun pour le moment",noMeds:"aucun sur la feuille de traitement",noNote:"aucune pour le moment",more:"{n} de plus sur la feuille de traitement",
  write:"Qu’avez-vous constaté et décidé ?",short:"Écrivez au moins 5 lettres.",save:"Enregistrer",next:"Enregistrer et patient suivant",end:"Enregistrer et finir la tournée",saving:"Enregistrement…",saved:"Enregistré. La visite est notée.",
  refused:"Non enregistré : votre rôle ne peut pas noter une visite ici. Votre texte est conservé.",moved:"Non enregistré : ce patient n’est plus dans ce lit. Revenez à la liste. Votre texte est conservé.",failed:"Non enregistré. Appuyez de nouveau : rien n’est noté deux fois.",
  other:"Une autre personne s’est connectée ; le texte a été effacé. Écrivez-le de nouveau sous votre nom.",wait:"Impossible de vérifier qui est connecté. Réessayez."},
} as const;

/** The chart names a unit with its list ("list | MG"): only the unit is for people. */
const unitOf=(v:string|null)=>v?.split(" | ").pop()??null;
/** One line for each medicine, not one for each of its doses of the next two weeks: the first dose still to be given, or the last one when none is left. */
function oncePerMedicine(doses:Dose[]):Dose[]{
 const kept=new Map<string,Dose>(),open=(d:Dose)=>d.status==="DUE"||d.status==="CHECKED";
 for(const d of doses){const k=[d.medication,d.doseValue,d.unit,d.route].join("|"),was=kept.get(k);if(!was||!open(was))kept.set(k,d);}
 return [...kept.values()];
}

/** vitals: the last readings in one line; null while they load, "failed" when a part could not be read. typed: tells the page that text is waiting to be saved. */
export function WardRoundNote({lang,role,wardId,bedId,patientId,encounterId,vitals,hasNext,ready,typed,onNext,onSaved}:{lang:"en"|"fr";role:"nurse"|"doctor";wardId:string;bedId:string;patientId:string;encounterId:string;
 vitals:string|"failed"|null;hasNext:boolean;/** True: the writing field takes the focus. */ready:boolean;typed:RefObject<boolean>;onNext:()=>void;onSaved?:()=>void}){
 const t=TEXT[lang];
 const [note,setNote]=useState(""),[msg,setMsg]=useState<{bad:boolean;text:string}|null>(null),[busy,setBusy]=useState(false),[tick,setTick]=useState(0);
 const [doses,setDoses]=useState<Dose[]|"failed"|null>(null),[last,setLast]=useState<Round|"none"|"failed"|null>(null);
 const area=useRef<HTMLTextAreaElement|null>(null),begun=useRef<string|null>(null),draft=useRef<{key:string;id:string}|null>(null),live=useRef(true);
 const staffNow=useCurrentStaff();
 useEffect(()=>{live.current=true;return()=>{live.current=false;typed.current=false;};},[typed]);
 useEffect(()=>{if(ready)area.current?.focus();},[ready]);
 useEffect(()=>{let on=true;
  void medicationCall<{doses?:Dose[]}>("GET","mar/"+patientId).then(r=>{if(on)setDoses(r.ok&&Array.isArray(r.data?.doses)?r.data.doses:"failed");});
  return()=>{on=false;};},[patientId]);
 useEffect(()=>{let on=true;
  void bff<{rounds?:Round[]}>("beds","GET","stay-rounds/"+encounterId).then(r=>{if(!on)return;
   if(!r.ok||!Array.isArray(r.data?.rounds)){setLast("failed");return;}
   setLast(r.data.rounds.find(x=>x.encounterId?.toLowerCase()===encounterId.toLowerCase()&&isWrittenNote(x.note))??"none");});
  return()=>{on=false;};},[encounterId,tick]);
 const write=(v:string)=>{if(!note)begun.current=observationSessionBoundary();typed.current=!!v.trim();setNote(v);setMsg(null);};
 const save=async(goOn:boolean)=>{
  const text=note.replace(/[^\S\n]/g," ").trim(); // a pasted tab would be refused by the service
  if(busy)return;
  if(text.length<5){setMsg({bad:true,text:t.short});area.current?.focus();return;}
  setBusy(true);setMsg(null);
  try{
   // On a shared computer: what one person typed is never recorded in the name of the person who signed in after them.
   const now=observationSessionBoundary(),hands=await handsSince(begun.current,now,staffNow);
   if(!live.current)return;
   if(hands==="other"){setNote("");typed.current=false;setMsg({bad:true,text:t.other});return;}
   if(hands==="wait"){setMsg({bad:true,text:t.wait});return;}
   begun.current=now;
   // One command id for one text at one bed: a second press after a lost answer is not a second round.
   const key=JSON.stringify([bedId,encounterId,text]);
   if(draft.current?.key!==key)draft.current={key,id:uuidV4()};
   const id=draft.current.id;
   const r=await bff("beds","POST","rounds/"+wardId.toLowerCase(),{idempotencyKey:id,body:{commandId:id,bedId,encounterId,roundType:role==="doctor"?"PHYSICIAN_ROUND":"NURSING_HOURLY",
    checkPain:false,checkPosition:false,checkToileting:false,checkPossessions:false,checkIvSite:false,checkSkinFalls:false,painScore:null,news2Score:null,escalationNeeded:false,note:text}});
   if(!live.current)return;
   if(!r.ok){setMsg({bad:true,text:r.status===401||r.status===403?t.refused:r.status===404||r.status===409?t.moved:mayBeSaved({status:r.status,code:r.error})?answerLostText(lang):t.failed});return;}
   draft.current=null;typed.current=false;setNote("");setMsg({bad:false,text:t.saved});setTick(n=>n+1);onSaved?.();
   if(goOn)onNext();
  }catch{if(live.current)setMsg({bad:true,text:t.failed});}
  finally{if(live.current)setBusy(false);}
 };
 const said=(v:string|null)=>v===null?t.loading:v;
 const eachMedicine=Array.isArray(doses)?oncePerMedicine(doses):[];
 const meds=doses===null?null:doses==="failed"?t.unread:!doses.length?t.noMeds:eachMedicine.slice(0,SHOWN).map(d=>[d.medicationDisplay??d.medication,d.doseValue,unitOf(d.unit)].filter(Boolean).join(" ")+" · "+(d.scheduledAt?showTime(d.scheduledAt)+" · ":"")+word(lang,DOSE_WORD,d.status)).join("; ")
  +(eachMedicine.length>SHOWN?"; "+t.more.replace("{n}",String(eachMedicine.length-SHOWN)):"");
 const noted=last===null?null:last==="failed"?t.unread:last==="none"?t.noNote:showTime(last.recordedAt)+" · "+word(lang,ROUND_WORD,last.roundType)+" · "+last.note;
 return <form className={styles.card} aria-labelledby="ward-round-note-title" noValidate data-ward-round-note="" onSubmit={e=>{e.preventDefault();void save(true);}}>
  <b id="ward-round-note-title" className={styles.cardTitle}>{t.title}</b>
  <div className={styles.orderRow}><HeartPulse aria-hidden="true"/> <b>{t.vitals}</b>: {said(vitals==="failed"?t.unread:vitals===""?t.noVitals:vitals)}</div>
  <div className={styles.orderRow}><Pill aria-hidden="true"/> <b>{t.medicines}</b>: {said(meds)}</div>
  <div className={styles.orderRow}><NotebookText aria-hidden="true"/> <b>{t.last}</b>: {said(noted)}</div>
  <label htmlFor="w_note" className={styles.label}><Pencil aria-hidden="true"/>{t.write} *</label>
  <textarea id="w_note" ref={area} className={styles.in+" "+styles.area} maxLength={1000} value={note} aria-invalid={msg?.bad||undefined} aria-describedby="ward-round-patient w_note_msg" onChange={e=>write(e.target.value)}/>
  <small id="w_note_msg" className={styles.small+(msg?.bad?" "+styles.msg:"")} role="status">{msg?.text}</small>
  <div className={styles.formEnd}>
   <button type="button" className={styles.sm} disabled={busy} onClick={()=>void save(false)}><Check aria-hidden="true"/>{t.save}</button>
   <button type="submit" className={styles.sm+" "+styles.p} disabled={busy} aria-busy={busy||undefined} data-save-next=""><ArrowRight aria-hidden="true"/>{busy?t.saving:hasNext?t.next:t.end}</button>
  </div>
 </form>;
}
