/** Content of the six public blank hospital forms (DOC-M18-01..06), in English and French.
 * Each form lists only the sections it really needs. Blank paper: no patient data, no inputs, nothing is sent.
 * Field choices and their basis: docs/spec/05-modules/patient-portal.md, "Blank hospital forms". */
import type {M18DocId} from "../../../lib/patient-portal/documents";

export type Tx={en:string;fr:string};
export type Block=
 |{kind:"line";label:Tx;lines?:number;wide?:boolean}
 |{kind:"ticks";label:Tx;options:Tx[]}
 |{kind:"table";caption:Tx;columns:Tx[];rows?:number}
 |{kind:"signature";who:Tx;name?:boolean}
 |{kind:"note";text:Tx};
export type FormSectionData={title:Tx;blocks:Block[];office?:boolean};
export type BlankForm={subtitle:Tx;sections:FormSectionData[]};

const t=(en:string,fr:string):Tx=>({en,fr});
const line=(en:string,fr:string,lines=1,wide=false):Block=>({kind:"line",label:t(en,fr),lines,wide});
const ticks=(en:string,fr:string,options:[string,string][]):Block=>({kind:"ticks",label:t(en,fr),options:options.map(([e,f])=>t(e,f))});
const YES_NO:[string,string][]=[["Yes","Oui"],["No","Non"]];

/** Patient block shared by every form (name, date of birth, hospital number, phone). */
const PATIENT:FormSectionData={title:t("Patient","Patient"),blocks:[
 line("Full name","Nom et prénoms",1,true),line("Date of birth","Date de naissance"),line("Hospital number","Numéro de dossier"),line("Phone","Téléphone")]};
const OFFICE=(extra:Block[]=[]):FormSectionData=>({office:true,title:t("For hospital use","Réservé à l'hôpital"),blocks:[
 line("Received by (name and role)","Reçu par (nom et fonction)"),line("Date received","Date de réception"),
 ticks("Identity document checked","Pièce d'identité vérifiée",YES_NO),...extra]});
const ID_TYPES:[string,string][]=[["National ID card","Carte nationale d'identité"],["Passport","Passeport"],["Residence permit","Carte de séjour"],["Other","Autre"]];

export const BLANK_FORMS:Record<M18DocId,BlankForm>={
 "DOC-M18-01":{subtitle:t("What you receive after a visit. Kept by the patient.","Ce que vous recevez après une consultation. À conserver par le patient."),sections:[
  PATIENT,
  {title:t("Visit","Consultation"),blocks:[line("Date of visit","Date de la consultation"),line("Clinic or department","Service ou consultation"),
   line("Clinician (name and role)","Soignant (nom et fonction)",1,true),line("Reason for the visit","Motif de la consultation",2,true)]},
  {title:t("Findings and diagnosis","Constatations et diagnostic"),blocks:[line("What was found","Ce qui a été constaté",3,true),line("Diagnosis","Diagnostic",2,true)]},
  {title:t("Medicines","Médicaments"),blocks:[{kind:"table",caption:t("Medicines to take","Médicaments à prendre"),rows:5,
   columns:[t("Medicine","Médicament"),t("Dose","Dose"),t("How often","Fréquence"),t("How long","Durée")]}]},
  {title:t("Tests and advice","Examens et conseils"),blocks:[line("Tests ordered","Examens demandés",2,true),line("Advice","Conseils",3,true)]},
  {title:t("Next steps","Suite des soins"),blocks:[line("Follow-up date","Date du prochain rendez-vous"),line("Where","Lieu"),
   line("Who to call with questions (name and phone)","Qui appeler en cas de question (nom et téléphone)",1,true),
   {kind:"note",text:t("Come back at once or go to the emergency department if you feel much worse.","Revenez immédiatement ou allez aux urgences si votre état s'aggrave nettement.")}]}]},

 "DOC-M18-02":{subtitle:t("Ask for a copy of your health records. Hand it in at the records office.","Demande de copie de votre dossier médical. À remettre au service des archives médicales."),sections:[
  {title:t("Person making the request","Demandeur"),blocks:[line("Full name","Nom et prénoms",1,true),line("Date of birth","Date de naissance"),line("Phone","Téléphone"),
   ticks("Identity document","Pièce d'identité",ID_TYPES),line("Document number","Numéro de la pièce")]},
  {title:t("Who you are","Qualité du demandeur"),blocks:[
   ticks("I am","Je suis",[["The patient","Le patient"],["Parent or guardian","Parent ou tuteur"],["Legal representative","Représentant légal"],["Next of kin of a deceased patient","Proche d'un patient décédé"]]),
   line("If not the patient: patient's full name and date of birth","Si vous n'êtes pas le patient : nom et date de naissance du patient",1,true),
   ticks("Proof attached","Justificatif joint",[["Birth certificate","Acte de naissance"],["Court order or guardianship","Décision de justice ou tutelle"],["Signed authorization of the patient","Autorisation signée du patient"],["Death certificate","Acte de décès"],["Other","Autre"]])]},
  {title:t("Records requested","Documents demandés"),blocks:[
   ticks("Tick what you need","Cochez ce dont vous avez besoin",[["Consultation notes","Notes de consultation"],["Laboratory results","Résultats de laboratoire"],["Imaging reports","Comptes rendus d'imagerie"],["Discharge summary","Compte rendu de sortie"],["Operation reports","Comptes rendus opératoires"],["Prescriptions","Ordonnances"],["Vaccination record","Carnet de vaccination"],["Whole record","Dossier complet"],["Other","Autre"]]),
   line("Period: from","Période : du"),line("to","au")]},
  {title:t("Format and reason","Format et motif"),blocks:[
   ticks("Format","Format",[["Read on site","Consultation sur place"],["Paper copy to collect","Copie papier à retirer"],["Electronic copy","Copie électronique"]]),
   line("Email, if electronic","Adresse électronique, si copie électronique",1,true),line("Reason (optional)","Motif (facultatif)",2,true)]},
  {title:t("Signature","Signature"),blocks:[{kind:"signature",who:t("Person making the request","Demandeur")}]},
  OFFICE([line("Date released","Date de remise"),line("Released to","Remis à")])]},

 "DOC-M18-03":{subtitle:t("Allow a family member or caregiver to use the patient portal for you.","Autoriser un proche ou un aidant à utiliser le portail patient pour vous."),sections:[
  PATIENT,
  {title:t("Caregiver","Aidant"),blocks:[line("Full name","Nom et prénoms",1,true),line("Relationship to the patient","Lien avec le patient"),line("Phone","Téléphone"),
   ticks("Identity document","Pièce d'identité",ID_TYPES),line("Document number","Numéro de la pièce")]},
  {title:t("What the caregiver may do","Ce que l'aidant peut faire"),blocks:[
   ticks("Tick each item allowed","Cochez chaque élément autorisé",[["Appointments","Rendez-vous"],["Results","Résultats"],["Messages with the care team","Messages avec l'équipe soignante"],["Documents","Documents"],["Payments","Paiements"]])]},
  {title:t("Period","Durée"),blocks:[line("Start date","Date de début"),line("End date (leave blank for no end date)","Date de fin (laisser vide si sans fin)"),
   {kind:"note",text:t("The patient or legal representative can end this access at any time, in writing at the records office or in the patient portal. It stops on the day it is recorded.","Le patient ou son représentant légal peut mettre fin à cet accès à tout moment, par écrit au service des archives médicales ou dans le portail patient. L'accès cesse le jour de l'enregistrement.")}]},
  {title:t("Signatures","Signatures"),blocks:[
   {kind:"signature",who:t("Patient or legal representative","Patient ou représentant légal"),name:true},
   {kind:"signature",who:t("Caregiver","Aidant"),name:true},
   {kind:"signature",who:t("Witness","Témoin"),name:true}]},
  OFFICE([line("Portal access set up by","Accès au portail configuré par"),line("Date set up","Date de configuration")])]},

 "DOC-M18-04":{subtitle:t("Your appointment. Bring this paper with you.","Votre rendez-vous. Apportez ce document."),sections:[
  PATIENT,
  {title:t("Appointment","Rendez-vous"),blocks:[line("Date","Date"),line("Time","Heure"),line("Clinic or department","Service ou consultation"),line("Doctor","Médecin")]},
  {title:t("Before you come","Avant de venir"),blocks:[
   ticks("Bring","À apporter",[["Hospital card or booklet","Carte ou carnet de l'hôpital"],["Previous results","Anciens résultats"],["All your medicines","Tous vos médicaments"],["Insurance card or payment","Carte d'assurance ou moyen de paiement"]]),
   ticks("Do not eat or drink before the appointment","Être à jeun avant le rendez-vous",YES_NO),line("If yes, from what time","Si oui, à partir de quelle heure"),
   line("Please arrive at","Merci d'arriver à")]},
  {title:t("Cancel or change","Annuler ou modifier"),blocks:[line("Phone","Téléphone"),line("Opening hours","Heures d'ouverture"),
   {kind:"note",text:t("If you cannot come, please call as early as you can so the slot can go to another patient.","Si vous ne pouvez pas venir, appelez le plus tôt possible afin que la place soit donnée à un autre patient.")}]}]},

 "DOC-M18-05":{subtitle:t("Fill in before your visit and bring it with you.","À remplir avant votre consultation et à apporter."),sections:[
  PATIENT,
  {title:t("Current problems","Problèmes actuels"),blocks:[line("What brings you to the hospital, and since when","Ce qui vous amène à l'hôpital, et depuis quand",3,true)]},
  {title:t("Long-term conditions","Maladies chroniques"),blocks:[
   ticks("Tick all that apply","Cochez tout ce qui s'applique",[["High blood pressure","Hypertension artérielle"],["Diabetes","Diabète"],["Asthma","Asthme"],["Sickle cell disease","Drépanocytose"],["HIV","VIH"],["Tuberculosis","Tuberculose"],["Epilepsy","Épilepsie"],["Heart disease","Maladie cardiaque"],["Kidney disease","Maladie rénale"],["Other","Autre"]]),
   line("Other, or details","Autre, ou précisions",1,true)]},
  {title:t("Operations and hospital stays","Opérations et hospitalisations"),blocks:[{kind:"table",caption:t("Operations and hospital stays","Opérations et hospitalisations"),rows:3,
   columns:[t("Year","Année"),t("What and why","Quoi et pourquoi"),t("Hospital","Hôpital")]}]},
  {title:t("Current medicines","Médicaments actuels"),blocks:[{kind:"table",caption:t("Including traditional and over-the-counter medicines","Y compris médicaments traditionnels et sans ordonnance"),rows:4,
   columns:[t("Medicine","Médicament"),t("Dose","Dose"),t("How often","Fréquence")]}]},
  {title:t("Allergies","Allergies"),blocks:[ticks("Do you have allergies","Avez-vous des allergies",[["No","Non"],["Yes","Oui"],["Do not know","Ne sais pas"]]),
   {kind:"table",caption:t("Allergies","Allergies"),rows:3,columns:[t("Type (medicine, food, other)","Type (médicament, aliment, autre)"),t("What","Quoi"),t("Reaction","Réaction")]}]},
  {title:t("Vaccinations","Vaccinations"),blocks:[ticks("Vaccinations up to date","Vaccinations à jour",[["Yes","Oui"],["No","Non"],["Do not know","Ne sais pas"]]),
   line("Recent vaccinations (name and year)","Vaccinations récentes (nom et année)",1,true)]},
  {title:t("Family history","Antécédents familiaux"),blocks:[line("Illnesses in parents, brothers or sisters (for example high blood pressure, diabetes, sickle cell, cancer)","Maladies chez les parents, frères ou sœurs (par exemple hypertension, diabète, drépanocytose, cancer)",2,true)]},
  {title:t("Habits","Habitudes de vie"),blocks:[
   ticks("Tobacco","Tabac",[["Never","Jamais"],["Former","Ancien fumeur"],["Current","Actuel"]]),line("Per day","Par jour"),
   ticks("Alcohol","Alcool",[["Never","Jamais"],["Sometimes","Occasionnel"],["Every day","Quotidien"]]),line("Drinks per week","Verres par semaine")]},
  {title:t("If female","Si vous êtes une femme"),blocks:[ticks("Could you be pregnant","Pourriez-vous être enceinte",[["Yes","Oui"],["No","Non"],["Not sure","Pas sûre"]]),
   line("First day of last period","Premier jour des dernières règles")]},
  {title:t("Signature","Signature"),blocks:[{kind:"signature",who:t("Patient or person filling in this form","Patient ou personne remplissant ce formulaire"),name:true}]}]},

 "DOC-M18-06":{subtitle:t("Record of the health teaching given to the patient or caregiver.","Trace de l'éducation à la santé donnée au patient ou à l'aidant."),sections:[
  PATIENT,
  {title:t("Teaching","Éducation"),blocks:[line("Topic","Sujet",1,true),
   ticks("Taught to","Donnée à",[["Patient","Patient"],["Caregiver","Aidant"],["Both","Les deux"]]),
   ticks("Language","Langue",[["English","Anglais"],["French","Français"],["Other, with interpreter","Autre, avec interprète"]]),
   line("Instructions given","Instructions données",4,true)]},
  {title:t("Warning signs","Signes d'alerte"),blocks:[line("Warning signs explained","Signes d'alerte expliqués",2,true),line("When to come back or go to emergency","Quand revenir ou aller aux urgences",2,true)]},
  {title:t("Understanding","Compréhension"),blocks:[
   ticks("Teach-back done (patient explained it in their own words)","Reformulation faite (le patient a expliqué avec ses mots)",YES_NO),
   line("Questions asked by the patient or caregiver","Questions posées par le patient ou l'aidant",2,true),
   ticks("Understanding confirmed","Compréhension confirmée",[["Yes","Oui"],["Partly, to repeat","En partie, à reprendre"],["No","Non"]]),
   line("Written leaflet given","Fiche écrite remise",1,true)]},
  {title:t("Staff member","Membre du personnel"),blocks:[line("Name","Nom"),line("Role","Fonction"),line("Date","Date"),line("Signature","Signature")]}]}
};
