"use client";
/**
 * The nurse's "Record vital signs" form, exactly as drawn in 3-nurse.html (13 Dec 2026, "<NFL>" block, PAGES["Vital signs"] with a row
 * chosen): the page head (Record vital signs, "name · where"), the patient card (name, "sex · age · MRN · where", the allergy pill), and
 * one card with the six readings and Pain, the "Outside normal range" line, Weight and Comment, then Cancel and Save readings.
 *
 * NEWS2 (owner decision 2026-12-12, lib/triage-news.mjs): the score is worked out from the readings as they are typed, with the Royal
 * College of Physicians limits: 7 or more is an emergency response, 5 or 6 (or one sign scoring 3) an urgent response, 1 to 4 a ward
 * response. "Outside normal range" lists the readings that score NEWS2 points (the NEWS2 normal band), so no second set of limits is kept
 * here. An urgent or emergency score is the one CriticalAlert. NEWS2 needs whether SpO₂ was taken on oxygen and the level of consciousness,
 * which the drawing does not ask: both are asked in the drawn field row (CONFLICTS in FILES.md). The score is a guide; the observation
 * service still decides admission, quarantine and escalation (its alert register raises the doctor's alert, unchanged).
 *
 * Writes: the existing M06 bedside capture through /api/clinical/longitudinal/{patient}/{stay}/observation-commands (capture, source,
 * request verification for each reading), on the stay's revision read from /summary. One set of observation and command ids per intent:
 * a retry after a lost answer resends the same commands and skips the ones already confirmed, so no reading is stored twice.
 */
// The drawing's own sheet first, so this page's overrides come after it.
import {SavedNotice,useSavedNotice} from "../ui/SavedNotice";
import "../drawn/Dw3";
import {useEffect,useRef,useState} from "react";
import {useRouter} from "next/navigation";
import {takeActivePatient} from "../../lib/patient-context/active-patient";
import {ArrowLeft,Brain,Check,Droplet,TriangleAlert,type LucideIcon} from "lucide-react";
import {ActivityBeatIcon,HeartbeatIcon,KidIcon,LungsIcon,NotesIcon,SadIcon,ScaleIcon,TemperatureIcon} from "../ui/drawn-glyphs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useFacilityProfile} from "../../lib/facility-profile";
import {csrfHeader} from "../../lib/clinical-bff";
import {uuidV4} from "../../lib/uuid";
import {observationSessionBoundary} from "../../lib/clinical-notes-and-diagnoses/observation-handoff";
import {recordVitalRound,ROUND_NOT_NOTED} from "../../lib/nursing/vital-round";
import {NEWS_NOT_FOR,NEWS_RESPONSE,newsApplies,pregnancyAsked,triageNews} from "../../lib/triage-news.mjs";
import {NOT_FOR_PREGNANCY,ageInMonths,judgeVitals} from "../../lib/triage/vital-range.mjs";
import {useTriageOptions} from "../../lib/triage/use-triage-options";
import {VITAL_CODES,checkVitals,newsReadings,vitalsCommands,type VitalsForm} from "../../lib/nursing/carry-out.mjs";
import {patientRef} from "../../lib/dashboards/nurse.mjs";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {allergyGapWords} from "../../lib/allergies/allergy-reading.mjs";
import {usePatientIdentities} from "../shared-pickers/pickers";
import {CriticalAlert,CriticalAlerts,StateMessage} from "../dashboards/kit";
import {DrawnHead,kit} from "./NurseKit";
import {NurseTellDoctor} from "./NurseTellDoctor";
import {NoCriticalLimits} from "../observations/NoCriticalLimits";
import {Dw3Page} from "./Dw3Page";
import s from "./nurse-triage.module.css";
import c from "./nurse-carry-out.module.css";

type Lang="en"|"fr";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const VITALS_RECORD_TEXT={
 en:{title:"Record vital signs",years:"years",female:"Female",male:"Male",notRecorded:"Not recorded",allergy:"Allergy: {a}",
  temp:"Temperature (°C)",sys:"BP top (mmHg)",dia:"BP bottom (mmHg)",hr:"Pulse (per minute)",rr:"Breathing (per minute)",o2:"SpO₂ (%)",pain:"Pain (0 to 10)",
  weight:"Weight (kg)",comment:"Comment",oxygen:"SpO₂ taken on",air:"Room air",onOxygen:"Oxygen",avpu:"Consciousness",choose:"Choose",pregnant:"Pregnant?",no:"No",yes:"Yes",notKnown:"Not known",
  avpuOpts:[["A","Alert"],["C","New confusion"],["V","Responds to voice"],["P","Responds to pain"],["U","Unresponsive"]],
  cancel:"Cancel",toList:"Back to the list",save:"Save readings",saving:"Saving…",outside:"Outside normal range: {l}",
  news:"NEWS2 {n}",newsWard:"NEWS2 {n}: keep observing",
  eVital:"Enter {l}",eWrong:"{l} looks wrong. Check and retype.",eBp:"BP bottom must be lower than BP top",ePain:"Pain is 0 to 10",eWeight:"Weight looks wrong. Check and retype.",
  eOxygen:"Say whether SpO₂ was taken on room air or oxygen",eAvpu:"Choose the level of consciousness",
  saved:"Readings saved",flagged:"Saved and flagged. Tell the doctor.",unchecked:"Alerts could not be checked.",
  noPatient:"Choose the patient from the Vital signs list first.",loadFailed:"The patient's stay could not be read. Try again.",denied:"Your role cannot record vital signs for this patient.",
  session:"Your session has ended. Sign in again.",lost:"The answer did not arrive. Press Save readings again: nothing is recorded twice.",
  refused:"Not saved: the observation service did not accept a reading. Check the readings and try again.",held:"Not saved: the record changed or a reading is held for review. Open the patient again before retrying.",
  partial:"Some readings were saved before the service stopped. Press Save readings again to send the rest."},
 fr:{title:"Noter les constantes",years:"ans",female:"Femme",male:"Homme",notRecorded:"Non renseigné",allergy:"Allergie : {a}",
  temp:"Température (°C)",sys:"TA systolique (mmHg)",dia:"TA diastolique (mmHg)",hr:"Pouls (par minute)",rr:"Respiration (par minute)",o2:"SpO₂ (%)",pain:"Douleur (0 à 10)",
  weight:"Poids (kg)",comment:"Commentaire",oxygen:"SpO₂ prise sous",air:"Air ambiant",onOxygen:"Oxygène",avpu:"Conscience",choose:"Choisir",pregnant:"Enceinte ?",no:"Non",yes:"Oui",notKnown:"Ne sait pas",
  avpuOpts:[["A","Éveillé"],["C","Confusion nouvelle"],["V","Répond à la voix"],["P","Répond à la douleur"],["U","Ne répond pas"]],
  cancel:"Annuler",toList:"Retour à la liste",save:"Enregistrer les mesures",saving:"Enregistrement…",outside:"Hors de la plage normale : {l}",
  news:"NEWS2 {n}",newsWard:"NEWS2 {n} : poursuivre la surveillance",
  eVital:"Saisissez {l}",eWrong:"{l} semble faux. Vérifiez et ressaisissez.",eBp:"La diastolique doit être inférieure à la systolique",ePain:"La douleur va de 0 à 10",eWeight:"Le poids semble faux. Vérifiez et ressaisissez.",
  eOxygen:"Indiquez si la SpO₂ a été prise à l’air ambiant ou sous oxygène",eAvpu:"Choisissez le niveau de conscience",
  saved:"Mesures enregistrées",flagged:"Enregistré et signalé. Prévenez le médecin.",unchecked:"Les alertes n’ont pas pu être vérifiées.",
  noPatient:"Choisissez d’abord le patient dans la liste Signes vitaux.",loadFailed:"Le séjour du patient n’a pas pu être lu. Réessayez.",denied:"Votre rôle ne permet pas de saisir les signes vitaux de ce patient.",
  session:"Votre session a pris fin. Reconnectez-vous.",lost:"La réponse n’est pas arrivée. Appuyez de nouveau sur Enregistrer les mesures : rien n’est enregistré deux fois.",
  refused:"Non enregistré : le service des observations a refusé une mesure. Vérifiez les mesures et réessayez.",held:"Non enregistré : le dossier a changé ou une mesure est retenue pour revue. Rouvrez le patient avant de réessayer.",
  partial:"Une partie des mesures a été enregistrée avant l’arrêt du service. Appuyez de nouveau sur Enregistrer les mesures pour envoyer le reste."},
} as const;
type T=typeof VITALS_RECORD_TEXT.en|typeof VITALS_RECORD_TEXT.fr;

/** The drawn readings (codes, units and typing-error bounds from lib/nursing/carry-out) with their icons. */
const ICONS={t:TemperatureIcon,sys:ActivityBeatIcon,dia:ActivityBeatIcon,hr:HeartbeatIcon,rr:LungsIcon,o2:Droplet} as const;
export const VITALS=VITAL_CODES.map(v=>({...v,icon:ICONS[v.id]}));
type Form=VitalsForm;
/** What was saved, kept so that the alerts can be read again without sending a reading twice. */
type Saved={ids:string[];note:string;line:string;worrying:boolean;noted:boolean};
/** The alerts of one reading; null when the register refused, failed or answered without its list. Null is never "no alert". */
async function readingAlerts(id:string):Promise<{kind?:string}[]|null>{
 try{
  const r=await fetch("/api/clinical/observation-governance/alerts?observationId="+encodeURIComponent(id),{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
  if(r.status!==200)return null;
  const items=(await r.json() as {items?:unknown}).items;
  return Array.isArray(items)?items as {kind?:string}[]:null;
 }catch{return null;}
}
const BLANK:Form={t:"",sys:"",dia:"",hr:"",rr:"",o2:"",pain:"",oxygen:"",avpu:"",wt:"",com:""};
const clean=(v:string)=>v.trim().replace(",",".");
export {newsReadings};

/** A message the list page shows after the form closes (the drawing's toast on the Vital signs list). Read once. */
let flash="";
export function takeVitalsFlash(){const m=flash;flash="";return m;}

/**
 * Saves one set of readings for a stay, one command per step. After a lost answer the same commands are sent again; after a refusal the refused ones
 * and those behind it get new ids.
 */
export function NurseVitalsRecord({patientId,encounterId,where,onClose}:{patientId:string;encounterId:string;where?:string;/** readings: the saved values in one line, for the drawn "Done" row of the list. */onClose:(message:string,readings?:string)=>void}){
 useFacilityProfile();
 const [lang]=useShellLanguage();const L:Lang=lang==="fr"?"fr":"en";const t:T=VITALS_RECORD_TEXT[L];
 const who=usePatientIdentities(UUID.test(patientId)?[patientId.toLowerCase()]:[])[patientId.toLowerCase()];
 const allergy=usePatientAllergyStatus(patientId,L);
 const roundId=useRef<string|null>(null);
 const [f,setF]=useState<Form>(BLANK),[bad,setBad]=useState(""),[busy,setBusy]=useState(false);
 // Saved readings outside the range for which the hospital's limits raised no alert: the nurse tells the doctor from here (V1165).
 // unchecked: the alert register could not be read for some readings; raised: the doctor is to be told (HAZ-18).
 const [after,setAfter]=useState<Saved&{raised:boolean;unchecked:boolean}|null>(null);
 const batch=useRef<{key:string;commands:ReturnType<typeof vitalsCommands>;next:number;revision:number|null}|null>(null);
 const mounted=useRef(true);useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 // setToast: what was refused or must be corrected (stays until closed).
 const notice=useSavedNotice(),setToast=notice.fail;
 const set=(k:keyof Form)=>(e:{target:{value:string}})=>{setBad("");setF(x=>({...x,[k]:e.target.value}));};
 const [pg,setPg]=useState(""),asked=pregnancyAsked(who),patient={age:who?.age??null,pregnant:asked&&pg==="yes"},applies=newsApplies(patient),options=useTriageOptions();
 const news=triageNews(newsReadings(f),patient);
 const judged=judgeVitals(f as unknown as Record<string,string>,ageInMonths(who),options.vitalRanges,patient.pregnant);
 const complete=(!!news||!applies)&&VITALS.every(v=>v.id==="dia"||f[v.id].trim())&&!!f.avpu&&!!f.oxygen;
 // "Outside normal range": the readings that score NEWS2 points (the NEWS2 normal band). BP bottom and pain are not scored by NEWS2.
 const outside=news?Object.entries(news.points).filter(([,p])=>p>0).map(([code])=>{
  const v=VITALS.find(x=>x.code===code||(x.id==="o2"&&code.startsWith("SPO2")));
  if(code==="AVPU")return t.avpu+" "+(t.avpuOpts.find(o=>o[0]===f.avpu)?.[1]??f.avpu);
  return v?t[v.label].replace(/ \(.*/,"")+" "+clean(f[v.id]):code;}):applies?[]:judged.outside.map(id=>{const v=VITALS.find(x=>x.id===id)!;return t[v.label].replace(/ \(.*/,"")+" "+clean(f[v.id]);});
 const base="/api/clinical/longitudinal/"+encodeURIComponent(patientId)+"/"+encodeURIComponent(encounterId);
 /** Reads the alerts of the saved readings, then closes the form, or keeps the page open while something is left to do. */
 async function checkAlerts(saved:Saved){
  const reads=await Promise.all(saved.ids.map(readingAlerts));
  if(!mounted.current)return;
  const unchecked=reads.some(r=>r===null),alerts=reads.flatMap(r=>r??[]);
  const raised=alerts.length>0||saved.worrying,critical=alerts.some(x=>x?.kind==="CRITICAL");
  flash=raised?t.flagged:unchecked?t.saved+". "+t.unchecked:t.saved;
  if(!saved.noted)flash+=(/[.!]$/.test(flash)?" ":". ")+ROUND_NOT_NOTED[L];
  // A critical alert stands in the list with its own Tell doctor. Without one the list has no row to press, so the button is offered here.
  if(!critical&&(saved.worrying||unchecked)){setAfter({...saved,raised,unchecked});window.scrollTo(0,0);return;}
  onClose(flash,saved.line);
 }
 async function recheck(){
  if(busy||!after)return;
  setBusy(true);
  try{await checkAlerts(after);}finally{if(mounted.current)setBusy(false);}
 }
 async function save(){
  if(busy)return;
  const problem=checkVitals(f,t as unknown as Record<string,string>);
  if(problem){const i=problem.indexOf(":");setBad(problem.slice(0,i));setToast(problem.slice(i+1));requestAnimationFrame(()=>document.getElementById("nv-"+problem.slice(0,i))?.focus());return;}
  const key=JSON.stringify([patientId,encounterId,f,patient.pregnant]);
  const boundary=observationSessionBoundary();
  setBusy(true);setToast("");
  try{
   if(!batch.current||batch.current.key!==key)batch.current={key,commands:vitalsCommands(f,new Date().toISOString(),uuidV4,patient),next:0,revision:null};
   const b=batch.current;
   if(b.revision===null){
    const r=await fetch(base+"/summary",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
    if(r.status===401){setToast(t.session);return;}
    if(r.status===403||r.status===404){setToast(t.denied);return;}
    const j=r.ok?await r.json() as {patientId?:string;encounterId?:string;data?:{revision?:number}}:null;
    if(!j||j.patientId!==patientId.toLowerCase()&&j.patientId!==patientId||!Number.isSafeInteger(j.data?.revision)){setToast(t.loadFailed);return;}
    b.revision=j.data!.revision as number;
   }
   for(let i=b.next;i<b.commands.length;i++){
    if(!mounted.current||observationSessionBoundary()!==boundary)return;
    const cmd=b.commands[i];
    const r=await fetch(base+"/observation-commands",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
     headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},
     body:JSON.stringify({operation:cmd.operation,inputs:cmd.inputs,commandId:cmd.commandId,expectedRevision:b.revision})});
    if(r.status===401){setToast(t.session);return;}
    if(r.status===403||r.status===404){setToast(t.denied);return;}
    if(r.status!==200){
     // A definite refusal renews the refused and later commands (a new intent); a lost answer (5xx) keeps them for a replay.
     if(r.status<500)for(let k=i;k<b.commands.length;k++)b.commands[k]={...b.commands[k],commandId:uuidV4()};
     if(r.status===409){b.revision=null;setToast(i>0?t.partial:t.held);return;}
     setToast(r.status>=500?t.lost:i>0?t.partial:t.refused);return;
    }
    const ack=await r.json() as {revision?:number};
    if(!Number.isSafeInteger(ack.revision)){setToast(t.lost);return;}
    b.revision=ack.revision as number;b.next=i+1;
   }
   // The observation service's own alert register: any alert raised for these readings means the doctor is to be told.
   const scored=[...new Set(b.commands.filter(x=>x.operation.startsWith("observation.capture")).map(x=>x.observationId))];
   const worrying=news?.response==="urgent"||news?.response==="emergency"||outside.length>0;
   batch.current=null;
   const noted=await recordVitalRound(encounterId,news,roundId.current??=uuidV4(),L);
   roundId.current=null;
   const word=(label:string)=>label.replace(/ \(.*/,"").toLowerCase();
   const line=[clean(f.t)+" °C",clean(f.sys)+"/"+clean(f.dia),word(t.hr)+" "+clean(f.hr),word(t.rr)+" "+clean(f.rr),"SpO₂ "+clean(f.o2)+"%"].join(" · ");
   await checkAlerts({ids:scored,line,worrying,noted,note:[outside.length?outside.join(", "):line,news?t.news.replace("{n}",String(news.total)):""].filter(Boolean).join(" · ")});
  }catch{setToast(t.lost);}
  finally{if(mounted.current)setBusy(false);}
 }
 const demo=[who?.sex?(/^f/i.test(who.sex)?t.female:t.male):"",who?.age!=null?who.age+" "+t.years:"",UUID.test(patientId)?patientRef(patientId):"",where??""].filter(Boolean).join(" · ");
 const name=who?.name??(who?.loading?"…":t.notRecorded);
 const fld=(id:keyof Form,label:string,Icon:LucideIcon,extra:Record<string,string>={})=><div className={s.field} key={id}>
  <label className={s.label} htmlFor={"nv-"+id}><Icon aria-hidden="true"/>{label}</label>
  <input className={s.in} id={"nv-"+id} autoComplete="off" value={f[id]} onChange={set(id)} aria-invalid={bad===id||undefined} {...extra}/></div>;
 const opt=(id:keyof Form,label:string,Icon:LucideIcon,options:readonly (readonly [string,string])[])=><div className={s.field} key={id}>
  <label className={s.label} htmlFor={"nv-"+id}><Icon aria-hidden="true"/>{label}</label>
  <select className={s.in} id={"nv-"+id} value={f[id]} onChange={set(id)} aria-invalid={bad===id||undefined}>{options.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></div>;
 return <Dw3Page className={kit.page+" "+s.page} data-real-screen-id="M06-S01" data-nurse-vitals-record="" data-patient-id={patientId}>
  <DrawnHead icon={HeartbeatIcon} title={t.title} sub={[name,where].filter(Boolean).join(" · ")}/>
  <section className={s.card} aria-label={name} data-nurse-vitals-banner="">
   <b className={s.who}>{name}</b>
   {demo?<div className={s.g}>{demo}</div>:null}
   {allergy.status==="present"?<div className={s.pill+" "+s.mt8} data-tone="urg"><TriangleAlert aria-hidden="true"/>{t.allergy.replace("{a}",allergy.summary)}</div>
    :allergy.status==="unknown"?<div className={s.pill+" "+s.mt8} data-tone="warn"><TriangleAlert aria-hidden="true"/>{allergyGapWords(allergy.why,L)}</div>:null}
  </section>
  <NoCriticalLimits lang={L}/>
  {after?<section className={s.card} data-nurse-vitals-flagged="">
   {after.raised?<div className={s.pill+" "+s.warn} data-tone="urg" role="alert"><TriangleAlert aria-hidden="true"/>{t.flagged} {after.note}</div>
    :<div className={s.pill} data-tone="ok" role="status"><Check aria-hidden="true"/>{t.saved}</div>}
   {after.unchecked?<StateMessage kind={busy?"loading":"unavailable"} message={t.unchecked} onRetry={busy?undefined:()=>void recheck()} lang={L}/>:null}
   <div className={s.end}>
    <button type="button" className={"button-secondary "+s.btn} onClick={()=>onClose(flash,after.line)}><ArrowLeft aria-hidden="true"/>{t.toList}</button>
    {after.raised?<NurseTellDoctor patientId={patientId} direct={{note:after.note,encounterId}}/>:null}
   </div>
  </section>:<form className={s.card} noValidate onSubmit={e=>{e.preventDefault();void save();}} data-nurse-vitals-card="">
   <div className={s.row+" "+s.vitals}>
    {VITALS.map(v=>fld(v.id,t[v.label],v.icon,{inputMode:"decimal"}))}
    {fld("pain",t.pain,SadIcon,{inputMode:"numeric"})}
   </div>
   <div role="alert" aria-live="polite" data-nurse-vitals-warn="">
    {outside.length?<div className={s.pill+" "+s.warn} data-tone="urg"><TriangleAlert aria-hidden="true"/>{t.outside.replace("{l}",outside.join(", "))}</div>:null}{applies?null:<p className={s.g}>{NEWS_NOT_FOR[L]}{judged.notMade?.length?" "+NOT_FOR_PREGNANCY[L].replace("{l}",outside.join(", ")):""}</p>}
    {complete&&news&&(news.response==="urgent"||news.response==="emergency")?<div className={c.news}><CriticalAlerts label={t.news.replace("{n}",String(news.total))}>
     <CriticalAlert id="nurse-vitals-news2" title={t.news.replace("{n}",String(news.total))} detail={NEWS_RESPONSE[news.response][L]}/></CriticalAlerts></div>
     :complete&&news?<div className={s.pill+" "+s.warn} data-tone={news.response==="ward"?"warn":"ok"} data-news2={news.total}>{t.newsWard.replace("{n}",String(news.total))}</div>:null}
   </div>
   {/* Not drawn: NEWS2 needs these two answers (CONFLICTS in FILES.md). */}
   <div className={s.row}>
    {opt("oxygen",t.oxygen,Droplet,[["",t.choose],["ROOM_AIR",t.air],["SUPPLEMENTAL_OXYGEN",t.onOxygen]])}
    {asked&&<div className={s.field}><label className={s.label} htmlFor="nv-pg"><KidIcon aria-hidden="true"/>{t.pregnant}</label>
     <select className={s.in} id="nv-pg" value={pg} onChange={e=>setPg(e.target.value)}><option value="">{t.choose}</option><option value="no">{t.no}</option><option value="yes">{t.yes}</option><option value="unknown">{t.notKnown}</option></select></div>}
    {opt("avpu",t.avpu,Brain,[["",t.choose],...t.avpuOpts])}
   </div>
   <div className={s.row}>{fld("wt",t.weight,ScaleIcon,{inputMode:"decimal"})}{fld("com",t.comment,NotesIcon,{maxLength:"500"})}</div>
   <div className={s.end}>
    <button type="button" className={"button-secondary "+s.btn} onClick={()=>onClose("")} disabled={busy}><ArrowLeft aria-hidden="true"/>{t.cancel}</button>
    <button type="submit" className={"button-primary "+s.btn} disabled={busy} aria-busy={busy||undefined} data-nurse-vitals-save=""><Check aria-hidden="true"/>{busy?t.saving:t.save}</button>
   </div>
  </form>}
  <SavedNotice notice={notice} className={s.toast} data={{"data-nurse-vitals-toast":""}}/>
 </Dw3Page>;
}

/** M06-S01 for a nurse: the patient handed over from a list (shared patient context); without one, the Vital signs list says what to do. */
export function NurseVitalsRecordRoute(){
 const [lang]=useShellLanguage();const t=VITALS_RECORD_TEXT[lang==="fr"?"fr":"en"];
 const router=useRouter();
 const [who,setWho]=useState<{patient:string;encounter:string}|null|undefined>(undefined);
 useEffect(()=>{const a=takeActivePatient();setWho(a&&UUID.test(a.patient)&&UUID.test(a.encounter)?{patient:a.patient.toLowerCase(),encounter:a.encounter.toLowerCase()}:null);},[]);
 // Client navigation keeps the saved message (takeVitalsFlash) for the list page's toast.
 const back=()=>{router.push("/workforce/nurse?view=vitals");};
 if(who===undefined)return null;
 if(who===null)return <Dw3Page className={kit.page+" "+s.page} data-real-screen-id="M06-S01" data-nurse-vitals-record="none">
  <DrawnHead icon={HeartbeatIcon} title={t.title}/>
  <section className={s.card}><p className={s.g} role="status">{t.noPatient}</p>
   <div className={s.end}><a className={"button-primary "+s.btn} href="/workforce/nurse?view=vitals"><ArrowLeft aria-hidden="true"/>{lang==="fr"?"Signes vitaux":"Vital signs"}</a></div></section>
 </Dw3Page>;
 return <NurseVitalsRecord patientId={who.patient} encounterId={who.encounter} onClose={back}/>;
}
export default NurseVitalsRecord;
