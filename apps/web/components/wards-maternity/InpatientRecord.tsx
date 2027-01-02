"use client";
/**
 * The drawn inpatient record of 14-wards-maternity.html (profile, ten record tabs, their cards, buttons, forms and printed documents)
 * and the drawn Ward settings page. Driven by ward-record-spec.ts. Observations, medicines, care plan and tasks, and the fluid balance chart
 * (V700) read their services; the fluid and care-plan forms save. Cards and forms without a service keep "Not connected: <reason>".
 * Nothing here invents a patient, a reading or a dose.
 */
import {DeceasedNote} from "../registry/DeathMark";
import {RESULTS_GO_TO,resultsDoctor,stayReason} from "../../lib/beds/stay-reason";
import {readOpenAlerts} from "../../lib/nursing/patient-alerts.mjs";
import {BedMark} from "../ui/BedMark";
import {useEffect,useRef,useState} from "react";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {ArrowLeft,ArrowLeftRight,BedDouble,Check,DoorOpen,Lock,Settings,ShieldAlert,X} from "lucide-react";
import Link from "next/link";
import {FirstDayLink} from "../facility-configuration/FirstDayLink";
import {useRouter} from "next/navigation";
import {handOffActivePatient} from "../../lib/patient-context/active-patient";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useBedsPage} from "../app-shell/ShellControls";
import {useMayChange,useMayRead} from "../../lib/app-shell/viewer-access";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {Card,Empty,Head,Pill,Table} from "../drawn-work/DrawnWork";
import {Crumb,FormDialog,Kv,NotConnected,PTabs,Profile,Stack,type L} from "../drawn-work/DrawnKit";
import {WardTheatreCard} from "../surgery-and-theatre/TheatreCare";
import {StoredDocuments} from "../document-store/StoredDocuments";
import {GOES_STRAIGHT,MAIN_ACTIONS,PRINT_ICON as Printer,RECORD_TABS,WARD_SETTINGS,recordForm,tabOfForm,tr} from "./ward-record-spec";
import {WardShell} from "./WardShell";
import {heldWords,sendVitalSet,vitalSetDraft,type VitalSetDraft,type VitalSetResult} from "../../lib/observations/vital-set.mjs";
import {impossible} from "../../lib/triage-vitals.mjs";
import {bff,csrfHeader,uuid,type Result} from "../../lib/clinical-bff";
import {isDischargeWait,stayPaymentWords,withoutPayment,type StayPayment,type WithoutPayment} from "../../lib/beds/discharge-payment.mjs";
import {answerLostText,serverMessage} from "../../lib/clinical/server-message";
import {DISCHARGE_PLAN_MAX,tooLong} from "../../lib/clinical/kept-text.mjs";
import {NOT_ASKED} from "../../lib/nursing/round-checks.mjs";
import {mayBeSaved} from "../../lib/answer-lost";
import {nursingCall} from "../../lib/nursing/client";
import {ASK_AFTER_MS,alertsReached,type SentAlert} from "../../lib/nursing/alert-reached.mjs";
import {DOCTOR_REPORT_TEXT} from "../nursing/nurse-doctor-report";
import {medicationCall} from "../../lib/dose-administration/client";
import {readBoards} from "../../lib/beds/read-boards";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {facilityToday,facilityZone,showTime,useFacilityProfile} from "../../lib/facility-profile";
import stayList from "./ward-stay-list.module.css";
import {bedToMoveTo,dayOfTime,readVitals,stayTime,vitalRows,type BoardBed} from "../../lib/beds/ward-record";
import {facilityInputToIso} from "../dashboards/kit";
import {allergyCall} from "../../lib/allergies/client";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {allergyGapWords,allergyWords} from "../../lib/allergies/allergy-reading.mjs";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {WardRecordLink} from "../beds/WardRecordLink";
import {OpenOrdersNotice} from "../encounters/OpenOrdersNotice";
import {CriticalAlert,CriticalAlerts} from "../dashboards/kit";
import {StayOpenWork} from "../encounters/StayOpenWork";
import {NurseTellDoctor} from "../nursing/NurseTellDoctor";
import {ageInMonths,judgeVitals} from "../../lib/triage/vital-range.mjs";
import {useTriageOptions} from "../../lib/triage/use-triage-options";
import {DOSE_WORD,PLAN_WORD,ROUND_WORD,TASK_WORD,word} from "./ward-words";
import {WHY_NOT} from "../../lib/nursing/carry-out.mjs";
import {WardAccessCard,useStayFacts} from "./WardLists";
import {PrintListButton,RetireRuleButton,WardFormButton,ruleWords} from "./WardDialogs";
import {NursingTaskRules} from "../nursing/NursingTaskRules";
import {useWardNames} from "./use-ward-names";
import {TrendChart} from "../dashboards/kit/Visuals";
import {postEncounterCommand,readEncounterSummary} from "../dashboards/doctor/drawn/encounter-commands";
import {REGISTER_PRINT} from "../nursing/NursePrintSheet";
import {DualPreview,type PreviewContent} from "../drawn-support/DualPreview";

const useL=():L=>{const [lang]=useShellLanguage();return lang==="fr"?"fr":"en";};

/**
 * Record of an inpatient with its drawn tabs and forms: fluids, care plan, discharge. Each open form has one command id, so a repeat after a lost
 * answer is not recorded twice.
 */
type Attempt={cmd:string;base:string;values:string;at:string;settled:boolean;/** Who prepared the discharge that was sent back. */to?:string;/** The vital signs sent and not yet answered. */vitals?:VitalSetDraft;
 /** What the first press read and sent, repeated by the next one: the revision of the discharge plan, and the alert that was escalated (null: a message instead). */revision?:number;alert?:{id:string;version:number}|null};
/** The service takes these from a nurse or a prescriber only. The ward manager uses "Open the bed board" on this page instead, which moves the patient at once. */
const STAY_WRITE=["transfer","dcplan","care"];
/** The forms that end the stay: they show what is still open for the patient. */
const ENDS_STAY=["dcplan","dcok","ama","gone","sentout","death"];
export function InpatientRecord({patient,bed,patientId,encounter,act}:{patient?:string;bed?:string;patientId?:string;encounter?:string;/** The form to open at once, asked by the list button that was pressed. */act?:string}){
 const l=useL();
 const first=act&&tabOfForm(act)&&!GOES_STRAIGHT.includes(act)?act:null;
 const [tab,setTab]=useState(first?tabOfForm(first)!:"summary");
 const [form,setFormKey]=useState<string|null>(first);const [cmd,setCmd]=useState(()=>first?crypto.randomUUID():"");const [n,setN]=useState(0);
 /** A form opens on its own tab, so the lists it needs are read and what it is about stands behind it. */
 const setForm=(k:string|null)=>{setFormKey(k);if(k){setCmd(crypto.randomUUID());const own=tabOfForm(k);if(own&&own!==tab)setTab(own);}};
 const T=RECORD_TABS.find(x=>x.key===tab)??RECORD_TABS[0];
 const read=useRecordTab(tab,patientId,encounter,n,l,!form);
 const router=useRouter();
 const stay=useStayBed(patientId,encounter,n);
 const notes=useRoundNotes(l,tab==="notes"?stay:null,encounter,n);
 const idn=usePatientIdentities(patientId&&uuid.test(patientId)?[patientId]:[]);
 const sd=useStayDetails(stay,encounter,n);const staff=useWardNames();
 const ids=!!patientId&&!!encounter&&uuid.test(patientId)&&uuid.test(encounter);
 const profile=useFacilityProfile();
 // The patient's allergy list (M07), the one prescribing checks; read again after a form is saved (the key changes the text's language only).
 const allergy=usePatientAllergyStatus(patientId,l);
 const [savedAllergy,setSavedAllergy]=useState("");
 const limits=useWardLimits(),ranges=useTriageOptions().vitalRanges;
 /** Readings just saved that the doctor may have to know: the hospital's limits raised an alert, a value is outside the usual range, or the alerts could not be read. */
 const [toTell,setToTell]=useState<{ids:string[];note:string;alert:boolean;unread:boolean;held:string}|null>(null);
 const who0=ids?idn[patientId!]??idn[patientId!.toLowerCase()]:undefined;
 const wards=useWardChoices(form==="transfer"),freeBeds=useFreeBeds(form==="transfer",wards);
 /** Forms wired to a service: the fluid chart (V700) and a new care-plan draft (M10). The command id is fixed per open form, so a retry after a
  *  lost reply makes no duplicate. Every other form keeps its drawn "Not connected" notice. */
 /** What the open form already did, by its command id: the time it was first sent, a discharge already decided, and each observation command sent.
  *  Pressing Save again after a lost answer must repeat the very same command; a new time or revision under an old id is refused by the service. */
 const attempt=useRef<Attempt|null>(null);
 const tryOf=(v:Record<string,string>):Attempt=>{
  const values=JSON.stringify(v),was=attempt.current?.cmd===cmd?attempt.current:null;
  if(was&&was.values===values)return was;
  // Other words after a first try are another command, except for a decision that was already saved.
  const fresh:Attempt={cmd,base:was?crypto.randomUUID():cmd,values,at:was?.at??new Date().toISOString(),settled:was?.settled??false,to:was?.to};
  attempt.current=fresh;return fresh;};
 /** One button of the record: its form, or straight to the page that does the work for this patient. */
 const beds=useBedsPage();
 const stayWrite=useMayRead("stayWrite"),offered=(a:{form:string})=>stayWrite||!STAY_WRITE.includes(a.form);
 const press=(k:string)=>{if(ids&&GOES_STRAIGHT.includes(k))void save(k)?.({});else setForm(k);};
 const save=(k:string):((v:Record<string,string>)=>Promise<string|null>)|undefined=>{
  if(!ids)return undefined;
  const refused=(status:number)=>status===401||status===403?tr(l,["Your role may not record this.","Votre rôle ne permet pas cet enregistrement."]):status===404?tr(l,["This patient no longer holds a bed.","Ce patient n’occupe plus de lit."]):status===409?tr(l,["Changed meanwhile; close and open again.","Modifié entre-temps ; fermez et rouvrez."]):status===422||status===400?tr(l,["Check the values.","Vérifiez les valeurs."]):tr(l,["Not saved; try again.","Non enregistré ; réessayez."]);
  /** The same for a save that was sent: without a usable answer it may be recorded, and pressing again is the same command (lib/answer-lost.ts). */
  const unsaved=(r:{status:number;error?:string;code?:string})=>mayBeSaved({status:r.status,code:r.error??r.code??""})?answerLostText(l):refused(r.status);
  const done=()=>{setFormKey(null);setN(x=>x+1);return null;};
  if(k==="fluid")return async v=>{
   const ml=Number(v.ml);if(!Number.isInteger(ml)||ml<1||ml>5000)return tr(l,["Enter 1 to 5000 mL.","Saisissez 1 à 5000 mL."]);
   // An infusion carries when it ran; a time later than now was yesterday.
   const clock=(t:string)=>{const iso=facilityInputToIso(facilityToday()+"T"+t,profile.timeZone||undefined);return !iso?null:Date.parse(iso)>Date.now()+60_000?new Date(Date.parse(iso)-86_400_000).toISOString():iso;};
   let ran:{startedAt?:string;endedAt?:string}={};
   if(v.start||v.end){
    const from=v.start?clock(v.start):null,to=v.end?clock(v.end):null;
    if(v.dir==="Out"||!from||!to||from>to)return tr(l,["For an infusion going in, write the start and the end, in that order.","Pour une perfusion, écrivez le début puis la fin."]);
    ran={startedAt:from,endedAt:to};}
   const t=tryOf(v);
   const r=await bff("beds","POST","fluid-balance/"+encounter!.toLowerCase(),{body:{commandId:cmd,direction:v.dir==="Out"?"OUT":"IN",description:(v.what??"").trim(),volumeMl:ml,measuredAt:t.at,...ran}});
   return r.ok?done():unsaved(r);};
  if(k==="plan")return async v=>{
   const r=await nursingCall("POST","encounters/"+encounter!.toLowerCase()+"/care-plans",{commandId:cmd,patientId:patientId!.toLowerCase(),content:{title:(v.need??"").trim(),goals:[{description:(v.goal??"").trim()}],activities:[{description:(v.actions??"").trim()}],reviewDate:v.review}});
   return r.ok?done():unsaved(r);};
  // M04 outcomes (same calls as the ADT panel): a proposal is confirmed or withdrawn by the server's rules (another person confirms).
  const e=encounter!.toLowerCase(),p=patientId!.toLowerCase();
  const propose=(outcome:string,reason:(v:Record<string,string>)=>string,more:Record<string,string>={})=>async(v:Record<string,string>)=>{
   const why=reason(v).trim().slice(0,500);if(why.length<3)return tr(l,["Enter a reason of at least 3 characters.","Saisissez un motif d’au moins 3 caractères."]);
   const r=await bff("beds","POST","outcome/"+e,{body:{commandId:cmd,patientId:p,outcome,reason:why,...more},idempotencyKey:cmd});
   return r.ok?done():r.error==="discharge_not_authorized"?serverMessage(r.error,l==="fr"?"fr":"en"):unsaved(r);};
  /** The form stays open: what follows the decision (a note to somebody) may still fail, and that must be seen. The caller closes it. */
  const settle=async(kind:"outcome-confirm"|"outcome-withdraw",ground?:WithoutPayment):Promise<string|null>=>{
   const o=await bff<{outcomeId?:string}>("beds","GET","outcome/"+e);
   if(!o.ok||typeof o.data?.outcomeId!=="string")return o.status===404?tr(l,["No discharge has been proposed.","Aucune sortie n’a été proposée."]):refused(o.status);
   const r=await bff("beds","POST",kind+"/"+o.data.outcomeId.toLowerCase(),{body:kind==="outcome-confirm"?{commandId:cmd,...(ground?{withoutPayment:ground}:{})}:{},idempotencyKey:cmd});
   // The bed waits for the cashier, or billing is silent: the form says which, and how to go on.
   if(!r.ok&&isDischargeWait(r.error))return serverMessage(r.error,l==="fr"?"fr":"en")+" "+tr(l,["To go on without the cashier, choose why below and write the reason.","Pour continuer sans la caisse, choisissez pourquoi ci-dessous et écrivez le motif."]);
   return r.ok?null:unsaved(r);};
  // V822 plan lines first (fixed command id per open form), then the outcome proposal that another person confirms.
  if(k==="dcplan")return async v=>{
   // The revision read at the first press stays with the command: read again after a lost answer it is a newer one, and the service then refuses the same id.
   // Nothing is cut: the form refuses an answer longer than its "keep", and the plan made of several answers is measured here before anything is sent.
   const plan=[(v.summary??"").trim(),[v.when,v.type].filter(Boolean).join(" · "),(v.followup??"").trim()].filter(Boolean).join("\n"),over=tooLong(l,tr(l,["Summary of stay and follow-up","Résumé et suivi"]),plan,DISCHARGE_PLAN_MAX);
   if(over)return over;
   const t=tryOf(v);
   if(t.revision===undefined){
    const cur=await bff<{revision?:number}>("beds","GET","discharge-plan/"+e);
    if(!cur.ok||typeof cur.data?.revision!=="number")return refused(cur.status);
    t.revision=cur.data.revision;}
   const d=await bff("beds","POST","discharge-plan/"+e,{idempotencyKey:t.base,body:{commandId:t.base,expectedRevision:t.revision,plannedDate:/^\d{4}-\d{2}-\d{2}$/.test(v.when??"")?v.when:null,
    goingTo:v.type??"",medicines:(v.meds??"").trim(),followUp:(v.followup??"").trim(),awaitedResults:(v.pending??"").trim()}});
   if(!d.ok){if(!mayBeSaved({status:d.status,code:d.error}))t.revision=undefined;return unsaved(d);}
   // The visit keeps the plan and the doctor's authority (encounter.discharge.authorize, checked by the server); only then may the outcome be
   //  proposed, which puts the patient under "To authorise" for another person. Each step is skipped when a first try already did it.
   const s0=await readEncounterSummary(p,e);
   if(!("revision" in s0))return refused(s0.status);
   let rev=s0.revision,stage=s0.stage;
   // The visit was read just now, so 404 here is the service's quiet refusal of somebody who may not send the plan, not a patient who left.
   const notDoctor=tr(l,["The plan is saved. Only a doctor can send it to be authorised: ask the doctor to open this record and plan the discharge.","Le plan est enregistré. Seul un médecin peut l’envoyer pour autorisation : demandez au médecin d’ouvrir ce dossier et de préparer la sortie."]);
   if(stage==="ACTIVE"){
    const r=await postEncounterCommand(p,e,"adt-commands","encounter.submit_discharge_plan",{plan},rev,uuidV5ish(t.base,900));
    if(!r.ok)return r.status===403||r.status===404?notDoctor:unsaved(r);
    rev=r.revision;stage="DISCHARGE_PLANNED";}
   if(stage==="DISCHARGE_PLANNED"){
    const r=await postEncounterCommand(p,e,"adt-commands","encounter.authorize_discharge",{authority:tr(l,["Discharge planned on the ward","Sortie préparée dans le service"])},rev,uuidV5ish(cmd,901));
    if(!r.ok)return r.status===403||r.status===404?notDoctor:unsaved(r);}
   return propose("DISCHARGED",x=>(x.summary??"").trim()||[x.when,x.type].filter(Boolean).join(" · "))(v);};
  if(k==="ama")return propose("LEFT_AGAINST_ADVICE",v=>v.risks??"");
  if(k==="gone")return async v=>{
   const at=facilityInputToIso((v.seenDate??"")+"T"+(v.seenTime??""),profile.timeZone||undefined);
   if(!at||Date.parse(at)>Date.now())return tr(l,["Check when the patient was last seen.","Vérifiez quand le patient a été vu pour la dernière fois."]);
   return propose("ABSCONDED",x=>x.why??"",{lastSeenAt:at,told:(v.told??"").replace(/\s+/g," ").trim().slice(0,200)})(v);};
  if(k==="sentout")return async v=>propose("TRANSFERRED_OUT",x=>x.why??"",{destination:(v.to??"").replace(/\s+/g," ").trim().slice(0,200)})(v);
  if(k==="dcundo")return async v=>{
   const why=(v.why??"").trim().slice(0,500);if(why.length<3)return tr(l,["Enter a reason of at least 3 characters.","Saisissez un motif d’au moins 3 caractères."]);
   const r=await bff("beds","POST","cancel-discharge/"+e,{body:{commandId:cmd,patientId:p,reason:why},idempotencyKey:cmd});
   return r.ok?done():r.error==="no_discharge_to_cancel"||r.error==="stay_ended"?serverMessage(r.error,l==="fr"?"fr":"en"):unsaved(r);};
  // The doctor's signed death confirmation (V518) comes first: it feeds the deaths register and the mortuary's list and frees the bed. The stay's
  //  outcome is then proposed, for a second person to confirm. Both ids are fixed per open form, so a retry makes no second death record.
  if(k==="death")return async v=>{
   if(v.identity!=="1"||v.examined!=="1"||v.nosigns!=="1")return tr(l,["Tick the three checks first.","Cochez d’abord les trois vérifications."]);
   if((v.witness??"").trim().length<2)return tr(l,["Write the name of the witness.","Écrivez le nom du témoin."]);
   const r=await bff("beds","POST","death-confirmations",{idempotencyKey:cmd,body:{commandId:cmd,patientId:p,encounterId:e,identityConfirmed:true,examined:true,noSignsOfLife:true,
    causeDirect:(v.cause??"").replace(/\s+/g," ").trim().slice(0,500),manner:(v.manner??"").toUpperCase(),familyTold:v.family==="1",witnessName:(v.witness??"").replace(/\s+/g," ").trim().slice(0,160),sentToMortuary:v.mortuary==="1",belongingsListed:false}});
   if(!r.ok)return r.status===403?tr(l,["Only a doctor certifies a death. Use Report a death to the doctor.","Seul un médecin constate un décès. Utilisez Signaler un décès au médecin."]):unsaved(r);
   // The death is signed from here on: a stay whose outcome is refused must not read as a death that was not saved.
   const why=await propose("DECEASED",x=>(x.time??"")+" · "+(x.cause??""))(v);
   return why===null?null:tr(l,["The death is signed. How the stay ended was not recorded: ","Le décès est signé. L’issue du séjour n’a pas été enregistrée : "])+why;};
  if(k==="dcok")return async v=>{
   // The follow-up written in the plan is read before the stay ends, then left for the reception, which books it.
   const [o,dp]=await Promise.all([bff<{outcome?:string;status?:string}>("beds","GET","outcome/"+e),bff<{plan?:{followUp?:string;awaitedResults?:string}|null}>("beds","GET","discharge-plan/"+e)]);
   const awaited=(dp.ok?dp.data?.plan?.awaitedResults??"":"").trim();
   if(o.ok&&o.data?.outcome==="DISCHARGED"&&awaited&&!NONE_WORDS.test(awaited)&&v.seen!=="1")return tr(l,["Results are still awaited: confirm that someone will follow them.","Des résultats sont encore attendus : confirmez que quelqu’un les suivra."]);
   const basis=v.nopay==="Urgent transfer"?"URGENT_TRANSFER":v.nopay==="Billing is not answering"?"BILLING_SILENT":v.nopay==="Night, cashier closed"?"NIGHT_RELEASE":null;
   if(basis==="URGENT_TRANSFER"&&o.ok&&o.data?.outcome!=="TRANSFERRED_OUT")return serverMessage("not_an_urgent_transfer",l==="fr"?"fr":"en");
   const ground=basis?withoutPayment(basis,v.nopaywhy??""):null;
   if(basis&&!ground)return tr(l,["Write why the bed is freed without the cashier.","Écrivez pourquoi le lit est libéré sans la caisse."]);
   const t=tryOf(v);
   if(!t.settled){const bad=await settle("outcome-confirm",ground??undefined);if(bad)return bad;t.settled=true;setN(x=>x+1);}
   const follow=(dp.ok?dp.data?.plan?.followUp??"":"").replace(/\s+/g," ").trim();
   // A bare date is the one the doctor signed: the doctor's page booked that follow-up itself, so the reception is not asked to book it twice.
   if(!o.ok||o.data?.outcome!=="DISCHARGED"||!follow||NONE_WORDS.test(follow)||/^\d{4}-\d{2}-\d{2}$/.test(follow))return done();
   const note=await nursingCall("POST","handover-notes",{commandId:uuidV5ish(cmd,902),toRole:"RECEPTION",body:(tr(l,["Follow-up to book after discharge","Rendez-vous de suivi à prendre après la sortie"])+" — "+name+": "+follow).slice(0,1000)});
   return note.ok?done():tr(l,["Discharge authorised, but the reception was NOT told about the follow-up. Tell the reception: ","Sortie autorisée, mais l’accueil n’a PAS été informé du suivi. Prévenez l’accueil : "])+follow;};
  // Sent back: the withdrawal itself keeps no words, so what is missing goes as a note to the person who prepared the discharge.
  if(k==="dcback")return async v=>{
   const what=(v.why??"").replace(/\s+/g," ").trim(),t=tryOf(v);
   if(!t.settled){
    // Read before: a withdrawn outcome is not read again.
    const o=await bff<{proposedBy?:string|null}>("beds","GET","outcome/"+e),by=o.ok?o.data?.proposedBy?.toLowerCase():undefined;
    const bad=await settle("outcome-withdraw");if(bad)return bad;
    t.settled=true;t.to=by&&uuid.test(by)?by:undefined;setN(x=>x+1);}
   const note=await nursingCall("POST","handover-notes",{commandId:uuidV5ish(t.base,905),toRole:"DOCTOR",...(t.to?{toUserId:t.to}:{}),body:(tr(l,["Discharge sent back","Sortie renvoyée"])+" — "+name+": "+what).slice(0,1000)});
   return note.ok?done():tr(l,["The discharge is sent back, but the person who prepared it was NOT told why. Tell them: ","La sortie est renvoyée, mais la personne qui l’a préparée n’a PAS été informée du motif. Prévenez-la : "])+what;};
  // Request a transfer: the receiving ward goes to the visit (encounter.request_transfer), the bed and the handover to the transfer details (V801).
  //  Nobody moves yet: the receiving person accepts under Transfers. The ward is chosen from those the server lets this user read, and the bed is found on its board.
  if(k==="transfer")return async v=>{
   if(freeBeds===null)return tr(l,["The free beds are still being read. Try again in a moment.","Les lits libres sont en cours de lecture. Réessayez dans un instant."]);
   // One list "ward · bed" when the free beds could be read: the choice names both.
   if(v.to){const cutAt=v.to.indexOf("|");v={...v,ward:v.to.slice(0,cutAt),bed:v.to.slice(cutAt+1)};}
   // Two wards may use the same bed number: the bed is looked for in the ward that was chosen, and nowhere else.
   const to=wards?.find(w=>w.wardId===v.ward);if(!to)return tr(l,["Choose the ward.","Choisissez le service."]);
   const b=await bff<{beds?:BoardBed[]}>("beds","GET","board/"+to.wardId);
   if(!b.ok||!Array.isArray(b.data?.beds))return refused(b.status);
   const bed=bedToMoveTo(b.data.beds,v.bed??"");
   if(bed==="unknown")return tr(l,["This ward has no bed with this number.","Ce service n’a aucun lit avec ce numéro."]);
   if(bed==="taken")return tr(l,["This bed is not free. Choose another.","Ce lit n’est pas libre. Choisissez-en un autre."]);
   const s0=await readEncounterSummary(p,e);
   if(!("revision" in s0))return refused(s0.status);
   if(s0.adt?.transferRequested)return tr(l,["A transfer is already requested for this patient.","Un transfert est déjà demandé pour ce patient."]);
   // The details first: if the request then fails, a retry sends the same details again and the receiving ward never sees a request without them.
   const d=await bff("beds","POST","transfer-details/"+e,{idempotencyKey:cmd,body:{commandId:cmd,reason:(to.name+BED_MARK+bed.bed).slice(0,500),careDuringMove:(v.note??"").trim().slice(0,1000),escortNeeded:false,destinationWardId:to.wardId}});
   if(!d.ok)return unsaved(d);
   const r=await postEncounterCommand(p,e,"adt-commands","encounter.request_transfer",{destinationId:to.wardId},s0.revision,cmd);
   return r.ok?done():unsaved(r);};
  // M04 bed isolation marker (same call as the bed board): Precautions; the other drawn fields have no service and are not sent.
  if(k==="care")return async v=>{
   if(!stay||stay==="none")return tr(l,["This patient does not hold a bed.","Ce patient n’occupe pas de lit."]);
   const iso=({None:"NONE",Contact:"CONTACT",Droplet:"DROPLET",Airborne:"AIRBORNE"} as Record<string,string>)[v.precaution??""];
   if(!iso)return tr(l,["Choose the precautions.","Choisissez les précautions."]);
   const m={evs:"CLEAN",iso:"NONE",cohort:"ANY",acuity:"STANDARD",expectedDischarge:"",...(stay.bed.meta??{})};
   const code=v.code==="Full treatment"?"FULL_TREATMENT":v.code?"LIMITED_TREATMENT":"";
   if(!code)return tr(l,["Choose the resuscitation status.","Choisissez le statut de réanimation."]);
   if(sd==="unavailable"||sd===null)return tr(l,["The stay details could not be read; try again.","Les détails du séjour n’ont pas pu être lus ; réessayez."]);
   const cur=sd.details;
   // V820: diet, allergies and resuscitation status as a new revision (only a prescriber changes the status; the server refuses others).
   const d=await bff("beds","POST","stay-details/"+e,{idempotencyKey:cmd,body:{commandId:cmd,expectedRevision:sd.revision,admissionReason:cur?.admissionReason??"",responsibleDoctorId:cur?.responsibleDoctorId??null,responsibleDoctorSeenId:cur?.responsibleDoctorId??null,
    diet:(v.diet??"").trim().slice(0,200),allergies:(v.allergy??"").trim().slice(0,300),resuscitationStatus:code}});
   if(!d.ok)return d.status===403&&code!==(cur?.resuscitationStatus??"FULL_TREATMENT")?tr(l,["Only a doctor changes the resuscitation status.","Seul un médecin change ce statut."]):d.error==="visit_doctor_not_changed"?serverMessage(d.error,l==="fr"?"fr":"en"):unsaved(d);
   if((stay.bed.meta?.iso??"NONE")!==iso){
    const r=await bff("beds","POST","bed-meta/"+stay.bed.bedId.toLowerCase(),{body:{expectedRevision:stay.bed.metaRevision??0,...m,iso}});
    if(!r.ok)return unsaved(r);}
   // PATIENT SAFETY: what is typed here also goes on the patient's allergy list (M07), which the prescriber is warned from and the dose check
   //  reads. Unconfirmed until a doctor assesses it. An allergy already on the list is left as it is.
   const typed=(v.allergy??"").trim();
   if(typed&&!NONE_WORDS.test(typed)&&typed!==(cur?.allergies??"").trim()){
    const names=[...new Set(typed.split(/[,;\n]+/).map(x=>x.trim().slice(0,200)).filter(Boolean))];const failed:string[]=[];
    for(const [i,text] of names.entries()){
     const a=await allergyCall<unknown>("POST","record/"+p,{body:{commandId:uuidV5ish(cmd,300+i),type:"allergy",verificationStatus:"unconfirmed",sourceType:"CLINICIAN",substance:{text}}});
     if(!a.ok&&a.error!=="duplicate_active_entry")failed.push(text);
    }
    if(failed.length<names.length)setSavedAllergy(names.filter(x=>!failed.includes(x)).join(", "));
    if(failed.length){setN(x=>x+1);return tr(l,["The stay is saved, but this allergy is NOT on the patient’s allergy list, so the prescriber is not warned. Tell the doctor: ","Le séjour est enregistré, mais cette allergie n’est PAS dans la liste des allergies du patient : le prescripteur n’est pas averti. Prévenez le médecin : "])+failed.join(", ");}
   }
   return done();};
  // M06 observations (same commands as the nurse's Record vital signs): each reading is captured, sourced and sent for verification.
  // SpO2 is kept as measured in room air or on oxygen, as the nurse says: the service keeps them as different readings.
  if(k==="vitals")return async v=>{
   const bp=/^\s*(\d{2,3})\s*\/\s*(\d{2,3})\s*$/.exec(v.bp??"");if(!bp||Number(bp[2])>=Number(bp[1]))return tr(l,["Write the pressure as 120/80.","Format 120/80."]);
   // Copied from a paper sheet after a power cut: the real time of the measurement, never the time of typing, and the number of the sheet.
   const day=(v.day??"").trim(),time=(v.time??"").trim(),sheet=(v.sheet??"").trim().replace(/\s+/g," ").slice(0,60);
   if((day||sheet)&&!time)return tr(l,["Write the time of the measurement on the paper sheet.","Écrivez l’heure de la mesure notée sur la feuille papier."]);
   const at=time?facilityInputToIso((day||facilityToday())+"T"+time,profile.timeZone||undefined):tryOf(v).at;
   if(!at)return tr(l,["Check the time.","Vérifiez l’heure."]);
   if(Date.parse(at)>Date.now()+60_000)return tr(l,["The time of the measurement is in the future. Check the date and the time.","L’heure de la mesure est dans le futur. Vérifiez la date et l’heure."]);
   const readings:[string,string,string][]=[["BODY_TEMPERATURE",String(v.temp).replace(",","."),"°C"],["BP_SYSTOLIC",bp[1],"mmHg"],["BP_DIASTOLIC",bp[2],"mmHg"],["HEART_RATE",String(v.hr),"/min"],["RESPIRATORY_RATE",String(v.rr),"/min"],
    [v.air==="On oxygen"?"SPO2_ON_OXYGEN":"SPO2_ROOM_AIR",String(v.spo2).replace(",","."),"%"]];
   // The one rule of every vital-sign form: a value no living person can have is never sent.
   const wrong=([["temperature",readings[0][1],["Temperature","Température"]],["systolic",bp[1],["Blood pressure","Tension artérielle"]],["diastolic",bp[2],["Blood pressure","Tension artérielle"]],
    ["heartRate",readings[3][1],["Pulse","Pouls"]],["respRate",readings[4][1],["Breathing rate","Fréquence respiratoire"]],["spo2",readings[5][1],["SpO2","SpO2"]]] as [string,string,[string,string]][]).find(([key,value])=>impossible(key,value));
   if(wrong)return tr(l,wrong[2])+" "+wrong[1]+tr(l,[": no living person can have this value. Correct it."," : aucune personne vivante ne peut avoir cette valeur. Corrigez-la."]);
   if(v.air!=="On oxygen"&&v.air!=="In room air")return tr(l,["Say if SpO2 was measured in room air or on oxygen.","Indiquez si la SpO2 a été mesurée à l’air ambiant ou sous oxygène."]);
   const base="/api/clinical/longitudinal/"+p+"/"+e;
   const t=tryOf(v);
   // All readings in one command: saved together or not at all. A lost answer keeps the command, and the next press sends the very same one.
   let result:VitalSetResult=0;
   for(let turn=0;turn<2;turn++){
    const repeated=!!t.vitals;
    if(!t.vitals){
     const sum=await fetch(base+"/summary",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}}).catch(()=>null);
     if(!sum||!sum.ok)return refused(sum?.status??0);
     const rev=((await sum.json().catch(()=>null)) as {data?:{revision?:number}}|null)?.data?.revision;
     if(!Number.isSafeInteger(rev))return refused(503);
     t.vitals=vitalSetDraft({entries:readings.map(([code,value,unit])=>({code,value,unit,context:sheet?"PAPER_SHEET "+sheet:null})),measuredAt:at,source:"MANUAL_ENTRY",revision:rev!,newId:()=>crypto.randomUUID()});
    }
    result=await sendVitalSet(t.vitals,c=>fetch(base+"/observation-commands",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},
     body:JSON.stringify(c)}).catch(()=>new Response(null,{status:503})));
    // The repeated command had never arrived and the stay moved on: it goes again as a new one on the stay as it is now.
    if(!(repeated&&result===409))break;
    t.vitals=undefined;
   }
   const sentSet=t.vitals,held=heldWords(sentSet?.held,l);
   if(result==="held"){t.vitals=undefined;return held;}
   if(result!=="complete"){if(typeof result==="number"&&result<500)t.vitals=undefined;return unsaved({status:typeof result==="number"?result:503});}
   // What the hospital's limits made of these readings: a dangerous value is not closed over in silence.
   const saved=sentSet!.observations.map(o=>o.observationId),note=readings.map(([,value,unit])=>value+" "+unit).join(" · ");
   const reads=await Promise.all(saved.map(async id=>{const r=await fetch("/api/clinical/observation-governance/alerts?observationId="+id,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}}).catch(()=>null);
    const j=r?.status===200?await r.json().catch(()=>null) as {items?:unknown[]}|null:null;return Array.isArray(j?.items)?j.items.length:null;}));
   const outside=judgeVitals({t:readings[0][1],sys:bp[1],dia:bp[2],hr:readings[3][1],rr:readings[4][1],o2:readings[5][1]},ageInMonths(who0),ranges).outside.length>0;
   const alert=reads.some(x=>!!x),unread=reads.some(x=>x===null);
   setToTell(alert||outside||unread||held?{ids:saved,note:(sheet||time?hhmm(at)+" · ":"")+note,alert,unread,held}:null);
   done();return null;};
  // M10 new task (same call as the nursing workbench) under the hospital's first active nursing task policy.
  if(k==="tasknew")return async v=>{
   const pol=await nursingCall("GET","policies");
   const act=pol.ok&&Array.isArray(pol.data.policies)?(pol.data.policies as Record<string,unknown>[]).find(x=>x&&x.status==="ACTIVE"):undefined;
   if(!act)return tr(l,["The hospital has no active nursing task policy yet.","L’hôpital n’a pas encore de politique de tâches active."]);
   // A time already gone today is meant for after midnight.
   const inHospital=(x:string)=>facilityInputToIso(x,profile.timeZone||undefined),day=dayOfTime("next",facilityToday(),v.due??"",inHospital);
   if(!day)return tr(l,["This time has already passed. Check the time.","Cette heure est déjà passée. Vérifiez l’heure."]);
   const dueAt=inHospital(day+"T"+v.due);if(!dueAt)return tr(l,["Check the time.","Vérifiez l’heure."]);
   const r=await nursingCall("POST","encounters/"+e+"/tasks",{commandId:cmd,patientId:p,categorySystem:String(act.categorySystem),categoryCode:String(act.categoryCode),categoryDisplay:String(act.categoryDisplay??act.categoryCode),description:(v.text??"").trim(),priority:"ROUTINE",dueAt});
   return r.ok?done():unsaved(r);};
  // M10 task result (same calls as the nurse's doctor orders): done, or not done with the drawn reason codes.
  if(k==="taskdone")return async v=>{
   const t=read.tasks?.find(x=>x.taskId===v.task);if(!t)return tr(l,["Choose the task.","Choisissez la tâche."]);
   const r=v.v==="DONE"?await nursingCall("POST","tasks/"+t.taskId+"/perform",{commandId:cmd,expectedVersion:t.version,...((v.n??"").trim()?{note:(v.n??"").trim()}:{})})
    :await nursingCall("POST","tasks/"+t.taskId+"/not-done",{commandId:cmd,expectedVersion:t.version,reasonCode:v.v,...((v.n??"").trim()?{note:(v.n??"").trim()}:{})});
   return r.ok?done():unsaved(r);};
  // Prescribe and Stop open the doctor's Orders screen, Record a dose the nurse's medicines round, for this patient and stay (active-patient
  // hand-off). Those screens take the patient and stay only; the typed words are not carried because neither screen accepts free text.
  if(k==="prescribe"||k==="stop")return async()=>{handOffActivePatient({patient:p,encounter:e,target:screenPath("M08-S01")});router.push(screenPath("M08-S01"));return null;};
  if(k==="give")return async()=>{handOffActivePatient({patient:p,encounter:e,target:screenPath("M09-S03")});router.push(screenPath("M09-S03"));return null;};
  // Escalate: the patient's latest open observation alert is escalated (same call as Tell the doctor); without one, an urgent M37 message
  // goes to "alert:doctor-on-duty", resolved on the server to the role in m37.doctorOnDutyRole (V641, default DOCTOR).
  if(k==="escalate")return async v=>{
   const why=(v.why??"").trim();if(why.length<3)return tr(l,["Say what worries you.","Dites ce qui vous inquiète."]);
   // The way chosen at the first press stays: after a lost answer the alert reads as already escalated, and a second, separate message would go out.
   const t=tryOf(v);
   if(t.alert===undefined){
   const items=await readOpenAlerts() as {alertId:string;patientId?:string;resolved?:boolean;escalatedAt?:string|null;version:number;raisedAt?:string}[]|null;
   const open=(Array.isArray(items)?items:[]).filter(x=>x.patientId?.toLowerCase()===p&&!x.resolved&&!x.escalatedAt).sort((a,b)=>String(b.raisedAt??"").localeCompare(String(a.raisedAt??"")))[0];
   t.alert=open?{id:open.alertId,version:open.version}:null;}
   const answered=(r:Response|null)=>{if(r?.ok)return done();const status=r?.status??0;if(!mayBeSaved({status,code:""}))t.alert=undefined;return unsaved({status});};
   // Taken by the service is not arrived: the form closes only once the message is in an inbox. Pressing again asks again and sends nothing twice.
   const told=(outcome:"reached"|"kept"|"unread")=>outcome==="reached"?done():DOCTOR_REPORT_TEXT[l][outcome==="kept"?"kept":"unsure"];
   if(t.alert){
    const sent=t.alert.id;
    const r=await fetch("/api/clinical/observation-governance/alerts/"+encodeURIComponent(t.alert.id)+"/escalate",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
     headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify({commandId:t.base,version:t.alert.version})}).catch(()=>null);
    if(r?.ok)return told((await alertsReached([sent],async()=>await readOpenAlerts() as SentAlert[]|null)).outcome);
    return answered(r);
   }
   const r=await fetch("/api/operations/proxy/connectors/M37/compose",{method:"POST",credentials:"same-origin",headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":t.base,...csrfHeader()},
    body:JSON.stringify({recipientRef:"alert:doctor-on-duty",title:(tr(l,["Urgent: ward patient","Urgent : patient du service"])+" "+name+(bed?" · "+tr(l,["Bed","Lit"])+" "+bed:"")).slice(0,200),body:why.slice(0,2000),severity:"CRITICAL",locale:l,commandId:t.base})}).catch(()=>null);
   if(r?.ok){
    let seen=false;
    for(let n=0;n<=ASK_AFTER_MS.length;n++){
     if(n)await new Promise(go=>setTimeout(go,ASK_AFTER_MS[n-1]));
     const x=await fetch("/api/operations/proxy/connectors/M37/reached/"+t.base,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}}).catch(()=>null);
     if(x?.status!==200)continue;
     seen=true;if((await x.json().catch(()=>null) as {reached?:unknown}|null)?.reached===true)return told("reached");
    }
    return told(seen?"kept":"unread");
   }
   return answered(r);};
  // Longitudinal ADT transfer, second step: the receiving person accepts a requested transfer (encounter.accept_transfer; the service
  //  refuses anyone without encounter.transfer.accept, and the person who requested it where the hospital asks for a second person).
  if(k==="taccept")return async()=>{
   const s0=await readEncounterSummary(p,e);
   if(!("revision" in s0))return refused(s0.status);
   if(!s0.adt?.transferRequested)return tr(l,["No transfer is waiting for acceptance.","Aucun transfert n’attend d’acceptation."]);
   let rev=s0.revision;
   if(!s0.adt.transferAccepted){
    const r=await postEncounterCommand(p,e,"adt-commands","encounter.accept_transfer",{},rev,cmd);
    if(!r.ok)return r.status===403?tr(l,["The person who asked for the transfer cannot accept it, or your role may not.","Celui qui a demandé le transfert ne peut pas l’accepter, ou votre rôle ne le permet pas."]):unsaved(r);
    rev=r.revision;}
   // Accepted: the patient now moves to the bed asked for. When that bed is unknown, taken or not clean, or this person may not move patients,
   //  the acceptance stands and the patient stays under Transfers as "Accepted: bed to give" until somebody does it.
   const still=(en:string,fr:string)=>{setN(x=>x+1);return tr(l,["Accepted, but the patient has NOT been moved: "+en+" The patient stays under Transfers until the bed is given.","Accepté, mais le patient n’a PAS été déplacé : "+fr+" Le patient reste dans Transferts jusqu’à l’attribution du lit."]);};
   const td=await bff<{details?:{reason?:string;destinationWardId?:string|null}|null}>("beds","GET","transfer-details/"+e);
   const det=td.ok?td.data?.details:null;const at=det?.reason?.lastIndexOf(BED_MARK)??-1;
   const ward=s0.adt.transferDestination?.toLowerCase();const code=det?.reason&&at>=0?det.reason.slice(at+BED_MARK.length).trim().toLowerCase():"";
   if(!ward||!code||det?.destinationWardId?.toLowerCase()!==ward)return still("no bed was named.","aucun lit n’a été indiqué.");
   const b=await bff<{beds?:{bedId:string;bed:string}[]}>("beds","GET","board/"+ward);
   const bedId=b.ok&&Array.isArray(b.data?.beds)?b.data.beds.find(x=>x.bed.trim().toLowerCase()===code)?.bedId:undefined;
   if(!bedId)return still("the bed could not be read.","le lit n’a pas pu être lu.");
   const moved=await bff("beds","POST","transfer/"+e,{body:{commandId:uuidV5ish(cmd,903),toBedId:bedId.toLowerCase(),reason:"TRANSFERRED"},idempotencyKey:uuidV5ish(cmd,903)});
   // Sent, and no answer: the patient may be in the new bed already. Accept again sends the same move.
   if(!moved.ok&&mayBeSaved({status:moved.status,code:moved.error}))return answerLostText(l);
   if(!moved.ok&&moved.error!=="same_bed")return moved.error==="bed_not_clean"?still("the bed is not cleaned yet.","le lit n’est pas encore nettoyé."):moved.error==="bed_occupied"?still("the bed is taken.","le lit est occupé.")
    :moved.status===403?still("your role may not move patients on this ward.","votre rôle ne permet pas de déplacer des patients dans ce service."):still("the bed service refused the move.","le service des lits a refusé le déplacement.");
   const closed=await postEncounterCommand(p,e,"adt-commands","encounter.record_accepted_transfer",{},rev,uuidV5ish(cmd,904));
   return closed.ok?done():(setN(x=>x+1),tr(l,["The patient has been moved, but the transfer could not be closed. Press Accept again.","Le patient a été déplacé, mais le transfert n’a pas pu être clôturé. Appuyez de nouveau sur Accepter."]));};
  // M04 ward round (same call as the ward round screen): the drawn form holds the note only, so the six bedside checks go as not asked and
  //  the server's rule (a check not done or not asked needs a note of 5+ characters) is met by the note itself. One command id per open form.
  if(k==="note")return async v=>{
   const txt=(v.n??"").trim();if(txt.length<5)return tr(l,["Write at least 5 characters.","Écrivez au moins 5 caractères."]);
   if(!stay||stay==="none")return tr(l,["This patient holds no bed, so the round cannot be recorded here.","Ce patient n’occupe aucun lit ; la visite ne peut pas être notée ici."]);
   const r=await bff("beds","POST","rounds/"+stay.wardId.toLowerCase(),{idempotencyKey:cmd,body:{commandId:cmd,bedId:stay.bed.bedId,encounterId:e,roundType:"MULTIDISCIPLINARY",
    ...NOT_ASKED,painScore:null,news2Score:null,escalationNeeded:false,note:txt.slice(0,1000)}});
   return r.ok?done():r.error==="bed_occupant_changed"?serverMessage(r.error,l):unsaved(r);};
  // M10 care-plan review: "Goal met" completes a published plan (GOALS_MET); "Continue" or "Change the plan" adds the note as an action, as a
  //  draft change or as a proposed revision that another person approves on the care-plan screen (the service enforces it).
  if(k==="planreview")return async v=>{
   const pm=(read.plans??[]).find(x=>x.planId===v.plan);if(!pm)return tr(l,["Choose the plan.","Choisissez le plan."]);
   const note=(v.n??"").trim();if(note.length<3)return tr(l,["Write a note.","Écrivez une note."]);
   if(v.v==="Goal met"){
    if(pm.status!=="ACTIVE")return tr(l,["Only a published plan can be closed as met.","Seul un plan publié peut être clos comme atteint."]);
    const r=await nursingCall("POST","care-plans/"+pm.planId+"/close",{commandId:cmd,expectedVersion:pm.version,outcome:"COMPLETE",reasonCode:"GOALS_MET"});
    return r.ok?done():unsaved(r);}
   const acts=Array.isArray(pm.content.activities)?pm.content.activities as unknown[]:[];
   const content={...pm.content,activities:[...acts,{description:(v.v==="Change the plan"?tr(l,["Plan changed: ","Plan modifié : "]):tr(l,["Review: ","Revue : "]))+note.slice(0,480)}]};
   const r=pm.status==="DRAFT"?await nursingCall("POST","care-plans/"+pm.planId+"/draft-revision",{commandId:cmd,expectedVersion:pm.version,content})
    :pm.approvedRevision==null?null:await nursingCall("POST","care-plans/"+pm.planId+"/revisions",{commandId:cmd,expectedVersion:pm.version,baseRevision:pm.approvedRevision,content});
   if(!r)return tr(l,["This plan has no approved version yet.","Ce plan n’a pas encore de version approuvée."]);
   return r.ok?done():unsaved(r);};
  // M10 death report to the doctor on duty (same call as the nurse's Report a death).
  if(k==="deathReport")return async v=>{
   const inHospital=(x:string)=>facilityInputToIso(x,profile.timeZone||undefined),day=dayOfTime("past",facilityToday(),v.t??"",inHospital);
   const foundAt=day?inHospital(day+"T"+v.t):"";
   if(!foundAt)return tr(l,["The time cannot be in the future.","L’heure ne peut pas être dans le futur."]);
   const r=await nursingCall("POST","death-reports",{commandId:cmd,patientId:p,foundAt,observations:v.o,colleaguePresent:v.w});
   return r.ok?done():unsaved(r);};
  return undefined;
 };
 // The patient has left the bed: said plainly, instead of the reason meant for a record opened without its stay.
 const why=read.why?tr(l,read.why):stay==="none"&&["summary","notes","history"].includes(T.key)?tr(l,["this patient holds no bed now; this part shows the stay of a patient in a bed.","ce patient n’occupe plus de lit ; cette partie montre le séjour d’un patient alité."]):tr(l,T.why);
 /** Allergies named in the hospital's list or told on the ward; "" when neither names one. */
 const allergyTold=(sd&&sd!=="unavailable"?sd.details?.allergies??"":"").trim();
 const allergyNamed=[...new Set([allergy.status==="present"?allergy.summary:"",savedAllergy,NONE_WORDS.test(allergyTold)?"":allergyTold].filter(Boolean))].join(" · ");
 /** Printed documents of the Documents tab, in the one print preview, built only from the record's own reads. A part that
  *  cannot be read says so on the paper; nothing is invented. */
 const [preview,setPreview]=useState<PreviewContent|null>(null);
 const printDoc=async(key:string,title:string)=>{
  if(!ids)return;const p=patientId!.toLowerCase(),e=encounter!.toLowerCase();
  const s0=stay&&stay!=="none"?stay:null;const d=sd&&sd!=="unavailable"?sd.details:null;
  const who:[string,string][]=[[tr(l,["Patient","Patient"]),name],[tr(l,["Ward and bed","Service et lit"]),s0?s0.ward+" · "+s0.bed.bed:bed??"—"]];
  const kvOf=(tabKey:string,ci:number,vals?:string[]):[string,string][]=>{const c=RECORD_TABS.find(x=>x.key===tabKey)!.cards[ci];return (c.kv??[]).map((k,j)=>[tr(l,k),vals?.[j]??"—"]);};
  const tableOf=(tabKey:string,ci:number,rows?:string[][])=>({columns:(RECORD_TABS.find(x=>x.key===tabKey)!.cards[ci].cols??[]).map(x=>tr(l,x)).filter(Boolean),rows:(rows??[]).map(r=>r.slice(0,(RECORD_TABS.find(x=>x.key===tabKey)!.cards[ci].cols??[]).filter(x=>x[0]).length))});
  const sec=(heading:string,rows:[string,string][])=>({heading,rows});
  const failed=(r:TabRead)=>r.connected?null:tr(l,["Part of this document could not be read: ","Une partie de ce document n’a pas pu être lue : "])+tr(l,r.why??["not available.","non disponible."]);
  const summary=Array.from({length:8},(_,j)=>summaryLine(j,stay,bed,l,sd,staff));
  if(key==="band"){setPreview({title,doc:{kind:"receipt",paper:"80mm",title,record:REGISTER_PRINT,subject:who.map(([k,v])=>[k,{text:v,strong:true}]),sections:[{type:"facts",rows:[[tr(l,["Allergies","Allergies"]),allergyNamed||(sd==="unavailable"&&allergy.status==="none"?allergyGapWords("unread",l):allergyWords(allergy,l))],[tr(l,["Resuscitation status","Statut de réanimation"]),summary[7]]]}]}});return;}
  if(key==="admit"){setPreview({title,sections:[sec(tr(l,["Patient","Patient"]),who),sec(tr(l,["Admission","Admission"]),kvOf("summary",1,summary))]});return;}
  const tabFor:Record<string,string>={chart:"vitals",mar:"meds",careplan:"plan",transfer:"move",dc:"dc",ama:"dc",death:"dc"};
  const r=await fetchTab(tabFor[key]??"",p,e,l);
  // A chart that could not be read prints its warning without a table: an empty table says "Nothing recorded", which nobody knows.
  if(key==="chart"){const t=tableOf("vitals",0,r.cards[0]);t.rows=t.rows.map(x=>x.map((c,j)=>j===6&&c&&uuid.test(c)?staff(c):c));setPreview({title,landscape:true,sections:[sec(tr(l,["Patient","Patient"]),who)],table:r.connected?t:undefined,warning:failed(r)});return;}
  if(key==="mar"){setPreview({title,landscape:true,sections:[sec(tr(l,["Patient","Patient"]),who)],table:r.connected?tableOf("meds",0,r.cards[0]):undefined,warning:failed(r)});return;}
  if(key==="careplan"){setPreview({title,sections:[sec(tr(l,["Patient","Patient"]),who),...(r.cards[1]??[]).length?[sec(tr(l,["Tasks","Tâches"]),(r.cards[1]??[]).map(x=>[x[0],x[1]+" · "+x[2]] as [string,string]))]:[]],table:r.connected?tableOf("plan",0,r.cards[0]):undefined,warning:failed(r)});return;}
  if(key==="transfer"){setPreview({title,sections:[sec(tr(l,["Patient","Patient"]),who),sec(tr(l,["Transfer","Transfert"]),kvOf("move",0,r.kv?.[0]))],warning:failed(r)??(r.kv?null:tr(l,["No transfer has been requested.","Aucun transfert n’a été demandé."]))});return;}
  const want=key==="dc"?"DISCHARGED":key==="ama"?"LEFT_AGAINST_ADVICE":"DECEASED";
  const o=r.outcome;
  if(!o||o.outcome!==want){setPreview({title,sections:[sec(tr(l,["Patient","Patient"]),who)],warning:failed(r)??tr(l,["No such outcome has been recorded for this stay.","Aucune issue de ce type n’est enregistrée pour ce séjour."])});return;}
  setPreview({title,sections:[sec(tr(l,["Patient","Patient"]),who),sec(title,[[tr(l,["Recorded","Enregistré"]),hhmm(o.proposedAt)],[tr(l,["Details","Détails"]),o.reason],[tr(l,["Prepared by","Préparé par"]),o.proposedBy?staff(o.proposedBy):"—"],
   [tr(l,["Authorised by","Autorisé par"]),o.confirmedBy?staff(o.confirmedBy)+" · "+hhmm(o.confirmedAt):tr(l,["Waiting for confirmation","En attente de confirmation"])]]),
   ...(key==="dc"?[sec(tr(l,["Admission","Admission"]),kvOf("summary",1,summary))]:[])]});
 };
 const name=patient||(patientId&&uuid.test(patientId)?patientLabel(idn[patientId],l):tr(l,["Patient not chosen","Patient non choisi"]));
 /** One line of a "name: value" card; staff numbers are shown as names. */
 const lineOf=(i:number,j:number):string=>{const v=read.kv?.[i]?.[j];return v&&(T.key==="dc"&&(j===6||j===7)||T.key==="move"&&j===2)&&uuid.test(v)?staff(v):v??"—";};
 const dlg=form&&(()=>{const s=recordForm(form,l);
  if(form==="taskdone")s.fields=[{name:"task",label:tr(l,["Task","Tâche"]),type:"select",required:true,options:(read.tasks??[]).map(x=>[x.taskId,x.label] as [string,string]),value:read.tasks?.length===1?read.tasks[0].taskId:undefined},
   {...s.fields[0],options:[["DONE",tr(l,["Done","Fait"])] as [string,string],...WHY_NOT.map(w=>[w.code,tr(l,["Not done: ","Non fait : "])+(l==="fr"?w.fr:w.en)] as [string,string])]},...s.fields.slice(1)];
  // Free beds of every ward in one list; when they cannot be read, the ward and the typed bed number stay as before. While they are read only
  //  the note is shown: the form stays the same form when they arrive, so what is typed first is kept.
  if(form==="transfer"&&freeBeds===null){s.fields=s.fields.filter(f=>f.name==="note");s.intro=tr(l,["The free beds are being read…","Lecture des lits libres…"]);}
  else if(form==="transfer"&&freeBeds&&freeBeds!=="failed"&&freeBeds.options.length)s.fields=[{name:"to",label:tr(l,["To ward and bed","Vers le service et le lit"]),type:"select",required:true,...freeBeds},...s.fields.filter(f=>f.name==="note")];
  else if(form==="transfer")s.fields=s.fields.map(f=>f.name==="ward"?{...f,options:(wards??[]).map(w=>[w.wardId,w.name] as [string,string])}:f);
  if(form==="planreview")s.fields=[{name:"plan",label:tr(l,["Plan","Plan"]),type:"select",required:true,options:(read.plans??[]).map(x=>[x.planId,x.label] as [string,string]),value:read.plans?.length===1?read.plans[0].planId:undefined},...s.fields];
  // What is decided is read in the form itself: the plan to authorise or send back, the transfer to accept.
  const about=["dcok","dcback","taccept"].includes(form)?T.cards.find(c=>c.kv&&c.actions?.some(a=>a.form===form)):undefined;
  // Read before the button is pressed: the cashier, billing that is silent, or a service without a price and who sets it.
  const pays=form==="dcok"&&!read.loading?stayPaymentWords(read.outcome?.payment,l==="fr"?"fr":"en"):null;
  return <FormDialog key={form+(["taskdone","planreview"].includes(form)&&!read.loading?"-read":"")} title={s.title} intro={s.intro} ok={s.ok} fields={s.fields} lang={l} close={tr(l,["Close","Fermer"])} onSubmit={save(form)} notConnected={save(form)?undefined:why} onClose={()=>setForm(null)}
   notice={about||ENDS_STAY.includes(form)&&patientId&&encounter?<>{about&&(read.loading?<p className="fnote" role="status">{tr(l,["Loading…","Chargement…"])}</p>:<Kv rows={(about.kv??[]).map((k,j)=>[tr(l,k),lineOf(0,j)] as [string,string])}/>)}{pays&&<p className="fnote" role="status">{pays}.</p>}{ENDS_STAY.includes(form)&&patientId&&encounter&&<>{(form==="dcplan"||form==="dcok")&&<OpenOrdersNotice patient={patientId} encounter={encounter} lang={l}/>}<StayOpenWork patient={patientId} encounter={encounter} lang={l}/></>}</>:undefined}/>;})();
 // Not read is not "None recorded": a refused or silent read never says that a patient has no measures, no medicines and no notes.
 const unread=ids&&!read.loading&&(["vitals","meds","plan","fluids","move","dc"].includes(T.key)?!read.connected:T.key==="notes"?stay==="none"||notes==="unavailable":T.key==="history"&&(stay==="none"||sd==="unavailable"));
 return <div lang={l} data-ward-view="record"><WardShell>
  <Crumb label={tr(l,["Inpatients","Patients"])} here={name} href={beds.href}/>
  <Profile initials={name.split(/\s+/).map(x=>x[0]).join("").slice(0,2).toUpperCase()} name={name} line={bed?<><BedMark/>{tr(l,["Bed","Lit"])+" "+bed}</>:"—"}/>
  {patientId&&uuid.test(patientId)&&<DeceasedNote patient={patientId} lang={l}/>}
  {/* Drawn: an allergy stays in red at the top of the record. The hospital's list first, then what was told on the ward. */}
  {ids&&(allergy.status==="present"||allergyNamed?<CriticalAlerts label={tr(l,["Allergies","Allergies"])}><CriticalAlert id="ward-allergy" title={tr(l,["Allergies","Allergies"])} detail={allergyNamed||tr(l,["Documented allergies","Allergies documentées"])}/></CriticalAlerts>:null)}
  {ids&&allergy.status==="unknown"&&<div><Pill tone="waiting"><ShieldAlert aria-hidden="true"/> {allergyGapWords(allergy.why,l)}</Pill></div>}
  {ids&&toTell&&<div role="status">{toTell.held?<p>{toTell.held}</p>:null}<Pill tone="waiting"><ShieldAlert aria-hidden="true"/> {toTell.alert?tr(l,["These readings raised an alert. Tell the doctor.","Ces mesures ont déclenché une alerte. Prévenez le médecin."]):toTell.unread?tr(l,["Saved, but the alerts could not be read. If a value worries you, tell the doctor.","Enregistré, mais les alertes n’ont pas pu être lues. Si une valeur vous inquiète, prévenez le médecin."]):tr(l,["A reading is outside the usual range. Tell the doctor if it worries you.","Une mesure est hors de la plage habituelle. Prévenez le médecin si elle vous inquiète."])}</Pill>
   <NurseTellDoctor key={toTell.ids[0]} patientId={patientId!.toLowerCase()} observationIds={toTell.alert?toTell.ids:undefined} direct={toTell.alert?undefined:{note:toTell.note,encounterId:encounter!.toLowerCase()}}/></div>}
  {/* The daily actions, one press on every tab. */}
  <div className="cx-row" role="group" aria-label={tr(l,["Actions for this patient","Actions pour ce patient"])} data-record-actions="">{MAIN_ACTIONS.filter(a=>offered(a)&&tabOfForm(a.form)!==T.key).map(a=><button key={a.form} type="button" className={a.primary?"button-primary b":"button-secondary b"} aria-haspopup={GOES_STRAIGHT.includes(a.form)?undefined:"dialog"} onClick={()=>press(a.form)}><a.icon aria-hidden="true"/>{tr(l,a.label)}</button>)}</div>
  <PTabs tabs={RECORD_TABS.map(x=>({key:x.key,label:tr(l,x.label),icon:x.icon}))} active={tab} onChange={setTab} label={tr(l,["Inpatient record","Dossier d’hospitalisation"])}/>
  <Stack>
   {!read.connected&&!(T.key==="docs"&&ids)&&!(T.key==="notes"&&Array.isArray(notes))&&!(T.key==="history"&&sd&&sd!=="unavailable")&&!(T.key==="summary"&&stay&&stay!=="none")&&<NotConnected lang={l} why={why}/>}
   {T.key==="summary"&&<div className="cx-row"><WardFormButton k="action" l={l} ctx={{patient:patient||(patientId&&uuid.test(patientId)?patientLabel(idn[patientId],l):undefined)}}/></div>}
   {T.cards.map((c,i)=><Card key={i} id={"rec-"+T.key+"-"+i} title={tr(l,c.title)}
     actions={c.actions&&!(T.key==="docs"&&i===1&&ids)?<div className="cx-row">{c.actions.filter(offered).map(a=><button key={a.form} type="button" className={a.primary?"button-primary b":"button-secondary b"} onClick={()=>press(a.form)}><a.icon aria-hidden="true"/>{tr(l,a.label)}</button>)}</div>:undefined}>
    {c.kv&&<Kv rows={c.kv.map((k,j)=>[tr(l,k),((T.key==="dc"&&(j===6||j===7)||T.key==="move"&&j===2)&&read.kv?.[i]?.[j]&&uuid.test(read.kv[i][j])?staff(read.kv[i][j]):read.kv?.[i]?.[j])??(T.key==="summary"&&i===1?summaryLine(j,stay,bed,l,sd,staff):"—")] as [string,string])}/>}
    {c.cols&&<Table caption={tr(l,c.title)} cols={c.cols.map(x=>tr(l,x))} rows={(read.cards[i]??[]).map((cells,k)=>({key:String(k),urgent:T.key==="vitals"&&i===0&&outOfLimits(cells,limits).some(Boolean),
     cells:T.key==="vitals"&&i===0?cells.map((x,j)=>j===6&&uuid.test(x)?staff(x):outOfLimits(cells,limits)[j]?<span key={j} className="pill warn">{x} · {tr(l,outOfLimits(cells,limits)[j]!)}</span>:x):cells}))}/>}
    {c.docs&&<div className="cx-row">{c.docs.map(d=><button key={d.key} type="button" className="button-secondary b" aria-haspopup="dialog" disabled={!ids} aria-disabled={!ids} title={ids?undefined:why} onClick={()=>void printDoc(d.key,tr(l,d.label))}><Printer aria-hidden="true"/>{tr(l,d.label)}</button>)}</div>}
    {T.key==="vitals"&&i===1&&read.connected&&!read.loading&&<TrendChart quiet label={tr(l,c.title)} unit="°C" notEnough={tr(l,["Not enough readings yet.","Pas encore assez de mesures."])}
     points={[...(read.cards[0]??[])].reverse().filter(r=>Number.isFinite(Number(r[4]))&&r[4]!=="—").map(r=>({label:r[0].slice(11),value:Number(r[4])}))}/>}
    {T.key==="notes"&&Array.isArray(notes)&&notes.length>0&&<Kv rows={notes}/>}
    {/* r.attach: files of this stay, kept in the document store on the hospital backup server or drive (operations V1140, owner ward-record). */}
    {T.key==="docs"&&i===1&&ids&&<StoredDocuments owner="ward-record" subject={encounter!.toLowerCase()} lang={l==="fr"?"fr":"en"} label={tr(l,["Attach file","Joindre"])}/>}
    {T.key==="history"&&sd&&sd!=="unavailable"&&sd.history.length>0&&<Kv rows={sd.history.map(h=>[hhmm(h.at)+" · "+staff(h.by),tr(l,HISTORY_KIND[h.kind]??[h.kind,h.kind])+(h.detail?" · "+historyWords(l,h.detail):"")] as [string,string])}/>}
    {!(read.cards[i]?.length)&&!(T.key==="docs"&&ids)&&!(T.key==="vitals"&&i===1&&read.connected&&!read.loading)&&!(T.key==="notes"&&Array.isArray(notes)&&notes.length>0)&&!(T.key==="history"&&sd&&sd!=="unavailable"&&sd.history.length>0)&&<Empty>{read.loading?tr(l,["Loading…","Chargement…"]):unread?tr(l,["Could not be read, so nothing is shown here.","Lecture impossible : rien n’est affiché ici."]):tr(l,c.empty)}</Empty>}
   </Card>)}
   {/* What theatre gave and ordered, beside the ward's own medicines; on the Summary only when there is an operation. */}
   {ids&&(T.key==="summary"||T.key==="meds")&&<WardTheatreCard key={T.key} patientId={patientId!} lang={l} quietWhenEmpty={T.key==="summary"}/>}
   {(T.key==="move"||T.key==="vitals"||T.key==="meds")&&<p className="cx-row"><Link className="button-secondary b" href={beds.board?beds.href+(bed?"?bed="+encodeURIComponent(bed):""):beds.href}><BedDouble aria-hidden="true"/>{beds.board?tr(l,["Open the bed board","Ouvrir le tableau des lits"]):tr(l,["Open inpatients","Ouvrir les patients hospitalisés"])}</Link></p>}
  </Stack>
  {dlg}
  <DualPreview lang={l} content={preview} onClose={()=>setPreview(null)}/>
 </WardShell></div>;
}

/** "Waiting for the cashier" (or "Billing is not answering") beside the state of a signed discharge. */
const withWait=(label:[string,string],payment?:StayPayment):[string,string]=>{const en=stayPaymentWords(payment,"en"),fr=stayPaymentWords(payment,"fr");return en&&fr?[label[0]+" · "+en,label[1]+" · "+fr]:label;};
type StayRow={patientId:string;encounterId:string;label:[string,string];at:string|null;moveDue?:boolean};
type StayRead=StayRow[]|"denied"|"unavailable"|null;
/** The two M04 lists behind the drawn pages: transfers awaiting the receiving ward (encounter worklist, awaiting=TRANSFER_ACCEPTANCE) and
 *  outcomes proposed and awaiting a second person (adt/outcomes). The server decides who is listed and refuses a viewer without the grant. */
function useStays(kind:"transfers"|"discharges"):StayRead{
 const [rows,setRowsNow]=useState<StayRead>(null);const [turn,setTurn]=useState(0);
 // Read again every 30 s; a failed read keeps the list shown.
 const setRows=(x:StayRead)=>setRowsNow(o=>Array.isArray(x)||!Array.isArray(o)?x:o);
 useAutoRefresh(()=>setTurn(k=>k+1),rows!==null);
 useEffect(()=>{
  let live=true;
  void (async()=>{
   if(kind==="transfers"){
    // Two lists: requests waiting for the receiving ward, then accepted transfers whose bed is still to give (V1182). Every page is read.
    const out:StayRow[]=[];
    for(const [kindOf,label] of [["transfer",["Waiting for the receiving ward","En attente du service d’accueil"]],["move",["Accepted: bed to give","Accepté : lit à attribuer"]]] as [string,[string,string]][]){
     let after:string|null="";
     while(after!==null){
      const r:Result<{items:{patientId:string;encounterId:string;updatedAt:string}[];nextAfter?:string|null}>=await bff("beds","GET","encounter-worklist-awaiting/"+kindOf+(after?"/"+after:""));
      if(!live)return;
      if(!r.ok){setRows(r.status===401||r.status===403?"denied":"unavailable");return;}
      if(!Array.isArray(r.data?.items)||!r.data.items.every(x=>uuid.test(x.patientId)&&uuid.test(x.encounterId))){setRows("unavailable");return;}
      out.push(...r.data.items.map(x=>({patientId:x.patientId,encounterId:x.encounterId,label,at:x.updatedAt??null,moveDue:kindOf==="move"})));
      after=typeof r.data.nextAfter==="string"&&uuid.test(r.data.nextAfter)?r.data.nextAfter:null;
     }
    }
    setRows(out);
   }else{
    const r=await bff<{items:{patientId:string;encounterId:string;outcome:string;proposedAt:string;payment?:StayPayment}[]}>("beds","GET","outcomes-pending");
    if(!live)return;
    if(!r.ok){setRows(r.status===401||r.status===403?"denied":"unavailable");return;}
    setRows(Array.isArray(r.data?.items)&&r.data.items.every(x=>uuid.test(x.patientId)&&uuid.test(x.encounterId))?r.data.items.map(x=>({patientId:x.patientId,encounterId:x.encounterId,label:withWait(OUTCOME_LABEL[x.outcome]??[x.outcome,x.outcome],x.payment),at:x.proposedAt??null})):"unavailable");
   }
  })();
  return()=>{live=false;};
 },[kind,turn]);
 return rows;
}
const LEFT_LABEL:Record<string,[string,string]>={ABSCONDED:["Left without telling anyone","Parti sans prévenir"],TRANSFERRED_OUT:["Sent to another hospital","Transféré vers un autre hôpital"],DISCHARGED:["Discharged","Sorti"],LEFT_AGAINST_ADVICE:["Left against advice","Sortie contre avis"],DECEASED:["Deceased","Décédé"],ADMISSION_CANCELLED:["Admission cancelled","Admission annulée"]};
/** Stays ended in the hospital's "Left list days" window (facility setting m04.wards.leftListDays, V660; install default 30), then
 *  adt/outcomes-confirmed/{days} (bed:read). A setting that cannot be read falls back to the install default. */
function useLeft(on:boolean):StayRead{
 const [rows,setRows]=useState<StayRead>(null);
 // Read again on the common beat: a stay that was just authorised moves from the first card to this one. A lost answer keeps the rows.
 const [turn,setTurn]=useState(0);useAutoRefresh(()=>setTurn(k=>k+1),on&&rows!==null);
 useEffect(()=>{
  if(!on)return;let live=true;
  void bff<{leftListDays?:number}>("beds","GET","ward-list-settings").then(s=>{
  const d=s.ok&&Number.isInteger(s.data?.leftListDays)&&(s.data!.leftListDays as number)>=1&&(s.data!.leftListDays as number)<=90?s.data!.leftListDays as number:30;
  if(!live)return;
  return bff<{items:{patientId:string;encounterId:string;outcome:string;confirmedAt:string}[]}>("beds","GET","outcomes-confirmed/"+d).then(r=>{
   if(!live)return;
   if(!r.ok){const why=r.status===401||r.status===403?"denied":"unavailable";setRows(old=>why==="unavailable"&&Array.isArray(old)?old:why);return;}
   setRows(Array.isArray(r.data?.items)&&r.data.items.every(x=>uuid.test(x.patientId)&&uuid.test(x.encounterId))?r.data.items.map(x=>({patientId:x.patientId,encounterId:x.encounterId,label:LEFT_LABEL[x.outcome]??[x.outcome,x.outcome],at:x.confirmedAt??null})):"unavailable");
  });});
  return()=>{live=false;};
 },[on,turn]);
 return rows;
}
const OUTCOME_LABEL:Record<string,[string,string]>={ABSCONDED:["Left without telling anyone, to confirm","Parti sans prévenir, à confirmer"],TRANSFERRED_OUT:["Sent to another hospital, to confirm","Transféré vers un autre hôpital, à confirmer"],DISCHARGED:["Discharge to authorise","Sortie à autoriser"],LEFT_AGAINST_ADVICE:["Left against advice, to confirm","Sortie contre avis, à confirmer"],DECEASED:["Death, to confirm","Décès, à confirmer"],ADMISSION_CANCELLED:["Admission cancelled, to confirm","Admission annulée, à confirmer"]};

/** Drawn "Transfers" and "Discharges" list pages (patientTable): columns as drawn. Transfers awaiting acceptance and outcomes awaiting
 *  authorisation come from M04; the "Left" card lists outcomes confirmed in the hospital's "Left list days" window (m04.wards.leftListDays). */
export function WardStayList({kind}:{kind:"transfers"|"discharges"}){
 const l=useL();
 const cols=[["Bed","Lit"],["Patient","Patient"],["Reason","Motif"],["Alerts","Alertes"],["State","État"],["",""]].map(x=>tr(l,x as [string,string]));
 const stays=useStays(kind);
 const list=Array.isArray(stays)?stays:[];
 const left=useLeft(kind==="discharges");
 const leftList=Array.isArray(left)?left:[];
 /** The service gives the 100 latest: a full list says so, never as if it were all. */
 const leftCut=leftList.length>=100;
 const who=usePatientIdentities([...list,...leftList].map(x=>x.patientId));
 const leftWhy=left==="denied"?tr(l,["your role may not read this list.","votre rôle ne peut pas lire cette liste."]):tr(l,["the bed service did not answer; try again later.","le service des lits n’a pas répondu ; réessayez plus tard."]);
 const readWhy=stays==="denied"?tr(l,["your role may not read this list.","votre rôle ne peut pas lire cette liste."]):tr(l,["the bed service did not answer; try again later.","le service des lits n’a pas répondu ; réessayez plus tard."]);
 const cards:[string,string][]=kind==="transfers"?[["Transfers","Transferts"]]:[["To authorise","À autoriser"],["Left","Sortis"]];
 const facts=useStayFacts(l,[...list,...leftList].map(x=>x.encounterId));const fact=(x:StayRow)=>facts[x.encounterId.toLowerCase()];
 const bedOf=(x:StayRow)=>fact(x)?.bed??"—",whyOf=(x:StayRow)=>fact(x)?.reason||"—",alertsOf=(x:StayRow)=>fact(x)?.alerts.join(" · ")||"—";
 const rowsOf=(src:StayRow[])=>src.map(x=>({key:x.encounterId,cells:[bedOf(x),patientLabel(who[x.patientId],l),whyOf(x),alertsOf(x),tr(l,x.label),
  <span key="a" className="cx-row"><WardRecordLink patient={x.patientId} encounter={x.encounterId} lang={l==="fr"?"fr":"en"} className="button-secondary b"/>
   {/* The decision this list waits for opens at once, with the plan or the transfer written in the form. */}
   {src===list&&!x.moveDue&&<WardRecordLink patient={x.patientId} encounter={x.encounterId} lang={l==="fr"?"fr":"en"} act={kind==="transfers"?"taccept":"dcok"} icon={Check}
    label={kind==="transfers"?tr(l,["Accept","Accepter"]):tr(l,["Authorise","Autoriser"])}/>}
   {x.moveDue&&<PatientTaskLink screen="M04-S05" patient={x.patientId} encounter={x.encounterId} className="button-primary b"><ArrowLeftRight aria-hidden="true"/>{tr(l,["Give the bed","Attribuer le lit"])}</PatientTaskLink>}</span>]}));
 return <div lang={l} className={stayList.list} data-ward-view={kind}><WardShell>
  <Head variant="stock" icon={kind==="transfers"?ArrowLeftRight:DoorOpen} title={tr(l,kind==="transfers"?["Transfers","Transferts"]:["Discharges","Sorties"])}
   sub={tr(l,kind==="transfers"?["A transfer happens when the receiving ward accepts.","Le transfert a lieu quand le service accepte."]:["Planned here. A second person authorises when the hospital asks for it.","Préparées ici. Une seconde personne autorise si l’hôpital le demande."])}/>
  {(stays==="denied"||stays==="unavailable")&&<NotConnected lang={l} why={readWhy}/>}
  {/* div, not p: the preview is a dialog, which may not stand inside a paragraph */}
  <div className="cx-row"><PrintListButton l={l} title={kind==="transfers"?["Transfers","Transferts"]:["Discharges","Sorties"]} cols={[["Bed","Lit"],["Patient","Patient"],["Reason","Motif"],["Alerts","Alertes"],["State","État"]]}
   rows={Array.isArray(stays)?[...list,...leftList].map(x=>[bedOf(x),patientLabel(who[x.patientId],l),whyOf(x),alertsOf(x),tr(l,x.label)]):undefined}/></div>
  {cards.map((c,i)=>{const live=i===0;const rows=rowsOf(live?list:leftList);const st=live?stays:left;
   return <Card key={i} id={kind+"-"+i} title={tr(l,c)}><Table caption={tr(l,c)} cols={cols} rows={rows}/>
    {!live&&leftCut&&<p className="fnote">{tr(l,["Only the 100 latest are shown.","Seuls les 100 derniers sont affichés."])}</p>}
    {!live&&(left==="denied"||left==="unavailable")&&<NotConnected lang={l} why={leftWhy}/>}
    {rows.length===0&&<Empty>{st===null?tr(l,["Loading…","Chargement…"]):tr(l,["Nothing to show.","Rien à afficher."])}</Empty>}</Card>;})}
 </WardShell></div>;
}

/** Drawn Ward settings (setupPage 'wards'): four sections. Rounds, warning limits and the two bed rules are the V821 facility settings
 *  (m04.wards.*): one administrator proposes a version, another approves or declines it (the server refuses the proposer). Safety rules are
 *  always on. The wards chip row lists the wards the bed service lets this user read. */
const OBS_KEY:Record<string,string>={round:"roundHours",late:"taskLateMinutes",temp:"feverTenthsC",spo2:"lowSpo2",hrlo:"slowPulse",hrhi:"fastPulse",rr:"fastBreathing",clean:"cleanBeforeReuse",iso:"isolationWarning"};
type ObsVals=Record<string,number|boolean|null>;
type ObsView={values:ObsVals;defaults:ObsVals;bounds:{name:string;min:number;max:number}[];version:number;approvedAt:string|null;pending:{version:number;values:ObsVals;reasonCode:string;proposedBy:string;proposedAt:string}|null;/** False: the hospital lets one person do both, so a change applies as soon as it is saved. */secondPerson?:boolean};
const showObs=(k:string,v:number|boolean|null|undefined,l:L)=>v===undefined?"—":v===null?tr(l,["Not in force until a version is approved","Pas en vigueur tant qu’aucune version n’est approuvée"]):typeof v==="boolean"?tr(l,v?["On","Activé"]:["Off","Désactivé"]):k==="temp"?(v/10).toFixed(1):String(v);
/** Why a ward setting changes: chosen in words, kept by the service as a code. Nobody types a code. */
const CHANGE_REASONS=(l:L):[string,string][]=>[["LOCAL_POLICY",tr(l,["Hospital policy","Politique de l’hôpital"])],["CLINICAL_DECISION",tr(l,["Decision of the clinicians","Décision des cliniciens"])],["CORRECTION",tr(l,["Correction of a wrong value","Correction d’une valeur erronée"])]];
/** The right the bed service asks for before it changes a ward setting or a task rule (WardListSettings.CHANGE). */
const CHANGE_RIGHT="clinical:workflow_rules";

/** How often readings are due on the wards. A change waits for a second decision. */
export function WardSettings(){
 const l=useL();
 const [v,setV]=useState<ObsView|"denied"|"unavailable"|null>(null);const [n,setN]=useState(0);const [open,setOpen]=useState(false);const [cmd,setCmd]=useState("");const [msg,setMsg]=useState<string|null>(null);
 const [wards,setWards]=useState<string[]|null>(null);
 // The service lets only an administrator change these values. Another job reads them and is offered no form that could only be refused.
 const mayChange=useMayChange(CHANGE_RIGHT);
 useEffect(()=>{let live=true;void bff<ObsView>("beds","GET","ward-observation-settings").then(r=>{if(!live)return;
  setV(r.ok&&r.data&&typeof r.data.values==="object"?r.data:r.status===401||r.status===403?"denied":"unavailable");});
  void bff<{wards?:{name:string}[]}>("beds","GET","occupancy").then(r=>{if(live)setWards(r.ok&&Array.isArray(r.data?.wards)?r.data.wards.map(w=>w.name):null);});
  return()=>{live=false;};},[n]);
 const cur=typeof v==="object"&&v?v:null;
 const refusedWords=(st:number)=>st===403?tr(l,["Another administrator must decide, or your role may not.","Un autre administrateur doit décider, ou votre rôle ne le permet pas."]):st===409?tr(l,["Changed meanwhile, or a proposal is already waiting.","Modifié entre-temps, ou une proposition attend déjà."]):st===422?tr(l,["Check the values.","Vérifiez les valeurs."]):tr(l,["Not saved; try again.","Non enregistré ; réessayez."]);
 const decide=async(decision:"APPROVE"|"DECLINE")=>{if(!cur?.pending)return;setMsg(null);
  const r=await bff("beds","POST","ward-observation-settings/"+cur.pending.version+"/decision",{body:{commandId:crypto.randomUUID(),decision,reasonCode:decision==="APPROVE"?"SECOND_PERSON_APPROVED":"SECOND_PERSON_DECLINED"}});
  if(r.ok){setN(x=>x+1);return;}setMsg(mayBeSaved({status:r.status,code:r.error})?answerLostText(l):refusedWords(r.status));};
 const rowsOf=(sec:typeof WARD_SETTINGS[number])=>sec.rows.map(r=>[tr(l,r.label),r.type==="lock"?<span key={r.k}><Lock aria-hidden="true"/> {tr(l,["Always on","Toujours actif"])}</span>
  :r.type==="panel"?tr(l,["Your hospital decides, in the control panel","Votre hôpital décide, au panneau de contrôle"])
  :r.type==="chips"?<span key={r.k}>{wards&&wards.length?wards.join(" · "):"—"}</span>
  :<span key={r.k}>{showObs(r.k,cur?.values[OBS_KEY[r.k]],l)}{r.unit&&cur&&cur.values[OBS_KEY[r.k]]!==null?" "+r.unit:""}{cur&&OBS_KEY[r.k]?<small> · {cur.values[OBS_KEY[r.k]]===null?tr(l,["suggested","proposé"]):tr(l,["default","par défaut"])} {showObs(r.k,cur.defaults[OBS_KEY[r.k]],l)}</small>:null}{r.help?<small> · {tr(l,r.help)}</small>:null}</span>] as [string,React.ReactNode]);
 const numField=(k:string,label:string)=>{const b=cur?.bounds.find(x=>x.name===OBS_KEY[k]);const val=cur?.values[OBS_KEY[k]];
  return {name:k,label:label+(b?(k==="temp"?" ("+(b.min/10).toFixed(1)+"–"+(b.max/10).toFixed(1)+")":" ("+b.min+"–"+b.max+")"):""),type:"number" as const,required:true,value:typeof val==="number"?(k==="temp"?(val/10).toFixed(1):String(val)):undefined};};
 return <div lang={l} data-ward-view="settings"><WardShell>
  <Head variant="stock" icon={Settings} title={tr(l,["Ward settings","Paramètres des services"])} sub={tr(l,["Chosen at installation; changed here afterwards, once approved.","Choisis à l’installation ; modifiables ici avec approbation."])}/>
  {(v==="denied"||v==="unavailable")&&<NotConnected lang={l} why={v==="denied"?tr(l,["your role may not read the ward settings.","votre rôle ne peut pas lire les paramètres des services."]):tr(l,["the bed service did not answer; try again later.","le service des lits n’a pas répondu ; réessayez plus tard."])}/>}
  {!mayChange&&<p className="fnote" role="status">{tr(l,["Your job reads these settings. An administrator changes them.","Votre poste lit ces paramètres. Un administrateur les modifie."])}</p>}
  {/* A rule is retired from its own line in the Task rules list. */}
  {mayChange&&<div className="cx-row"><WardFormButton k="rule" l={l}/>
   {cur&&!cur.pending&&<button type="button" className="button-secondary b" aria-haspopup="dialog" onClick={()=>{setCmd(crypto.randomUUID());setOpen(true);}}><Settings aria-hidden="true"/>{tr(l,["Change","Modifier"])}</button>}</div>}
  {msg&&<p className="fnote" role="alert">{msg}</p>}
  {cur?.pending&&<Card id="ws-pending" title={tr(l,["Waiting for approval","En attente d’approbation"])}>
   <Kv rows={WARD_SETTINGS.flatMap(sec=>sec.rows.filter(r=>OBS_KEY[r.k]).map(r=>[tr(l,r.label),showObs(r.k,cur.pending!.values[OBS_KEY[r.k]],l)+(r.unit?" "+r.unit:"")] as [string,string]))}/>
   {mayChange&&<p className="cx-row"><button type="button" className="button-primary b" onClick={()=>void decide("APPROVE")}><Check aria-hidden="true"/>{tr(l,["Approve","Approuver"])}</button>
    <button type="button" className="button-secondary b" onClick={()=>void decide("DECLINE")}><X aria-hidden="true"/>{tr(l,["Decline","Refuser"])}</button></p>}
  </Card>}
  <FirstDayLink lang={l}/>
  <Stack><WardAccessCard l={l}/><LeftListDaysCard l={l}/><TaskRulesCard l={l}/>{WARD_SETTINGS.map(sec=><Card key={sec.id} id={"ws-"+sec.id} title={tr(l,sec.name)}>
   {sec.desc&&<p className="fnote">{tr(l,sec.desc)}</p>}
   <Kv rows={rowsOf(sec)}/>
  </Card>)}</Stack>
  {open&&cur&&<FormDialog title={tr(l,["Ward settings","Paramètres des services"])} intro={tr(l,cur.secondPerson===false?["The change applies as soon as it is saved.","La modification s’applique dès l’enregistrement."]:["The change applies once it is approved, by another person unless your hospital lets one person do both.","La modification s’applique une fois approuvée, par une autre personne sauf si votre hôpital laisse une seule personne faire les deux."])} ok={tr(l,cur.secondPerson===false?["Save","Enregistrer"]:["Propose","Proposer"])} close={tr(l,["Close","Fermer"])} lang={l} onClose={()=>setOpen(false)}
   fields={[...WARD_SETTINGS.flatMap(sec=>sec.rows.filter(r=>r.type==="number").map(r=>numField(r.k,tr(l,r.label)))),
    ...WARD_SETTINGS.flatMap(sec=>sec.rows.filter(r=>r.type==="toggle").map(r=>({name:r.k,label:tr(l,r.label),type:"select" as const,required:true,value:cur.values[OBS_KEY[r.k]]===false?"off":"on",options:[["on",tr(l,["On","Activé"])],["off",tr(l,["Off","Désactivé"])]] as [string,string][]}))),
    {name:"reason",label:tr(l,["Reason","Motif"]),type:"select" as const,required:true,value:"LOCAL_POLICY",options:CHANGE_REASONS(l)}]}
   onSubmit={async f=>{
    const values:ObsVals={};
    for(const [k,name] of Object.entries(OBS_KEY)){
     if(k==="clean"||k==="iso"){values[name]=f[k]!=="off";continue;}
     const raw=Number(String(f[k]??"").replace(",","."));const num=k==="temp"?Math.round(raw*10):raw;const b=cur.bounds.find(x=>x.name===name);
     if(!Number.isInteger(num)||!b||num<b.min||num>b.max)return tr(l,["Check the values against the limits shown.","Vérifiez les valeurs par rapport aux limites indiquées."]);
     values[name]=num;}
    const r=await bff("beds","POST","ward-observation-settings",{body:{commandId:cmd,values,reasonCode:f.reason}});
    if(r.ok){setOpen(false);setN(x=>x+1);return null;}
    return mayBeSaved({status:r.status,code:r.error})?answerLostText(l):refusedWords(r.status);}}/>}
  <p className="cx-row"><Link className="button-secondary b" href={screenPath("M04-S04")}><ArrowLeft aria-hidden="true"/>{tr(l,["Bed board","Tableau des lits"])}</Link></p>
 </WardShell></div>;
}

/** Facility setting m04.wards.leftListDays (V660): read with bed:read; an administrator (clinical:workflow_rules) stores a new version with a
 *  reason. The command id is fixed per open form, so a retry after a lost reply makes no duplicate; a change made meanwhile is refused (409). */
function LeftListDaysCard({l}:{l:L}){
 type V={leftListDays:number;defaultLeftListDays:number;min:number;max:number;version:number;changedAt:string|null};
 const [v,setV]=useState<V|"denied"|"unavailable"|null>(null);const [open,setOpen]=useState(false);const [cmd,setCmd]=useState("");const [n,setN]=useState(0);
 useEffect(()=>{let live=true;void bff<V>("beds","GET","ward-list-settings").then(r=>{if(!live)return;
  setV(r.ok&&Number.isInteger(r.data?.leftListDays)?r.data:r.status===401||r.status===403?"denied":"unavailable");});return()=>{live=false;};},[n]);
 const cur=typeof v==="object"&&v?v:null,mayChange=useMayChange(CHANGE_RIGHT);
 return <Card id="ws-left-list" title={tr(l,["Discharges list","Liste des sorties"])}>
  <p className="fnote">{tr(l,["How many days of ended stays the ward Discharges page lists.","Nombre de jours de séjours terminés affichés sur la page Sorties."])}</p>
  {(v==="denied"||v==="unavailable")&&<NotConnected lang={l} why={v==="denied"?tr(l,["your role may not read this setting.","votre rôle ne peut pas lire ce paramètre."]):tr(l,["the bed service did not answer; try again later.","le service des lits n’a pas répondu ; réessayez plus tard."])}/>}
  <Kv rows={[[tr(l,["Days shown","Jours affichés"]),<span key="d">{cur?cur.leftListDays+" "+tr(l,["days","jours"]):"—"}{cur?<small> · {tr(l,["default","par défaut"])} {cur.defaultLeftListDays}{cur.version>0&&cur.changedAt?" · "+tr(l,["changed","modifié"])+" "+cur.changedAt.slice(0,10):""}</small>:null}</span>]]}/>
  {cur&&mayChange&&<p className="cx-row"><button type="button" className="button-secondary b" aria-haspopup="dialog" onClick={()=>{setCmd(crypto.randomUUID());setOpen(true);}}><Settings aria-hidden="true"/>{tr(l,["Change","Modifier"])}</button></p>}
  {open&&cur&&<FormDialog title={tr(l,["Discharges list","Liste des sorties"])} ok={tr(l,["Save","Enregistrer"])} close={tr(l,["Close","Fermer"])} lang={l} onClose={()=>setOpen(false)}
   fields={[{name:"days",label:tr(l,["Days shown (1 to 90)","Jours affichés (1 à 90)"]),type:"number",required:true},
    {name:"reason",label:tr(l,["Reason","Motif"]),type:"select" as const,required:true,value:"LOCAL_POLICY",options:CHANGE_REASONS(l)}]}
   onSubmit={async f=>{
    const d=Number(f.days);if(!Number.isInteger(d)||d<cur.min||d>cur.max)return tr(l,["Enter a whole number from 1 to 90.","Saisissez un nombre entier de 1 à 90."]);
    const r=await bff("beds","POST","ward-list-settings",{body:{commandId:cmd,leftListDays:d,reasonCode:f.reason,version:cur.version}});
    if(r.ok){setOpen(false);setN(x=>x+1);return null;}
    return r.status===403||r.status===401?tr(l,["Only an administrator may change this setting.","Seul un administrateur peut modifier ce paramètre."]):r.status===409?tr(l,["Someone changed this meanwhile; close and open again.","Quelqu’un l’a modifié entre-temps ; fermez et rouvrez."]):mayBeSaved({status:r.status,code:r.error})?answerLostText(l):tr(l,["Not saved; try again.","Non enregistré ; réessayez."]);
   }}/>}
 </Card>;
}

/** Between the ward and the bed in the transfer details, so that the accepting person's screen can find the bed asked for. */
const BED_MARK=" · ";
/** Ways of writing "none" in English and French: such an answer is not an allergy, a result to follow or an appointment. */
const NONE_WORDS=/^(?:none|no|nil|nothing|nka|nkda|no known (?:drug )?allerg(?:y|ies)|aucune?|n[ée]ant|non|rien|pas d.allergies?|aucune allergie(?: connue)?|-|—)\.?$/i;
/** The ward warning limits in force (V821, m04.wards.*), or null when they cannot be read: then no reading is marked. */
function useWardLimits():ObsVals|null{
 const [v,setV]=useState<ObsVals|null>(null);
 useEffect(()=>{let live=true;void bff<ObsView>("beds","GET","ward-observation-settings").then(r=>{if(live&&r.ok&&r.data&&typeof r.data.values==="object")setV(r.data.values);});return()=>{live=false;};},[]);
 return v;
}
/** Which cells of one observation row (time, pressure, pulse, breathing, temperature, SpO2, by) are outside the ward's limits, in words. */
function outOfLimits(row:string[],lim:ObsVals|null):([string,string]|undefined)[]{
 const out:([string,string]|undefined)[]=[];if(!lim)return out;
 const n=(i:number)=>{const x=Number(row[i]);return row[i]&&row[i]!=="—"&&Number.isFinite(x)?x:null;};const at=(k:string)=>typeof lim[k]==="number"?lim[k] as number:null;
 const pulse=n(2),breath=n(3),temp=n(4),spo2=n(5),lo=at("slowPulse"),hi=at("fastPulse"),rr=at("fastBreathing"),fever=at("feverTenthsC"),low=at("lowSpo2");
 if(pulse!==null&&lo!==null&&pulse<lo)out[2]=["Slow","Lent"];else if(pulse!==null&&hi!==null&&pulse>hi)out[2]=["Fast","Rapide"];
 if(breath!==null&&rr!==null&&breath>rr)out[3]=["Fast","Rapide"];
 if(temp!==null&&fever!==null&&temp*10>=fever)out[4]=["Fever","Fièvre"];
 if(spo2!==null&&low!==null&&spo2<low)out[5]=["Low","Bas"];
 return out;
}
/** Deterministic ids derived from the form's command id, so a retry of the same opened form replays the same observation commands. */
function uuidV5ish(base:string,k:number){const h=(k+1).toString(16).padStart(12,"0");return base.slice(0,24)+h.slice(-12);}

/** The wards a transfer may go to, read when its form opens; null until read, empty when they could not be read. */
function useWardChoices(open:boolean):{wardId:string;name:string}[]|null{
 const [v,setV]=useState<{wardId:string;name:string}[]|null>(null);
 useEffect(()=>{
  if(!open)return;
  let live=true;
  void bff<{wards?:{wardId:string;name?:string;ward?:string}[]}>("beds","GET","occupancy").then(r=>{if(live)setV(r.ok&&Array.isArray(r.data?.wards)?r.data.wards.map(w=>({wardId:w.wardId.toLowerCase(),name:w.name||w.ward||"—"})):[]);});
  return()=>{live=false;};
 },[open]);
 return v;
}

/** Every free bed of every ward the person may read, as "ward · bed", for the transfer form; null until read, "failed" when they could not be read. */
function useFreeBeds(open:boolean,wards:{wardId:string;name:string}[]|null):{options:[string,string][];off:string[]}|"failed"|null{
 const lang=useShellLanguage()[0]==="fr"?"fr":"en";
 const [v,setV]=useState<{options:[string,string][];off:string[]}|"failed"|null>(null);
 useEffect(()=>{
  setV(null);
  if(!open||!wards)return;
  if(!wards.length){setV("failed");return;}
  let live=true;
  void readBoards(wards.map(w=>w.wardId),id=>bff<{beds?:BoardBed[]}>("beds","GET","board/"+id)).then(boards=>{
   // A ward that could not be read is not passed over in silence: the form then keeps the ward and the typed bed number.
   if(!live)return;
   if(boards.length<wards.length||boards.some(b=>!b)){setV("failed");return;}
   // A bed still to be cleaned is listed, so the ward sees that it is free, and cannot be chosen: the transfer would be refused when it is accepted.
   const free=wards.flatMap((w,i)=>boards[i]!.filter(b=>b.status==="IN_SERVICE"&&!b.assignmentId).map(b=>({key:w.wardId+"|"+b.bed,name:w.name+" · "+b.bed,dirty:b.waitsForCleaning===true})));
   free.sort((a,b)=>Number(a.dirty)-Number(b.dirty));
   setV({options:free.map(x=>[x.key,x.name+(x.dirty?" · "+tr(lang,["not cleaned yet","pas encore nettoyé"]):"")] as [string,string]),off:free.filter(x=>x.dirty).map(x=>x.key)});
  });
  return()=>{live=false;};
 },[open,wards,lang]);
 return v;
}

type StayBed={wardId:string;ward:string;bed:{bedId:string;bed:string;assignedAt:string|null;metaRevision?:number;meta?:Record<string,string>|null;lastNews2?:number|null}};
/** The stay's bed, found on the ward boards the server lets this user read (M04 occupancy and board reads). "none" when no bed holds it. */
function useStayBed(patientId?:string,encounter?:string,n=0):StayBed|"none"|null{
 const [v,setV]=useState<StayBed|"none"|null>(null);
 useEffect(()=>{
  if(!patientId||!encounter||!uuid.test(patientId)||!uuid.test(encounter)){setV(null);return;}
  let live=true;const e=encounter.toLowerCase();
  void (async()=>{
   const occ=await bff<{wards?:{wardId:string;name:string}[]}>("beds","GET","occupancy");
   if(!occ.ok||!Array.isArray(occ.data?.wards)){if(live)setV(null);return;}
   const wards=occ.data.wards.slice(0,50),boards=await readBoards(wards.map(w=>w.wardId.toLowerCase()),id=>bff<{beds?:(StayBed["bed"]&{encounterId:string|null})[]}>("beds","GET","board/"+id));
   for(const [i,w] of wards.entries()){
    const hit=boards[i]?boards[i]!.find(x=>x.encounterId?.toLowerCase()===e):undefined;
    if(hit){if(live)setV({wardId:w.wardId,ward:w.name,bed:hit});return;}
   }
   if(live)setV("none");
  })();
  return()=>{live=false;};
 },[patientId,encounter,n]);
 return v;
}
/** Summary "Admission" lines that existing reads answer: ward and bed, since, precautions (bed isolation marker). Others stay "—". */
function summaryLine(j:number,stay:StayBed|"none"|null,bed:string|undefined,l:L,sd?:StayDetailsRead,staff?:(id:string)=>string):string{
 const s=stay&&stay!=="none"?stay:null;
 const d=sd&&sd!=="unavailable"?sd.details:null;
 if(j===0)return (sd&&sd!=="unavailable"?stayReason(sd):null)??"—";
 // The ward may name another doctor than the one of the visit: results still go to the doctor of the visit, so both are shown.
 if(j===1){const other=resultsDoctor(d);const at=d?d.responsibleDoctorId:sd&&sd!=="unavailable"?sd.visitDoctorId:null;return at&&staff?staff(at)+(other?" · "+tr(l,RESULTS_GO_TO)+" "+staff(other):""):"—";}
 if(j===2)return sd&&sd!=="unavailable"&&sd.nurseOnShiftId&&staff?staff(sd.nurseOnShiftId):"—";
 if(j===6)return d?.diet||"—";
 if(j===7)return d?tr(l,d.resuscitationStatus==="LIMITED_TREATMENT"?["Limited treatment (doctor’s order)","Traitement limité (prescription médicale)"]:["Full treatment","Traitement complet"]):"—";
 if(j===3)return s?s.ward+" · "+tr(l,["Bed","Lit"])+" "+s.bed.bed:bed?tr(l,["Bed","Lit"])+" "+bed:"—";
 if(j===4)return s?hhmm(s.bed.assignedAt):"—";
 if(j===5){const iso=s?.bed.meta?.iso;const M:Record<string,[string,string]>={NONE:["None","Aucune"],CONTACT:["Contact","Contact"],DROPLET:["Droplet","Gouttelettes"],AIRBORNE:["Airborne","Aérienne"]};return iso&&M[iso]?tr(l,M[iso]):"—";}
 return "—";
}
type StayDetailsRead={revision:number;requestedReason?:string|null;/** The doctor of the visit while the ward wrote nothing. */visitDoctorId?:string|null;nurseOnShiftId?:string|null;details:{admissionReason:string;responsibleDoctorId:string|null;visitDoctorId?:string|null;diet:string;allergies:string;resuscitationStatus:string}|null;
 history:{at:string;kind:string;by:string;detail:string|null}[]}|"unavailable"|null;
const HISTORY_KIND:Record<string,[string,string]>={DETAILS_CHANGED:["Details changed","Détails modifiés"],BED_ASSIGNED:["Bed assigned","Lit attribué"],BED_RELEASED:["Bed released","Lit libéré"],
 ROUND_RECORDED:["Round recorded","Visite notée"],OUTCOME_PROPOSED:["Outcome proposed","Issue proposée"],OUTCOME_CONFIRMED:["Outcome confirmed","Issue confirmée"],OUTCOME_WITHDRAWN:["Outcome withdrawn","Issue retirée"]};
/** V820 stay details of a stay holding a bed: summary values, nurse on shift and the stay history. */
function useStayDetails(stay:StayBed|"none"|null,encounter?:string,n=0):StayDetailsRead{
 const [v,setV]=useState<StayDetailsRead>(null);
 useEffect(()=>{
  if(!stay||stay==="none"||!encounter||!uuid.test(encounter)){setV(null);return;}
  let live=true;
  void (async()=>{
   const r=await bff<Exclude<StayDetailsRead,"unavailable"|null>>("beds","GET","stay-details/"+encounter.toLowerCase());
   if(!r.ok||!r.data||!Array.isArray(r.data.history)||typeof r.data.revision!=="number"){if(live)setV("unavailable");return;}
   // The nurse holding this bed (or the whole ward) on the running shift: M10 nurse assignments of the ward (needs the ward manager's right;
   //  without it the Nurse line stays "—").
   const na=await bff<{assignments?:{bedId:string|null;nurseId:string;running:boolean}[]}>("beds","GET","nurse-assignments/"+stay.wardId.toLowerCase());
   const list=na.ok&&Array.isArray(na.data?.assignments)?na.data.assignments.filter(x=>x.running):[];
   const hit=list.find(x=>x.bedId?.toLowerCase()===stay.bed.bedId.toLowerCase())??list.find(x=>!x.bedId);
   if(live)setV({...r.data,nurseOnShiftId:hit?.nurseId??null});
  })();
  return()=>{live=false;};
 },[stay,encounter,n]);
 return v;
}
/** Ward round notes of the stay, newest first, at most 100 (M04). */
function useRoundNotes(l:L,stay:StayBed|"none"|null,encounter?:string,n=0):[string,string][]|"unavailable"|null{
 const [v,setV]=useState<[string,string][]|"unavailable"|null>(null);
 useEffect(()=>{
  if(!stay||stay==="none"||!encounter){setV(null);return;}
  let live=true;
  void bff<{rounds?:{encounterId:string;recordedAt:string;roundType:string;note:string;news2Score:number|null;escalationNeeded:boolean}[]}>("beds","GET","stay-rounds/"+encounter.toLowerCase()).then(r=>{
   if(!live)return;
   if(!r.ok||!Array.isArray(r.data?.rounds)){setV("unavailable");return;}
   setV(r.data.rounds.filter(x=>x.encounterId?.toLowerCase()===encounter.toLowerCase()).map(x=>[hhmm(x.recordedAt)+" · "+word(l,ROUND_WORD,x.roundType),(x.note||"—")+(x.news2Score!=null?" · NEWS2 "+x.news2Score:"")+(x.escalationNeeded?" · ⚠":"")] as [string,string]));
  });
  return()=>{live=false;};
 },[stay,encounter,n]);
 return v;
}

/** Reads behind the record tabs, by the stay (patient and encounter ids from the address): observations (longitudinal read, per vital-sign
 *  code), the medication administration record (M07) and the stay's nursing tasks (M10). Each read is the existing service's own, so the
 *  server decides who may see what; a refusal or outage shows the drawn "Not connected" notice with its reason. Tabs without a read keep theirs. */
type PlanMeta={planId:string;version:number;status:string;approvedRevision:number|null;content:Record<string,unknown>;label:string};
type Outcome={outcomeId:string;patientId:string;outcome:string;status:string;reason:string;proposedBy:string|null;proposedAt:string;confirmedBy:string|null;confirmedAt:string|null;/** What the bill waits for, while the outcome is still proposed. */payment?:StayPayment};
/** The history keeps codes ("NURSING_HOURLY", "DISCHARGED"); the page shows their words, and leaves every other detail as it was written. */
const historyWords=(l:L,detail:string)=>{const known=ROUND_WORD[detail as keyof typeof ROUND_WORD]??OUTCOME_WORD[detail];return known?tr(l,known as [string,string]):detail;};
const OUTCOME_WORD:Record<string,[string,string]>={ABSCONDED:["Left without telling anyone","Parti sans prévenir"],TRANSFERRED_OUT:["Sent to another hospital","Transféré vers un autre hôpital"],DISCHARGED:["Home or other place (discharged)","Sortie"],LEFT_AGAINST_ADVICE:["Left against advice","Sortie contre avis"],DECEASED:["Deceased","Décédé"],ADMISSION_CANCELLED:["Admission cancelled","Admission annulée"]};
type TabRead={planRevision?:number;outcome?:Outcome;plans?:PlanMeta[];tasks?:{taskId:string;version:number;label:string}[];connected:boolean;loading:boolean;cards:Record<number,string[][]>;kv?:Record<number,string[]>;why?:[string,string]};
/** The hospital's clock, never the UTC text the services answer. */
const hhmm=(iso:unknown)=>stayTime(iso,facilityZone());
/** A plan line that is only a calendar day (the planned date; the follow-up date a doctor signed) in the hospital's date format; other words as written. */
const planDay=(v:string|null|undefined)=>v&&/^\d{4}-\d{2}-\d{2}$/.test(v)?showTime(v+"T12:00:00Z",{part:"date"}):v;
/** One tab's read (also used to build the printed documents). */
async function fetchTab(tab:string,p:string,e:string,l:L):Promise<TabRead>{
 const fail=(status:number):TabRead=>({connected:false,loading:false,cards:{},why:status===401||status===403||status===404?["your role may not read this part of the record.","votre rôle ne peut pas lire cette partie du dossier."]:["the service did not answer; try again later.","le service n’a pas répondu ; réessayez plus tard."]});
   if(tab==="vitals"){
    const found=await readVitals(p,e,async url=>{
     const r=await fetch(url,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}}).catch(()=>null);
     return {status:r?.status??0,body:r?.status===200?await r.json().catch(()=>null):null};});
    if("failed" in found)return fail(found.failed);
    const rows=vitalRows(found,facilityZone());
    return({connected:true,loading:false,cards:{0:rows}});
   }else if(tab==="meds"){
    const r=await medicationCall<{doses?:{medication:string;medicationDisplay:string|null;doseValue:string|null;unit:string|null;route:string|null;scheduledAt:string|null;status:string;record:{occurredAt:string;givenLate?:boolean;enteredInError?:boolean}|null}[]}>("GET","mar/"+p);
    if(!r.ok){return fail(r.status);}
    const rows=(Array.isArray(r.data.doses)?r.data.doses:[]).map(d=>[d.medicationDisplay??d.medication,[d.doseValue,d.unit,d.route].filter(Boolean).join(" ")||"—",hhmm(d.scheduledAt),d.record?.enteredInError?tr(l,["Recorded in error","Enregistrée par erreur"]):d.record?hhmm(d.record.occurredAt)+(d.record.givenLate?" · "+tr(l,["Given late","Donnée en retard"]):""):word(l,DOSE_WORD,d.status),""]);
    return({connected:true,loading:false,cards:{0:rows}});
   }else if(tab==="move"){
    // Longitudinal ADT summary: the requested destination ward (named from the occupancy read) and whether the receiving side accepted.
    const s0=await readEncounterSummary(p,e);
    if(!("revision" in s0)){return fail(s0.status);}
    const a=s0.adt;
    if(!a||!a.transferRequested){return({connected:true,loading:false,cards:{}});}
    const occ=await bff<{wards?:{wardId:string;name:string}[]}>("beds","GET","occupancy");
    const wn=a.transferDestination&&occ.ok&&Array.isArray(occ.data?.wards)?occ.data.wards.find(w=>w.wardId.toLowerCase()===a.transferDestination!.toLowerCase())?.name:undefined;
    // V801 transfer details: the handover note (care during the move) and who sent it.
    const td=await bff<{details?:{careDuringMove?:string;reason?:string;recordedBy?:string}|null}>("beds","GET","transfer-details/"+e);
    const dt=td.ok?td.data?.details??null:null;
    return({connected:true,loading:false,cards:{0:[["1"]]},kv:{0:[wn??"—",dt?[dt.reason,dt.careDuringMove].filter(Boolean).join(" · "):"—",dt?.recordedBy??"—",a.transferAccepted?tr(l,["Accepted","Accepté"]):tr(l,["Waiting","En attente"])]}});
   }else if(tab==="dc"){
    // M04 encounter outcome (proposal, then another person confirms): Summary is the recorded reason; Prepared by and Authorised by are staff ids.
    // V822 discharge plan lines (date, destination, medicines, follow-up, awaited results) with the outcome (proposal, then another person confirms).
    const [o,dp]=await Promise.all([bff<Outcome>("beds","GET","outcome/"+e),bff<{revision?:number;plan?:{plannedDate:string|null;goingTo:string;medicines:string;followUp:string;awaitedResults:string;recordedBy:string}|null}>("beds","GET","discharge-plan/"+e)]);
    const plan=dp.ok?dp.data?.plan??null:null;const planRev=dp.ok&&typeof dp.data?.revision==="number"?dp.data.revision:undefined;
    if(o.status===404&&!plan)return {connected:true,loading:false,cards:{},planRevision:planRev};
    if(o.status!==404&&(!o.ok||!o.data||o.data.patientId?.toLowerCase()!==p))return fail(o.status);
    const od=o.ok?o.data:undefined;
    return {connected:true,loading:false,cards:{0:[["1"]]},outcome:od,planRevision:planRev,kv:{0:[planDay(plan?.plannedDate)??(od?showTime(od.confirmedAt??od.proposedAt):"—"),plan?.goingTo||(od?tr(l,OUTCOME_WORD[od.outcome]??[od.outcome,od.outcome]):"—"),od?.reason??"—",
     plan?.medicines||"—",planDay(plan?.followUp)||"—",plan?.awaitedResults||"—",od?.proposedBy??plan?.recordedBy??"—",od?.confirmedBy??(od?tr(l,["Waiting","En attente"]):"—")]}};
   }else if(tab==="fluids"){
    // V700 ward fluid balance: entries newest first and the totals of those not marked entered in error.
    const r=await bff<{patientId?:string;inMl?:number;outMl?:number;balanceMl?:number;entries?:{direction:string;description:string;volumeMl:number;measuredAt:string;startedAt?:string;endedAt?:string;enteredInError:boolean}[]}>("beds","GET","fluid-balance/"+e);
    if(!r.ok){return r.status===404?{...fail(404),why:["fluids are counted for a patient who holds a bed.","les liquides sont comptés pour un patient qui occupe un lit."]}:fail(r.status);}
    if(r.data?.patientId!==p||!Array.isArray(r.data.entries)){return fail(503);}
    const way=(d:string):[string,string]=>d==="IN"?["In","Entrée"]:["Out","Sortie"];
    const rows=r.data.entries.map(x=>[hhmm(x.measuredAt),tr(l,way(x.direction)),x.description+(x.startedAt?" ("+hhmm(x.startedAt).slice(11)+" – "+(x.endedAt?hhmm(x.endedAt).slice(11):"…")+")":"")+(x.enteredInError?" ⊘":""),String(x.volumeMl)]);
    const bal=Number(r.data.balanceMl??0);
    return({connected:true,loading:false,cards:{0:rows},kv:{0:[String(r.data.inMl??0),String(r.data.outMl??0),(bal>0?"+":"")+bal]}});
   }else{
    const [r,pl]=await Promise.all([nursingCall("GET","encounters/"+e+"/tasks",undefined,"limit=100"),nursingCall("GET","encounters/"+e+"/care-plans")]);
    if(!r.ok){return fail(r.status);}
    const list=Array.isArray(r.data.tasks)?(r.data.tasks as Record<string,unknown>[]):[];
    const rows=list.filter(x=>x&&typeof x==="object").map(x=>[String(x.description??x.categoryDisplay??"—"),hhmm(x.dueAt),word(l,TASK_WORD,x.status),""]);
    // M10 care plans of the stay: the latest revision of each open plan (need, goals, activities, review date).
    const plans:string[][]=[];const metas:PlanMeta[]=[];
    if(pl.ok&&Array.isArray(pl.data.carePlans)){
     for(const x of (pl.data.carePlans as {planId?:string;status?:string}[]).filter(y=>y&&typeof y.planId==="string"&&y.status!=="CLOSED").slice(0,20)){
      const g=await nursingCall("GET","care-plans/"+x.planId);if(!g.ok)continue;
      const revs=Array.isArray(g.data.revisions)?(g.data.revisions as {content?:{title?:string;goals?:{description:string}[];activities?:{description:string;frequencyText?:string}[];reviewDate?:string}}[]):[];
      const c=revs[revs.length-1]?.content;if(!c)continue;
      if(typeof g.data.version==="number"&&(g.data.status==="DRAFT"||g.data.status==="ACTIVE"))metas.push({planId:String(x.planId).toLowerCase(),version:g.data.version,status:String(g.data.status),approvedRevision:typeof g.data.approvedRevision==="number"?g.data.approvedRevision:null,content:c as Record<string,unknown>,label:(c.title??"—")+" · "+(c.goals??[]).map(z=>z.description).join("; ")});
      plans.push([c.title??"—",(c.goals??[]).map(z=>z.description).join("; ")||"—",(c.activities??[]).map(z=>z.description+(z.frequencyText?" ("+z.frequencyText+")":"")).join("; ")||"—",c.reviewDate??"—",word(l,PLAN_WORD,x.status)]);
     }
    }
    const open=list.filter(x=>x&&typeof x.taskId==="string"&&["PLANNED","ASSIGNED","ACCEPTED","IN_PROGRESS"].includes(String(x.status))).map(x=>({taskId:String(x.taskId).toLowerCase(),version:Number(x.version),label:String(x.description??x.categoryDisplay??"—")+" · "+hhmm(x.dueAt)}));
    return({connected:true,loading:false,cards:{0:plans,1:rows},tasks:open,plans:metas});
   }
 return {connected:false,loading:false,cards:{}};
}
/** Reads the cards of one tab when it is opened. */
function useRecordTab(tab:string,patientId?:string,encounter?:string,n=0,l:L="en",quiet=false):TabRead{
 const ids=!!patientId&&!!encounter&&uuid.test(patientId)&&uuid.test(encounter);
 const [st,setSt]=useState<TabRead>({connected:false,loading:false,cards:{}});
 // The times are written when the tab is read, so it is read again once the hospital's time zone is known.
 const zone=useFacilityProfile().timeZone;
 useEffect(()=>{
  if(!ids||!["vitals","meds","plan","fluids","move","dc"].includes(tab)){setSt({connected:false,loading:false,cards:{}});return;}
  let live=true;
  setSt({connected:true,loading:true,cards:{}});
  void fetchTab(tab,patientId!.toLowerCase(),encounter!.toLowerCase(),l).then(x=>{if(live)setSt(x);});
  return()=>{live=false;};
 },[tab,ids,patientId,encounter,n,l,zone]);
 // Quiet read while the tab stays open: no "Loading", and a failed one keeps what is shown. An answer for a tab left meanwhile, or older than a save, is dropped.
 const now=tab+"|"+patientId+"|"+encounter+"|"+n+"|"+l,shown=useRef(now);shown.current=now;
 useAutoRefresh(()=>fetchTab(tab,patientId!.toLowerCase(),encounter!.toLowerCase(),l).then(x=>{if(shown.current===now&&!x.why)setSt(x);}),quiet&&ids&&st.connected&&!st.loading);
 return st;
}

/** One set of task rules: the nursing task rules decide when a task is late and who is told, and "Propose a rule" on this page writes them. Rules written here before that
 *  (V661) never reached a task: they stay readable below as a record, and one still marked active can be retired. */
function TaskRulesCard({l}:{l:L}){
 type R={ruleId:string;categoryCode:string;minutesBeforeOverdue:number;critical:boolean;escalateAfterMinutes:number|null;secondNurseVerifies:boolean;policyReference:string;state:string;version:number};
 const [old,setOld]=useState<R[]>([]);const [n,setN]=useState(0);
 useEffect(()=>{const on=()=>setN(x=>x+1);window.addEventListener("nursing-task-rules-changed",on);return()=>window.removeEventListener("nursing-task-rules-changed",on);},[]);
 useEffect(()=>{let live=true;void bff<{rules?:R[]}>("beds","GET","ward-task-rules").then(r=>{if(live)setOld(r.ok&&Array.isArray(r.data?.rules)?r.data.rules:[]);});return()=>{live=false;};},[n]);
 const mayChange=useMayChange(CHANGE_RIGHT);
 return <Card id="ws-task-rules" title={tr(l,["Task rules","Règles de tâches"])}>
  <NursingTaskRules key={n} lang={l} listOnly/>
  {old.length>0&&<><p className="fnote">{tr(l,["Earlier ward rules, kept as a record. No task uses them.","Anciennes règles du service, conservées pour mémoire. Aucune tâche ne les utilise."])}</p>
  <Table caption={tr(l,["Earlier ward rules","Anciennes règles du service"])} cols={[tr(l,["Category","Catégorie"]),tr(l,["Overdue after","En retard après"]),tr(l,["Escalation","Alerte"]),tr(l,["Second nurse","Second infirmier"]),tr(l,["Policy","Politique"]),""]}
   rows={old.map(x=>({key:x.ruleId,cells:[ruleWords(x.categoryCode),x.minutesBeforeOverdue+" min",x.critical&&x.escalateAfterMinutes?x.escalateAfterMinutes+" min":"—",x.secondNurseVerifies?tr(l,["Yes","Oui"]):tr(l,["No","Non"]),x.policyReference,
    mayChange&&x.state==="ACTIVE"?<RetireRuleButton key="r" l={l} rule={{ruleId:x.ruleId,version:x.version}} onDone={()=>setN(k=>k+1)}/>:""]}))}/></>}
 </Card>;
}
