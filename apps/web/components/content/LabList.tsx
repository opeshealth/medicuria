"use client";
// M30-S02 laboratory tests this hospital offers, picked from the Cameroon national laboratory reference.
// Institutional data: a selection is never clinical content and is never deleted, only marked removed.
import {useLooksOnly} from "../../lib/app-shell/viewer-access";
import {CheckSquare,RefreshCw,Square} from "lucide-react";
import {useState} from "react";
import {call} from "../../lib/content/client";
import type {Failure,Page} from "../../lib/content/client";
import {ActionError,Badge,Empty,FailureView,Field,Loading,Pager,styles,useContent,useLoad} from "./ui";

type Test={refCode:string;testFr:string;testEn:string|null;disciplineFr:string|null;sectionFr:string|null;specimenFr:string|null;labLevels:string[];sourceKinds:string[];referralNote:string|null;needsClarification:boolean;reviewNote:string|null;selected:boolean;
 categoryKey:string|null;categoryEn:string|null;categoryFr:string|null;subcategoryKey:string|null;subcategoryEn:string|null;subcategoryFr:string|null;
 loincCandidates?:{loincCode:string;loincDisplayEn:string;mappingScope:string|null;exampleUnits:string|null;loincUrl:string|null}[]};
type Sub={key:string;en:string;fr:string};type Category={key:string;en:string;fr:string;subcategories:string};
type TestPage=Page<Test>&{selectedCount:number;disciplines:string[];categories?:Category[]};
const subs=(c:Category):Sub[]=>{try{return (JSON.parse(c.subcategories) as Sub[]).filter(s=>s.key).sort((a,b)=>a.key.localeCompare(b.key));}catch{return [];}};

export function LabList(){
 /** Who only reads the lists sees what is chosen; choosing is for the people who keep them. */
 const looks=useLooksOnly("formulary");
 const {t,lang}=useContent();
 const [q,setQ]=useState("");const [category,setCategory]=useState("");const [only,setOnly]=useState("");const [page,setPage]=useState(0);
 const [busy,setBusy]=useState(false);const [failure,setFailure]=useState<Failure|null>(null);
 const list=useLoad<TestPage>(s=>call("GET","stock-list/lab",{signal:s,query:{q:q.trim()||undefined,category:category||undefined,selected:only||undefined,page,size:25}}),[q,category,only,page]);
 async function toggle(x:Test){
  if(busy)return;setBusy(true);setFailure(null);
  const r=await call("POST","stock-list/lab-selections",{body:x.selected?{add:[],remove:[x.refCode]}:{add:[x.refCode],remove:[]}});
  setBusy(false);if(!r.ok){setFailure(r);return;}list.reload();
 }
 return <section className={styles.panel} aria-label={t("lb.title")}>
  <h2>{t("lb.title")}</h2>
  <p className={styles.hint}>{t("lb.intro")}</p>
  {list.data&&<p><strong>{t("lb.selectedCount",{n:list.data.selectedCount})}</strong></p>}
  <div className={styles.filters}>
   <Field id="lb-q" label={t("lb.search")}><input id="lb-q" type="search" className={styles.input} value={q} maxLength={100} onChange={e=>{setQ(e.target.value);setPage(0);}}/></Field>
   <Field id="lb-m" label={t("lb.category")}><select id="lb-m" className={styles.input} value={category} onChange={e=>{setCategory(e.target.value);setPage(0);}}>
    <option value="">{t("common.any")}</option>{(list.data?.categories??[]).map(c=><optgroup key={c.key} label={lang==="fr"?c.fr:c.en}>
     <option value={c.key}>{t("lb.allIn",{c:lang==="fr"?c.fr:c.en})}</option>{subs(c).map(x=><option key={x.key} value={x.key}>{lang==="fr"?x.fr:x.en}</option>)}</optgroup>)}</select></Field>
   <Field id="lb-o" label={t("sl.show")}><select id="lb-o" className={styles.input} value={only} onChange={e=>{setOnly(e.target.value);setPage(0);}}>
    <option value="">{t("sl.showAll")}</option><option value="true">{t("sl.showSelected")}</option><option value="false">{t("sl.showNotSelected")}</option></select></Field>
  </div>
  <div className={styles.actions}><button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={list.reload}><RefreshCw aria-hidden="true"/>{t("common.refresh")}</button></div>
  <ActionError failure={failure} onReload={()=>{setFailure(null);list.reload();}}/>
  <div aria-busy={list.phase==="loading"} style={{marginTop:12}}>
   {list.phase==="loading"&&!list.data&&<Loading/>}
   {list.phase==="failed"&&list.failure&&<FailureView failure={list.failure} onRetry={list.reload}/>}
   {list.data&&list.data.items.length===0&&list.phase!=="failed"&&<Empty/>}
   {list.data&&list.data.items.length>0&&list.phase!=="failed"&&<>
    <ul className={styles.list}>{list.data.items.map(x=><li key={x.refCode}>
     <button type="button" className={styles.row} role="checkbox" aria-checked={x.selected} disabled={busy||looks} onClick={()=>void toggle(x)}>
      <span>{x.selected?<CheckSquare aria-hidden="true"/>:<Square aria-hidden="true"/>} <strong>{lang==="en"&&x.testEn?x.testEn:x.testFr}</strong>{x.sectionFr&&<> — {x.sectionFr}</>}</span>
      <span className={styles.hint}>{x.categoryKey?<Badge tone="info">{lang==="fr"?x.categoryFr:x.categoryEn}</Badge>:x.disciplineFr&&<Badge tone="info">{x.disciplineFr}</Badge>}{x.subcategoryKey&&<> {lang==="fr"?x.subcategoryFr:x.subcategoryEn}</>}{x.labLevels.length>0&&<> {t("lb.levels",{l:x.labLevels.join(", ")})}</>}
       {x.specimenFr&&<> · {x.specimenFr}</>}{x.referralNote&&<> · <Badge tone="warn">{t("lb.referral")}</Badge></>}{x.needsClarification&&<> <Badge tone="warn">{t("lb.clarify")}</Badge></>}
       {x.reviewNote&&<> · {x.reviewNote}</>}</span>
      {(x.loincCandidates?.length??0)>0&&<span className={styles.hint}>{t("lb.loinc")}: {x.loincCandidates!.map(c=>`${c.loincCode} ${c.loincDisplayEn}${c.exampleUnits?` (${c.exampleUnits})`:""}`).join("; ")}</span>}
     </button></li>)}</ul>
    <Pager page={list.data.page} size={list.data.size} total={list.data.total} onPage={setPage}/></>}
  </div>
   <p className={styles.hint}>{t("lb.loincNotice")}</p>
 </section>;
}
