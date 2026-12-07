"use client";
import {screenPath,screenLabel,moduleLabel} from "../../../lib/app-shell/workforce-routes.mjs";
import {useMemo,useState} from "react";
import Link from "next/link";
import {ClipboardList,FileText,Filter,LockKeyhole,Search,Stethoscope,ShieldCheck} from "lucide-react";
import "./canonical-directory.css";
import {OpsLangSwitch,Tx,useOpsLang,type TFn} from "../../../components/OpsLang";
import {lookup,type Key} from "../../../lib/ops-lang/i18n";
type R={id:string;module:string;name:string;layout:string;primary_action:string};
type Impl={id:string;category:string};
const layoutNames:Record<string,Key>={F:"dir.layoutForm",L:"dir.layoutWorklist",D:"dir.layoutDetail",X:"dir.layoutReview",B:"dir.layoutBoard",T:"dir.layoutAnalytics",H:"dir.layoutDashboard"};
export default function CanonicalRouteDirectory({screens,implemented}:{screens:readonly R[];implemented:readonly Impl[]}){
 const {lang,change}=useOpsLang();
 const t:TFn=(k,vars)=>lookup(lang,k,vars).text;
 const [search,setSearch]=useState("");
 const [module,setModule]=useState("all");
 const [filter,setFilter]=useState("all");
 const [sort,setSort]=useState<"module"|"name">("module");
 const status=new Map(implemented.map(x=>[x.id,x.category]));
 const modules=[...new Set(screens.map(s=>s.module))];
 const visible=useMemo(()=>screens.filter(s=>{
  const match=[screenLabel(s.id,lang),moduleLabel(s.module,lang),s.primary_action].join(" ").toLowerCase().includes(search.trim().toLowerCase());
  const type=status.get(s.id)||"locked";
  return match&&(module==="all"||module===s.module)&&(filter==="all"||filter===type);
 }).sort((a,b)=>sort==="name"?a.name.localeCompare(b.name):a.module.localeCompare(b.module)||a.id.localeCompare(b.id)),[screens,search,module,filter,sort,status,lang]);
 const stats={total:screens.length,read:implemented.filter(x=>x.category==="verified-api-read-subset").length,
 functional:implemented.filter(x=>x.category==="nonclinical-functional").length,
 locked:screens.length-implemented.length};
 const labels:Record<string,Key>={"verified-api-read-subset":"dir.stateRead","nonclinical-functional":"dir.stateFunctional","locked":"dir.stateLocked"};
 return <section className="syn-dir" data-route-directory="261" lang={lang}>
  <header className="syn-dir-head"><p lang="en">Medicuria · Africa medical intelligence synchronized</p><OpsLangSwitch lang={lang} change={change}/><h1><Tx lang={lang} k="dir.title"/></h1><p><Tx lang={lang} k="dir.intro"/></p>
   <div className="syn-dir-quick"><Link href="/workforce">{t("dir.workforce")}</Link><Link href="/hospital-documents">{t("dir.hospitalDocs")}</Link><Link href="/ui/catalog">{t("dir.uiSpecs")}</Link></div>
  </header>
  <section className="syn-dir-metrics" aria-label={t("dir.metricsLabel")}>
   <article><ClipboardList size={24}/><span>{t("dir.mCanonical")}</span><strong>{stats.total} / 261</strong><small>{t("dir.mResolution")}</small></article>
   <article><Stethoscope size={24}/><span>{t("dir.mRead")}</span><strong>{stats.read}</strong><small>{t("dir.mNotClinical")}</small></article>
   <article><ShieldCheck size={24}/><span>{t("dir.mFunctional")}</span><strong>{stats.functional}</strong><small>{t("dir.mSafe")}</small></article>
   <article><LockKeyhole size={24}/><span>{t("dir.mRemaining")}</span><strong>{stats.locked}</strong><small>{t("dir.mLocked")}</small></article>
  </section>
  <section className="syn-dir-controls" aria-label={t("dir.controlsLabel")}>
   <label><Search size={18}/><span><Tx lang={lang} k="dir.find"/></span><input aria-label={t("dir.searchLabel")} value={search} maxLength={110} onChange={e=>setSearch(e.target.value)} type="search" placeholder={t("dir.searchPlaceholder")}/></label>
   <label><Filter size={18}/><span><Tx lang={lang} k="dir.module"/></span><select aria-label={t("dir.filterModule")} value={module} onChange={e=>setModule(e.target.value)}><option value="all">{t("dir.allModules")}</option>{modules.map(m=><option key={m} value={m}>{moduleLabel(m,lang)}</option>)}</select></label>
   <label><span><Tx lang={lang} k="dir.implementation"/></span><select aria-label={t("dir.filterImpl")} value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">{t("dir.allStatuses")}</option><option value="verified-api-read-subset">{t("dir.optRead")}</option><option value="nonclinical-functional">{t("dir.stateFunctional")}</option><option value="locked">{t("dir.optLocked")}</option></select></label>
   <label><span><Tx lang={lang} k="dir.sort"/></span><select aria-label={t("dir.sortLabel")} value={sort} onChange={e=>setSort(e.target.value as "module"|"name")}><option value="module">{t("dir.sortModule")}</option><option value="name">{t("dir.sortName")}</option></select></label>
  </section>
  <section className="syn-dir-panel"><h2><Tx lang={lang} k="dir.routesTitle"/></h2><p role="status" aria-live="polite">{t("dir.matching",{n:visible.length,locked:stats.locked})}</p>
   <div className="syn-dir-table-wrap"><table><thead><tr><th scope="col">{t("dir.thScreen")}</th><th scope="col">{t("dir.module")}</th><th scope="col">{t("dir.thType")}</th><th scope="col">{t("dir.thState")}</th><th scope="col">{t("dir.thRoute")}</th></tr></thead><tbody>{visible.map(s=>{
    const type=status.get(s.id)||"locked";
    return <tr key={s.id}><td><strong>{screenLabel(s.id,lang)}</strong></td><td>{moduleLabel(s.module,lang)}</td><td>{layoutNames[s.layout]?t(layoutNames[s.layout]):s.layout}</td><td>{t(labels[type])}</td><td><Link href={screenPath(s.id)}><Tx lang={lang} k="dir.open"/></Link></td></tr>;
   })}{visible.length===0&&<tr><td colSpan={5}>{t("dir.noMatch")}</td></tr>}</tbody></table></div>
  </section>
  <footer className="syn-dir-note"><FileText size={18}/><p>{t("dir.footerNote")} <Link href="/ui/catalog/workflows">{t("dir.footerLink")}</Link></p></footer>
 </section>;
}
