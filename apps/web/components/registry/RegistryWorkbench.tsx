"use client";
/**
 * Patient registry screens M01-S02 and S04 to S06 (drawing 21): register, correct, find doubles, merge. Goes through the registry proxy; the registry
 * service decides, and a merge needs its own decision.
 */
// The drawing's own sheet first, so this page's overrides come after it.
import {takePatientHandoff} from "../encounters/patient-handoff";
import {stayOpen} from "../../lib/ui/forget-on-new-person";
import {DateInput} from "../ui/DateInput";
import "../drawn/Dw21";
import {uuidV4} from "../../lib/uuid";
import {serverMessage,stateLabel,refusedMessage} from "../../lib/clinical/server-message";
import {detailedPath} from "../../lib/app-shell/detailed-view.mjs";
import {showDate,showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {bff,uuid,reason,evidence} from "../../lib/clinical-bff";
import {AttributeCodeGovernance,PatientAttributesPanel,type AttributeLeaveGuard} from "./PatientAttributes";
import styles from "../../app/workforce/referrals/referrals.module.css";
import {PatientSearch} from "./PatientSearch";
import {Panel,Badge,StateMessage,type Tone} from "../dashboards/kit";
import {Save,ShieldCheck,GitMerge,RefreshCw,Check,Printer,UserPlus,PencilLine,Users} from "lucide-react";
import {identityCardPrintPath} from "../../lib/print-bound/source-links";
import {recordNumber,sexLabel,ageOf} from "../../lib/registry/patient-search";
import {ageLine} from "../../lib/consultation/queue-row-words.mjs";
import s from "./patient-search.module.css";
import {MergeGovernance} from "./MergeGovernance";
import {CHANGE_REASONS,EVIDENCE_KINDS,codeLabel,evidenceRef,inList} from "../../lib/registry/governed-codes";
import {Dw21} from "../drawn/Dw21";
import {IdentityProofSettings} from "./IdentityProofSettings";
import {ProvisionalIdentity} from "./ProvisionalIdentity";
import {RegistrationForm,type RegistrationBody} from "./RegistrationForm";
import {RecordArrival} from "../triage/RecordArrival";
export type Screen="M01-S02"|"M01-S04"|"M01-S05"|"M01-S06";
type Locale="en"|"fr";
type Detail={patientId:string;identityStatus:string;revision:number;mergedInto:string|null;legalName:string|null;dateOfBirth:string|null;estimatedAgeYears:number|null;birthInformation:string;language:string;administrativeSex?:string|null;history:{supersededRevision:number;changeKind:string;reasonCode:string;supersededAt:string}[]};
type Page={items:unknown[]};
type Cand={patientId:string;candidateRevision:number;identityStatus:string;basis:string};
const screens:{id:Screen;en:string;fr:string}[]=[
 {id:"M01-S02",en:"New patient registration",fr:"Enregistrement d'un nouveau patient"},
 {id:"M01-S04",en:"Demographic correction",fr:"Correction démographique"},
 {id:"M01-S05",en:"Duplicate identity review",fr:"Examen des doublons d'identité"},
 {id:"M01-S06",en:"Merge approval and lineage",fr:"Approbation de fusion et historique"}];
const dict={
 en:{language:"Language",work:"Find the patient",status:"Identity status",
  
  denied:"Not saved: ",success:"Saved.",invalid:"Check the entered values.",
  candTitle:"Possible duplicates (same name and date of birth)",candEmpty:"No possible duplicate found for this patient. This does not prove the patient is registered only once.",candUse:"Use as merge target",candNote:"A possible duplicate is never confirmed automatically, and nothing is merged without approval.",candDenied:"The duplicate list is not available to your role.",
  noSelection:"Select a patient first.",warning:"Identity changes are evidence-based and never automatic. Verification and merge decisions need a different person from the one who registered or requested, unless your hospital lets one person do both.",
  name:"Full legal name",dob:"Date of birth",birth:"Birth information",language2:"Preferred language",reasonCode:"Reason for the change",chooseReason:"Choose",evidenceKind:"Kind of identity document",documentNumber:"Document number (as written on it)",
  correction:"This is a correction (changes a verified name, birth date or sex)",apply:"Save demographic change",verify:"Verify identity",evidence:"Evidence reference (document or form number)",
  target:"Record to keep",request:"Propose merge (nothing is merged)",
  lineage:"Superseded demographic states",none:"No superseded states.",merged:"Merged into",
  known:"Known",estimated:"Estimated age",unknown:"Unknown",age:"Estimated age (years)",selected:"Selected patient",record:"Record no.",change:"Change patient",
  loading:"Loading…",unknownNote:"Record what the patient can tell you now. An unknown name or birth date stays unknown and can be completed later.",sex:"Sex",sexMale:"Male",sexFemale:"Female",sexNotRecorded:"Not recorded",sexRequired:"Select the patient's sex: male or female. A recorded sex cannot be removed.",printCard:"Print patient identity card"},
 fr:{language:"Langue",work:"Trouver le patient",status:"État d'identité",
  
  denied:"Non enregistré : ",success:"Enregistré.",invalid:"Vérifiez les valeurs saisies.",
  candTitle:"Doublons possibles (même nom et même date de naissance)",candEmpty:"Aucun doublon possible trouvé pour ce patient. Cela ne prouve pas qu'il n'est enregistré qu'une fois.",candUse:"Utiliser comme patient conservé",candNote:"Un doublon possible n'est jamais confirmé automatiquement, et rien n'est fusionné sans approbation.",candDenied:"La liste des doublons n'est pas accessible à votre rôle.",
  noSelection:"Sélectionnez d'abord un patient.",warning:"Les changements d'identité reposent sur des preuves et ne sont jamais automatiques. La vérification et la fusion exigent une personne différente de celle qui a enregistré ou demandé, sauf si votre hôpital permet à une seule personne de faire les deux.",
  name:"Nom légal complet",dob:"Date de naissance",birth:"Information de naissance",language2:"Langue préférée",reasonCode:"Motif du changement",chooseReason:"Choisir",evidenceKind:"Type de pièce d'identité",documentNumber:"Numéro du document (tel qu'il y figure)",
  correction:"Il s'agit d'une correction (modifie un nom, une date de naissance ou un sexe vérifiés)",apply:"Enregistrer la modification",verify:"Vérifier l'identité",evidence:"Référence de la preuve (numéro du document ou du formulaire)",
  target:"Dossier à conserver",request:"Proposer une fusion (rien n'est fusionné)",
  lineage:"États démographiques remplacés",none:"Aucun état remplacé.",merged:"Fusionné dans",
  known:"Connue",estimated:"Âge estimé",unknown:"Inconnue",age:"Âge estimé (années)",selected:"Patient sélectionné",record:"N° de dossier",change:"Changer de patient",
  loading:"Chargement…",unknownNote:"Notez ce que le patient peut indiquer maintenant. Un nom ou une date de naissance inconnus restent inconnus et pourront être complétés plus tard.",sex:"Sexe",sexMale:"Masculin",sexFemale:"Féminin",sexNotRecorded:"Non renseigné",sexRequired:"Choisissez le sexe du patient : masculin ou féminin. Un sexe enregistré ne peut pas être effacé.",printCard:"Imprimer la carte d'identité du patient"}
} as const;
const tone=(status:string):Tone|undefined=>status==="VERIFIED"?"good":status==="PROVISIONAL"?"warning":status==="MERGED"?"info":undefined;
const BIRTH=["KNOWN","ESTIMATED_AGE","UNKNOWN"] as const;
type Birth=typeof BIRTH[number];
/** Biological sex: male or female, nothing else. An empty value means not recorded yet (an emergency registration); it is never a choice. */
const SEX=["male","female"] as const;
type Sex=typeof SEX[number]|"";
function Field({label,value,onChange,id,type="text"}:{label:string;value:string;onChange:(v:string)=>void;id:string;type?:string}){
 return <label className={styles.field} htmlFor={id}>{label}<DateInput id={id} type={type} value={value} spellCheck={false} autoComplete="off" onChange={e=>onChange(e.target.value)}/></label>;
}
/**
 * The patient registry screens M01: search, register, correct, verify and merge. Each action keeps its command id until it succeeds or its input
 * changes.
 */
export function RegistryWorkbench({screen}:{screen:Screen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=dict[lang];
 const attributeGuard=useRef<AttributeLeaveGuard>(proceed=>proceed());
 const registerAttributeGuard=useCallback((guard:AttributeLeaveGuard)=>{attributeGuard.current=guard;},[]);
 const [sel,setSel]=useState<Detail|null>(null);
 const [cands,setCands]=useState<Cand[]|null>(null),[candErr,setCandErr]=useState(false);
 const [state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"error">("loading");
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[created,setCreated]=useState<string|null>(null);
 const [f,setF]=useState({name:"",dob:"",birth:"KNOWN" as Birth,age:"",lang:"en",sex:"" as Sex,reason:"",correction:false,evidence:"",evidenceKind:"",target:"",request:"",decision:""});
 /** One command id per user intent (same action, same inputs): a retry after a lost answer replays it; a new id only after success or a changed input. */
 const intents=useRef<Record<string,string>>({});
 const intentId=(k:string)=>(intents.current[k]??=uuidV4());
 const set=<K extends keyof typeof f>(k:K)=>(v:(typeof f)[K])=>setF(s=>({...s,[k]:v}));
 const current=screens.find(x=>x.id===screen)!;
 // This read only establishes that the signed-in person may work on patient identities; patients are found by search.
 const load=useCallback(async()=>{
  const r=await bff<Page>("registry","GET","page",{query:{limit:25}});
  if(r.ok)setState("ready");
  else{setNotice(serverMessage(r.error,lang));setState(r.status===401?stayOpen("ready","signin"):r.status===403?"forbidden":"error");}
 },[]);
 useEffect(()=>{void load();},[load]);
 // Each pick gets an epoch: the pane clears at once and a slow reply for an earlier patient is ignored.
 const pickEpoch=useRef(0);
 const pick=async(id:string)=>{
  const epoch=++pickEpoch.current;setSel(prev=>prev?.patientId===id?prev:null);setCands(null);setCandErr(false);
  const r=await bff<Detail>("registry","GET","read/"+id);
  if(epoch!==pickEpoch.current)return;
  if(!r.ok){setNotice(refusedMessage(t.denied,r.error,lang));return;}
  if(r.data.patientId!==id){setNotice(t.denied+serverMessage("invalid_response",lang));return;}
  setSel(r.data);
  if(screen==="M01-S05"){const c=await bff<{items:Cand[]}>("registry","GET","candidates/"+id);if(epoch!==pickEpoch.current)return;if(c.ok)setCands(c.data.items);else setCandErr(true);}
  setF(s=>({...s,name:r.data.legalName||"",dob:r.data.dateOfBirth||"",birth:(BIRTH as readonly string[]).includes(r.data.birthInformation)?r.data.birthInformation as Birth:"UNKNOWN",age:r.data.estimatedAgeYears==null?"":String(r.data.estimatedAgeYears),lang:r.data.language,sex:(SEX as readonly string[]).includes(r.data.administrativeSex??"")?r.data.administrativeSex as Sex:""}));
 };
 // "Request a correction" and "Review duplicates" hand the open patient over: this page opens on that patient, without a second search.
 useEffect(()=>{if(screen==="M01-S02")return;const id=takePatientHandoff();if(id)void pick(id);},[screen]);// eslint-disable-line react-hooks/exhaustive-deps -- read once, when the page opens
 const run=async(route:string,body:object,intent="",other?:{body:object;intent:string})=>{
  if(busy)return;setBusy(true);setNotice("");
  try{
   let r=await bff<Record<string,unknown>>("registry","POST",route,{body});
   // The service has two rights for one change: updating and correcting. Whoever holds only the other one is sent that way; the service checks it again.
   if(!r.ok&&r.status===403&&other){r=await bff<Record<string,unknown>>("registry","POST",route,{body:other.body});if(r.ok)delete intents.current[other.intent];}
   if(!r.ok){setNotice(r.error==="administrative_sex_required"?t.sexRequired:refusedMessage(t.denied,r.error,lang));return;}
   delete intents.current[intent];
   setNotice(t.success);await load();if(sel)await pick(sel.patientId);
  }finally{setBusy(false);}
 };
 const need=()=>{if(!sel){setNotice(t.noSelection);return false;}return true;};
 const register=(body:RegistrationBody)=>bff<{patientId:string}>("registry","POST","register",{body});
 const registered=(id:string)=>{setCreated(id);void load();};
 const applyDemographics=()=>{
  if(!need())return;
  const age=f.age===""?null:Number(f.age);
  // A recorded sex can be corrected to the other value but never removed; empty is accepted only while none is recorded.
  const recordedSex=(SEX as readonly string[]).includes(sel!.administrativeSex??"");
  if(!f.sex&&recordedSex){setNotice(t.sexRequired);return;}
  if(!inList(CHANGE_REASONS,f.reason)||!reason.test(f.reason)||(f.birth==="KNOWN"&&!/^\d{4}-\d{2}-\d{2}$/.test(f.dob))||(f.birth==="ESTIMATED_AGE"&&!(age!==null&&Number.isInteger(age)&&age>=0&&age<=130))){setNotice(t.invalid);return;}
  const body={expectedRevision:sel!.revision,correction:f.correction,reasonCode:f.reason,
   legalName:f.name.trim()||null,dateOfBirth:f.birth==="KNOWN"?f.dob:null,estimatedAgeYears:f.birth==="ESTIMATED_AGE"?age:null,birthInformation:f.birth,language:f.lang,administrativeSex:f.sex||null};
  const intent="demographics|"+sel!.patientId+"|"+JSON.stringify(body);
  // A records officer holds the right to correct, not to update: without the box ticked every change of theirs was refused.
  const corrected={...body,correction:true},correctedIntent="demographics|"+sel!.patientId+"|"+JSON.stringify(corrected);
  void run("demographics/"+sel!.patientId,{commandId:intentId(intent),...body},intent,f.correction?undefined:{body:{commandId:intentId(correctedIntent),...corrected},intent:correctedIntent});
 };
 const proof=evidenceRef(f.evidenceKind,f.evidence);
 const verify=()=>{if(!need())return;if(!proof||!evidence.test(proof)){setNotice(t.invalid);return;}
  const intent="verify|"+sel!.patientId+"|"+sel!.revision+"|"+proof;
  void run("verify/"+sel!.patientId,{commandId:intentId(intent),expectedRevision:sel!.revision,evidenceRef:proof},intent);};
 const propose=()=>{if(!need())return;if(!uuid.test(f.target)||f.target.toLowerCase()===sel!.patientId||!proof||!evidence.test(proof)){setNotice(t.invalid);return;}
  const intent="merge-request|"+sel!.patientId+"|"+f.target.toLowerCase()+"|"+proof;
  void run("merge-request",{commandId:intentId(intent),sourcePatientId:sel!.patientId,targetPatientId:f.target.toLowerCase(),evidenceRef:proof},intent);};
 return <Dw21><section className={styles.root} lang={lang} data-screen-id={screen}>
  <div className="cx-head"><div className="cx-title"><span className="cx-mark">{(()=>{const Mark=screen==="M01-S02"?UserPlus:screen==="M01-S04"?PencilLine:screen==="M01-S05"?Users:GitMerge;return <Mark aria-hidden="true"/>;})()}</span><div><h1>{current[lang]}</h1>{screen==="M01-S02"&&<p className={styles.muted}>{t.unknownNote}</p>}</div></div>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  {screen!=="M01-S02"&&<p className={styles.warning} role="note">{t.warning}</p>}
  <OutsideShell><nav className={styles.nav} data-workspace-peer-navigation aria-label={lang==="fr"?"Identité des patients":"Patient identity"}>{screens.map(s=><Link key={s.id} data-screen-id={s.id} href={detailedPath(s.id)} aria-current={s.id===screen?"page":undefined}>{s[lang]}</Link>)}</nav></OutsideShell>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {state==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
  {state==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}
  {state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {state==="error"&&<div role="alert"><RefusalState code={notice}/></div>}
  {state==="ready"&&!sel&&screen!=="M01-S02"&&<Panel title={t.work} headingLevel={2}><PatientSearch lang={lang} showRegister={false} onPick={p=>void pick(p.patientId)}/></Panel>}
  {sel&&<Panel title={t.selected} headingLevel={2} action={<button type="button" className={s.secondary} disabled={busy} aria-pressed={false} onClick={()=>attributeGuard.current(()=>{pickEpoch.current++;setSel(null);setCands(null);setCandErr(false);})}><RefreshCw size={20} aria-hidden="true"/>{t.change}</button>}>
   <dl className={s.facts}><div><dt>{t.name}</dt><dd><strong>{sel.legalName??"—"}</strong></dd></div><div><dt>{t.record}</dt><dd className={s.mono}>{recordNumber(sel.patientId)}</dd></div>
    <div><dt>{t.status}</dt><dd><Badge tone={tone(sel.identityStatus)}>{stateLabel(sel.identityStatus,lang)}</Badge></dd></div>
    <div><dt>{t.sex}</dt><dd>{sexLabel(sel.administrativeSex,lang)}</dd></div>
    <div><dt>{t.dob}</dt><dd>{sel.dateOfBirth?showDate(sel.dateOfBirth,lang,"UTC"):ageLine(ageOf(null,sel.estimatedAgeYears),lang)||"—"}{sel.dateOfBirth&&ageLine(ageOf(sel.dateOfBirth),lang)?" ("+ageLine(ageOf(sel.dateOfBirth),lang)+")":""}</dd></div>
    {sel.mergedInto&&<div><dt>{t.merged}</dt><dd className={s.mono}>{recordNumber(sel.mergedInto)}</dd></div>}</dl>
   {(()=>{const href=identityCardPrintPath(sel.patientId,sel.identityStatus,sel.mergedInto,sel.legalName);return href?<p><a className={s.secondary} href={href}><Printer size={20} aria-hidden="true"/>{t.printCard}</a></p>:null;})()}</Panel>}
  {screen==="M01-S02"&&<div className={styles.panel}>
   <RegistrationForm lang={lang} register={register} guard={proceed=>attributeGuard.current(proceed)} onRegistered={registered}/>
   {created&&<RecordArrival key={created} patientId={created} lang={lang}/>}
   <ProvisionalIdentity lang={lang} patientId={created??""}/>{created&&<PatientAttributesPanel key={created} onGuardReady={registerAttributeGuard} patientId={created} lang={lang} editable={true}/>}</div>}
  {screen==="M01-S04"&&<div className={styles.panel}><div className={styles.grid}>
   <Field id="dx-name" label={t.name} value={f.name} onChange={set("name")}/>
   <label className={styles.field} htmlFor="dx-birth">{t.birth}<select id="dx-birth" value={f.birth} onChange={e=>set("birth")(e.target.value as Birth)}>
    <option value="KNOWN">{t.known}</option><option value="ESTIMATED_AGE">{t.estimated}</option><option value="UNKNOWN">{t.unknown}</option></select></label>
   {f.birth==="KNOWN"&&<Field id="dx-dob" label={t.dob} type="date" value={f.dob} onChange={set("dob")}/>}
   {f.birth==="ESTIMATED_AGE"&&<Field id="dx-age" label={t.age} value={f.age} onChange={set("age")}/>}
   <label className={styles.field} htmlFor="dx-sex">{t.sex}<select id="dx-sex" value={f.sex} onChange={e=>set("sex")(e.target.value as Sex)}>{f.sex===""&&<option value="" disabled>{t.sexNotRecorded}</option>}<option value="male">{t.sexMale}</option><option value="female">{t.sexFemale}</option></select></label>
   <label className={styles.field} htmlFor="dx-lang">{t.language2}<select id="dx-lang" value={f.lang} onChange={e=>set("lang")(e.target.value)}><option value="en">English</option><option value="fr">Français</option></select></label>
   <label className={styles.field} htmlFor="dx-reason">{t.reasonCode}<select id="dx-reason" value={f.reason} onChange={e=>set("reason")(e.target.value)}><option value="">{t.chooseReason}</option>{CHANGE_REASONS.map(c=><option key={c.code} value={c.code}>{lang==="fr"?c.fr:c.en}</option>)}</select></label></div>
   <label className={styles.field} htmlFor="dx-correction"><span><input id="dx-correction" type="checkbox" checked={f.correction} onChange={e=>set("correction")(e.target.checked)}/> {t.correction}</span></label>
   <div className={styles.actions}><button type="button" className={s.primary} disabled={busy} onClick={applyDemographics}><Save size={20} aria-hidden="true"/>{t.apply}</button></div>
   <h3>{t.lineage}</h3>{!sel||!sel.history.length?<p className={styles.muted}>{t.none}</p>:<ul>{sel.history.map(h=><li key={h.supersededRevision}>{stateLabel(h.changeKind,lang)} · {codeLabel(CHANGE_REASONS,h.reasonCode,lang)} · {showTime(h.supersededAt)}</li>)}</ul>}</div>}
  {screen==="M01-S05"&&<div className={styles.panel}><div className={styles.grid}>
   <div className={styles.field}><span>{t.target}</span>{f.target?<span className={s.actions}><span className={s.mono}>{recordNumber(f.target)}</span><button type="button" className={s.secondary} onClick={()=>set("target")("")}><RefreshCw size={20} aria-hidden="true"/>{t.change}</button></span>:<PatientSearch lang={lang} showRegister={false} onPick={p=>set("target")(p.patientId)}/>}</div>
   <label className={styles.field} htmlFor="dp-evidence-kind">{t.evidenceKind}<select id="dp-evidence-kind" value={f.evidenceKind} onChange={e=>set("evidenceKind")(e.target.value)}><option value="">{t.chooseReason}</option>{EVIDENCE_KINDS.map(c=><option key={c.code} value={c.code}>{lang==="fr"?c.fr:c.en}</option>)}</select></label>
   <Field id="dp-evidence" label={t.documentNumber} value={f.evidence} onChange={set("evidence")}/></div>
   <h3>{t.candTitle}</h3><p className={styles.muted}>{t.candNote}</p>
   <div aria-live="polite">{candErr?<p role="alert">{t.candDenied}</p>:!sel?<p className={styles.muted}>{t.noSelection}</p>:cands===null?null:!cands.length?<p className={styles.muted}>{t.candEmpty}</p>:
    <ul>{cands.map(c=><li key={c.patientId}><span className={s.mono}>{recordNumber(c.patientId)}</span> · {stateLabel(c.identityStatus,lang)} <button className={s.secondary} type="button" aria-pressed={f.target===c.patientId} onClick={()=>set("target")(c.patientId)}><Check size={20} aria-hidden="true"/>{t.candUse}</button></li>)}</ul>}</div>
   <div className={styles.actions}><button type="button" className={s.primary} disabled={busy} onClick={propose}><GitMerge size={20} aria-hidden="true"/>{t.request}</button><button type="button" className={s.secondary} disabled={busy} onClick={verify}><ShieldCheck size={20} aria-hidden="true"/>{t.verify}</button></div></div>}
  {screen==="M01-S06"&&<MergeGovernance lang={lang} source={sel?.patientId??""} selected={f.request} onSelect={set("request")}/>}
  {screen==="M01-S06"&&<AttributeCodeGovernance lang={lang}/>}
  {screen==="M01-S06"&&<IdentityProofSettings lang={lang}/>}
 </section></Dw21>;
}
