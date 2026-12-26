"use client";
/** Diet orders: prescribe, approve, amend, cancel or revoke, next to the patient's recorded allergies. A retried decision keeps its key, so it
   is recorded once. */
import {stateLabel} from "../../lib/clinical/server-message";
import {useEffect,useRef,useState} from "react";
import {call,dietProblem,keyFor,newKey,parseCodes,settle,validCodes} from "../../lib/nutrition/client";
import {NutritionPrintPreview} from "./PrintPreview";
import type {AuditEvent,Failure,Order,Page,WorklistRow} from "../../lib/nutrition/client";
import {allergyCall} from "../../lib/allergies/client";
import {allergenName,allergyWords,recordedAllergies} from "../../lib/nutrition/allergens";
import {enumLabel,errorKey} from "../../lib/nutrition/i18n";
import {Ban,Check,Hourglass,Pencil,Plus,RefreshCw,Send,X} from "lucide-react";
import {facilityInputToIso,FacilityDateTimeInput,InFrontDialog,facilityNowInput,isoToFacilityInput} from "../dashboards/kit";
import {ActionButton,M26,ActionError,Badge,Empty,FailureView,Field,fmtTime,Loading,Notice,NutritionFrame,Pager,styles,toneFor,useLoad,useNutrition,carriedPatient,PatientSelect,useStaffLabel,useWardPatients} from "./ui";

const DIETS=["REGULAR","DIABETIC","RENAL","CARDIAC","LOW_SODIUM","HIGH_PROTEIN","CLEAR_LIQUID","FULL_LIQUID","PUREED","NIL_BY_MOUTH"];
const TEXTURES=["NORMAL","SOFT_BITE_SIZED","MINCED_MOIST","PUREED","LIQUIDISED","NONE"];
const MEALS=["BREAKFAST","LUNCH","DINNER","SNACK"];
const STATUSES=["PRESCRIBED","APPROVED","SUPERSEDED","CANCELLED","REVOKED","EXPIRED"];

type Form={patientRef:string;clinicalOrderRef:string;diet:string;texture:string;restrictions:string;excludedAllergens:string;
 mealTiming:string[];specialInstructions:string;effectiveFrom:string;effectiveTo:string;reason:string};
function localInput(iso?:string|null){
 return iso?isoToFacilityInput(iso):facilityNowInput();
}
function blank(patient=""):Form{
 return {patientRef:patient,clinicalOrderRef:"",diet:"REGULAR",texture:"NORMAL",restrictions:"",excludedAllergens:"",
  mealTiming:["BREAKFAST","LUNCH","DINNER"],specialInstructions:"",effectiveFrom:localInput(),effectiveTo:"",reason:""};
}
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Diet orders: list, new order, change, decision and history. The patient's allergies and earlier orders are read before a new one is written. */
function Inner(){
 const {t,lang,online}=useNutrition(),staff=useStaffLabel();
 const [status,setStatus]=useState("");
 const [patient,setPatient]=useState("");
 const [page,setPage]=useState(0);
 const [selected,setSelected]=useState<string|null>(null);
 const [mode,setMode]=useState<"new"|"amend">("new");
 const [form,setForm]=useState<Form>(blank());
 const [failure,setFailure]=useState<Failure|null>(null);
 const [done,setDone]=useState<string|null>(null);
 const [busy,setBusy]=useState(false);
 const [pending,setPending]=useState<null|"cancel"|"revoke">(null);
 const [reason,setReason]=useState("");
 const key=useRef(newKey());
 // One idempotency key per decision intent: reused when the same decision is retried, renewed after an answer or a changed input.
 const actKey=useRef<{intent:string;key:string}|null>(null);
 // The reference of a new clinical instruction is minted once per order being written and kept until that order is accepted.
 const newInstruction=useRef<string>(newKey());

 useEffect(()=>{
  const p=carriedPatient();
  if(UUID.test(p)){setPatient(p);setForm(blank(p));}
 },[]);

 const list=useLoad<Page<Order>>(signal=>call("GET","orders",{signal,query:{status:status||undefined,patientRef:UUID.test(patient)?patient:undefined,page,size:25}}),[status,patient,page]);
 const detail=useLoad<Order>(signal=>selected?call("GET",`orders/${selected}`,{signal}):Promise.resolve({ok:false,kind:"notfound",status:0,code:"none",details:[]} as Failure),[selected]);
 const history=useLoad<AuditEvent[]>(signal=>selected?call("GET",`orders/${selected}/history`,{signal}):Promise.resolve({ok:true,status:200,data:[]}),[selected,detail.data?.version]);
 const order=selected?detail.data:undefined;
 const patients=useWardPatients();
 const formPatient=UUID.test(form.patientRef)?form.patientRef:"";
 // The kitchen copy of the patient's verified M07 allergy record: the exact codes approval checks against.
 const allergyRow=useLoad<WorklistRow>(signal=>formPatient?call("GET",`worklist/${formPatient}`,{signal}):Promise.resolve({ok:false,kind:"notfound",status:0,code:"none",details:[]} as Failure),[formPatient]);
 const priorOrders=useLoad<Page<Order>&{/** The patient these orders are of. */of?:string}>(signal=>formPatient?call<Page<Order>>("GET","orders",{signal,query:{patientRef:formPatient,page:0,size:50}}).then(r=>r.ok?{...r,data:{...r.data,of:formPatient}}:r):Promise.resolve({ok:true,status:200,data:{items:[],page:0,size:50,total:0}}),[formPatient]);
 // A patient without an earlier diet order: "new clinical instruction" is the only possible answer, so it is not asked. With earlier orders the person chooses.
 useEffect(()=>{if(mode==="new"&&formPatient&&priorOrders.phase==="ready"&&priorOrders.data?.of===formPatient&&priorOrders.data.items.length===0)setForm(f=>f.patientRef===formPatient&&!f.clinicalOrderRef?{...f,clinicalOrderRef:"new"}:f);},[mode,formPatient,priorOrders.phase,priorOrders.data]);
 /** Restrictions, extra allergens, end date and instructions: folded until they are asked for or hold something. */
 const [more,setMore]=useState(false);
 const [liveAllergens,setLiveAllergens]=useState<string[]>([]);
 useEffect(()=>{
  // The live M07 allergy record (read API). Shown only when it can be read; the kitchen copy above stays the reference for approval.
  setLiveAllergens([]);
  if(!formPatient)return;
  let live=true;
  void allergyCall<{entries?:{clinicalStatus:string|null;verificationStatus:string;substance:{code:string|null}}[]}>("GET","summary/"+formPatient.toLowerCase()).then(r=>{
   if(!live||!r.ok||!Array.isArray(r.data?.entries))return;
   setLiveAllergens([...new Set(r.data.entries.filter(e=>e.clinicalStatus==="active"&&!["refuted","entered-in-error"].includes(e.verificationStatus))
    .map(e=>(e.substance?.code??"").trim().toUpperCase()).filter(c=>/^[A-Z0-9_]{2,40}$/.test(c)))]);
  });
  return()=>{live=false;};
 },[formPatient]);
 // The patient's detail answers with the allergies one level down; an answer without them is "not verified", never "none".
 const recorded=recordedAllergies(allergyRow.phase==="ready"?allergyRow.data:null),recordAllergens=recorded.state==="listed"?recorded.codes:[],recordedAt=recorded.state==="unknown"?null:recorded.at;
 // The allergies in words of the open order's patient: approving confirms the version shown here.
 const orderRow=useLoad<WorklistRow>(signal=>order?call("GET",`worklist/${order.patientRef}`,{signal}):Promise.resolve({ok:false,kind:"notfound",status:0,code:"none",details:[]} as Failure),[order?.patientRef]);
 const toConfirm=recordedAllergies(orderRow.phase==="ready"?orderRow.data:null);

 const edit=<K extends keyof Form>(k:K,v:Form[K])=>{setForm(f=>({...f,[k]:v}));key.current=newKey();setFailure(null);setDone(null);};
 const restrictions=parseCodes(form.restrictions),excluded=[...new Set([...recordAllergens,...parseCodes(form.excludedAllergens)])];
 const problem=dietProblem(form.diet,form.texture,form.mealTiming,restrictions);
 const clinicalRef=form.clinicalOrderRef==="new"?newInstruction.current:form.clinicalOrderRef;
 const formError:string|null=
  !UUID.test(form.patientRef)?"err.malformed_request":!UUID.test(clinicalRef)?"err.malformed_request":
  !validCodes(restrictions,20)||!validCodes(excluded,64)?"err.malformed_request":problem?`err.${problem}`:
  mode==="amend"&&!form.reason.trim()?"err.reason_required":null;

 function body(){
  return {patientRef:form.patientRef,clinicalOrderRef:clinicalRef,diet:form.diet,texture:form.texture,restrictions,
   excludedAllergens:excluded,mealTiming:form.diet==="NIL_BY_MOUTH"?[]:form.mealTiming,specialInstructions:form.specialInstructions.trim(),
   effectiveFrom:new Date(facilityInputToIso(form.effectiveFrom)).toISOString(),effectiveTo:form.effectiveTo?new Date(facilityInputToIso(form.effectiveTo)).toISOString():null};
 }
 async function submit(){
  if(formError||busy)return;
  setBusy(true);setFailure(null);setDone(null);
  const r=mode==="new"
   ?await call<Order>("POST","orders",{body:body(),key:key.current})
   :await call<Order>("POST",`orders/${order!.id}/amend`,{body:{expectedVersion:order!.version,reason:form.reason.trim(),content:body()},key:key.current});
  setBusy(false);
  if(!r.ok){setFailure(r);return;}
  key.current=newKey();if(form.clinicalOrderRef==="new")newInstruction.current=newKey();setDone(t("or.created"));setSelected(r.data.id);setMode("new");setForm(blank(form.patientRef));list.reload();
 }
 async function act(kind:"approve"|"cancel"|"revoke"){
  if(!order||busy)return;
  if(kind!=="approve"&&!reason.trim()){setFailure({ok:false,kind:"invalid",status:422,code:"reason_required",details:[]});return;}
  setBusy(true);setFailure(null);setDone(null);
  const intent=`${kind}|${order.id}|${order.version}|${reason.trim()}`;
  if(actKey.current?.intent!==intent)actKey.current={intent,key:newKey()};
  const r=await call<Order>("POST",`orders/${order.id}/${kind}`,{body:{expectedVersion:order.version,reason:reason.trim()||undefined,...(kind==="approve"&&toConfirm.state==="words"?{confirmedAllergyVersion:toConfirm.version}:{})},key:actKey.current.key});
  setBusy(false);
  // A definite answer ends the intent; a lost answer (no status) keeps the key so the retry cannot record twice.
  if(r.ok||r.status>0)actKey.current=null;
  if(!r.ok){setFailure(r);return;}
  setPending(null);setReason("");setDone(t("or.updated"));detail.reload();list.reload();
 }
 function startAmend(){
  if(!order)return;
  setMode("amend");setFailure(null);setDone(null);key.current=newKey();
  setForm({patientRef:order.patientRef,clinicalOrderRef:order.clinicalOrderRef,diet:order.dietCategory,texture:order.texture,
   restrictions:order.restrictions.join(", "),excludedAllergens:order.excludedAllergens.filter(c=>!recordAllergens.includes(c)).join(", "),mealTiming:order.mealTiming,
   specialInstructions:order.specialInstructions,effectiveFrom:localInput(),effectiveTo:order.effectiveTo?localInput(order.effectiveTo):"",reason:""});
 }
 const why=(allowed:string[]):string|null=>!order?t("disabled.select"):allowed.includes(order.status)?null:t("disabled.status",{status:enumLabel(lang,"order",order.status)});

 return <div className={styles.cols}>
  <section className={styles.panel} aria-label={t("or.list")}>
   <h2>{t("or.list")}</h2>
   <div className={styles.filters}>
    <Field id="or-status" label={t("or.filterStatus")}>
     <select id="or-status" className={styles.input} value={status} onChange={e=>{setStatus(e.target.value);setPage(0);}}>
      <option value="">{t("common.any")}</option>{STATUSES.map(s=><option key={s} value={s}>{enumLabel(lang,"order",s)}</option>)}</select></Field>
    <PatientSelect id="or-patient" label={t("or.filterPatient")} any value={patient} onChange={v=>{setPatient(v);setPage(0);}}/>
   </div>
   {/* R-W6-02: the expiry sweep closes approved orders whose end date has passed (m26:order_expire); it is also run by the scheduler. */}
   <div className={styles.actions}>
    <ActionButton icon={Hourglass} tone="secondary" need={M26.orderExpire} busy={busy} label={lang==="fr"?"Clore les prescriptions échues":"Close orders past their end date"}
     onClick={()=>{void (async()=>{setBusy(true);setFailure(null);setDone(null);const intent="orders|expiry-sweep";
      const r=await call<{expired?:number}>("POST","orders/expiry-sweep",{body:{},key:keyFor(intent)});settle(intent,r.status);setBusy(false);
      if(r.ok){setDone(lang==="fr"?`Prescriptions closes : ${r.data?.expired??0}.`:`Orders closed: ${r.data?.expired??0}.`);list.reload();}else setFailure(r);})();}}/>
   </div>
   <div className={styles.listBody} aria-busy={list.phase==="loading"}>
    {list.phase==="loading"&&!list.data&&<Loading/>}
    {list.phase==="failed"&&list.failure&&<FailureView failure={list.failure} onRetry={list.reload}/>}
    {list.data&&list.data.items.length===0&&list.phase!=="failed"&&<Empty/>}
    {list.data&&list.data.items.length>0&&list.phase!=="failed"&&<>
     <ul className={styles.list}>{list.data.items.map(o=><li key={o.id}>
      <button type="button" className={styles.row} aria-pressed={selected===o.id} onClick={()=>{setSelected(o.id);setFailure(null);setPending(null);}}>
       <span><Badge tone={toneFor(o.status)}>{enumLabel(lang,"order",o.status)}</Badge> <strong>{enumLabel(lang,"diet",o.dietCategory)}</strong> · {enumLabel(lang,"texture",o.texture)}</span>
       <span className={styles.hint}>{patients.label(o.patientRef)}</span>
       <span className={styles.hint}>{t("common.updated")} {fmtTime(lang,o.updatedAt)} · v{o.version}</span>
      </button></li>)}</ul>
     <Pager page={list.data.page} size={list.data.size} total={list.data.total} onPage={setPage}/></>}
   </div>
  </section>

  <div>
   <section className={styles.panel} aria-label={t("or.new")}>
    <h2>{mode==="new"?t("or.new"):t("or.amend")}</h2>
    <p className={styles.hint}>{t("or.clinicalOnly")}</p>
    <form onSubmit={e=>{e.preventDefault();void submit();}} noValidate>
     <div className={styles.formGrid}>
      <PatientSelect id="of-patient" label={t("or.form.patient")} value={form.patientRef} disabled={mode==="amend"} onChange={v=>{setForm(f=>({...f,patientRef:v,clinicalOrderRef:"",excludedAllergens:""}));key.current=newKey();newInstruction.current=newKey();setFailure(null);setDone(null);}}/>
      <Field id="of-ref" label={t("or.form.clinicalRef")} hint={t("or.form.clinicalRefHint")}><select id="of-ref" className={styles.input} value={form.clinicalOrderRef} disabled={mode==="amend"||!formPatient} onChange={e=>edit("clinicalOrderRef",e.target.value)}>
       <option value="">—</option>
       {mode==="new"&&<option value="new">{t("or.form.clinicalNew")}</option>}
       {form.clinicalOrderRef&&form.clinicalOrderRef!=="new"&&!(priorOrders.data?.items??[]).some(o=>o.clinicalOrderRef===form.clinicalOrderRef)&&<option value={form.clinicalOrderRef}>{t("or.form.clinicalRef")}</option>}
       {[...new Map((priorOrders.data?.items??[]).map(o=>[o.clinicalOrderRef,o])).values()].map(o=><option key={o.clinicalOrderRef} value={o.clinicalOrderRef}>{t("or.form.clinicalPrevious",{date:fmtTime(lang,o.createdAt),diet:enumLabel(lang,"diet",o.dietCategory)})}</option>)}
      </select>{priorOrders.phase==="failed"&&<span className={styles.hint} role="alert">{t("state.error")} <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={priorOrders.reload}><RefreshCw aria-hidden="true"/>{t("common.retry")}</button></span>}</Field>
      <Field id="of-diet" label={t("or.form.diet")}><select id="of-diet" className={styles.input} value={form.diet} onChange={e=>edit("diet",e.target.value)}>
       {DIETS.map(d=><option key={d} value={d}>{enumLabel(lang,"diet",d)}</option>)}</select></Field>
      <Field id="of-texture" label={t("or.form.texture")}><select id="of-texture" className={styles.input} value={form.texture} onChange={e=>edit("texture",e.target.value)}>
       {TEXTURES.map(d=><option key={d} value={d}>{enumLabel(lang,"texture",d)}</option>)}</select></Field>
      <fieldset className={`${styles.fieldset} ${styles.wide}`} aria-live="polite"><legend>{t("or.form.recordAllergens")}</legend>
       {!formPatient?<p className={styles.hint}>{t("or.allergy.pickPatient")}</p>
        :allergyRow.phase==="loading"&&!allergyRow.data?<p className={styles.hint} role="status">{t("or.allergy.loading")}</p>
        :allergyRow.phase==="failed"?<p className={styles.actionNote} role="alert">{t("or.allergy.failed")} <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={allergyRow.reload}><RefreshCw aria-hidden="true"/>{t("common.retry")}</button></p>
        :recorded.state==="words"?<p className={styles.actionNote} role="alert">{allergyWords(recorded,lang==="fr"?"fr":"en",iso=>fmtTime(lang,iso)).warn}</p>
        :recorded.state==="none"?<p>{t("or.allergy.none",{date:fmtTime(lang,recordedAt)})}</p>
        :recordAllergens.length===0?<p className={styles.actionNote} role="status">{t("or.allergy.unknown")}</p>
        :<><p>{t("or.allergy.listed",{date:fmtTime(lang,recordedAt)})}</p><p>{recordAllergens.map(c=><Badge key={c} tone="danger">{allergenName(c,lang==="fr"?"fr":"en")}</Badge>)}</p></>}
       {liveAllergens.filter(c=>!excluded.includes(c)).length>0&&<div className={styles.actionNote}>{t("or.allergy.live")} {liveAllergens.filter(c=>!excluded.includes(c)).map(c=>
        <button key={c} type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>edit("excludedAllergens",[...parseCodes(form.excludedAllergens),c].join(", "))}><Plus aria-hidden="true"/>{t("or.allergy.add")}: {allergenName(c,lang==="fr"?"fr":"en")}</button>)}</div>}
      </fieldset>
      <fieldset className={`${styles.fieldset} ${styles.wide}`}><legend>{t("or.form.timing")}</legend>
       <div className={styles.checkRow}>{MEALS.map(m=><label key={m} className={styles.check}>
        <input type="checkbox" checked={form.mealTiming.includes(m)} disabled={form.diet==="NIL_BY_MOUTH"}
         onChange={e=>edit("mealTiming",e.target.checked?[...form.mealTiming,m]:form.mealTiming.filter(x=>x!==m))}/>{enumLabel(lang,"meal",m)}</label>)}</div></fieldset>
      <Field id="of-from" label={t("or.form.from")}><FacilityDateTimeInput id="of-from" lang={lang} value={form.effectiveFrom} onChange={val=>edit("effectiveFrom",val)}/></Field>
      <details className={styles.wide} open={more||!!(form.restrictions||form.excludedAllergens||form.effectiveTo||form.specialInstructions||problem)} onToggle={e=>setMore(e.currentTarget.open)}>
       <summary>{lang==="fr"?"Plus de détails":"More details"}</summary><div className={styles.formGrid}>
      <Field id="of-restr" label={t("or.form.restrictions")} hint={t("or.form.codesHint")} wide><input id="of-restr" className={styles.input} value={form.restrictions} onChange={e=>edit("restrictions",e.target.value)}/></Field>
      <Field id="of-allergens" label={t("or.form.extraAllergens")} hint={t("or.form.codesHint")} wide><input id="of-allergens" className={styles.input} value={form.excludedAllergens} onChange={e=>edit("excludedAllergens",e.target.value)}/></Field>
      <Field id="of-to" label={t("or.form.to")}><FacilityDateTimeInput id="of-to" lang={lang} value={form.effectiveTo} onChange={val=>edit("effectiveTo",val)}/></Field>
      <Field id="of-instr" label={t("or.form.instructions")} wide><textarea id="of-instr" className={styles.input} maxLength={500} value={form.specialInstructions} onChange={e=>edit("specialInstructions",e.target.value)}/></Field>
       </div></details>
      {mode==="amend"&&<Field id="of-reason" label={t("or.form.reason")} wide><input id="of-reason" className={styles.input} maxLength={300} value={form.reason} onChange={e=>edit("reason",e.target.value)}/></Field>}
     </div>
     {formError&&form.patientRef!==""&&<p className={styles.actionNote} role="status">{t(formError as any)}</p>}
     <div className={styles.actions}>
      <ActionButton icon={mode==="new"?Send:Pencil} label={mode==="new"?t("common.submit"):t("or.amend")} need={mode==="new"?M26.prescribe:M26.amend} onClick={()=>void submit()} reason={formError?t(formError as any):null} busy={busy}/>
      {mode==="amend"&&<button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>{setMode("new");setForm(blank(form.patientRef));}}><X aria-hidden="true"/>{t("common.cancel")}</button>}
     </div>
    </form>
    {/* While a reason dialog is open it shows the refusal itself, next to the field. */}
    {pending===null&&<ActionError failure={failure} onReload={()=>{detail.reload();list.reload();setFailure(null);}}/>}
    {done&&<Notice>{done}</Notice>}
   </section>

   <section className={styles.panel} aria-label={t("common.details")} aria-live="polite">
    {!selected&&<p>{t("or.selectHint")}</p>}
    {selected&&detail.phase==="loading"&&!order&&<Loading/>}
    {selected&&detail.phase==="failed"&&detail.failure&&<FailureView failure={detail.failure} onRetry={detail.reload}/>}
    {order&&<>
     <h2><Badge tone={toneFor(order.status)}>{enumLabel(lang,"order",order.status)}</Badge> {enumLabel(lang,"diet",order.dietCategory)}</h2>
     <dl className={styles.kv}>
      <dt>{t("or.form.texture")}</dt><dd>{enumLabel(lang,"texture",order.texture)}</dd>
      <dt>{t("or.field.restrictions")}</dt><dd>{order.restrictions.join(", ")||t("common.none")}</dd>
      <dt>{t("or.field.excluded")}</dt><dd>{order.excludedAllergens.map(c=>allergenName(c,lang==="fr"?"fr":"en")).join(", ")||t("common.none")}</dd>
      <dt>{t("or.field.timing")}</dt><dd>{order.mealTiming.map(m=>enumLabel(lang,"meal",m)).join(", ")||t("common.none")}</dd>
      <dt>{t("or.field.instructions")}</dt><dd>{order.specialInstructions||t("common.none")}</dd>
      <dt>{t("or.field.effective")}</dt><dd>{fmtTime(lang,order.effectiveFrom)} → {order.effectiveTo?fmtTime(lang,order.effectiveTo):"∞"}</dd>
      <dt>{t("or.field.prescriber")}</dt><dd>{staff(order.prescriberId)}</dd>
      <dt>{t("or.field.approver")}</dt><dd>{staff(order.approverId)}</dd>
      <dt>{t("or.field.allergyVersion")}</dt><dd>{order.reconciledAllergyVersion??"—"}</dd>
      {order.supersedesId&&<><dt>{t("or.field.supersedes")}</dt><dd>{lang==="fr"?"Oui":"Yes"}</dd></>}
      {order.statusReason&&<><dt>{t("common.reason")}</dt><dd>{order.statusReason==="STAY_ENDED"?t("or.stayEnded"):order.statusReason}</dd></>}
      <dt>{t("common.version")}</dt><dd>{order.version}</dd>
     </dl>
     {order.status==="PRESCRIBED"&&toConfirm.state==="words"&&<p className={styles.actionNote} role="alert">{allergyWords(toConfirm,lang==="fr"?"fr":"en",iso=>fmtTime(lang,iso)).warn}</p>}
     <div className={styles.actions}>
      <ActionButton icon={Check} label={t("or.approve")} need={M26.approve} onClick={()=>void act("approve")} reason={why(["PRESCRIBED"])} busy={busy}/>
      <ActionButton icon={Pencil} label={t("or.amend")} tone="secondary" need={M26.amend} onClick={startAmend} reason={why(["APPROVED"])}/>
      <ActionButton icon={X} label={t("or.cancel")} tone="secondary" need={M26.cancel} onClick={()=>{setPending("cancel");setReason("");}} reason={why(["PRESCRIBED","APPROVED"])}/>
      <ActionButton icon={Ban} label={t("or.revoke")} tone="danger" need={M26.revoke} onClick={()=>{setPending("revoke");setReason("");}} reason={why(["APPROVED"])}/>
     </div>
     <InFrontDialog open={pending!==null} onClose={()=>setPending(null)} title={pending==="revoke"?t("or.revoke"):t("or.cancel")} icon={pending==="revoke"?Ban:X} size="simple" lang={lang==="fr"?"fr":"en"} busy={busy}
      patient={{name:patients.label(order.patientRef),detail:enumLabel(lang,"diet",order.dietCategory)+" · "+enumLabel(lang,"order",order.status)}}>
      {pending&&<form className={styles.formGrid} onSubmit={e=>{e.preventDefault();void act(pending);}}>
       <Field id="or-reason" label={t("or.reasonPrompt")} wide><input id="or-reason" className={styles.input} maxLength={300} value={reason} onChange={e=>setReason(e.target.value)}/></Field>
       <ActionError failure={failure} onReload={()=>{detail.reload();list.reload();setFailure(null);}}/>
       <div className={styles.actions}>
        <ActionButton icon={Check} label={t("or.confirm")} tone={pending==="revoke"?"danger":"primary"} need={pending==="revoke"?M26.revoke:pending==="cancel"?M26.cancel:M26.approve} onClick={()=>void act(pending)} reason={reason.trim()?null:t(errorKey("reason_required"))} busy={busy}/>
        <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={busy} onClick={()=>setPending(null)}><X aria-hidden="true"/>{t("common.cancel")}</button></div>
      </form>}
     </InFrontDialog>
     <NutritionPrintPreview kind="orders" id={order.id}/>
     <h3>{t("or.history")}</h3>
     {history.phase==="failed"&&history.failure&&<FailureView failure={history.failure} onRetry={history.reload}/>}
     {history.data&&history.data.length===0&&<p>{t("or.noHistory")}</p>}
     {history.data&&history.data.length>0&&<ol className={styles.timeline}>{history.data.map(h=><li key={h.eventId}>
      <strong>{stateLabel(h.action,lang)}</strong> {h.fromStatus?`${enumLabel(lang,"order",h.fromStatus)} → `:""}{enumLabel(lang,"order",h.toStatus)} · v{h.aggregateVersion}
      <div className={styles.hint}>{fmtTime(lang,h.occurredAt)} · <span>{staff(h.actorId)}</span></div></li>)}</ol>}
    </>}
   </section>
  </div>
 </div>;
}
export function Orders(){return <NutritionFrame active="orders" title="or.title" intro="or.intro"><Inner/></NutritionFrame>;}
