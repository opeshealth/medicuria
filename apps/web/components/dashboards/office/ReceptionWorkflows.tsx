"use client";
/** Reception forms of 4-reception.html that change a record: appointments, waiting list, correct details, verify identity, consultation points. Each
 * calls the scheduling, registry or triage service, which checks the right and the version. Booking uses a proof that the patient was identified. */
import {SavedNotice,useSavedNotice} from "../../ui/SavedNotice";
import {DateInput} from "../../ui/DateInput";
import {Fragment,useEffect,useRef,useState,type ReactNode} from "react";
import {ArrowLeft,ArrowRight,Check,Clock,GitMerge,Pencil,RotateCcw,Users,X} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import {bff,csrfHeader,evidence,uuid} from "../../../lib/clinical-bff";
import {clientIntents,requestIntent,uuidV4} from "../../../lib/uuid";
import {api as scheduling,serviceName} from "../../../lib/scheduling/client";
import {CLOSURE_REASONS,reasonLabel} from "../../../lib/scheduling/reason-codes";
import {CHANGE_REASONS,EVIDENCE_KINDS,MERGE_DECISION_REASONS,codeLabel,evidenceRef} from "../../../lib/registry/governed-codes";
import {recordNumber,sexShort} from "../../../lib/registry/patient-search";
import {activeCodes,attributeBody,EMPTY_FORM,type AttributeItem,type GovernedCode} from "../../../lib/registry/attributes";
import {POINTS_BASE,STAFF_PATH,request,type Point,type Practitioner} from "../../../lib/consultation/admin";
import {proofBody} from "../../registry/IdentityProofIssue";
import {documentTypes,type ProofSettings} from "../../registry/IdentityProofSettings";
import {doorRefusal,readPlaces,usePointPlace} from "../../consultation/PointDoor";
import {PatientCombobox} from "../../shared-pickers/pickers";
import {showTime,facilityZone} from "../../../lib/facility-profile";
import {facilityDay,facilityClockIn,showLongDate} from "../../../lib/facility-format";
import {dayWindow} from "../../../lib/dashboards/office.mjs";
import {readTwice} from "../../../lib/read-again.mjs";
import {VISIT_LENGTHS,visitPart,visitTimes} from "../../../lib/scheduling/visit-times";
import {markSaved,Field,FormCard,useFieldWrong,Kv,Note,UnsavedScope,call,useReceptionSettings,type ReceptionOption} from "./reception-kit";
import {typeDateInput} from "../../../lib/date-input";
import {phoneProblem} from "../../../lib/consultation/desk-checks.mjs";
import {PhoneInput} from "../../ui/PhoneInput";
import {DOCUMENT_TEXT,STANDARD_DOCUMENT_TYPES,documentRefusal} from "../../../lib/registry/identity-document";

/**
 * The reception drawing's workflow forms (4-reception.html, 13 December 2026), each wired to the service that owns the command:
 * appointments, waiting list and clinic slots (M02), correct details and verify identity (M01), the five-step check-in point (M03 consultation
 * points) and the print preview. The forms are the drawing's form(): navy-bordered card, title, optional note, a grid of fields, Cancel and the main
 * action. A drawn field no service records stays in its place, switched off, and says why to screen readers. Every command carries one key per
 * intent, so a retry after a lost answer never records twice; the server checks rights, versions and the hospital's rules.
 */
type Lang="en"|"fr";
const W={
 en:{cancel:"Cancel",save:"Save",choose:"Choose",notRecorded:"Not recorded by the service yet",need:"Fill in: ",reasonLen:"The reason must be 2 to 500 characters",busy:"Saving…",saved:"Saved",
  stale:"Someone changed this record. The list has been read again.",forbidden:"Your role cannot do this.",askCorrection:"This identity is verified. Ask the records officer or the head of reception to correct it.",unknown:"Not confirmed. Try again: nothing is recorded twice.",
  takenNow:"That time is already taken",overlap:"It overlaps another slot",
  past:"That date has passed",taken:"No open clinic slot of this service starts at that time",timesFailed:"The free times could not be read.",noTimes:"No free time on this day. Choose another day.",timesLoading:"Reading the free times…",timesFirst:"Choose the service and the date first.",retry:"Retry",
  freeCount:"Free times on this day: {n}",bookedDay:"Already booked on this day ({n}):",nextFree:"Next free day: {d}, from {h}",goNext:"Go to that day",
  visitLen:"Length of each visit",visitWhole:"One visit for the whole time",visitMin:"{n} minutes",visitCount:"{n} visits each day, the first at {a} and the last at {b}",visitShort:"The time is shorter than one visit",
  mergeRefused:"The request of {d} to merge with {n} was refused: {r}.",endBefore:"The end date is before the start date",endAfter:"The end must be after the start",
  badPhone:"Write the phone number in digits only, 6 to 15 of them, with or without + in front. Put / between two numbers",patient:"Patient",proof:"Identity checked with",proofs:["Identity document","Hospital card","Guardian","Known patient, date of birth asked"],proofDob:"Date of birth told by the patient",proofOff:"The record has no name and date of birth to ask for",docType:"Type of document",numType:"Type of number",numValue:"Number on the card",relation:"Relationship to the patient",relations:["Mother","Father","Legal guardian","Next of kin"],
  service:"Service",date:"Date",time:"Time",reason:"Reason",book:"Book",newAppt:"New appointment",checkFirst:"Check who the patient is before booking.",
  moveTitle:"Move {n}",newDate:"New date",newTime:"New time",moveReason:"Reason for moving",moveReasons:["Patient asked","Doctor not available","Hospital closed"],
  cancelTitle:"Cancel {n} at {t}",cancelReasons:["Patient asked","Doctor not available","Booked twice"],cancelAppt:"Cancel appointment",
  waitTitle:"Add to the waiting list",priority:"Priority (1 is first)",from:"Wanted from",until:"Wanted until",
  offerTitle:"Offer a time",answerBy:"Patient must answer before",offer:"Offer",answer30:"The answer date must be within 30 days",
  slotTitle:"Publish a clinic slot",slotFrom:"From",slotTo:"To",repeats:"Repeats",repeatList:["Once","Every week","Every weekday"],repeatUntil:"Repeat until",repeatSpan:"Choose an end date within 92 days",noneMade:"No slot was made: every time was past or already taken",publish:"Publish",
  noProof:"The identity check was refused: ",noMatchProof:"What the patient said is not what the record says. Check that this is the right patient.",
  kin:"Next of kin",kinRelation:"Relationship to the patient",kinPhone:"Next of kin phone",town:"Town and quarter",idType:"Identity document",idNumber:"Document number",idIssuer:"Issued by",
  restUnread:"The next of kin, the town and the identity document could not be read, so they cannot be changed now. The other details can.",restReading:"Reading the next of kin, the town and the identity document…",
  oldValueKept:"The new value is saved, but the old one is still on the record. Remove it from the patient record.",noKinType:"This hospital has no contact type for the next of kin yet. The administrator adds it; the other details are saved.",
  correctTitle:"Correct details",english:"English",keptNote:"The old value is kept in the change history.",fullName:"Full name",dob:"Date of birth",sex:"Sex",female:"Female",male:"Male",language:"Language",phone:"Phone",oldPhoneKept:"The new phone is saved, but the old number is still on the record. Remove it from the patient record.",
  correctReasons:["Spelling mistake","Document shown","Patient asked","Typing error"],checked:"I checked this with the patient",tick:"Tick that you checked with the patient",badDob:"Write the date as day/month/year",ageKnown:"Age, when the birth date is not known",badAge:"The age is a whole number of years, 0 to 130",
  verifyTitle:"Verify identity",evidence:"Evidence",evidences:["National ID card","Passport","Birth certificate","Driving licence","Residence permit","Guardian statement"],evNo:"Number on the evidence",verify:"Verify",badEvidence:"Write the number shown on the evidence",otherVerifies:"You registered this patient. Another person must verify the identity.",
  askMerge:"Ask to merge",mergeTitle:"Ask to merge records",mergeInfo:"Merging cannot be undone easily. The record you have open is kept. The records office decides.",send:"Send to records officer",merged:"Merge {a} with {b} requested. The records office decides.",none:"None found.",noChanges:"No changes.",historyFailed:"The change history could not be read.",changedOld:"{o} changed ({r})",changedPhone:"phone {o} changed",verifiedBy:"identity verified by {n} ({e})",ageAbout:"{n} years (estimated)",born:"born",
  steps:["Point","Location","Team","Questions","Review"],fiveSteps:"Five short steps",newPoint:"New check-in point",editPoint:"Edit check-in point",nameEn:"Name in English",nameFr:"Name in French",dept:"Department",
  depts:["Outpatients","Maternal and child health","Surgery","Emergency","Laboratory","Pharmacy"],block:"Block",floor:"Floor",door:"Door number",doorShort:"Door",doctor:"Doctor",nurse:"Assisting nurse",noneOpt:"None",
  noStaffYet:"The staff list is empty. Create the point now and add the doctor later with Edit. The administrator adds staff in Hospital settings, Departments, wards and consultation points.",staffUnread:"The staff list could not be read. You can still create the point and add the doctor later with Edit.",doctorLater:"Added later",
  onDuty:"Only staff on duty today are listed. They see this point's queue.",onDutyAll:"All staff are listed: no duty roster limits today's list. They see this point's queue.",always:"1. What brings you today? (always asked)",pregnant:"Also ask: Are you pregnant?",pregnantQ:"Pregnancy question",yes:"Yes",no:"No",
  back:"Back",continue:"Continue",create:"Create with QR code",saveChanges:"Save changes",changed:"(changed)",nothingChanged:"Nothing has changed",
  qrSame:"The QR code stays the same. Print the poster and door card again.",qrCard:"The QR code stays the same. Print the door card again; the poster is still right.",
  needNames:"Enter both names and choose the department",needPlace:"Choose block and floor, and enter the door",needDoctor:"Choose the doctor",doctorBusy:"{n} is already at {p}. Close that point or choose another doctor.",waitingSee:"{n} waiting patient(s) will see the change on their phones",doorUsed:"Another point already uses that door",
  createdMsg:"{n} created with its own QR code. Print the poster and door card.",savedMsg:"{n} saved. The change is recorded with your name and the time.",
  close:"Close",exported:"Saved as a spreadsheet file"},
 fr:{cancel:"Annuler",save:"Enregistrer",choose:"Choisir",notRecorded:"Pas encore enregistré par le service",need:"À remplir : ",reasonLen:"Le motif doit compter de 2 à 500 caractères",busy:"Enregistrement…",saved:"Enregistré",
  stale:"Quelqu’un a modifié ce dossier. La liste a été relue.",forbidden:"Votre rôle ne permet pas cette action.",askCorrection:"Cette identité est vérifiée. Demandez la correction au responsable des dossiers ou au chef de l’accueil.",unknown:"Non confirmé. Réessayez : rien n’est enregistré deux fois.",
  takenNow:"Cette heure est déjà prise",overlap:"Il chevauche un autre créneau",
  past:"Cette date est passée",taken:"Aucun créneau ouvert de ce service ne commence à cette heure",timesFailed:"Les heures libres n’ont pas pu être lues.",noTimes:"Aucune heure libre ce jour-là. Choisissez un autre jour.",timesLoading:"Lecture des heures libres…",timesFirst:"Choisissez d’abord le service et la date.",retry:"Réessayer",
  freeCount:"Heures libres ce jour-là : {n}",bookedDay:"Déjà réservé ce jour-là ({n}) :",nextFree:"Prochain jour libre : {d}, à partir de {h}",goNext:"Aller à ce jour",
  visitLen:"Durée de chaque visite",visitWhole:"Une seule visite pour toute la durée",visitMin:"{n} minutes",visitCount:"{n} visites par jour, la première à {a} et la dernière à {b}",visitShort:"La durée est plus courte qu’une visite",
  mergeRefused:"La demande du {d} de fusion avec {n} a été refusée : {r}.",endBefore:"La date de fin est avant la date de début",endAfter:"La fin doit être après le début",
  badPhone:"Écrivez le numéro de téléphone en chiffres seulement, de 6 à 15, avec ou sans + devant. Mettez / entre deux numéros",patient:"Patient",proof:"Identité contrôlée avec",proofs:["Pièce d’identité","Carte de l’hôpital","Tuteur","Patient connu, date de naissance demandée"],proofDob:"Date de naissance dite par le patient",proofOff:"Le dossier n’a pas de nom et de date de naissance à demander",docType:"Type de document",numType:"Type de numéro",numValue:"Numéro sur la carte",relation:"Lien avec le patient",relations:["Mère","Père","Tuteur légal","Proche"],
  service:"Service",date:"Date",time:"Heure",reason:"Motif",book:"Réserver",newAppt:"Nouveau rendez-vous",checkFirst:"Vérifiez qui est le patient avant de réserver.",
  moveTitle:"Déplacer {n}",newDate:"Nouvelle date",newTime:"Nouvelle heure",moveReason:"Motif du déplacement",moveReasons:["Demande du patient","Médecin indisponible","Hôpital fermé"],
  cancelTitle:"Annuler {n} à {t}",cancelReasons:["Demande du patient","Médecin indisponible","Réservé deux fois"],cancelAppt:"Annuler le rendez-vous",
  waitTitle:"Ajouter à la liste d’attente",priority:"Priorité (1 passe en premier)",from:"Souhaité à partir du",until:"Souhaité jusqu’au",
  offerTitle:"Proposer un horaire",answerBy:"Le patient doit répondre avant le",offer:"Proposer",answer30:"La date de réponse doit être dans les 30 jours",
  slotTitle:"Publier un créneau de consultation",slotFrom:"De",slotTo:"À",repeats:"Répétitions",repeatList:["Une fois","Chaque semaine","Chaque jour ouvré"],repeatUntil:"Répéter jusqu’au",repeatSpan:"Choisissez une date de fin dans les 92 jours",noneMade:"Aucun créneau créé : chaque horaire est passé ou déjà pris",publish:"Publier",
  noProof:"Le contrôle d’identité a été refusé : ",noMatchProof:"Ce que dit le patient ne correspond pas au dossier. Vérifiez que c’est le bon patient.",
  kin:"Proche à prévenir",kinRelation:"Lien avec le patient",kinPhone:"Téléphone du proche",town:"Ville et quartier",idType:"Pièce d’identité",idNumber:"Numéro du document",idIssuer:"Délivrée par",
  restUnread:"Le proche, la ville et la pièce d’identité n’ont pas pu être lus : ils ne peuvent pas être modifiés maintenant. Les autres informations le peuvent.",restReading:"Lecture du proche, de la ville et de la pièce d’identité…",
  oldValueKept:"La nouvelle valeur est enregistrée, mais l’ancienne est encore au dossier. Retirez-la depuis le dossier du patient.",noKinType:"Cet hôpital n’a pas encore de type de contact pour le proche. L’administrateur l’ajoute ; les autres informations sont enregistrées.",
  correctTitle:"Corriger les informations",english:"Anglais",keptNote:"L’ancienne valeur est gardée dans l’historique des modifications.",fullName:"Nom complet",dob:"Date de naissance",sex:"Sexe",female:"Féminin",male:"Masculin",language:"Langue",phone:"Téléphone",oldPhoneKept:"Le nouveau téléphone est enregistré, mais l’ancien numéro est encore au dossier. Retirez-le depuis le dossier du patient.",
  correctReasons:["Faute d’orthographe","Pièce présentée","Demande du patient","Erreur de saisie"],checked:"J’ai vérifié avec le patient",tick:"Cochez que vous avez vérifié avec le patient",badDob:"Écrivez la date sous la forme jour/mois/année",ageKnown:"Âge, si la date de naissance n’est pas connue",badAge:"L’âge est un nombre entier d’années, de 0 à 130",
  verifyTitle:"Vérifier l’identité",evidence:"Preuve",evidences:["Carte nationale d’identité","Passeport","Acte de naissance","Permis de conduire","Titre de séjour","Déclaration du tuteur"],evNo:"Numéro sur la preuve",verify:"Vérifier",badEvidence:"Écrivez le numéro inscrit sur la preuve",otherVerifies:"Vous avez enregistré ce patient. Une autre personne doit vérifier l’identité.",
  askMerge:"Demander la fusion",mergeTitle:"Demander la fusion des dossiers",mergeInfo:"Une fusion s’annule difficilement. Le dossier ouvert est conservé. Le bureau des dossiers décide.",send:"Envoyer au responsable des dossiers",merged:"Fusion de {a} avec {b} demandée. Le bureau des dossiers décide.",none:"Aucun trouvé.",noChanges:"Aucune modification.",historyFailed:"L’historique des modifications n’a pas pu être lu.",changedOld:"{o} modifié ({r})",changedPhone:"téléphone {o} modifié",verifiedBy:"identité vérifiée par {n} ({e})",ageAbout:"{n} ans (estimé)",born:"né(e) le",
  steps:["Point","Emplacement","Équipe","Questions","Vérification"],fiveSteps:"Cinq étapes courtes",newPoint:"Nouveau point d’enregistrement",editPoint:"Modifier le point d’enregistrement",nameEn:"Nom en anglais",nameFr:"Nom en français",dept:"Département",
  depts:["Consultations externes","Santé maternelle et infantile","Chirurgie","Urgences","Laboratoire","Pharmacie"],block:"Bloc",floor:"Étage",door:"Numéro de porte",doorShort:"Porte",doctor:"Médecin",nurse:"Infirmier(e) assistant(e)",noneOpt:"Aucun",
  noStaffYet:"La liste du personnel est vide. Créez le point maintenant et ajoutez le médecin plus tard avec Modifier. L’administrateur ajoute le personnel dans Paramètres de l’hôpital, Services, unités et points de consultation.",staffUnread:"La liste du personnel n’a pas pu être lue. Vous pouvez créer le point et ajouter le médecin plus tard avec Modifier.",doctorLater:"Ajouté plus tard",
  onDuty:"Seul le personnel de service aujourd’hui est listé. Il voit la file de ce point.",onDutyAll:"Tout le personnel est listé : aucun planning de garde ne limite la liste du jour. Il voit la file de ce point.",always:"1. Quel est le motif de votre visite ? (toujours posée)",pregnant:"Demander aussi : Êtes-vous enceinte ?",pregnantQ:"Question sur la grossesse",yes:"Oui",no:"Non",
  back:"Retour",continue:"Continuer",create:"Créer avec le QR code",saveChanges:"Enregistrer les modifications",changed:"(modifié)",nothingChanged:"Rien n’a changé",
  qrSame:"Le QR code reste le même. Imprimez de nouveau l’affiche et la carte de porte.",qrCard:"Le QR code reste le même. Imprimez de nouveau la carte de porte ; l’affiche reste juste.",
  needNames:"Saisissez les deux noms et choisissez le département",needPlace:"Choisissez le bloc et l’étage, et saisissez la porte",needDoctor:"Choisissez le médecin",doctorBusy:"{n} est déjà à {p}. Fermez ce point ou choisissez un autre médecin.",waitingSee:"{n} patient(s) en attente verront le changement sur leur téléphone",doorUsed:"Un autre point utilise déjà cette porte",
  createdMsg:"{n} créé avec son propre QR code. Imprimez l’affiche et la carte de porte.",savedMsg:"{n} enregistré. La modification est enregistrée avec votre nom et l’heure.",
  close:"Fermer",exported:"Enregistré en feuille de calcul"}
} as const;
export type WT=(typeof W)["en"];
export const workflowText=(lang:Lang)=>W[lang] as WT;
const fill=(s:string,v:Record<string,string>)=>s.replace(/\{(\w)\}/g,(_,k:string)=>v[k]??"");

/* ---------------- drawn form pieces ---------------- */
function Actions({t,ok,icon:I=Check,busy,onCancel,onRun}:{t:WT;ok:string;icon?:LucideIcon;busy:boolean;onCancel:()=>void;onRun:()=>void}){
 return <><button type="button" className="button-secondary" onClick={onCancel} data-reception-form-cancel><X aria-hidden="true"/><span>{t.cancel}</span></button>
  <button type="button" className="button-primary" disabled={busy} aria-busy={busy||undefined} onClick={onRun} data-reception-run><I aria-hidden="true"/><span>{ok}</span></button></>;
}
/* id: optional stable field id (test hook and label target).
   aria-label: the wrapping <label> would otherwise name the list "<label> <chosen option>" (e.g. "Service Choose"); screen readers
   and getByLabel(label,{exact:true}) need the field name alone. */
/** R15: a needed field shows a star after its label. The star is hidden from the field's name, so "Service" stays "Service" for a screen reader. */
const Needed=({label,need}:{label:string;need?:boolean})=><>{label}{need&&<span aria-hidden="true" data-reception-needed=""> *</span>}</>;
function Sel({t,label,value,onChange,options,off,offWhy,id,need}:{id?:string;t:WT;label:string;value:string;onChange:(v:string)=>void;options:([string,string]|[string,string,boolean])[];off?:boolean;offWhy?:string;need?:boolean}){
 const wrong=useFieldWrong(label);
 return <Field label={<Needed label={label} need={need}/>} error={wrong}><select id={id} aria-label={label} aria-required={need||undefined} className="in" value={value} disabled={off} title={off?offWhy:undefined} aria-description={offWhy} onChange={e=>onChange(e.target.value)}>
  <option value="">{t.choose}</option>{options.map(([v,l,dis])=><option key={v} value={v} disabled={dis}>{l}</option>)}</select></Field>;
}
function Text({label,value,onChange,type="text",off,offWhy,id,field,need}:{id?:string;field?:string;label:string;value:string;onChange:(v:string)=>void;type?:string;off?:boolean;offWhy?:string;need?:boolean}){
 const wrong=useFieldWrong(label);
 return <Field label={<Needed label={label} need={need}/>} error={wrong}><DateInput id={id} data-point-field={field} className="in" type={type} value={value} aria-label={label} aria-required={need||undefined} autoComplete="off" disabled={off} title={off?offWhy:undefined} aria-description={offWhy} onChange={e=>onChange(e.target.value)}/></Field>;
}
/** A form's refusal, inside its card (RA5: under the card, away from Save, it read as "nothing happened"). Since the launch test of 28 Dec 2026
 *  it stands at the top of the card (FormCard error), and a field that a "Fill in: ..." message names says so under itself (useFieldWrong).
 *  need: the start of a "Fill in: ..." message; such a message also moves to the empty field it names, else to the first empty field of the form. */
function Error({text,need}:{text:string;need?:string}){
 const ref=useRef<HTMLParagraphElement>(null);
 useEffect(()=>{
  if(!text||!need||!text.startsWith(need))return;
  const empty=[...(ref.current?.closest("[data-reception-form]")?.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>("input,select,textarea")??[])]
   .filter(x=>!x.disabled&&x.type!=="hidden"&&x.type!=="checkbox"&&!x.value);
  const named=empty.find(x=>{const label=(x.getAttribute("aria-label")||x.closest("label")?.textContent||"").replace(/\s*\*\s*$/,"").trim();return !!label&&text.includes(label);});
  (named??empty[0])?.focus();
 },[text,need]);
 return text?<p ref={ref} className="cx-note urg w" role="alert" data-reception-form-error="">{text}</p>:null;
}

/* ---------------- M02 helpers ---------------- */
type Resource={id:string;resource_code?:string;resource_type?:string;status?:string;name_en?:string|null;name_fr?:string|null};
export function useResources(){return useServices().list;}
/** The list and whether it could not be read: a list that was not read is never called an empty one. */
function useServices(){
 const [list,setList]=useState<Resource[]|null>(null),[failed,setFailed]=useState(false);
 useEffect(()=>{let live=true;void readTwice(()=>scheduling<{items:Resource[]}>("GET","resources/page",{query:{limit:100}}),{stopped:()=>!live}).then(r=>{if(!live)return;
  const ok=r.ok&&Array.isArray(r.data?.items);setFailed(!ok);setList(ok&&r.data?r.data.items:[]);});return()=>{live=false;};},[]);
 return {list,failed};
}
/** Why the list of services has nothing to choose: not read, or no appointment service set up yet in this hospital. */
function NoService({list,failed,lang}:{list:Resource[]|null;failed:boolean;lang:Lang}){
 if(list===null||!failed&&resourceOptions(list,lang).length)return null;
 return <div data-reception-no-service={failed?"unread":"none"}><Note tone="warn">{failed?lang==="fr"?"La liste des services n’a pas pu être lue. Fermez ce formulaire et ouvrez-le de nouveau.":"The list of services could not be read. Close this form and open it again."
  :lang==="fr"?"Aucun service n’accepte encore de rendez-vous. La personne chargée des rendez-vous en crée un dans Rendez-vous, Disponibilité des ressources."
  :"No service takes appointments yet. The person in charge of appointments creates one in Appointments, Resource availability."}</Note></div>;
}
type FreeSlot={slotId:string;startsAt:string};
/** The free slots of one service on one hospital day, or null when they could not be read: an unread day is never called a full one. */
async function freeSlots(resourceId:string,date:string,timeZone?:string|null):Promise<FreeSlot[]|null>{
 const noon=Date.parse(date+"T12:00:00Z");if(!Number.isFinite(noon))return null;
 const {from,to}=dayWindow(new Date(noon),timeZone||facilityZone());
 const r=await readTwice(()=>scheduling<{slots:FreeSlot[]}>("GET","resources/"+resourceId+"/availability",{query:{from,to,limit:100}}));
 return r.ok&&Array.isArray(r.data?.slots)?r.data.slots:null;
}
/** The slot that starts at this hospital time, looked up again at sending. */
async function slotAt(resourceId:string,date:string,time:string,t:WT,timeZone?:string|null):Promise<{id:string}|{problem:string}>{
 const free=await freeSlots(resourceId,date,timeZone),zone=timeZone||facilityZone();
 if(!free)return {problem:t.timesFailed};
 const hit=free.find(s=>facilityClockIn(s.startsAt,zone)===time);
 return hit?{id:hit.slotId}:{problem:t.taken};
}
/** The free times of the chosen service and day. A time chosen for another day is dropped when this day does not offer it. */
function FreeTimes({t,label,id,resourceId,date,value,timeZone,onChange,need,onDate}:{t:WT;label:string;id?:string;resourceId?:string;date:string;value:string;timeZone?:string|null;onChange:(v:string)=>void;need?:boolean;
 /** The booking form: the day is described (free times, what is booked) and, on a day without a free time, the next free day is offered. */onDate?:(day:string)=>void}){
 const [times,setTimes]=useState<string[]|null|"loading">("loading"),[again,setAgain]=useState(0);
 const [booked,setBooked]=useState<string[]>([]),[next,setNext]=useState<{day:string;time:string}|null>(null);
 const now=useRef({value,onChange});now.current={value,onChange};
 const ready=!!resourceId&&/^\d{4}-\d{2}-\d{2}$/.test(date);
 useEffect(()=>{if(!ready||!resourceId)return;let live=true;setTimes("loading");
  void freeSlots(resourceId,date,timeZone).then(free=>{if(!live)return;
   const list=free&&[...new Set(free.map(s=>facilityClockIn(s.startsAt,timeZone||facilityZone())))].sort();setTimes(list);
   if(list&&now.current.value&&!list.includes(now.current.value))now.current.onChange("");});
  return()=>{live=false;};},[ready,resourceId,date,timeZone,again]);
 const describe=!!onDate&&ready,full=describe&&Array.isArray(times)&&!times.length;
 // What is already booked for this service on this day (the clinic diary). A read that fails says nothing: it is never shown as "nothing booked".
 useEffect(()=>{setBooked([]);if(!describe||!resourceId)return;let live=true;
  const zone=timeZone||facilityZone(),{from,to}=dayWindow(new Date(Date.parse(date+"T12:00:00Z")),zone);
  void scheduling<{items?:{status?:string;startsAt?:string}[]}>("GET","appointments/diary",{query:{from,to,resourceId}}).then(r=>{if(!live||!r.ok||!Array.isArray(r.data?.items))return;
   setBooked(r.data.items.filter(x=>["REQUESTED","CONFIRMED","ARRIVED"].includes(String(x.status))&&x.startsAt).map(x=>facilityClockIn(String(x.startsAt),zone)).sort());});
  return()=>{live=false;};},[describe,resourceId,date,timeZone,again]);
 // A day without a free time: the first free slot of the 31 days after it names the next free day.
 useEffect(()=>{setNext(null);if(!full||!resourceId)return;let live=true;
  const zone=timeZone||facilityZone(),from=dayWindow(new Date(Date.parse(date+"T12:00:00Z")),zone).to,to=new Date(Date.parse(from)+31*86400000).toISOString();
  void scheduling<{slots?:FreeSlot[]}>("GET","resources/"+resourceId+"/availability",{query:{from,to,limit:1}}).then(r=>{const first=r.ok&&Array.isArray(r.data?.slots)?r.data.slots[0]:undefined;
   if(live&&first?.startsAt)setNext({day:facilityDay(first.startsAt,zone),time:facilityClockIn(first.startsAt,zone)});});
  return()=>{live=false;};},[full,resourceId,date,timeZone]);
 const list=ready&&Array.isArray(times)?times:[];
 const said=!ready?t.timesFirst:times==="loading"?t.timesLoading:times===null?t.timesFailed:list.length?"":t.noTimes;
 return <Field label={<Needed label={label} need={need}/>}><select id={id} aria-label={label} aria-required={need||undefined} className="in" value={list.includes(value)?value:""} disabled={!list.length} onChange={e=>onChange(e.target.value)}>
   <option value="">{t.choose}</option>{list.map(x=><option key={x} value={x}>{x}</option>)}</select>
  {said&&<small role="status">{said}</small>}
  {describe&&list.length>0&&<small role="status" data-times-free>{t.freeCount.replace("{n}",String(list.length))}</small>}
  {describe&&booked.length>0&&<small data-times-booked>{t.bookedDay.replace("{n}",String(booked.length))} {booked.join(", ")}</small>}
  {full&&next&&onDate&&<button type="button" className="button-secondary" onClick={()=>onDate(next.day)} data-times-next><ArrowRight aria-hidden="true"/><span>{t.nextFree.replace("{d}",showLongDate(next.day+"T12:00:00Z",(t as unknown)===W.fr?"fr":"en","UTC")).replace("{h}",next.time)}. {t.goNext}</span></button>}
  {ready&&times===null&&<button type="button" className="button-secondary" onClick={()=>setAgain(n=>n+1)} data-times-retry><RotateCcw aria-hidden="true"/><span>{t.retry}</span></button>}</Field>;
}
type Run={ok:true;data:{id?:string}|null}|{ok:false;message:string;/** No definite answer (none came, or the session ended): an earlier press may be recorded. */lost:boolean};
/** The drawn words for a 409 of scheduling: a new slot overlaps another one, or the time asked for has just been taken. The database refuses both
 *  as database_conflict, so the route tells them apart; any other conflict (stale_version, a state that moved on) keeps "Someone changed this record". */
const TAKEN_CODES=["booking_conflict","slot_not_open","companion_slot_unavailable","database_conflict"];
export function conflictText(t:WT,route:string,code:string):string{
 if(!TAKEN_CODES.includes(code))return t.stale;
 return route==="slots"||route==="recurrence-rules"?t.overlap:route==="appointments"||/\/(?:reschedule|offer|accept)$/.test(route)?t.takenNow:t.stale;
}
/** One M02 command with one key per intent, kept while the same intent is retried. */
function useCommand(t:WT){
 const keys=useRef<Record<string,string>>({});
 return async(route:string,body:object):Promise<Run>=>{
  const intent=route+"|"+JSON.stringify(body),key=(keys.current[intent]??=uuidV4());
  const r=await scheduling<{id?:string}>("POST",route,{body,idempotencyKey:key});
  // An ended session (401) says nothing about the press before it: its command stays the one to repeat after signing in again.
  const answered=r.ok||(r.status>=400&&r.status<500&&r.status!==401);
  if(answered)delete keys.current[intent];
  if(r.ok)return {ok:true,data:r.data};
  return {ok:false,lost:!answered,message:r.status===409?conflictText(t,route,r.error):r.status===412?t.stale:r.status===403||r.status===404?t.forbidden:t.unknown};
 };
}
/** The command whose answer was lost. While the form stays as it was, the next press sends that same command: without this, the time would be looked up
 *  again (now taken, by this very booking) and a new identity proof would make it another command, recorded a second time. */
function useLostBody(){
 const kept=useRef<{form:string;body:object}|null>(null);
 return {of:(form:unknown)=>kept.current?.form===JSON.stringify(form)?kept.current.body:null,
  keep:(form:unknown,body:object,x:Run)=>{kept.current=!x.ok&&x.lost?{form:JSON.stringify(form),body}:null;}};
}
/** The drawn "Identity checked with": a signed M01 identity proof for this patient and purpose, presented to M02. The four drawn choices are the
 *  service's own checks; the fields a check needs appear under it when it is chosen (the service refuses the proof without them). */
const PROOF_KINDS=["DOCUMENT","MRN","GUARDIAN","DEMOGRAPHICS"] as const;
const RELATION_CODES=["MOTHER","FATHER","LEGAL_GUARDIAN","NEXT_OF_KIN"];
export type ProofInput={proof:string;dob:string;code:string;value:string;relation:string;document:string};
export const NO_PROOF:ProofInput={proof:"",dob:"",code:"",value:"",relation:"",document:""};
/** The reference of the check is made from the choice (PASSPORT:SEEN-AT-DESK). It was asked as a note, but the service takes no spaces or accents, so what a person wrote was refused. */
export const seenRef=(v:ProofInput)=>v.document||v.relation?(v.document||v.relation)+":SEEN-AT-DESK":"";
/** Asks the registry for a proof of identity for booking or the waiting list. Gives words for the desk when the proof cannot be made. */
async function proofFor(patientId:string,purpose:"BOOK"|"WAITLIST",input:ProofInput,t:WT):Promise<{ok:true;proofId:string}|{ok:false;message:string}>{
 const kind=PROOF_KINDS[Number(input.proof)];
 let name="";
 if(kind==="DEMOGRAPHICS"){
  const d=await bff<{legalName:string|null}>("registry","GET","read/"+patientId);
  if(!d.ok||!d.data.legalName)return {ok:false,message:t.noProof+(d.ok?t.proofOff:t.unknown)};
  name=d.data.legalName;
 }
 const body=proofBody(purpose,kind,{name,dob:input.dob,code:input.code,value:input.value,ref:seenRef(input),relation:input.relation,document:input.document});
 if(!body)return {ok:false,message:t.need+(kind==="DEMOGRAPHICS"?t.proofDob:kind==="MRN"?t.numType+", "+t.numValue:(kind==="DOCUMENT"?t.docType:t.relation))};
 const intent=requestIntent("POST","registry/identity-proof/"+patientId,body),commandId=clientIntents.id(intent);
 const p=await bff<{token:string}>("registry","POST","identity-proof/"+patientId,{body:{...body,commandId},idempotencyKey:commandId});
 clientIntents.settle(intent,p.status);
 // A date of birth or number that is not the one of the record is said so: "try again" would send the desk round in circles.
 if(!p.ok)return {ok:false,message:t.noProof+(p.status===403?t.forbidden:p.error==="evidence_mismatch"?t.noMatchProof:t.unknown)};
 const r=await scheduling<{proofId:string;patientRef:string}>("POST","patient-proofs",{body:{token:p.data.token}});
 if(!r.ok||r.data.patientRef!==patientId)return {ok:false,message:t.noProof+t.unknown};
 return {ok:true,proofId:r.data.proofId};
}
function ProofFields({t,lang,value,onChange}:{t:WT;lang:Lang;value:ProofInput;onChange:(v:ProofInput)=>void}){
 const [rules,setRules]=useState<ProofSettings|null>(null),[codes,setCodes]=useState<GovernedCode[]>([]);
 useEffect(()=>{let live=true;
  void bff<ProofSettings>("registry","GET","identity-proof-settings").then(r=>{if(live&&r.ok)setRules(r.data);});
  void bff<{items:GovernedCode[]}>("registry","GET","attribute-codes").then(r=>{if(live&&r.ok&&Array.isArray(r.data?.items))setCodes(r.data.items);});
  return()=>{live=false;};},[]);
 const accepted=rules?.evidenceKinds?.split(",");
 const set=(k:keyof ProofInput)=>(v:string)=>onChange({...value,[k]:v});
 const kind=value.proof?PROOF_KINDS[Number(value.proof)]:null;
 return <>
  <Sel t={t} label={t.proof} need value={value.proof} onChange={v=>onChange({...NO_PROOF,proof:v})} options={t.proofs.map((p,k)=>[String(k),p,!!accepted&&!accepted.includes(PROOF_KINDS[k])] as [string,string,boolean])}/>
  {/* R16: what a check needs stands on a line of its own, so the boxes after it (Service, Date, Time) keep their places while the form is filled in. */}
  {kind&&<div className="w cx-fields" data-reception-proof-more={kind}>
   {kind==="DEMOGRAPHICS"&&<Text label={t.proofDob} need type="date" value={value.dob} onChange={set("dob")}/>}
   {kind==="DOCUMENT"&&<Sel t={t} label={t.docType} need value={value.document} onChange={set("document")} options={documentTypes(rules?.documentTypes??"").map(d=>[d.code,d[lang]] as [string,string])}/>}
   {kind==="MRN"&&<><Sel t={t} label={t.numType} need value={value.code} onChange={set("code")} options={activeCodes(codes,"IDENTIFIER").map(c=>[c.code,lang==="fr"?c.labelFr:c.labelEn] as [string,string])}/><Text label={t.numValue} need value={value.value} onChange={set("value")}/></>}
   {kind==="GUARDIAN"&&<Sel t={t} label={t.relation} need value={value.relation} onChange={set("relation")} options={t.relations.map((x,k)=>[RELATION_CODES[k],x] as [string,string])}/>}
  </div>}
 </>;
}
/** The drawn Service list: the active services (clinics and imaging) by name in the page language, the code while a service has no name.
 *  A hospital that registered only rooms, staff or equipment still gets its whole active list. */
const resourceOptions=(list:Resource[]|null,lang:Lang)=>{
 const active=(list??[]).filter(r=>r.status===undefined||r.status==="ACTIVE");
 const services=active.filter(r=>r.resource_type===undefined||r.resource_type==="CLINIC"||r.resource_type==="IMAGING");
 return (services.length?services:active).map(r=>[r.id,serviceName(r,lang)||r.id] as [string,string]).sort((a,b)=>a[1].localeCompare(b[1],lang));
};
const todayIn=(tz?:string|null)=>facilityDay(new Date(),tz)??new Date().toISOString().slice(0,10);
/** A calendar date some days later (dates only, so no time zone is involved). The drawn dates open filled in: a wait from 3 to 14 days, an answer within 2. */
const plusDays=(d:string,n:number)=>new Date(Date.parse(d+"T00:00:00Z")+n*86400000).toISOString().slice(0,10);

/** New appointment, as drawn: Patient, Identity checked with, Service, Date, Time, Reason; Book. */
export function BookForm({lang,t,timeZone,patient,onDone,onBooked}:{lang:Lang;t:WT;timeZone?:string|null;patient?:string;onDone:(saved:boolean)=>void;/** The new appointment's id, given before onDone: the caller links it to what asked for it. */onBooked?:(appointmentId:string)=>void}){
 const {list:res,failed:resFailed}=useServices(),cmd=useCommand(t),lost=useLostBody();
 const [f,setF]=useState({an:patient??"",as:"",ad:todayIn(timeZone),at:"",aw:""}),[busy,setBusy]=useState(false),[error,setError]=useState(""),[proof,setProof]=useState(NO_PROOF);
 const set=(k:keyof typeof f)=>(v:string)=>{setF(s=>({...s,[k]:v}));setError("");};
 // A hospital with one bookable service is not asked which.
 const services=resourceOptions(res,lang),only=services.length===1?services[0][0]:"";
 useEffect(()=>{if(only)setF(s=>s.as?s:{...s,as:only});},[only]);
 async function run(){
  if(f.an&&!proof.proof){setError(t.need+t.proof);return;}
  // R15: every missing field is named at once, in the order of the form. The reason is not needed: the scheduling contract (Booking.reason) takes it as an option.
  const miss=[["an",t.patient],["as",t.service],["ad",t.date],["at",t.time]].filter(([k])=>!f[k as keyof typeof f].trim()).map(x=>x[1]);
  if(miss.length){setError(t.need+miss.join(", "));return;}
  if(f.ad<todayIn(timeZone)){setError(t.past);return;}
  // A reason that is written is 2 to 500 characters (Booking.reason).
  const why=f.aw.trim();if(why&&(why.length<2||why.length>500)){setError(t.reasonLen);return;}
  setBusy(true);setError("");
  try{
   let body=lost.of([f,proof]);
   if(!body){
    const slot=await slotAt(f.as,f.ad,f.at,t,timeZone);if("problem" in slot){setError(slot.problem);return;}
    const p=await proofFor(f.an,"BOOK",proof,t);if(!p.ok){setError(p.message);return;}
    body={patientRef:f.an,proofId:p.proofId,slotId:slot.id,...(why?{reason:why}:{})};
   }
   const r=await cmd("appointments",body);lost.keep([f,proof],body,r);
   if(!r.ok){setError(r.message);return;}
   if(r.data?.id)onBooked?.(r.data.id);
   markSaved();onDone(true);
  }finally{setBusy(false);}
 }
 return <><FormCard error={<Error text={error} need={t.need}/>} wrong={{text:error,need:t.need}} title={t.newAppt} info={t.checkFirst} data="book" actions={<Actions t={t} ok={t.book} busy={busy} onCancel={()=>onDone(false)} onRun={()=>void run()}/>}>
  <div className="rc-pick-field"><PatientCombobox id="rx-book-patient" lang={lang} label={t.patient} value={f.an} onChange={set("an")}/></div>
  <ProofFields t={t} lang={lang} value={proof} onChange={v=>{setProof(v);setError("");}}/>
  <Sel id="rx-book-service" t={t} label={t.service} need value={f.as} onChange={set("as")} options={services}/><NoService list={res} failed={resFailed} lang={lang}/>
  <Text id="rx-book-date" label={t.date} need type="date" value={f.ad} onChange={set("ad")}/>
  <FreeTimes id="rx-book-time" t={t} label={t.time} need resourceId={f.as} date={f.ad} timeZone={timeZone} value={f.at} onChange={set("at")} onDate={set("ad")}/>
  <Text id="rx-book-reason" label={t.reason} value={f.aw} onChange={set("aw")}/>
</FormCard></>;
}
export type SRow={id:string;status:string;version:number;starts_at?:string;ends_at?:string;patient_ref?:string;resource_id?:string;resource_code?:string};
/** The drawn reasons for moving, in the order of moveReasons. Kept on the move's audit row. */
const MOVE_CODES=["PATIENT_REQUEST","CLINICIAN_UNAVAILABLE","FACILITY_CLOSED"];
/** The reason of one history event in the drawing's words; another screen's reason keeps its governed label. "" when none was given. */
export function historyReason(t:WT,lang:Lang,action:string,code?:string|null):string{
 if(!code)return "";
 const k=action==="RESCHEDULE"?MOVE_CODES.indexOf(code):action==="CANCELLED"?CANCEL_CODES.indexOf(code):-1;
 return k<0?reasonLabel(CLOSURE_REASONS,code,lang):action==="RESCHEDULE"?t.moveReasons[k]:t.cancelReasons[k];
}
/** Move, as drawn: New date, New time, Reason for moving; Save. The appointment moves to the open slot of its service at that time. */
export function MoveForm({r,name,t,timeZone,onDone}:{r:SRow;name:string;t:WT;timeZone?:string|null;onDone:(saved:boolean)=>void}){
 const cmd=useCommand(t),lost=useLostBody();
 const [f,setF]=useState({ad:r.starts_at?facilityDay(new Date(r.starts_at),timeZone||facilityZone())??"":"",at:r.starts_at?facilityClockIn(r.starts_at,timeZone||facilityZone()):"",ar:""}),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const set=(k:keyof typeof f)=>(v:string)=>{setF(s=>({...s,[k]:v}));setError("");};
 /** Moves the appointment to a free time of the same doctor or room. The time is looked up at sending, so one taken meanwhile is refused. */
 async function run(){
  if(!f.ad||!f.at||!f.ar){setError(t.need+(!f.ad?t.newDate:!f.at?t.newTime:t.moveReason));return;}
  if(f.ad<todayIn(timeZone)){setError(t.past);return;}
  if(!r.resource_id){setError(t.taken);return;}
  setBusy(true);setError("");
  try{let body=lost.of(f);
   if(!body){const slot=await slotAt(r.resource_id,f.ad,f.at,t,timeZone);if("problem" in slot){setError(slot.problem);return;}body={expectedVersion:r.version,slotId:slot.id,reasonCode:f.ar};}
   const x=await cmd("appointments/"+r.id+"/reschedule",body);lost.keep(f,body,x);if(!x.ok){setError(x.message);return;}markSaved();onDone(true);}finally{setBusy(false);}
 }
 return <><FormCard error={<Error text={error} need={t.need}/>} wrong={{text:error,need:t.need}} title={fill(t.moveTitle,{n:name})} data="move" actions={<Actions t={t} ok={t.save} busy={busy} onCancel={()=>onDone(false)} onRun={()=>void run()}/>}>
  <Text label={t.newDate} type="date" value={f.ad} onChange={set("ad")}/><FreeTimes t={t} label={t.newTime} resourceId={r.resource_id} date={f.ad} timeZone={timeZone} value={f.at} onChange={set("at")}/>
  <Sel t={t} label={t.moveReason} value={f.ar} onChange={set("ar")} options={t.moveReasons.map((x,k)=>[MOVE_CODES[k],x] as [string,string])}/>
</FormCard></>;
}
const CANCEL_CODES=["PATIENT_REQUEST","CLINICIAN_UNAVAILABLE","BOOKED_IN_ERROR"];
/** Cancel appointment, as drawn: Reason; Cancel appointment. The drawn reasons are the governed closure reasons. */
export function CancelForm({r,name,when,t,onDone}:{r:SRow;name:string;when:string;t:WT;onDone:(saved:boolean)=>void}){
 const cmd=useCommand(t);
 const [cr,setCr]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 /** Cancels the appointment with a coded reason, sent with the version read. */
 async function run(){
  if(!cr){setError(t.need+t.reason);return;}
  setBusy(true);setError("");
  try{const x=await cmd("appointments/"+r.id+"/cancel",{expectedVersion:r.version,reasonCode:cr});if(!x.ok){setError(x.message);return;}markSaved();onDone(true);}finally{setBusy(false);}
 }
 return <><FormCard error={<Error text={error} need={t.need}/>} wrong={{text:error,need:t.need}} title={fill(t.cancelTitle,{n:name,t:when})} data="cancel" actions={<Actions t={t} ok={t.cancelAppt} icon={X} busy={busy} onCancel={()=>onDone(false)} onRun={()=>void run()}/>}>
  <Sel t={t} label={t.reason} value={cr} onChange={v=>{setCr(v);setError("");}} options={t.cancelReasons.map((x,k)=>[CANCEL_CODES[k],x] as [string,string])}/>
</FormCard></>;
}
/** Add to the waiting list, as drawn: Patient, Service, Priority, Wanted from, Wanted until; Save. The service needs an identity proof
 *  (CONFLICTS: the booking form's "Identity checked with" field is added). */
export function WaitForm({lang,t,timeZone,onDone}:{lang:Lang;t:WT;timeZone?:string|null;onDone:(saved:boolean)=>void}){
 const {list:res,failed:resFailed}=useServices(),cmd=useCommand(t),lost=useLostBody();
 const [f,setF]=useState({an:"",as:"",pri:"",from:plusDays(todayIn(timeZone),3),to:plusDays(todayIn(timeZone),14)}),[busy,setBusy]=useState(false),[error,setError]=useState(""),[proof,setProof]=useState(NO_PROOF);
 const set=(k:keyof typeof f)=>(v:string)=>{setF(s=>({...s,[k]:v}));setError("");};
 async function run(){
  if(f.an&&!proof.proof){setError(t.need+t.proof);return;}
  const miss=[["an",t.patient],["as",t.service],["pri",t.priority],["from",t.from],["to",t.until]].find(([k])=>!f[k as keyof typeof f]);
  if(miss){setError(t.need+miss[1]);return;}
  if(f.to<f.from){setError(t.endBefore);return;}
  setBusy(true);setError("");
  try{let body=lost.of([f,proof]);
   if(!body){const p=await proofFor(f.an,"WAITLIST",proof,t);if(!p.ok){setError(p.message);return;}
    body={patientRef:f.an,proofId:p.proofId,resourceId:f.as,priority:Number(f.pri),preferredFrom:instantAt(f.from,"00:00",timeZone),preferredUntil:instantAt(f.to,"23:59",timeZone)};}
   const x=await cmd("waitlist",body);lost.keep([f,proof],body,x);
   if(!x.ok){setError(x.message);return;}markSaved();onDone(true);}finally{setBusy(false);}
 }
 return <><FormCard error={<Error text={error} need={t.need}/>} wrong={{text:error,need:t.need}} title={t.waitTitle} data="waitadd" actions={<Actions t={t} ok={t.save} busy={busy} onCancel={()=>onDone(false)} onRun={()=>void run()}/>}>
  <div className="rc-pick-field"><PatientCombobox id="rx-wait-patient" lang={lang} label={t.patient} value={f.an} onChange={set("an")}/></div>
  <ProofFields t={t} lang={lang} value={proof} onChange={v=>{setProof(v);setError("");}}/>
  <Sel id="rx-wait-service" t={t} label={t.service} value={f.as} onChange={set("as")} options={resourceOptions(res,lang)}/><NoService list={res} failed={resFailed} lang={lang}/>
  <Sel id="rx-wait-priority" t={t} label={t.priority} value={f.pri} onChange={set("pri")} options={["1","2","3","4","5","6","7","8","9"].map(x=>[x,x] as [string,string])}/>
  <Text id="rx-wait-from" label={t.from} type="date" value={f.from} onChange={set("from")}/><Text id="rx-wait-until" label={t.until} type="date" value={f.to} onChange={set("to")}/>
</FormCard></>;
}
/** Offer a time, as drawn: Date, Time, Patient must answer before; Offer. */
export function OfferForm({r,t,timeZone,onDone}:{r:SRow&{preferred_from?:string|null};t:WT;timeZone?:string|null;onDone:(saved:boolean)=>void}){
 const cmd=useCommand(t),lost=useLostBody();
 const [f,setF]=useState({d:r.preferred_from?facilityDay(new Date(r.preferred_from),timeZone||facilityZone()):"",at:"",exp:plusDays(todayIn(timeZone),2)}),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const set=(k:keyof typeof f)=>(v:string)=>{setF(s=>({...s,[k]:v}));setError("");};
 /** Offers a time to a patient on the waiting list, to be answered within 30 days. */
 async function run(){
  const miss=[["d",t.date],["at",t.time],["exp",t.answerBy]].find(([k])=>!f[k as keyof typeof f]);if(miss){setError(t.need+miss[1]);return;}
  const today=todayIn(timeZone),max=new Date(Date.parse(today+"T00:00:00Z")+30*86400000).toISOString().slice(0,10);
  if(f.exp<today||f.exp>max){setError(t.answer30);return;}
  if(!r.resource_id){setError(t.taken);return;}
  setBusy(true);setError("");
  try{let body=lost.of(f);
   if(!body){const slot=await slotAt(r.resource_id,f.d,f.at,t,timeZone);if("problem" in slot){setError(slot.problem);return;}body={expectedVersion:r.version,slotId:slot.id,expiresAt:instantAt(f.exp,"23:59",timeZone)};}
   const x=await cmd("waitlist/"+r.id+"/offer",body);lost.keep(f,body,x);if(!x.ok){setError(x.message);return;}markSaved();onDone(true);}finally{setBusy(false);}
 }
 return <><FormCard error={<Error text={error} need={t.need}/>} wrong={{text:error,need:t.need}} title={t.offerTitle} data="offer" actions={<Actions t={t} ok={t.offer} busy={busy} onCancel={()=>onDone(false)} onRun={()=>void run()}/>}>
  <Text label={t.date} type="date" value={f.d} onChange={set("d")}/><FreeTimes t={t} label={t.time} resourceId={r.resource_id} date={f.d} timeZone={timeZone} value={f.at} onChange={set("at")}/><Text label={t.answerBy} type="date" value={f.exp} onChange={set("exp")}/>
</FormCard></>;
}
/** The length of a visit this browser used last: the next clinic usually has the same. Only the number is kept, never a name or a record. */
const VISIT_KEPT="medicuria.reception.visit-minutes";
function keptVisit():string{try{const v=window.localStorage.getItem(VISIT_KEPT)??"";return v==="0"||VISIT_LENGTHS.some(n=>String(n)===v)?v:"";}catch{return "";}}
/** Publish a clinic slot, as drawn: Service, Date, From, To, Repeats; Publish. With the length of each visit (launch test R13) one entry makes every
 *  time of the clinic: the service cuts the time into visits, one patient each. */
export function SlotForm({lang,t,timeZone,onDone}:{lang:Lang;t:WT;timeZone?:string|null;onDone:(saved:boolean)=>void}){
 const {list:res,failed:resFailed}=useServices(),cmd=useCommand(t);
 const [f,setF]=useState({as:"",d:todayIn(timeZone),from:"",to:"",len:"",rep:"0",until:""}),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const set=(k:keyof typeof f)=>(v:string)=>{setF(s=>({...s,[k]:v}));setError("");};
 useEffect(()=>{const kept=keptVisit();if(kept)setF(s=>s.len?s:{...s,len:kept});},[]);
 const each=f.len&&f.len!=="0"?visitTimes(f.from,f.to,Number(f.len)):[];
 async function run(){
  const miss=[["as",t.service],["d",t.date],["from",t.slotFrom],["to",t.slotTo],["len",t.visitLen]].find(([k])=>!f[k as keyof typeof f]);if(miss){setError(t.need+miss[1]);return;}
  if(f.d<todayIn(timeZone)){setError(t.past);return;}if(f.to<=f.from){setError(t.endAfter);return;}
  const visits=visitPart(f.len,f.from,f.to);if(!visits){setError(t.visitShort);return;}
  if(f.rep!=="0"&&!(f.until>=f.d&&Date.parse(f.until)-Date.parse(f.d)<=91*86400000)){setError(t.repeatSpan);return;}
  setBusy(true);setError("");
  try{
   // A repeat is the service's recurrence rule: weekly on the chosen date's weekday, or Monday to Friday. It makes the slots at once.
   const x=f.rep==="0"?await cmd("slots",{resourceId:f.as,startsAt:instantAt(f.d,f.from,timeZone),endsAt:instantAt(f.d,f.to,timeZone),...visits})
    :await cmd("recurrence-rules",{resourceId:f.as,localStart:f.from,durationMinutes:minutesOf(f.to)-minutesOf(f.from),daysOfWeek:f.rep==="1"?[new Date(f.d+"T00:00:00Z").getUTCDay()||7]:[1,2,3,4,5],validFrom:f.d,validUntil:f.until,...visits});
   if(!x.ok){setError(x.message);return;}
   // Every time was past or already published: said, so nobody believes a clinic was opened.
   if((f.rep!=="0"||visits.visitMinutes!==undefined)&&(x.data as {slotsCreated?:number}|null)?.slotsCreated===0){setError(t.noneMade);return;}
   try{window.localStorage.setItem(VISIT_KEPT,f.len);}catch{/* storage refused: the length is asked again next time */}
   markSaved();onDone(true);}finally{setBusy(false);}
 }
 return <><FormCard error={<Error text={error} need={t.need}/>} wrong={{text:error,need:t.need}} title={t.slotTitle} data="slotadd" actions={<Actions t={t} ok={t.publish} busy={busy} onCancel={()=>onDone(false)} onRun={()=>void run()}/>}>
  <Sel t={t} label={t.service} value={f.as} onChange={set("as")} options={resourceOptions(res,lang)}/><NoService list={res} failed={resFailed} lang={lang}/>
  <Text label={t.date} type="date" value={f.d} onChange={set("d")}/><Text label={t.slotFrom} type="time" value={f.from} onChange={set("from")}/><Text label={t.slotTo} type="time" value={f.to} onChange={set("to")}/>
  <Sel t={t} label={t.visitLen} need value={f.len} onChange={set("len")} options={[...VISIT_LENGTHS.map(n=>[String(n),t.visitMin.replace("{n}",String(n))] as [string,string]),["0",t.visitWhole]]}/>
  {each.length>0&&<Note>{t.visitCount.replace("{n}",String(each.length)).replace("{a}",each[0]).replace("{b}",each[each.length-1])}</Note>}
  <Sel t={t} label={t.repeats} value={f.rep} onChange={set("rep")} options={t.repeatList.map((x,k)=>[String(k),x] as [string,string])}/>
  {f.rep!=="0"&&f.rep!==""&&<Text label={t.repeatUntil} type="date" value={f.until} onChange={set("until")}/>}
</FormCard></>;
}
const minutesOf=(hm:string)=>Number(hm.slice(0,2))*60+Number(hm.slice(3,5));
/** The hospital time zone's offset from UTC at that moment, in ms (wall time = UTC + offset). */
function offsetMs(timeZone:string|null|undefined,at:Date){
 try{const p=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:timeZone??undefined,hourCycle:"h23",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit"}).formatToParts(at).map(x=>[x.type,x.value]));
  return Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day),Number(p.hour),Number(p.minute),Number(p.second))-at.getTime();}catch{return 0;}
}
/** The moment of a hospital day and time, on the hospital clock. */
function instantAt(day:string,hm:string,timeZone?:string|null){const x=new Date(day+"T"+hm+":00Z");return new Date(x.getTime()-offsetMs(timeZone,x)).toISOString();}
/** Block, as drawn: one press. The service needs a governed reason; the drawn button carries "Other administrative reason". */
export function useSlotBlock(t:WT){const cmd=useCommand(t);return (r:SRow)=>cmd("slots/"+r.id+"/block",{expectedVersion:r.version,reasonCode:"OTHER_ADMINISTRATIVE"});}

/* ---------------- M01: correct details, verify identity, duplicates, change history ---------------- */
type Detail={revision:number;legalName:string|null;dateOfBirth:string|null;estimatedAgeYears?:number|null;administrativeSex?:string|null;language?:string;identityStatus?:string;birthInformation?:string;
 history?:{supersededRevision:number;changeKind:string;reasonCode:string;supersededAt:string;supersededBy?:string}[]};
export function useDetail(patientId:string){
 const [d,setD]=useState<Detail|null|"failed">(null);
 // HAZ-23: an answer about the patient chosen before, arriving late, is dropped.
 const now=useRef("");now.current=patientId;
 const read=async()=>{const r=await bff<Detail>("registry","GET","read/"+patientId);if(now.current===patientId)setD(r.ok?r.data:"failed");};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 useEffect(()=>{setD(null);void read();},[patientId]);
 return {d,read};
}
const dmy=(iso:string|null|undefined)=>iso&&/^\d{4}-\d{2}-\d{2}$/.test(iso)?iso.split("-").reverse().join("/"):"";
const isoOf=(s:string)=>{const m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s.trim());if(!m)return null;const iso=`${m[3]}-${m[2]}-${m[1]}`;return new Date(iso+"T00:00:00Z").toISOString().slice(0,10)===iso?iso:null;};
/** The contact types kept for a next of kin, and the identifier that is the number of the old paper file (not an identity document): as on Register patient. */
const KIN_USE=/kin|proche|next|emergency|urgence|guardian|tuteur/i,OLD_FILE_NUMBER="OLD_FILE_NUMBER";
/** The next of kin is kept as one contact, "name (relationship) · phone" (Register patient writes it so): the three parts, read back. */
export function kinParts(value:string):{name:string;relation:string;phone:string}{
 const parts=value.split(" · "),phoneOnly=parts.length===1&&/^[+\d][\d\s().\/-]*$/.test(parts[0].trim());
 const who=phoneOnly?"":parts[0].trim(),m=/^(.*?)\s*\(([^()]*)\)$/.exec(who);
 return {name:m?m[1].trim():who,relation:m?m[2].trim():"",phone:phoneOnly?parts[0].trim():parts.slice(1).join(" · ").trim()};
}
const kinValue=(name:string,relation:string,phone:string)=>{const n=name.trim(),r=relation.trim();return [n&&r?n+" ("+r+")":n||r,phone.trim()].filter(Boolean).join(" · ");};
/** What the record holds besides the registered details, as the patient panel shows it: next of kin, town, identity document. */
type Rest={kin?:AttributeItem;addr?:AttributeItem;doc?:AttributeItem;codes:GovernedCode[];kn:string;kr:string;kp:string;ct:string;ci:string;cdn:string;cis:string};
function restOf(items:AttributeItem[],codes:GovernedCode[]):Rest{
 const kin=items.find(i=>i.kind==="CONTACT"&&KIN_USE.test(i.code??"")),addr=items.find(i=>i.kind==="ADDRESS"),doc=items.find(i=>i.kind==="IDENTIFIER"&&i.code!==OLD_FILE_NUMBER);
 const k=kinParts(kin?.fields.value??"");
 return {kin,addr,doc,codes,kn:k.name,kr:k.relation,kp:k.phone,ct:addr?.fields.locality||addr?.fields.line1||"",ci:doc?.code??"",cdn:doc?.fields.value??"",cis:doc?.fields.issuer??""};
}
/** Correct details, as drawn: Full name, Date of birth, Sex, Language, Phone, Reason, I checked this with the patient; Save. Since the launch test of
 *  28 Dec 2026 also what the patient panel shows and nobody could change after registration: next of kin, town and identity document. Each is a
 *  registry attribute: the new value is added, then the one it replaces is ended (the change history keeps it), exactly as the phone is. */
export function CorrectForm({patientId,detail,phone,t,onDone}:{patientId:string;detail:Detail;phone:string;t:WT;onDone:(saved:boolean)=>void}){
 const [f,setF]=useState({cn:detail.legalName??"",cd:dmy(detail.dateOfBirth),ca:detail.dateOfBirth||detail.estimatedAgeYears==null?"":String(detail.estimatedAgeYears),cs:detail.administrativeSex==="female"||detail.administrativeSex==="male"?detail.administrativeSex:"",cl:detail.language==="en"?"en":"fr",cp:phone,cr:"",ck:false,kn:"",kr:"",kp:"",ct:"",ci:"",cdn:"",cis:""});
 const lang:Lang=(t as unknown)===W.fr?"fr":"en";
 // Read once when the form opens. Until it is read these fields are not shown, so an empty box is never taken for "remove it".
 const [rest,setRest]=useState<Rest|null|"failed">(null);const [at,setAt]=useState<{k:string;text:string}|null>(null);
 const partKeys=useRef(new Map<string,string>()),partsDone=useRef(new Set<string>());
 useEffect(()=>{let live=true;void Promise.all([bff<{items:AttributeItem[]}>("registry","GET","attributes/"+patientId),bff<{items:GovernedCode[]}>("registry","GET","attribute-codes")]).then(([a,c])=>{
  if(!live)return;if(!a.ok||!Array.isArray(a.data?.items)){setRest("failed");return;}
  const r=restOf(a.data.items,c.ok&&Array.isArray(c.data?.items)?c.data.items:[]);setRest(r);
  setF(s=>({...s,kn:r.kn,kr:r.kr,kp:r.kp,ct:r.ct,ci:r.ci,cdn:r.cdn,cis:r.cis}));});return()=>{live=false;};},[patientId]);
 const readDocTypes=rest&&rest!=="failed"?activeCodes(rest.codes,"IDENTIFIER").filter(c=>c.code!==OLD_FILE_NUMBER):[],docTypes=readDocTypes.length?readDocTypes:STANDARD_DOCUMENT_TYPES;
 const docType=docTypes.find(c=>c.code===f.ci);
 const [busy,setBusy]=useState(false),[error,setError]=useState("");const key=useRef<{k:string;id:string}|null>(null),addKey=useRef<{k:string;id:string}|null>(null),kept=useRef("");
 const set=(k:keyof typeof f)=>(v:string|boolean)=>{setF(s=>({...s,[k]:v}));setError("");setAt(null);};
 /** One attribute replaced: the new value is added (once, also after a second Save), then the value it replaces is ended. "" when done, else the words of the refusal. */
 async function replace(slot:string,body:Record<string,string>|null,old:AttributeItem|undefined,reasonCode:string):Promise<string>{
  const k=slot+JSON.stringify(body);
  if(body&&!partsDone.current.has(k)){
   if(!partKeys.current.has(k))partKeys.current.set(k,uuidV4());
   const s=await bff("registry","POST","attributes/"+patientId,{body:{...body,commandId:partKeys.current.get(k)!}});
   if(!s.ok)return documentRefusal(s.error,lang)?.text??(s.status===403?t.forbidden:t.unknown);
   partsDone.current.add(k);
  }
  if(old&&!partsDone.current.has("end"+old.attributeId)){
   if(!(await bff("registry","POST","attribute-retire/"+old.attributeId,{body:{commandId:uuidV4(),reasonCode}})).ok)return t.oldValueKept;
   partsDone.current.add("end"+old.attributeId);
  }
  return "";
 }
 /** Corrects a patient's details. The box must be ticked and a reason given; the governed reason code follows from the fields that changed. */
 async function run(){
  if(!f.cn.trim()){setError(t.need+t.fullName);return;}if(!f.cs){setError(t.need+t.sex);return;}if(!f.cr){setError(t.need+t.reason);return;}
  if(!f.ck){setError(t.tick);return;}
  const dob=f.cd.trim()?isoOf(f.cd):null;if(f.cd.trim()&&!dob){setError(t.badDob);return;}
  // R4: a new phone number is checked before anything is sent; the number already on the record is left as it is.
  if(f.cp.trim()!==phone&&phoneProblem(f.cp)){setError(t.badPhone);return;}
  // Next of kin, town and identity document: only what was changed is sent, and it is checked before anything is.
  const had=rest&&rest!=="failed"?rest:null;
  const kinNew=kinValue(f.kn,f.kr,f.kp),kinCh=!!had&&kinNew!==kinValue(had.kn,had.kr,had.kp),townCh=!!had&&f.ct.trim()!==had.ct.trim();
  const docCh=!!had&&(f.ci!==had.ci||f.cdn.trim()!==had.cdn.trim()||f.cis.trim()!==had.cis.trim());
  if(kinCh&&f.kp.trim()&&f.kp.trim()!==had!.kp&&phoneProblem(f.kp)){setError(t.badPhone);setAt({k:"kp",text:t.badPhone});return;}
  if(docCh){if(!f.ci){setError(t.need+t.idType);return;}if(!f.cdn.trim()){setError(t.need+t.idNumber);return;}if(docType?.issuerRequired&&!f.cis.trim()){setError(t.need+t.idIssuer);return;}}
  // A birth date is exact, an age is about: only one of the two is kept.
  const age=dob||!f.ca.trim()?null:Number(f.ca.trim());if(age!==null&&!(Number.isInteger(age)&&age>=0&&age<=130)){setError(t.badAge);return;}
  const nameCh=f.cn.trim()!==(detail.legalName??""),dobCh=(dob??null)!==(detail.dateOfBirth??null),sexCh=f.cs!==(detail.administrativeSex??""),langCh=f.cl!==detail.language,ageCh=age!==(detail.dateOfBirth?null:detail.estimatedAgeYears??null);
  // The drawn reasons map to the governed change reasons; "Document shown" names the field that changed.
  const reasonCode=f.cr==="0"?"NAME_CORRECTION":f.cr==="3"?"DATA_ENTRY_ERROR":f.cr==="2"?(langCh&&!nameCh&&!dobCh&&!sexCh&&!ageCh?"LANGUAGE_UPDATE":"DATA_ENTRY_ERROR")
   :nameCh?"NAME_CORRECTION":dobCh?"DOB_CORRECTION":sexCh?"SEX_CORRECTION":"DATA_ENTRY_ERROR";
  if(!CHANGE_REASONS.some(c=>c.code===reasonCode))return;
  setBusy(true);setError("");
  try{
   if(nameCh||dobCh||sexCh||langCh||ageCh){
    const body={expectedRevision:detail.revision,correction:detail.identityStatus==="VERIFIED"&&(nameCh||dobCh||sexCh),reasonCode,legalName:f.cn.trim(),dateOfBirth:dob,estimatedAgeYears:age,
     birthInformation:dob?"KNOWN":age!==null?"ESTIMATED_AGE":"UNKNOWN",language:f.cl,administrativeSex:f.cs};
    const k=JSON.stringify(body);if(key.current?.k!==k)key.current={k,id:uuidV4()};
    // Kept already when only the phone step failed: a second Save does not send the details again.
    const r=kept.current===k?null:await bff("registry","POST","demographics/"+patientId,{body:{commandId:key.current.id,...body},idempotencyKey:key.current.id});
    if(r&&!r.ok){setError(r.status===409||r.status===412?t.stale:r.status===403?(body.correction?t.askCorrection:t.forbidden):t.unknown);return;}
    kept.current=k;
   }
   if(f.cp.trim()&&f.cp.trim()!==phone){
    const codes=await bff<{items:GovernedCode[]}>("registry","GET","attribute-codes");
    const list=codes.ok&&Array.isArray(codes.data?.items)?codes.data.items:[];
    const own=activeCodes(list,"CONTACT").find(c=>/phone|mobile|t[eé]l/i.test(c.code+" "+c.labelEn)&&!/kin|proche|next|guardian/i.test(c.code+" "+c.labelEn));
    const body=own?attributeBody({...EMPTY_FORM,kind:"CONTACT",code:own.code,value:f.cp.trim()},list,""):null;
    if(!body){setError(t.unknown);return;}
    // The same number keeps its command id, so a second Save after a failure adds it once.
    if(addKey.current?.k!==f.cp.trim())addKey.current={k:f.cp.trim(),id:uuidV4()};
    const s=await bff("registry","POST","attributes/"+patientId,{body:{...body,commandId:addKey.current.id}});if(!s.ok){setError(t.unknown);return;}
    // The number it replaces is ended, so calls no longer go to it; the change history keeps it. The next of kin's own contact is another type.
    if(phone){
    const had=await bff<{items:AttributeItem[]}>("registry","GET","attributes/"+patientId);
    const old=had.ok&&Array.isArray(had.data?.items)?had.data.items.filter(i=>i.kind==="CONTACT"&&i.code===body.code&&i.fields.value===phone):null;
    for(const i of old??[])if(!(await bff("registry","POST","attribute-retire/"+i.attributeId,{body:{commandId:uuidV4(),reasonCode:"PHONE_REPLACED"}})).ok){setError(t.oldPhoneKept);return;}
    if(!old){setError(t.oldPhoneKept);return;}
    }
   }
   if(had&&kinCh){
    // The type the next of kin was kept under, or the hospital's own type for it. An emptied next of kin is ended.
    const use=activeCodes(had.codes,"CONTACT"),code=use.find(c=>c.code===had.kin?.code)?.code??use.find(c=>KIN_USE.test(c.code+" "+c.labelEn))?.code;
    if(kinNew&&!code){setError(t.noKinType);return;}
    const e=await replace("kin",kinNew?{kind:"CONTACT",code:code!,value:kinNew}:null,had.kin,"NEXT_OF_KIN_CORRECTED");if(e){setError(e);return;}
   }
   if(had&&townCh){
    // The town is written where the record already keeps it (the locality, or the first line of an older address); the rest of the address stays.
    const o:Record<string,string>=had.addr?.fields??{},field=!o.locality&&o.line1?"line1":"locality";
    const form={...EMPTY_FORM,kind:"ADDRESS" as const,line1:o.line1??"",line2:o.line2??"",locality:o.locality??"",region:o.region??"",postalCode:o.postalCode??"",country:o.country??""};form[field]=f.ct.trim();
    const body=f.ct.trim()?attributeBody(form,had.codes,""):null;
    const e=await replace("town",body,had.addr,"ADDRESS_CORRECTED");if(e){setError(e);return;}
   }
   if(had&&docCh){
    const body:Record<string,string>={kind:"IDENTIFIER",code:f.ci,value:f.cdn.trim(),...(f.cis.trim()?{issuer:f.cis.trim()}:{})};
    const e=await replace("doc",body,had.doc,"IDENTITY_DOCUMENT_CORRECTED");
    if(e){setError(e);if(e===DOCUMENT_TEXT[lang].inUse||e===DOCUMENT_TEXT[lang].needNumber)setAt({k:"cdn",text:e});return;}
   }
   markSaved();onDone(true);
  }finally{setBusy(false);}
 }
 return <><FormCard error={<Error text={error} need={t.need}/>} wrong={{text:error,need:t.need}} title={t.correctTitle} info={t.keptNote} data="correct" actions={<Actions t={t} ok={t.save} busy={busy} onCancel={()=>onDone(false)} onRun={()=>void run()}/>}>
  <Text label={t.fullName} value={f.cn} onChange={set("cn")}/><Text label={t.dob} value={f.cd} onChange={x=>set("cd")(typeDateInput(f.cd,x,"date",{}))}/>
  {f.cd.trim()?null:<Text label={t.ageKnown} value={f.ca} onChange={set("ca")}/>}
  <Sel t={t} label={t.sex} value={f.cs} onChange={set("cs")} options={[["female",t.female],["male",t.male]]}/>
  <Sel t={t} label={t.language} value={f.cl} onChange={set("cl")} options={[["en",t.english],["fr","Français"]]}/>
  <Field label={t.phone}><PhoneInput className="in" value={f.cp} onValueChange={set("cp")} aria-label={t.phone}/></Field>
  {rest===null?<Note>{t.restReading}</Note>:rest==="failed"?<Note>{t.restUnread}</Note>:<>
   <Text id="correct-kin" label={t.kin} value={f.kn} onChange={set("kn")}/><Text id="correct-kin-relation" label={t.kinRelation} value={f.kr} onChange={set("kr")}/>
   <Field label={t.kinPhone} error={at?.k==="kp"?at.text:undefined}><PhoneInput id="correct-kin-phone" className="in" value={f.kp} onValueChange={set("kp")} aria-label={t.kinPhone}/></Field>
   <Text id="correct-town" label={t.town} value={f.ct} onChange={set("ct")}/>
   <Sel t={t} id="correct-id-type" label={t.idType} value={f.ci} onChange={set("ci")} options={[...docTypes,...(f.ci&&!docType?[{code:f.ci,labelEn:f.ci,labelFr:f.ci}]:[])].map(c=>[c.code,lang==="fr"?c.labelFr:c.labelEn] as [string,string])}/>
   <CorrectDocNumber label={t.idNumber} value={f.cdn} onChange={set("cdn")} error={at?.k==="cdn"?at.text:undefined}/>
   {docType?.issuerRequired&&<Text id="correct-id-issuer" label={t.idIssuer} value={f.cis} onChange={set("cis")}/>}
  </>}
  <Sel t={t} label={t.reason} value={f.cr} onChange={set("cr")} options={t.correctReasons.map((x,k)=>[String(k),x] as [string,string])}/>
  <Field label={t.checked} wide check><input type="checkbox" checked={f.ck} onChange={e=>set("ck")(e.target.checked)}/></Field>
</FormCard></>;
}
/** The number of the identity document: what is wrong with it (already on another record, missing) stands under the field itself. */
function CorrectDocNumber({label,value,onChange,error}:{label:string;value:string;onChange:(v:string)=>void;error?:string}){
 const wrong=useFieldWrong(label);
 return <Field label={label} error={error??wrong}><input id="correct-id-number" className="in" type="text" value={value} aria-label={label} autoComplete="off" onChange={e=>onChange(e.target.value)}/></Field>;
}
const EVIDENCE_CODES=["NATIONAL_ID","PASSPORT","BIRTH_CERTIFICATE","DRIVING_LICENCE","RESIDENCE_PERMIT","SIGNED_DECLARATION"];
/** The evidence kind a recorded identity document stands for: the hospital's own document codes are matched by what they name. Unknown: the clerk picks. */
export function evidenceOfDocument(code:string):string{
 const c=code.toUpperCase();
 if(EVIDENCE_CODES.includes(c))return c;
 return /PASSPORT|PASSEPORT/.test(c)?"PASSPORT":/BIRTH|NAISSANCE/.test(c)?"BIRTH_CERTIFICATE":/DRIV|PERMIS/.test(c)?"DRIVING_LICENCE":/RESIDEN|SEJOUR/.test(c)?"RESIDENCE_PERMIT":/NATIONAL|(?:^|[^A-Z])(?:CNI|NIC)(?:$|[^A-Z])|IDENTITY_CARD|ID_CARD/.test(c)?"NATIONAL_ID":"";
}
/** Verify identity, as drawn: Evidence, Number on the evidence; Verify. The document typed at registration stands ready in both boxes: the clerk
 *  compares it with the document in hand and confirms, and does not type it again. A box the clerk already touched is left as it is. */
export function VerifyForm({patientId,detail,t,onDone}:{patientId:string;detail:Detail;t:WT;onDone:(saved:boolean)=>void}){
 const [ev,setEv]=useState(""),[no,setNo]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [fromRecord,setFromRecord]=useState(false),touched=useRef(false);
 useEffect(()=>{let live=true;void bff<{items:AttributeItem[]}>("registry","GET","attributes/"+patientId).then(a=>{
  if(!live||touched.current||!a.ok||!Array.isArray(a.data?.items))return;
  const doc=restOf(a.data.items,[]).doc,number=doc?.fields.value?.trim()??"";
  if(!doc||!number)return;
  setEv(evidenceOfDocument(doc.code??""));setNo(number);setFromRecord(true);});return()=>{live=false;};},[patientId]);
 /** Marks the identity as verified by a document. The kind and number of the document are required. */
 async function run(){
  if(!ev){setError(t.need+t.evidence);return;}
  if(!no.trim()){setError(t.need+t.evNo);return;}
  const ref=evidenceRef(ev,no);if(!ref||!evidence.test(ref)){setError(t.badEvidence);return;}
  setBusy(true);setError("");
  const intent="verify|"+patientId+"|"+detail.revision+"|"+ref,commandId=clientIntents.id(requestIntent("POST","registry/verify/"+patientId,{intent}));
  const r=await bff("registry","POST","verify/"+patientId,{body:{commandId,expectedRevision:detail.revision,evidenceRef:ref},idempotencyKey:commandId});
  clientIntents.settle(requestIntent("POST","registry/verify/"+patientId,{intent}),r.status);
  setBusy(false);
  // Refused because the same person registered the patient: said so, not "someone changed this record".
  if(!r.ok){setError(r.error==="maker_checker_same_person"?t.otherVerifies:r.status===409||r.status===412?t.stale:r.status===403?t.forbidden:t.unknown);return;}
  markSaved();onDone(true);
 }
 return <><FormCard error={<Error text={error} need={t.need}/>} wrong={{text:error,need:t.need}} title={t.verifyTitle} data="verify" actions={<Actions t={t} ok={t.verify} busy={busy} onCancel={()=>onDone(false)} onRun={()=>void run()}/>}>
  <Sel t={t} label={t.evidence} value={ev} onChange={v=>{touched.current=true;setEv(v);setError("");}} options={t.evidences.map((x,k)=>[EVIDENCE_CODES[k],x] as [string,string])}/>
  <Text label={t.evNo} value={no} onChange={v=>{touched.current=true;setNo(v);setError("");}}/>
  {fromRecord&&<p className="cx-note" role="note" data-reception-verify-from-record>{(t as unknown)===W.fr?"Repris de l’enregistrement. Comparez avec la pièce présentée, puis vérifiez.":"Taken from the registration. Compare it with the document in hand, then verify."}</p>}
</FormCard></>;
}
type Cand={patientId:string;identityStatus?:string};
type MergeAsked={sourcePatientId:string;targetPatientId:string;status:string;decidedAt?:string|null;decisionReason?:string|null};
/** Possible duplicates (the registry's duplicate candidates), each with the drawn Ask to merge: the registry's merge request, which keeps the open
 *  record and waits for a second person. The service needs an evidence reference, asked with the fields of the drawn Verify identity form. */
export function Duplicates({patientId,t,who,lang="fr"}:{patientId:string;t:WT;who:(id:string)=>ReactNode;lang?:Lang}){
 const [c,setC]=useState<Cand[]|null|"failed">(null),[refused,setRefused]=useState<MergeAsked[]>([]);
 const [from,setFrom]=useState(""),[ev,setEv]=useState(""),[no,setNo]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[asked,setAsked]=useState("");
 // A merge already asked for this record and not yet decided (the registry's lineage, open to whoever may read the record) is shown again each time
 // the record is opened; `asked` is the other record of that request.
 useEffect(()=>{let live=true;setC(null);setRefused([]);setFrom("");setAsked("");
  void Promise.all([bff<{items:Cand[]}>("registry","GET","candidates/"+patientId),bff<{merges:MergeAsked[]}>("registry","GET","lineage/"+patientId)]).then(([r,l])=>{
   if(!live)return;
   const open=l.ok&&Array.isArray(l.data?.merges)?l.data.merges.find(m=>m.status==="PENDING"):undefined;
   if(open)setAsked(open.sourcePatientId===patientId?open.targetPatientId:open.sourcePatientId);
   setRefused(l.ok&&Array.isArray(l.data?.merges)?l.data.merges.filter(m=>m.status==="REJECTED").sort((x,y)=>(y.decidedAt??"").localeCompare(x.decidedAt??"")):[]);
   setC(r.ok&&Array.isArray(r.data?.items)?r.data.items:"failed");});
  return()=>{live=false;};},[patientId]);
 /** The last answer of the records office about this pair, so the same request is not sent again without knowing it was refused. */
 const answerOn=(other:string)=>{const m=refused.find(x=>x.sourcePatientId===other||x.targetPatientId===other);
  return m&&<Note icon={X} tone="warn">{fill(t.mergeRefused,{d:m.decidedAt?dmy(facilityDay(new Date(m.decidedAt),facilityZone())):"—",n:recordNumber(other),r:m.decisionReason?codeLabel(MERGE_DECISION_REASONS,m.decisionReason,lang):"—"})}</Note>;};
 if(asked)return <Note icon={Clock} tone="warn" role="status">{fill(t.merged,{a:recordNumber(patientId),b:recordNumber(asked)})}</Note>;
 if(c===null||c==="failed")return <p className="g">{c===null?"…":t.unknown}</p>;
 if(!c.length)return <p className="g">{t.none}</p>;
 /** Asks for two records of one patient to be joined. Only the request is made here. */
 async function send(){
  if(!ev){setError(t.need+t.evidence);return;}
  const ref=evidenceRef(ev,no);if(!ref||!evidence.test(ref)){setError(t.badEvidence);return;}
  setBusy(true);setError("");
  const body={sourcePatientId:from,targetPatientId:patientId,evidenceRef:ref},intent=requestIntent("POST","registry/merge-request",body),commandId=clientIntents.id(intent);
  const r=await bff("registry","POST","merge-request",{body:{...body,commandId},idempotencyKey:commandId});
  clientIntents.settle(intent,r.status);
  setBusy(false);
  if(!r.ok){setError(r.status===403?t.forbidden:r.status===0||r.status>=500?t.unknown:t.unknown);return;}
  setAsked(from);
 }
 return <>{c.map(x=><Fragment key={x.patientId}><div className="cx-line"><span>{who(x.patientId)}</span><b>
  <button type="button" className="button-secondary" aria-expanded={from===x.patientId} onClick={()=>{setFrom(from===x.patientId?"":x.patientId);setError("");}} data-reception-merge><GitMerge aria-hidden="true"/><span>{t.askMerge}</span></button></b></div>{answerOn(x.patientId)}</Fragment>)}
  {from&&<><FormCard error={<Error text={error} need={t.need}/>} wrong={{text:error,need:t.need}} title={t.mergeTitle} info={t.mergeInfo} data="merge" actions={<Actions t={t} ok={t.send} busy={busy} onCancel={()=>setFrom("")} onRun={()=>void send()}/>}>
   <Sel t={t} label={t.evidence} value={ev} onChange={v=>{setEv(v);setError("");}} options={t.evidences.map((x,k)=>[EVIDENCE_CODES[k],x] as [string,string])}/>
   <Text label={t.evNo} value={no} onChange={v=>{setNo(v);setError("");}}/>
 </FormCard></>}
 </>;
}
/** One line of the change history (GET change-history/{id}): the OLD values that were replaced, or who verified the identity on what evidence. */
type Change={kind:"DETAILS_CHANGED"|"PHONE_CHANGED"|"IDENTITY_VERIFIED";at:string;actorId:string;reasonCode?:string|null;legalName?:string|null;dateOfBirth?:string|null;estimatedAgeYears?:number|null;administrativeSex?:string|null;phone?:string|null;evidenceKind?:string|null;/** The person who registered the patient verified too: the hospital allows it. */onePerson?:boolean};
/**
 * The drawn change history: "<date> <time> <name>: <old name>, <old date of birth>, <old sex>, <old phone> changed (<reason>)" and
 * "<date> identity verified by <name> (<evidence>)". A value that was not recorded, or that this role may not read, is a dash.
 * nameOf: the staff name behind an account reference. The list is read again whenever the record is.
 */
export function ChangeHistory({patientId,detail,t,lang,nameOf}:{patientId:string;detail:Detail|null|"failed";t:WT;lang:Lang;nameOf?:(ref:string)=>string}){
 const [items,setItems]=useState<Change[]|null|"failed">(null);
 useEffect(()=>{let live=true;if(detail)void bff<{items:Change[]}>("registry","GET","change-history/"+patientId).then(r=>{if(live)setItems(r.ok&&Array.isArray(r.data?.items)?r.data.items:"failed");});return()=>{live=false;};},[patientId,detail]);
 if(items===null||items==="failed")return <p className="g">{items===null?"…":t.historyFailed}</p>;
 if(!items.length)return <p className="g">{t.noChanges}</p>;
 const reason=(c?:string|null)=>{const x=CHANGE_REASONS.find(r=>r.code===c);return x?(lang==="fr"?x.fr:x.en):c||"—";};
 const proof=(c?:string|null)=>{if(!c)return "—";const k=EVIDENCE_CODES.indexOf(c);return k<0?codeLabel(EVIDENCE_KINDS,c,lang):t.evidences[k];};
 const born=(x:Change)=>dmy(x.dateOfBirth)||(x.estimatedAgeYears!=null?fill(t.ageAbout,{n:String(x.estimatedAgeYears)}):"—");
 return <>{items.map((x,k)=>{const by=nameOf?.(x.actorId)||"—",day=dmy(facilityDay(x.at,facilityZone()));
  return <div key={x.kind+x.at+k} className="cx-line" data-reception-change={x.kind}><span>{x.kind==="IDENTITY_VERIFIED"?day+" "+fill(t.verifiedBy,{n:by,e:proof(x.evidenceKind)})+(x.onePerson===true?lang==="fr"?", qui a aussi enregistré le patient":", who also registered the patient":"")
   :day+" "+showTime(x.at,{part:"time"})+" "+by+": "+(x.kind==="PHONE_CHANGED"?fill(t.changedPhone,{o:x.phone||"—"})
    :fill(t.changedOld,{o:[x.legalName||"—",born(x),sexShort(x.administrativeSex,lang)||"—",x.phone||"—"].join(", "),r:reason(x.reasonCode)}))}</span></div>;})}</>;
}

/* ---------------- Check-in points: the drawn five steps ---------------- */
type Question={questionId:string;pointId:string|null;position:number;promptEn:string;promptFr:string;answerKind:string;required:boolean;active:boolean;revision:number};
const PREGNANCY={promptEn:"Are you pregnant?",promptFr:"Êtes-vous enceinte ?"};
const isPregnancy=(q:Question)=>q.answerKind==="YES_NO"&&q.promptEn.trim().toLowerCase()===PREGNANCY.promptEn.toLowerCase();
type Draft={n:string;fr:string;dept:string;block:string;floor:string;dn:string;doc:string;nurse:string};
/* Blocks, floors and departments of a check-in point are hospital settings (m01.reception.*), read with useReceptionSettings(). */
const pointCode=(name:string)=>{const c=name.normalize("NFD").replace(/[̀-ͯ]/g,"").toUpperCase().replace(/[^A-Z0-9]+/g,"_").replace(/^[^A-Z]+|_+$/g,"").slice(0,40);return /^[A-Z][A-Z0-9_]{1,39}$/.test(c)?c:"POINT_"+c.slice(0,30);};
/**
 * New check-in point and Edit check-in point, as drawn (wizard()): Point, Location, Team, Questions, Review. Saves through the points' own commands:
 * the point (names, department, open), its door (block, floor, door) and its doctor and assisting nurse. A session that may not manage points sees
 * nothing to press: the page head switches New point and the row's Edit off.
 */
/** waiting: how many people wait or are called at the edited point now; they are told of on Review, because their phones show the place. */
export function PointWizard({point,points,waiting=0,lang,t,onDone}:{point?:Point;points:Point[];waiting?:number;lang:Lang;t:WT;onDone:(message:string|null)=>void}){
 const places=useReceptionSettings(),word=(o:ReceptionOption)=>lang==="fr"?o.fr:o.en;
 const place=usePointPlace(point?.pointId??"",point?.revision??0);
 const doc0=point?.staff.find(s=>s.role==="DOCTOR"),nurse0=point?.staff.find(s=>s.role==="NURSE");
 const old:Draft|null=point?{n:point.nameEn,fr:point.nameFr,dept:point.department,block:place?.block??"",floor:place?.floor??"",dn:place?.door??"",doc:doc0?.staffId??"",nurse:nurse0?.staffId??""}:null;
 const [d,setD]=useState<Draft>(old??{n:"",fr:"",dept:"",block:"",floor:"",dn:"",doc:"",nurse:""});
 useEffect(()=>{if(old&&place)setD(x=>({...x,block:x.block||old.block,floor:x.floor||old.floor,dn:x.dn||old.dn}));// eslint-disable-next-line react-hooks/exhaustive-deps
 },[place]);
 const [step,setStep]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState("");
 // dutyOnly: the server limited the list to the published roster of today (setting m03.checkInPoints.staffOnDutyOnly); the sentence says which it is.
 const [staff,setStaff]=useState<Practitioner[]|null>(null),[dutyOnly,setDutyOnly]=useState(false),[staffFailed,setStaffFailed]=useState(false),[doors,setDoors]=useState<Map<string,{block?:string|null;floor?:string|null;door?:string|null}>|null>(null);
 useEffect(()=>{let live=true;void request<{practitioners:Practitioner[];limitedToDuty?:boolean}>(STAFF_PATH+"?duty=today").then(r=>{if(!live)return;
   setStaff(r.ok&&Array.isArray(r.data.practitioners)?r.data.practitioners:[]);setStaffFailed(!r.ok);setDutyOnly(r.ok&&r.data.limitedToDuty===true);});
  void readPlaces(false).then(m=>{if(live)setDoors(m as typeof doors);});return()=>{live=false;};},[]);
 // "Are you pregnant?" is one of the point's own yes/no check-in questions; ticking it adds (or switches on) that question for this point.
 const [asks,setAsks]=useState<Question[]>([]),[preg,setPreg]=useState(!point);   // ticked at the start of a new point, as drawn
 useEffect(()=>{let live=true;void call<{questions:Question[]}>("/questions").then(r=>{if(!live||!r.ok||!Array.isArray(r.data.questions))return;
  setAsks(r.data.questions);if(point)setPreg(r.data.questions.some(q=>q.active&&q.pointId===point.pointId&&isPregnancy(q)));});return()=>{live=false;};},[point]);
 const asked=point?asks.find(q=>q.pointId===point.pointId&&isPregnancy(q)):undefined;
 const set=(k:keyof Draft)=>(v:string)=>{setD(s=>({...s,[k]:v}));setError("");};
 const nameOf=(id:string)=>staff?.find(s=>s.practitionerId===id)?.displayName??point?.staff.find(s=>s.staffId===id)?.displayName??"";
 function check(k:number){
  if(k===0&&(!d.n.trim()||!d.fr.trim()||!d.dept))return t.needNames;
  if(k===1){if(!d.block||!d.floor||!d.dn.trim())return t.needPlace;
   // Said here: the point is created before its door is sent, so a door refused by the service would leave a point without a place.
   const bad=doorRefusal(d.dn,lang);if(bad)return bad;
   for(const [id,p] of doors??new Map())if(id!==point?.pointId&&p?.block===d.block&&p?.floor===d.floor&&p?.door===d.dn.trim())return t.doorUsed;}
  // With nobody to choose, the point is made without its doctor (shown as "No doctor" in the list) and the doctor is added later.
  if(k===2&&!d.doc&&staff?.length!==0)return t.needDoctor;
  if(k===2){const o=points.find(p=>p.pointId!==point?.pointId&&p.active&&(p.staff??[]).some(s=>s.role==="DOCTOR"&&s.staffId===d.doc));
   if(o)return fill(t.doctorBusy,{n:nameOf(d.doc),p:lang==="fr"?o.nameFr:o.nameEn});}
  return "";
 }
 const LAB:[keyof Draft,string][]=[["n",t.nameEn],["fr",t.nameFr],["dept",t.dept],["block",t.block],["floor",t.floor],["dn",t.doorShort],["doc",t.doctor],["nurse",t.nurse]];
 const changed:string[]=old?LAB.map(([k])=>k).filter(k=>String(old[k])!==String(d[k])):[];
 if(point&&preg!==!!asked?.active)changed.push("preg");
 // Department, block and floor are stored as codes: Review shows the words of the hospital's lists in the screen's language.
 const LISTS:Partial<Record<keyof Draft,ReceptionOption[]>>={dept:places.departments,block:places.blocks,floor:places.floors};
 const show=(k:keyof Draft)=>{if(k==="doc"||k==="nurse")return nameOf(d[k])||(k==="nurse"?t.noneOpt:staff?.length===0?t.doctorLater:"");const o=LISTS[k]?.find(x=>x.code===d[k]);return o?word(o):d[k];};
 /** The register's people of one profession; the person already at the point always stays. When no profession code of the register matches
  *  (each hospital names its own), everyone is listed rather than nobody. The server still decides who may be assigned. */
 const staffFor=(codes:RegExp,kept:string):[string,string][]=>{const all=staff??[],own=all.filter(s=>codes.test((s.professionCode??"").toUpperCase()));
  const list=(own.length?all.filter(s=>own.includes(s)||s.practitionerId===kept):all).map((s):[string,string]=>[s.practitionerId,s.displayName]);
  // The person already at the point stays in the list when off duty today.
  return !kept||!staff||list.some(([id])=>id===kept)?list:[[kept,nameOf(kept)||"—"],...list];};
 const intents=useRef<Record<string,string>>({});
 /** Sends one consultation point command with its kept key. */
 const send=async(path:string,body:unknown)=>{
  const intent=requestIntent("POST",POINTS_BASE+path,body),k=(intents.current[intent]??=clientIntents.id(intent));
  const r=await request<{pointId?:string}>(POINTS_BASE+path,{body,headers:{...csrfHeader(),"Idempotency-Key":k}});
  clientIntents.settle(intent,r.ok?200:r.status);return r;
 };
 /** Saves the point first, then the steps that depend on it. The point is read again after the first step because the next ones need its new revision. */
 async function save(){
  for(let k=0;k<3;k++){const m=check(k);if(m){setStep(k);setError(m);return;}}
  setBusy(true);setError("");
  try{
   const names={nameEn:d.n.trim(),nameFr:d.fr.trim(),department:d.dept};
   const r=point?await send("/points/"+point.pointId,{expectedRevision:point.revision,...names,active:point.active}):await send("/points",{code:pointCode(d.n),...names});
   if(!r.ok){setError(r.status===409?t.stale:r.status===403?t.forbidden:t.unknown);return;}
   const id=point?.pointId??r.data.pointId;
   if(!id||!uuid.test(id)){setError(t.unknown);return;}
   const fresh=await request<{points:Point[]}>(POINTS_BASE+"/points");
   const rev=fresh.ok?fresh.data.points.find(p=>p.pointId===id)?.revision??0:0;
   const door=await send("/points/"+id+"/door",{expectedRevision:rev,door:d.dn.trim(),block:d.block,floor:d.floor});
   if(!door.ok){setError(t.unknown);return;}
   for(const [role,want,had] of [["DOCTOR",d.doc,doc0?.staffId??""],["NURSE",d.nurse,nurse0?.staffId??""]] as const){
    if(want===had)continue;
    if(had){const x=await send("/points/"+id+"/staff-removal",{staffId:had,role});if(!x.ok){setError(t.unknown);return;}}
    if(want){const x=await send("/points/"+id+"/staff",{staffId:want,role,displayName:nameOf(want)});if(!x.ok){setError(t.unknown);return;}}
   }
   if(preg!==!!asked?.active){
    const x=asked?await call("/questions/"+asked.questionId,{expectedRevision:asked.revision,position:asked.position,promptEn:asked.promptEn,promptFr:asked.promptFr,answerKind:"YES_NO",required:asked.required,active:preg})
     :await call("/questions",{commandId:(intents.current.pregnancy??=uuidV4()),pointId:id,position:Math.min(99,1+Math.max(0,...asks.map(q=>q.position))),...PREGNANCY,answerKind:"YES_NO",required:false});
    if(!x.ok){setError(x.status===403?t.forbidden:t.unknown);return;}
   }
   await readPlaces(true);
   markSaved();   // every step of the wizard answered 2xx
   onDone(fill(point?t.savedMsg:t.createdMsg,{n:names.nameEn}));
  }finally{setBusy(false);}
 }
 const sel=(k:keyof Draft,label:string,opts:[string,string][],noneLabel?:string)=><Field label={label}><select className="in" value={d[k]} onChange={e=>set(k)(e.target.value)} data-point-field={({dept:"department",block:"block",floor:"floor",doc:"staff"} as Record<string,string>)[k]}>
  <option value="">{noneLabel??t.choose}</option>{opts.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></Field>;
 const body=[
  ()=><div className="cx-fields"><Text field="nameEn" label={t.nameEn+" *"} value={d.n} onChange={set("n")}/><Text field="nameFr" label={t.nameFr+" *"} value={d.fr} onChange={set("fr")}/>
   {sel("dept",t.dept+" *",places.departments.map(o=>[o.code,word(o)] as [string,string]))}</div>,
  ()=><div className="cx-fields">{sel("block",t.block+" *",places.blocks.map(o=>[o.code,word(o)] as [string,string]))}{sel("floor",t.floor+" *",places.floors.map(o=>[o.code,word(o)] as [string,string]))}<Text field="door" label={t.door+" *"} value={d.dn} onChange={set("dn")}/></div>,
  ()=><><div className="cx-fields">{sel("doc",t.doctor+(staff?.length===0?"":" *"),staffFor(/DOCTOR|PHYSICIAN|SURGEON|MEDECIN/,d.doc))}{sel("nurse",t.nurse,staffFor(/NURSE|MIDWIFE|INFIRMI|SAGE_FEMME/,d.nurse),t.noneOpt)}</div><p className="g">{staffFailed?t.staffUnread:staff?.length===0?t.noStaffYet:dutyOnly?t.onDuty:t.onDutyAll}</p></>,
  ()=><><p>{t.always}</p><label className="rc-tick"><input type="checkbox" checked={preg} onChange={e=>setPreg(e.target.checked)}/>{t.pregnant}</label></>,
  ()=><><Kv rows={[...LAB.map(([k,l])=>[l,<>{show(k)}{changed.includes(k)?" "+t.changed:""}</>] as [string,ReactNode]),
    // m01.reception.reviewQuestionRow: the drawn Review has the seven card facts only; a changed answer is still shown, so nothing is saved unseen.
    ...(places.reviewQuestionRow||changed.includes("preg")?[[t.pregnantQ,(preg?t.yes:t.no)+(changed.includes("preg")?" "+t.changed:"")] as [string,ReactNode]]:[])]}/>
   {point&&<Note tone="warn">{!changed.length?t.nothingChanged:changed.some(k=>k!=="doc"&&k!=="nurse"&&k!=="preg")?t.qrSame:t.qrCard}</Note>}
   {point&&waiting>0&&changed.length>0&&<Note icon={Users} tone="urg">{fill(t.waitingSee,{n:String(waiting)})}</Note>}</>];
 return <UnsavedScope lang={lang}><div data-reception-point-wizard>
  <ol className="cx-steps">{t.steps.map((s,k)=><li key={s} className={k===step?"now":k<step?"done":undefined} data-now={k===step||undefined} data-done={k<step||undefined}>
   {point||k<step?<button type="button" className={k===step?"button-primary":"button-secondary"} onClick={()=>{setStep(k);setError("");}}>{k<step?<Check aria-hidden="true"/>:<Pencil aria-hidden="true"/>}<span>{k+1}. {s}</span></button>:<>{k+1}. {s}</>}</li>)}</ol>
  <section className="cx-card" data-point-wizard-step={step}><h2>{t.steps[step]}</h2>{body[step]()}
   <div className="cx-row end">
    {step>0&&<button type="button" className="button-secondary" onClick={()=>{setStep(step-1);setError("");}}><ArrowLeft aria-hidden="true"/><span>{t.back}</span></button>}
    {step<4?<button type="button" className="button-primary" data-point-wizard-next onClick={()=>{const m=check(step);if(m)setError(m);else setStep(step+1);}}><ArrowRight aria-hidden="true"/><span>{t.continue}</span></button>
     :<button type="button" className="button-primary" disabled={busy} onClick={()=>void save()} data-reception-save-point data-reception-run><Check aria-hidden="true"/><span>{point?t.saveChanges:t.create}</span></button>}
   </div></section>
  <Error text={error}/>
 </div></UnsavedScope>;
}

/** The drawing's toast(): one message at the foot of the screen (SavedNotice). */
export function useToast(){
 const notice=useSavedNotice();
 return {toast:<SavedNotice notice={notice} className="toast"/>,say:notice.say};
}
