"use client";
// M30-S02 hospital-operations references this hospital uses: appointment services, fee labels, staff titles and
// historical consultation keys, from the Cameroon 2026 master catalogue. No prices or payers are set here.
// Institutional data: a selection is never deleted, only marked removed.
import {useLooksOnly} from "../../lib/app-shell/viewer-access";
import {CheckSquare,RefreshCw,Square} from "lucide-react";
import {useState} from "react";
import {call} from "../../lib/content/client";
import type {Failure,Page} from "../../lib/content/client";
import {ActionError,Badge,Empty,FailureView,Field,Loading,Pager,styles,useContent,useLoad} from "./ui";

const KINDS=["SERVICE","FEE_LABEL","STAFF_TITLE","HISTORICAL_KEY"] as const;
type Kind=(typeof KINDS)[number];
type Item={refCode:string;refKind:Kind;labelEn:string;labelFr:string|null;category:string|null;sourceLabel:string|null;organisation:string|null;detail:string|null;reviewNote:string|null;selected:boolean};
type ItemPage=Page<Item>&{selectedCount:number;categories:string[]};

export function OperationsList(){
 /** Who only reads the lists sees what is chosen; choosing is for the people who keep them. */
 const looks=useLooksOnly("formulary");
 const {t,lang}=useContent();
 const [kind,setKind]=useState<Kind>("SERVICE");const [q,setQ]=useState("");const [category,setCategory]=useState("");const [only,setOnly]=useState("");const [page,setPage]=useState(0);
 const [busy,setBusy]=useState(false);const [failure,setFailure]=useState<Failure|null>(null);
 const list=useLoad<ItemPage>(s=>call("GET","stock-list/operations",{signal:s,query:{kind,q:q.trim()||undefined,category:category||undefined,selected:only||undefined,page,size:25}}),[kind,q,category,only,page]);
 async function toggle(x:Item){
  if(busy)return;setBusy(true);setFailure(null);
  const r=await call("POST","stock-list/operations-selections",{body:x.selected?{add:[],remove:[x.refCode]}:{add:[x.refCode],remove:[]}});
  setBusy(false);if(!r.ok){setFailure(r);return;}list.reload();
 }
 return <section className={styles.panel} aria-label={t("op.title")}>
  <h2>{t("op.title")}</h2>
  <p className={styles.hint}>{t("op.intro")}</p>
  <div className={styles.filters}>
   <Field id="op-k" label={t("op.kind")}><select id="op-k" className={styles.input} value={kind} onChange={e=>{setKind(e.target.value as Kind);setCategory("");setPage(0);}}>
    {KINDS.map(k=><option key={k} value={k}>{t(`op.kind.${k}` as any)}</option>)}</select></Field>
   <Field id="op-q" label={t("op.search")}><input id="op-q" type="search" className={styles.input} value={q} maxLength={100} onChange={e=>{setQ(e.target.value);setPage(0);}}/></Field>
   <Field id="op-c" label={t("sl.category")}><select id="op-c" className={styles.input} value={category} onChange={e=>{setCategory(e.target.value);setPage(0);}}>
    <option value="">{t("common.any")}</option>{(list.data?.categories??[]).map(c=><option key={c} value={c}>{c}</option>)}</select></Field>
   <Field id="op-o" label={t("sl.show")}><select id="op-o" className={styles.input} value={only} onChange={e=>{setOnly(e.target.value);setPage(0);}}>
    <option value="">{t("sl.showAll")}</option><option value="true">{t("sl.showSelected")}</option><option value="false">{t("sl.showNotSelected")}</option></select></Field>
  </div>
  {list.data&&<p><strong>{t("op.selectedCount",{n:list.data.selectedCount})}</strong></p>}
  {kind==="FEE_LABEL"&&<p className={styles.hint}>{t("op.feeNote")}</p>}
  {kind==="HISTORICAL_KEY"&&<p className={styles.hint}>{t("op.historicalNote")}</p>}
  <div className={styles.actions}><button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={list.reload}><RefreshCw aria-hidden="true"/>{t("common.refresh")}</button></div>
  <ActionError failure={failure} onReload={()=>{setFailure(null);list.reload();}}/>
  <div aria-busy={list.phase==="loading"} style={{marginTop:12}}>
   {list.phase==="loading"&&!list.data&&<Loading/>}
   {list.phase==="failed"&&list.failure&&<FailureView failure={list.failure} onRetry={list.reload}/>}
   {list.data&&list.data.items.length===0&&list.phase!=="failed"&&<Empty/>}
   {list.data&&list.data.items.length>0&&list.phase!=="failed"&&<>
    <ul className={styles.list}>{list.data.items.map(x=><li key={x.refCode}>
     <button type="button" className={styles.row} role="checkbox" aria-checked={x.selected} disabled={busy||looks} onClick={()=>void toggle(x)}>
      <span>{x.selected?<CheckSquare aria-hidden="true"/>:<Square aria-hidden="true"/>} <strong>{lang==="fr"&&x.labelFr?x.labelFr:x.labelEn}</strong></span>
      <span className={styles.hint}>{x.category&&<Badge tone="info">{x.category}</Badge>}{x.organisation&&<> {t("op.source",{o:x.organisation})}</>}
       {x.detail&&<> · {x.detail}</>}{x.reviewNote&&<> · {x.reviewNote}</>}</span>
     </button></li>)}</ul>
    <Pager page={list.data.page} size={list.data.size} total={list.data.total} onPage={setPage}/></>}
  </div>
 </section>;
}
