"use client";
/**
 * Drawn forms and documents of 14-wards-maternity.html: Write handover, New stock request, Action taken,
 * New order, Request an admission, Propose a rule, Retire the rule, and the Print list paper (HÔPITAL PADRE PIO).
 * Each opens with the drawing's fields (DrawnKit FormDialog / ConfirmSheet / DualPreview). Handover, stock, action taken, laboratory order and rule proposal save
 * through real services; the others state "Not connected: <reason>"; nothing is invented.
 */
import {useEffect,useState} from "react";
import {nursingCall} from "../../lib/nursing/client";
import {facilityToday} from "../../lib/facility-profile";
import {bff,uuid} from "../../lib/clinical-bff";
import {mayRead} from "../../lib/app-shell/viewer-access";
import {createRequest,failure,getCatalogue,getRequestUnits} from "../../lib/stock-requests/api";
import {Archive,Check,ClipboardPlus,Plus,Printer,UserPlus,type LucideIcon} from "lucide-react";
import {ConfirmSheet,FormDialog,type FieldSpec,type L} from "../drawn-work/DrawnKit";
import {DualPreview} from "../drawn-support/DualPreview";
import {postEncounterCommand,readEncounterSummary} from "../dashboards/doctor/drawn/encounter-commands";
import {readBoards} from "../../lib/beds/read-boards";
import {admissionAgain,admissionNow} from "../../lib/beds/admission-again";
import {readSavedWard} from "../../lib/beds/ward-memory";
import {answerLostText,serverMessage,stateLabel} from "../../lib/clinical/server-message";
// A save whose answer was lost may be saved: it is not called "not sent", and the open form keeps its command id for the next press.
import {LOST_CODE,mayBeSaved} from "../../lib/answer-lost";
import {PatientCombobox,patientLabel,usePatientIdentities} from "../shared-pickers/pickers";

type Bi=[string,string];
const tr=(l:L,x:Bi)=>l==="fr"?x[1]:x[0];
/** Where the form lists the wards of this hospital, read when it opens. */
const WARDS:[string,Bi][]=[];
/** Where the form lists what the hospital already keeps, read when it opens: nobody types an exact name the system knows. */
const DOCTORS:[string,Bi][]=[],TESTS:[string,Bi][]=[],ITEMS:[string,Bi][]=[];
/** The departments of the stock office this person may ask for: they are not the wards of the bed board. */
const UNITS:[string,Bi][]=[];
type Ward={wardId:string;name:string};
/** One of those lists, or the sentence that says why it is not there. */
type Choices={options:[string,string][];units?:[string,string][];why?:Bi};
type F={name:string;label:Bi;type?:FieldSpec["type"];required?:boolean;options?:[string,Bi][];/** The most characters the service keeps; a longer text is refused, never cut. */keep?:number};
type Spec={title:Bi;ok:Bi;icon:LucideIcon;button:Bi;fields:F[];why:Bi;primary?:boolean;
 /** The form is about one patient, chosen above the fields by name or number; save() receives the id as v.patientId. */
 patient?:boolean;
 /** One line above the fields. */
 intro?:Bi;
 /** Saves through a real service; the command id is fixed per open dialog so a retry after a lost reply makes no duplicate. */
 save?:(v:Record<string,string>,commandId:string,l:L,ctx?:WardCtx,wards?:Ward[])=>Promise<string|null>};
/** What the page knows about the patient or task the form is about. */
export type WardCtx={patient?:string;taskId?:string};

/** The note service keeps one line and refuses line breaks: what was written on several lines is joined, never cut. */
const oneLine=(x:string|undefined)=>(x??"").trim().replace(/\s*[\r\n]+\s*/g," / ").replace(/\t/g," ");
/** The second command of one form, always the same for the same form: a repeat after a lost answer is not kept twice. */
const askId=(id:string)=>id.slice(0,24)+"0000000000a1";
/** Sent when a ward handover was written, so that the open list reads itself again. */
export const HANDOVER_CHANGED="ward-handover-changed";

/** The form that was told a request exists (words), or that began to write (sending): its next press goes on. One command id is one opened form. */
let admissionTold={form:"",words:"",sending:false};

/** The active tests of the hospital's list, one line per code, by name. */
export function testChoices(versions:{testCode:string;display?:string;status?:string}[]):[string,string][]{
 return [...new Map(versions.filter(t=>t.status==="ACTIVE").map(t=>[t.testCode,t.display||t.testCode] as [string,string])).entries()].sort((a,b)=>a[1].localeCompare(b[1]));
}
/** The doctors of the staff register; a register that names no profession as a doctor's is shown whole rather than empty. */
export function doctorChoices(people:{practitionerId:string;displayName:string;professionCode?:string}[]):[string,string][]{
 const known=people.filter(x=>uuid.test(x.practitionerId)),doctors=known.filter(x=>/DOCTOR|PHYSICIAN|SURGEON|MEDECIN|SPECIALIST/i.test(x.professionCode??""));
 return (doctors.length?doctors:known).map(x=>[x.practitionerId.toLowerCase(),x.displayName] as [string,string]).sort((a,b)=>a[1].localeCompare(b[1]));
}
/** Reads the list a field chooses from. */
async function readChoices(of:[string,Bi][]):Promise<Choices>{
 if(of===DOCTORS){
  const no:Bi=["Your job may not read the staff register, so no doctor can be chosen. Ask the doctor to request the admission.","Votre poste ne peut pas lire le registre du personnel : aucun médecin ne peut être choisi. Demandez au médecin de faire la demande d’admission."];
  if(!mayRead("staffNames"))return {options:[],why:no};
  const r=await bff<{practitioners?:{practitionerId:string;displayName:string;professionCode?:string}[]}>("diagnoses","GET","practitioners/all");
  if(r.ok&&r.data?.practitioners?.length)return {options:doctorChoices(r.data.practitioners)};
  // A register nobody has filled in yet names no doctor: the staff directory does.
  if(r.ok){const h=await fetch("/api/hr/proxy/staff-directory",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}}).then(x=>x.ok?x.json():null).catch(()=>null) as {items?:{userRef:string|null;displayName:string;role:string;left?:boolean}[]}|null;
   const known=(h?.items??[]).flatMap(x=>x.userRef&&x.left!==true&&/doctor|physician|surgeon|m[ée]decin|chirurgien|specialist/i.test(x.role)?[{practitionerId:x.userRef,displayName:x.displayName}]:[]);
   return known.length?{options:doctorChoices(known)}:{options:[],why:["No doctor is in the staff register yet. Send the request without one; the ward adds the doctor later.","Aucun médecin n’est encore dans le registre du personnel. Envoyez la demande sans médecin ; le service l’ajoutera plus tard."]};}
  return {options:[],why:r.status===401||r.status===403?no:["The staff register did not answer. Close and open again.","Le registre du personnel n’a pas répondu. Fermez et rouvrez."]};
 }
 if(of===TESTS){
  const r=await bff<{versions?:{testCode:string;display?:string;status?:string}[]}>("lab","GET","config/TEST");
  return r.ok?{options:testChoices(r.data?.versions??[])}:{options:[],why:r.status===401||r.status===403?["Your job may not order laboratory tests. The doctor orders them.","Votre poste ne peut pas demander d’analyses. Le médecin les demande."]:["The test list did not answer. Close and open again.","La liste des analyses n’a pas répondu. Fermez et rouvrez."]};
 }
 // Only the departments whose requester this person is: the stock office refuses any other.
 try{const [items,units]=await Promise.all([getCatalogue(""),getRequestUnits()]);const mine=units.filter(u=>u.roles.includes("REQUESTER"));
  if(!mine.length)return {options:[],why:["You are not set up to ask the stock office for any department. The stock manager adds you.","Vous n’êtes enregistré pour aucun service auprès du magasin. Le responsable du stock vous ajoute."]};
  return {options:items.map(c=>[c.stockItemId,c.title+(c.unit?" · "+c.unit:"")] as [string,string]).sort((a,b)=>a[1].localeCompare(b[1])),units:mine.map(u=>[u.unitCode,(tr(document.documentElement.lang==="fr"?"fr":"en",[u.en,u.fr]))||u.unitCode] as [string,string])};}
 catch{return {options:[],why:["The stock list could not be read. Close and open again.","La liste de stock n’a pas pu être lue. Fermez et rouvrez."]};}
}

/** The words of a kind of task as the service keeps them ("Fluid balance" is FLUID_BALANCE), and back again for the list. */
export const ruleCode=(words:string)=>words.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toUpperCase().replace(/[^A-Z0-9]+/g,"_").replace(/^_+|_+$/g,"");
export const ruleWords=(code:string)=>code.charAt(0)+code.slice(1).toLowerCase().replaceAll("_"," ");

export const WARD_DIALOGS={
 handover:{title:["Ward handover","Relève"],ok:["Save","Enregistrer"],icon:Plus,button:["Write handover","Rédiger"],primary:true,
  fields:[{name:"ward",label:["Ward","Service"],type:"select",required:true,options:WARDS},{name:"text",label:["Risks, pending work and changes","Risques et travail restant"],type:"textarea",required:true}],
  // Handovers are saved as nursing handover notes (V515); this line only explains a refused save.
  why:["the handover is saved as a nursing handover note for the ward's nurses.","la transmission est enregistrée comme note de relève pour les infirmiers du service."],
  // V515 handover note to the ward's nurses (POST nursing/handover-notes, nursing_handover:submit or nursing_handover_note:write on the server).
  save:async(v,commandId,l,_ctx,wards)=>{
   const ward=wards?.find(x=>x.wardId===v.ward);const text=(ward?ward.name+": ":"")+oneLine(v.text);
   if(!oneLine(v.text))return tr(l,["Write the handover first.","Écrivez d’abord la transmission."]);
   if(text.length>1000)return tr(l,["The handover is too long (1000 characters at most). Shorten it or write a second one.","La transmission est trop longue (1000 caractères au plus). Raccourcissez-la ou écrivez-en une seconde."]);
   const r=await nursingCall("POST","handover-notes",{commandId,toRole:"NURSE",body:text});
   if(r.ok&&typeof window!=="undefined")window.dispatchEvent(new Event(HANDOVER_CHANGED));
   return r.ok?null:r.status===401||r.status===403?tr(l,["Your role may not leave ward handovers.","Votre rôle ne peut pas laisser de transmissions."]):mayBeSaved({status:r.status,code:r.error})?answerLostText(l):tr(l,["The handover was not saved; try again.","La transmission n’a pas été enregistrée ; réessayez."]);
  }},
 stock:{title:["New stock request","Nouvelle demande"],ok:["Send","Envoyer"],icon:Plus,button:["New request","Nouvelle demande"],primary:true,
  fields:[{name:"unit",label:["Department","Service"],type:"select",required:true,options:UNITS},{name:"item",label:["Item","Article"],type:"select",required:true,options:ITEMS},{name:"qty",label:["Quantity","Quantité"],type:"number",required:true},{name:"reason",label:["Reason","Motif"],type:"textarea",required:true}],
  why:["ward stock requests are not yet sent to the stock office service from this page.","les demandes de stock du service ne sont pas encore envoyées au magasin depuis cette page."],
  // M22 department request (m22:request and unit membership checked by the server): the ward's request unit, the item chosen from the stock list, submitted at once.
  save:async(v,commandId,l)=>{
   const qty=Number(v.qty);if(!Number.isInteger(qty)||qty<1)return tr(l,["Enter a whole quantity.","Saisissez une quantité entière."]);
   const item=(v.item??"").trim();const reason=(v.reason??"").trim();if(!item||!reason)return tr(l,["Fill in every field.","Remplissez tous les champs."]);
   try{
    if(!v.unit)return tr(l,["Choose the department.","Choisissez le service."]);
    await createRequest({unitCode:v.unit,neededBy:facilityToday()||new Date().toISOString().slice(0,10),priority:"ROUTINE",reason,lines:[{stockItemId:item,quantity:qty}],submit:true,commandId});
    return null;
   }catch(e){const f=failure(e);return f.kind==="denied"||f.kind==="login"?tr(l,["Your role may not request stock.","Votre rôle ne peut pas demander de stock."]):f.kind==="refused"?tr(l,["The stock office refused the request","Le magasin a refusé la demande"])+" ("+f.code+").":LOST_CODE.test(f.code)?answerLostText(l):tr(l,["Not sent; try again.","Non envoyée ; réessayez."]);}
  }},
 action:{title:["Action taken","Action faite"],ok:["Save","Enregistrer"],icon:Check,button:["Record action","Noter l’action"],
  fields:[{name:"done",label:["What was done","Ce qui a été fait"],type:"textarea",required:true,keep:1000}],
  why:["no inpatient-stay service stores ward actions yet.","aucun service de séjour n’enregistre encore les actions du service."],
  // A note on a nursing task (POST nursing/tasks/{id}/comments) when the page names one; otherwise a V515 handover note to the ward's nurses naming the patient.
  save:async(v,commandId,l,ctx)=>{
   const done=(v.done??"").trim();if(!done)return tr(l,["Write what was done first.","Écrivez d’abord ce qui a été fait."]);
   const denied=tr(l,["Your role may not record ward actions.","Votre rôle ne peut pas noter d’actions du service."]);
   if(ctx?.taskId&&uuid.test(ctx.taskId)){
    const r=await nursingCall("POST","tasks/"+ctx.taskId.toLowerCase()+"/comments",{commandId,body:done.slice(0,1000)});
    return r.ok?null:r.status===401||r.status===403?denied:mayBeSaved({status:r.status,code:r.error})?answerLostText(l):tr(l,["The action was not saved; try again.","L’action n’a pas été enregistrée ; réessayez."]);
   }
   const who=(ctx?.patient??"").trim();
   const body=(tr(l,["Action taken","Action faite"])+(who?" — "+who:"")+": "+oneLine(done));
   if(body.length>1000)return tr(l,["Too long: 1000 characters at most.","Trop long : 1000 caractères au plus."]);
   const r=await nursingCall("POST","handover-notes",{commandId,toRole:"NURSE",body});
   return r.ok?null:r.status===401||r.status===403?denied:mayBeSaved({status:r.status,code:r.error})?answerLostText(l):tr(l,["The action was not saved; try again.","L’action n’a pas été enregistrée ; réessayez."]);
  }},
 order:{title:["New order","Nouvelle demande"],ok:["Save","Enregistrer"],icon:Plus,button:["New order","Nouvelle demande"],primary:true,
  patient:true,intro:["Imaging and blood are asked by the doctor, from the patient’s orders.","L’imagerie et le sang sont demandés par le médecin, depuis les prescriptions du patient."],
  fields:[{name:"what",label:["Laboratory test","Analyse de laboratoire"],type:"select",required:true,options:TESTS},
   {name:"urgency",label:["Urgency","Urgence"],type:"select",required:true,options:[["routine",["Routine","Routine"]],["urgent",["Urgent","Urgent"]]]}],
  why:["the ward cannot place laboratory, imaging or blood orders from this page yet.","le service ne peut pas encore passer ces demandes depuis cette page."],
  // Laboratory: the existing lab order service (POST lab/orders), the test chosen from the hospital's active test list, the visit the patient's open one.
  // Imaging and blood need their safety screening and cross-match forms, which live on the doctor's Orders page: they are not offered here.
  save:async(v,commandId,l)=>{
   const patientId=v.patientId,test=v.what;
   const enc=await bff<{items?:{encounterId:string;stage:string;updatedAt:string}[]}>("beds","GET","encounter-worklist-patient/"+patientId);
   const open=(enc.ok&&Array.isArray(enc.data?.items)?enc.data.items:[]).filter(e=>!/^(CLOSED|DISCHARGED|CANCELLED|COMPLETED|FINISHED)$/i.test(e.stage)).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
   if(!open.length)return tr(l,["This patient has no open stay, or is not one of your patients.","Ce patient n’a pas de séjour ouvert, ou ce n’est pas un de vos patients."]);
   const r=await bff<unknown>("lab","POST","orders",{body:{commandId,patientId,encounterId:open[0].encounterId.toLowerCase(),priority:v.urgency==="urgent"?"URGENT":"ROUTINE",tests:[test]},idempotencyKey:commandId});
   return r.ok?null:r.status===401||r.status===403?tr(l,["Your role may not order laboratory tests.","Votre rôle ne peut pas demander d’analyses."]):mayBeSaved({status:r.status,code:r.error})?answerLostText(l):tr(l,["The order was not sent; try again.","La demande n’a pas été envoyée ; réessayez."]);
  }},
 admission:{title:["Request an admission","Demander une admission"],ok:["Send request","Envoyer"],icon:UserPlus,button:["Request an admission","Demander une admission"],
  // Name, record number, sex and age are the registered patient's own: the patient is chosen once and nothing of it is typed again.
  patient:true,
  fields:[{name:"ward",label:["Ward","Service"],type:"select",required:true,options:WARDS},
   {name:"doctor",label:["Doctor (if known)","Médecin (si connu)"],type:"select",options:DOCTORS},{name:"reason",label:["Reason","Motif"],type:"textarea",required:true,keep:500}],
  why:["no admission-request service exists yet; admit through the bed board.","aucun service de demande d’admission n’existe encore ; admettez par le tableau des lits."],
  // The request goes on the chosen patient's open (ACTIVE) visit as the longitudinal encounter.request_admission with the reason (another person
  // approves it). The reason and the doctor chosen from the staff register are also written to the stay details (V820) at request time.
  save:async(v,commandId,l,_ctx,wards)=>{
   const who=v.patientId;
   const wl=await bff<{items?:{encounterId:string;stage:string}[]}>("beds","GET","encounter-worklist-patient/"+who);
   if(!wl.ok)return wl.status===401||wl.status===403?tr(l,["Your role may not read this patient's visits.","Votre rôle ne peut pas lire les visites de ce patient."]):tr(l,["Not sent; try again.","Non envoyé ; réessayez."]);
   const open=(wl.data?.items??[]).filter(x=>x.stage==="ACTIVE"&&uuid.test(x.encounterId));
   if(open.length!==1)return open.length?tr(l,["This patient has more than one open visit; admit from the visit.","Ce patient a plusieurs visites ouvertes ; admettez depuis la visite."]):tr(l,["This patient has no open visit to admit from.","Ce patient n’a aucune visite ouverte à partir de laquelle l’admettre."]);
   const e=open[0].encounterId.toLowerCase();
   const reason=(v.reason??"").trim().slice(0,1000);if(!reason)return tr(l,["Enter the reason.","Saisissez le motif."]);
   const sum=await readEncounterSummary(who,e);
   if(!("revision" in sum))return tr(l,["Not sent; try again.","Non envoyé ; réessayez."]);
   // Requested before this form: the person reads what is written now and what would change, and presses again. A repeat after this form's own lost answer is not asked.
   if(sum.adt?.admissionRequested&&!(admissionTold.form===commandId&&admissionTold.sending)){
    const was=await admissionNow(route=>bff("beds","GET",route),e);
    if(was==="unread")return tr(l,["Not sent: an admission is already requested, and what is written now could not be read. Try again.","Non envoyé : une hospitalisation est déjà demandée et ce qui est écrit n’a pas pu être lu. Réessayez."]);
    const words=admissionAgain(was,{wardId:v.ward,ward:wards?.find(x=>x.wardId===v.ward)?.name??"—",reason:reason.slice(0,500),doctorId:v.doctor??""},l);
    if(admissionTold.form!==commandId||admissionTold.words!==words){admissionTold={form:commandId,words,sending:false};return words;}
   }
   admissionTold={form:commandId,words:"",sending:true};
   if(!sum.adt?.admissionRequested){
    const r=await postEncounterCommand(who,e,"adt-commands","encounter.request_admission",{reason},sum.revision,commandId);
    if(!r.ok)return r.status===403?tr(l,["Your role may not request an admission.","Votre rôle ne permet pas de demander une admission."]):r.status===409?tr(l,["The visit changed meanwhile; try again.","La visite a changé entre-temps ; réessayez."]):mayBeSaved({status:r.status,code:r.code})?answerLostText(l):tr(l,["Not sent; try again.","Non envoyé ; réessayez."]);
   }
   // The ward asked for, kept with the request so that the bed is looked for there (V1163).
   const asked=await bff("beds","POST","admission-request/"+e,{idempotencyKey:askId(commandId),body:{commandId:askId(commandId),patientId:who,reason:reason.slice(0,500),wardId:v.ward}});
   if(!asked.ok&&mayBeSaved({status:asked.status,code:asked.error}))return answerLostText(l);
   if(!asked.ok)return tr(l,["Admission requested, but the ward was not kept with it; try again.","Admission demandée, mais le service n’a pas été enregistré avec elle ; réessayez."]);
   // Stay details (V820): found through the bed, or through the open visit when there is no bed yet, so the reason and doctor are written now.
   const sd=await bff<{revision?:number;details?:{responsibleDoctorId?:string|null;visitDoctorId?:string|null;diet:string;allergies:string;resuscitationStatus:string}|null}>("beds","GET","stay-details/"+e);
   if(sd.ok&&typeof sd.data?.revision==="number"){
    const d=sd.data.details;
    const w=await bff("beds","POST","stay-details/"+e,{idempotencyKey:commandId,body:{commandId,expectedRevision:sd.data.revision,admissionReason:reason.slice(0,500),responsibleDoctorId:v.doctor||d?.responsibleDoctorId||null,responsibleDoctorSeenId:(v.doctor?d?.visitDoctorId:null)??d?.responsibleDoctorId??null, // no doctor chosen: the one already responsible stays; one chosen is compared with the doctor who gets the results
     diet:d?.diet??"",allergies:d?.allergies??"",resuscitationStatus:d?.resuscitationStatus??"FULL_TREATMENT"}});
    if(!w.ok&&w.error==="visit_doctor_not_changed")return serverMessage(w.error,l);
    if(!w.ok&&mayBeSaved({status:w.status,code:w.error}))return answerLostText(l);
    if(!w.ok)return tr(l,["Admission requested, but the reason and doctor were not added to the stay; try again.","Admission demandée, mais le motif et le médecin n’ont pas été ajoutés au séjour ; réessayez."]);
   }
   return null;
  }},
 rule:{title:["Propose a rule","Proposer une règle"],ok:["Send for approval","Envoyer pour approbation"],icon:ClipboardPlus,button:["Propose a rule","Proposer une règle"],
  fields:[{name:"code",label:["Kind of task","Type de tâche"],required:true},{name:"minutes",label:["Minutes before overdue","Minutes avant retard"],type:"number",required:true},
   {name:"critical",label:["Critical task (escalates)","Tâche critique (escalade)"],type:"checkbox"},{name:"escalate",label:["Minutes overdue before escalation","Minutes avant escalade"],type:"number"},
   {name:"second",label:["A second nurse must verify","Vérification par un second infirmier"],type:"checkbox"},{name:"policy",label:["Hospital policy document","Document de politique"],required:true}],
  why:["ward task rules are not yet stored in the facility settings service.","les règles de tâches ne sont pas encore enregistrées dans le service des paramètres."],
  // Written as a nursing task rule, the only rules a task reads. It applies once it is activated (Ward settings › Task rules, or Nursing).
  save:async(v,commandId,l)=>{
   const code=ruleCode(v.code??"");const minutes=Number(v.minutes);const critical=v.critical==="1";
   const esc=v.escalate?Number(v.escalate):null;
   if(!/^[A-Z][A-Z0-9_]{1,39}$/.test(code))return tr(l,["Write the kind of task in words, starting with a letter (40 letters at most).","Écrivez le type de tâche en mots, en commençant par une lettre (40 lettres au plus)."]);
   if(!Number.isInteger(minutes)||minutes<1||minutes>10080||(esc!==null&&(!Number.isInteger(esc)||esc<1||esc>10080)))return tr(l,["Minutes must be whole numbers from 1 to 10080.","Les minutes vont de 1 à 10080."]);
   if(critical&&esc===null)return tr(l,["A critical task needs the minutes before escalation.","Une tâche critique demande les minutes avant alerte."]);
   // The hospital's own code system, as its other rules name it.
   const list=await nursingCall("GET","policies");
   const known=list.ok?((list.data.policies??[]) as {categorySystem?:string;status?:string}[]).find(p=>p.status==="ACTIVE"&&p.categorySystem)?.categorySystem:undefined;
   const r=await nursingCall("POST","policies",{commandId,categorySystem:known??"urn:hospital:nursing-task-category",categoryCode:code,graceSeconds:minutes*60,critical,requiresVerification:v.second==="1",sourceRef:(v.policy??"").trim(),...(critical?{escalateAfterSeconds:(esc as number)*60}:{})});
   if(r.ok){if(typeof window!=="undefined")window.dispatchEvent(new Event("nursing-task-rules-changed"));return null;}
   if(r.status===409)return tr(l,["A rule for this kind of task is already waiting for a decision.","Une règle pour ce type de tâche attend déjà une décision."]);
   return r.status===401||r.status===403?tr(l,["Your job may not propose a rule.","Votre poste ne permet pas de proposer une règle."]):mayBeSaved({status:r.status,code:r.error})?answerLostText(l):tr(l,["Not sent; try again.","Non envoyée ; réessayez."]);
  }},
} satisfies Record<string,Spec>;
export type WardDialogKey=keyof typeof WARD_DIALOGS;

/** A drawn button that opens one of the forms above, with its Not connected notice. */
export function WardFormButton({k,l,ctx}:{k:WardDialogKey;l:L;ctx?:WardCtx}){
 const [open,setOpen]=useState(false);const s:Spec=WARD_DIALOGS[k];const I=s.icon;
 const [cmd,setCmd]=useState("");
 const asksWard=s.fields.some(f=>f.options===WARDS),[wards,setWards]=useState<Ward[]>([]),[noWards,setNoWards]=useState(false);
 useEffect(()=>{if(!open||!asksWard)return;let live=true;setNoWards(false);
  void bff<{wards?:{wardId:string;name?:string;ward?:string}[]}>("beds","GET","occupancy").then(r=>{if(!live)return;const list=r.ok&&Array.isArray(r.data?.wards)?r.data.wards.map(w=>({wardId:w.wardId.toLowerCase(),name:w.name||w.ward||"—"})):[];setWards(list);setNoWards(!list.length);});
  return()=>{live=false;};},[open,asksWard]);
 /** The lists the form chooses from (doctors, tests, stock items), read together when it opens; null while they are read. */
 const lists=s.fields.map(f=>f.options).filter((x):x is [string,Bi][]=>x===DOCTORS||x===TESTS||x===ITEMS);
 const [choices,setChoices]=useState<Choices|null>(null),[patient,setPatient]=useState("");
 const asksList=lists[0];
 useEffect(()=>{if(!open||!asksList)return;let live=true;setChoices(null);void readChoices(asksList).then(c=>{if(live)setChoices(c);});return()=>{live=false;};},[open,asksList]);
 // The fields come when their lists are read. Fields shown before that were made anew by the arriving list, and what was already typed was lost.
 const waiting=Boolean(asksList)&&!choices||asksWard&&!wards.length&&!noWards;
 const intro=waiting?tr(l,["Reading the lists…","Lecture des listes…"]):noWards?tr(l,["The list of wards could not be read. Close and open again.","La liste des services n’a pas pu être lue. Fermez et rouvrez."]):choices?.why?tr(l,choices.why):s.intro?tr(l,s.intro):undefined;
 return <>
  <button type="button" className={s.primary?"button-primary b":"button-secondary b"} aria-haspopup="dialog" data-ward-form={k} onClick={()=>{setCmd(crypto.randomUUID());setPatient("");setOpen(true);}}><I aria-hidden="true"/>{tr(l,s.button)}</button>
  {/* The ward is chosen already when it is the only one, or the one this device worked on last; it can be changed. */}
  {open&&<FormDialog key={(wards.length?"wards":"first")+(choices?"-lists":"")} title={tr(l,s.title)} ok={tr(l,s.ok)} close={tr(l,["Close","Fermer"])} lang={l} intro={intro} notConnected={s.save?undefined:tr(l,s.why)} onClose={()=>setOpen(false)}
   notice={s.patient&&!waiting?<PatientCombobox id={"ward-"+k+"-patient"} value={patient} onChange={setPatient} lang={l} label={tr(l,["Patient *","Patient *"])}/>:undefined}
   onSubmit={s.save?async v=>{if(waiting)return tr(l,["The lists are still being read.","Les listes sont encore en cours de lecture."]);if(s.patient&&!patient)return tr(l,["Choose the patient first.","Choisissez d’abord le patient."]);const e=await s.save!({...v,patientId:patient.toLowerCase()},cmd,l,ctx,wards);if(e===null)setOpen(false);return e;}:undefined}
   fields={(waiting?[]:s.fields).map(f=>({value:f.options===UNITS&&choices?.units?.length===1?choices.units[0][0]:f.options===WARDS?(wards.find(w=>w.wardId===readSavedWard())??(wards.length===1?wards[0]:undefined))?.wardId:undefined,name:f.name,label:tr(l,f.label),type:f.type,required:f.required,keep:f.keep,options:f.options===WARDS?wards.map(w=>[w.wardId,w.name] as [string,string]):f.options===UNITS?choices?.units??[]:f.options&&lists.includes(f.options)?choices?.options??[]:f.options?.map(([v,b])=>[v,tr(l,b)] as [string,string])}))}/>}
 </>;
}

/** Ward settings › Retire: the drawn confirmation (Close, Retire). */
export function RetireRuleButton({l,rule,onDone}:{l:L;rule?:{ruleId:string;version:number};onDone?:()=>void}){
 const [open,setOpen]=useState(false);const [cmd,setCmd]=useState("");const [busy,setBusy]=useState(false);const [err,setErr]=useState<string|null>(null);
 const retire=async()=>{if(!rule)return;setBusy(true);setErr(null);
  const r=await bff("beds","POST","ward-task-rules/"+rule.ruleId+"/retire",{body:{commandId:cmd,version:rule.version,reason:tr(l,["Retired from the ward settings","Retirée depuis les paramètres du service"])}});
  setBusy(false);if(r.ok){setOpen(false);onDone?.();return;}
  setErr(r.status===403||r.status===401?tr(l,["Only an administrator may retire a rule.","Seul un administrateur peut retirer une règle."]):r.status===409?tr(l,["The rule changed meanwhile; reload the page.","La règle a changé ; rechargez la page."]):tr(l,["Not retired; try again.","Non retirée ; réessayez."]));};
 return <>
  <button type="button" className="button-secondary b" aria-haspopup="dialog" onClick={()=>{setCmd(crypto.randomUUID());setErr(null);setOpen(true);}}><Archive aria-hidden="true"/>{tr(l,["Retire","Retirer"])}</button>
  {open&&<ConfirmSheet title={tr(l,["Retire the rule","Retirer la règle"])} body={tr(l,["The rule stops applying to new tasks. Tasks already open keep it.","La règle ne s’applique plus aux nouvelles tâches. Les tâches ouvertes la gardent."])}
   ok={tr(l,["Retire","Retirer"])} close={tr(l,["Close","Fermer"])} onOk={()=>void retire()} onClose={()=>setOpen(false)} busy={busy}
   off={err??(rule?undefined:tr(l,["Choose an active rule in the Task rules list to retire it.","Choisissez une règle active dans la liste des règles de tâches."]))}/>}
 </>;
}

/** Print list: the drawn paper (hospital letterhead, list columns). Rows come only from the page's service reads; without them the paper says so. */
export function PrintListButton({l,title,cols,rows,source}:{l:L;title:Bi;cols:Bi[];rows?:string[][];source?:"inpatients"}){
 const [open,setOpen]=useState(false);
 const [live,setLive]=useState<{bed:string;patientId:string;news2:number|null;status:string}[]|"failed"|null>(null);
 const who=usePatientIdentities(Array.isArray(live)?live.map(x=>x.patientId):[]);
 /** "inpatients": the beds holding a patient on every ward the bed service lets this user read (M04 occupancy and board reads). */
 const load=async()=>{
  const occ=await bff<{wards?:{wardId:string;name:string}[]}>("beds","GET","occupancy");
  if(!occ.ok||!Array.isArray(occ.data?.wards)){setLive("failed");return;}
  const out:{bed:string;patientId:string;news2:number|null;status:string}[]=[];
  const wards=occ.data.wards.slice(0,50),boards=await readBoards(wards.map(w=>w.wardId.toLowerCase()),id=>bff<{beds?:{bed:string;status:string;patientId?:string|null;lastNews2?:number|null}[]}>("beds","GET","board/"+id));
  for(const [i,w] of wards.entries()){
   const beds=boards[i];if(!beds){setLive("failed");return;}
   for(const x of beds)if(x.patientId&&uuid.test(x.patientId))out.push({bed:w.name+" · "+x.bed,patientId:x.patientId.toLowerCase(),news2:x.lastNews2??null,status:x.status});
  }
  setLive(out);
 };
 const shown=rows??(Array.isArray(live)?live.map(x=>[x.bed,patientLabel(who[x.patientId],l),x.news2!=null?"NEWS2 "+x.news2:"—",/* A state is printed in words, never as its code. */stateLabel(x.status,l)]):[]);
 const warning=rows?undefined:source!=="inpatients"?tr(l,["Not connected: this list is printed from its page.","Non connecté : cette liste s’imprime depuis sa page."])
  :live==="failed"?tr(l,["The ward boards could not be read for your role.","Les tableaux des services n’ont pas pu être lus pour votre rôle."]):live===null?tr(l,["Loading…","Chargement…"]):undefined;
 return <>
  <button type="button" className="button-secondary b" aria-haspopup="dialog" onClick={()=>{setOpen(true);if(source==="inpatients"&&!rows){setLive(null);void load();}}}><Printer aria-hidden="true"/>{tr(l,["Print list","Imprimer la liste"])}</button>
  <DualPreview lang={l} onClose={()=>setOpen(false)} content={open?{title:tr(l,title),table:{columns:cols.map(c=>tr(l,c)),rows:shown},warning}:null}/>
 </>;
}
