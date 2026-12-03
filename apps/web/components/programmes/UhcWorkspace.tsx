"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import type {ReactNode} from "react";
import styles from "../offline/offline.module.css";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {PatientPicker} from "../shared-pickers/pickers";
import {api as insurance} from "../../lib/insurance/client";
import {UHC_PAGES,word,type UhcSlug} from "../../lib/programmes/pages";
import {Decide,HealthIdPanel,Loaded,Table,Text,lines,useCommand,useData,type Ctx,type Paged,type Row} from "./ExchangeWorkspace";
import {OwnerScreens,Unavailable} from "./CareWorkspace";

/** UHC-F-P02: the OHN Health ID link and the M20 coverage of one local patient. Read-only except the Health ID link, which goes through X-F-P08 rules. */
export function Coverage({c,patient}:{c:Ctx;patient:string}){
 const [rows,setRows]=useState<Row[]|null>(null),[err,setErr]=useState<string|null>(null);
 useEffect(()=>{let live=true;setRows(null);setErr(null);
  void insurance<Row[]>("GET","coverages",{query:{patientRef:patient,limit:25}}).then(r=>{if(!live)return;if(r.ok)setRows(r.data);else setErr(r.error);});
  return()=>{live=false;};},[patient]);
 if(err)return <div className={`${styles.banner} ${styles.bannerWarn}`} role="alert">{err}</div>;
 if(!rows)return <div className={styles.state} role="status"><h3>{c.w("loading")}</h3></div>;
 return <Table c={c} rows={rows} cols={[["payerId","Payer","Payeur"],["policyRef","Policy","Police"],["memberRef","Member","Adhérent"],["coverageFrom","From","Du"],["coverageTo","To","Au"],["status","Status","Statut"]]}/>;
}
function BeneficiarySearch({c}:{c:Ctx}){
 const [patient,setPatient]=useState("");
 const links=useData<{items:Row[]}>(patient?"identity-links?patient="+patient:null);
 return <>
  <section className={styles.panel}><PatientPicker id="u-patient" value={patient} onChange={setPatient} lang={c.lang} label={c.w("patient")}/>
   {!patient&&<p className={styles.hint}>{c.w("pickPatient")}</p>}</section>
  {patient&&<section className={styles.panel}><h2>{c.w("ohnLink")}</h2><Loaded c={c} r={links.r} reload={links.reload}>{d=>{
   const ohn=d.items.filter(x=>x.issuer==="OHN");
   return ohn.length?<Table c={c} rows={ohn} cols={[["externalIdentifier","Health ID","Identifiant de santé"],["assurance","Assurance","Assurance"],["status","Status","Statut"],["createdAt","Created","Créé"]]}/>
    :<div className={`${styles.banner} ${styles.bannerWarn}`} role="status">{c.w("noLink")}</div>;}}</Loaded></section>}
  {patient&&<HealthIdPanel c={c} patient={patient} after={links.reload}/>}
  {patient&&<section className={styles.panel}><h2>{c.w("coverage")}</h2><Coverage c={c} patient={patient}/></section>}
 </>;
}

/** Requests for a patient (UHC-F-P03, P09, P10, P11). The requester never decides; the decision carries the authority or committee reference. */
const APP_COLS:[string,string,string][]=[["createdAt","Submitted","Soumis"],["patientRef","Patient","Patient"],["schemeRef","Scheme","Régime"],["subject","Subject","Objet"],["amountMinor","Amount","Montant"],["currency","Currency","Devise"],
 ["status","Status","Statut"],["authorityRef","Authority reference","Référence de l'autorité"],["ownerRecordRef","M19 record","Enregistrement M19"]];
function Applications({c,kind,money,owner}:{c:Ctx;kind:string;money?:boolean;owner?:boolean}){
 const {r,reload}=useData<{items:Row[]}>("uhc/applications?kind="+kind);
 const [patient,setPatient]=useState("");const [f,setF]=useState<Record<string,string>>({});const cmd=useCommand(c,reload);
 return <>
  <section className={styles.panel}><Loaded c={c} r={r} reload={reload}>{d=><Table c={c} rows={d.items} cols={money?APP_COLS:APP_COLS.filter(x=>!["amountMinor","currency","ownerRecordRef"].includes(x[0]))}
   action={x=><AppActions c={c} x={x} after={reload} owner={owner}/>}/>}</Loaded></section>
  <section className={styles.panel}><h2>{c.w("newDraft")}</h2>
   <PatientPicker id={"a-patient-"+kind} value={patient} onChange={setPatient} lang={c.lang} label={c.w("patient")}/>
   <div className={styles.formGrid}>
    <Text id={"a-scheme-"+kind} label={c.w("scheme")} value={f.scheme??""} set={v=>setF({...f,scheme:v})}/>
    <Text id={"a-subject-"+kind} label={c.w("subject")} value={f.subject??""} set={v=>setF({...f,subject:v})}/>
    {money&&<Text id={"a-amount-"+kind} label={c.w("amount")} value={f.amount??""} set={v=>setF({...f,amount:v})} type="number"/>}
    {money&&<Text id={"a-cur-"+kind} label={c.w("currency")} value={f.cur??""} set={v=>setF({...f,cur:v})}/>}
    <Text id={"a-evidence-"+kind} label={c.w("evidence")} value={f.evidence??""} set={v=>setF({...f,evidence:v})} area/>
    <Text id={"a-reason-"+kind} label={c.w("reason")} value={f.reason??""} set={v=>setF({...f,reason:v})} area/></div>
   <div className={styles.actions}><button type="button" className={styles.btn} disabled={cmd.busy||!patient} onClick={()=>void cmd.run("uhc/applications",{kind,patientRef:patient,schemeRef:f.scheme,subject:f.subject,
    evidenceRefs:lines(f.evidence??""),amountMinor:money&&f.amount?Number(f.amount):null,currency:money?f.cur:null,reason:f.reason})}>{c.w("submit2")}</button></div>{cmd.view}</section></>;
}
function AppActions({c,x,after,owner}:{c:Ctx;x:Row;after:()=>void;owner?:boolean}){
 const [ref,setRef]=useState("");const base="uhc/applications/"+String(x.id);
 if(x.status==="SUBMITTED")return <Decide c={c} path={base+"/review"} version={x.version} after={after} buttons={[{label:c.w("takeReview"),body:{}},{label:c.w("withdraw"),body:{},danger:true,to:base+"/withdraw"}]}/>;
 if(x.status==="UNDER_REVIEW")return <div><Text id={"ar-"+String(x.id)} label={c.w("authorityRef")} value={ref} set={setRef}/>
  <Decide c={c} path={base+"/decision"} version={x.version} after={after} buttons={[{label:c.w("approve"),body:{approve:true,authorityRef:ref||null}},{label:c.w("reject"),body:{approve:false,authorityRef:ref||null},danger:true}]}/></div>;
 if(owner&&x.status==="APPROVED"&&!x.ownerRecordRef)return <div><Text id={"ao-"+String(x.id)} label={c.w("ownerRef")} value={ref} set={setRef}/>
  <Decide c={c} path={base+"/owner-record"} version={x.version} after={after} buttons={[{label:c.w("link"),body:{ownerRecordRef:ref}}]}/></div>;
 return null;
}
function Dashboard({c}:{c:Ctx}){
 const {r,reload}=useData<{applications:Row[];coverageFeedback:Row[]}>("uhc/overview");
 return <Loaded c={c} r={r} reload={reload}>{d=><section className={styles.panel}>
  <Table c={c} rows={d.applications} cols={[["kind","Request","Demande"],["status","Status","Statut"],["n","Count","Nombre"]]}/>
  <h2>{c.w("feedback")}</h2><Table c={c} rows={d.coverageFeedback} cols={[["dataset","Message","Message"],["state","State","État"],["n","Count","Nombre"]]}/></section>}</Loaded>;
}
/** Coverage messages from the authority (eligibility, reservation), as received on X-F-P06. No payload is shown. */
function Feedback({c,dataset}:{c:Ctx;dataset:string}){
 const {r,reload}=useData<Paged>("inbox?page=0&size=100");
 return <section className={styles.panel}><h2>{c.w("feedback")}</h2><Loaded c={c} r={r} reload={reload}>{d=><Table c={c} rows={d.items.filter(x=>x.dataset===dataset)}
  cols={[["receivedAt","Received","Reçu"],["eventId","Message","Message"],["sourceVersion","Version","Version"],["state","State","État"],["ownerRecordRef","M20 record","Enregistrement M20"]]}/>}</Loaded>
  <p><a className={styles.link} href="/workforce/programmes/exchange/inbox">X-F-P06</a></p></section>;
}
function PatientCoverage({c,children}:{c:Ctx;children?:ReactNode}){
 const [patient,setPatient]=useState("");
 return <section className={styles.panel}><PatientPicker id="pc-patient" value={patient} onChange={setPatient} lang={c.lang} label={c.w("patient")}/>
  {children}{patient?<><h2>{c.w("coverage")}</h2><Coverage c={c} patient={patient}/></>:<p className={styles.hint}>{c.w("pickPatient")}</p>}</section>;
}
function Benefits({c}:{c:Ctx}){
 return <><OwnerScreens c={c} ids={["M20-S01","M19-S03"]}/>
  <Unavailable c={c} en="No benefit package or price is shipped. The estimate amount comes from the M19 tariff (M19-S03) and the payer's answer; this page prints the coverage on record and the explanation only." fr="Aucun forfait ni prix n'est livré. Le montant estimé vient du tarif M19 (M19-S03) et de la réponse du payeur ; cette page imprime seulement la couverture enregistrée et l'explication."/>
  <PatientCoverage c={c}><div className={styles.actions}><button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>window.print()}>{c.w("print")}</button></div>
   <p>{c.w("emergency")}</p></PatientCoverage></>;
}
const BODY:Record<UhcSlug,(p:{c:Ctx})=>ReactNode>={
 dashboard:({c})=><><OwnerScreens c={c} ids={["M20-S01"]}/><Dashboard c={c}/></>,
 "beneficiary-search":BeneficiarySearch,
 enrolment:({c})=><Applications c={c} kind="ENROLMENT"/>,
 eligibility:({c})=><><OwnerScreens c={c} ids={["M20-S01"]}/><div className={`${styles.banner} ${styles.bannerWarn}`} role="status" data-fail-closed="true">{c.w("unknownAnswer")}</div>
  <PatientCoverage c={c}/><Feedback c={c} dataset="coverage.eligibility.decided.v1"/></>,
 benefits:Benefits,
 preauthorization:({c})=><><OwnerScreens c={c} ids={["M20-S02","M20-S03"]}/><Feedback c={c} dataset="coverage.reservation.changed.v1"/></>,
 "care-access":({c})=><><div className={`${styles.banner} ${styles.bannerOk}`} role="status">{c.w("emergency")}</div><OwnerScreens c={c} ids={["M03-S02","M19-S01","M20-S01"]}/><PatientCoverage c={c}/></>,
 consumption:({c})=><><OwnerScreens c={c} ids={["M19-S02"]}/><Unavailable c={c} en="Consume, release and reverse messages to the coverage authority have no agreed dataset yet, so nothing is sent. Charges stay in M19." fr="Les messages de consommation, de libération et d'annulation vers l'autorité de couverture n'ont pas encore de jeu de données convenu ; rien n'est envoyé. Les frais restent dans M19."/></>,
 subsidy:({c})=><><OwnerScreens c={c} ids={["M19-S03"]}/><Applications c={c} kind="SUBSIDY" money owner/></>,
 contributions:({c})=><><OwnerScreens c={c} ids={["M19-S04"]}/><Applications c={c} kind="CONTRIBUTION" money owner/></>,
 grievances:({c})=><><OwnerScreens c={c} ids={["M20-S06"]}/><Applications c={c} kind="GRIEVANCE"/></>,
 reports:({c})=><Unavailable c={c} en="Utilisation and access indicators have no approved definition and no signed service and claim feed yet. No number is produced." fr="Les indicateurs d'utilisation et d'accès n'ont pas encore de définition approuvée ni de flux signé de services et de demandes. Aucun chiffre n'est produit."/>
};
export function UhcWorkspace({slug}:{slug:UhcSlug}){
 const [lang,setLang]=useShellLanguage();
 useEffect(()=>{document.documentElement.lang=lang;},[lang]);
 const c:Ctx={lang,w:k=>word(lang,k)};const page=UHC_PAGES.find(p=>p.slug===slug)!;const Body=BODY[slug];
 return <div className={styles.root}><div className={styles.shell}>
  <header className={styles.header}><div className={styles.headerText}>
   <p className={styles.eyebrow} data-programme-page={page.id}>{c.w("uhcEyebrow")} · {page.id}</p>
   <h1 className={styles.title}>{lang==="fr"?page.fr:page.en}</h1><p className={styles.intro}>{lang==="fr"?page.introFr:page.introEn}</p></div>
   <div className={styles.langBox}><label htmlFor="u-lang">{c.w("language")}</label>
    <select id="u-lang" className={styles.input} value={lang} onChange={e=>setLang(e.target.value==="fr"?"fr":"en")}><option value="en">English</option><option value="fr">Français</option></select></div></header>
  <nav aria-label={c.w("uhcNav")}><ul className={styles.nav}>{UHC_PAGES.map(p=><li key={p.slug}><Link href={"/workforce/programmes/uhc/"+p.slug} aria-current={p.slug===slug?"page":undefined}>{lang==="fr"?p.fr:p.en}</Link></li>)}</ul></nav>
  <main id="content" tabIndex={-1}><Body c={c}/></main>
 </div></div>;
}
