"use client";
/** Clinical rule packages: write one with its test cases, validate it and try it on sample facts.
   A validated version is never edited; a change is a new version. */
import {CopyPlus,FilePlus2,FileText,Play,RefreshCw,ShieldCheck} from "lucide-react";
import {useRef,useState} from "react";
import {call,newKey,parseJsonObject} from "../../lib/content/client";
import type {Failure,Page,Result} from "../../lib/content/client";
import {enumLabel} from "../../lib/content/i18n";
import {ActionButton,ActionError,Badge,ContentFrame,Empty,FailureView,Field,fmtTime,humanize,severityWord,Loading,Notice,Pager,styles,toneFor,useContent,useLoad} from "./ui";
import {FirstDayLink} from "../facility-configuration/FirstDayLink";
import {publishedCodes,usualList} from "../../lib/content/usual-lists.mjs";
import {againstForce,approvedUntil,draftFrom,packageInForce,withUsual} from "../../lib/content/package-draft.mjs";
import {LeftOutList,type Compared} from "./LeftOut";
import {ApprovalRuleNote,useApprovalRule} from "./approval-rule";
import {facilityInputToIso,FacilityDateTimeInput,StructuredInspector,facilityNowInput} from "../dashboards/kit";

type Pkg={id:string;packageKey:string;versionNo:number;status:string;definitionHash:string;sourceAttribution:string;effectiveFrom:string;effectiveTo:string|null;
 previousId:string|null;authorId:string;version:number;updatedAt:string;definition?:any;approvals?:unknown[];goldenCases?:any[];dependsOn?:{key:string}[]};
type CodeList={id:string;systemUri:string;effectiveVersion:unknown};
const STATUSES=["DRAFT","VALIDATED","VALIDATION_FAILED","IN_REVIEW","APPROVED","REJECTED","REVOKED","RETIRED"];
export const EXAMPLE_DEFINITION=JSON.stringify({schemaVersion:1,rules:[{id:"R1",when:{all:[{field:"patient.age_years",op:"gte",value:65}]},
 advise:{code:"REVIEW_DOSE",severity:"WARNING",text:{en:"Review dose for older adults",fr:"Revoir la dose chez les personnes âgées"}}}],codeRefs:[]},null,1);
export const EXAMPLE_GOLDEN=JSON.stringify([{name:"older adult",facts:{patient:{age_years:70}},expected:{FIRED:["R1"]}},
 {name:"younger adult",facts:{patient:{age_years:30}},expected:{}}],null,1);

function Inner(){
 const {t,lang}=useContent();const {rule,may}=useApprovalRule();
 const [status,setStatus]=useState("");const [keyQ,setKeyQ]=useState("");const [page,setPage]=useState(0);
 const [sel,setSel]=useState<string|null>(null);
 const [f,setF]=useState({key:"",source:"",from:facilityNowInput(),to:"",def:EXAMPLE_DEFINITION,golden:EXAMPLE_GOLDEN,deps:""});
 const [facts,setFacts]=useState('{\n "patient": {"age_years": 80}\n}');
 const [evalOut,setEvalOut]=useState<any>(null);
 const [failure,setFailure]=useState<Failure|null>(null);const [done,setDone]=useState<string|null>(null);const [busy,setBusy]=useState(false);
 const createKey=useRef(newKey());
 /** What the draft leaves out of the version in force; shown once, and the next press creates the same draft all the same. */
 const [lost,setLost]=useState<Compared>(null);
 const list=useLoad<Page<Pkg>>(s=>call("GET","packages",{signal:s,query:{status:status||undefined,key:/^[A-Za-z0-9._-]{1,64}$/.test(keyQ)?keyQ:undefined,page,size:25}}),[status,keyQ,page]);
 const detail=useLoad<Pkg>(s=>sel?call("GET",`packages/${sel}`,{signal:s}):Promise.resolve({ok:false,kind:"notfound",status:0,code:"none",details:[]} as Failure),[sel]);
 const p=sel?detail.data:undefined;
 /** Every edit of the draft is a new intent with a new command key; a retry keeps its key, so one package is created once. */
 const edit=(patch:Partial<typeof f>)=>{setF(x=>({...x,...patch}));createKey.current=newKey();setFailure(null);setLost(null);};
 const def=parseJsonObject(f.def);const goldenParsed=(()=>{try{const v=JSON.parse(f.golden);return Array.isArray(v)&&v.length<=200?v:null;}catch{return null;}})();
 const deps=f.deps.split("\n").map(x=>x.trim()).filter(Boolean);
 const createReason=!/^[A-Za-z0-9._-]{1,64}$/.test(f.key)||!f.source.trim()?t("disabled.input"):!def.value?t(def.problem==="definition_too_large"?"pk.tooBig":"pk.badJson"):!goldenParsed?t("pk.badJson"):deps.length>20?t("disabled.input"):null;
 /** The hospital's published lists of units, routes and times with their codes, or the first read that failed. */
 const readLists=async():Promise<Result<{lists:CodeList[];codes:Record<string,{code:string;status:string}[]>}>>=>{
  const all=await call<Page<CodeList>>("GET","code-systems",{query:{page:0,size:100}});
  if(!all.ok)return all;
  const codes:Record<string,{code:string;status:string}[]>={};
  for(const s of all.data.items)if(s.effectiveVersion&&usualList(s.systemUri)){const r=await publishedCodes(call,s);if(!r.ok)return r;codes[s.systemUri]=r.data;}
  return {ok:true,status:200,data:{lists:all.data.items,codes}};
 };
 /** Adds the usual units, routes, times and route groups of the hospital's own published lists to the package being written; what is already in it stays. */
 const addUsual=()=>void run(readLists,d=>{
  const now=parseJsonObject(f.def).value,usual=now&&withUsual(now,d.lists,d.codes);
  if(!usual||!usual.dependsOn.length){setDone(t("pk.usualNone"));return;}
  edit({def:JSON.stringify(usual.definition,null,1),deps:[...new Set([...deps,...usual.dependsOn])].join("\n")});
  setDone(t(usual.missing.length?"pk.usualSome":"pk.usualDone"));
 });
 /** Fills in the form with the whole version in force, read from the service and not from the table on this page, which shows only a part. */
 const startFromActive=()=>void run<Pkg|"choose"|null>(async()=>{
  const active=await call<{items:unknown[]}>("GET","activations/active");
  if(!active.ok)return active;
  const found=packageInForce(active.data.items,p?.packageKey??f.key);
  return found&&found!=="choose"?call<Pkg>("GET","packages/"+found.subjectId):{ok:true,status:200,data:found};
 },d=>{
  if(!d||d==="choose"){setDone(t(d?"pk.fromActiveChoose":"pk.fromActiveNone"));return;}
  edit({...draftFrom(d as Parameters<typeof draftFrom>[0]),from:facilityNowInput(),to:""});
  setDone(t("pk.fromActiveDone",{version:String(d.versionNo),key:d.packageKey,rules:String(d.definition?.rules?.length??0),cases:String(d.goldenCases?.length??0),
   codes:String(d.definition?.codeRefs?.length??0),groups:String(Object.keys(d.definition?.routeGroups??{}).length)}));
 });
 const factsParsed=parseJsonObject(facts,64000);

 async function run<T>(fn:()=>Promise<Result<T>>,ok?:(d:T)=>void){
  if(busy)return;setBusy(true);setFailure(null);setDone(null);
  const r=await fn();setBusy(false);
  if(!r.ok){setFailure(r);if(r.code==="stale_version")detail.reload();return;}
  ok?.(r.data);list.reload();if(sel)detail.reload();
 }
 const why=(allowed:string[]):string|null=>!p?t("disabled.select"):allowed.includes(p.status)?null:t("disabled.status",{status:enumLabel(lang,"package",p.status)});

 return <div className={styles.cols}>
  <section className={styles.panel} aria-label={t("pk.list")}>
   <h2>{t("pk.list")}</h2><ApprovalRuleNote rule={rule}/><FirstDayLink lang={lang}/>
   <div className={styles.filters}>
    <Field id="pk-k" label={t("pk.key")}><input id="pk-k" className={styles.input} value={keyQ} maxLength={64} onChange={e=>{setKeyQ(e.target.value.trim());setPage(0);}}/></Field>
    <Field id="pk-s" label={t("tm.status")}><select id="pk-s" className={styles.input} value={status} onChange={e=>{setStatus(e.target.value);setPage(0);}}>
     <option value="">{t("common.any")}</option>{STATUSES.map(s=><option key={s} value={s}>{enumLabel(lang,"package",s)}</option>)}</select></Field>
   </div>
   <div className={styles.actions}><button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={list.reload}><RefreshCw aria-hidden="true"/>{t("common.refresh")}</button></div>
   <div aria-busy={list.phase==="loading"} style={{marginTop:12}}>
    {list.phase==="loading"&&!list.data&&<Loading/>}
    {list.phase==="failed"&&list.failure&&<FailureView failure={list.failure} onRetry={list.reload}/>}
    {list.data&&list.data.items.length===0&&list.phase!=="failed"&&<Empty/>}
    {list.data&&list.data.items.length>0&&list.phase!=="failed"&&<>
     <ul className={styles.list}>{list.data.items.map(x=><li key={x.id}>
      <button type="button" className={styles.row} aria-pressed={sel===x.id} onClick={()=>{setSel(x.id);setFailure(null);setEvalOut(null);}}>
       <span><Badge tone={toneFor(x.status)}>{enumLabel(lang,"package",x.status)}</Badge> <strong>{x.packageKey}</strong> v{x.versionNo}</span>
       <span className={styles.hint}>{x.sourceAttribution}</span><span className={styles.hint}>{t("common.updated")} {fmtTime(lang,x.updatedAt)}</span>
      </button></li>)}</ul>
     <Pager page={list.data.page} size={list.data.size} total={list.data.total} onPage={setPage}/></>}
   </div>
   {may("mayWrite")&&<><h3>{t("pk.new")}</h3>
   <form onSubmit={e=>e.preventDefault()} noValidate>
    <div className={styles.formGrid}>
     <Field id="pn-k" label={t("pk.key")}><input id="pn-k" className={styles.input} maxLength={64} value={f.key} onChange={e=>edit({key:e.target.value.trim()})}/></Field>
     <Field id="pn-s" label={t("pk.source")}><input id="pn-s" className={styles.input} maxLength={500} value={f.source} onChange={e=>edit({source:e.target.value})}/></Field>
     <Field id="pn-f" label={t("pk.from")}><FacilityDateTimeInput id="pn-f" lang={lang} value={f.from} onChange={val=>edit({from:val})}/></Field>
     <Field id="pn-t" label={t("pk.to")}><FacilityDateTimeInput id="pn-t" lang={lang} value={f.to} onChange={val=>edit({to:val})}/></Field>
     <Field id="pn-d" label={t("pk.definition")} wide><textarea id="pn-d" className={`${styles.input} ${styles.mono}`} rows={10} value={f.def} onChange={e=>edit({def:e.target.value})}/></Field>
     <Field id="pn-g" label={t("pk.golden")} wide><textarea id="pn-g" className={`${styles.input} ${styles.mono}`} rows={6} value={f.golden} onChange={e=>edit({golden:e.target.value})}/></Field>
     <Field id="pn-p" label={t("pk.dependsOn")} wide><textarea id="pn-p" className={`${styles.input} ${styles.mono}`} rows={2} value={f.deps} onChange={e=>edit({deps:e.target.value})}/></Field>
    </div>
    <LeftOutList found={lost} todo={t("pk.leftAgain")}/>
    <div className={styles.actions}>
     <ActionButton icon={FilePlus2} label={t("pk.create")} reason={createReason} busy={busy} onClick={()=>void run<Pkg|null>(async()=>{
      // Comparing first: a rule deleted by mistake is seen here, not after the approvals.
      const left=lost?null:await againstForce(call,f.key,def.value);
      if(left){setLost(left);return {ok:true,status:200,data:null};}
      return call<Pkg>("POST","packages",{key:createKey.current,body:{packageKey:f.key,definition:def.value,sourceAttribution:f.source.trim(),
      dependsOn:deps.map(k=>({type:"CODE_SYSTEM",key:k})),effectiveFrom:new Date(facilityInputToIso(f.from)).toISOString(),effectiveTo:f.to?new Date(facilityInputToIso(f.to)).toISOString():null,goldenCases:goldenParsed}});},d=>{if(!d)return;setLost(null);createKey.current=newKey();setSel(d.id);setDone(t("pk.create"));})}/>
     <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={busy} onClick={startFromActive}><CopyPlus aria-hidden="true"/>{t("pk.fromActive")}</button>
     <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>edit({def:EXAMPLE_DEFINITION,golden:EXAMPLE_GOLDEN})}><FileText aria-hidden="true"/>{t("pk.template")}</button>
     <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={busy||!def.value} onClick={addUsual}><FileText aria-hidden="true"/>{t("pk.usual")}</button>
    </div>
   </form></>}
  </section>

  <div>
   <ActionError failure={failure} onReload={()=>{detail.reload();list.reload();setFailure(null);}}/>
   {done&&<Notice>{done}</Notice>}
   <section className={styles.panel} aria-label={t("common.details")} aria-live="polite">
    {!sel&&<p>{t("pk.select")}</p>}
    {sel&&detail.phase==="loading"&&!p&&<Loading/>}
    {sel&&detail.phase==="failed"&&detail.failure&&<FailureView failure={detail.failure} onRetry={detail.reload}/>}
    {p&&<>
     <h2><Badge tone={toneFor(p.status)}>{enumLabel(lang,"package",p.status)}</Badge> {p.packageKey} v{p.versionNo}</h2>
     <dl className={styles.kv}>
      <dt>{t("pk.source")}</dt><dd>{p.sourceAttribution}</dd><dt>{t("pk.hash")}</dt><dd className={styles.mono}>{p.definitionHash}</dd>
      <dt>{t("pk.from")}</dt><dd>{fmtTime(lang,p.effectiveFrom)} → {p.effectiveTo?fmtTime(lang,p.effectiveTo):"∞"}</dd>
      {approvedUntil(p.approvals)&&<><dt>{t("ap.until")}</dt><dd>{fmtTime(lang,approvedUntil(p.approvals))}</dd></>}
      {p.previousId&&<><dt>{t("pk.previous")}</dt><dd className={styles.mono}>{p.previousId}</dd></>}<dt>{t("common.version")}</dt><dd>{p.version}</dd>
     </dl>
     {may("mayValidate")&&<div className={styles.actions}><ActionButton icon={ShieldCheck} label={t("pk.validate")} reason={why(["DRAFT"])} busy={busy} onClick={()=>void run(()=>call("POST",`packages/${p.id}/validate`,{body:{expectedVersion:p.version}}),()=>setDone(t("pk.validate")))}/></div>}
     <p className={styles.actionNote}>{t("ap.stepNote")}</p>
     <h3>{t("pk.definition")}</h3>
     <StructuredInspector data={p.definition} lang={lang} title={t("pk.definition")}/>
     {may("mayValidate")&&<><h3>{t("pk.evaluate")}</h3>
     <p className={styles.hint}>{t("pk.advisory")}</p>
     <Field id="ev-f" label={t("pk.facts")} wide><textarea id="ev-f" className={`${styles.input} ${styles.mono}`} rows={5} value={facts} onChange={e=>setFacts(e.target.value)}/></Field>
     <div className={styles.actions}><ActionButton icon={Play} label={t("pk.run")} tone="secondary" reason={factsParsed.value?null:t("pk.badJson")} busy={busy}
      onClick={()=>void run<any>(()=>call("POST",`packages/${p.id}/evaluate`,{body:{facts:factsParsed.value}}),d=>setEvalOut(d))}/></div>
     {evalOut&&<><h3>{t("pk.results")}</h3><ul className={styles.list}>{evalOut.results.map((r:any)=><li key={r.ruleId} className={styles.card}>
      <strong>{humanize(r.ruleId)}</strong> <Badge tone={toneFor(r.verdict==="FIRED"?"FIRED":r.verdict==="INDETERMINATE"?"INDETERMINATE":"x")}>{enumLabel(lang,"verdict",r.verdict)}</Badge> {severityWord(lang,r.severity)} <span className={styles.hint}>· {r.code}</span></li>)}</ul></>}</>}
    </>}
   </section>
  </div>
 </div>;
}
export function Packages(){return <ContentFrame active="packages" title="pk.title" intro="pk.intro"><Inner/></ContentFrame>;}
