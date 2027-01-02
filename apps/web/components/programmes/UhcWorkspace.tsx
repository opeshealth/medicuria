"use client";
import {ArrowRight,Printer,Search,Send} from "lucide-react";
import {programmeDisplayText} from "../../lib/programmes/pages";
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import type {ReactNode} from "react";
import styles from "../offline/offline.module.css";
import {StateMessage} from "../dashboards/kit";
import {OutsideShell} from "../app-shell/ShellControls";
import {PrintShownButton} from "../drawn-support/PrintShownButton";
import {printDocument} from "../print/PrintPreview";
import {sectionsOf} from "../print/print-page";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {PatientPicker} from "../shared-pickers/pickers";
import {api as insurance} from "../../lib/insurance/client";
import {UHC_PAGES,word,type UhcSlug} from "../../lib/programmes/pages";
import {wholeAmount} from "../../lib/programmes/whole-amount";
import {AmountText,Badge,Decide,HealthIdPanel,Loaded,PageIcon,Pick,Table,Text,lines,useCommand,useData,type Ctx,type Paged,type Row} from "./ExchangeWorkspace";
import {OwnerScreens,Unavailable} from "./CareWorkspace";
import {cellText} from "../../lib/programmes/codes";
import {IndicatorsPanel} from "./IndicatorsPanel";

/** UHC-F-P02: the OHN Health ID link and the M20 coverage of one local patient. Read-only except the Health ID link, which goes through X-F-P08 rules. */
export function Coverage({c,patient}:{c:Ctx;patient:string}){
 const [rows,setRows]=useState<Row[]|null>(null),[err,setErr]=useState<string|null>(null);
 useEffect(()=>{let live=true;setRows(null);setErr(null);
  void insurance<Row[]>("GET","coverages",{query:{patientRef:patient,limit:25}}).then(r=>{if(!live)return;if(r.ok)setRows(r.data);else setErr(r.error);});
  return()=>{live=false;};},[patient]);
 if(err)return <div className={`${styles.banner} ${styles.bannerWarn}`} role="alert">{c.lang==="fr"?"La couverture n'a pas pu être lue ; cela ne signifie pas qu'il n'y en a aucune.":"Coverage could not be read; this does not mean there is none."}</div>;
 if(!rows)return <StateMessage kind="loading" message={c.w("loading")}/>;
 return <Table c={c} rows={rows} cols={[["payerId","Payer","Payeur"],["policyRef","Policy","Police"],["memberRef","Member","Adhérent"],["coverageFrom","From","Du"],["coverageTo","To","Au"],["status","Status","Statut"]]}/>;
}
/** Finds a patient and the coverage identities linked to them. */
function BeneficiarySearch({c}:{c:Ctx}){
 const [patient,setPatient]=useState("");
 const links=useData<{items:Row[]}>(patient?"identity-links?patient="+patient:null);
 return <>
  <section className={styles.panel}><PatientPicker id="u-patient" value={patient} onChange={setPatient} lang={c.lang} label={c.w("patient")}/>
   {!patient&&<p className={styles.hint}>{c.w("pickPatient")}</p>}</section>
  {patient&&<section className={styles.panel}><h2>{c.w("ohnLink")}</h2><Loaded c={c} r={links.r} reload={links.reload}>{d=>{
   const ohn=d.items.filter(x=>x.issuer==="OHN");
   return ohn.length?<Table c={c} rows={ohn} cols={[["externalIdentifier","Health ID","Identifiant de santé"],["assurance","Assurance","Niveau de preuve"],["status","Status","Statut"],["createdAt","Created","Créé"]]}/>
    :<div className={`${styles.banner} ${styles.bannerWarn}`} role="status">{c.w("noLink")}</div>;}}</Loaded></section>}
  {patient&&<HealthIdPanel c={c} patient={patient} after={links.reload}/>}
  {patient&&<section className={styles.panel}><h2>{c.w("coverage")}</h2><Coverage c={c} patient={patient}/></section>}
  {patient&&<RegistrySearch c={c} patient={patient}/>}{patient&&<Answers c={c} kind="REGISTRY" subject={patient}/>}
 </>;
}

/** Requests for a patient (UHC-F-P03, P09, P10, P11). The requester never decides; the decision carries the authority or committee reference. */
const APP_COLS:[string,string,string][]=[["createdAt","Submitted","Soumis"],["patientRef","Patient","Patient"],["schemeRef","Scheme","Régime"],["subject","Subject","Objet"],["amountMinor","Amount","Montant"],["currency","Currency","Devise"],
 ["status","Status","Statut"],["authorityAnswer","Authority answer","Réponse de l'autorité"],["authorityRef","Authority reference","Référence de l'autorité"],["ownerRecordRef","Billing record","Enregistrement de facturation"]];
/** Applications of one kind (enrolment, subsidy, grievance and so on), with the form for a new one. */
function Applications({c,kind,money,owner}:{c:Ctx;kind:string;money?:boolean;owner?:boolean}){
 const {r,reload}=useData<{items:Row[]}>("uhc/applications?kind="+kind);
 const [patient,setPatient]=useState("");const [f,setF]=useState<Record<string,string>>({});const cmd=useCommand(c,reload);const amount=wholeAmount(money?f.amount:"");
 return <>
  <section className={styles.panel}><Loaded c={c} r={r} reload={reload}>{d=><Table c={c} rows={d.items} cols={money?APP_COLS:APP_COLS.filter(x=>!["amountMinor","currency","ownerRecordRef"].includes(x[0]))}
   action={x=><AppActions c={c} x={x} after={reload} owner={owner}/>}/>}</Loaded></section>
  <section className={styles.panel}><h2>{c.w("newDraft")}</h2>
   <PatientPicker id={"a-patient-"+kind} value={patient} onChange={setPatient} lang={c.lang} label={c.w("patient")}/>
   <div className={styles.formGrid}>
    <Text id={"a-scheme-"+kind} label={c.w("scheme")} value={f.scheme??""} set={v=>setF({...f,scheme:v})}/>
    <Text id={"a-subject-"+kind} label={c.w("subject")} value={f.subject??""} set={v=>setF({...f,subject:v})}/>
    {money&&<AmountText id={"a-amount-"+kind} label={c.w("amount")} value={f.amount??""} set={v=>setF({...f,amount:v})}/>}
    {money&&<Text id={"a-cur-"+kind} label={c.w("currency")} value={f.cur??""} set={v=>setF({...f,cur:v})}/>}
    <Text id={"a-evidence-"+kind} label={c.w("evidence")} value={f.evidence??""} set={v=>setF({...f,evidence:v})} area/>
    <Text id={"a-reason-"+kind} label={c.w("reason")} value={f.reason??""} set={v=>setF({...f,reason:v})} area/></div>
   <div className={styles.actions}><button type="button" className="button-primary" disabled={cmd.busy||!patient||!amount.ok&&amount.reason!=="empty"} onClick={()=>void cmd.run("uhc/applications",{kind,patientRef:patient,schemeRef:f.scheme,subject:f.subject,
    evidenceRefs:lines(f.evidence??""),amountMinor:amount.ok?amount.minor:null,currency:money?f.cur:null,reason:f.reason})}><Send aria-hidden="true"/>{c.w("submit2")}</button></div>{cmd.view}</section></>;
}
/** The next steps of one application, according to its state. A decision carries the reference of the authority. */
function AppActions({c,x,after,owner}:{c:Ctx;x:Row;after:()=>void;owner?:boolean}){
 const [ref,setRef]=useState("");const base="uhc/applications/"+String(x.id);
 const ask=x.kind!=="GRIEVANCE"&&(x.status==="SUBMITTED"||x.status==="UNDER_REVIEW")?<AskAuthority c={c} x={x} after={after}/>:null;
 if(x.status==="SUBMITTED")return <div>{ask}<Decide c={c} path={base+"/review"} version={x.version} after={after} buttons={[{label:c.w("takeReview"),body:{}},{label:c.w("withdraw"),body:{},danger:true,to:base+"/withdraw"}]}/></div>;
 if(x.status==="UNDER_REVIEW")return <div>{ask}<Text id={"ar-"+String(x.id)} label={c.w("authorityRef")} value={ref} set={setRef}/>
  <Decide c={c} path={base+"/decision"} version={x.version} after={after} buttons={[{label:c.w("approve"),body:{approve:true,authorityRef:ref||null}},{label:c.w("reject"),body:{approve:false,authorityRef:ref||null},danger:true}]}/></div>;
 if(owner&&x.status==="APPROVED"&&!x.ownerRecordRef)return <div><Text id={"ao-"+String(x.id)} label={c.w("ownerRef")} value={ref} set={setRef}/>
  <Decide c={c} path={base+"/owner-record"} version={x.version} after={after} buttons={[{label:c.w("link"),body:{ownerRecordRef:ref}}]}/></div>;
 return null;
}
/**
 * UHC adapters (UHC-F-P02 registry, P03 authority, P04 eligibility, P05 tariff). Each needs its facility setting and an HTTPS adapter that a second person
 * activated. An answer is a dated reference only: the payer, registry or authority decides, and UNKNOWN or UNCONFIGURED is never "not covered".
 */
const ANSWER_COLS:[string,string,string][]=[["recordedAt","Asked","Demandé"],["kind","Adapter","Adaptateur"],["sourceRef","Source","Source"],["outcome","Answer","Réponse"],["resultCode","Detail","Détail"],
 ["externalRef","Their reference","Leur référence"],["expiresAt","Current until","Actuelle jusqu'au"]];
function AnswerView({c,a}:{c:Ctx;a:Row}){
 const result=(a.result??{}) as Row;
 return <div className={`${styles.banner} ${a.outcome==="UNKNOWN"||a.outcome==="UNCONFIGURED"?styles.bannerWarn:styles.bannerOk}`} role="status" data-binding="false">
  <p><strong>{c.w("outcomeU")}:</strong> <Badge v={a.outcome}/> <span className={styles.mono}>{String(a.resultCode??"")}</span></p>
  {Object.keys(result).length>0&&<p>{cellText(c.lang,result)}</p>}<p>{c.w("notBinding")}</p></div>;
}
function Answers({c,kind,subject}:{c:Ctx;kind:string;subject?:string}){
 const {r,reload}=useData<{items:Row[]}>("uhc/answers?kind="+kind+(subject?"&subject="+subject:""));
 return <section className={styles.panel}><h2>{c.w("answers")}</h2><Loaded c={c} r={r} reload={reload}>{d=><Table c={c} rows={d.items} cols={ANSWER_COLS}/>}</Loaded></section>;
}
function EligibilityCheck({c}:{c:Ctx}){
 const [patient,setPatient]=useState("");const [f,setF]=useState<Record<string,string>>({});const [answer,setAnswer]=useState<Row|null>(null);const cmd=useCommand(c,()=>{});
 const t=(k:string,label:string,area?:boolean,type?:string)=><Text id={"e-"+k} label={c.w(label)} value={f[k]??""} set={v=>setF({...f,[k]:v})} area={area} type={type}/>;
 return <><section className={styles.panel}><h2>{c.w("checkEligibility")}</h2>
  <PatientPicker id="e-patient" value={patient} onChange={setPatient} lang={c.lang} label={c.w("patient")}/>
  <div className={styles.formGrid}>{t("payer","payer")}{t("scheme","scheme")}{t("member","memberRef")}{t("provider","providerRef")}{t("encounter","encounterRef")}{t("date","serviceDate",false,"date")}{t("policy","policyVersion")}{t("codes","serviceCodes",true)}</div>
  <div className={styles.actions}><button type="button" className="button-primary" disabled={cmd.busy||!patient} onClick={()=>void cmd.run("uhc/eligibility/check",{payerRef:f.payer,patientRef:patient,encounterRef:f.encounter,schemeRef:f.scheme,
   memberRef:f.member,providerRef:f.provider,serviceCodes:lines(f.codes??""),serviceDate:f.date||null,policyVersion:f.policy||null}).then(setAnswer)}><Search aria-hidden="true"/>{c.w("checkEligibility")}</button></div>
  {cmd.view}{answer&&<AnswerView c={c} a={answer}/>}</section>
  {patient&&<Answers c={c} kind="ELIGIBILITY" subject={patient}/>}</>;
}
function RegistrySearch({c,patient}:{c:Ctx;patient:string}){
 const [f,setF]=useState<Record<string,string>>({});const [answer,setAnswer]=useState<Row|null>(null);const cmd=useCommand(c,()=>{});
 const t=(k:string,label:string,type?:string)=><Text id={"r-"+k} label={c.w(label)} value={f[k]??""} set={v=>setF({...f,[k]:v})} type={type}/>;
 return <section className={styles.panel}><h2>{c.w("searchRegistry")}</h2><div className={styles.formGrid}>{t("registry","registryRef")}{t("scheme","scheme")}{t("issuer","issuer")}{t("identifier","identifier")}{t("date","serviceDate","date")}</div>
  <div className={styles.actions}><button type="button" className="button-primary" disabled={cmd.busy} onClick={()=>void cmd.run("uhc/registry/search",{registryRef:f.registry,patientRef:patient,schemeRef:f.scheme,issuer:f.issuer,
   identifier:f.identifier,serviceDate:f.date||null}).then(setAnswer)}><Search aria-hidden="true"/>{c.w("searchRegistry")}</button></div>{cmd.view}{answer&&<AnswerView c={c} a={answer}/>}</section>;
}
function AskAuthority({c,x,after}:{c:Ctx;x:Row;after:()=>void}){
 const [src,setSrc]=useState("");const [answer,setAnswer]=useState<Row|null>(null);const cmd=useCommand(c,after);
 return <div><Text id={"aa-"+String(x.id)} label={c.w("authoritySource")} value={src} set={setSrc}/>
  <div className={styles.actions}><button type="button" className="button-secondary" disabled={cmd.busy||!src} onClick={()=>void cmd.run("uhc/authority/check",{authorityRef:src,applicationId:x.id}).then(setAnswer)}><Send aria-hidden="true"/>{c.w("askAuthority")}</button></div>
  {cmd.view}{answer&&<AnswerView c={c} a={answer}/>}</div>;
}
function TariffLookup({c}:{c:Ctx}){
 const [f,setF]=useState<Record<string,string>>({});const [answer,setAnswer]=useState<Row|null>(null);const cmd=useCommand(c,()=>{});
 const t=(k:string,label:string,area?:boolean,type?:string)=><Text id={"t-"+k} label={c.w(label)} value={f[k]??""} set={v=>setF({...f,[k]:v})} area={area} type={type}/>;
 return <section className={styles.panel}><h2>{c.w("lookupTariff")}</h2><div className={styles.formGrid}>{t("payer","payer")}{t("pkg","packageCode")}{t("date","serviceDate",false,"date")}{t("codes","serviceCodes",true)}</div>
  <div className={styles.actions}><button type="button" className="button-primary" disabled={cmd.busy} onClick={()=>void cmd.run("uhc/tariffs/lookup",{payerRef:f.payer,serviceCodes:lines(f.codes??""),serviceDate:f.date||null,
   packageCode:f.pkg||null}).then(setAnswer)}><Search aria-hidden="true"/>{c.w("lookupTariff")}</button></div>{cmd.view}{answer&&<AnswerView c={c} a={answer}/>}</section>;
}
/** Packages and tariffs the hospital copies from the payer's publication; a second person approves each one. Shipped empty. */
function Tariffs({c}:{c:Ctx}){
 const {r,reload}=useData<{items:Row[]}>("uhc/tariffs");const [f,setF]=useState<Record<string,string>>({covered:"true"});const cmd=useCommand(c,reload);const amount=wholeAmount(f.amount);
 const t=(k:string,label:string,type?:string)=><Text id={"tf-"+k} label={c.w(label)} value={f[k]??""} set={v=>setF({...f,[k]:v})} type={type}/>;
 return <section className={styles.panel}><h2>{c.w("tariffs")}</h2>
  <Loaded c={c} r={r} reload={reload}>{d=><Table c={c} rows={d.items} cols={[["sourceRef","Payer","Payeur"],["packageCode","Package","Forfait"],["serviceCode","Service","Service"],[c.lang==="fr"?"labelFr":"labelEn","Name","Nom"],
   ["amountMinor","Amount","Montant"],["currency","Currency","Devise"],["effectiveFrom","From","Du"],["status","Status","Statut"]]}
   action={x=>x.status==="DRAFT"?<Decide c={c} path={"uhc/tariffs/"+String(x.id)+"/decision"} version={x.version} after={reload} buttons={[{label:c.w("approve"),body:{approve:true}},{label:c.w("reject"),body:{approve:false},danger:true}]}/>
    :x.status==="ACTIVE"?<Decide c={c} path={"uhc/tariffs/"+String(x.id)+"/retire"} version={x.version} after={reload} buttons={[{label:c.w("retire"),body:{},danger:true}]}/>:null}/>}</Loaded>
  <h3>{c.w("newDraft")}</h3><div className={styles.formGrid}>{t("source","payer")}{t("pkg","packageCode")}{t("svc","code")}{t("en","labelEn")}{t("fr","labelFr")}<AmountText id="tf-amount" label={c.w("amount")} value={f.amount??""} set={v=>setF({...f,amount:v})}/>{t("cur","currency")}
   <Pick id="tf-covered" label={c.w("covered")} value={f.covered??"true"} set={v=>setF({...f,covered:v})} options={["true","false"]}/>{t("from","effectiveFrom","date")}{t("to","effectiveTo","date")}{t("pub","publicationRef")}{t("reason","reason")}</div>
  <div className={styles.actions}><button type="button" className="button-primary" disabled={cmd.busy||!amount.ok&&amount.reason!=="empty"} onClick={()=>void cmd.run("uhc/tariffs",{sourceRef:f.source,packageCode:f.pkg,serviceCode:f.svc,labelEn:f.en,labelFr:f.fr,
   amountMinor:amount.ok?amount.minor:null,currency:f.cur,covered:f.covered==="true",effectiveFrom:f.from||null,effectiveTo:f.to||null,publicationRef:f.pub,reason:f.reason})}><Send aria-hidden="true"/>{c.w("submit2")}</button></div>{cmd.view}</section>;
}
/** X-F-P01 for coverage: one person drafts an adapter, a second activates it; anyone with the right may stop it. Secrets are named, never typed here. */
function Adapters({c}:{c:Ctx}){
 const {r,reload}=useData<{kinds:Row[];items:Row[];realDataAuthorized:boolean}>("uhc/adapters");
 const [f,setF]=useState<Record<string,string>>({kind:"ELIGIBILITY",mode:"SYNTHETIC",auth:"OAUTH_CLIENT_CREDENTIALS",timeout:"10000",minutes:""});const cmd=useCommand(c,reload);
 const t=(k:string,label:string,type?:string)=><Text id={"ad-"+k} label={c.w(label)} value={f[k]??""} set={v=>setF({...f,[k]:v})} type={type}/>;
 const oauth=f.auth==="OAUTH_CLIENT_CREDENTIALS";
 return <section className={styles.panel}><h2>{c.w("adapters")}</h2><Loaded c={c} r={r} reload={reload}>{d=><>
  <Table c={c} rows={d.kinds.map(k=>({...k,state:k.on?"ON":"OFF"}))} cols={[["kind","Adapter","Adaptateur"],["setting","Setting","Paramètre"],["state","Setting state","État du paramètre"],["active","Active adapters","Adaptateurs actifs"]]}/>
  <Table c={c} rows={d.items} cols={[["kind","Adapter","Adaptateur"],["sourceRef","Source","Source"],["revision","Revision","Révision"],["mode","Mode","Mode"],["baseUrl","Address","Adresse"],["authMode","Authentication","Authentification"],["status","Status","Statut"]]}
   action={x=>x.status==="DRAFT"?<Decide c={c} path={"uhc/adapters/"+String(x.id)+"/decision"} version={x.version} after={reload} buttons={[{label:c.w("approve"),body:{approve:true}},{label:c.w("reject"),body:{approve:false},danger:true}]}/>
    :x.status==="ACTIVE"?<Decide c={c} path={"uhc/adapters/"+String(x.id)+"/stop"} version={x.version} after={reload} buttons={[{label:c.w("stop"),body:{},danger:true}]}/>:null}/></>}</Loaded>
  <h3>{c.w("newDraft")}</h3><div className={styles.formGrid}>
   <Pick id="ad-kind" label={c.w("adapterKind")} value={f.kind} set={v=>setF({...f,kind:v})} options={["REGISTRY","AUTHORITY","ELIGIBILITY","TARIFF"]}/>
   <Pick id="ad-mode" label={c.w("mode")} value={f.mode} set={v=>setF({...f,mode:v})} options={["SYNTHETIC","REAL"]}/>
   <Pick id="ad-auth" label={c.w("authMode")} value={f.auth} set={v=>setF({...f,auth:v})} options={["OAUTH_CLIENT_CREDENTIALS","MTLS"]}/>
   {t("source","adapterSource")}{t("base","baseUrl")}{oauth&&t("token","tokenUrl")}{oauth&&t("client","clientRef")}{oauth&&t("secret","secretRefU")}{oauth&&t("scope","tokenScope")}{t("cert","certRef")}
   {t("timeout","timeoutMs","number")}{t("minutes","referenceMinutes","number")}{t("gate","gateRef")}{t("reason","reason")}</div>
  <div className={styles.actions}><button type="button" className="button-primary" disabled={cmd.busy} onClick={()=>void cmd.run("uhc/adapters",{kind:f.kind,sourceRef:f.source,mode:f.mode,gateEvidenceRef:f.gate||null,baseUrl:f.base,
   authMode:f.auth,tokenUrl:oauth?f.token:null,clientRef:oauth?f.client:null,secretRef:oauth?f.secret:null,tokenScope:oauth&&f.scope?f.scope:null,certificateRef:f.cert||null,privateNetworkApproved:false,
   timeoutMs:Number(f.timeout),referenceMinutes:Number(f.minutes),reason:f.reason})}><Send aria-hidden="true"/>{c.w("submit2")}</button></div>{cmd.view}</section>;
}
function Dashboard({c}:{c:Ctx}){
 const {r,reload}=useData<{applications:Row[];coverageFeedback:Row[]}>("uhc/overview");
 return <Loaded c={c} r={r} reload={reload}>{d=><section className={styles.panel}>
  <Table c={c} rows={d.applications} cols={[["kind","Request","Demande"],["status","Status","Statut"],["n","Count","Nombre"]]}/>
  <h2>{c.w("feedback")}</h2><Table c={c} rows={d.coverageFeedback} cols={[["dataset","Message","Message"],["state","State","État"],["n","Count","Nombre"]]}/></section>}</Loaded>;
}
/** Coverage messages from the authority (eligibility, reservation), as received on X-F-P06. No payload is shown. */
function Feedback({c,dataset}:{c:Ctx;dataset:string}){
 const {r,reload}=useData<Paged>("inbox?page=0&size=100&dataset="+dataset);
 return <section className={styles.panel}><h2>{c.w("feedback")}</h2><Loaded c={c} r={r} reload={reload}>{d=><Table c={c} rows={d.items}
  cols={[["receivedAt","Received","Reçu"],["eventId","Message","Message"],["sourceVersion","Version","Version"],["state","State","État"],["ownerRecordRef","Insurance record","Enregistrement d’assurance"]]}/>}</Loaded>
  <p><a className={styles.link} href="/workforce/programmes/exchange/inbox"><ArrowRight size={20} aria-hidden="true"/>{c.lang==="fr"?"Messages reçus":"Received messages"}</a></p></section>;
}
function PatientCoverage({c,children,print}:{c:Ctx;children?:ReactNode;/** With a Print button: the patient's coverages on paper. */print?:boolean}){
 const [patient,setPatient]=useState(""),lines=useRef<HTMLDivElement>(null),name=usePatientNames([patient||null]);
 const paper=()=>{if(lines.current)printDocument({kind:"document",title:c.w("coverage"),subject:[["Patient",name(patient)]],sections:[...sectionsOf(lines.current),{type:"text",text:c.w("emergency")}],record:{kind:"COVERAGE_SHEET",ref:patient}},c.lang);};
 return <section className={styles.panel}><PatientPicker id="pc-patient" value={patient} onChange={setPatient} lang={c.lang} label={c.w("patient")}/>
  {children}{patient?<><h2>{c.w("coverage")}</h2>{print&&<div className={styles.actions}><button type="button" className="button-secondary" aria-haspopup="dialog" onClick={paper}><Printer aria-hidden="true"/>{c.w("print")}</button></div>}
   <div ref={lines}><Coverage c={c} patient={patient}/></div></>:<p className={styles.hint}>{c.w("pickPatient")}</p>}</section>;
}
function Benefits({c}:{c:Ctx}){
 return <><OwnerScreens c={c} ids={["M20-S01","M19-S03"]}/>
  <div className={`${styles.banner} ${styles.bannerWarn}`} role="status">{c.lang==="fr"?"Aucun forfait ni prix n'est livré. Le montant vient du payeur (adaptateur) ou d'un tarif approuvé par deux personnes ; c'est une estimation, pas un règlement. Les frais restent dans la facturation.":"No package or price is shipped. The amount comes from the payer (adapter) or a tariff two people approved; it is an estimate, not a settlement. Charges stay in billing."}</div>
  <TariffLookup c={c}/><Answers c={c} kind="TARIFF"/><Tariffs c={c}/>
  <PatientCoverage c={c} print><p>{c.w("emergency")}</p></PatientCoverage></>;
}
/** The coverage pages. An eligibility shown here does not bind the insurer, and the page says so. */
const BODY:Record<UhcSlug,(p:{c:Ctx})=>ReactNode>={
 dashboard:({c})=><><OwnerScreens c={c} ids={["M20-S01"]}/><Dashboard c={c}/><Adapters c={c}/></>,
 "beneficiary-search":BeneficiarySearch,
 enrolment:({c})=><Applications c={c} kind="ENROLMENT"/>,
 eligibility:({c})=><><OwnerScreens c={c} ids={["M20-S01"]}/><div className={`${styles.banner} ${styles.bannerWarn}`} role="status" data-fail-closed="true">{c.w("notBinding")}</div>
  <EligibilityCheck c={c}/><PatientCoverage c={c}/><Feedback c={c} dataset="coverage.eligibility.decided.v1"/></>,
 benefits:Benefits,
 preauthorization:({c})=><><OwnerScreens c={c} ids={["M20-S02","M20-S03"]}/><Feedback c={c} dataset="coverage.reservation.changed.v1"/></>,
 "care-access":({c})=><><div className={`${styles.banner} ${styles.bannerOk}`} role="status">{c.w("emergency")}</div><OwnerScreens c={c} ids={["M03-S02","M19-S01","M20-S01"]}/><PatientCoverage c={c}/></>,
 consumption:({c})=><><OwnerScreens c={c} ids={["M19-S02"]}/><Unavailable c={c} en="Consume, release and reverse messages to the coverage authority have no agreed dataset yet, so nothing is sent. Charges stay in billing." fr="Les messages de consommation, de libération et d'annulation vers l'autorité de couverture n'ont pas encore de jeu de données convenu ; rien n'est envoyé. Les frais restent dans la facturation."/></>,
 subsidy:({c})=><><OwnerScreens c={c} ids={["M19-S03"]}/><Applications c={c} kind="SUBSIDY" money owner/></>,
 contributions:({c})=><><OwnerScreens c={c} ids={["M19-S04"]}/><Applications c={c} kind="CONTRIBUTION" money owner/></>,
 grievances:({c})=><><OwnerScreens c={c} ids={["M20-S06"]}/><Applications c={c} kind="GRIEVANCE"/></>,
 reports:({c})=><IndicatorsPanel c={c} page="UHC-F-P12"/>
};
/** Frame of the coverage pages; the address chooses the page. */
export function UhcWorkspace({slug}:{slug:UhcSlug}){
 const [lang,setLang]=useShellLanguage();
 useEffect(()=>{document.documentElement.lang=lang;},[lang]);
 const c:Ctx={lang,w:k=>word(lang,k)};const page=UHC_PAGES.find(p=>p.slug===slug)!;const Body=BODY[slug];
 return <div className={styles.root} data-programme-page={page.id}>
  <header className={styles.header}><div className={styles.headerText}>
   <h1>{lang==="fr"?page.fr:page.en}</h1><p className={styles.intro}>{programmeDisplayText(lang==="fr"?page.introFr:page.introEn,lang)}</p></div>
   <PrintShownButton lang={lang} title={lang==="fr"?page.fr:page.en} scope="[data-programme-page]" hideEmpty/>
   <OutsideShell><div className={styles.langBox}><label htmlFor="u-lang">{c.w("language")}</label>
    <select id="u-lang" className={styles.input} value={lang} onChange={e=>setLang(e.target.value==="fr"?"fr":"en")}><option value="en">English</option><option value="fr">Français</option></select></div></OutsideShell></header>
  <nav aria-label={c.w("uhcNav")}><ul className={styles.nav}>{UHC_PAGES.map(p=><li key={p.slug}><Link href={"/workforce/programmes/universal-health-coverage/"+p.slug} aria-current={p.slug===slug?"page":undefined}><PageIcon slug={p.slug}/>{lang==="fr"?p.fr:p.en}</Link></li>)}</ul></nav>
  <section id="content" tabIndex={-1}><Body c={c}/></section>
 </div>;
}
