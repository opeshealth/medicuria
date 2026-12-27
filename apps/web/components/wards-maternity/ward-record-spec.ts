/**
 * The inpatient record and ward-settings items of 14-wards-maternity.html as data (tabs, tables, buttons, forms, printed documents),
 * English and French from the drawing's own pairs. One renderer (InpatientRecord.tsx / WardSettings.tsx) draws them all.
 */
import {Activity,ArrowLeftRight,CircleArrowUp,ClipboardPlus,DoorOpen,FileText,Folder,Footprints,History,LayoutDashboard,NotebookPen,Paperclip,Pencil,Pill,Plus,Printer,RefreshCw,Check,X,Droplet,HeartPulse,ClipboardCheck,Undo2,type LucideIcon} from "lucide-react";
import type {FieldSpec,L} from "../drawn-work/DrawnKit";
import {w14} from "../drawn-work/words14";

export type Bi=[string,string];
/** English key; the French lives in words14.ts (FR14). */
export const tr=(l:L,b:Bi)=>{const v=w14(l,b[0]);return l==="fr"&&v===b[0]?b[1]:v;};
type F={name:string;label:Bi;type?:FieldSpec["type"];required?:boolean;options?:Bi[];min?:number;max?:number;/** The most characters the service keeps; a longer text is refused, never cut. */keep?:number};
export type RecordForm={key:string;title:Bi;ok?:Bi;note?:Bi;fields:F[]};
export type RecordCard={title:Bi;cols?:Bi[];kv?:Bi[];empty:Bi;actions?:{form:string;label:Bi;icon:LucideIcon;primary?:boolean}[];docs?:{key:string;label:Bi}[]};
export type RecordTab={key:string;label:Bi;icon:LucideIcon;cards:RecordCard[];why:Bi};

const YES:Bi=["Save","Enregistrer"];
const opts=(xs:Bi[])=>xs;
export const RECORD_FORMS:Record<string,RecordForm>={
 care:{key:"care",title:["Precautions and diet","Précautions et régime"],note:["The kitchen sees the diet written here as a request. What is served still needs a diet order.","La cuisine voit le régime écrit ici comme une demande. Le repas servi demande toujours une prescription de régime."],fields:[
  {name:"precaution",label:["Precautions","Précautions"],type:"select",required:true,options:opts([["None","Aucune"],["Contact","Contact"],["Droplet","Gouttelettes"],["Airborne","Aérienne"]])},
  {name:"diet",label:["Diet","Régime"],keep:200},
  {name:"code",label:["Resuscitation status","Statut"],type:"select",required:true,options:opts([["Full treatment","Traitement complet"],["Limited treatment (doctor’s order)","Traitement limité (prescription médicale)"]])},
  {name:"allergy",label:["Allergies","Allergies"],keep:300}]},
 escalate:{key:"escalate",title:["Escalate","Alerter"],fields:[{name:"why",label:["What worries you","Inquiétude"],type:"textarea",required:true,keep:2000}]},
 vitals:{key:"vitals",title:["Observations","Constantes"],fields:[
  {name:"bp",label:["Blood pressure","Tension"],required:true},{name:"hr",label:["Pulse","Pouls"],type:"number",required:true,min:0,max:300},
  {name:"rr",label:["Breathing rate","Fréquence resp."],type:"number",required:true,min:0,max:80},{name:"temp",label:["Temperature","Température"],type:"number",required:true,min:25,max:45},
  {name:"spo2",label:["SpO2 %","SpO2 %"],type:"number",required:true,min:0,max:100},
  // Asked here, never supposed: a saturation in room air and one on oxygen are two different readings.
  {name:"air",label:["SpO2 measured","SpO2 mesurée"],type:"select",required:true,options:opts([["In room air","À l’air ambiant"],["On oxygen","Sous oxygène"]])},
  {name:"day",label:["Copied from paper: date measured","Recopié du papier : date de la mesure"],type:"date"},{name:"time",label:["Copied from paper: time measured","Recopié du papier : heure de la mesure"],type:"time"},
  {name:"sheet",label:["Copied from paper: sheet number","Recopié du papier : numéro de la feuille"]}]},
 prescribe:{key:"prescribe",title:["Prescribe","Prescrire"],fields:[
  {name:"seen",label:["I have checked the allergy","Allergie vérifiée"],type:"checkbox"},{name:"name",label:["Medicine","Médicament"],required:true},
  {name:"dose",label:["Dose and route","Dose et voie"],required:true},{name:"freq",label:["How often","Fréquence"],required:true}]},
 give:{key:"give",title:["Record a dose","Noter une dose"],fields:[
  {name:"what",label:["Result","Résultat"],type:"select",required:true,options:opts([["Given","Administré"],["Refused by patient","Refusé par le patient"],["Not available","Non disponible"],["Held by doctor","Suspendu par le médecin"]])},
  {name:"rights",label:["Right patient, medicine, dose, route and time checked","Cinq vérifications faites"],type:"checkbox"},{name:"note",label:["Note or reason","Note ou motif"],type:"textarea"}]},
 stop:{key:"stop",title:["Stop the medicine","Arrêter"],fields:[{name:"why",label:["Reason","Motif"],type:"textarea",required:true}]},
 plan:{key:"plan",title:["Care plan","Plan de soins"],fields:[
  {name:"need",label:["Need","Besoin"],required:true},{name:"goal",label:["Goal","Objectif"],required:true},
  {name:"actions",label:["Actions and how often","Actions"],type:"textarea",required:true},{name:"review",label:["Review date","Revue"],type:"date",required:true}]},
 planreview:{key:"planreview",title:["Review the goal","Revoir l’objectif"],fields:[
  {name:"v",label:["Progress","Progrès"],type:"select",required:true,options:opts([["Goal met","Objectif atteint"],["Continue","Continuer"],["Change the plan","Changer le plan"]])},{name:"n",label:["Note","Note"],type:"textarea",required:true,keep:480}]},
 tasknew:{key:"tasknew",title:["New task","Nouvelle tâche"],fields:[{name:"text",label:["Task","Tâche"],required:true},{name:"due",label:["Due","Heure"],type:"time",required:true}]},
 taskdone:{key:"taskdone",title:["Task result","Résultat"],fields:[
  {name:"v",label:["Outcome","Issue"],type:"select",required:true,options:opts([["Done","Fait"],["Not done","Non fait"]])},{name:"n",label:["Result or reason","Résultat ou motif"],type:"textarea",required:true}]},
 note:{key:"note",title:["Note","Note"],fields:[{name:"n",label:["Findings and plan","Constat et conduite"],type:"textarea",required:true,keep:1000}]},
 fluid:{key:"fluid",title:["Fluid","Entrée ou sortie de liquide"],note:["For an infusion, write it once it has ended, with both times.","Pour une perfusion, notez-la une fois terminée, avec les deux heures."],fields:[
  {name:"dir",label:["Way","Sens"],type:"select",required:true,options:opts([["In","Entrée"],["Out","Sortie"]])},{name:"what",label:["What","Nature"],required:true},
  {name:"ml",label:["mL","mL"],type:"number",required:true,min:1,max:5000},
  {name:"start",label:["Infusion started at","Début de la perfusion"],type:"time"},{name:"end",label:["Infusion ended at","Fin de la perfusion"],type:"time"}]},
 transfer:{key:"transfer",title:["Request a transfer","Demander un transfert"],ok:["Send","Envoyer"],fields:[
  {name:"ward",label:["To ward","Vers le service"],type:"select",required:true},{name:"bed",label:["To bed","Vers le lit"],required:true},{name:"note",label:["Handover: condition, risks, what is pending","Transmission"],type:"textarea",required:true,keep:1000}]},
 dcplan:{key:"dcplan",title:["Plan the discharge","Préparer la sortie"],fields:[
  {name:"when",label:["Date","Date"],type:"date",required:true},
  {name:"type",label:["Going to","Destination"],type:"select",required:true,options:opts([["Home","Domicile"],["Other hospital","Autre hôpital"],["Family care","Famille"]])},
  {name:"summary",label:["Summary of stay","Résumé"],type:"textarea",required:true,keep:3000},{name:"meds",label:["Medicines to take home","Médicaments"],type:"textarea",required:true,keep:2000},
  {name:"followup",label:["Follow-up","Suivi"],required:true,keep:800},{name:"pending",label:["Results still awaited (or None)","Résultats attendus"],required:true,keep:1000}]},
 dcok:{key:"dcok",title:["Authorise discharge","Autoriser la sortie"],ok:["Authorise","Autoriser"],fields:[{name:"seen",label:["Someone will follow the awaited results","Les résultats seront suivis"],type:"checkbox"},
  // The bed of an unpaid patient waits for the cashier; the ward goes on only for these three grounds, with a reason that is kept.
  {name:"nopay",label:["Without the cashier","Sans la caisse"],type:"select",options:opts([["No, normal discharge","Non, sortie normale"],["Urgent transfer","Transfert urgent"],["Night, cashier closed","Nuit, caisse fermée"],["Billing is not answering","La facturation ne répond pas"]])},
  {name:"nopaywhy",label:["Reason to go on without the cashier","Motif pour continuer sans la caisse"],keep:500}]},
 dcback:{key:"dcback",title:["Send back","Renvoyer"],fields:[{name:"why",label:["What is missing","Manque"],type:"textarea",required:true,keep:800}]},
 ama:{key:"ama",title:["Left against advice","Sortie contre avis"],fields:[{name:"risks",label:["Risks explained","Risques expliqués"],type:"textarea",required:true,keep:500}]},
 // V1240: the patient left without telling anyone, and the patient sent on to another hospital. Both free the bed without the cashier or end the stay; what is owed stays on the account.
 gone:{key:"gone",title:["Left without telling anyone","Parti sans prévenir"],note:["Look for the patient first. The bed is freed when this is confirmed; what is owed stays on the account.","Cherchez d’abord le patient. Le lit est libéré à la confirmation ; le montant dû reste sur le compte."],fields:[
  {name:"seenDate",label:["Last seen, date","Vu pour la dernière fois, date"],type:"date",required:true},{name:"seenTime",label:["Last seen, time","Vu pour la dernière fois, heure"],type:"time",required:true},
  {name:"told",label:["Who was told","Qui a été prévenu"],required:true,keep:200},{name:"why",label:["What happened","Ce qui s’est passé"],type:"textarea",required:true,keep:500}]},
 sentout:{key:"sentout",title:["Sent to another hospital","Transféré vers un autre hôpital"],fields:[
  {name:"to",label:["Hospital or referral number","Hôpital ou numéro de référence"],required:true,keep:200},{name:"why",label:["Reason","Motif"],type:"textarea",required:true,keep:500}]},
 dcundo:{key:"dcundo",title:["Cancel the discharge","Annuler la sortie"],ok:["Cancel the discharge","Annuler la sortie"],note:["The patient stays in the bed and care goes on. Medicines that were stopped must be prescribed again.","Le patient garde son lit et les soins continuent. Les médicaments arrêtés doivent être prescrits à nouveau."],fields:[
  {name:"why",label:["Reason","Motif"],type:"textarea",required:true,keep:500}]},
 death:{key:"death",title:["Record a death","Noter un décès"],fields:[{name:"time",label:["Time of death","Heure"],type:"time",required:true},{name:"cause",label:["Cause as certified by the doctor","Cause certifiée"],type:"textarea",required:true,keep:480},
  // What the doctor's signed confirmation (V518) needs before the deaths register and the mortuary can see this death.
  {name:"identity",label:["I have confirmed the patient’s identity","J’ai confirmé l’identité du patient"],type:"checkbox"},
  {name:"examined",label:["I have examined the patient","J’ai examiné le patient"],type:"checkbox"},
  {name:"nosigns",label:["There are no signs of life","Il n’y a aucun signe de vie"],type:"checkbox"},
  {name:"manner",label:["Manner of death","Nature du décès"],type:"select",required:true,options:opts([["Natural","Naturelle"],["Accident","Accident"],["Violence","Violence"],["Unknown","Inconnue"]])},
  {name:"witness",label:["Witness present","Témoin présent"],required:true,keep:160},
  {name:"family",label:["The family has been told","La famille a été informée"],type:"checkbox"},
  {name:"mortuary",label:["Body sent to the mortuary","Corps transféré à la morgue"],type:"checkbox"}]},
 // Drawing 3-nurse (3-F003/3-F004, addon 3-death.js): a nurse does not confirm a death; she reports it to the doctor on duty with what she saw.
 deathReport:{key:"deathReport",title:["Report a death to the doctor","Signaler un décès au médecin"],ok:["Call the doctor","Appeler le médecin"],note:["Only a doctor can confirm a death. This calls the doctor on duty and keeps your observations.","Seul un médecin peut constater un décès. Ceci appelle le médecin de garde et conserve vos observations."],fields:[
  {name:"t",label:["Time found","Heure de la constatation"],type:"time",required:true},{name:"o",label:["What you saw","Ce que vous avez observé"],type:"textarea",required:true},
  {name:"w",label:["Colleague present","Collègue présent"],required:true}]},
 taccept:{key:"taccept",title:["Accept the patient","Accepter"],ok:["Accept","Accepter"],note:["The receiving person accepts; the person who asked for the transfer cannot.","Le receveur accepte ; celui qui a demandé le transfert ne le peut pas."],fields:[]},
 attach:{key:"attach",title:["Attach file","Joindre"],ok:["Attach","Joindre"],fields:[{name:"file",label:["File","Fichier"],type:"file",required:true}]},
};
export function recordForm(k:string,l:L){
 const f=RECORD_FORMS[k];
 return {title:tr(l,f.title),ok:tr(l,f.ok??YES),intro:f.note?tr(l,f.note):undefined,fields:f.fields.map(x=>({name:x.name,label:tr(l,x.label),type:x.type,required:x.required,min:x.min,max:x.max,keep:x.keep,options:x.options?.map(o=>[o[0],tr(l,o)] as [string,string])})) as FieldSpec[]};
}

const NO_STAY:Bi=["no inpatient-stay service returns this record yet.","aucun service de séjour ne renvoie encore ce dossier."];
export const RECORD_TABS:RecordTab[]=[
 {key:"summary",label:["Summary","Résumé"],icon:LayoutDashboard,why:NO_STAY,cards:[
  {title:["Next action","Action suivante"],empty:["Nothing to do now.","Rien à faire."],actions:[
   {form:"escalate",label:["Escalate","Alerter"],icon:CircleArrowUp},{form:"death",label:["Report a death","Signaler un décès"],icon:FileText},{form:"deathReport",label:["Report a death to the doctor","Signaler un décès au médecin"],icon:FileText},{form:"ama",label:["Left against advice","Sortie contre avis"],icon:Footprints},{form:"gone",label:["Left without telling anyone","Parti sans prévenir"],icon:Footprints},{form:"sentout",label:["Sent to another hospital","Transféré vers un autre hôpital"],icon:ArrowLeftRight}]},
  {title:["Admission","Admission"],kv:[["Reason","Motif"],["Doctor","Médecin"],["Nurse","Infirmier ou infirmière"],["Ward and bed","Service et lit"],["Since","Depuis"],["Precautions","Précautions"],["Diet","Régime"],["Resuscitation status","Statut de réanimation"]],empty:["—","—"],
   actions:[{form:"care",label:["Change precautions and diet","Modifier"],icon:Pencil}]}]},
 {key:"vitals",label:["Observations","Constantes"],icon:Activity,why:["no observation service for the ward record yet.","aucun service de constantes pour le dossier du service."],cards:[
  {title:["Observations","Constantes"],cols:[["Time","Heure"],["Pressure","Tension"],["Pulse","Pouls"],["Breathing","FR"],["°C","°C"],["SpO2","SpO2"],["By","Par"]],empty:["None recorded.","Aucune."],actions:[{form:"vitals",label:["Record observations","Saisir"],icon:HeartPulse,primary:true}]},
  {title:["Temperature","Température"],empty:["None recorded.","Aucune."]}]},
 {key:"meds",label:["Medicines","Médicaments"],icon:Pill,why:["the ward record does not read prescriptions yet.","le dossier du service ne lit pas encore les prescriptions."],cards:[
  {title:["Medicines","Médicaments"],cols:[["Medicine","Médicament"],["Dose","Dose"],["How often","Fréquence"],["Given","Administré"],["",""]],empty:["No prescription.","Aucune prescription."],
   actions:[{form:"prescribe",label:["Prescribe","Prescrire"],icon:Plus,primary:true},{form:"give",label:["Give","Administrer"],icon:Check},{form:"stop",label:["Stop","Arrêter"],icon:X}]}]},
 {key:"plan",label:["Care plan and tasks","Plan de soins"],icon:ClipboardPlus,why:["open this record from a ward list so the stay is known.","ouvrez ce dossier depuis une liste du service pour connaître le séjour."],cards:[
  {title:["Care plan","Plan de soins"],cols:[["Need","Besoin"],["Goal","Objectif"],["Actions","Actions"],["Review","Date de revue"],["",""]],empty:["No care plan.","Aucun plan."],
   actions:[{form:"plan",label:["Add to the plan","Ajouter"],icon:Plus,primary:true},{form:"planreview",label:["Review","Revoir"],icon:RefreshCw}]},
  {title:["Tasks","Tâches"],cols:[["Task","Tâche"],["Due","Heure"],["Result","Résultat"],["",""]],empty:["No task.","Aucune tâche."],
   actions:[{form:"tasknew",label:["New task","Nouvelle tâche"],icon:Plus},{form:"taskdone",label:["Record","Noter"],icon:Check}]}]},
 {key:"notes",label:["Rounds and notes","Visites et notes"],icon:NotebookPen,why:["open this record from a ward list so the stay and its bed are known.","ouvrez ce dossier depuis une liste du service pour connaître le séjour et son lit."],cards:[
  {title:["Ward rounds and notes","Visites et notes"],empty:["No note.","Aucune note."],actions:[{form:"note",label:["Record the round","Noter la visite"],icon:NotebookPen,primary:true}]}]},
 {key:"fluids",label:["Fluids","Bilan hydrique"],icon:Droplet,why:["open this record from a ward list so the stay is known.","ouvrez ce dossier depuis une liste du service pour connaître le séjour."],cards:[
  {title:["Fluid balance","Bilan hydrique"],kv:[["In (mL)","Entrées"],["Out (mL)","Sorties"],["Balance","Bilan"]],cols:[["Time","Heure"],["Way","Sens"],["What","Nature"],["mL","mL"]],empty:["None recorded.","Aucune."],
   actions:[{form:"fluid",label:["Add fluid","Ajouter"],icon:Plus,primary:true}]}]},
 {key:"move",label:["Transfer","Transfert"],icon:ArrowLeftRight,why:["the transfer state could not be read for your role.","l’état du transfert n’a pas pu être lu pour votre rôle."],cards:[
  {title:["Transfer","Transfert"],kv:[["To","Vers"],["Handover note","Transmission"],["Sent by","Par"],["Accepted by","Accepté par"]],empty:["No transfer.","Aucun transfert."],
   actions:[{form:"transfer",label:["Request a transfer","Demander un transfert"],icon:ArrowLeftRight,primary:true},{form:"taccept",label:["Accept the patient","Accepter"],icon:Check}]}]},
 {key:"dc",label:["Discharge","Sortie"],icon:DoorOpen,why:["no discharge-plan service with two-person authorisation exists yet.","aucun service de plan de sortie avec autorisation à deux n’existe encore."],cards:[
  {title:["Discharge plan","Plan de sortie"],kv:[["Date","Date"],["Going to","Destination"],["Summary","Résumé"],["Medicines","Médicaments"],["Follow-up","Suivi"],["Results still awaited","Résultats attendus"],["Prepared by","Préparé par"],["Authorised by","Autorisé par"]],empty:["Not planned.","Non planifiée."],
   actions:[{form:"dcplan",label:["Plan the discharge","Préparer la sortie"],icon:ClipboardCheck,primary:true},{form:"dcok",label:["Authorise discharge","Autoriser la sortie"],icon:Check},{form:"dcback",label:["Send back","Renvoyer"],icon:RefreshCw},{form:"dcundo",label:["Cancel the discharge","Annuler la sortie"],icon:Undo2}]}]},
 {key:"docs",label:["Documents","Documents"],icon:Folder,why:["the record has no data to print and no file store yet.","le dossier n’a pas encore de données à imprimer ni de stockage de fichiers."],cards:[
  {title:["Print for this patient","Imprimer"],empty:["Nothing to print yet.","Rien à imprimer."],docs:[
   {key:"band",label:["Wristband","Bracelet"]},{key:"admit",label:["Admission sheet","Feuille d’admission"]},{key:"chart",label:["Observation chart","Feuille de constantes"]},{key:"mar",label:["Medicine chart","Feuille de traitement"]},
   {key:"careplan",label:["Care plan","Plan de soins"]},{key:"transfer",label:["Transfer form","Fiche de transfert"]},{key:"dc",label:["Discharge summary","Résumé de sortie"]},{key:"ama",label:["Against-advice form","Décharge"]},{key:"death",label:["Death record","Constat de décès"]}]},
  {title:["Attached files","Pièces jointes"],cols:[["File","Fichier"],["By","Par"]],empty:["No file.","Aucun."],actions:[{form:"attach",label:["Attach file","Joindre"],icon:Paperclip}]}]},
 {key:"history",label:["History","Historique"],icon:History,why:["the stay history could not be read for your role, or the patient holds no bed.","l’historique du séjour n’a pas pu être lu pour votre rôle, ou le patient n’occupe aucun lit."],cards:[{title:["History","Historique"],empty:["No entry.","Aucune entrée."]}]},
];
export const PRINT_ICON=Printer;
/** The tab each form belongs to: a form opened from the top of the record, or from a list, shows its own tab behind it. */
export const tabOfForm=(form:string):string|undefined=>RECORD_TABS.find(x=>x.cards.some(c=>c.actions?.some(a=>a.form===form)))?.key;
/** The daily actions of a stay, one press away on every tab. The tab that already shows one of them does not show it twice. */
export const MAIN_ACTIONS:{form:string;label:Bi;icon:LucideIcon;primary?:boolean}[]=[
 {form:"vitals",label:["Vital signs","Signes vitaux"],icon:HeartPulse,primary:true},{form:"give",label:["Give a dose","Donner une dose"],icon:Pill},
 {form:"note",label:["Write a note","Écrire une note"],icon:NotebookPen},{form:"transfer",label:["Request a transfer","Demander un transfert"],icon:ArrowLeftRight},
 {form:"dcplan",label:["Plan the discharge","Préparer la sortie"],icon:DoorOpen}];
/** Forms that only led to another page, where everything was asked again: their button opens that page for this patient at once. */
export const GOES_STRAIGHT=["give","prescribe","stop"];

/** Ward settings sections as drawn (setupPage 'wards'). Values come from facility settings once connected. */
export type SettingRow={k:string;label:Bi;type:"number"|"toggle"|"chips"|"lock"|"panel";unit?:string;help?:Bi};
export const WARD_SETTINGS:{id:string;name:Bi;desc?:Bi;rows:SettingRow[]}[]=[
 {id:"rounds",name:["Rounds and observations","Tournées et constantes"],desc:["How often patients are seen.","Fréquence de surveillance."],rows:[
  {k:"round",type:"number",unit:"h",label:["Hours between nursing rounds","Heures entre les tournées"],help:["Used to mark a round as late.","Sert à signaler un retard."]},
  {k:"late",type:"number",unit:"min",label:["A task is late after","Retard d’une tâche après"]}]},
 {id:"warn",name:["Warning limits","Seuils d’alerte"],desc:["Set by the hospital’s clinicians.","Fixés par les cliniciens de l’hôpital."],rows:[
  {k:"temp",type:"number",unit:"°C",label:["Fever from","Fièvre à partir de"]},{k:"spo2",type:"number",unit:"%",label:["Low oxygen below","Oxygène bas sous"]},
  {k:"hrlo",type:"number",unit:"/min",label:["Slow pulse below","Pouls lent sous"]},{k:"hrhi",type:"number",unit:"/min",label:["Fast pulse above","Pouls rapide au-dessus de"]},
  {k:"rr",type:"number",unit:"/min",label:["Fast breathing above","Respiration rapide au-dessus de"]}]},
 {id:"beds",name:["Beds and admissions","Lits et admissions"],rows:[
  {k:"clean",type:"toggle",label:["A bed is cleaned before it is used again","Nettoyage avant réutilisation"],help:["A freed bed shows as To clean.","Le lit libéré est « À nettoyer »."]},
  {k:"iso",type:"toggle",label:["Warn when an infectious patient gets a normal bed","Alerte isolement"]},{k:"wards",type:"chips",label:["Wards","Services"]}]},
 {id:"safety",name:["Safety rules","Règles de sécurité"],desc:["What is always on cannot be switched off.","Ce qui est toujours actif n’est pas désactivable."],rows:[
  {k:"a",type:"lock",label:["Allergy check before a medicine is prescribed","Vérification des allergies"]},
  {k:"b",type:"panel",label:["A discharge is authorised by another person","Sortie autorisée par une autre personne"]},
  {k:"c",type:"lock",label:["One patient per bed","Un patient par lit"]}]},
];
