"use client";
/** Meal trays from the kitchen to the bed, and what went wrong on the way. */
import {stateLabel} from "../../lib/clinical/server-message";
import {BedMark} from "../ui/BedMark";
import {useEffect,useRef,useState} from "react";
import {call,keyFor,settle,newKey} from "../../lib/nutrition/client";
import type {AwaitingMeal,Failure,Incident,Page,Tray} from "../../lib/nutrition/client";
import {wristbandPatient} from "../../lib/support-clinics/steps";
import {enumLabel,safetyLabel} from "../../lib/nutrition/i18n";
import {useFacilityCodes} from "../../lib/settings/use-facility-codes";
import {NutritionPrintPreview} from "./PrintPreview";
import {CheckCheck,CircleArrowUp,CircleCheck,ClipboardCheck,PackageCheck,PackagePlus,TriangleAlert,Truck,Undo2} from "lucide-react";
import {ActionButton,M26,ActionError,Badge,Empty,FailureView,Field,fmtTime,Loading,Notice,NutritionFrame,Pager,styles,toneFor,useLoad,useNutrition,useStaffLabel} from "./ui";

type Tab="trays"|"load"|"incidents";

/**
 * Trays from loading to the patient, meals not yet on a tray, and incidents. A delivery needs the scanned patient identity. Each command keeps its
 * key until the service answers, so a repeat after a lost answer is not counted twice.
 */
function Inner(){
 const {t,lang}=useNutrition(),staff=useStaffLabel();
 const [tab,setTab]=useState<Tab>("trays");
 const [ward,setWard]=useState("");
 const [status,setStatus]=useState("");
 const [page,setPage]=useState(0);
 const [selected,setSelected]=useState<string|null>(null);
 const [failure,setFailure]=useState<Failure|null>(null);
 const [done,setDone]=useState<string|null>(null);
 const [busy,setBusy]=useState(false);
 const [load,setLoad]=useState({meal:"",code:""});
 const [scan,setScan]=useState({ref:"",method:"WRISTBAND_SCAN"});
 const [exc,setExc]=useState({type:"LATE",severity:"LOW",description:""});
 const [incStatus,setIncStatus]=useState("");
 const [incPage,setIncPage]=useState(0);
 const [incForm,setIncForm]=useState<Record<string,string>>({});
 // R-W6-02: escalation targets come from the hospital's list (nutrition settings), never typed.
 const [incRole,setIncRole]=useState<Record<string,string>>({});
 const roles=useFacilityCodes("/api/nutrition/proxy/facility-settings","incident_escalation_roles",[],lang,c=>stateLabel(c,lang));
 const roleName=(code:string|null|undefined)=>code?roles.find(r=>r.code===code)?.label??stateLabel(code,lang):"";
 const loadKey=useRef(newKey());

 const trays=useLoad<Page<Tray>>(signal=>call("GET","trays",{signal,query:{ward:ward.trim().toUpperCase()||undefined,status:status||undefined,page,size:25}}),[ward,status,page]);
 const awaiting=useLoad<AwaitingMeal[]>(signal=>call("GET","trays/awaiting",{signal,query:{ward:ward.trim().toUpperCase()||undefined}}),[ward]);
 const incidents=useLoad<Page<Incident>>(signal=>call("GET","incidents",{signal,query:{status:incStatus||undefined,page:incPage,size:25}}),[incStatus,incPage]);
 const detail=useLoad<Tray>(signal=>selected?call("GET",`trays/${selected}`,{signal}):Promise.resolve({ok:false,kind:"notfound",status:0,code:"none",details:[]} as Failure),[selected]);
 const tray=selected?detail.data:undefined;
 // One answer only: the one meal waiting for a tray, and the one tray on the list, are chosen beforehand. The tray code and the wristband are always asked.
 const onlyMeal=awaiting.phase==="ready"&&awaiting.data?.length===1?awaiting.data[0].id:"",onlyTray=trays.phase==="ready"&&trays.data?.total===1?trays.data.items[0]?.id??"":"";
 useEffect(()=>{if(onlyMeal)setLoad(x=>x.meal?x:{...x,meal:onlyMeal});},[onlyMeal]);
 useEffect(()=>{if(onlyTray)setSelected(x=>x??onlyTray);},[onlyTray]);

 const refreshAll=()=>{trays.reload();awaiting.reload();incidents.reload();if(selected)detail.reload();};
 async function run<T>(fn:()=>Promise<import("../../lib/nutrition/client").Result<T>>,after?:(d:T)=>void){
  if(busy)return;
  setBusy(true);setFailure(null);setDone(null);
  const r=await fn();
  setBusy(false);
  if(!r.ok){setFailure(r);refreshAll();return;}
  setDone(t("dl.done"));after?.(r.data);refreshAll();
 }
 /** Sends a command under one key per intent: a retry after a lost answer reuses it; any answer from the service settles it. */
 const once=<T,>(intent:string,send:(key:string)=>Promise<import("../../lib/nutrition/client").Result<T>>)=>async()=>{const r=await send(keyFor(intent));settle(intent,r.status);return r;};
 const step=(path:string,extra?:object)=>{const body={expectedVersion:tray!.version,...extra};
  return run<Tray>(once(`tray|${tray!.id}|${path}|${JSON.stringify(body)}`,key=>call("POST",`trays/${tray!.id}/${path}`,{body,key})));};
 const why=(allowed:string[]):string|null=>!tray?t("disabled.select"):allowed.includes(tray.status)?null:t("disabled.status",{status:enumLabel(lang,"tray",tray.status)});
 const loadReason=!load.meal?t("disabled.select"):!/^[A-Z0-9_-]{3,40}$/.test(load.code.trim().toUpperCase())?t("err.malformed_request"):null;
 const deliverReason=why(["IN_TRANSIT"])??(!wristbandPatient(scan.ref)?t("err.identity_confirmation_required"):null);
 const excReason=why(["LOADED","IN_TRANSIT","DELIVERED"])??(!exc.description.trim()?t("err.reason_required"):null);

 return <>
  <div className={styles.tabs}>
  <div role="tablist" aria-label={t("app.title")} className={styles.contents}>
   {([["trays","dl.tab.trays",ClipboardCheck],["load","dl.tab.load",PackagePlus],["incidents","dl.tab.incidents",TriangleAlert]] as const).map(([id,k,Icon])=>
    <button key={id} role="tab" id={`dl-tab-${id}`} aria-selected={tab===id} aria-controls={`dl-panel-${id}`} className={styles.tab} type="button" onClick={()=>setTab(id)}><Icon aria-hidden="true"/>{t(k)}</button>)}
  </div>
  </div>
  <ActionError failure={failure} onReload={()=>{refreshAll();setFailure(null);}}/>
  {done&&<Notice>{done}</Notice>}

  {tab==="trays"&&<div className={styles.cols} role="tabpanel" id="dl-panel-trays" aria-labelledby="dl-tab-trays">
   <section className={styles.panel} aria-label={t("dl.tab.trays")}>
    <div className={styles.filters}>
     <Field id="dl-ward" label={t("pr.ward")}><input id="dl-ward" className={styles.input} value={ward} maxLength={32} onChange={e=>{setWard(e.target.value);setPage(0);}}/></Field>
     <Field id="dl-status" label={t("dl.status")}><select id="dl-status" className={styles.input} value={status} onChange={e=>{setStatus(e.target.value);setPage(0);}}>
      <option value="">{t("common.any")}</option>{["LOADED","IN_TRANSIT","DELIVERED","ACKNOWLEDGED","EXCEPTION","RETURNED"].map(s=><option key={s} value={s}>{enumLabel(lang,"tray",s)}</option>)}</select></Field>
    </div>
    <div className={styles.listBody} aria-busy={trays.phase==="loading"}>
     {trays.phase==="loading"&&!trays.data&&<Loading/>}
     {trays.phase==="failed"&&trays.failure&&<FailureView failure={trays.failure} onRetry={trays.reload}/>}
     {trays.data&&trays.data.items.length===0&&trays.phase!=="failed"&&<Empty message="dl.noTrays"/>}
     {trays.data&&trays.data.items.length>0&&trays.phase!=="failed"&&<>
      <ul className={styles.list}>{trays.data.items.map(x=><li key={x.id}>
       <button type="button" className={styles.row} aria-pressed={selected===x.id} onClick={()=>{setSelected(x.id);setFailure(null);setDone(null);}}>
        <span><Badge tone={toneFor(x.status)}>{enumLabel(lang,"tray",x.status)}</Badge> <strong>{x.patientLabel}</strong> <span className={styles.hint}><BedMark/>{x.wardCode} · {x.bedCode}</span></span>
        <span className={styles.hint}><span className={styles.mono}>{x.trayCode}</span> · {enumLabel(lang,"meal",x.mealType)} · {enumLabel(lang,"diet",x.dietCategory)}</span>
       </button></li>)}</ul>
      <Pager page={trays.data.page} size={trays.data.size} total={trays.data.total} onPage={setPage}/></>}
    </div>
   </section>
   <section className={styles.panel} aria-label={t("dl.deliver")} aria-live="polite">
    {!selected&&<p>{t("dl.selectHint")}</p>}
    {selected&&detail.phase==="loading"&&!tray&&<Loading/>}
    {selected&&detail.phase==="failed"&&detail.failure&&<FailureView failure={detail.failure} onRetry={detail.reload}/>}
    {tray&&<>
     <h2><Badge tone={toneFor(tray.status)}>{enumLabel(lang,"tray",tray.status)}</Badge> {tray.patientLabel}</h2>
     {tray.mealStatus==="HELD"&&<div className={`${styles.banner} ${styles.bannerDanger}`} role="alert"><strong>{t("dl.safetyBlocked")}</strong>{tray.holdReason&&<p>{safetyLabel(lang,tray.holdReason)}</p>}</div>}
     <dl className={styles.kv}>
      <dt>{t("pr.ward")}</dt><dd><BedMark/>{tray.wardCode} · {tray.bedCode}</dd>
      <dt>{t("dl.trayCode")}</dt><dd className={styles.mono}>{tray.trayCode}</dd>
      <dt>{t("pr.meal")}</dt><dd>{enumLabel(lang,"meal",tray.mealType)} · {enumLabel(lang,"diet",tray.dietCategory)} · {enumLabel(lang,"texture",tray.texture)}</dd>
      <dt>{t("dl.responsible")}</dt><dd><span>{[tray.loadedBy,tray.dispatchedBy,tray.deliveredBy,tray.acknowledgedBy].filter(Boolean).map(x=>staff(x)).join(" → ")||"—"}</span></dd>
      <dt>{t("dl.delivered")}</dt><dd>{fmtTime(lang,tray.deliveredAt)} {tray.identityMethod?`· ${enumLabel(lang,"identity",tray.identityMethod)}`:""}</dd>
      <dt>{t("common.version")}</dt><dd>{tray.version}</dd>
     </dl>
     <div className={styles.actions}>
      <ActionButton icon={Truck} label={t("dl.dispatch")} need={M26.deliveryRecord} onClick={()=>void step("dispatch")} reason={why(["LOADED"])} busy={busy}/>
      <ActionButton icon={CheckCheck} label={t("dl.acknowledge")} tone="secondary" need={M26.ackRecord} onClick={()=>void step("acknowledge")} reason={why(["DELIVERED"])} busy={busy}/>
      <ActionButton icon={Undo2} label={t("dl.return")} tone="secondary" need={M26.deliveryRecord} onClick={()=>void step("return")} reason={why(["LOADED","IN_TRANSIT","DELIVERED","ACKNOWLEDGED","EXCEPTION"])} busy={busy}/>
     </div>
     <h3>{t("dl.deliver")}</h3>
     <p className={styles.actionNote}>{t("dl.identityWarning")}</p>
     <form onSubmit={e=>{e.preventDefault();void step("deliver",{scannedPatientRef:wristbandPatient(scan.ref),identityMethod:scan.method});}} noValidate>
      <div className={styles.formGrid}>
       <Field id="dl-scan" label={t("dl.scan")}><input id="dl-scan" className={`${styles.input} ${styles.mono}`} autoComplete="off" value={scan.ref} onChange={e=>setScan({...scan,ref:e.target.value})}/></Field>
       <Field id="dl-method" label={t("dl.method")}><select id="dl-method" className={styles.input} value={scan.method} onChange={e=>setScan({...scan,method:e.target.value})}>
        {["WRISTBAND_SCAN","DUAL_VERBAL"].map(m=><option key={m} value={m}>{enumLabel(lang,"identity",m)}</option>)}</select></Field>
      </div>
      <div className={styles.actions}><ActionButton icon={PackageCheck} label={t("dl.deliver")} need={M26.deliveryRecord} onClick={()=>void step("deliver",{scannedPatientRef:wristbandPatient(scan.ref),identityMethod:scan.method})} reason={deliverReason} busy={busy}/></div>
     </form>
     <h3>{t("dl.exception")}</h3>
     <form onSubmit={e=>{e.preventDefault();void step("exceptions",{incidentType:exc.type,severity:exc.severity,description:exc.description.trim()});}} noValidate>
      <div className={styles.formGrid}>
       <Field id="dx-type" label={t("dl.incidentType")}><select id="dx-type" className={styles.input} value={exc.type} onChange={e=>setExc({...exc,type:e.target.value})}>
        {["REFUSED","LATE","MISSING_TRAY","OTHER","DIET_MISMATCH","ALLERGEN_RISK"].map(x=><option key={x} value={x}>{enumLabel(lang,"incidentType",x)}</option>)}</select></Field>
       <Field id="dx-sev" label={t("dl.severity")}><select id="dx-sev" className={styles.input} value={exc.severity} onChange={e=>setExc({...exc,severity:e.target.value})}>
        {["LOW","MEDIUM","HIGH","CRITICAL"].map(x=><option key={x} value={x}>{enumLabel(lang,"severity",x)}</option>)}</select></Field>
       <Field id="dx-desc" label={t("dl.description")} wide><textarea id="dx-desc" className={styles.input} maxLength={500} value={exc.description} onChange={e=>setExc({...exc,description:e.target.value})}/></Field>
      </div>
      <div className={styles.actions}><ActionButton icon={TriangleAlert} label={t("dl.exception")} tone="danger" need={M26.deliveryRecord} onClick={()=>void step("exceptions",{incidentType:exc.type,severity:exc.severity,description:exc.description.trim()})} reason={excReason} busy={busy}/></div>
     </form>
     {(tray.incidents??[]).length>0&&<><h3>{t("dl.incidents")}</h3><ul className={styles.list}>{tray.incidents!.map(i=><li key={i.id} className={styles.card}>
      <Badge tone={toneFor(i.severity)}>{enumLabel(lang,"severity",i.severity)}</Badge> <Badge tone={toneFor(i.status)}>{enumLabel(lang,"incident",i.status)}</Badge> {enumLabel(lang,"incidentType",i.incidentType)}
      <div className={styles.hint}>{i.description}</div></li>)}</ul></>}
     <NutritionPrintPreview kind="trays" id={tray.id}/>
     <h3>{t("dl.events")}</h3>
     <ol className={styles.timeline}>{(tray.events??[]).map(ev=><li key={ev.eventId}><strong>{stateLabel(ev.action,lang)}</strong> → {enumLabel(lang,"tray",ev.toStatus)}
      <div className={styles.hint}>{fmtTime(lang,ev.occurredAt)} · <span>{staff(ev.actorId)}</span></div></li>)}</ol>
    </>}
   </section>
  </div>}

  {tab==="load"&&<section className={styles.panel} role="tabpanel" id="dl-panel-load" aria-labelledby="dl-tab-load" aria-label={t("dl.tab.load")}>
   <h2>{t("dl.load")}</h2>
   {awaiting.phase==="loading"&&!awaiting.data&&<Loading/>}
   {awaiting.phase==="failed"&&awaiting.failure&&<FailureView failure={awaiting.failure} onRetry={awaiting.reload}/>}
   {awaiting.data&&awaiting.data.length===0&&awaiting.phase!=="failed"&&<Empty message="dl.noAwaiting" hint={false}/>}
   {awaiting.data&&awaiting.data.length>0&&<form onSubmit={e=>{e.preventDefault();}} noValidate>
    <div className={styles.formGrid}>
     <Field id="ld-meal" label={t("dl.meal")} wide><select id="ld-meal" className={styles.input} value={load.meal} onChange={e=>{setLoad({...load,meal:e.target.value});loadKey.current=newKey();}}>
      <option value="">—</option>{awaiting.data.map(m=><option key={m.id} value={m.id}>{m.patientLabel} · {m.wardCode} {m.bedCode} · {enumLabel(lang,"meal",m.mealType)} · {enumLabel(lang,"diet",m.dietCategory)}</option>)}</select></Field>
     <Field id="ld-code" label={t("dl.trayCode")}><input id="ld-code" className={`${styles.input} ${styles.mono}`} value={load.code} maxLength={40} onChange={e=>{setLoad({...load,code:e.target.value});loadKey.current=newKey();}}/></Field>
    </div>
    <div className={styles.actions}><ActionButton icon={PackagePlus} label={t("dl.load")} need={M26.deliveryRecord} reason={loadReason} busy={busy}
     onClick={()=>void run<Tray>(()=>call("POST","trays",{key:loadKey.current,body:{mealServiceId:load.meal,trayCode:load.code.trim().toUpperCase()}}),d=>{loadKey.current=newKey();setLoad({meal:"",code:""});setSelected(d.id);setTab("trays");})}/></div>
   </form>}
  </section>}

  {tab==="incidents"&&<section className={styles.panel} role="tabpanel" id="dl-panel-incidents" aria-labelledby="dl-tab-incidents" aria-label={t("dl.tab.incidents")}>
   <div className={styles.filters}>
    <Field id="di-status" label={t("or.filterStatus")}><select id="di-status" className={styles.input} value={incStatus} onChange={e=>{setIncStatus(e.target.value);setIncPage(0);}}>
     <option value="">{t("common.any")}</option>{["OPEN","ESCALATED","RESOLVED"].map(s=><option key={s} value={s}>{enumLabel(lang,"incident",s)}</option>)}</select></Field>
   </div>
   <div className={styles.listBody} aria-busy={incidents.phase==="loading"}>
    {incidents.phase==="loading"&&!incidents.data&&<Loading/>}
    {incidents.phase==="failed"&&incidents.failure&&<FailureView failure={incidents.failure} onRetry={incidents.reload}/>}
    {incidents.data&&incidents.data.items.length===0&&incidents.phase!=="failed"&&<Empty message="dl.noIncidents" hint={false}/>}
    {incidents.data&&incidents.data.items.length>0&&incidents.phase!=="failed"&&<>
     <ul className={styles.list}>{incidents.data.items.map(i=>{
      const f=incForm[i.id]??"";
      const role=incRole[i.id]??"";
      const reasonEsc=i.status==="OPEN"?(role&&roles.some(r=>r.code===role)?null:t("err.malformed_request")):t("disabled.status",{status:enumLabel(lang,"incident",i.status)});
      const reasonRes=i.status==="RESOLVED"?t("disabled.status",{status:enumLabel(lang,"incident",i.status)}):(f.trim()?null:t("err.resolution_note_required"));
      return <li key={i.id} className={styles.card}>
       <Badge tone={toneFor(i.severity)}>{enumLabel(lang,"severity",i.severity)}</Badge> <Badge tone={toneFor(i.status)}>{enumLabel(lang,"incident",i.status)}</Badge> <strong>{enumLabel(lang,"incidentType",i.incidentType)}</strong>
       <div>{i.description}</div>
       <div className={styles.hint}>{fmtTime(lang,i.createdAt)}{i.escalatedToRole?` · ${roleName(i.escalatedToRole)}`:""}</div>
       {i.status!=="RESOLVED"&&<div className={styles.formGrid+" "+styles.listBody}>
        {i.status==="OPEN"&&<Field id={`inc-role-${i.id}`} label={t("dl.escalateTo")}><select id={`inc-role-${i.id}`} className={styles.input} value={role} onChange={e=>setIncRole({...incRole,[i.id]:e.target.value})}>
         <option value="">—</option>{roles.map(r=><option key={r.code} value={r.code}>{r.label}</option>)}</select></Field>}
        <Field id={`inc-${i.id}`} label={t("dl.resolveNote")} wide><input id={`inc-${i.id}`} className={styles.input} maxLength={500} value={f} onChange={e=>setIncForm({...incForm,[i.id]:e.target.value})}/></Field>
       </div>}
       <div className={styles.actions}>
        <ActionButton icon={CircleArrowUp} label={t("dl.escalate")} tone="secondary" need={M26.incidentEscalate} reason={reasonEsc} busy={busy}
         onClick={()=>{const body={expectedVersion:i.version,toRole:role};void run(once(`incident|${i.id}|escalate|${JSON.stringify(body)}`,key=>call("POST",`incidents/${i.id}/escalate`,{body,key})));}}/>
        <ActionButton icon={CircleCheck} label={t("dl.resolve")} need={M26.incidentResolve} reason={reasonRes} busy={busy}
         onClick={()=>{const body={expectedVersion:i.version,note:f.trim()};void run(once(`incident|${i.id}|resolve|${JSON.stringify(body)}`,key=>call("POST",`incidents/${i.id}/resolve`,{body,key})));}}/>
       </div></li>;})}</ul>
     <Pager page={incidents.data.page} size={incidents.data.size} total={incidents.data.total} onPage={setIncPage}/></>}
   </div>
  </section>}
 </>;
}
export function Delivery(){return <NutritionFrame active="delivery" title="dl.title" intro="dl.intro"><Inner/></NutritionFrame>;}
