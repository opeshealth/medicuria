"use client";
// M30-S02 imaging examinations this hospital offers, picked from the Cameroon national imaging reference.
// Institutional data: a selection is never clinical content and is never deleted, only marked removed.
import {useLooksOnly} from "../../lib/app-shell/viewer-access";
import {CheckSquare,RefreshCw,Square} from "lucide-react";
import {useState} from "react";
import {call} from "../../lib/content/client";
import type {Failure,Page} from "../../lib/content/client";
import {ActionError,Badge,Empty,FailureView,Field,Loading,Pager,styles,useContent,useLoad} from "./ui";

type Exam={refCode:string;examEn:string;examFr:string|null;modality:string;entryKind:string;needsClarification:boolean;sourceCount:number;reviewNote:string|null;selected:boolean};
type ExamPage=Page<Exam>&{selectedCount:number;modalities:string[]};

export function ImagingList(){
 /** Who only reads the lists sees what is chosen; choosing is for the people who keep them. */
 const looks=useLooksOnly("formulary");
 const {t,lang}=useContent();
 const [q,setQ]=useState("");const [modality,setModality]=useState("");const [only,setOnly]=useState("");const [page,setPage]=useState(0);
 const [busy,setBusy]=useState(false);const [failure,setFailure]=useState<Failure|null>(null);
 const list=useLoad<ExamPage>(s=>call("GET","stock-list/imaging",{signal:s,query:{q:q.trim()||undefined,modality:modality||undefined,selected:only||undefined,page,size:25}}),[q,modality,only,page]);
 async function toggle(x:Exam){
  if(busy)return;setBusy(true);setFailure(null);
  const r=await call("POST","stock-list/imaging-selections",{body:x.selected?{add:[],remove:[x.refCode]}:{add:[x.refCode],remove:[]}});
  setBusy(false);if(!r.ok){setFailure(r);return;}list.reload();
 }
 return <section className={styles.panel} aria-label={t("im.title")}>
  <h2>{t("im.title")}</h2>
  <p className={styles.hint}>{t("im.intro")}</p>
  {list.data&&<p><strong>{t("im.selectedCount",{n:list.data.selectedCount})}</strong></p>}
  <div className={styles.filters}>
   <Field id="im-q" label={t("im.search")}><input id="im-q" type="search" className={styles.input} value={q} maxLength={100} onChange={e=>{setQ(e.target.value);setPage(0);}}/></Field>
   <Field id="im-m" label={t("im.modality")}><select id="im-m" className={styles.input} value={modality} onChange={e=>{setModality(e.target.value);setPage(0);}}>
    <option value="">{t("common.any")}</option>{(list.data?.modalities??[]).map(m=><option key={m} value={m}>{m}</option>)}</select></Field>
   <Field id="im-o" label={t("sl.show")}><select id="im-o" className={styles.input} value={only} onChange={e=>{setOnly(e.target.value);setPage(0);}}>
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
      <span>{x.selected?<CheckSquare aria-hidden="true"/>:<Square aria-hidden="true"/>} <strong>{lang==="fr"&&x.examFr?x.examFr:x.examEn}</strong></span>
      <span className={styles.hint}><Badge tone="info">{x.modality}</Badge> {x.entryKind}{x.needsClarification&&<> <Badge tone="warn">{t("im.clarify")}</Badge></>}
       {x.reviewNote&&<> · {x.reviewNote}</>}</span>
     </button></li>)}</ul>
    <Pager page={list.data.page} size={list.data.size} total={list.data.total} onPage={setPage}/></>}
  </div>
 </section>;
}
