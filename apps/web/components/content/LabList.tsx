"use client";
// M30-S02 laboratory tests this hospital offers, picked from the Cameroon national laboratory reference.
// Institutional data: a selection is never clinical content and is never deleted, only marked removed.
import {CheckSquare,RefreshCw,Square} from "lucide-react";
import {useState} from "react";
import {call,newKey} from "../../lib/content/client";
import type {Failure,Page} from "../../lib/content/client";
import {ActionError,Badge,Empty,FailureView,Field,Loading,Pager,styles,useContent,useLoad} from "./ui";

type Test={refCode:string;testFr:string;testEn:string|null;disciplineFr:string|null;sectionFr:string|null;specimenFr:string|null;labLevels:string[];sourceKinds:string[];referralNote:string|null;needsClarification:boolean;reviewNote:string|null;selected:boolean};
type TestPage=Page<Test>&{selectedCount:number;disciplines:string[]};

export function LabList(){
 const {t,lang}=useContent();
 const [q,setQ]=useState("");const [discipline,setDiscipline]=useState("");const [only,setOnly]=useState("");const [page,setPage]=useState(0);
 const [busy,setBusy]=useState(false);const [failure,setFailure]=useState<Failure|null>(null);
 const list=useLoad<TestPage>(s=>call("GET","stock-list/lab",{signal:s,query:{q:q.trim()||undefined,discipline:discipline||undefined,selected:only||undefined,page,size:25}}),[q,discipline,only,page]);
 async function toggle(x:Test){
  if(busy)return;setBusy(true);setFailure(null);
  const r=await call("POST","stock-list/lab-selections",{key:newKey(),body:x.selected?{add:[],remove:[x.refCode]}:{add:[x.refCode],remove:[]}});
  setBusy(false);if(!r.ok){setFailure(r);return;}list.reload();
 }
 return <section className={styles.panel} aria-label={t("lb.title")}>
  <h2>{t("lb.title")}</h2>
  <p className={styles.hint}>{t("lb.intro")}</p>
  {list.data&&<p><strong>{t("lb.selectedCount",{n:list.data.selectedCount})}</strong></p>}
  <div className={styles.filters}>
   <Field id="lb-q" label={t("lb.search")}><input id="lb-q" type="search" className={styles.input} value={q} maxLength={100} onChange={e=>{setQ(e.target.value);setPage(0);}}/></Field>
   <Field id="lb-m" label={t("lb.discipline")}><select id="lb-m" className={styles.input} value={discipline} onChange={e=>{setDiscipline(e.target.value);setPage(0);}}>
    <option value="">{t("common.any")}</option>{(list.data?.disciplines??[]).map(m=><option key={m} value={m}>{m}</option>)}</select></Field>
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
     <button type="button" className={styles.row} role="checkbox" aria-checked={x.selected} disabled={busy} onClick={()=>void toggle(x)}>
      <span>{x.selected?<CheckSquare aria-hidden="true"/>:<Square aria-hidden="true"/>} <strong>{lang==="en"&&x.testEn?x.testEn:x.testFr}</strong>{x.sectionFr&&<> — {x.sectionFr}</>}</span>
      <span className={styles.hint}>{x.disciplineFr&&<Badge tone="info">{x.disciplineFr}</Badge>}{x.labLevels.length>0&&<> {t("lb.levels",{l:x.labLevels.join(", ")})}</>}
       {x.specimenFr&&<> · {x.specimenFr}</>}{x.referralNote&&<> · <Badge tone="warn">{t("lb.referral")}</Badge></>}{x.needsClarification&&<> <Badge tone="warn">{t("lb.clarify")}</Badge></>}
       {x.reviewNote&&<> · {x.reviewNote}</>}</span>
     </button></li>)}</ul>
    <Pager page={list.data.page} size={list.data.size} total={list.data.total} onPage={setPage}/></>}
  </div>
 </section>;
}
