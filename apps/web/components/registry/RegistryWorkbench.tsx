"use client";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {bff,uuid,reason,evidence} from "../../lib/clinical-bff";
import {AttributeCodeGovernance,PatientAttributesPanel,type AttributeLeaveGuard} from "./PatientAttributes";
import styles from "../../app/workforce/referrals/referrals.module.css";
import {PatientSearch} from "./PatientSearch";
import {Panel,Badge,type Tone} from "../dashboards/kit";
import {UserPlus,Save,ShieldCheck,GitMerge,RefreshCw,Check} from "lucide-react";
import {recordNumber,sexLabel,ageYears} from "../../lib/registry/patient-search";
import s from "./patient-search.module.css";
import {MergeGovernance} from "./MergeGovernance";
import {IdentityProofSettings} from "./IdentityProofSettings";
import {ProvisionalIdentity} from "./ProvisionalIdentity";
export type Screen="M01-S02"|"M01-S04"|"M01-S05"|"M01-S06";
type Locale="en"|"fr";
type Patient={patientId:string;identityStatus:string;revision:number};
type Detail={patientId:string;identityStatus:string;revision:number;mergedInto:string|null;legalName:string|null;dateOfBirth:string|null;estimatedAgeYears:number|null;birthInformation:string;language:string;administrativeSex?:string|null;history:{supersededRevision:number;changeKind:string;reasonCode:string;supersededAt:string}[]};
type Page={items:Patient[];nextCursor?:string};
type Cand={patientId:string;candidateRevision:number;identityStatus:string;basis:string};
const screens:{id:Screen;en:string;fr:string}[]=[
 {id:"M01-S02",en:"New patient registration",fr:"Enregistrement d'un nouveau patient"},
 {id:"M01-S04",en:"Demographic correction",fr:"Correction démographique"},
 {id:"M01-S05",en:"Duplicate identity review",fr:"Examen des doublons d'identité"},
 {id:"M01-S06",en:"Merge approval and lineage",fr:"Approbation de fusion et historique"}];
const dict={
 en:{language:"Language",refresh:"Refresh",work:"Find the patient",select:"Select",status:"Identity status",revision:"Revision",
  more:"Load more",empty:"No patients found in your scope.",signin:"Hospital sign-in required.",forbidden:"Your role cannot access these records.",
  unavailable:"Registry service unavailable.",denied:"Action refused: ",success:"The server accepted the action.",invalid:"Check the entered values.",
  candTitle:"Possible duplicates (same name and date of birth)",candEmpty:"No possible duplicate found for this patient. This does not prove the patient is registered only once.",candUse:"Use as merge target",candNote:"A possible duplicate is never confirmed automatically, and nothing is merged without approval.",candDenied:"The duplicate list is not available to your role.",
  noSelection:"Select a patient first.",warning:"Identity changes are evidence-based and never automatic. Verification and merge decisions need a different person from the one who registered or requested.",
  name:"Full legal name",dob:"Date of birth",birth:"Birth information",language2:"Preferred language",reasonCode:"Reason for the change (code, for example NAME_CORRECTION)",
  correction:"This is a correction (changes a verified name, birth date or administrative sex)",apply:"Save demographic change",verify:"Verify identity",evidence:"Evidence reference (document or form number)",
  target:"Record to keep",request:"Propose merge (nothing is merged)",requestId:"Merge request",approve:"Approve merge",reject:"Reject merge",
  decisionReason:"Decision reason code (e.g. CONFIRMED_SAME)",lineage:"Superseded demographic states",none:"No superseded states.",merged:"Merged into",
  known:"Known",estimated:"Estimated age",unknown:"Unknown",age:"Estimated age (years)",selected:"Selected patient",record:"Record no.",change:"Change patient",
  registerTitle:"Provisional registration",registerBtn:"Register provisional patient",cleared:"I have reviewed possible duplicates and none matches",registered:"Registered. The identity stays provisional until another staff member verifies it.",unknownNote:"Unknown name or birth date is stored as unknown, never invented.",sex:"Administrative sex",sexMale:"Male",sexFemale:"Female",sexOther:"Other",sexUnknown:"Unknown"},
 fr:{language:"Langue",refresh:"Actualiser",work:"Trouver le patient",select:"Sélectionner",status:"État d'identité",revision:"Révision",
  more:"Charger la suite",empty:"Aucun patient dans votre périmètre.",signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas cet accès.",
  unavailable:"Service du registre indisponible.",denied:"Action refusée : ",success:"Action acceptée par le serveur.",invalid:"Vérifiez les valeurs saisies.",
  candTitle:"Doublons possibles (même nom et même date de naissance)",candEmpty:"Aucun doublon possible trouvé pour ce patient. Cela ne prouve pas qu'il n'est enregistré qu'une fois.",candUse:"Utiliser comme patient conservé",candNote:"Un doublon possible n'est jamais confirmé automatiquement, et rien n'est fusionné sans approbation.",candDenied:"La liste des doublons n'est pas accessible à votre rôle.",
  noSelection:"Sélectionnez d'abord un patient.",warning:"Les changements d'identité reposent sur des preuves et ne sont jamais automatiques. La vérification et la fusion exigent une personne différente de celle qui a enregistré ou demandé.",
  name:"Nom légal complet",dob:"Date de naissance",birth:"Information de naissance",language2:"Langue préférée",reasonCode:"Motif du changement (code, par exemple NAME_CORRECTION)",
  correction:"Il s'agit d'une correction (modifie un nom, une date de naissance ou un sexe administratif vérifiés)",apply:"Enregistrer la modification",verify:"Vérifier l'identité",evidence:"Référence de la preuve (numéro du document ou du formulaire)",
  target:"Dossier à conserver",request:"Proposer une fusion (rien n'est fusionné)",requestId:"Demande de fusion",approve:"Approuver la fusion",reject:"Rejeter la fusion",
  decisionReason:"Code du motif de décision (ex. CONFIRMED_SAME)",lineage:"États démographiques remplacés",none:"Aucun état remplacé.",merged:"Fusionné dans",
  known:"Connue",estimated:"Âge estimé",unknown:"Inconnue",age:"Âge estimé (années)",selected:"Patient sélectionné",record:"N° de dossier",change:"Changer de patient",
  registerTitle:"Enregistrement provisoire",registerBtn:"Enregistrer un patient provisoire",cleared:"J'ai vérifié les doublons possibles et aucun ne correspond",registered:"Enregistré. L'identité reste provisoire jusqu'à sa vérification par un autre membre du personnel.",unknownNote:"Un nom ou une date de naissance inconnus sont enregistrés comme inconnus, jamais inventés.",sex:"Sexe administratif",sexMale:"Masculin",sexFemale:"Féminin",sexOther:"Autre",sexUnknown:"Inconnu"}
} as const;
const tone=(status:string):Tone|undefined=>status==="VERIFIED"?"good":status==="PROVISIONAL"?"warning":status==="MERGED"?"info":undefined;
const BIRTH=["KNOWN","ESTIMATED_AGE","UNKNOWN"] as const;
type Birth=typeof BIRTH[number];
/** HL7 FHIR AdministrativeGender; unknown is a valid answer and is never replaced by a guess. */
const SEX=["male","female","other","unknown"] as const;
type Sex=typeof SEX[number];
function Field({label,value,onChange,id,type="text"}:{label:string;value:string;onChange:(v:string)=>void;id:string;type?:string}){
 return <label className={styles.field} htmlFor={id}>{label}<input id={id} type={type} value={value} spellCheck={false} autoComplete="off" onChange={e=>onChange(e.target.value)}/></label>;
}
export function RegistryWorkbench({screen}:{screen:Screen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=dict[lang];
 const attributeGuard=useRef<AttributeLeaveGuard>(proceed=>proceed());
 const registerAttributeGuard=useCallback((guard:AttributeLeaveGuard)=>{attributeGuard.current=guard;},[]);
 const [rows,setRows]=useState<Patient[]>([]),[next,setNext]=useState<string|undefined>();
 const [sel,setSel]=useState<Detail|null>(null);
 const [cands,setCands]=useState<Cand[]|null>(null),[candErr,setCandErr]=useState(false);
 const [state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"error">("loading");
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[created,setCreated]=useState<string|null>(null);
 const [f,setF]=useState({name:"",dob:"",birth:"KNOWN" as Birth,age:"",lang:"en",sex:"unknown" as Sex,reason:"",correction:false,evidence:"",target:"",request:"",decision:"",cleared:false});
 const set=<K extends keyof typeof f>(k:K)=>(v:(typeof f)[K])=>setF(s=>({...s,[k]:v}));
 const current=screens.find(x=>x.id===screen)!;
 const load=useCallback(async(after?:string)=>{
  const r=await bff<Page>("registry","GET","page",{query:after?{limit:25,after}:{limit:25}});
  if(r.ok){setRows(p=>after?[...p,...r.data.items]:r.data.items);setNext(r.data.nextCursor);setState("ready");}
  else{setRows([]);setNotice(serverMessage(r.error,lang));setState(r.status===401?"signin":r.status===403?"forbidden":"error");}
 },[]);
 useEffect(()=>{void load();},[load]);
 const pick=async(id:string)=>{
  const r=await bff<Detail>("registry","GET","read/"+id);
  if(!r.ok){setNotice(t.denied+serverMessage(r.error,lang));return;}
  setSel(r.data);setCands(null);setCandErr(false);
  if(screen==="M01-S05"){const c=await bff<{items:Cand[]}>("registry","GET","candidates/"+id);if(c.ok)setCands(c.data.items);else setCandErr(true);}
  setF(s=>({...s,name:r.data.legalName||"",dob:r.data.dateOfBirth||"",birth:(BIRTH as readonly string[]).includes(r.data.birthInformation)?r.data.birthInformation as Birth:"UNKNOWN",age:r.data.estimatedAgeYears==null?"":String(r.data.estimatedAgeYears),lang:r.data.language,sex:(SEX as readonly string[]).includes(r.data.administrativeSex??"")?r.data.administrativeSex as Sex:"unknown"}));
 };
 const run=async(route:string,body:object)=>{
  if(busy)return;setBusy(true);setNotice("");
  try{
   const r=await bff<Record<string,unknown>>("registry","POST",route,{body});
   if(!r.ok){setNotice(t.denied+serverMessage(r.error,lang));return;}
   setNotice(t.success);await load();if(sel)await pick(sel.patientId);
  }finally{setBusy(false);}
 };
 const need=()=>{if(!sel){setNotice(t.noSelection);return false;}return true;};
 const register=()=>{
  const age=f.age===""?null:Number(f.age);
  if(!f.cleared||(f.birth==="KNOWN"&&!/^\d{4}-\d{2}-\d{2}$/.test(f.dob))||(f.birth==="ESTIMATED_AGE"&&!(age!==null&&Number.isInteger(age)&&age>=0&&age<=130))||(f.birth==="KNOWN"&&Number.isNaN(Date.parse(f.dob)))){setNotice(t.invalid);return;}
  void (async()=>{
   if(busy)return;setBusy(true);setNotice("");
   try{
    const r=await bff<{patientId:string}>("registry","POST","register",{body:{commandId:crypto.randomUUID(),legalName:f.name.trim()||null,dateOfBirth:f.birth==="KNOWN"?f.dob:null,
     estimatedAgeYears:f.birth==="ESTIMATED_AGE"?age:null,birthInformation:f.birth,language:f.lang,administrativeSex:f.sex,duplicateReviewCleared:f.cleared}});
    if(!r.ok){setNotice(t.denied+serverMessage(r.error,lang));return;}
    setNotice(t.registered+" ("+r.data.patientId.slice(0,8)+")");setCreated(r.data.patientId);setF(s=>({...s,name:"",dob:"",age:"",cleared:false}));await load();
   }finally{setBusy(false);}
  })();
 };
 const applyDemographics=()=>{
  if(!need())return;
  const age=f.age===""?null:Number(f.age);
  if(!reason.test(f.reason)||(f.birth==="KNOWN"&&!/^\d{4}-\d{2}-\d{2}$/.test(f.dob))||(f.birth==="ESTIMATED_AGE"&&!(age!==null&&Number.isInteger(age)&&age>=0&&age<=130))){setNotice(t.invalid);return;}
  void run("demographics/"+sel!.patientId,{commandId:crypto.randomUUID(),expectedRevision:sel!.revision,correction:f.correction,reasonCode:f.reason,
   legalName:f.name.trim()||null,dateOfBirth:f.birth==="KNOWN"?f.dob:null,estimatedAgeYears:f.birth==="ESTIMATED_AGE"?age:null,birthInformation:f.birth,language:f.lang,administrativeSex:f.sex});
 };
 const verify=()=>{if(!need())return;if(!evidence.test(f.evidence)){setNotice(t.invalid);return;}
  void run("verify/"+sel!.patientId,{commandId:crypto.randomUUID(),expectedRevision:sel!.revision,evidenceRef:f.evidence});};
 const propose=()=>{if(!need())return;if(!uuid.test(f.target)||f.target.toLowerCase()===sel!.patientId||!evidence.test(f.evidence)){setNotice(t.invalid);return;}
  void run("merge-request",{commandId:crypto.randomUUID(),sourcePatientId:sel!.patientId,targetPatientId:f.target.toLowerCase(),evidenceRef:f.evidence});};
 return <main className={styles.root} lang={lang} data-screen-id={screen}>
  <div className={styles.head}>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <p className={styles.warning} role="note">{t.warning}</p>
  <nav className={styles.nav} data-workspace-peer-navigation aria-label={lang==="fr"?"Identité des patients":"Patient identity"}>{screens.map(s=><Link key={s.id} data-screen-id={s.id} href={screenPath(s.id)} aria-current={s.id===screen?"page":undefined}>{s[lang]}</Link>)}</nav>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {state==="loading"&&<p role="status">Loading / Chargement</p>}
  {state==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}
  {state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {state==="error"&&<div role="alert"><RefusalState code={notice}/></div>}
  {state==="ready"&&!sel&&<Panel title={t.work} headingLevel={2}><PatientSearch lang={lang} showRegister={false} onPick={p=>void pick(p.patientId)}/></Panel>}
  {sel&&<Panel title={t.selected} headingLevel={2} action={<button type="button" className={s.secondary} disabled={busy} aria-pressed={false} onClick={()=>attributeGuard.current(()=>{setSel(null);setCands(null);setCandErr(false);})}><RefreshCw size={20} aria-hidden="true"/>{t.change}</button>}>
   <dl className={s.facts}><div><dt>{t.name}</dt><dd><strong>{sel.legalName??"—"}</strong></dd></div><div><dt>{t.record}</dt><dd className={s.mono}>{recordNumber(sel.patientId)}</dd></div>
    <div><dt>{t.status}</dt><dd><Badge tone={tone(sel.identityStatus)}>{stateLabel(sel.identityStatus,lang)}</Badge></dd></div>
    <div><dt>{t.sex}</dt><dd>{sexLabel(sel.administrativeSex,lang)}</dd></div>
    <div><dt>{t.dob}</dt><dd>{sel.dateOfBirth??(sel.estimatedAgeYears!=null?"~"+sel.estimatedAgeYears:"—")}{sel.dateOfBirth&&ageYears(sel.dateOfBirth)!==null?" ("+ageYears(sel.dateOfBirth)+")":""}</dd></div>
    {sel.mergedInto&&<div><dt>{t.merged}</dt><dd className={s.mono}>{recordNumber(sel.mergedInto)}</dd></div>}</dl></Panel>}
  {screen==="M01-S02"&&<div className={styles.panel}><h2>{t.registerTitle}</h2><p className={styles.muted}>{t.unknownNote}</p><div className={styles.grid}>
   <Field id="rg-name" label={t.name} value={f.name} onChange={set("name")}/>
   <label className={styles.field} htmlFor="rg-birth">{t.birth}<select id="rg-birth" value={f.birth} onChange={e=>set("birth")(e.target.value as Birth)}>
    <option value="KNOWN">{t.known}</option><option value="ESTIMATED_AGE">{t.estimated}</option><option value="UNKNOWN">{t.unknown}</option></select></label>
   {f.birth==="KNOWN"&&<Field id="rg-dob" label={t.dob} type="date" value={f.dob} onChange={set("dob")}/>}
   {f.birth==="ESTIMATED_AGE"&&<Field id="rg-age" label={t.age} value={f.age} onChange={set("age")}/>}
   <label className={styles.field} htmlFor="rg-sex">{t.sex}<select id="rg-sex" value={f.sex} onChange={e=>set("sex")(e.target.value as Sex)}><option value="male">{t.sexMale}</option><option value="female">{t.sexFemale}</option><option value="other">{t.sexOther}</option><option value="unknown">{t.sexUnknown}</option></select></label>
   <label className={styles.field} htmlFor="rg-lang">{t.language2}<select id="rg-lang" value={f.lang} onChange={e=>set("lang")(e.target.value)}><option value="en">English</option><option value="fr">Français</option></select></label></div>
   <label className={styles.field} htmlFor="rg-cleared"><span><input id="rg-cleared" type="checkbox" checked={f.cleared} onChange={e=>set("cleared")(e.target.checked)}/> {t.cleared}</span></label>
   <div className={styles.actions}><button type="button" className={s.primary} disabled={busy||!f.cleared} onClick={()=>attributeGuard.current(register)}><UserPlus size={20} aria-hidden="true"/>{t.registerBtn}</button></div><ProvisionalIdentity lang={lang} patientId={created??(sel?.identityStatus==="PROVISIONAL"?sel.patientId:"")}/>{created&&<PatientAttributesPanel key={created} onGuardReady={registerAttributeGuard} patientId={created} lang={lang} editable={true}/>}</div>}
  {screen==="M01-S04"&&<div className={styles.panel}><h2>{current[lang]}</h2><div className={styles.grid}>
   <Field id="dx-name" label={t.name} value={f.name} onChange={set("name")}/>
   <label className={styles.field} htmlFor="dx-birth">{t.birth}<select id="dx-birth" value={f.birth} onChange={e=>set("birth")(e.target.value as Birth)}>
    <option value="KNOWN">{t.known}</option><option value="ESTIMATED_AGE">{t.estimated}</option><option value="UNKNOWN">{t.unknown}</option></select></label>
   {f.birth==="KNOWN"&&<Field id="dx-dob" label={t.dob} type="date" value={f.dob} onChange={set("dob")}/>}
   {f.birth==="ESTIMATED_AGE"&&<Field id="dx-age" label={t.age} value={f.age} onChange={set("age")}/>}
   <label className={styles.field} htmlFor="dx-sex">{t.sex}<select id="dx-sex" value={f.sex} onChange={e=>set("sex")(e.target.value as Sex)}><option value="male">{t.sexMale}</option><option value="female">{t.sexFemale}</option><option value="other">{t.sexOther}</option><option value="unknown">{t.sexUnknown}</option></select></label>
   <label className={styles.field} htmlFor="dx-lang">{t.language2}<select id="dx-lang" value={f.lang} onChange={e=>set("lang")(e.target.value)}><option value="en">English</option><option value="fr">Français</option></select></label>
   <Field id="dx-reason" label={t.reasonCode} value={f.reason} onChange={set("reason")}/></div>
   <label className={styles.field} htmlFor="dx-correction"><span><input id="dx-correction" type="checkbox" checked={f.correction} onChange={e=>set("correction")(e.target.checked)}/> {t.correction}</span></label>
   <div className={styles.actions}><button type="button" className={s.primary} disabled={busy} onClick={applyDemographics}><Save size={20} aria-hidden="true"/>{t.apply}</button></div>
   <h3>{t.lineage}</h3>{!sel||!sel.history.length?<p className={styles.muted}>{t.none}</p>:<ul>{sel.history.map(h=><li key={h.supersededRevision}>{stateLabel(h.changeKind,lang)} · {h.reasonCode} · {showTime(h.supersededAt)}</li>)}</ul>}</div>}
  {screen==="M01-S05"&&<div className={styles.panel}><h2>{current[lang]}</h2><div className={styles.grid}>
   <div className={styles.field}><span>{t.target}</span>{f.target?<span className={s.actions}><span className={s.mono}>{recordNumber(f.target)}</span><button type="button" className={s.secondary} onClick={()=>set("target")("")}><RefreshCw size={20} aria-hidden="true"/>{t.change}</button></span>:<PatientSearch lang={lang} showRegister={false} onPick={p=>set("target")(p.patientId)}/>}</div>
   <Field id="dp-evidence" label={t.evidence} value={f.evidence} onChange={set("evidence")}/></div>
   <h3>{t.candTitle}</h3><p className={styles.muted}>{t.candNote}</p>
   <div aria-live="polite">{candErr?<p role="alert">{t.candDenied}</p>:!sel?<p className={styles.muted}>{t.noSelection}</p>:cands===null?null:!cands.length?<p className={styles.muted}>{t.candEmpty}</p>:
    <ul>{cands.map(c=><li key={c.patientId}><span className={s.mono}>{recordNumber(c.patientId)}</span> · {stateLabel(c.identityStatus,lang)} <button className={s.secondary} type="button" aria-pressed={f.target===c.patientId} onClick={()=>set("target")(c.patientId)}><Check size={20} aria-hidden="true"/>{t.candUse}</button></li>)}</ul>}</div>
   <div className={styles.actions}><button type="button" className={s.primary} disabled={busy} onClick={propose}><GitMerge size={20} aria-hidden="true"/>{t.request}</button><button type="button" className={s.secondary} disabled={busy} onClick={verify}><ShieldCheck size={20} aria-hidden="true"/>{t.verify}</button></div></div>}
  {screen==="M01-S06"&&<MergeGovernance lang={lang} source={sel?.patientId??""} selected={f.request} onSelect={set("request")}/>}
  {screen==="M01-S06"&&<AttributeCodeGovernance lang={lang}/>}
  {screen==="M01-S06"&&<IdentityProofSettings lang={lang}/>}
 </main>;
}
