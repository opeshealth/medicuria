"use client";
// Data requiring attention (M28-S23): the quality checks of every area, what is not captured, correction requests to the owning services,
// the wards on a paper register that have not sent their totals, and the totals entered from paper registers.
// A total from a paper register is always labelled as such and never added to a counted figure.
import {DateInput} from "../ui/DateInput";
import {Check,CircleCheck,ClipboardPen,RefreshCw,Send,TriangleAlert,Undo2,X} from "lucide-react";
import {useEffect,useMemo,useRef,useState} from "react";
import type {FormEvent} from "react";
import {Badge,Button,Field,TabList,TabPanel,useConfirmDialog} from "../dashboards/kit";
import {flatRows,reasonLabel} from "../../lib/statistics/table.mjs";
import {createCorrection,createManualEntry,listCorrections,listManualEntries,resolveCorrection,reviewManualEntry} from "../../lib/statistics/reports";
import type {Correction,ManualEntry} from "../../lib/statistics/reports";
import type {Failure} from "../../lib/statistics/client";
import type {FlatRow,Outstanding} from "../../lib/statistics/types";
import {NotCapturedList} from "./FigureTable";
import {ListPrint} from "./StatPrint";
import type {ListPaper} from "./StatPrint";
import type {Cell} from "../print/print-doc";
import type {Key} from "./i18n";
import {PeriodPicker,chosenRange} from "./PeriodPicker";
import type {PeriodChoice} from "./PeriodPicker";
import {useAreaData} from "./useAreaData";
import type {AreaState} from "./useAreaData";
import {ALL_AREAS,ActionAlert,Announce,Busy,Done,Fail,Nothing,PageHead,Section,StatProvider,StatusBadge,areaName,breakdownWords,failKey,fmtTime,indicatorWords,isOff,periodWords,styles,useLoad,useStat} from "./ui";

type Tab="checks"|"notCaptured"|"corrections"|"outstanding"|"paper";
/** What the entry form starts with when it is opened from a ward that has not sent its total. */
type Prefill={area:string;indicatorKey:string;ward:string};
const DECIMAL=/^\d{1,15}(\.\d{1,6})?$/;
const WARD=/^[A-Za-z0-9._-]{1,40}$/;
const REFERENCE=/^[A-Za-z0-9._:/#-]{1,80}$/;

/** Area, then the indicator of that area by its name. When the area's list could not be read the indicator is typed. */
function AreaIndicator({id,states,area,indicator,onArea,onIndicator}:{id:string;states:AreaState[];area:string;indicator:string;onArea:(a:string)=>void;onIndicator:(k:string)=>void}){
 const {t,lang}=useStat();
 const s=states.find(x=>x.area===area);
 const options=s?.phase==="ready"?[...s.data.indicators.map(i=>({key:i.key,name:lang==="fr"?i.fr:i.en})),...s.data.notCaptured.map(n=>({key:n.key,name:lang==="fr"?n.fr:n.en}))]:null;
 return <>
  <Field label={t("att.area")} lang={lang} required>
   <select id={id+"-area"} value={area} onChange={e=>{onArea(e.target.value);onIndicator("");}}>
    <option value="">{t("common.choose")}</option>
    {ALL_AREAS.map(a=><option key={a} value={a}>{areaName(t,a)}</option>)}
   </select>
  </Field>
  {options?<Field label={t("att.indicator")} lang={lang} required>
   <select id={id+"-ind"} value={indicator} onChange={e=>onIndicator(e.target.value)}>
    <option value="">{t("common.choose")}</option>
    {options.map(o=><option key={o.key} value={o.key}>{o.name}</option>)}
   </select>
  </Field>:<Field label={t("att.indicator")} lang={lang} required hint={area?t("att.indicatorTyped",{area}):t("att.pickAreaFirst")}>
   <input id={id+"-ind"} value={indicator} disabled={!area} maxLength={80} onChange={e=>onIndicator(e.target.value.trim())}/>
  </Field>}
 </>;
}

/** Wrong figures reported to the service that owns them, until they are solved or withdrawn. */
function Corrections({states,rows,list}:{states:AreaState[];rows:FlatRow[];list:ReturnType<typeof useLoad<{items:Correction[];total:number}>>}){
 const {t,lang,who}=useStat();
 const {ask,dialog}=useConfirmDialog(lang);
 const [form,setForm]=useState({area:"",indicatorKey:"",sourceRef:"",issue:"",ownerService:""});
 const [fail,setFail]=useState<Failure|null>(null);
 const [note,setNote]=useState("");
 const [busy,setBusy]=useState(false);
 const [acting,setActing]=useState<{id:string;withdraw:boolean;text:string}|null>(null);
 const refBad=form.sourceRef!==""&&!REFERENCE.test(form.sourceRef);
 const ready=form.area&&form.indicatorKey.startsWith(form.area+".")&&form.issue.trim()&&form.ownerService.trim()&&!refBad;
 const raise=async(e:FormEvent)=>{
  e.preventDefault();
  if(!ready)return;
  setBusy(true);setFail(null);setNote("");
  const r=await createCorrection({area:form.area,indicatorKey:form.indicatorKey,sourceRef:form.sourceRef||null,issue:form.issue.trim(),ownerService:form.ownerService.trim()});
  setBusy(false);
  if(r.ok){setForm({area:"",indicatorKey:"",sourceRef:"",issue:"",ownerService:""});setNote(t("att.correctionRaised"));list.reload();}else setFail(r);
 };
 const settle=async(c:Correction)=>{
  if(!acting||!acting.text.trim())return;
  const ok=await ask({title:t(acting.withdraw?"att.withdrawTitle":"att.resolveTitle"),message:t(acting.withdraw?"att.withdrawConfirm":"att.resolveConfirm",{indicator:indicatorWords(rows,c.indicatorKey)}),
   confirmLabel:t(acting.withdraw?"att.withdraw":"att.resolve"),tone:acting.withdraw?"danger":"primary"});
  if(!ok)return;
  setBusy(true);setFail(null);setNote("");
  const r=await resolveCorrection(c.id,{expectedVersion:c.version,resolution:acting.text.trim(),withdraw:acting.withdraw});
  setBusy(false);
  if(r.ok){setActing(null);setNote(t(acting.withdraw?"att.withdrawn":"att.resolved"));list.reload();}else setFail(r);
 };
 const items=list.data?.items??[];
 return <>
  {dialog}
  {note&&<Done>{note}</Done>}
  <ActionAlert failure={fail}>{fail?.code==="stale_version"&&<Button variant="quiet" icon={RefreshCw} onClick={list.reload}>{t("common.reload")}</Button>}</ActionAlert>
  {list.phase==="failed"?<Fail failure={list.failure!} onRetry={list.reload}/>:!list.data?<Busy/>:items.length===0?<Nothing message="att.noCorrections"/>:
  <ul className={styles.cardList}>{items.map(c=><li key={c.id}>
   <div className={styles.cardHead}><strong>{indicatorWords(rows,c.indicatorKey)}</strong><StatusBadge status={c.status}/></div>
   <dl className={styles.facts}>
    <div><dt>{t("att.area")}</dt><dd>{areaName(t,c.area)}</dd></div>
    <div><dt>{t("att.reference")}</dt><dd>{c.sourceRef||"—"}</dd></div>
    <div><dt>{t("att.issue")}</dt><dd>{c.issue}</dd></div>
    <div><dt>{t("att.owner")}</dt><dd>{c.ownerService}</dd></div>
    <div><dt>{t("att.raised")}</dt><dd>{who(c.raisedBy)} · {fmtTime(lang,c.raisedAt)}</dd></div>
    {c.resolution&&<div><dt>{t("att.resolution")}</dt><dd>{c.resolution} · {who(c.resolvedBy)} · {fmtTime(lang,c.resolvedAt)}</dd></div>}
   </dl>
   {c.status==="OPEN"&&(acting?.id===c.id?<div className={styles.inlineForm}>
     <Field label={t(acting.withdraw?"att.withdrawReason":"att.resolutionText")} lang={lang} required>
      <textarea rows={2} maxLength={500} value={acting.text} onChange={e=>setActing({...acting,text:e.target.value})}/>
     </Field>
     <div className={styles.rowActions}>
      <Button variant={acting.withdraw?"danger":"primary"} icon={acting.withdraw?Undo2:Check} busy={busy} disabled={!acting.text.trim()} onClick={()=>settle(c)}>{t(acting.withdraw?"att.withdraw":"att.resolve")}</Button>
      <Button variant="quiet" icon={X} onClick={()=>setActing(null)}>{t("common.cancel")}</Button>
     </div>
    </div>:<div className={styles.rowActions}>
     <Button icon={Check} onClick={()=>setActing({id:c.id,withdraw:false,text:""})}>{t("att.resolve")}</Button>
     <Button variant="quiet" icon={Undo2} onClick={()=>setActing({id:c.id,withdraw:true,text:""})}>{t("att.withdraw")}</Button>
    </div>)}
  </li>)}</ul>}
  <form className="form-section" data-columns={2} onSubmit={raise} aria-labelledby="att-raise-h">
   <h2 id="att-raise-h" className={styles.formTitle}>{t("att.raiseTitle")}</h2>
   <AreaIndicator id="att-c" states={states} area={form.area} indicator={form.indicatorKey} onArea={area=>setForm(f=>({...f,area}))} onIndicator={indicatorKey=>setForm(f=>({...f,indicatorKey}))}/>
   <Field label={t("att.reference")} lang={lang} optional hint={t("att.referenceHint")} error={refBad?t("att.referenceBad"):null}>
    <input value={form.sourceRef} maxLength={80} onChange={e=>setForm({...form,sourceRef:e.target.value})}/>
   </Field>
   <Field label={t("att.owner")} lang={lang} required hint={t("att.ownerHint")}>
    <input value={form.ownerService} maxLength={80} onChange={e=>setForm({...form,ownerService:e.target.value})}/>
   </Field>
   <Field label={t("att.issue")} lang={lang} required wide hint={t("att.issueHint")}>
    <textarea rows={3} maxLength={500} value={form.issue} onChange={e=>setForm({...form,issue:e.target.value})}/>
   </Field>
   <div className="form-actions">
    <Button type="submit" variant="primary" icon={Send} busy={busy} disabled={!ready} aria-describedby={ready?undefined:"att-raise-why"}>{t("att.raise")}</Button>
    {!ready&&<p id="att-raise-why" className={styles.helper}>{t("att.fillRequired")}</p>}
   </div>
  </form>
 </>;
}

/** The wards on a paper register without a total for the period, each with the way to enter it. */
function NotSubmitted({items,range,onEnter}:{items:Outstanding[];range:{from:string;to:string};onEnter:(p:Prefill)=>void}){
 const {t,lang}=useStat();
 if(items.length===0)return <Nothing message="att.noOutstanding"/>;
 const sorted=[...items].sort((a,b)=>a.ward.localeCompare(b.ward)||a.area.localeCompare(b.area));
 return <>
  <p className={styles.helper}>{t("att.outstandingExplain",{period:periodWords(range.from,range.to)})}</p>
  <ul className={styles.rowList}>{sorted.map(o=>{
   const indicator=lang==="fr"?o.indicatorLabel.fr:o.indicatorLabel.en;
   return <li key={o.area+"|"+o.indicatorKey+"|"+o.ward}>
    <div><strong>{indicator}</strong><span className={styles.helper}>{areaName(t,o.area)} · {breakdownWords(t,{ward:o.ward})}</span></div>
    <Button icon={ClipboardPen} aria-label={t("att.enterTotalNamed",{indicator,ward:o.ward})} onClick={()=>onEnter({area:o.area,indicatorKey:o.indicatorKey,ward:o.ward})}>{t("att.enterTotal")}</Button>
   </li>;
  })}</ul>
 </>;
}

/** Figures taken from paper registers. Each names its register and counts only once it is approved. */
function PaperRegisters({states,rows,list,range,prefill,onChanged}:{states:AreaState[];rows:FlatRow[];list:ReturnType<typeof useLoad<{items:ManualEntry[];total:number}>>;range:{from:string;to:string};
 prefill:Prefill|null;onChanged:()=>void}){
 const {t,lang,who}=useStat();
 const {ask,dialog}=useConfirmDialog(lang);
 const blank={area:"",indicatorKey:"",ward:"",periodStart:range.from,periodEnd:range.to,registerName:"",service:"",value:"",coverage:"FULL",note:""};
 const [form,setForm]=useState(prefill?{...blank,...prefill}:blank);
 // Opened from a ward that has not sent its total: the form is filled, so the register name is the next thing to type.
 const first=useRef<HTMLInputElement>(null);
 useEffect(()=>{if(prefill)first.current?.focus();
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 const wardBad=form.ward!==""&&!WARD.test(form.ward);
 const [fail,setFail]=useState<Failure|null>(null);
 const [note,setNote]=useState("");
 const [busy,setBusy]=useState(false);
 const [rejecting,setRejecting]=useState<{id:string;text:string}|null>(null);
 const valueBad=form.value!==""&&!DECIMAL.test(form.value);
 const noteNeeded=form.coverage==="PARTIAL"&&!form.note.trim();
 const ready=form.area&&form.indicatorKey.startsWith(form.area+".")&&form.periodStart&&form.periodEnd&&form.periodEnd>=form.periodStart&&form.registerName.trim()&&DECIMAL.test(form.value)&&!noteNeeded&&!wardBad;
 const enter=async(e:FormEvent)=>{
  e.preventDefault();
  if(!ready)return;
  const ok=await ask({title:t("paper.enterTitle"),message:t("paper.enterConfirm",{value:form.value,register:form.registerName.trim()}),confirmLabel:t("paper.enter"),tone:"primary"});
  if(!ok)return;
  setBusy(true);setFail(null);setNote("");
  // The value goes as the text that was typed: a decimal string, never a floating-point number.
  const r=await createManualEntry({area:form.area,indicatorKey:form.indicatorKey,breakdown:form.ward?{ward:form.ward}:{},periodStart:form.periodStart,periodEnd:form.periodEnd,registerName:form.registerName.trim(),
   service:form.service.trim()||null,value:form.value,coverage:form.coverage,note:form.note.trim()||null});
  setBusy(false);
  if(r.ok){setForm(blank);setNote(t("paper.entered"));list.reload();onChanged();}else setFail(r);
 };
 const review=async(m:ManualEntry,approve:boolean,text:string)=>{
  const ok=await ask({title:t(approve?"paper.approveTitle":"paper.rejectTitle"),message:t(approve?"paper.approveConfirm":"paper.rejectConfirm",{value:m.value,register:m.registerName}),
   confirmLabel:t(approve?"paper.approve":"paper.reject"),tone:approve?"primary":"danger"});
  if(!ok)return;
  setBusy(true);setFail(null);setNote("");
  const r=await reviewManualEntry(m.id,{approve,note:text.trim()||null});
  setBusy(false);
  if(r.ok){setRejecting(null);setNote(t(approve?"paper.approved":"paper.rejected"));list.reload();onChanged();}else setFail(r);
 };
 const items=list.data?.items??[];
 return <>
  {dialog}
  <p className={styles.helper}>{t("paper.explain")}</p>
  {note&&<Done>{note}</Done>}
  <ActionAlert failure={fail}/>
  {list.phase==="failed"?<Fail failure={list.failure!} onRetry={list.reload}/>:!list.data?<Busy/>:items.length===0?<Nothing message="paper.none"/>:
  <ul className={styles.cardList}>{items.map(m=><li key={m.id}>
   <div className={styles.cardHead}><strong>{indicatorWords(rows,m.indicatorKey)}</strong><StatusBadge status={m.status}/></div>
   <p className={styles.paperValue}><Badge tone="info" icon={ClipboardPen}>{t("paper.label")}</Badge> <strong>{m.value}</strong>
    {m.coverage==="PARTIAL"&&<span className={styles.overdue}><TriangleAlert aria-hidden="true"/>{t("paper.partial")}</span>}</p>
   <dl className={styles.facts}>
    <div><dt>{t("att.area")}</dt><dd>{areaName(t,m.area)} · {breakdownWords(t,m.breakdown)}</dd></div>
    <div><dt>{t("doc.period")}</dt><dd>{periodWords(m.periodStart,m.periodEnd)}</dd></div>
    <div><dt>{t("paper.register")}</dt><dd>{m.registerName}{m.service?" · "+m.service:""}</dd></div>
    {m.note&&<div><dt>{t("paper.note")}</dt><dd>{m.note}</dd></div>}
    <div><dt>{t("paper.enteredBy")}</dt><dd>{who(m.enteredBy)} · {fmtTime(lang,m.enteredAt)}</dd></div>
    {m.reviewedAt&&<div><dt>{t("paper.reviewedBy")}</dt><dd>{who(m.reviewedBy)} · {fmtTime(lang,m.reviewedAt)}{m.reviewNote?" · "+m.reviewNote:""}</dd></div>}
   </dl>
   {m.status==="ENTERED"&&(rejecting?.id===m.id?<div className={styles.inlineForm}>
     <Field label={t("paper.rejectReason")} lang={lang} required>
      <textarea rows={2} maxLength={500} value={rejecting.text} onChange={e=>setRejecting({...rejecting,text:e.target.value})}/>
     </Field>
     <div className={styles.rowActions}>
      <Button variant="danger" icon={X} busy={busy} disabled={!rejecting.text.trim()} onClick={()=>review(m,false,rejecting.text)}>{t("paper.reject")}</Button>
      <Button variant="quiet" icon={Undo2} onClick={()=>setRejecting(null)}>{t("common.cancel")}</Button>
     </div>
    </div>:<div className={styles.rowActions}>
     <Button icon={Check} busy={busy} onClick={()=>review(m,true,"")}>{t("paper.approve")}</Button>
     <Button variant="quiet" icon={X} onClick={()=>setRejecting({id:m.id,text:""})}>{t("paper.reject")}</Button>
     <span className={styles.helper}>{t("paper.independent")}</span>
    </div>)}
  </li>)}</ul>}
  <form className="form-section" data-columns={2} onSubmit={enter} aria-labelledby="paper-form-h">
   <h2 id="paper-form-h" className={styles.formTitle}>{t("paper.formTitle")}</h2>
   <AreaIndicator id="paper" states={states} area={form.area} indicator={form.indicatorKey} onArea={area=>setForm(f=>({...f,area}))} onIndicator={indicatorKey=>setForm(f=>({...f,indicatorKey}))}/>
   <Field label={t("period.from")} lang={lang} required><DateInput type="date" value={form.periodStart} max={form.periodEnd||undefined} onChange={e=>setForm({...form,periodStart:e.target.value})}/></Field>
   <Field label={t("period.to")} lang={lang} required><DateInput type="date" value={form.periodEnd} min={form.periodStart||undefined} onChange={e=>setForm({...form,periodEnd:e.target.value})}/></Field>
   <Field label={t("paper.ward")} lang={lang} optional hint={t("paper.wardHint")} error={wardBad?t("paper.wardBad"):null}>
    <input value={form.ward} maxLength={40} onChange={e=>setForm({...form,ward:e.target.value.trim()})}/>
   </Field>
   <Field label={t("paper.register")} lang={lang} required><input ref={first} value={form.registerName} maxLength={160} onChange={e=>setForm({...form,registerName:e.target.value})}/></Field>
   <Field label={t("paper.service")} lang={lang} optional><input value={form.service} maxLength={80} onChange={e=>setForm({...form,service:e.target.value})}/></Field>
   <Field label={t("paper.value")} lang={lang} required hint={t("paper.valueHint")} error={valueBad?t("paper.valueBad"):null}>
    <input inputMode="decimal" value={form.value} maxLength={22} onChange={e=>setForm({...form,value:e.target.value.trim().replace(",",".")})}/>
   </Field>
   <Field label={t("paper.coverage")} lang={lang} required>
    <select value={form.coverage} onChange={e=>setForm({...form,coverage:e.target.value})}>
     <option value="FULL">{t("paper.full")}</option><option value="PARTIAL">{t("paper.partialOption")}</option>
    </select>
   </Field>
   <Field label={t("paper.note")} lang={lang} wide required={form.coverage==="PARTIAL"} optional={form.coverage!=="PARTIAL"} hint={t("paper.noteHint")}>
    <textarea rows={2} maxLength={500} value={form.note} onChange={e=>setForm({...form,note:e.target.value})}/>
   </Field>
   <div className="form-actions">
    <Button type="submit" variant="primary" icon={ClipboardPen} busy={busy} disabled={!ready} aria-describedby={ready?undefined:"paper-form-why"}>{t("paper.enter")}</Button>
    {!ready&&<p id="paper-form-why" className={styles.helper}>{t("att.fillRequired")}</p>}
   </div>
  </form>
 </>;
}

/** What needs attention: checks, corrections and paper registers. */
function Body(){
 const {t,lang,today,zone,facility,who}=useStat();
 const [tab,setTab]=useState<Tab>("checks");
 const [prefill,setPrefill]=useState<Prefill|null>(null);
 const [choice,setChoice]=useState<PeriodChoice>({preset:"thisMonth",from:"",to:""});
 const range=chosenRange(choice,today);
 const data=useAreaData(ALL_AREAS,range,zone);
 const rows=useMemo<FlatRow[]>(()=>flatRows(data.responses,facility,lang),[data.responses,facility,lang]);
 const corrections=useLoad(s=>listCorrections(undefined,{signal:s}),[]);
 const paper=useLoad(s=>listManualEntries(range?{from:range.from,to:range.to}:undefined,{signal:s}),[range?.from,range?.to]);
 const failing=data.states.reduce((n,s)=>n+(s.phase==="ready"?s.data.quality.filter(q=>q.count>0).length:0),0);
 const absent=rows.filter(r=>r.status==="NOT_CAPTURED").length;
 const tabs=[
  {key:"checks" as const,label:t("att.tabChecks"),count:data.loading?undefined:failing,urgent:true},
  {key:"notCaptured" as const,label:t("att.tabNotCaptured"),count:data.loading?undefined:absent},
  {key:"corrections" as const,label:t("att.tabCorrections"),count:corrections.data?corrections.data.items.filter(c=>c.status==="OPEN").length:undefined},
  {key:"outstanding" as const,label:t("att.tabOutstanding"),count:data.loading?undefined:data.outstanding.length},
  {key:"paper" as const,label:t("att.tabPaper"),count:paper.data?paper.data.items.filter(m=>m.status==="ENTERED").length:undefined}
 ];
 const unread=(s:AreaState)=>s.phase==="failed"&&<Fail key={s.area} failure={s.failure} what={areaName(t,s.area)} onRetry={()=>data.retry(s.area)}/>;
 // The open tab on paper. What could not be read is said on the paper too, so a short list is never taken for a complete one.
 const paperOf=():ListPaper|null=>{
  if(!range)return null;
  const live=tab==="checks"||tab==="notCaptured"||tab==="outstanding",read=tab==="corrections"?corrections:paper;
  if(live?data.loading:read.phase==="failed"||!read.data)return null;
  const area=t("att.area"),indicator=t("att.indicator"),status=t("doc.status");
  const [columns,body]:[string[],Cell[][]]=tab==="checks"?[[area,lang==="fr"?"Contrôle":"Check",status],data.states.flatMap(s=>s.phase!=="ready"?[]:s.data.quality.map((q):Cell[]=>
    [areaName(t,s.area),lang==="fr"?q.fr:q.en,q.count>0?{text:t("att.records",{n:q.count}),tone:"attention"}:t("att.passed")]))]
   :tab==="notCaptured"?[[area,indicator,t("nc.reason")],rows.filter(r=>r.status==="NOT_CAPTURED").map(r=>[areaName(t,r.area),r.indicator,reasonLabel(r.note,lang)])]
   :tab==="outstanding"?[[area,indicator,t("paper.ward")],data.outstanding.map(o=>[areaName(t,o.area),lang==="fr"?o.indicatorLabel.fr:o.indicatorLabel.en,o.ward])]
   :tab==="corrections"?[[indicator,area,t("att.issue"),t("att.owner"),t("att.raised"),status],(corrections.data?.items??[]).map(c=>[indicatorWords(rows,c.indicatorKey),areaName(t,c.area),c.issue,c.ownerService,who(c.raisedBy)+" · "+fmtTime(lang,c.raisedAt),t(("status."+c.status) as Key)])]
   :[[indicator,area,t("doc.period"),t("paper.register"),t("paper.value"),status],(paper.data?.items??[]).map(m=>[indicatorWords(rows,m.indicatorKey),areaName(t,m.area)+" · "+breakdownWords(t,m.breakdown),periodWords(m.periodStart,m.periodEnd),m.registerName+(m.service?" · "+m.service:""),
     m.coverage==="PARTIAL"?{text:m.value,note:t("paper.partial")}:m.value,t(("status."+m.status) as Key)])];
  if(body.length===0)return null;
  const total=live?body.length:read.data?.total??body.length;
  const unreadAreas=[...data.failed.filter(s=>!isOff(s.failure)).map(s=>areaName(t,s.area)),...(tab==="outstanding"&&data.paperFailure?[t("att.paperUnread")]:[])];
  return {title:t("title.attention")+" · "+tabs.find(x=>x.key===tab)!.label,period:tab==="corrections"?null:periodWords(range.from,range.to),
   warnings:[...(live&&unreadAreas.length>0?[(lang==="fr"?"Non lu, absent de cette liste : ":"Could not be read, not in this list: ")+unreadAreas.join(", ")]:[]),
    ...(total>body.length?[lang==="fr"?`${body.length} lignes sur ${total}`:`${body.length} of ${total} rows`]:[])],sections:[{type:"table",columns,rows:body}]};
 };
 return <>
  <PageHead title="title.attention" intro="intro.attention"><ListPrint paper={paperOf()}/></PageHead>
  <Announce>{!range?"":data.loading?t("state.loading"):rows.length===0?t("state.noFigures"):data.failed.length>0?t("state.someUnread",{n:data.failed.length}):t("state.figuresReady",{n:rows.length})}</Announce>
  <Section id="att-period" title={t("period.title")}><PeriodPicker id="att-period-pick" value={choice} onChange={setChoice}/></Section>
  <TabList tabs={tabs} active={tab} onChange={setTab} label={t("title.attention")} idPrefix="att" className={styles.statTabs}/>
  <TabPanel idPrefix="att" tabKey="checks" active={tab==="checks"} className={styles.tabBody}>
   {!range?<Busy/>:data.states.map(s=>s.phase==="loading"?null:s.phase==="failed"?(isOff(s.failure)?<p key={s.area} className={styles.quiet}><strong>{areaName(t,s.area)}</strong>{t("common.colon")}{t(failKey(s.failure))}</p>:unread(s)):
    <Section key={s.area} id={"att-q-"+s.area} title={areaName(t,s.area)}>
     {s.data.quality.length===0?<p className={styles.quiet}>{t("att.noChecks")}</p>:
     <ul className={styles.rowList}>{s.data.quality.map(q=><li key={q.key}>
      <div>{lang==="fr"?q.fr:q.en}</div>
      {q.count>0?<Badge tone="warning" icon={TriangleAlert}>{t("att.records",{n:q.count})}</Badge>:<Badge tone="good" icon={CircleCheck}>{t("att.passed")}</Badge>}
     </li>)}</ul>}
    </Section>)}
   {range&&data.loading&&<p className={styles.quiet}>{t("att.stillReading",{areas:data.states.filter(s=>s.phase==="loading").map(s=>areaName(t,s.area)).join(", ")})}</p>}
  </TabPanel>
  <TabPanel idPrefix="att" tabKey="notCaptured" active={tab==="notCaptured"} className={styles.tabBody}>
   {!range||data.loading?<Busy/>:<>
    {data.states.map(s=>s.phase==="failed"&&!isOff(s.failure)?unread(s):null)}
    {data.states.map(s=>s.phase!=="ready"?null:<Section key={s.area} id={"att-nc-"+s.area} title={areaName(t,s.area)}>
     <NotCapturedList rows={rows.filter(r=>r.area===s.area)}/>
    </Section>)}
   </>}
  </TabPanel>
  <TabPanel idPrefix="att" tabKey="corrections" active={tab==="corrections"} className={styles.tabBody}>
   <Corrections states={data.states} rows={rows} list={corrections}/>
  </TabPanel>
  <TabPanel idPrefix="att" tabKey="outstanding" active={tab==="outstanding"} className={styles.tabBody}>
   {!range||data.loading?<Busy/>:<>
    {data.paperFailure&&<Fail failure={data.paperFailure} what={t("att.paperUnread")} onRetry={data.refreshPaper}/>}
    <NotSubmitted items={data.outstanding} range={range} onEnter={p=>{setPrefill(p);setTab("paper");}}/>
   </>}
  </TabPanel>
  <TabPanel idPrefix="att" tabKey="paper" active={tab==="paper"} className={styles.tabBody}>
   {range?<PaperRegisters key={range.from+"|"+range.to+"|"+(prefill?prefill.area+"|"+prefill.indicatorKey+"|"+prefill.ward:"")} states={data.states} rows={rows} list={paper} range={range}
    prefill={prefill} onChanged={data.refreshPaper}/>:<Busy/>}
  </TabPanel>
 </>;
}
export function StatAttention(){return <StatProvider screen="M28-S23"><Body/></StatProvider>;}
