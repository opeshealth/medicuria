"use client";
/** Searches the technical logs of the services. Personal data is removed before a log is stored, and each search made here is itself listed
   below the results. */
import {Search} from "lucide-react";
import {useState} from "react";
import {Badge,Empty,Field,FailureView,Loading,Pager,RlFrame,fmtTime,styles,toneFor,useLoad,useRl,humanize} from "./ui";
import {call} from "../../lib/reliability/client";
import type {Page} from "../../lib/reliability/client";
import {enumLabel} from "../../lib/reliability/i18n";
import {facilityInputToIso,FacilityDateTimeInput,StructuredInspector} from "../dashboards/kit";

type Ev={id:string;correlationId:string;traceId:string|null;serviceKey:string|null;level:string;eventType:string;message:string;attributes:Record<string,unknown>;redactions:number;occurredAt:string};
type Acc={id:string;actorId:string;querySummary:Record<string,string>;returned:number;accessedAt:string};
type Board={services:{serviceKey:string;name:string}[]};
const CORR=/^[A-Za-z0-9._-]{8,64}$/;

/** Search in the technical log, and who has read it. */
function Body(){
 const {t,lang,who}=useRl();
 const [corr,setCorr]=useState("");const [svc,setSvc]=useState("");const [level,setLevel]=useState("");const [from,setFrom]=useState("");const [to,setTo]=useState("");
 const [applied,setApplied]=useState({corr:"",svc:"",level:"",from:"",to:""});
 const [page,setPage]=useState(0);const [apage,setApage]=useState(0);
 const board=useLoad<Board>(s=>call<Board>("GET","health-board",{signal:s}),[]);
 const ev=useLoad<Page<Ev>>(s=>call("GET","telemetry/events",{query:{correlationId:applied.corr,serviceKey:applied.svc,level:applied.level,from:applied.from,to:applied.to,page,size:20},signal:s}),[applied,page]);
 const acc=useLoad<Page<Acc>>(s=>call("GET","telemetry/access-log",{query:{page:apage,size:10},signal:s}),[apage]);
 const bad=corr!==""&&!CORR.test(corr);
 const search=()=>{setPage(0);setApplied({corr,svc,level,from:from?new Date(facilityInputToIso(from)).toISOString():"",to:to?new Date(facilityInputToIso(to)).toISOString():""});acc.reload();};
 return <>
  <section className={styles.panel} aria-labelledby="f-h">
   <h2 id="f-h">{t("tl.filters")}</h2>
   <div className={styles.filters}>
    <Field id="tl-c" label={t("tl.correlation")} hint={bad?t("err.invalid_query"):undefined}><input id="tl-c" className={`${styles.input} ${styles.mono}`} value={corr} onChange={e=>setCorr(e.target.value.trim())}/></Field>
    <Field id="tl-s" label={t("common.service")}><select id="tl-s" className={styles.input} value={svc} onChange={e=>setSvc(e.target.value)}><option value="">{t("common.any")}</option>{(board.data?.services??[]).map(x=><option key={x.serviceKey} value={x.serviceKey}>{x.name}</option>)}</select></Field>
    <Field id="tl-l" label={t("tl.level")}><select id="tl-l" className={styles.input} value={level} onChange={e=>setLevel(e.target.value)}><option value="">{t("common.any")}</option>{["DEBUG","INFO","WARN","ERROR"].map(x=><option key={x} value={x}>{enumLabel(lang,"level",x)}</option>)}</select></Field>
    <Field id="tl-f" label={t("common.from")}><FacilityDateTimeInput id="tl-f" lang={lang} value={from} onChange={setFrom}/></Field>
    <Field id="tl-t" label={t("common.to")}><FacilityDateTimeInput id="tl-t" lang={lang} value={to} onChange={setTo}/></Field>
    <button type="button" className="button-primary" disabled={bad} onClick={search}><Search aria-hidden="true"/>{t("tl.search")}</button>
   </div>
  </section>
  <section className={styles.panel} aria-labelledby="r-h" aria-live="polite">
   <h2 id="r-h">{t("tl.results")}</h2>
   {ev.phase==="loading"&&!ev.data?<Loading/>:ev.phase==="failed"||!ev.data?<FailureView failure={ev.failure!} onRetry={ev.reload}/>:
    ev.data.items.length===0?<Empty message="tl.none" hint={false}/>:<>
    <ul className={styles.list}>{ev.data.items.map(x=><li key={x.id} className={styles.card}>
     <Badge tone={toneFor(x.level)}>{enumLabel(lang,"level",x.level)}</Badge> <strong>{humanize(x.eventType)}</strong> {x.serviceKey&&<span className={styles.hint}>{x.serviceKey}</span>}
     <p>{x.message}</p>
     <p className={styles.hint}>{fmtTime(lang,x.occurredAt)}{x.redactions>0?` · ${t("tl.redactions",{n:x.redactions})}`:""}</p>
     {Object.keys(x.attributes).length>0&&<StructuredInspector data={x.attributes} lang={lang} title={lang==="fr"?"Attributs de l'événement":"Event attributes"}/>}
    </li>)}</ul>
    <Pager page={page} size={20} total={ev.data.total} onPage={setPage}/>
   </>}
  </section>
  <section className={styles.panel} aria-labelledby="a-h">
   <h2 id="a-h">{t("tl.access")}</h2>
   {acc.phase==="loading"&&!acc.data?<Loading/>:acc.phase==="failed"||!acc.data?<FailureView failure={acc.failure!} onRetry={acc.reload}/>:
    acc.data.items.length===0?<Empty message="tl.accessNone" hint={false}/>:<>
    <ul className={styles.list}>{acc.data.items.map(x=><li key={x.id} className={styles.card}>
     <strong>{who(x.actorId)}</strong> · {fmtTime(lang,x.accessedAt)} · {t("tl.returned",{n:x.returned})}
     <p className={styles.hint}>{Object.entries(x.querySummary).map(([k,v])=>`${k}=${v}`).join(" · ")||"—"}</p>
    </li>)}</ul>
    <Pager page={apage} size={10} total={acc.data.total} onPage={setApage}/>
   </>}
  </section>
 </>;
}
export default function Telemetry(){return <RlFrame active="telemetry" intro="tl.intro"><Body/></RlFrame>;}
