"use client";
/** The kitchen's meal batches for a ward: plan, release, prepare, approve for dispatch, and replace an item. Lines held for a safety reason are
   shown with that reason. */
import {facilityToday} from "../../lib/facility-profile";
import {DateInput} from "../ui/DateInput";
import {printDocument} from "../print/PrintPreview";
import {BedMark} from "../ui/BedMark";
import {ModuleSettingsPanel} from "../settings/ModuleSettingsPanel";
import {SettingProposals} from "../operations/SettingProposals";
import {useFacilityNumber} from "../../lib/settings/use-facility-codes";
import {useRef,useState} from "react";
import {call,newKey,parseCodes,validCodes} from "../../lib/nutrition/client";
import type {Batch,Failure,Page} from "../../lib/nutrition/client";
import {enumLabel,safetyLabel} from "../../lib/nutrition/i18n";
import {Check,CookingPot,Play,Plus,Printer,Repeat,ShieldCheck,X} from "lucide-react";
import {facilityInputToIso,FacilityDateTimeInput,isoToFacilityInput} from "../dashboards/kit";
import {ActionButton,M26,ActionError,Badge,Empty,FailureView,Field,fmtTime,Loading,Notice,NutritionFrame,Pager,styles,toneFor,useLoad,useNutrition,useWardPatients} from "./ui";
import {confirmEnding} from "../ui/confirm-ending";

const MEALS=["BREAKFAST","LUNCH","DINNER","SNACK"];
const today=()=>facilityToday();
function localInput(d:Date){return isoToFacilityInput(d);}

/** Kitchen batches of a ward and meal, with their steps, and the substitutions that wait for a decision. */
function Inner(){
 const {t,lang}=useNutrition();
 const [page,setPage]=useState(0);
 const [ward,setWard]=useState("");
 const [status,setStatus]=useState("");
 const [selected,setSelected]=useState<string|null>(null);
 const [form,setForm]=useState({ward:"",date:today(),meal:"LUNCH",cutoff:null as string|null});
 const [openedAt]=useState(()=>Date.now()),hours=useFacilityNumber("/api/nutrition/proxy/facility-settings","meal_cutoff_hours");
 const cutoff=form.cutoff??(hours===null?"":localInput(new Date(openedAt+hours*3600000)));
 const [failure,setFailure]=useState<Failure|null>(null);
 const [done,setDone]=useState<string|null>(null);
 const [busy,setBusy]=useState(false);
 const [sub,setSub]=useState({meal:"",original:"",substitute:"",allergens:"",reason:""});
 const createKey=useRef(newKey());
 const subKey=useRef(newKey());

 const list=useLoad<Page<Batch>>(signal=>call("GET","batches",{signal,query:{ward:ward.trim().toUpperCase()||undefined,status:status||undefined,page,size:25}}),[ward,status,page]);
 const detail=useLoad<Batch>(signal=>selected?call("GET",`batches/${selected}`,{signal}):Promise.resolve({ok:false,kind:"notfound",status:0,code:"none",details:[]} as Failure),[selected]);
 const b=selected?detail.data:undefined;
 const patients=useWardPatients();
 const wards=[...new Set(patients.rows.map(r=>r.wardCode))].sort();

 const formWard=form.ward.trim().toUpperCase();
 const createReason=!/^[A-Z0-9_-]{1,32}$/.test(formWard)?t("err.malformed_request"):!form.date||!cutoff?t("err.malformed_request"):null;
 const editForm=(patch:Partial<typeof form>)=>{setForm(f=>({...f,...patch}));createKey.current=newKey();setFailure(null);};

 /** The sheet of the kitchen: how many of each diet, each patient's meal, who is excluded and what is replaced. */
 function printKitchenSheet(x:Batch){
  const fr=lang==="fr",portions=Object.entries(x.portions??{}).filter(([k])=>k!=="TOTAL"),who=(ref:string)=>x.lines?.find(l=>l.patientRef===ref)?.patientLabel??patients.label(ref);
  printDocument({kind:"list",title:fr?"Fiche cuisine":"Kitchen sheet",number:x.wardCode+" · "+enumLabel(lang,"meal",x.mealType),date:x.mealDate,
   meta:[[t("pr.cutoff"),fmtTime(lang,x.cutoffAt)],[t("common.version"),x.version]],status:enumLabel(lang,"batch",x.status),
   sections:[{type:"table",title:t("pr.portions"),columns:[fr?"Régime":"Diet",fr?"Nombre":"Number"],rows:portions.map(([k,v])=>[k.replace("DIET:",fr?"Régime ":"Diet "),v]),totals:[[t("pr.total"),x.portions?.TOTAL??0]]},
    {type:"table",title:t("pr.lines"),columns:[fr?"Lit":"Bed","Patient",fr?"Régime":"Diet","Texture",fr?"État":"Status"],empty:"—",
     rows:(x.lines??[]).map(l=>[l.bedCode,{text:l.patientLabel,strong:true},enumLabel(lang,"diet",l.dietCategory),enumLabel(lang,"texture",l.texture),{text:enumLabel(lang,"mealStatus",l.status),note:l.holdReason?safetyLabel(lang,l.holdReason):null}])},
    x.exceptions?.length?{type:"table",title:t("pr.exceptions"),columns:["Patient",fr?"Motif":"Reason"],rows:x.exceptions.map(e=>[who(e.patientRef),e.codes.map(c=>safetyLabel(lang,c)).join(", ")])}:{type:"text",title:t("pr.exceptions"),text:t("pr.noExceptions")},
    x.substitutions?.length?{type:"table",title:t("pr.substitutions"),columns:[fr?"Prévu":"Planned",fr?"Remplacé par":"Replaced by",fr?"Allergènes":"Allergens",fr?"État":"Status"],
     rows:x.substitutions.map(s=>[s.originalItemCode,s.substituteItemCode,{text:s.substituteAllergens.join(", ")||"—",alert:s.substituteAllergens.length>0},enumLabel(lang,"subst",s.status)])}:{type:"text",title:t("pr.substitutions"),text:t("pr.noSubstitutions")}],
   record:{kind:"KITCHEN_SHEET",ref:x.id}},fr?"fr":"en");
 }
 async function create(){
  if(createReason||busy)return;
  setBusy(true);setFailure(null);setDone(null);
  const r=await call<Batch>("POST","batches",{key:createKey.current,body:{wardCode:formWard,mealDate:form.date,mealType:form.meal,cutoffAt:new Date(facilityInputToIso(cutoff)).toISOString()}});
  setBusy(false);
  if(!r.ok){setFailure(r);return;}
  createKey.current=newKey();setDone(t("pr.done"));setSelected(r.data.id);list.reload();
 }
 async function step(path:string){
  if(!b||busy)return;
  setBusy(true);setFailure(null);setDone(null);
  const r=await call<Batch>("POST",`batches/${b.id}/${path}`,{body:{expectedVersion:b.version}});
  setBusy(false);
  if(!r.ok){setFailure(r);detail.reload();return;}
  setDone(t("pr.done"));detail.reload();list.reload();
 }
 async function propose(){
  if(busy)return;
  setBusy(true);setFailure(null);setDone(null);
  const r=await call("POST","substitutions",{key:subKey.current,body:{mealServiceId:sub.meal,originalItemCode:sub.original.trim().toUpperCase(),
   substituteItemCode:sub.substitute.trim().toUpperCase(),substituteAllergens:parseCodes(sub.allergens),reasonCode:sub.reason.trim().toUpperCase()}});
  setBusy(false);
  if(!r.ok){setFailure(r);return;}
  subKey.current=newKey();setSub({meal:"",original:"",substitute:"",allergens:"",reason:""});setDone(t("pr.done"));detail.reload();
 }
 async function decide(id:string,version:number,approve:boolean){
  if(busy)return;
  setBusy(true);setFailure(null);setDone(null);
  const r=await call("POST",`substitutions/${id}/decision`,{body:{expectedVersion:version,approve}});
  setBusy(false);
  if(!r.ok){setFailure(r);detail.reload();return;}
  setDone(t("pr.done"));detail.reload();
 }
 const need=(allowed:string[]):string|null=>!b?t("disabled.select"):allowed.includes(b.status)?null:t("disabled.status",{status:enumLabel(lang,"batch",b.status)});
 const subAllergens=parseCodes(sub.allergens);
 const subReason=!sub.meal?t("disabled.select"):![sub.original,sub.substitute,sub.reason].every(v=>/^[A-Z0-9_]{2,40}$/.test(v.trim().toUpperCase()))||!validCodes(subAllergens,64)?t("err.malformed_request"):null;
 const canSubstitute=!!b&&["DRAFT","RELEASED"].includes(b.status);

 return <div className={styles.cols}>
  <div>
   <section className={styles.panel} aria-label={t("pr.new")}>
    <h2>{t("pr.new")}</h2>
    <form onSubmit={e=>{e.preventDefault();void create();}} noValidate>
     <div className={styles.formGrid}>
      <Field id="pr-ward" label={t("pr.ward")}><input id="pr-ward" className={styles.input} list="pr-wards" value={form.ward} maxLength={32} onChange={e=>editForm({ward:e.target.value})}/><datalist id="pr-wards">{wards.map(w=><option key={w} value={w}/>)}</datalist></Field>
      <Field id="pr-meal" label={t("pr.meal")}><select id="pr-meal" className={styles.input} value={form.meal} onChange={e=>editForm({meal:e.target.value})}>
       {MEALS.map(m=><option key={m} value={m}>{enumLabel(lang,"meal",m)}</option>)}</select></Field>
      <Field id="pr-date" label={t("pr.date")}><DateInput id="pr-date" type="date" className={styles.input} value={form.date} onChange={e=>editForm({date:e.target.value})}/></Field>
      <Field id="pr-cutoff" label={t("pr.cutoff")}><FacilityDateTimeInput id="pr-cutoff" lang={lang} value={cutoff} onChange={val=>editForm({cutoff:val})}/></Field>
     </div>
     <div className={styles.actions}><ActionButton icon={Plus} label={t("pr.create")} need={M26.planManage} onClick={()=>void create()} reason={createReason} busy={busy}/></div>
    </form>
   </section>
   <section className={styles.panel} aria-label={t("pr.batches")}>
    <h2>{t("pr.batches")}</h2>
    <div className={styles.filters}>
     <Field id="pb-ward" label={t("pr.ward")}><input id="pb-ward" className={styles.input} value={ward} maxLength={32} onChange={e=>{setWard(e.target.value);setPage(0);}}/></Field>
     <Field id="pb-status" label={t("or.filterStatus")}><select id="pb-status" className={styles.input} value={status} onChange={e=>{setStatus(e.target.value);setPage(0);}}>
      <option value="">{t("common.any")}</option>{["DRAFT","RELEASED","PREPARED","DISPATCH_APPROVED","CANCELLED"].map(s=><option key={s} value={s}>{enumLabel(lang,"batch",s)}</option>)}</select></Field>
    </div>
    <div className={styles.listBody} aria-busy={list.phase==="loading"}>
     {list.phase==="loading"&&!list.data&&<Loading/>}
     {list.phase==="failed"&&list.failure&&<FailureView failure={list.failure} onRetry={list.reload}/>}
     {list.data&&list.data.items.length===0&&list.phase!=="failed"&&<Empty/>}
     {list.data&&list.data.items.length>0&&list.phase!=="failed"&&<>
      <ul className={styles.list}>{list.data.items.map(x=><li key={x.id}>
       <button type="button" className={styles.row} aria-pressed={selected===x.id} onClick={()=>{setSelected(x.id);setFailure(null);}}>
        <span><Badge tone={toneFor(x.status)}>{enumLabel(lang,"batch",x.status)}</Badge> <strong>{x.wardCode}</strong> · {enumLabel(lang,"meal",x.mealType)} · {x.mealDate}</span>
        <span className={styles.hint}>{t("pr.cutoff")} {fmtTime(lang,x.cutoffAt)} · {t("pr.total")} {x.portions?.TOTAL??0}</span>
       </button></li>)}</ul>
      <Pager page={list.data.page} size={list.data.size} total={list.data.total} onPage={setPage}/></>}
    </div>
   </section>
  </div>

  <section className={styles.panel} aria-label={t("pr.lines")} aria-live="polite">
   {!selected&&<p>{t("pr.selectHint")}</p>}
   {selected&&detail.phase==="loading"&&!b&&<Loading/>}
   {selected&&detail.phase==="failed"&&detail.failure&&<FailureView failure={detail.failure} onRetry={detail.reload}/>}
   {b&&<>
    <h2><Badge tone={toneFor(b.status)}>{enumLabel(lang,"batch",b.status)}</Badge> {b.wardCode} · {enumLabel(lang,"meal",b.mealType)} · {b.mealDate}</h2>
    <dl className={styles.kv}><dt>{t("pr.cutoff")}</dt><dd>{fmtTime(lang,b.cutoffAt)}</dd><dt>{t("common.version")}</dt><dd>{b.version}</dd></dl>
    <div className={styles.actions}>
     <ActionButton icon={Play} label={t("pr.release")} need={M26.planRelease} onClick={()=>void step("release")} reason={need(["DRAFT"])} busy={busy}/>
     <ActionButton icon={CookingPot} label={t("pr.prepared")} tone="secondary" need={M26.prepRecord} onClick={()=>void step("prepared")} reason={need(["RELEASED"])} busy={busy}/>
     <ActionButton icon={ShieldCheck} label={t("pr.dispatch")} tone="secondary" need={M26.dispatchApprove} onClick={()=>void step("dispatch-approval")} reason={need(["PREPARED"])} busy={busy}/>
     <ActionButton icon={X} label={t("pr.cancel")} tone="danger" need={M26.planManage} onClick={()=>void confirmEnding(lang,t("pr.cancel"),b.wardCode+" · "+enumLabel(lang,"meal",b.mealType)+" · "+b.mealDate,lang==="fr"?"Ces repas ne seront ni préparés ni envoyés aux services.":"These meals will be neither prepared nor sent to the wards.").then(yes=>{if(yes)void step("cancel");})} reason={need(["DRAFT","RELEASED","PREPARED"])} busy={busy}/>
     <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} aria-haspopup="dialog" onClick={()=>printKitchenSheet(b)}><Printer aria-hidden="true"/>{lang==="fr"?"Imprimer la fiche cuisine":"Print kitchen sheet"}</button>
    </div>
    {b.status==="PREPARED"&&<p className={styles.actionNote}>{t("pr.independent")}</p>}
    <ActionError failure={failure} onReload={()=>{detail.reload();setFailure(null);}}/>
    {done&&<Notice>{done}</Notice>}
    <h3>{t("pr.portions")}</h3>
    <dl className={styles.kv}>{Object.entries(b.portions??{}).filter(([k])=>k!=="TOTAL").map(([k,v])=><div key={k} className={styles.contents}><dt>{k.replace("DIET:",lang==="fr"?"Régime ":"Diet ")}</dt><dd>{v}</dd></div>)}
     <dt><strong>{t("pr.total")}</strong></dt><dd><strong>{b.portions?.TOTAL??0}</strong></dd></dl>
    <h3>{t("pr.lines")}</h3>
    {(b.lines??[]).length===0?<Empty hint={false}/>:<ul className={styles.list}>{b.lines!.map(l=><li key={l.id} className={styles.card}>
     <strong>{l.patientLabel}</strong> <span className={styles.hint}><BedMark/>{l.bedCode}</span><br/>
     {enumLabel(lang,"diet",l.dietCategory)} · {enumLabel(lang,"texture",l.texture)} · <Badge tone={toneFor(l.status)}>{enumLabel(lang,"mealStatus",l.status)}</Badge>
     {l.holdReason&&<div className={styles.hint}>{safetyLabel(lang,l.holdReason)}</div>}</li>)}</ul>}
    <h3>{t("pr.exceptions")}</h3>
    {(b.exceptions??[]).length===0?<p>{t("pr.noExceptions")}</p>:<ul className={styles.list}>{b.exceptions.map((x,i)=><li key={i} className={styles.card}>
     <span>{b.lines?.find(l=>l.patientRef===x.patientRef)?.patientLabel??patients.label(x.patientRef)}</span><div className={styles.badges}>{x.codes.map(c=><Badge key={c} tone="danger">{safetyLabel(lang,c)}</Badge>)}</div></li>)}</ul>}
    <h3>{t("pr.substitutions")}</h3>
    {(b.substitutions??[]).length===0?<p>{t("pr.noSubstitutions")}</p>:<ul className={styles.list}>{b.substitutions!.map(s=><li key={s.id} className={styles.card}>
     <Badge tone={toneFor(s.status)}>{enumLabel(lang,"subst",s.status)}</Badge> <span className={styles.mono}>{s.originalItemCode} → {s.substituteItemCode}</span>
     {s.substituteAllergens.length>0&&<div className={styles.badges}>{s.substituteAllergens.map(a=><Badge key={a} tone="danger">{a}</Badge>)}</div>}
     <div className={styles.actions}>
      <ActionButton icon={Check} label={t("pr.subst.approve")} need={M26.substDecide} onClick={()=>void decide(s.id,s.version,true)} reason={s.status==="PROPOSED"?null:t("disabled.status",{status:enumLabel(lang,"subst",s.status)})} busy={busy}/>
      <ActionButton icon={X} label={t("pr.subst.reject")} tone="secondary" need={M26.substDecide} onClick={()=>void decide(s.id,s.version,false)} reason={s.status==="PROPOSED"?null:t("disabled.status",{status:enumLabel(lang,"subst",s.status)})} busy={busy}/>
     </div></li>)}</ul>}
    <h3>{t("pr.propose")}</h3>
    <form onSubmit={e=>{e.preventDefault();void propose();}} noValidate>
     <div className={styles.formGrid}>
      <Field id="ps-meal" label={t("pr.subst.meal")} wide><select id="ps-meal" className={styles.input} value={sub.meal} onChange={e=>{setSub({...sub,meal:e.target.value});subKey.current=newKey();}}>
       <option value="">—</option>{(b.lines??[]).filter(l=>["PLANNED","PREPARED"].includes(l.status)).map(l=><option key={l.id} value={l.id}>{l.patientLabel} · {l.bedCode}</option>)}</select></Field>
      <Field id="ps-orig" label={t("pr.subst.original")}><input id="ps-orig" className={styles.input} value={sub.original} onChange={e=>{setSub({...sub,original:e.target.value});subKey.current=newKey();}}/></Field>
      <Field id="ps-sub" label={t("pr.subst.substitute")}><input id="ps-sub" className={styles.input} value={sub.substitute} onChange={e=>{setSub({...sub,substitute:e.target.value});subKey.current=newKey();}}/></Field>
      <Field id="ps-all" label={t("pr.subst.allergens")} hint={t("or.form.codesHint")}><input id="ps-all" className={styles.input} value={sub.allergens} onChange={e=>{setSub({...sub,allergens:e.target.value});subKey.current=newKey();}}/></Field>
      <Field id="ps-reason" label={t("pr.subst.reason")}><input id="ps-reason" className={styles.input} value={sub.reason} onChange={e=>{setSub({...sub,reason:e.target.value});subKey.current=newKey();}}/></Field>
     </div>
     <div className={styles.actions}><ActionButton icon={Repeat} label={t("pr.propose")} need={M26.substPropose} onClick={()=>void propose()} busy={busy}
      reason={!canSubstitute?t("disabled.status",{status:enumLabel(lang,"batch",b.status)}):subReason}/></div>
    </form>
   </>}
  </section>
 </div>;
}
function Settings(){const {lang}=useNutrition();return <><ModuleSettingsPanel base="/api/nutrition/proxy/facility-settings" lang={lang}/><SettingProposals base="/api/nutrition/proxy/facility-settings" lang={lang}/></>;}
export function Production(){return <NutritionFrame active="production" title="pr.title" intro="pr.intro"><Inner/><Settings/></NutritionFrame>;}
