"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import type {ReactNode} from "react";
import styles from "../offline/offline.module.css";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {PatientPicker} from "../shared-pickers/pickers";
import {api as insurance} from "../../lib/insurance/client";
import {UHC_PAGES,word,type UhcSlug} from "../../lib/programmes/pages";
import {HealthIdPanel,Loaded,Table,useData,type Ctx,type Row} from "./ExchangeWorkspace";

/** UHC-F-P02: the OHN Health ID link and the M20 coverage of one local patient. Read-only except the Health ID link, which goes through X-F-P08 rules. */
function Coverage({c,patient}:{c:Ctx;patient:string}){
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
const BODY:Record<UhcSlug,(p:{c:Ctx})=>ReactNode>={"beneficiary-search":BeneficiarySearch};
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
