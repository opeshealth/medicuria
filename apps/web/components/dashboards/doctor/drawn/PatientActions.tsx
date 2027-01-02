"use client";
/**
 * The Patients page buttons (2-doctor.html: Consent; Register patient, Health record, Emergency access), each opening a drawn drawer that
 * uses the existing working service, unchanged:
 *  - Consent: a consent directive (M32-S02) through /api/privacy/proxy/directives (one Idempotency-Key per intent, CSRF header); it starts as
 *    a draft that a second person verifies and activates (M32-S03), exactly as the privacy screen does.
 *  - Register patient: the registry's duplicate check (POST registry search, then the read of each match) and registration (POST registry
 *    register) with one command id per set of values, so a retry after a lost answer cannot register twice. Sex is male or female and required.
 *    Identity documents, contacts and address are added afterwards on the patient identity profile.
 *  - Health record: hands the chosen patient to the patient care chart (/workforce/patients/care-chart); the address carries no identifier.
 *  - Emergency access: the M33 break-glass request (/api/identity-and-access/screens/break-glass): the permissions the person may ask for,
 *    a reason of at least 10 characters, the patient concerned, the acknowledgement; the service limits the time, records every use and puts
 *    it in the review list for the next staffed shift (M33-S07). The database decides who may ask.
 * The patient of Consent, Health record and Emergency access is chosen from the patients the page shows (today's, or the search results).
 */
import {DateInput} from "../../../ui/DateInput";
import {useEffect,useMemo,useRef,useState} from "react";
import Link from "next/link";
import {Check,FileHeart,Flag,LockOpen,RefreshCw,Search,Signature,UserPlus,UserX,X} from "lucide-react";
import {refusedMessage} from "../../../../lib/clinical/server-message";
import {call as privacyCall} from "../../../../lib/privacy/client";
import {failureText} from "../../../../lib/privacy/strings";
import {toCode} from "../../../privacy/people";
import {CareConsentNotice} from "../../../privacy/CareConsentNotice";
import {bff} from "../../../../lib/clinical-bff";
import {LIVE_SEARCH_WAIT_MS,liveSearch} from "../../../../lib/registry/live-search.ts";
import {call as accessCall,SCREENS} from "../../../../lib/identity-and-access/client";
import {refusal} from "../../../identity-and-access/AccessFrame";
import {stateWord} from "../../../reliability/state-words";
import {handOffActivePatient} from "../../../../lib/patient-context/active-patient";
import {workspaceNavigationIntent} from "../../../../lib/app-shell/navigation-intent";
import {uuidV4} from "../../../../lib/uuid";
import {activeCodes,type GovernedCode} from "../../../../lib/registry/attributes";
import {DOCUMENT_TEXT,NO_DOCUMENT,STANDARD_DOCUMENT_TYPES,documentBody,documentProblem,documentRefusal,isDocument,problemText} from "../../../../lib/registry/identity-document";
import {useReceptionSettings} from "../../office/reception-kit";
import {facilityToday,showTime} from "../../../../lib/facility-profile";
import {PatientPicker} from "../../../shared-pickers/pickers";
import {PatientTaskLink} from "../../../encounters/PatientTaskLink";
import {Acts,Btn,Drawer,Field,cx,type Lang} from "./Kit";

export type Choice={id:string;name:string};
const CODE=/^[A-Z][A-Z0-9_]{1,63}$/;
const T={
 en:{patient:"Patient",choose:"Choose a patient",noPatients:"No patient is shown on the page. Search for the patient first, then open this again.",cancel:"Cancel",
  consentTitle:"Record a consent",purpose:"Purpose (in words)",recipient:"Who may receive it",operation:"What may be done",from:"Valid from",until:"Valid until",
  evidence:"Where the signed consent is filed",interpreter:"Interpreter reference (when used)",withdrawal:"Withdrawal information reference",save:"Save consent",
  consentNote:"The consent is saved as a draft; a second authorised person verifies it against its proof before it applies.",invalid:"Check the fields marked as required.",
  consentDone:"Consent recorded as a draft. It applies once verified.",window:"The end must be after the start.",
  givenBy:"Given by",decision:"Decision",signed:"Signed",refused:"Refused",witness:"Witness",explained:"What was explained: procedure, risks, alternatives",unknownPt:"Unknown emergency patient",unknownNc:"Unknown patient: leave the name empty, choose the sex you see, then Register. The record is marked provisional (unidentified emergency patient) and goes to identity reconciliation.",unknownOn:"Registering an unknown emergency patient",retry:"Try again",unknownReason:"Registered, but the provisional reason was not recorded: ",languageUsed:"Language used",langEn:"English",langFr:"French",
  noField:"Not stored yet: the consent record has no place for this yet, so it is written on the signed form filed as evidence.",
  refusalNote:"A refusal is not saved by this form yet: the consent record has no decision field. Record the refusal on the signed form and file it as evidence; a second person verifies signed consents as drafts above.",
  recorded:"Recorded for this patient",recordedNone:"No consent recorded for this patient yet.",recordedFailed:"The recorded consents could not be read.",statusWord:"State",expiresWord:"Valid until",
  registerTitle:"Register a patient",name:"Full legal name",birth:"Birth information",known:"Known",estimated:"Estimated age",unknownB:"Unknown",dob:"Date of birth",age:"Estimated age (years)",
  sex:"Sex",male:"Male",female:"Female",sexNeeded:"Select the patient's sex: male or female.",language:"Preferred language",english:"English",french:"French",
  dupTitle:"Duplicate check",dupNote:"Before a new record is created, the name and date of birth are compared with the patients already registered.",check:"Check for duplicates",
  checking:"Checking…",dupFailed:"The patient list could not be read. Nothing was registered.",dupNone:"No registered patient matches.",dupName:"Type the full name first (at least 2 letters, no digits).",
  cleared:"None of these is the same person",clearedNone:"I have asked the patient and they are not registered yet",register:"Register",
  idType:"Identity document",idNumber:"Document number",idIssuer:"Issued by",registered:"Patient registered. Add contacts and address on the patient identity profile.",openProfile:"Open identity profile",notRegistered:"Not registered: ",
  required:"Required",badDate:"Enter a past date.",badAge:"Enter a whole number of years (0 to 130).",
  recordTitle:"Open the health record",openRecord:"Open health record",recordNote:"The care chart opens on this patient. The address carries no identifier.",
  emergencyTitle:"Emergency access",perms:"Access needed",noPerms:"Your account may not ask for emergency access at this hospital.",permsFailed:"The emergency permissions could not be read.",
  reason:"What you need and why (at least 10 characters)",pinAgain:"Your PIN again",pinShort:"Enter your PIN again (at least 4 digits).",pinNc:"Checked by the sign-in service; wrong PINs count towards locking your account.",pinWrong:"Wrong PIN. Nothing was opened.",pinLocked:"Too many wrong PINs: your account is locked. Sign in again or ask an administrator.",pinDown:"The PIN cannot be checked now. Nothing was opened.",review:"Privacy officer review (what the officer sees)",justified:"Justified",question:"Question it",reviewNc:"Your own emergency accesses and their review. Nobody reviews their own access: the privacy officer decides in the access review screen.",reviewPending:"Waiting for review",reviewDue:"Review due",reviewFailed:"Your emergency access history could not be read.",reviewNone:"You have no emergency access on record.",concerned:"Patient concerned",ack:"I understand this is recorded under my name",
  activate:"Open record now",confirm:"Activate emergency access on your own account? It is recorded and reviewed afterwards.",confirmYes:"Yes, activate",
  activated:"Emergency access is active for a short time. It is recorded and will be reviewed."},
 fr:{patient:"Patient",choose:"Choisissez un patient",noPatients:"Aucun patient n’est affiché sur la page. Recherchez d’abord le patient, puis rouvrez ceci.",cancel:"Annuler",
  consentTitle:"Enregistrer un consentement",purpose:"Finalité (en mots)",recipient:"Qui peut le recevoir",operation:"Ce qui peut être fait",from:"Valable du",until:"Valable jusqu’au",
  evidence:"Où le consentement signé est classé",interpreter:"Référence de l’interprète (le cas échéant)",withdrawal:"Référence de l’information sur le retrait",save:"Enregistrer le consentement",
  consentNote:"Le consentement est enregistré comme brouillon ; une seconde personne habilitée le vérifie avec sa preuve avant qu’il s’applique.",invalid:"Vérifiez les champs obligatoires.",
  consentDone:"Consentement enregistré comme brouillon. Il s’applique une fois vérifié.",window:"La fin doit être après le début.",
  givenBy:"Donné par",decision:"Décision",signed:"Signé",refused:"Refusé",witness:"Témoin",explained:"Ce qui a été expliqué : intervention, risques, alternatives",unknownPt:"Patient d’urgence inconnu",unknownNc:"Patient inconnu : laissez le nom vide, choisissez le sexe constaté, puis Enregistrer. Le dossier est marqué provisoire (patient d’urgence non identifié) et part au rapprochement d’identité.",unknownOn:"Enregistrement d’un patient d’urgence inconnu",retry:"Réessayer",unknownReason:"Enregistré, mais le motif provisoire n’a pas été enregistré : ",languageUsed:"Langue utilisée",langEn:"Anglais",langFr:"Français",
  noField:"Pas encore enregistré : le dossier de consentement n’a pas encore de place pour ceci ; il s’écrit sur le formulaire signé classé comme preuve.",
  refusalNote:"Un refus n’est pas encore enregistré par ce formulaire : le dossier de consentement n’a pas de champ de décision. Inscrivez le refus sur le formulaire signé et classez-le comme preuve ; une seconde personne vérifie les consentements signés comme brouillons ci-dessus.",
  recorded:"Enregistrés pour ce patient",recordedNone:"Aucun consentement enregistré pour ce patient pour l’instant.",recordedFailed:"Les consentements enregistrés n’ont pas pu être lus.",statusWord:"État",expiresWord:"Valable jusqu’au",
  registerTitle:"Enregistrer un patient",name:"Nom légal complet",birth:"Naissance",known:"Connue",estimated:"Âge estimé",unknownB:"Inconnue",dob:"Date de naissance",age:"Âge estimé (années)",
  sex:"Sexe",male:"Masculin",female:"Féminin",sexNeeded:"Sélectionnez le sexe du patient : masculin ou féminin.",language:"Langue préférée",english:"Anglais",french:"Français",
  dupTitle:"Contrôle des doublons",dupNote:"Avant de créer un dossier, le nom et la date de naissance sont comparés aux patients déjà enregistrés.",check:"Rechercher les doublons",
  checking:"Recherche…",dupFailed:"La liste des patients n’a pas pu être lue. Rien n’a été enregistré.",dupNone:"Aucun patient enregistré ne correspond.",dupName:"Saisissez d’abord le nom complet (au moins 2 lettres, sans chiffres).",
  cleared:"Aucun de ces patients n’est la même personne",clearedNone:"J’ai demandé au patient : il n’est pas encore enregistré",register:"Enregistrer",
  idType:"Pièce d’identité",idNumber:"Numéro du document",idIssuer:"Délivré par",registered:"Patient enregistré. Ajoutez les contacts et l’adresse sur le profil d’identité du patient.",openProfile:"Ouvrir le profil d’identité",notRegistered:"Non enregistré : ",
  required:"Obligatoire",badDate:"Saisissez une date passée.",badAge:"Saisissez un nombre entier d’années (0 à 130).",
  recordTitle:"Ouvrir le dossier de santé",openRecord:"Ouvrir le dossier de santé",recordNote:"Le dossier de soins s’ouvre sur ce patient. L’adresse ne contient aucun identifiant.",
  emergencyTitle:"Accès d’urgence",perms:"Accès nécessaire",noPerms:"Votre compte ne peut pas demander d’accès d’urgence dans cet hôpital.",permsFailed:"Les autorisations d’urgence n’ont pas pu être lues.",
  reason:"Ce dont vous avez besoin et pourquoi (10 caractères minimum)",pinAgain:"Votre code PIN à nouveau",pinShort:"Saisissez à nouveau votre code PIN (au moins 4 chiffres).",pinNc:"Vérifié par le service de connexion ; les codes erronés comptent pour le verrouillage de votre compte.",pinWrong:"Code PIN erroné. Rien n’a été ouvert.",pinLocked:"Trop de codes PIN erronés : votre compte est verrouillé. Reconnectez-vous ou demandez à un administrateur.",pinDown:"Le code PIN ne peut pas être vérifié pour le moment. Rien n’a été ouvert.",review:"Revue du délégué à la protection des données (ce qu’il voit)",justified:"Justifié",question:"Le contester",reviewNc:"Vos propres accès d’urgence et leur revue. Personne ne revoit son propre accès : le délégué décide dans l’écran de revue des accès.",reviewPending:"En attente de revue",reviewDue:"Revue attendue avant",reviewFailed:"Votre historique d’accès d’urgence n’a pas pu être lu.",reviewNone:"Aucun accès d’urgence enregistré à votre nom.",concerned:"Patient concerné",ack:"Je comprends que ceci est enregistré à mon nom",
  activate:"Ouvrir le dossier maintenant",confirm:"Activer un accès d’urgence sur votre propre compte ? Il est enregistré puis revu.",confirmYes:"Oui, activer",
  activated:"L’accès d’urgence est actif pour une courte durée. Il est enregistré et sera revu."}
} as const;
type W=(typeof T)[keyof typeof T];

function PatientSelect({id,label,value,onChange,patients,t}:{id:string;label:string;value:string;onChange:(v:string)=>void;patients:readonly Choice[];t:W}){
 if(patients.length===0)return <p role="status">{t.noPatients}</p>;
 return <Field label={label+" *"} id={id}><select id={id} className={cx.in} value={value} onChange={e=>onChange(e.target.value)} required>
  <option value="">{t.choose}</option>{patients.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>;
}
const Err=({text}:{text:string|null|undefined})=>text?<p role="alert">{text}</p>:null;

/* ---------- Consent ---------- */
export function ConsentDrawer({lang,patients,onClose,onDone}:{lang:Lang;patients:readonly Choice[];onClose:()=>void;onDone:(m:string)=>void}){
 const t:W=T[lang];
 const [f,setF]=useState({patient:"",purpose:"",recipient:"",operation:"",from:"",until:"",evidence:"",interpreter:"",withdrawal:""});
 const [decision,setDecision]=useState<"SIGNED"|"REFUSED">("SIGNED");
 const [recorded,setRecorded]=useState<{phase:"idle"|"reading"|"ready"|"failed";rows:{purpose?:string;recipient?:string;operation?:string;status:string;expires_at?:string}[]}>({phase:"idle",rows:[]});
 useEffect(()=>{if(!f.patient){setRecorded({phase:"idle",rows:[]});return;}
  let live=true;setRecorded({phase:"reading",rows:[]});
  void privacyCall<{subject_ref?:string;purpose?:string;recipient?:string;operation?:string;status:string;expires_at?:string}[]>("GET","directives",{query:{limit:100,subjectRef:f.patient.toLowerCase()}}).then(r=>{
   if(!live)return;
   if(!r.ok||!Array.isArray(r.data)){setRecorded({phase:"failed",rows:[]});return;}
   setRecorded({phase:"ready",rows:r.data.filter(x=>typeof x.subject_ref==="string"&&x.subject_ref.toLowerCase()===f.patient.toLowerCase())});});
  return()=>{live=false;};},[f.patient]);
 const [tried,setTried]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const set=(k:keyof typeof f)=>(e:{target:{value:string}})=>setF(s=>({...s,[k]:e.target.value}));
 const windowOk=!!f.from&&!!f.until&&Date.parse(f.until)>Date.parse(f.from);
 const ref=(v:string)=>!v.trim()||v.trim().length>=3&&v.length<=160;
 const ok=!!f.patient&&[f.purpose,f.recipient,f.operation].every(w=>CODE.test(toCode(w)))&&windowOk&&ref(f.evidence)&&ref(f.interpreter)&&ref(f.withdrawal);
 /** Saves a consent directive at the privacy service. A refusal by the patient cannot be recorded with this form; the message says so. */
 const save=async()=>{setTried(true);if(decision==="REFUSED"){setError(t.refusalNote);return;}if(!ok){setError(t.invalid);return;}
  setBusy(true);setError("");
  const r=await privacyCall<{id:string;status:string}>("POST","directives",{body:{subjectRef:f.patient,purpose:toCode(f.purpose),recipient:toCode(f.recipient),operation:toCode(f.operation),
   effectiveAt:new Date(f.from).toISOString(),expiresAt:new Date(f.until).toISOString(),evidenceRef:f.evidence.trim()||undefined,interpreterRef:f.interpreter.trim()||undefined,withdrawalRef:f.withdrawal.trim()||undefined}});
  setBusy(false);
  if(!r.ok){setError(failureText(lang,r.code));return;}
  onDone(t.consentDone);onClose();};
 const need=(v:string)=>tried&&!v.trim()?t.required:null;
 return <Drawer title={t.consentTitle} onClose={onClose} lang={lang}>
  <form className={cx.formGrid} noValidate onSubmit={e=>{e.preventDefault();void save();}}>
   <div className={cx.full}><PatientSelect id="pa-c-patient" label={t.patient} value={f.patient} onChange={v=>setF(s=>({...s,patient:v}))} patients={patients} t={t}/>
    {/* Consent for care by this hospital is recorded here and counts at once; the form below is for any other purpose. */}
    {f.patient&&<CareConsentNotice patientId={f.patient} lang={lang} source="CONSULTATION"/>}</div>
   <Field label={t.purpose+" *"} id="pa-c-purpose"><input id="pa-c-purpose" className={cx.in} value={f.purpose} onChange={set("purpose")}/><Err text={need(f.purpose)}/></Field>
   <Field label={t.recipient+" *"} id="pa-c-rec"><input id="pa-c-rec" className={cx.in} value={f.recipient} onChange={set("recipient")}/><Err text={need(f.recipient)}/></Field>
   <div className={cx.full}><Field label={t.operation+" *"} id="pa-c-op"><input id="pa-c-op" className={cx.in} value={f.operation} onChange={set("operation")}/><Err text={need(f.operation)}/></Field></div>
   <Field label={t.from+" *"} id="pa-c-from"><DateInput id="pa-c-from" type="datetime-local" className={cx.in} value={f.from} onChange={set("from")}/></Field>
   <Field label={t.until+" *"} id="pa-c-until"><DateInput id="pa-c-until" type="datetime-local" className={cx.in} value={f.until} min={f.from||undefined} onChange={set("until")}/><Err text={tried&&!windowOk?t.window:null}/></Field>
   <div className={cx.full}><Field label={t.evidence} id="pa-c-ev"><input id="pa-c-ev" className={cx.in} maxLength={160} value={f.evidence} onChange={set("evidence")}/></Field></div>
   <Field label={t.interpreter} id="pa-c-int"><input id="pa-c-int" className={cx.in} maxLength={160} value={f.interpreter} onChange={set("interpreter")}/></Field>
   <Field label={t.withdrawal} id="pa-c-wd"><input id="pa-c-wd" className={cx.in} maxLength={160} value={f.withdrawal} onChange={set("withdrawal")}/></Field>
   <Field label={t.decision} id="pa-c-decision"><select id="pa-c-decision" className={cx.in} value={decision} onChange={e=>setDecision(e.target.value as typeof decision)}>
    <option value="SIGNED">{t.signed}</option><option value="REFUSED">{t.refused}</option></select></Field>
   <Field label={t.givenBy} id="pa-c-givenby"><input id="pa-c-givenby" className={cx.in} disabled aria-describedby="pa-c-nofield"/></Field>
   <Field label={t.witness} id="pa-c-witness"><input id="pa-c-witness" className={cx.in} disabled aria-describedby="pa-c-nofield"/></Field>
   <div className={cx.full}><Field label={t.explained} id="pa-c-explained"><textarea id="pa-c-explained" className={cx.in} disabled aria-describedby="pa-c-nofield"/></Field></div>
   <Field label={t.languageUsed} id="pa-c-lang"><select id="pa-c-lang" className={cx.in} disabled aria-describedby="pa-c-nofield"><option>{t.langEn}</option><option>{t.langFr}</option></select></Field>
   <span id="pa-c-nofield" className={cx.why}>{t.noField}</span>
   {decision==="REFUSED"&&<p className={cx.full} role="note">{t.refusalNote}</p>}
   {f.patient&&<div className={cx.full}><h3>{t.recorded}</h3>
    {recorded.phase==="reading"&&<p role="status">…</p>}
    {recorded.phase==="failed"&&<p role="alert">{t.recordedFailed}</p>}
    {recorded.phase==="ready"&&(recorded.rows.length===0?<p>{t.recordedNone}</p>:<ul>{recorded.rows.map((r,i)=><li key={i}>{r.purpose??"—"} · {r.recipient??"—"} · {r.operation??"—"} · {r.status}{r.expires_at?" · "+t.expiresWord+": "+r.expires_at.slice(0,10):""}</li>)}</ul>)}
   </div>}
   <p className={cx.full}>{t.consentNote}</p>
   <div className={cx.full}><Err text={error}/><Acts><Btn icon={X} onClick={onClose}>{t.cancel}</Btn><Btn primary type="submit" icon={Signature} busy={busy}>{t.save}</Btn></Acts></div>
  </form>
 </Drawer>;
}

/* ---------- Register patient ---------- */
type Dup=null|"checking"|"failed"|"noName"|{patientId:string;name:string|null;dob:string|null}[];
/** Registers a patient. A named patient must first pass the duplicate search; an unknown emergency patient is registered without a name and marked
 * provisional. */
export function RegisterDrawer({lang,onClose,onDone}:{lang:Lang;onClose:()=>void;onDone:(m:string)=>void}){
 const t:W=T[lang];
 const [v,setV]=useState({name:"",birth:"KNOWN" as "KNOWN"|"ESTIMATED_AGE"|"UNKNOWN",dob:"",age:"",sex:"" as ""|"male"|"female",language:"",cleared:false});
 const [unknown,setUnknown]=useState(false);
 const [dup,setDup]=useState<Dup>(null),[errors,setErrors]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[failure,setFailure]=useState(""),[done,setDone]=useState<string|null>(null);
 /** Registered as unknown, but the reason is not recorded yet: the patient and the one command id of that reason. */
 const [owed,setOwed]=useState<{patientId:string;commandId:string}|null>(null);
 const command=useRef<{key:string;id:string}|null>(null);
 // The identity document: the type is compulsory (hospital setting), except for an unknown patient, whose document is completed later.
 const {identityDocumentRequired,registrationLanguage}=useReceptionSettings();
 const [idDoc,setIdDoc]=useState({type:"",number:"",issuer:""}),[types,setTypes]=useState<readonly Pick<GovernedCode,"code"|"labelEn"|"labelFr"|"issuerRequired">[]>(STANDARD_DOCUMENT_TYPES);
 useEffect(()=>{let live=true;void bff<{items:GovernedCode[]}>("registry","GET","attribute-codes").then(r=>{const own=r.ok&&Array.isArray(r.data?.items)?activeCodes(r.data.items,"IDENTIFIER"):[];if(live&&own.length)setTypes(own);});return()=>{live=false;};},[]);
 const docLater=unknown||!v.name.trim()?"UNKNOWN_PATIENT" as const:null,docRequired=identityDocumentRequired&&!docLater,issuerNeeded=!!types.find(x=>x.code===idDoc.type)?.issuerRequired;
 const setDoc=(k:keyof typeof idDoc)=>(value:string)=>{setIdDoc(x=>({...x,[k]:value}));setErrors(x=>({...x,idType:"",idNumber:"",idIssuer:""}));};
 const DOC_FIELD={type:"idType",number:"idNumber",issuer:"idIssuer"} as const;
 const set=<K extends keyof typeof v>(k:K)=>(value:(typeof v)[K])=>{const identity=k==="name"||k==="dob"||k==="birth";
  if(identity)check(false,{...v,[k]:value});if(k==="name"&&value)setUnknown(false);setV(s=>({...s,[k]:value,...(identity?{cleared:false}:{})}));setErrors(e=>({...e,[k]:""}));};
 /** Searches the registry for the same person before anything is created. An answer to earlier words is dropped, and a failed search never counts as "no
  * duplicate". */
 const dupSearch=useMemo(()=>liveSearch(async(body:{legalName:string;dateOfBirth?:string})=>{
  const r=await bff<{items:{patientId:string}[]}>("registry","POST","search",{body});
  if(!r.ok||!Array.isArray(r.data?.items))return null;
  return Promise.all(r.data.items.slice(0,10).map(async h=>{const d=await bff<{legalName:string|null;dateOfBirth:string|null}>("registry","GET","read/"+h.patientId);
   return {patientId:h.patientId,name:d.ok?d.data.legalName:null,dob:d.ok?d.data.dateOfBirth:null};}));
 },{searching:on=>{if(on)setDup("checking");},answer:found=>setDup(found??"failed"),failed:()=>setDup("failed")}),[]);
 useEffect(()=>()=>dupSearch.cancel(),[dupSearch]);
 /** The same search while the name or the birth date is typed (after a short pause, from two letters) and at once from the button, which also says
  * when the name cannot be searched. Typing stays quiet. */
 const check=(asked:boolean,s:{name:string;birth:string;dob:string}=v)=>{const name=s.name.trim();
  if(name.length<2||/\d/.test(name)){dupSearch.cancel();setDup(asked?"noName":null);return;}
  setV(x=>({...x,cleared:false}));
  const dob=s.birth==="KNOWN"&&/^\d{4}-\d{2}-\d{2}$/.test(s.dob)?s.dob:"";
  dupSearch.type(dob?{legalName:name,dateOfBirth:dob}:{legalName:name},asked?0:LIVE_SEARCH_WAIT_MS);};
 const today=facilityToday();
 const send=async()=>{
  const e:Record<string,string>={};
  if(v.birth==="KNOWN"&&(!/^\d{4}-\d{2}-\d{2}$/.test(v.dob)||v.dob>today))e.dob=v.dob?t.badDate:t.required;
  if(v.birth==="ESTIMATED_AGE"&&(!/^\d{1,3}$/.test(v.age.trim())||Number(v.age)>130))e.age=v.age?t.badAge:t.required;
  if(v.sex!=="male"&&v.sex!=="female")e.sex=t.sexNeeded;
  const missing=documentProblem(idDoc,{required:docRequired,later:docLater,issuerRequired:issuerNeeded});if(missing)e[DOC_FIELD[missing]]=problemText(missing,lang);
  setErrors(e);if(Object.keys(e).length||(!unknown&&(!Array.isArray(dup)||!v.cleared)))return;
  // Unknown emergency patient: no name to compare, so there is no duplicate search; the record is marked provisional below and reconciled later.
  const payload={legalName:unknown?null:v.name.trim()||null,dateOfBirth:v.birth==="KNOWN"?v.dob:null,estimatedAgeYears:v.birth==="ESTIMATED_AGE"?Number(v.age):null,
   birthInformation:unknown?"UNKNOWN":v.birth,language:v.language||registrationLanguage,administrativeSex:v.sex,duplicateReviewCleared:unknown?true:v.cleared,...documentBody(idDoc,docLater)};
  const key=JSON.stringify(payload);if(command.current?.key!==key)command.current={key,id:uuidV4()};
  setBusy(true);setFailure("");
  const r=await bff<{patientId:string}>("registry","POST","register",{body:{commandId:command.current.id,...payload}});
  setBusy(false);
  if(!r.ok){const doc=documentRefusal(r.error,lang);if(r.error==="administrative_sex_required")setErrors({sex:t.sexNeeded});else if(doc)setErrors({[DOC_FIELD[doc.field]]:doc.text});else setFailure(refusedMessage(t.notRegistered,r.error,lang));return;}
  if(unknown){const next={patientId:r.data.patientId,commandId:uuidV4()};setOwed(next);await recordReason(next);return;}
  setDone(r.data.patientId);onDone(t.registered);};
 /** Records why an unknown patient is registered without an identity. When it fails the drawer stays open with the message, and a retry sends the
  * same command: the patient is not registered again and the reason is never recorded twice. */
 const recordReason=async(x:{patientId:string;commandId:string})=>{
  setBusy(true);setFailure("");
  const pr=await bff("registry","POST","provisional-reason/"+x.patientId,{body:{commandId:x.commandId,reason:"UNIDENTIFIED"},idempotencyKey:x.commandId});
  setBusy(false);
  if(!pr.ok){setFailure(t.unknownReason+pr.error);return;}
  setOwed(null);setDone(x.patientId);onDone(t.registered);};
 return <Drawer title={t.registerTitle} onClose={onClose} lang={lang}>
  <Acts><Btn icon={UserX} onClick={()=>{setUnknown(true);setV(s=>({...s,name:"",birth:"UNKNOWN",cleared:false}));dupSearch.cancel();setDup(null);}}>{t.unknownPt}</Btn></Acts>
  <p role="status">{unknown?t.unknownOn+". ":""}{t.unknownNc}</p>
  {done?<><p role="status">{t.registered}</p><Acts>
   <PatientTaskLink screen="M01-S03" patient={done} className={cx.sm+" "+cx.p}>{t.openProfile}</PatientTaskLink>
   <Btn icon={X} onClick={onClose}>{t.cancel}</Btn></Acts></>:
  owed?<><Err text={failure}/><Acts><Btn primary icon={RefreshCw} busy={busy} onClick={()=>void recordReason(owed)}>{t.retry}</Btn></Acts></>:
  <form className={cx.formGrid} noValidate onSubmit={e=>{e.preventDefault();void send();}}>
   <div className={cx.full}><Field label={t.name} id="pa-r-name"><input id="pa-r-name" className={cx.in} maxLength={200} value={v.name} onChange={e=>set("name")(e.target.value)}/></Field></div>
   <Field label={t.birth+" *"} id="pa-r-birth"><select id="pa-r-birth" className={cx.in} value={v.birth} onChange={e=>set("birth")(e.target.value as typeof v.birth)}>
    <option value="KNOWN">{t.known}</option><option value="ESTIMATED_AGE">{t.estimated}</option><option value="UNKNOWN">{t.unknownB}</option></select></Field>
   {v.birth==="KNOWN"&&<Field label={t.dob+" *"} id="pa-r-dob"><DateInput id="pa-r-dob" type="date" max={today} className={cx.in} value={v.dob} onChange={e=>set("dob")(e.target.value)}/><Err text={errors.dob}/></Field>}
   {v.birth==="ESTIMATED_AGE"&&<Field label={t.age+" *"} id="pa-r-age"><input id="pa-r-age" inputMode="numeric" className={cx.in} value={v.age} onChange={e=>set("age")(e.target.value)}/><Err text={errors.age}/></Field>}
   {v.birth==="UNKNOWN"&&<div/>}
   <Field label={t.sex+" *"} id="pa-r-sex"><select id="pa-r-sex" className={cx.in} value={v.sex} onChange={e=>set("sex")(e.target.value as typeof v.sex)}>
    <option value="">{t.choose}</option><option value="male">{t.male}</option><option value="female">{t.female}</option></select><Err text={errors.sex}/></Field>
   <Field label={t.language+" *"} id="pa-r-lang"><select id="pa-r-lang" className={cx.in} value={v.language||registrationLanguage} onChange={e=>set("language")(e.target.value)}>
    <option value="en">{t.english}</option><option value="fr">{t.french}</option></select></Field>
   <Field label={t.idType+(docRequired?" *":"")} id="pa-r-idtype"><select id="pa-r-idtype" className={cx.in} value={idDoc.type} aria-required={docRequired} onChange={e=>setDoc("type")(e.target.value)}>
    <option value="">{t.choose}</option><option value={NO_DOCUMENT}>{DOCUMENT_TEXT[lang].none}</option>{types.map(x=><option key={x.code} value={x.code}>{lang==="fr"?x.labelFr:x.labelEn}</option>)}</select><Err text={errors.idType}/></Field>
   {isDocument(idDoc.type)&&<><Field label={t.idNumber+" *"} id="pa-r-idnumber"><input id="pa-r-idnumber" className={cx.in} maxLength={120} autoComplete="off" value={idDoc.number} onChange={e=>setDoc("number")(e.target.value)}/><Err text={errors.idNumber}/></Field>
    <Field label={t.idIssuer+(issuerNeeded?" *":"")} id="pa-r-idissuer"><input id="pa-r-idissuer" className={cx.in} maxLength={120} autoComplete="off" value={idDoc.issuer} onChange={e=>setDoc("issuer")(e.target.value)}/><Err text={errors.idIssuer}/></Field></>}
   <fieldset className={cx.full}><legend>{t.dupTitle}</legend><p>{t.dupNote}</p>
    <Btn icon={Search} onClick={()=>check(true)} busy={dup==="checking"}>{dup==="checking"?t.checking:t.check}</Btn>
    {dup==="noName"&&<p role="alert">{t.dupName}</p>}{dup==="failed"&&<p role="alert">{t.dupFailed}</p>}
    {Array.isArray(dup)&&<>{dup.length===0?<p role="status">{t.dupNone}</p>:<ul>{dup.map(d=><li key={d.patientId}>{d.name??"—"}{d.dob?" · "+d.dob:""}</li>)}</ul>}
     <label><input type="checkbox" checked={v.cleared} onChange={e=>setV(s=>({...s,cleared:e.target.checked}))}/> {dup.length?t.cleared:t.clearedNone}</label></>}
   </fieldset>
   <div className={cx.full}><Err text={failure}/><Acts><Btn icon={X} onClick={onClose}>{t.cancel}</Btn>
    <Btn primary type="submit" icon={UserPlus} busy={busy} why={!unknown&&(!Array.isArray(dup)||!v.cleared)?t.dupNote:null}>{t.register}</Btn></Acts></div>
  </form>}
 </Drawer>;
}

/* ---------- Health record ---------- */
export function RecordDrawer({lang,patients,onClose}:{lang:Lang;patients:readonly Choice[];onClose:()=>void}){
 const t:W=T[lang];
 const [patient,setPatient]=useState("");
 const href="/workforce/patients/care-chart";
 return <Drawer title={t.recordTitle} onClose={onClose} lang={lang}>
  <PatientSelect id="pa-h-patient" label={t.patient} value={patient} onChange={setPatient} patients={patients} t={t}/>
  <p>{t.recordNote}</p>
  <Acts><Btn icon={X} onClick={onClose}>{t.cancel}</Btn>
   {patient?<Link href={href} className={cx.sm+" "+cx.p} onClick={e=>{workspaceNavigationIntent(e,href);handOffActivePatient({patient,target:"care-chart"});}}><FileHeart aria-hidden="true"/>{t.openRecord}</Link>
    :<Btn primary icon={FileHeart} why={t.choose}>{t.openRecord}</Btn>}</Acts>
 </Drawer>;
}

/* ---------- Emergency access ---------- */
export function EmergencyDrawer({lang,onClose,onDone}:{lang:Lang;patients:readonly Choice[];onClose:()=>void;onDone:(m:string)=>void}){
 const t:W=T[lang];
 const [perms,setPerms]=useState<string[]|null|"failed">(null);
 const [picked,setPicked]=useState<string[]>([]),[reason,setReason]=useState(""),[patient,setPatient]=useState(""),[ack,setAck]=useState(false),[pin,setPin]=useState("");
 // The PIN is asked again unless the hospital switched that off (pinRequired false).
 const [askPin,setAskPin]=useState(true);
 const [confirming,setConfirming]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 type Mine={grant_id:string;reason:string;granted_at:string;review_status:string|null;review_deadline:string|null;review_note:string|null};
 const [mine,setMine]=useState<Mine[]|null|"failed">(null);
 // Own emergency accesses only: without REVIEW the server returns the caller's rows (actor_id = me).
 useEffect(()=>{let live=true;void accessCall<{items:Mine[]}>("GET","break-glass",{base:SCREENS}).then(r=>{if(live)setMine(r.ok&&Array.isArray(r.data?.items)?r.data.items:"failed");});return()=>{live=false;};},[]);
 useEffect(()=>{let live=true;void accessCall<{items:string[];pinRequired?:boolean|null}>("GET","break-glass-eligible",{base:SCREENS}).then(r=>{if(!live)return;setPerms(r.ok&&Array.isArray(r.data?.items)?r.data.items:"failed");if(r.ok)setAskPin(r.data?.pinRequired!==false);});return()=>{live=false;};},[]);
  const ok=picked.length>0&&patient!==""&&reason.trim().length>=10&&ack&&(!askPin||pin.length>=4);
 const activate=async()=>{setBusy(true);setError("");
  const r=await accessCall("POST","break-glass",{base:SCREENS,body:{permissions:picked,reason:reason.trim(),resourceRef:"patient:"+patient.toLowerCase(),acknowledged:true,...(askPin?{pin}:{})}});
  setBusy(false);setConfirming(false);setPin("");
  if(!r.ok){if(r.code==="pin_required")setAskPin(true);setError(r.code==="pin_refused"||r.code==="pin_required"?t.pinWrong:r.code==="pin_locked"?t.pinLocked:r.code==="pin_check_unavailable"?t.pinDown:refusal(lang,r.code));return;}
  onDone(t.activated);onClose();};
 return <Drawer title={t.emergencyTitle} onClose={onClose} lang={lang}>
  <form className={cx.formGrid} noValidate onSubmit={e=>{e.preventDefault();if(ok)setConfirming(true);else setError(T[lang].invalid);}}>
   <fieldset className={cx.full}><legend>{t.perms} *</legend>
    {perms===null&&<p role="status">…</p>}{perms==="failed"&&<p role="alert">{t.permsFailed}</p>}
    {Array.isArray(perms)&&(perms.length===0?<p>{t.noPerms}</p>:perms.map(p=><label key={p}><input type="checkbox" checked={picked.includes(p)}
     onChange={e=>setPicked(s=>e.target.checked?[...s,p]:s.filter(x=>x!==p))}/> {stateWord(lang,p)}</label>))}
   </fieldset>
   <div className={cx.full}><PatientPicker id="pa-e-patient" label={t.concerned+" *"} value={patient} onChange={setPatient} lang={lang}/></div>
   <div className={cx.full}><Field label={t.reason+" *"} id="pa-e-reason"><textarea id="pa-e-reason" className={cx.in} minLength={10} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></Field></div>
   {askPin&&<div className={cx.full}><Field label={t.pinAgain} id="pa-e-pin"><input id="pa-e-pin" className={cx.in} type="password" inputMode="numeric" autoComplete="off" required minLength={4} maxLength={12} aria-describedby="pa-e-pin-nc" value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,""))}/></Field>
    <p id="pa-e-pin-nc">{t.pinNc}</p></div>}
   <label className={cx.full}><input type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)}/> {t.ack}</label>
   <div className={cx.full}><Err text={error}/>
    {confirming?<><p role="alert">{t.confirm}</p><Acts><Btn icon={X} onClick={()=>setConfirming(false)}>{t.cancel}</Btn><Btn red icon={Check} busy={busy} onClick={()=>void activate()}>{t.confirmYes}</Btn></Acts></>
     :<Acts><Btn icon={X} onClick={onClose}>{t.cancel}</Btn><Btn red type="submit" icon={LockOpen} why={Array.isArray(perms)&&perms.length===0?t.noPerms:null}>{t.activate}</Btn></Acts>}
   </div>
  </form>
  <section className={cx.full} aria-label={t.review}><h3>{t.review}</h3><p>{t.reviewNc}</p>
   {mine===null?<p role="status">…</p>:mine==="failed"?<p role="alert">{t.reviewFailed}</p>:mine.length===0?<p>{t.reviewNone}</p>:
    <ul>{mine.slice(0,5).map(m=><li key={m.grant_id}>{showTime(m.granted_at)}: {m.reason}. {m.review_status&&m.review_status!=="PENDING"?m.review_status+(m.review_note?" ("+m.review_note+")":""):t.reviewPending+(m.review_deadline?" ("+t.reviewDue+" "+showTime(m.review_deadline)+")":"")}</li>)}</ul>}
   <Acts><Btn icon={Check} why={t.reviewNc}>{t.justified}</Btn><Btn icon={Flag} why={t.reviewNc}>{t.question}</Btn></Acts></section>
 </Drawer>;
}

