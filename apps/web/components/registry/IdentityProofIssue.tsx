"use client";
import {DateInput} from "../ui/DateInput";
import {clientIntents,requestIntent} from "../../lib/uuid";
import {serverMessage} from "../../lib/clinical/server-message";
import {useEffect,useRef,useState} from "react";
import {bff,evidence,uuid} from "../../lib/clinical-bff";
import {api} from "../../lib/scheduling/client";
import styles from "../../app/workforce/referrals/referrals.module.css";
import {KINDS,documentTypes,type ProofSettings} from "./IdentityProofSettings";
import {PatientPicker} from "../shared-pickers/pickers";
import {ShieldCheck} from "lucide-react";
import ps from "./patient-search.module.css";

/** Gets a signed local identity proof from M01 and presents it to M02. The clerk records what was checked; the service decides whether it matches and the assurance level.
 * The signed token is held only for the call that presents it. */
type Locale="en"|"fr";
export type ProofPurpose="BOOK"|"WAITLIST"|"ARRIVAL";
const RELATIONS=["MOTHER","FATHER","LEGAL_GUARDIAN","NEXT_OF_KIN"] as const;
type Kind=typeof KINDS[number];
const code=/^[A-Za-z0-9._:-]{1,120}$/;
const dict={
 en:{title:"Check the patient's identity",note:"Check the person in front of you against the record. Medicuria issues a proof for this action only. Use it straight away.",minutes:"Minutes to use it after it is issued: ",document:"Type of document",patient:"Patient",kind:"What did you check?",
  kinds:{DEMOGRAPHICS:"Full name and date of birth, spoken by the patient",MRN:"Hospital or other recorded number",DOCUMENT:"Identity document",GUARDIAN:"Parent, guardian or next of kin",PROVISIONAL_RECORD:"Newborn, unidentified or undocumented patient"},
  name:"Full name as given",dob:"Date of birth",code:"Type of number (code)",value:"Number shown by the patient",ref:"Document or note reference (8 to 200 characters, no document number)",relation:"Relationship to the patient",
  relations:{MOTHER:"Mother",FATHER:"Father",LEGAL_GUARDIAN:"Legal guardian",NEXT_OF_KIN:"Next of kin"},choose:"Choose",get:"Confirm identity and get proof",busy:"Checking identity…",done:"Identity confirmed. Level: ",
  levels:{VERIFIED:"verified",PROVISIONAL:"provisional, to be reconciled later"},invalid:"Choose the patient and complete what you checked.",offline:"You are offline. No proof was issued.",unavailable:"The identity service is unavailable. Try again.",
  issued:"The proof was issued but scheduling did not accept it: ",refused:"No proof was issued: ",
  codes:{evidence_kind_not_accepted:"This hospital does not accept this check.",document_type_not_accepted:"This hospital does not accept this document.",verified_identity_required:"This action needs a verified identity. Ask a colleague to verify it first.",evidence_mismatch:"The details do not match the record. Check them again.",second_person_required:"You registered this patient and the identity is not yet verified. A colleague must issue the proof.",patient_deceased:"This patient is recorded as deceased. No appointment can be booked.",patient_merged:"This record was merged. Choose the surviving patient.",
   provisional_reason_required:"Record why this identity is provisional first (New patient registration).",registrar_unknown:"This record has no registration on file. Register the patient in Medicuria or use a checked proof.",verifier_unknown:"This record has no independent verification on file.",forbidden:"Your role cannot issue identity proofs.",proof_issuer_not_configured:"This hospital has not set up the proof signing key.",
   identifier_check_unavailable:"Number checks are not available here. Use another kind of check.",identity_proof_not_configured:"Scheduling has no key to check the proof.",identity_proof_replayed:"This proof was already used.",identity_proof_expired:"The proof is out of date. Check the identity again.",permission_denied:"Your role cannot use this proof.",grant_denied:"Your role cannot use this proof."} as Record<string,string>},
 fr:{title:"Contrôler l'identité du patient",note:"Comparez la personne présente avec le dossier. Medicuria délivre une preuve pour cette action seulement. Utilisez-la aussitôt.",minutes:"Minutes pour l'utiliser après sa délivrance : ",document:"Type de document",patient:"Patient",kind:"Qu'avez-vous contrôlé ?",
  kinds:{DEMOGRAPHICS:"Nom complet et date de naissance, énoncés par le patient",MRN:"Numéro d'hôpital ou autre numéro enregistré",DOCUMENT:"Pièce d'identité",GUARDIAN:"Parent, tuteur ou proche",PROVISIONAL_RECORD:"Nouveau-né, patient non identifié ou sans papiers"},
  name:"Nom complet énoncé",dob:"Date de naissance",code:"Type de numéro (code)",value:"Numéro présenté par le patient",ref:"Référence du document ou de la note (8 à 200 caractères, sans numéro de pièce)",relation:"Lien avec le patient",
  relations:{MOTHER:"Mère",FATHER:"Père",LEGAL_GUARDIAN:"Tuteur légal",NEXT_OF_KIN:"Proche"},choose:"Choisir",get:"Confirmer l'identité et obtenir la preuve",busy:"Contrôle de l'identité…",done:"Identité confirmée. Niveau : ",
  levels:{VERIFIED:"vérifiée",PROVISIONAL:"provisoire, à rapprocher plus tard"},invalid:"Choisissez le patient et complétez le contrôle effectué.",offline:"Vous êtes hors ligne. Aucune preuve n'a été délivrée.",unavailable:"Le service d'identité est indisponible. Réessayez.",
  issued:"La preuve a été délivrée, mais la planification ne l'a pas acceptée : ",refused:"Aucune preuve délivrée : ",
  codes:{evidence_kind_not_accepted:"Cet hôpital n'accepte pas ce contrôle.",document_type_not_accepted:"Cet hôpital n'accepte pas ce document.",verified_identity_required:"Cette action exige une identité vérifiée. Demandez d'abord à un collègue de la vérifier.",evidence_mismatch:"Les informations ne correspondent pas au dossier. Contrôlez-les de nouveau.",second_person_required:"Vous avez enregistré ce patient et l'identité n'est pas encore vérifiée. Un collègue doit délivrer la preuve.",patient_deceased:"Ce patient est enregistré comme décédé. Aucun rendez-vous ne peut être pris.",patient_merged:"Ce dossier a été fusionné. Choisissez le patient conservé.",
   provisional_reason_required:"Indiquez d'abord pourquoi cette identité est provisoire (Enregistrement d'un nouveau patient).",registrar_unknown:"Ce dossier n'a pas d'enregistrement connu. Enregistrez le patient dans Medicuria ou utilisez une preuve contrôlée.",verifier_unknown:"Ce dossier n'a pas de vérification indépendante connue.",forbidden:"Votre rôle ne permet pas de délivrer une preuve d'identité.",proof_issuer_not_configured:"Cet hôpital n'a pas configuré la clé de signature des preuves.",
   identifier_check_unavailable:"Le contrôle des numéros n'est pas disponible ici. Utilisez un autre contrôle.",identity_proof_not_configured:"La planification n'a pas de clé pour contrôler la preuve.",identity_proof_replayed:"Cette preuve a déjà été utilisée.",identity_proof_expired:"La preuve n'est plus valable. Contrôlez de nouveau l'identité.",permission_denied:"Votre rôle ne permet pas d'utiliser cette preuve.",grant_denied:"Votre rôle ne permet pas d'utiliser cette preuve."} as Record<string,string>}
} as const;
/** Body for POST identity-proof (without its commandId, which the caller keeps per intent), or null when the chosen check is incomplete. Only the fields of that check are sent. */
export function proofBody(purpose:ProofPurpose,kind:Kind,f:{name:string;dob:string;code:string;value:string;ref:string;relation:string;document:string}){
 const base={purpose,evidenceKind:kind};
 switch(kind){
  case "DEMOGRAPHICS":return f.name.trim()&&/^\d{4}-\d{2}-\d{2}$/.test(f.dob)?{...base,legalName:f.name.trim(),dateOfBirth:f.dob}:null;
  case "MRN":return code.test(f.code)&&f.value.trim()?{...base,identifierCode:f.code,identifierValue:f.value.trim()}:null;
  case "DOCUMENT":return evidence.test(f.ref)&&f.document?{...base,evidenceRef:f.ref,documentType:f.document}:null;
  case "GUARDIAN":return evidence.test(f.ref)&&(RELATIONS as readonly string[]).includes(f.relation)?{...base,evidenceRef:f.ref,guardianRelation:f.relation}:null;
  default:return base;
 }
}
const blank={name:"",dob:"",code:"",value:"",ref:"",relation:"",document:""};
/** Records how a patient's identity was checked and issues the proof that booking and referral ask for. */
export function IdentityProofIssue({id,lang,purpose,initialPatient,onProof}:{id:string;lang:Locale;purpose:ProofPurpose;initialPatient?:string;onProof:(proofId:string,patientRef:string)=>void}){
 const t=dict[lang];
 const [patient,setPatient]=useState(()=>initialPatient&&uuid.test(initialPatient)?initialPatient:""),[kind,setKind]=useState<Kind>("DEMOGRAPHICS"),[f,setF]=useState(blank),[busy,setBusy]=useState(false),[note,setNote]=useState("");
 const live=useRef(0);
 useEffect(()=>()=>{live.current++;},[]);
 useEffect(()=>{if(initialPatient&&uuid.test(initialPatient))setPatient(prev=>prev||initialPatient);},[initialPatient]);
 const [rules,setRules]=useState<ProofSettings|null>(null);
 useEffect(()=>{let on=true;void bff<ProofSettings>("registry","GET","identity-proof-settings").then(r=>{
  if(!on||!r.ok)return;
  setRules(r.data);setKind(k=>r.data.evidenceKinds.split(",").includes(k)?k:r.data.evidenceKinds.split(",")[0] as Kind);
 });return()=>{on=false;};},[]);
 const set=(k:keyof typeof blank)=>(e:{target:{value:string}})=>setF(s=>({...s,[k]:e.target.value}));
 const choose=(v:string)=>{live.current++;setBusy(false);setPatient(v);setF(blank);setNote("");onProof("","");};
 const why=(status:number,error:string)=>error==="offline"?t.offline:t.codes[error]??(status===403?t.codes.forbidden:status===0||status>=500?t.unavailable:serverMessage(error,lang));
 const get=async()=>{
  const body=uuid.test(patient)?proofBody(purpose,kind,f):null;
  if(busy)return;
  if(!body){setNote(t.invalid);return;}
  const turn=++live.current;setBusy(true);setNote(t.busy);onProof("","");
  // One commandId per intent (patient + check + inputs): a retry after a lost answer replays the same proof instead of issuing another.
  const intent=requestIntent("POST","registry/identity-proof/"+patient,body),commandId=clientIntents.id(intent);
  const p=await bff<{token:string;proofId:string;assurance:"VERIFIED"|"PROVISIONAL"}>("registry","POST","identity-proof/"+patient,{body:{...body,commandId},idempotencyKey:commandId});
  clientIntents.settle(intent,p.status);
  if(turn!==live.current)return;
  if(!p.ok){setBusy(false);setNote(t.refused+why(p.status,p.error));return;}
  const r=await api<{proofId:string;patientRef:string}>("POST","patient-proofs",{body:{token:p.data.token}});
  if(turn!==live.current)return;
  setBusy(false);
  if(!r.ok||r.data.patientRef!==patient||!uuid.test(r.data.proofId)){setNote(t.issued+(r.ok?t.unavailable:why(r.status,r.error)));return;}
  setF(blank);setNote(t.done+t.levels[p.data.assurance]);onProof(r.data.proofId,r.data.patientRef);
 };
 const input=(k:keyof typeof blank,label:string,type="text")=><label className={styles.field} htmlFor={id+"-"+k}>{label}<DateInput id={id+"-"+k} type={type} value={f[k]} maxLength={200} autoComplete="off" spellCheck={false} onChange={set(k)}/></label>;
 return <fieldset data-identity-proof={purpose}><legend>{t.title}</legend><p className={styles.muted}>{t.note}{rules&&" "+t.minutes+rules.intakeMinutes+"."}</p>
  <div className={styles.grid}>
   <PatientPicker id={id+"-patient"} lang={lang} label={t.patient} value={patient} onChange={choose}/>
   <label className={styles.field} htmlFor={id+"-kind"}>{t.kind}<select id={id+"-kind"} value={kind} onChange={e=>{setKind(e.target.value as Kind);setF(blank);}}>{KINDS.filter(k=>!rules||rules.evidenceKinds.split(",").includes(k)).map(k=><option key={k} value={k}>{t.kinds[k]}</option>)}</select></label>
   {kind==="DEMOGRAPHICS"&&<>{input("name",t.name)}{input("dob",t.dob,"date")}</>}
   {kind==="MRN"&&<>{input("code",t.code)}{input("value",t.value)}</>}
   {kind==="DOCUMENT"&&<label className={styles.field} htmlFor={id+"-document"}>{t.document}<select id={id+"-document"} value={f.document} onChange={set("document")}><option value="">{t.choose}</option>{documentTypes(rules?.documentTypes??"").map(d=><option key={d.code} value={d.code}>{d[lang]}</option>)}</select></label>}
   {(kind==="DOCUMENT"||kind==="GUARDIAN")&&input("ref",t.ref)}
   {kind==="GUARDIAN"&&<label className={styles.field} htmlFor={id+"-relation"}>{t.relation}<select id={id+"-relation"} value={f.relation} onChange={set("relation")}><option value="">{t.choose}</option>{RELATIONS.map(r=><option key={r} value={r}>{t.relations[r]}</option>)}</select></label>}
  </div>
  <div className={styles.actions}><button type="button" className="button-secondary" disabled={busy||!patient} onClick={()=>void get()}><ShieldCheck className={ps.icon} size={20} aria-hidden="true"/>{t.get}</button></div>
  <p role="status" aria-live="polite">{note}</p>
 </fieldset>;
}
