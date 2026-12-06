"use client";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {StructuredRecord} from "../StructuredRecord";
import {Ban,Banknote,Check,CheckCheck,ClipboardCheck,FilePlus2,Gavel,LogIn,PencilLine,RefreshCw,Send,ShieldPlus,TimerOff} from "lucide-react";
import {PanelAction,StateMessage} from "../dashboards/kit";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useState} from "react";
import {api,uuid,hex,ident,parseServices,parseEvidence,type Row} from "../../lib/insurance/client";
import styles from "./insurance.module.css";
import {PayerSettings} from "./PayerSettings";
import {insuranceCodeLabel,insuranceRefusal} from "../../lib/insurance/settings";
import {formatMinor} from "../../lib/m19/format";
export type Screen="M20-S01"|"M20-S02"|"M20-S03"|"M20-S04"|"M20-S05"|"M20-S06";
type Locale="en"|"fr";
const screens:{id:Screen;en:string;fr:string}[]=[
 {id:"M20-S01",en:"Payer eligibility review",fr:"Examen de l'éligibilité auprès du payeur"},
 {id:"M20-S02",en:"Payer authorization request",fr:"Demande d'autorisation au payeur"},
 {id:"M20-S03",en:"Authorization tracking",fr:"Suivi des autorisations"},
 {id:"M20-S04",en:"Claim preparation",fr:"Préparation de la demande de remboursement"},
 {id:"M20-S05",en:"Claim submission and adjudication",fr:"Soumission et décision sur la demande"},
 {id:"M20-S06",en:"Claim appeal and settlement",fr:"Appel et règlement de la demande"}
];
const dictionary={
 en:{language:"Language",refresh:"Refresh",work:"Live records",select:"Select",status:"Status",created:"Created",all:"All",
  empty:"No records found.",loading:"Loading",signin:"Hospital sign-in required.",forbidden:"Your role cannot access these records.",
  unavailable:"Insurance service unavailable.",invalid:"Some values are missing or not in the expected format. Check the IDs, the 64-character SHA-256 values, the dates and the amounts (whole numbers).",
  success:"Saved.",noSelection:"Select a record first.",
  warning:"Payer rules, accepted codes and prices are set up by the hospital and are never assumed. Anything not set up is refused. Amounts come from billing and are shown in the smallest unit of the currency, without decimals.",
  notCertified:"Not accepted for production: independent review, payer contracts and the link with billing are outstanding.",
  confirmSubmit:"Send this version to the payer? It cannot be changed or undone afterwards.",confirmSettle:"Record this settlement in billing? This cannot be undone.",
  confirmCancel:"Cancel this record? This cannot be undone.",confirmAppeal:"Submit this appeal to the payer?",
  patient:"Patient ID",payer:"Payer ID",policy:"Policy reference",member:"Member reference",holder:"Policy holder reference",from:"Coverage from",to:"Coverage to",
  coverageCreate:"Register coverage",coverage:"Coverage ID",responseRef:"Payer response reference",responseSha:"Payer response SHA-256",decision:"Eligibility decision",
  confirmedFrom:"Confirmed from",confirmedTo:"Confirmed to",exclusions:"Exclusions noted",validUntil:"Decision valid until",recordElig:"Record eligibility decision",
  history:"Eligibility checks",eligibility:"Eligibility check ID",encounter:"Encounter ID",serviceDate:"Date of service",reqFrom:"Requested from",reqTo:"Requested to",
  services:"Services (one per line: code system, code, quantity, estimate in the smallest currency unit)",support:"Clinical support reference",supportSha:"Clinical support SHA-256",due:"Payer response due (if communicated)",
  createAuth:"Save authorization draft",submitAuth:"Submit authorization request",openAuth:"Open authorization",overdue:"Overdue",
  outcome:"Outcome",decisionRef:"Payer decision reference",decisionSha:"Payer decision SHA-256",approved:"Approved amount (whole number, smallest currency unit)",limitUnits:"Approved limit (units)",
  denialReason:"Denial reason code",recordDecision:"Record payer decision",expire:"Mark expired",cancel:"Cancel",
  authIds:"Authorization IDs (separated by commas)",evidence:"Supporting documents (one per line: reference, SHA-256 value)",prepare:"Prepare claim from billing",
  validate:"Validate claim",revise:"Revise (new version)",findings:"Validation findings",versions:"Retained versions",
  submitClaim:"Submit validated claim",adjudication:"Record adjudication",remittance:"Remittance reference",responseDigest:"Response SHA-256",deniedLines:"Denied lines (one code per line)",
  confirmAdj:"Confirm adjudication (second person)",appealGround:"Appeal ground code",adjId:"Payer decision",submitAppeal:"Submit appeal",
  appealOutcome:"Appeal outcome",recordAppeal:"Record appeal decision",appealId:"Appeal",payment:"Payment reference",amount:"Settlement amount (whole number, smallest currency unit)",
  settle:"Reconcile and settle",total:"Total (smallest currency unit)",approvedCol:"Approved",version:"Version",detail:"Selected record",full:"Claim detail"},
 fr:{language:"Langue",refresh:"Actualiser",work:"Dossiers en temps réel",select:"Sélectionner",status:"État",created:"Créé",all:"Tous",
  empty:"Aucun dossier.",loading:"Chargement",signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas cet accès.",
  unavailable:"Service d'assurance indisponible.",invalid:"Des valeurs manquent ou ne sont pas au format attendu. Vérifiez les identifiants, les valeurs SHA-256 de 64 caractères, les dates et les montants (nombres entiers).",
  success:"Enregistré.",noSelection:"Sélectionnez d'abord un dossier.",
  warning:"Les règles du payeur, les codes acceptés et les tarifs sont paramétrés par l'hôpital et jamais supposés. Tout élément non paramétré est refusé. Les montants proviennent de la facturation et sont affichés dans la plus petite unité de la devise, sans décimales.",
  notCertified:"Non accepté pour la production : revue indépendante, contrats avec les payeurs et liaison avec la facturation en attente.",
  confirmSubmit:"Envoyer cette version au payeur ? Elle ne pourra plus être modifiée ni annulée.",confirmSettle:"Enregistrer ce règlement dans la facturation ? Action irréversible.",
  confirmCancel:"Annuler ce dossier ? Action irréversible.",confirmAppeal:"Soumettre cet appel au payeur ?",
  patient:"Identifiant du patient",payer:"Identifiant du payeur",policy:"Référence de la police",member:"Référence du membre",holder:"Référence du titulaire",from:"Couverture du",to:"Couverture au",
  coverageCreate:"Enregistrer la couverture",coverage:"Identifiant de la couverture",responseRef:"Référence de la réponse du payeur",responseSha:"SHA-256 de la réponse du payeur",decision:"Décision d'éligibilité",
  confirmedFrom:"Confirmée du",confirmedTo:"Confirmée au",exclusions:"Exclusions relevées",validUntil:"Décision valide jusqu'à",recordElig:"Enregistrer la décision d'éligibilité",
  history:"Vérifications d'éligibilité",eligibility:"Identifiant de la vérification d'éligibilité",encounter:"Identifiant de la consultation",serviceDate:"Date de service",reqFrom:"Demandée du",reqTo:"Demandée au",
  services:"Services (un par ligne : système de codes, code, quantité, estimation dans la plus petite unité de la devise)",support:"Référence du justificatif clinique",supportSha:"SHA-256 du justificatif clinique",due:"Réponse du payeur attendue (si communiquée)",
  createAuth:"Enregistrer le brouillon",submitAuth:"Soumettre la demande d'autorisation",openAuth:"Ouvrir l'autorisation",overdue:"En retard",
  outcome:"Résultat",decisionRef:"Référence de la décision du payeur",decisionSha:"SHA-256 de la décision",approved:"Montant approuvé (nombre entier, plus petite unité de la devise)",limitUnits:"Limite approuvée (unités)",
  denialReason:"Code du motif de refus",recordDecision:"Enregistrer la décision du payeur",expire:"Marquer expirée",cancel:"Annuler",
  authIds:"Identifiants des autorisations (séparés par des virgules)",evidence:"Pièces justificatives (une par ligne : référence, valeur SHA-256)",prepare:"Préparer depuis la facturation",
  validate:"Valider la demande",revise:"Réviser (nouvelle version)",findings:"Constats de validation",versions:"Versions conservées",
  submitClaim:"Soumettre la demande validée",adjudication:"Enregistrer la décision",remittance:"Référence de remise",responseDigest:"SHA-256 de la réponse",deniedLines:"Lignes refusées (un code par ligne)",
  confirmAdj:"Confirmer la décision (seconde personne)",appealGround:"Code du motif d'appel",adjId:"Décision du payeur",submitAppeal:"Soumettre l'appel",
  appealOutcome:"Résultat de l'appel",recordAppeal:"Enregistrer la décision d'appel",appealId:"Appel",payment:"Référence du paiement",amount:"Montant du règlement (nombre entier, plus petite unité de la devise)",
  settle:"Rapprocher et régler",total:"Total (plus petite unité de la devise)",approvedCol:"Approuvé",version:"Version",detail:"Dossier sélectionné",full:"Détail de la demande"}
} as const;
type Form=Record<string,string>;
const initial:Form={patientRef:"",payerId:"",policyRef:"",memberRef:"",holderRef:"",coverageFrom:"",coverageTo:"",coverageId:"",responseRef:"",responseSha:"",
 decision:"ELIGIBLE",confirmedFrom:"",confirmedTo:"",exclusions:"",validUntil:"",eligibilityId:"",encounterRef:"",serviceDate:"",reqFrom:"",reqTo:"",services:"",supportRef:"",
 supportSha:"",due:"",outcome:"APPROVED",decisionRef:"",decisionSha:"",approvedMinor:"",limitUnits:"",denialReason:"",authIds:"",evidence:"",remittance:"",
 responseDigest:"",deniedLines:"",groundCode:"",adjudicationId:"",appealId:"",appealOutcome:"OVERTURNED",paymentRef:"",amountMinor:""};
function Field({label,value,onChange,type="text",invalid=false}:{label:string;value:string;onChange:(v:string)=>void;type?:string;invalid?:boolean}){
 return <label className={styles.field}>{label}<input value={value} type={type} spellCheck={false} autoComplete="off" aria-invalid={invalid||undefined}
  onChange={e=>onChange(e.target.value)}/></label>;
}
function Area({label,value,onChange}:{label:string;value:string;onChange:(v:string)=>void}){
 return <label className={styles.field}>{label}<textarea rows={3} value={value} spellCheck={false} onChange={e=>onChange(e.target.value)}/></label>;
}
const listRoute:Record<Screen,string>={"M20-S01":"coverages","M20-S02":"authorizations","M20-S03":"authorizations","M20-S04":"claims","M20-S05":"claims","M20-S06":"claims"};
const filters:Record<Screen,string[]>={"M20-S01":[],"M20-S02":["DRAFT","SUBMITTED"],"M20-S03":["SUBMITTED","APPROVED","DENIED","EXPIRED","CANCELLED","DRAFT"],
 "M20-S04":["DRAFT","VALIDATED","CANCELLED"],"M20-S05":["VALIDATED","SUBMITTED","ADJUDICATED"],"M20-S06":["ADJUDICATED","APPEALED","SETTLED"]};
const minor=(v:string)=>/^\d{1,15}$/.test(v)?Number(v):null;
const isoInstant=(v:string)=>{const d=new Date(v);return v&&!Number.isNaN(d.getTime())?d.toISOString():null;};
export function InsuranceWorkbench({screen}:{screen:Screen}){
 const profile=useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=dictionary[lang];
 const name=(code:unknown)=>insuranceCodeLabel(code,lang);
 // Amounts arrive as whole numbers in the smallest unit of the currency. The number of decimal places is not sent, so none is assumed.
 const amount=(value:unknown,currency:unknown)=>value===null||value===undefined||!/^-?\d+$/.test(String(value))?"—":formatMinor(String(value),0,typeof currency==="string"?currency:"",lang);
 const day=(value:unknown)=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value??""));if(!m)return value?String(value):"—";const f=profile.values.dateFormat;return f==="MM/DD/YYYY"?m[2]+"/"+m[3]+"/"+m[1]:f==="YYYY-MM-DD"?m[0]:m[3]+"/"+m[2]+"/"+m[1];};
 const [form,setForm]=useState<Form>(initial);
 const [rows,setRows]=useState<Row[]>([]);
 const [selected,setSelected]=useState<Row|null>(null);
 const [detail,setDetail]=useState<Row|null>(null);
 const [checks,setChecks]=useState<Row[]>([]);
 const [state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"error">("loading");
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[bad,setBad]=useState(false);
 const [filter,setFilter]=useState("");
 const [findings,setFindings]=useState<Row[]>([]);
 const change=(key:string)=>(value:string)=>setForm(s=>({...s,[key]:value}));
 const current=screens.find(x=>x.id===screen)!;
 const route=listRoute[screen];
 const refresh=useCallback(async()=>{
  const query:Record<string,number|string>={limit:50};
  if(filter)query.status=filter;
  const response=await api<Row[]>("GET",route,{query});
  if(response.ok){setRows(response.data);setSelected(prev=>response.data.find(x=>x.id===prev?.id)||null);setState("ready");}
  else{setRows([]);setSelected(null);setDetail(null);setNotice(response.error);
   setState(response.status===401?"signin":response.status===403?"forbidden":"error");}
 },[filter,route]);
 useEffect(()=>{void refresh();},[refresh]);
 const loadDetail=useCallback(async(row:Row)=>{
  setDetail(null);setChecks([]);
  if(screen==="M20-S01"){const r=await api<Row[]>("GET","eligibility/"+row.id,{query:{limit:50}});if(r.ok)setChecks(r.data);return;}
  const r=await api<Row>("GET",(route==="authorizations"?"authorization/":"claim/")+row.id);
  if(r.ok)setDetail(r.data);else setNotice(insuranceRefusal(r.error,lang));
 },[route,screen,lang]);
 const select=(row:Row)=>{setSelected(row);setFindings([]);void loadDetail(row);};
 const run=async(path:string,body:object,confirmText?:string)=>{
  if(busy)return;
  if(confirmText&&typeof window!=="undefined"&&!window.confirm(confirmText))return;
  setBusy(true);setNotice("");setBad(false);
  try{
   const response=await api<Row>("POST",path,{body});
   if(!response.ok){setNotice(insuranceRefusal(response.error,lang));setBad(true);return;}
   if(Array.isArray(response.data.findings))setFindings(response.data.findings as Row[]);
   await refresh();if(selected)void loadDetail(selected);
   setNotice(t.success+(response.data.status?" "+t.status+(lang==="fr"?" : ":": ")+name(response.data.status):"")+(response.data.outcome?" · "+name(response.data.outcome):""));
  }finally{setBusy(false);}
 };
 const invalid=()=>{setNotice(t.invalid);setBad(true);};
 const need=():Row|null=>{if(!selected){setNotice(t.noSelection);return null;}return selected;};
 const ver=(r:Row)=>Number(r.version??0);
 // ---- S01
 const createCoverage=()=>{
  if(!uuid.test(form.patientRef)||!uuid.test(form.payerId)||!form.policyRef.trim()||!form.memberRef.trim()||!form.coverageFrom)return invalid();
  void run("coverage-create",{patientRef:form.patientRef,payerId:form.payerId,policyRef:form.policyRef.trim(),memberRef:form.memberRef.trim(),
   holderRef:form.holderRef.trim()||null,coverageFrom:form.coverageFrom,coverageTo:form.coverageTo||null});
 };
 const recordElig=()=>{
  const c=need();if(!c)return;
  const until=isoInstant(form.validUntil);
  if(!form.responseRef.trim()||!hex.test(form.responseSha)||!until||(form.decision==="ELIGIBLE"&&!form.confirmedFrom))return invalid();
  void run("eligibility-record",{coverageId:c.id,sourceResponseRef:form.responseRef.trim(),sourceResponseSha256:form.responseSha,decision:form.decision,
   confirmedFrom:form.confirmedFrom||null,confirmedTo:form.confirmedTo||null,exclusions:form.exclusions||null,validUntil:until});
 };
 // ---- S02 / S03
 const createAuth=()=>{
  const services=parseServices(form.services),due=form.due?isoInstant(form.due):null;
  if(!uuid.test(form.eligibilityId)||!uuid.test(form.encounterRef)||!form.reqFrom||!form.reqTo||!services||!form.supportRef.trim()||!hex.test(form.supportSha)||(form.due&&!due))return invalid();
  void run("auth-create",{eligibilityId:form.eligibilityId,encounterRef:form.encounterRef,requestedFrom:form.reqFrom,requestedTo:form.reqTo,services,
   clinicalSupportRef:form.supportRef.trim(),clinicalSupportSha256:form.supportSha,responseDueAt:due});
 };
 const decide=()=>{
  const a=need();if(!a)return;
  const body:Record<string,unknown>={expectedVersion:ver(a),outcome:form.outcome,decisionRef:form.decisionRef.trim(),decisionSha256:form.decisionSha};
  if(!body.decisionRef||!hex.test(form.decisionSha))return invalid();
  if(form.outcome==="APPROVED"){
   const m=minor(form.approvedMinor),until=isoInstant(form.validUntil);
   if(m===null||!until||(form.limitUnits&&!/^\d{1,9}$/.test(form.limitUnits)))return invalid();
   body.approvedMinor=m;body.limitUnits=form.limitUnits?Number(form.limitUnits):null;body.validUntil=until;
  }else{
   if(!ident.test(form.denialReason))return invalid();
   body.denialReasonCode=form.denialReason;
  }
  void run("auth-decision/"+a.id,body);
 };
 // ---- S04..S06
 const prepare=()=>{
  const ev=parseEvidence(form.evidence),auths=form.authIds.split(",").map(x=>x.trim()).filter(Boolean);
  if(!uuid.test(form.encounterRef)||!uuid.test(form.coverageId)||!ev||auths.some(x=>!uuid.test(x)))return invalid();
  void run("claim-prepare",{encounterRef:form.encounterRef,coverageId:form.coverageId,authorizationIds:auths,evidence:ev,...(form.serviceDate?{serviceDate:form.serviceDate}:{})});
 };
 const revise=()=>{
  const c=need();if(!c)return;
  const ev=parseEvidence(form.evidence),auths=form.authIds.split(",").map(x=>x.trim()).filter(Boolean);
  if(!ev||auths.some(x=>!uuid.test(x)))return invalid();
  void run("claim-revise/"+c.id,{expectedVersion:ver(c),authorizationIds:auths,evidence:ev});
 };
 const simple=(path:string,confirmText?:string)=>{const c=need();if(!c)return;void run(path+"/"+c.id,{expectedVersion:ver(c)},confirmText);};
 const adjudicate=()=>{
  const c=need();if(!c)return;
  const m=minor(form.approvedMinor);
  if(m===null||!form.remittance.trim()||!hex.test(form.responseDigest))return invalid();
  const denied=form.deniedLines.split("\n").map(x=>x.trim()).filter(Boolean).map(code=>({code}));
  void run("adjudication/"+c.id,{expectedVersion:ver(c),outcome:form.outcome==="APPROVED"?"PAID":form.outcome,approvedMinor:m,deniedLines:denied,
   remittanceRef:form.remittance.trim(),responseSha256:form.responseDigest});
 };
 const confirmAdj=()=>{
  const c=need();if(!c)return;
  if(!uuid.test(form.adjudicationId))return invalid();
  void run("adjudication-confirm/"+form.adjudicationId,{expectedVersion:ver(c),claimId:c.id});
 };
 const appeal=()=>{
  const c=need();if(!c)return;
  const ev=parseEvidence(form.evidence);
  if(!uuid.test(form.adjudicationId)||!ident.test(form.groundCode)||!ev||!ev.length)return invalid();
  void run("appeal/"+c.id,{expectedVersion:ver(c),adjudicationId:form.adjudicationId,groundCode:form.groundCode,evidence:ev},t.confirmAppeal);
 };
 const appealDecision=()=>{
  const c=need();if(!c)return;
  const m=minor(form.approvedMinor);
  if(!uuid.test(form.appealId)||m===null||!form.decisionRef.trim()||!hex.test(form.decisionSha))return invalid();
  void run("appeal-decision/"+form.appealId,{expectedVersion:ver(c),claimId:c.id,outcome:form.appealOutcome,approvedMinor:m,decisionRef:form.decisionRef.trim(),decisionSha256:form.decisionSha});
 };
 const settle=()=>{
  const c=need();if(!c)return;
  const m=minor(form.amountMinor);
  if(m===null||!form.paymentRef.trim())return invalid();
  void run("settlement/"+c.id,{expectedVersion:ver(c),paymentRef:form.paymentRef.trim(),amountMinor:m},t.confirmSettle);
 };
 const status=String(selected?.status??"");
 const adjudications=((detail?.adjudications as Row[]|undefined)??[]);
 const appeals=((detail?.appeals as Row[]|undefined)??[]);
 return <section className={styles.root}>
  <div className={styles.head} data-module-id="M20" data-screen-id={screen} data-title={current[lang]}>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}>
    <option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <p className={styles.notice} role="note">{t.warning}</p>
  <div className={styles.head}><h2>{t.work}</h2><PanelAction onClick={()=>{if(!busy)void refresh();}} icon={RefreshCw}>{t.refresh}</PanelAction></div>
  {state==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
  {state==="signin"&&<StateMessage kind="login" message={t.signin} action={<PanelAction href={screenPath("G-S01")} icon={LogIn}>{lang==="fr"?"Se connecter":"Sign in"}</PanelAction>}/>}
  {state==="forbidden"&&<div role="alert"><StateMessage kind="denied" message={t.forbidden}/></div>}
  {state==="error"&&<StateMessage kind="error" title={t.unavailable} message={notice?insuranceRefusal(String(notice),lang):t.unavailable}/>}
  {state==="ready"&&<div className={styles.panel}>
   {filters[screen].length>0&&<label className={styles.field}>{t.status}<select value={filter} onChange={e=>setFilter(e.target.value)}>
    <option value="">{t.all}</option>{filters[screen].map(x=><option key={x} value={x}>{name(x)}</option>)}</select></label>}
   {!rows.length?<StateMessage kind="empty" message={t.empty}/>:<div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th scope="col">{t.select}</th><th scope="col">{t.status}</th><th scope="col">{t.patient}</th><th scope="col">{t.total}</th><th scope="col">{t.created}</th></tr></thead>
    <tbody>{rows.map(row=><tr key={row.id}>
     <td><button type="button" className={styles.secondary} aria-pressed={selected?.id===row.id} onClick={()=>select(row)}>{row.id.slice(0,8)}</button></td>
     <td>{name(row.status)}{row.overdue?<strong> · {t.overdue}</strong>:null}</td>
     <td><code>{String(row.patient_ref??"").slice(0,12)}…</code></td>
     <td>{amount(row.total_minor??row.estimate_minor,row.currency)}</td>
     <td>{row.created_at?showTime(String(row.created_at),{seconds:true}):"—"}</td></tr>)}</tbody>
   </table></div>}
   {selected&&<details className={styles.details} open={screen==="M20-S03"}>
    <summary>{t.detail}: {selected.id}</summary>
    <StructuredRecord value={Object.fromEntries(Object.entries(detail??selected).filter(([key])=>!["versions","validations","adjudications","appeals","settlement"].includes(key)))} lang={lang}/>
   </details>}
   {screen==="M20-S01"&&checks.length>0&&<details className={styles.details} open><summary>{t.history} ({checks.length})</summary>
    <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th scope="col">{t.decision}</th><th scope="col">{t.confirmedFrom}</th><th scope="col">{t.confirmedTo}</th><th scope="col">{t.validUntil}</th><th scope="col">{t.exclusions}</th></tr></thead>
     <tbody>{checks.map(c=><tr key={c.id}><td>{name(c.decision)}</td><td>{day(c.confirmed_from)}</td><td>{day(c.confirmed_to)}</td>
      <td>{c.valid_until?showTime(String(c.valid_until)):"—"}</td><td>{String(c.exclusions??"—")}</td></tr>)}</tbody></table></div></details>}
   {detail&&route==="claims"&&<details className={styles.details}><summary>{t.full}</summary>
    <p>{t.versions}: {((detail.versions as Row[]|undefined)??[]).length}</p>
    <StructuredRecord value={{versions:detail.versions,validations:detail.validations,adjudications:detail.adjudications,appeals:detail.appeals,settlement:detail.settlement}} lang={lang}/></details>}
   {findings.length>0&&<div role="alert"><h3>{t.findings}</h3><ul>{findings.map((f,i)=><li key={i}>{name(f.kind)} · {String(f.codeSystem)} / {String(f.code)}</li>)}</ul></div>}
  </div>}
  {state==="ready"&&<div className={styles.panel}>
   {screen==="M20-S01"&&<>
    <PayerSettings lang={lang} busy={busy} setBusy={setBusy} setNotice={setNotice}/>
    <h2>{t.coverageCreate}</h2>
    <form onSubmit={e=>{e.preventDefault();createCoverage();}}><div className={styles.grid}>
     <Field label={t.patient} value={form.patientRef} onChange={change("patientRef")}/><Field label={t.payer} value={form.payerId} onChange={change("payerId")}/>
     <Field label={t.policy} value={form.policyRef} onChange={change("policyRef")}/><Field label={t.member} value={form.memberRef} onChange={change("memberRef")}/>
     <Field label={t.holder} value={form.holderRef} onChange={change("holderRef")}/>
     <Field label={t.from} type="date" value={form.coverageFrom} onChange={change("coverageFrom")}/><Field label={t.to} type="date" value={form.coverageTo} onChange={change("coverageTo")}/>
    </div><button disabled={busy} type="submit"><ShieldPlus aria-hidden="true"/>{t.coverageCreate}</button></form>
    <h2>{t.recordElig}</h2>
    <form onSubmit={e=>{e.preventDefault();recordElig();}}><div className={styles.grid}>
     <Field label={t.responseRef} value={form.responseRef} onChange={change("responseRef")}/><Field label={t.responseSha} value={form.responseSha} onChange={change("responseSha")}/>
     <label className={styles.field}>{t.decision}<select value={form.decision} onChange={e=>change("decision")(e.target.value)}>
      {["ELIGIBLE","NOT_ELIGIBLE","INCONCLUSIVE"].map(x=><option key={x} value={x}>{name(x)}</option>)}</select></label>
     <Field label={t.validUntil} type="datetime-local" value={form.validUntil} onChange={change("validUntil")}/>
     <Field label={t.confirmedFrom} type="date" value={form.confirmedFrom} onChange={change("confirmedFrom")}/><Field label={t.confirmedTo} type="date" value={form.confirmedTo} onChange={change("confirmedTo")}/>
     <Field label={t.exclusions} value={form.exclusions} onChange={change("exclusions")}/>
    </div><button disabled={busy||!selected} type="submit"><ClipboardCheck aria-hidden="true"/>{t.recordElig}</button></form></>}
   {screen==="M20-S02"&&<>
    <h2>{t.createAuth}</h2>
    <form onSubmit={e=>{e.preventDefault();createAuth();}}><div className={styles.grid}>
     <Field label={t.eligibility} value={form.eligibilityId} onChange={change("eligibilityId")}/><Field label={t.encounter} value={form.encounterRef} onChange={change("encounterRef")}/>
     <Field label={t.reqFrom} type="date" value={form.reqFrom} onChange={change("reqFrom")}/><Field label={t.reqTo} type="date" value={form.reqTo} onChange={change("reqTo")}/>
     <Field label={t.support} value={form.supportRef} onChange={change("supportRef")}/><Field label={t.supportSha} value={form.supportSha} onChange={change("supportSha")}/>
     <Field label={t.due} type="datetime-local" value={form.due} onChange={change("due")}/>
    </div><Area label={t.services} value={form.services} onChange={change("services")}/>
    <button disabled={busy} type="submit"><FilePlus2 aria-hidden="true"/>{t.createAuth}</button></form>
    {status==="DRAFT"&&<div className={styles.actions}><button type="button" disabled={busy} onClick={()=>simple("auth-submit",t.confirmSubmit)}><Send aria-hidden="true"/>{t.submitAuth}</button></div>}</>}
   {screen==="M20-S03"&&<>
    <h2>{t.openAuth}</h2>
    {status==="SUBMITTED"&&<form onSubmit={e=>{e.preventDefault();decide();}}><div className={styles.grid}>
     <label className={styles.field}>{t.outcome}<select value={form.outcome} onChange={e=>change("outcome")(e.target.value)}>{["APPROVED","DENIED"].map(x=><option key={x} value={x}>{name(x)}</option>)}</select></label>
     <Field label={t.decisionRef} value={form.decisionRef} onChange={change("decisionRef")}/><Field label={t.decisionSha} value={form.decisionSha} onChange={change("decisionSha")}/>
     {form.outcome==="APPROVED"?<>
      <Field label={t.approved} value={form.approvedMinor} onChange={change("approvedMinor")}/><Field label={t.limitUnits} value={form.limitUnits} onChange={change("limitUnits")}/>
      <Field label={t.validUntil} type="datetime-local" value={form.validUntil} onChange={change("validUntil")}/></>
      :<Field label={t.denialReason} value={form.denialReason} onChange={change("denialReason")}/>}
     </div><button disabled={busy} type="submit"><Gavel aria-hidden="true"/>{t.recordDecision}</button></form>}
    <div className={styles.actions}>
     {status==="APPROVED"&&<button type="button" className={styles.secondary} disabled={busy} onClick={()=>{const a=need();if(a)void run("auth-close/"+a.id+"/expire",{expectedVersion:ver(a)});}}><TimerOff aria-hidden="true"/>{t.expire}</button>}
     {(status==="DRAFT"||status==="APPROVED")&&<button type="button" className={styles.secondary} disabled={busy} onClick={()=>{const a=need();if(a)void run("auth-close/"+a.id+"/cancel",{expectedVersion:ver(a)},t.confirmCancel);}}><Ban aria-hidden="true"/>{t.cancel}</button>}
    </div></>}
   {screen==="M20-S04"&&<>
    <h2>{t.prepare}</h2>
    <form onSubmit={e=>{e.preventDefault();prepare();}}><div className={styles.grid}>
     <Field label={t.encounter} value={form.encounterRef} onChange={change("encounterRef")}/><Field label={t.coverage} value={form.coverageId} onChange={change("coverageId")}/>
     <Field label={t.authIds} value={form.authIds} onChange={change("authIds")}/><Field label={t.serviceDate} type="date" value={form.serviceDate} onChange={change("serviceDate")}/></div>
     <Area label={t.evidence} value={form.evidence} onChange={change("evidence")}/>
     <div className={styles.actions}><button disabled={busy} type="submit"><FilePlus2 aria-hidden="true"/>{t.prepare}</button>
      {status==="DRAFT"||status==="VALIDATED"?<button type="button" className={styles.secondary} disabled={busy} onClick={revise}><PencilLine aria-hidden="true"/>{t.revise}</button>:null}</div></form>
    <div className={styles.actions}>
     {status==="DRAFT"&&<button type="button" disabled={busy} onClick={()=>simple("claim-validate")}><Check aria-hidden="true"/>{t.validate}</button>}
     {(status==="DRAFT"||status==="VALIDATED")&&<button type="button" className={styles.secondary} disabled={busy} onClick={()=>simple("claim-cancel",t.confirmCancel)}><Ban aria-hidden="true"/>{t.cancel}</button>}</div></>}
   {screen==="M20-S05"&&<>
    <h2>{t.adjudication}</h2>
    {status==="VALIDATED"&&<div className={styles.actions}><button type="button" disabled={busy} onClick={()=>simple("claim-submit",t.confirmSubmit)}><Send aria-hidden="true"/>{t.submitClaim}</button></div>}
    {status==="SUBMITTED"&&<><form onSubmit={e=>{e.preventDefault();adjudicate();}}><div className={styles.grid}>
     <label className={styles.field}>{t.outcome}<select value={form.outcome==="APPROVED"?"PAID":form.outcome} onChange={e=>change("outcome")(e.target.value)}>
      {["PAID","PARTIAL","DENIED"].map(x=><option key={x} value={x}>{name(x)}</option>)}</select></label>
     <Field label={t.approved} value={form.approvedMinor} onChange={change("approvedMinor")}/>
     <Field label={t.remittance} value={form.remittance} onChange={change("remittance")}/><Field label={t.responseDigest} value={form.responseDigest} onChange={change("responseDigest")}/>
     </div><Area label={t.deniedLines} value={form.deniedLines} onChange={change("deniedLines")}/>
     <button disabled={busy} type="submit"><Gavel aria-hidden="true"/>{t.adjudication}</button></form>
     <form onSubmit={e=>{e.preventDefault();confirmAdj();}}>
      <label className={styles.field}>{t.adjId}<select value={form.adjudicationId} onChange={e=>change("adjudicationId")(e.target.value)}>
       <option value="">—</option>{adjudications.filter(a=>a.status==="RECORDED").map(a=><option key={String(a.id)} value={String(a.id)}>{String(a.id).slice(0,8)} · {name(a.outcome)}</option>)}</select></label>
      <button disabled={busy} type="submit"><CheckCheck aria-hidden="true"/>{t.confirmAdj}</button></form></>}</>}
   {screen==="M20-S06"&&<>
    <h2>{t.submitAppeal}</h2>
    {status==="ADJUDICATED"&&<><form onSubmit={e=>{e.preventDefault();appeal();}}><div className={styles.grid}>
     <label className={styles.field}>{t.adjId}<select value={form.adjudicationId} onChange={e=>change("adjudicationId")(e.target.value)}>
      <option value="">—</option>{adjudications.filter(a=>a.status==="CONFIRMED").map(a=><option key={String(a.id)} value={String(a.id)}>{String(a.id).slice(0,8)} · {name(a.outcome)}</option>)}</select></label>
     <Field label={t.appealGround} value={form.groundCode} onChange={change("groundCode")}/></div>
     <Area label={t.evidence} value={form.evidence} onChange={change("evidence")}/>
     <button disabled={busy} type="submit"><Send aria-hidden="true"/>{t.submitAppeal}</button></form>
     <form onSubmit={e=>{e.preventDefault();settle();}}><h2>{t.settle}</h2><div className={styles.grid}>
      <Field label={t.payment} value={form.paymentRef} onChange={change("paymentRef")}/><Field label={t.amount} value={form.amountMinor} onChange={change("amountMinor")}/></div>
      <button disabled={busy} type="submit"><Banknote aria-hidden="true"/>{t.settle}</button></form></>}
    {status==="APPEALED"&&<form onSubmit={e=>{e.preventDefault();appealDecision();}}><h2>{t.recordAppeal}</h2><div className={styles.grid}>
     <label className={styles.field}>{t.appealId}<select value={form.appealId} onChange={e=>change("appealId")(e.target.value)}>
      <option value="">—</option>{appeals.filter(a=>a.status==="SUBMITTED").map(a=><option key={String(a.id)} value={String(a.id)}>{String(a.id).slice(0,8)}</option>)}</select></label>
     <label className={styles.field}>{t.appealOutcome}<select value={form.appealOutcome} onChange={e=>change("appealOutcome")(e.target.value)}>
      {["OVERTURNED","PARTIAL","UPHELD"].map(x=><option key={x} value={x}>{name(x)}</option>)}</select></label>
     <Field label={t.approved} value={form.approvedMinor} onChange={change("approvedMinor")}/>
     <Field label={t.decisionRef} value={form.decisionRef} onChange={change("decisionRef")}/><Field label={t.decisionSha} value={form.decisionSha} onChange={change("decisionSha")}/>
     </div><button disabled={busy} type="submit"><Gavel aria-hidden="true"/>{t.recordAppeal}</button></form>}</>}
  </div>}
  {notice&&state==="ready"&&<p className={styles.notice} role={bad?"alert":"status"} aria-live="polite">{notice}</p>}
  <p className={styles.footer}>{t.notCertified}</p>
 </section>;
}
