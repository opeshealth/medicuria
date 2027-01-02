"use client";
/** The hospital's medicine list by version: a proposal, its decision and its history. */
import {sellingUnitLabel} from "../../lib/pharmacy/selling-unit.mjs";
import {Check,Pencil,Save,Send,Undo2,X} from "lucide-react";
import {TabList,TabPanel} from "../dashboards/kit";
import {useRef,useState} from "react";
import {call,newKey} from "../../lib/content/client";
import type {Failure,Page} from "../../lib/content/client";
import {enumLabel} from "../../lib/content/i18n";
import type {Key} from "../../lib/content/i18n";
import {ActionButton,ActionError,Badge,ContentFrame,Empty,FailureView,Field,fmtTime,humanize,StaffName,Loading,Notice,Pager,styles,toneFor,useContent,useLoad} from "./ui";
import {Steps} from "../ui/Steps";
import {ConceptPicker} from "./pickers";
import {StockList} from "./StockList";
import {LabList} from "./LabList";
import {OperationsList} from "./OperationsList";
import {ImagingList} from "./ImagingList";
import {RecordLink} from "../record-detail/RecordDetail";
import {recordPath} from "../record-detail/detail-routes.mjs";
import {DETAIL_TEXT} from "../record-detail/record-detail-text";
import {confirmEnding} from "../ui/confirm-ending";

type Entry={id:string;entryKey:string;versionNo:number;productVersionId:string;productCode:string;productDisplayEn?:string;formulation:string;route:string;permittedUse:string;
 restrictions:string[];status:string;supersedesId:string|null;authorId:string;approverId:string|null;decisionNote:string|null;version:number;updatedAt:string;history?:any[]};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUSES=["DRAFT","SUBMITTED","APPROVED","REJECTED","SUPERSEDED","WITHDRAWN"];
/** Wording of the route field. The stored value is the short route name the terminology list uses; it is shown to staff in ordinary letters. */
const ROUTE={
 label:{en:"Route of administration",fr:"Voie d'administration"},
 hint:{en:"Short route name from your terminology list, without spaces. It is saved in capital letters.",fr:"Nom court de la voie dans votre liste de terminologie, sans espace. Il est enregistré en majuscules."},
} as const;

function Inner(){
 const {t,lang}=useContent();
 const [status,setStatus]=useState("");const [q,setQ]=useState("");const [page,setPage]=useState(0);
 const [sel,setSel]=useState<string|null>(null);
 const [mode,setMode]=useState<"new"|"edit">("new");
 const blank={key:"",pv:"",pc:"",form:"",route:"",use:"",restr:""};
 const [f,setF]=useState(blank);
 const [failure,setFailure]=useState<Failure|null>(null);const [done,setDone]=useState<string|null>(null);const [busy,setBusy]=useState(false);
 const [rejecting,setRejecting]=useState(false);const [note,setNote]=useState("");
 const key=useRef(newKey());
 const list=useLoad<Page<Entry>>(s=>call("GET","formulary",{signal:s,query:{status:status||undefined,q:q.trim()||undefined,page,size:25}}),[status,q,page]);
 const detail=useLoad<Entry>(s=>sel?call("GET",`formulary/${sel}`,{signal:s}):Promise.resolve({ok:false,kind:"notfound",status:0,code:"none",details:[]} as Failure),[sel]);
 const e=sel?detail.data:undefined;
 /** Every edit is a new proposal with a new command key; a retry of the same entry keeps its key. */
 const edit=(patch:Partial<typeof f>)=>{setF(x=>({...x,...patch}));key.current=newKey();setFailure(null);};
 const restr=f.restr.split("\n").map(x=>x.trim()).filter(Boolean);
 const formReason=mode==="new"&&(!/^[A-Za-z0-9._-]{1,64}$/.test(f.key)||!UUID.test(f.pv)||!/^[A-Za-z0-9._-]{1,64}$/.test(f.pc))?t("disabled.input")
  :!f.form.trim()||!/^[A-Z0-9_]{2,40}$/.test(f.route)||!f.use.trim()||restr.length>20?t("disabled.input"):null;

 async function run<T>(fn:()=>Promise<import("../../lib/content/client").Result<T>>,ok?:(d:T)=>void){
  if(busy)return;setBusy(true);setFailure(null);setDone(null);
  const r=await fn();setBusy(false);
  if(!r.ok){setFailure(r);if(r.code==="stale_version")detail.reload();return;}
  ok?.(r.data);list.reload();if(sel)detail.reload();
 }
 const submitForm=()=>mode==="new"
  ?run<Entry>(()=>call("POST","formulary",{key:key.current,body:{entryKey:f.key,productVersionId:f.pv,productCode:f.pc,formulation:f.form.trim(),route:f.route,permittedUse:f.use.trim(),restrictions:restr}}),d=>{key.current=newKey();setSel(d.id);setF(blank);setDone(t("fm.create"));})
  :run<Entry>(()=>call("POST",`formulary/${e!.id}/update`,{key:key.current,body:{expectedVersion:e!.version,formulation:f.form.trim(),route:f.route,permittedUse:f.use.trim(),restrictions:restr}}),()=>{key.current=newKey();setMode("new");setF(blank);setDone(t("fm.save"));});
 const step=(path:string,body:object)=>run(()=>call("POST",`formulary/${e!.id}/${path}`,{body}),()=>{setRejecting(false);setNote("");setDone(t("common.updated"));});
 const withdraw=async(x:Entry)=>{
  if(await confirmEnding(lang,t("fm.withdraw"),x.entryKey+" v"+x.versionNo+" · "+x.formulation,x.status==="APPROVED"?(lang==="fr"?"Ce médicament n’est plus au livret de l’hôpital. Le remettre demande une nouvelle proposition et son approbation.":"This medicine is no longer on the hospital's list. Putting it back needs a new proposal and its approval.")
   :(lang==="fr"?"Cette proposition est abandonnée.":"This proposal is dropped.")))void step("withdraw",{expectedVersion:x.version});};
 const why=(allowed:string[]):string|null=>!e?t("disabled.select"):allowed.includes(e.status)?null:t("disabled.status",{status:enumLabel(lang,"formulary",e.status)});
 /** Fills the form from the entry shown. Saving makes a new proposal: the approved entry stays in use until another person approves the change. */
 function startEdit(){if(!e)return;setMode("edit");setF({key:e.entryKey,pv:e.productVersionId,pc:e.productCode,form:e.formulation,route:e.route,use:e.permittedUse,restr:e.restrictions.join("\n")});key.current=newKey();}

 return <div className={styles.cols}>
  <section className={styles.panel} aria-label={t("fm.list")}>
   <h2>{t("fm.list")}</h2>
   <div className={styles.filters}>
    <Field id="fm-q" label={t("fm.search")}><input id="fm-q" type="search" className={styles.input} value={q} maxLength={100} onChange={ev=>{setQ(ev.target.value);setPage(0);}}/></Field>
    <Field id="fm-s" label={t("tm.status")}><select id="fm-s" className={styles.input} value={status} onChange={ev=>{setStatus(ev.target.value);setPage(0);}}>
     <option value="">{t("common.any")}</option>{STATUSES.map(s=><option key={s} value={s}>{enumLabel(lang,"formulary",s)}</option>)}</select></Field>
   </div>
   <div aria-busy={list.phase==="loading"}>
    {list.phase==="loading"&&!list.data&&<Loading/>}
    {list.phase==="failed"&&list.failure&&<FailureView failure={list.failure} onRetry={list.reload}/>}
    {list.data&&list.data.items.length===0&&list.phase!=="failed"&&<Empty/>}
    {list.data&&list.data.items.length>0&&list.phase!=="failed"&&<>
     <ul className={styles.list}>{list.data.items.map(x=><li key={x.id}>
      <button type="button" className={styles.row} aria-pressed={sel===x.id} onClick={()=>{setSel(x.id);setFailure(null);setRejecting(false);}}>
       <span><Badge tone={toneFor(x.status)}>{enumLabel(lang,"formulary",x.status)}</Badge> <strong>{x.entryKey}</strong> v{x.versionNo}</span>
       <span>{[x.productDisplayEn??x.productCode,sellingUnitLabel(x.formulation,lang),humanize(x.route)].join(" · ")}</span>
      </button></li>)}</ul>
     <Pager page={list.data.page} size={list.data.size} total={list.data.total} onPage={setPage}/></>}
   </div>
  </section>

  <div>
   <Steps of="formulary"><section className={styles.panel} aria-label={t("fm.new")}>
    <h2>{mode==="new"?t("fm.new"):t("fm.save")}</h2>
    <form onSubmit={ev=>{ev.preventDefault();}} noValidate>
     <div className={styles.formGrid}>
      <Field id="ff-k" label={t("fm.key")}><input id="ff-k" className={styles.input} disabled={mode==="edit"} value={f.key} onChange={ev=>edit({key:ev.target.value.trim()})}/></Field>
      <ConceptPicker id="ff-pv" label={t("fm.product")} disabled={mode==="edit"} versionId={f.pv} code={f.pc} onChange={(pv,pc)=>edit({pv,pc})}/>
      <Field id="ff-f" label={t("fm.formulation")}><input id="ff-f" className={styles.input} maxLength={80} value={f.form} onChange={ev=>edit({form:ev.target.value})}/></Field>
      <Field id="ff-r" label={ROUTE.label[lang]} hint={ROUTE.hint[lang]}><input id="ff-r" className={styles.input} maxLength={40} aria-describedby="ff-r-hint" value={f.route} onChange={ev=>edit({route:ev.target.value.trim().toUpperCase()})}/></Field>
      <Field id="ff-u" label={t("fm.use")} wide><textarea id="ff-u" className={styles.input} maxLength={500} value={f.use} onChange={ev=>edit({use:ev.target.value})}/></Field>
      <Field id="ff-x" label={t("fm.restrictions")} wide><textarea id="ff-x" className={styles.input} value={f.restr} onChange={ev=>edit({restr:ev.target.value})}/></Field>
     </div>
     <div className={styles.actions}>
      <ActionButton icon={Save} label={mode==="new"?t("fm.create"):t("fm.save")} tone={sel&&mode==="new"?"secondary":"primary"} reason={formReason} busy={busy} onClick={()=>void submitForm()}/>
      {mode==="edit"&&<button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>{setMode("new");setF(blank);}}><X aria-hidden="true"/>{t("common.cancel")}</button>}
     </div>
    </form>
    <ActionError failure={failure} onReload={()=>{detail.reload();list.reload();setFailure(null);}}/>
    {done&&<Notice>{done}</Notice>}
   </section></Steps>

   <section className={styles.panel} aria-label={t("common.details")} aria-live="polite">
    {!sel&&<p>{t("fm.select")}</p>}
    {sel&&detail.phase==="loading"&&!e&&<Loading/>}
    {sel&&detail.phase==="failed"&&detail.failure&&<FailureView failure={detail.failure} onRetry={detail.reload}/>}
    {e&&<>
     <h2><Badge tone={toneFor(e.status)}>{enumLabel(lang,"formulary",e.status)}</Badge> {e.entryKey} v{e.versionNo}</h2>
     {/* The medicine's own page: names, use and safety, pharmacy stock, versions and history, readable by prescribers and the pharmacy too. */}
     <p><RecordLink href={recordPath("medicine",e.id)} label={DETAIL_TEXT[lang].openRecord}/></p>
     <dl className={styles.kv}>
      <dt>{t("fm.product")}</dt><dd><span className={styles.mono}>{e.productCode}</span> {e.productDisplayEn}</dd>
      <dt>{t("fm.formulation")}</dt><dd>{e.formulation}</dd><dt>{ROUTE.label[lang]}</dt><dd>{humanize(e.route)}</dd><dt>{t("fm.use")}</dt><dd>{e.permittedUse}</dd>
      <dt>{t("fm.restrictions")}</dt><dd>{e.restrictions.join("; ")||t("common.none")}</dd>
      <dt>{t("fm.authoredBy")}</dt><dd><StaffName id={e.authorId}/></dd><dt>{t("fm.approvedBy")}</dt><dd><StaffName id={e.approverId}/></dd>
      {e.supersedesId&&e.versionNo>1&&<><dt>{t("fm.supersedes")}</dt><dd>{e.entryKey} v{e.versionNo-1}</dd></>}
      {e.decisionNote&&<><dt>{t("common.note")}</dt><dd>{e.decisionNote}</dd></>}
     </dl>
     <Steps of="formulary"><div className={styles.actions}>
      <ActionButton icon={Send} label={t("fm.submit")} tone={e.status==="DRAFT"?"primary":"secondary"} reason={why(["DRAFT"])} busy={busy} onClick={()=>void step("submit",{expectedVersion:e.version})}/>
      <ActionButton icon={Check} label={t("fm.approve")} tone={e.status==="SUBMITTED"?"primary":"secondary"} reason={why(["SUBMITTED"])} busy={busy} onClick={()=>void step("decision",{expectedVersion:e.version,approve:true})}/>
      <ActionButton icon={Pencil} label={t("fm.save")} tone="secondary" reason={why(["DRAFT"])} onClick={startEdit}/>
      <ActionButton icon={Undo2} label={t("fm.withdraw")} tone="secondary" reason={why(["DRAFT","APPROVED"])} busy={busy} onClick={()=>void withdraw(e)}/>
      <ActionButton icon={X} label={t("fm.reject")} tone="danger" reason={why(["SUBMITTED"])} onClick={()=>setRejecting(true)}/>
     </div></Steps>
     {rejecting&&<div className={styles.formGrid}>
      <Field id="fm-note" label={t("fm.rejectReason")} wide><input id="fm-note" className={styles.input} autoFocus maxLength={300} value={note} onChange={ev=>setNote(ev.target.value)}/></Field>
      <div className={styles.actions}><ActionButton icon={X} label={t("fm.reject")} tone="danger" busy={busy} reason={note.trim()?null:t("err.reason_required")} onClick={()=>void step("decision",{expectedVersion:e.version,approve:false,note:note.trim()})}/>
       <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>setRejecting(false)}><X aria-hidden="true"/>{t("common.cancel")}</button></div>
     </div>}
     <h3>{t("fm.history")}</h3>
     <ol className={styles.timeline}>{(e.history??[]).map((h:any)=><li key={h.eventId}><strong>{humanize(h.action)}</strong> {h.fromStatus?enumLabel(lang,"formulary",h.fromStatus)+" → ":""}{enumLabel(lang,"formulary",h.toStatus)}
      <div className={styles.hint}>{fmtTime(lang,h.occurredAt)} · <span><StaffName id={h.actorId}/></span></div></li>)}</ol>
    </>}
   </section>
  </div>
 </div>;
}
const TABS=["entries","stock","imaging","lab","operations"] as const;
type Tab=(typeof TABS)[number];
const TAB_LABEL:Record<Tab,Key>={entries:"sl.tabEntries",stock:"sl.tab",imaging:"im.tab",lab:"lb.tab",operations:"op.tab"};
function Tabs(){
 const {t}=useContent();
 const [tab,setTab]=useState<Tab>("entries");
 // a facility administrator may hold only the stock-list grant: open on the tab they can use
 const probe=useLoad<Page<Entry>>(s=>call("GET","formulary",{signal:s,query:{page:0,size:1}}),[]);
 const entriesDenied=probe.phase==="failed"&&probe.failure?.kind==="forbidden";
 const current:Tab=entriesDenied&&tab==="entries"?"stock":tab;
 return <>
  <TabList idPrefix="fm-tabs" label={t("fm.title")} active={current} onChange={setTab} tabs={TABS.map(k=>({key:k,label:t(TAB_LABEL[k])}))}/>
  <TabPanel idPrefix="fm-tabs" tabKey={current} active>{current==="stock"?<StockList/>:current==="imaging"?<ImagingList/>:current==="lab"?<LabList/>:current==="operations"?<OperationsList/>:<Inner/>}</TabPanel>
 </>;
}
export function Formulary(){return <ContentFrame active="formulary" title="fm.title" intro="fm.intro"><Tabs/></ContentFrame>;}
