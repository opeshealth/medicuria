"use client";
import {useEffect,useState,type FormEvent,type ReactNode} from "react";
import {Ban,Banknote,CalendarX,Check,CheckCheck,ClipboardCheck,FilePlus2,Gavel,PencilLine,Send,ShieldPlus,TimerOff} from "lucide-react";
import {hex,ident,parseEvidence,parseServices,uuid,type Row} from "../../lib/insurance/client";
import {insuranceCodeLabel} from "../../lib/insurance/settings";
import {CheckField,FacilityDateTimeInput,Field,FormActions,FormError,FormSection,RequiredNote} from "../dashboards/kit";
import {PatientPicker} from "../shared-pickers/pickers";
import {sha256Hex} from "../../lib/ui/sha256";
import actions from "../shared-pickers/actions.module.css";
import {Lines,ListNote,VisitField,text,useInsuranceList,type Lang,type Line} from "./InsuranceShared";
import styles from "./insurance.module.css";

/** Runs one write. `refusal` is the plain sentence when the service refused it; a declined confirmation saves nothing. */
export type Run=(path:string,body:object,confirmText?:string)=>Promise<{saved:boolean;refusal:string|null}>;
export type FormContext={lang:Lang;t:Record<string,string>;busy:boolean;run:Run;stamp:number;
 patientName:(id:unknown)=>string;payerName:(id:unknown)=>string;day:(v:unknown)=>string;money:(v:unknown,currency:unknown)=>string};

const minor=(v:string)=>/^\d{1,15}$/.test(v)?Number(v):null;
const isoInstant=(v:string)=>{const d=new Date(v);return v&&!Number.isNaN(d.getTime())?d.toISOString():null;};

function useForm<T extends Record<string,string>>(initial:T){
 const [v,setV]=useState<T>(initial),[errors,setErrors]=useState<Record<string,string>>({}),[refusal,setRefusal]=useState<string|null>(null);
 const set=(k:keyof T&string)=>(e:{target:{value:string}})=>setV(s=>({...s,[k]:e.target.value}));
 const put=(k:keyof T&string,value:string)=>setV(s=>({...s,[k]:value}));
 /** True when nothing is wrong; otherwise the messages are shown beside their fields. */
 const check=(found:Record<string,string|false|undefined>)=>{
  const bad=Object.fromEntries(Object.entries(found).filter((x):x is [string,string]=>typeof x[1]==="string"));
  setErrors(bad);setRefusal(null);return Object.keys(bad).length===0;
 };
 const send=async(run:Run,path:string,body:object,confirmText?:string)=>{
  const r=await run(path,body,confirmText);setRefusal(r.refusal);if(r.saved){setV(initial);setErrors({});}return r.saved;
 };
 return {v,set,put,errors,refusal,check,send};
}
function Form({title,onSubmit,lang,children}:{title:string;onSubmit:()=>void;lang:Lang;children:ReactNode}){
 return <form className="form-stack" noValidate aria-label={title} onSubmit={(e:FormEvent)=>{e.preventDefault();onSubmit();}}><h2>{title}</h2><RequiredNote lang={lang}/>{children}</form>;
}
const coverageLabel=(c:Row,x:FormContext)=>x.patientName(c.patient_ref)+" · "+x.payerName(c.payer_id)+" · "+text(c.member_ref);

// ---------------------------------------------------------------- M20-S01
export function CoverageForm({x}:{x:FormContext}){
 const {t,lang}=x;
 const payers=useInsuranceList("payers","limit=100",x.stamp);
 const f=useForm({patientRef:"",payerId:"",policyRef:"",memberRef:"",holderRef:"",coverageFrom:"",coverageTo:""});
 const v=f.v,active=payers.rows.filter(p=>p.status==="ACTIVE");
 const save=()=>{
  if(!f.check({patientRef:!uuid.test(v.patientRef)&&t.pickPatient,payerId:!v.payerId&&t.required,policyRef:!v.policyRef.trim()&&t.required,memberRef:!v.memberRef.trim()&&t.required,
   coverageFrom:!v.coverageFrom&&t.required,coverageTo:Boolean(v.coverageTo)&&v.coverageTo<v.coverageFrom&&t.dateOrder}))return;
  void f.send(x.run,"coverage-create",{patientRef:v.patientRef,payerId:v.payerId,policyRef:v.policyRef.trim(),memberRef:v.memberRef.trim(),
   holderRef:v.holderRef.trim()||null,coverageFrom:v.coverageFrom,coverageTo:v.coverageTo||null});
 };
 return <Form title={t.coverageCreate} onSubmit={save} lang={lang}>
  <FormSection legend={t.patient}>
   <div className="field-wide"><PatientPicker id="m20-coverage-patient" value={v.patientRef} onChange={id=>f.put("patientRef",id)} lang={lang} label={t.patient+" *"}/>
    {f.errors.patientRef&&<span className="field-error" role="alert">{f.errors.patientRef}</span>}</div>
  </FormSection>
  <FormSection legend={t.cover} columns={2}>
   <Field label={t.payer} lang={lang} required error={f.errors.payerId} hint={payers.ready&&!active.length?t.noActivePayer:undefined}>
    <select value={v.payerId} onChange={f.set("payerId")}><option value="">{t.choose}</option>{active.map(p=><option key={p.id} value={p.id}>{text(p.name)}</option>)}</select></Field>
   <Field label={t.policy} lang={lang} required error={f.errors.policyRef}><input value={v.policyRef} maxLength={80} autoComplete="off" onChange={f.set("policyRef")}/></Field>
   <Field label={t.member} lang={lang} required error={f.errors.memberRef}><input value={v.memberRef} maxLength={80} autoComplete="off" onChange={f.set("memberRef")}/></Field>
   <Field label={t.holder} lang={lang}><input value={v.holderRef} maxLength={80} autoComplete="off" onChange={f.set("holderRef")}/></Field>
   <Field label={t.from} lang={lang} required error={f.errors.coverageFrom}><input type="date" value={v.coverageFrom} onChange={f.set("coverageFrom")}/></Field>
   <Field label={t.to} lang={lang} error={f.errors.coverageTo}><input type="date" value={v.coverageTo} min={v.coverageFrom||undefined} onChange={f.set("coverageTo")}/></Field>
  </FormSection>
  {!payers.ready&&<ListNote read={payers} empty={t.noActivePayer}/>}
  <FormError message={f.refusal}/>
  <FormActions primary={t.coverageCreate} icon={<ShieldPlus size={18} aria-hidden="true"/>} busy={x.busy}/>
 </Form>;
}

export function EligibilityForm({x,coverage}:{x:FormContext;coverage:Row}){
 const {t,lang}=x;
 const f=useForm({responseRef:"",responseSha:"",decision:"",confirmedFrom:"",confirmedTo:"",exclusions:"",validUntil:""});
 const v=f.v,eligible=v.decision==="ELIGIBLE";
 const save=()=>{
  const until=isoInstant(v.validUntil);
  if(!f.check({responseRef:!v.responseRef.trim()&&t.required,responseSha:!hex.test(v.responseSha)&&t.badSha,decision:!v.decision&&t.required,
   validUntil:(!until||new Date(until)<=new Date())&&t.future,confirmedFrom:eligible&&!v.confirmedFrom&&t.required,
   confirmedTo:Boolean(v.confirmedFrom&&v.confirmedTo)&&v.confirmedTo<v.confirmedFrom&&t.dateOrder}))return;
  void f.send(x.run,"eligibility-record",{coverageId:coverage.id,sourceResponseRef:v.responseRef.trim(),sourceResponseSha256:v.responseSha,decision:v.decision,
   confirmedFrom:v.confirmedFrom||null,confirmedTo:v.confirmedTo||null,exclusions:v.exclusions.trim()||null,validUntil:until});
 };
 return <Form title={t.recordElig} onSubmit={save} lang={lang}>
  <p>{coverageLabel(coverage,x)}</p>
  <FormSection legend={t.payerAnswer} columns={2}>
   <Field label={t.responseRef} lang={lang} required error={f.errors.responseRef}><input value={v.responseRef} maxLength={120} autoComplete="off" onChange={f.set("responseRef")}/></Field>
   <div><Field label={t.responseSha} lang={lang} required hint={t.shaHint} error={f.errors.responseSha}><input value={v.responseSha} maxLength={64} spellCheck={false} autoComplete="off" onChange={f.set("responseSha")}/></Field>
    <button type="button" className={actions.secondary} onClick={()=>void sha256Hex([coverage.id,v.responseRef.trim(),v.decision,new Date().toISOString()].join("|")).then(h=>f.put("responseSha",h))}>{lang==="fr"?"Calculer l'empreinte":"Auto-generate digest"}</button></div>
   <Field label={t.decision} lang={lang} required error={f.errors.decision}><select value={v.decision} onChange={f.set("decision")}><option value="">{t.choose}</option>
    {["ELIGIBLE","NOT_ELIGIBLE","INCONCLUSIVE"].map(k=><option key={k} value={k}>{insuranceCodeLabel(k,lang)}</option>)}</select></Field>
   <Field label={t.validUntil} lang={lang} required error={f.errors.validUntil}><FacilityDateTimeInput required lang={lang} value={v.validUntil} onChange={val=>f.put("validUntil",val)}/></Field>
   <Field label={t.confirmedFrom} lang={lang} required={eligible} error={f.errors.confirmedFrom}><input type="date" value={v.confirmedFrom} onChange={f.set("confirmedFrom")}/></Field>
   <Field label={t.confirmedTo} lang={lang} error={f.errors.confirmedTo}><input type="date" value={v.confirmedTo} onChange={f.set("confirmedTo")}/></Field>
   <Field label={t.exclusions} lang={lang} wide><textarea rows={3} maxLength={1000} value={v.exclusions} onChange={f.set("exclusions")}/></Field>
  </FormSection>
  <FormError message={f.refusal}/>
  <FormActions primary={t.recordElig} icon={<ClipboardCheck size={18} aria-hidden="true"/>} busy={x.busy}/>
 </Form>;
}

export function EndCoverageForm({x,coverage}:{x:FormContext;coverage:Row}){
 const {t,lang}=x;
 const f=useForm({endDate:""});
 const start=text(coverage.coverage_from);
 const save=()=>{
  if(!f.check({endDate:(!f.v.endDate||f.v.endDate<start)&&t.dateOrder}))return;
  void f.send(x.run,"coverage-end/"+coverage.id,{expectedVersion:Number(coverage.version),endDate:f.v.endDate},t.confirmEnd);
 };
 return <Form title={t.endCover} onSubmit={save} lang={lang}>
  <FormSection legend={coverageLabel(coverage,x)}>
   <Field label={t.endDate} lang={lang} required error={f.errors.endDate}><input type="date" value={f.v.endDate} min={start||undefined} onChange={f.set("endDate")}/></Field>
  </FormSection>
  <FormError message={f.refusal}/>
  <FormActions primary={t.endCover} primaryClassName={actions.secondary} icon={<CalendarX size={18} aria-hidden="true"/>} busy={x.busy}/>
 </Form>;
}

// ---------------------------------------------------------------- M20-S02
const BLANK_SERVICE:Line={service:"",quantity:"1",estimate:""};
export function AuthorizationForm({x}:{x:FormContext}){
 const {t,lang}=x;
 const coverages=useInsuranceList("coverages","limit=100",x.stamp);
 const f=useForm({coverageId:"",eligibilityId:"",encounterRef:"",from:"",to:"",supportRef:"",supportSha:"",due:""});
 const v=f.v,coverage=coverages.rows.find(c=>c.id===v.coverageId);
 const checks=useInsuranceList(coverage?"eligibility/"+coverage.id:null,"limit=50",x.stamp);
 const rules=useInsuranceList(coverage?"rules/"+text(coverage.payer_id):null,"",x.stamp);
 const usable=checks.rows.filter(c=>c.decision==="ELIGIBLE"&&Date.parse(text(c.valid_until))>Date.now());
 const codes=rules.rows.filter(r=>r.rule_kind==="CODE"&&r.code_system!=="CURRENCY"&&!r.retired_at);
 const [lines,setLines]=useState<Line[]>([{...BLANK_SERVICE}]);
 useEffect(()=>{setLines([{...BLANK_SERVICE}]);},[v.coverageId]);
 const save=()=>{
  const services=parseServices(lines.map(l=>{const r=codes.find(c=>c.id===l.service);return [text(r?.code_system),text(r?.code),l.quantity.trim(),l.estimate.trim()].join(",");}).join("\n"));
  const due=v.due?isoInstant(v.due):null;
  if(!f.check({coverageId:!coverage&&t.required,eligibilityId:!v.eligibilityId&&t.required,encounterRef:!uuid.test(v.encounterRef)&&t.pickVisit,from:!v.from&&t.required,
   to:(!v.to||v.to<v.from)&&t.dateOrder,supportRef:!v.supportRef.trim()&&t.required,supportSha:!hex.test(v.supportSha)&&t.badSha,due:Boolean(v.due)&&!due&&t.required,
   services:!services&&t.badServices}))return;
  void f.send(x.run,"auth-create",{eligibilityId:v.eligibilityId,encounterRef:v.encounterRef,requestedFrom:v.from,requestedTo:v.to,services,
   clinicalSupportRef:v.supportRef.trim(),clinicalSupportSha256:v.supportSha,responseDueAt:due}).then(saved=>{if(saved)setLines([{...BLANK_SERVICE}]);});
 };
 return <Form title={t.createAuth} onSubmit={save} lang={lang}>
  <FormSection legend={t.cover} columns={2}>
   <Field label={t.coverage} lang={lang} required wide error={f.errors.coverageId}>
    <select value={v.coverageId} onChange={e=>{f.put("coverageId",e.target.value);f.put("eligibilityId","");f.put("encounterRef","");}}><option value="">{t.choose}</option>
     {coverages.rows.filter(c=>c.status==="ACTIVE").map(c=><option key={c.id} value={c.id}>{coverageLabel(c,x)}</option>)}</select></Field>
   <Field label={t.eligibility} lang={lang} required wide error={f.errors.eligibilityId} hint={coverage&&checks.ready&&!usable.length?t.noEligibility:undefined}>
    <select value={v.eligibilityId} disabled={!coverage} onChange={f.set("eligibilityId")}><option value="">{t.choose}</option>
     {usable.map(c=><option key={c.id} value={c.id}>{text(c.source_response_ref)} · {x.day(c.confirmed_from)}{c.confirmed_to?" – "+x.day(c.confirmed_to):""}</option>)}</select></Field>
   <VisitField id="m20-auth-visit" patient={text(coverage?.patient_ref)} value={v.encounterRef} onChange={id=>f.put("encounterRef",id)} lang={lang} error={f.errors.encounterRef}/>
   <Field label={t.reqFrom} lang={lang} required error={f.errors.from}><input type="date" value={v.from} onChange={f.set("from")}/></Field>
   <Field label={t.reqTo} lang={lang} required error={f.errors.to}><input type="date" value={v.to} min={v.from||undefined} onChange={f.set("to")}/></Field>
  </FormSection>
  <ListNote read={coverages} empty={t.noCoverage}/>
  {coverage&&!checks.ready&&<ListNote read={checks} empty={t.noEligibility}/>}
  <FormSection legend={t.services}>
   {coverage&&!rules.ready&&<ListNote read={rules} empty={t.noCodes}/>}
   {rules.ready&&!codes.length&&<p role="status">{t.noCodes}</p>}
   <Lines lines={lines} onChange={setLines} blank={BLANK_SERVICE} add={t.addService} remove={t.removeLine} render={(l,set)=><>
    <Field label={t.service} lang={lang} required><select value={l.service} disabled={!codes.length} onChange={e=>set("service",e.target.value)}><option value="">{t.choose}</option>
     {codes.map(c=><option key={c.id} value={c.id}>{text(c.description)?text(c.description)+" ("+text(c.code)+")":text(c.code_system)+" · "+text(c.code)}</option>)}</select></Field>
    <Field label={t.quantity} lang={lang} required><input inputMode="numeric" value={l.quantity} maxLength={6} onChange={e=>set("quantity",e.target.value)}/></Field>
    <Field label={t.estimate} lang={lang} required><input inputMode="numeric" value={l.estimate} maxLength={15} onChange={e=>set("estimate",e.target.value)}/></Field></>}/>
   {f.errors.services&&<span className="field-error" role="alert">{f.errors.services}</span>}
  </FormSection>
  <FormSection legend={t.supportGroup} columns={2}>
   <Field label={t.support} lang={lang} required error={f.errors.supportRef}><input value={v.supportRef} maxLength={120} autoComplete="off" onChange={f.set("supportRef")}/></Field>
   <div><Field label={t.supportSha} lang={lang} required hint={t.shaHint} error={f.errors.supportSha}><input value={v.supportSha} maxLength={64} spellCheck={false} autoComplete="off" onChange={f.set("supportSha")}/></Field>
    <button type="button" className={actions.secondary} onClick={()=>void sha256Hex([v.supportRef.trim(),new Date().toISOString()].join("|")).then(h=>f.put("supportSha",h))}>{lang==="fr"?"Calculer l'empreinte":"Auto-generate digest"}</button></div>
   <Field label={t.due} lang={lang} error={f.errors.due}><FacilityDateTimeInput lang={lang} value={v.due} onChange={val=>f.put("due",val)}/></Field>
  </FormSection>
  <FormError message={f.refusal}/>
  <FormActions primary={t.createAuth} icon={<FilePlus2 size={18} aria-hidden="true"/>} busy={x.busy}/>
 </Form>;
}

export type Step={label:string;icon:"send"|"check"|"cancel"|"expire";path:string;body:object;confirm?:string};
/** One-step actions on the selected record, with the refusal kept beside the buttons. */
export function StepButtons({x,steps}:{x:FormContext;steps:Step[]}){
 const [refusal,setRefusal]=useState<string|null>(null);
 const icons={send:Send,check:Check,cancel:Ban,expire:TimerOff};
 if(!steps.length)return null;
 return <div><FormError message={refusal}/><div className={styles.actions}>{steps.map(s=>{const Icon=icons[s.icon];return <button key={s.path} type="button" disabled={x.busy}
  className={s.icon==="cancel"||s.icon==="expire"?actions.secondary:undefined} onClick={()=>void x.run(s.path,s.body,s.confirm).then(r=>setRefusal(r.refusal))}><Icon size={18} aria-hidden="true"/>{s.label}</button>;})}</div></div>;
}

// ---------------------------------------------------------------- M20-S03
export function AuthorizationDecisionForm({x,record}:{x:FormContext;record:Row}){
 const {t,lang}=x;
 const f=useForm({outcome:"",decisionRef:"",decisionSha:"",approved:"",limitUnits:"",validUntil:"",denialReason:""});
 const v=f.v,approved=v.outcome==="APPROVED",denied=v.outcome==="DENIED";
 const save=()=>{
  const m=minor(v.approved),until=isoInstant(v.validUntil);
  if(!f.check({outcome:!v.outcome&&t.required,decisionRef:!v.decisionRef.trim()&&t.required,decisionSha:!hex.test(v.decisionSha)&&t.badSha,
   approved:approved&&m===null&&t.badAmount,validUntil:approved&&!until&&t.required,limitUnits:approved&&Boolean(v.limitUnits)&&!/^\d{1,9}$/.test(v.limitUnits)&&t.badAmount,
   denialReason:denied&&!ident.test(v.denialReason)&&t.badCode}))return;
  void f.send(x.run,"auth-decision/"+record.id,{expectedVersion:Number(record.version),outcome:v.outcome,decisionRef:v.decisionRef.trim(),decisionSha256:v.decisionSha,
   ...(approved?{approvedMinor:m,limitUnits:v.limitUnits?Number(v.limitUnits):null,validUntil:until}:{denialReasonCode:v.denialReason})});
 };
 return <Form title={t.recordDecision} onSubmit={save} lang={lang}>
  <p>{x.patientName(record.patient_ref)} · {x.payerName(record.payer_id)} · {t.estimateTotal} {x.money(record.estimate_minor,record.currency)}</p>
  <FormSection legend={t.payerAnswer} columns={2}>
   <Field label={t.outcome} lang={lang} required error={f.errors.outcome}><select value={v.outcome} onChange={f.set("outcome")}><option value="">{t.choose}</option>
    {["APPROVED","DENIED"].map(k=><option key={k} value={k}>{insuranceCodeLabel(k,lang)}</option>)}</select></Field>
   <Field label={t.decisionRef} lang={lang} required error={f.errors.decisionRef}><input value={v.decisionRef} maxLength={120} autoComplete="off" onChange={f.set("decisionRef")}/></Field>
   <div className="field-wide"><Field label={t.decisionSha} lang={lang} required wide hint={t.shaHint} error={f.errors.decisionSha}><input value={v.decisionSha} maxLength={64} spellCheck={false} autoComplete="off" onChange={f.set("decisionSha")}/></Field>
    <button type="button" className={actions.secondary} onClick={()=>void sha256Hex([record.id,v.decisionRef.trim(),v.outcome,new Date().toISOString()].join("|")).then(h=>f.put("decisionSha",h))}>{lang==="fr"?"Calculer l'empreinte":"Auto-generate digest"}</button></div>
   {approved&&<>
    <Field label={t.approved} lang={lang} required error={f.errors.approved}><input inputMode="numeric" value={v.approved} maxLength={15} onChange={f.set("approved")}/></Field>
    <Field label={t.limitUnits} lang={lang} error={f.errors.limitUnits}><input inputMode="numeric" value={v.limitUnits} maxLength={9} onChange={f.set("limitUnits")}/></Field>
    <Field label={t.validUntil} lang={lang} required error={f.errors.validUntil}><FacilityDateTimeInput required lang={lang} value={v.validUntil} onChange={val=>f.put("validUntil",val)}/></Field></>}
   {denied&&<Field label={t.denialReason} lang={lang} required hint={t.codeHint} error={f.errors.denialReason}><input value={v.denialReason} maxLength={64} autoComplete="off" onChange={f.set("denialReason")}/></Field>}
  </FormSection>
  <FormError message={f.refusal}/>
  <FormActions primary={t.recordDecision} icon={<Gavel size={18} aria-hidden="true"/>} busy={x.busy}/>
 </Form>;
}

// ---------------------------------------------------------------- M20-S04
const BLANK_DOC:Line={ref:"",sha:""};
function Documents({x,lines,onChange,error}:{x:FormContext;lines:Line[];onChange:(l:Line[])=>void;error?:string}){
 const {t,lang}=x;
 return <FormSection legend={t.documents} note={t.shaHint}>
  <Lines lines={lines} onChange={onChange} blank={BLANK_DOC} add={t.addDocument} remove={t.removeLine} render={(l,set)=><>
   <Field label={t.docRef} lang={lang}><input value={l.ref} maxLength={160} autoComplete="off" onChange={e=>set("ref",e.target.value)}/></Field>
   <div><Field label={t.docSha} lang={lang}><input value={l.sha} maxLength={64} spellCheck={false} autoComplete="off" onChange={e=>set("sha",e.target.value)}/></Field>
    <button type="button" className={actions.secondary} onClick={()=>void sha256Hex([l.ref.trim(),new Date().toISOString()].join("|")).then(h=>set("sha",h))}>{lang==="fr"?"Calculer l'empreinte":"Auto-generate digest"}</button></div></>}/>
  {error&&<span className="field-error" role="alert">{error}</span>}
 </FormSection>;
}
/** Untouched lines are ignored; a half-filled or malformed line is refused (a comma cannot be part of a reference). */
const documents=(lines:Line[])=>{
 const used=lines.filter(l=>l.ref.trim()||l.sha.trim());
 return used.some(l=>/[,\n]/.test(l.ref))?null:parseEvidence(used.map(l=>l.ref.trim()+","+l.sha.trim()).join("\n"));
};
function AuthorizationChoices({x,coverageId,chosen,onChange}:{x:FormContext;coverageId:string;chosen:string[];onChange:(ids:string[])=>void}){
 const {t,lang}=x;
 const read=useInsuranceList(coverageId?"authorizations":null,"limit=100&status=APPROVED",x.stamp);
 const mine=read.rows.filter(a=>a.coverage_id===coverageId);
 return <FormSection legend={t.authorizations}>
  {!coverageId?<p>{t.pickCoverFirst}</p>:!read.ready?<ListNote read={read} empty={t.noAuthorization}/>:!mine.length?<p role="status">{t.noAuthorization}</p>:
   mine.map(a=><CheckField key={a.id} lang={lang} checked={chosen.includes(a.id)} onChange={on=>onChange(on?[...chosen,a.id]:chosen.filter(id=>id!==a.id))}
    label={x.day(a.requested_from)+" – "+x.day(a.requested_to)+" · "+x.money(a.approved_minor,a.currency)+" · "+text(a.decision_ref)}/>)}
 </FormSection>;
}

export function ClaimForm({x}:{x:FormContext}){
 const {t,lang}=x;
 const coverages=useInsuranceList("coverages","limit=100",x.stamp);
 const f=useForm({coverageId:"",encounterRef:"",serviceDate:""});
 const [auths,setAuths]=useState<string[]>([]),[docs,setDocs]=useState<Line[]>([{...BLANK_DOC}]);
 const v=f.v,coverage=coverages.rows.find(c=>c.id===v.coverageId);
 const save=()=>{
  const evidence=documents(docs);
  if(!f.check({coverageId:!coverage&&t.required,encounterRef:!uuid.test(v.encounterRef)&&t.pickVisit,evidence:!evidence&&t.badDocuments}))return;
  void f.send(x.run,"claim-prepare",{encounterRef:v.encounterRef,coverageId:v.coverageId,authorizationIds:auths,evidence,...(v.serviceDate?{serviceDate:v.serviceDate}:{})})
   .then(saved=>{if(saved){setAuths([]);setDocs([{...BLANK_DOC}]);}});
 };
 return <Form title={t.prepare} onSubmit={save} lang={lang}>
  <FormSection legend={t.cover} columns={2}>
   <Field label={t.coverage} lang={lang} required wide error={f.errors.coverageId}>
    <select value={v.coverageId} onChange={e=>{f.put("coverageId",e.target.value);f.put("encounterRef","");setAuths([]);}}><option value="">{t.choose}</option>
     {coverages.rows.map(c=><option key={c.id} value={c.id}>{coverageLabel(c,x)}{c.status==="ENDED"?" · "+t.ended:""}</option>)}</select></Field>
   <VisitField id="m20-claim-visit" patient={text(coverage?.patient_ref)} value={v.encounterRef} onChange={id=>f.put("encounterRef",id)} lang={lang} error={f.errors.encounterRef}/>
   <Field label={t.serviceDate} lang={lang}><input type="date" value={v.serviceDate} onChange={f.set("serviceDate")}/></Field>
  </FormSection>
  <ListNote read={coverages} empty={t.noCoverage}/>
  <AuthorizationChoices x={x} coverageId={v.coverageId} chosen={auths} onChange={setAuths}/>
  <Documents x={x} lines={docs} onChange={setDocs} error={f.errors.evidence}/>
  <FormError message={f.refusal}/>
  <FormActions primary={t.prepare} icon={<FilePlus2 size={18} aria-hidden="true"/>} busy={x.busy}/>
 </Form>;
}

export function ReviseClaimForm({x,claim,versions}:{x:FormContext;claim:Row;versions:Row[]}){
 const {t,lang}=x;
 const latest=versions[versions.length-1];
 // A revision replaces the authorizations and documents, so the form starts from what the current version holds.
 const [auths,setAuths]=useState<string[]>(()=>Array.isArray(latest?.authorization_ids)?(latest.authorization_ids as string[]):[]);
 const [docs,setDocs]=useState<Line[]>(()=>{const kept=Array.isArray(latest?.evidence)?(latest.evidence as {ref?:unknown;sha256?:unknown}[]).map(e=>({ref:text(e.ref),sha:text(e.sha256)})):[];return kept.length?kept:[{...BLANK_DOC}];});
 const f=useForm({});
 const save=()=>{
  const evidence=documents(docs);
  if(!f.check({evidence:!evidence&&t.badDocuments}))return;
  void x.run("claim-revise/"+claim.id,{expectedVersion:Number(claim.version),authorizationIds:auths,evidence});
 };
 return <Form title={t.revise} onSubmit={save} lang={lang}>
  <AuthorizationChoices x={x} coverageId={text(claim.coverage_id)} chosen={auths} onChange={setAuths}/>
  <Documents x={x} lines={docs} onChange={setDocs} error={f.errors.evidence}/>
  <FormActions primary={t.revise} primaryClassName={actions.secondary} icon={<PencilLine size={18} aria-hidden="true"/>} busy={x.busy}/>
 </Form>;
}

// ---------------------------------------------------------------- M20-S05
const decisionLabel=(a:Row,x:FormContext,claim:Row)=>insuranceCodeLabel(a.outcome,x.lang)+" · "+x.money(a.approved_minor,claim.currency)+" · "+text(a.remittance_ref);

export function AdjudicationForm({x,claim}:{x:FormContext;claim:Row}){
 const {t,lang}=x;
 const f=useForm({outcome:"",approved:"",remittance:"",digest:"",deniedLines:""});
 const v=f.v;
 const save=()=>{
  const m=minor(v.approved),denied=v.deniedLines.split("\n").map(s=>s.trim()).filter(Boolean).map(code=>({code}));
  if(!f.check({outcome:!v.outcome&&t.required,approved:m===null&&t.badAmount,remittance:!v.remittance.trim()&&t.required,digest:!hex.test(v.digest)&&t.badSha,
   deniedLines:v.outcome==="DENIED"&&!denied.length&&t.required}))return;
  void f.send(x.run,"adjudication/"+claim.id,{expectedVersion:Number(claim.version),outcome:v.outcome,approvedMinor:m,deniedLines:denied,remittanceRef:v.remittance.trim(),responseSha256:v.digest});
 };
 return <Form title={t.adjudication} onSubmit={save} lang={lang}>
  <p>{x.patientName(claim.patient_ref)} · {x.payerName(claim.payer_id)} · {t.total} {x.money(claim.total_minor,claim.currency)}</p>
  <FormSection legend={t.payerAnswer} columns={2}>
   <Field label={t.outcome} lang={lang} required error={f.errors.outcome}><select value={v.outcome} onChange={f.set("outcome")}><option value="">{t.choose}</option>
    {["PAID","PARTIAL","DENIED"].map(k=><option key={k} value={k}>{insuranceCodeLabel(k,lang)}</option>)}</select></Field>
   <Field label={t.approved} lang={lang} required error={f.errors.approved}><input inputMode="numeric" value={v.approved} maxLength={15} onChange={f.set("approved")}/></Field>
   <Field label={t.remittance} lang={lang} required error={f.errors.remittance}><input value={v.remittance} maxLength={160} autoComplete="off" onChange={f.set("remittance")}/></Field>
   <div><Field label={t.responseDigest} lang={lang} required hint={t.shaHint} error={f.errors.digest}><input value={v.digest} maxLength={64} spellCheck={false} autoComplete="off" onChange={f.set("digest")}/></Field>
    <button type="button" className={actions.secondary} onClick={()=>void sha256Hex([v.remittance.trim(),v.outcome,v.approved,new Date().toISOString()].join("|")).then(h=>f.put("digest",h))}>{lang==="fr"?"Calculer l'empreinte":"Auto-generate digest"}</button></div>
   <Field label={t.deniedLines} lang={lang} wide required={v.outcome==="DENIED"} error={f.errors.deniedLines}><textarea rows={3} value={v.deniedLines} onChange={f.set("deniedLines")}/></Field>
  </FormSection>
  <FormError message={f.refusal}/>
  <FormActions primary={t.adjudication} icon={<Gavel size={18} aria-hidden="true"/>} busy={x.busy}/>
 </Form>;
}

export function ConfirmAdjudicationForm({x,claim,decisions}:{x:FormContext;claim:Row;decisions:Row[]}){
 const {t,lang}=x;
 const f=useForm({id:""});
 const waiting=decisions.filter(a=>a.status==="RECORDED");
 const save=()=>{
  if(!f.check({id:!uuid.test(f.v.id)&&t.required}))return;
  void f.send(x.run,"adjudication-confirm/"+f.v.id,{expectedVersion:Number(claim.version),claimId:claim.id});
 };
 if(!waiting.length)return null;
 return <Form title={t.confirmAdj} onSubmit={save} lang={lang}>
  <FormSection legend={t.adjId}>
   <Field label={t.adjId} lang={lang} required error={f.errors.id}><select value={f.v.id} onChange={f.set("id")}><option value="">{t.choose}</option>
    {waiting.map(a=><option key={a.id} value={a.id}>{decisionLabel(a,x,claim)}</option>)}</select></Field>
  </FormSection>
  <FormError message={f.refusal}/>
  <FormActions primary={t.confirmAdj} icon={<CheckCheck size={18} aria-hidden="true"/>} busy={x.busy}/>
 </Form>;
}

// ---------------------------------------------------------------- M20-S06
export function AppealForm({x,claim,decisions}:{x:FormContext;claim:Row;decisions:Row[]}){
 const {t,lang}=x;
 const rules=useInsuranceList("rules/"+text(claim.payer_id),"",x.stamp);
 const grounds=rules.rows.filter(r=>r.rule_kind==="APPEAL_GROUND"&&r.code_system==="APPEAL"&&!r.retired_at);
 const f=useForm({adjudicationId:"",ground:""});
 const [docs,setDocs]=useState<Line[]>([{...BLANK_DOC}]);
 const save=()=>{
  const evidence=documents(docs);
  if(!f.check({adjudicationId:!uuid.test(f.v.adjudicationId)&&t.required,ground:!f.v.ground&&t.required,evidence:!evidence?.length&&t.badDocuments}))return;
  void f.send(x.run,"appeal/"+claim.id,{expectedVersion:Number(claim.version),adjudicationId:f.v.adjudicationId,groundCode:f.v.ground,evidence},t.confirmAppeal)
   .then(saved=>{if(saved)setDocs([{...BLANK_DOC}]);});
 };
 return <Form title={t.submitAppeal} onSubmit={save} lang={lang}>
  <FormSection legend={t.appealGroup} columns={2}>
   <Field label={t.adjId} lang={lang} required error={f.errors.adjudicationId}><select value={f.v.adjudicationId} onChange={f.set("adjudicationId")}><option value="">{t.choose}</option>
    {decisions.filter(a=>a.status==="CONFIRMED").map(a=><option key={a.id} value={a.id}>{decisionLabel(a,x,claim)}</option>)}</select></Field>
   <Field label={t.appealGround} lang={lang} required error={f.errors.ground} hint={rules.ready&&!grounds.length?t.noGrounds:undefined}>
    <select value={f.v.ground} onChange={f.set("ground")}><option value="">{t.choose}</option>
     {grounds.map(g=><option key={g.id} value={text(g.code)}>{text(g.description)||text(g.code)}</option>)}</select></Field>
  </FormSection>
  {!rules.ready&&<ListNote read={rules} empty={t.noGrounds}/>}
  <Documents x={x} lines={docs} onChange={setDocs} error={f.errors.evidence}/>
  <FormError message={f.refusal}/>
  <FormActions primary={t.submitAppeal} icon={<Send size={18} aria-hidden="true"/>} busy={x.busy}/>
 </Form>;
}

export function SettlementForm({x,claim}:{x:FormContext;claim:Row}){
 const {t,lang}=x;
 const f=useForm({paymentRef:"",amount:""});
 const save=()=>{
  const m=minor(f.v.amount);
  if(!f.check({paymentRef:!f.v.paymentRef.trim()&&t.required,amount:m===null&&t.badAmount}))return;
  void f.send(x.run,"settlement/"+claim.id,{expectedVersion:Number(claim.version),paymentRef:f.v.paymentRef.trim(),amountMinor:m},t.confirmSettle);
 };
 return <Form title={t.settle} onSubmit={save} lang={lang}>
  <p>{t.approvedCol} {x.money(claim.approved_minor,claim.currency)}</p>
  <FormSection legend={t.paymentGroup} columns={2}>
   <Field label={t.payment} lang={lang} required error={f.errors.paymentRef}><input value={f.v.paymentRef} maxLength={160} autoComplete="off" onChange={f.set("paymentRef")}/></Field>
   <Field label={t.amount} lang={lang} required error={f.errors.amount}><input inputMode="numeric" value={f.v.amount} maxLength={15} onChange={f.set("amount")}/></Field>
  </FormSection>
  <FormError message={f.refusal}/>
  <FormActions primary={t.settle} icon={<Banknote size={18} aria-hidden="true"/>} busy={x.busy}/>
 </Form>;
}

export function AppealDecisionForm({x,claim,appeals}:{x:FormContext;claim:Row;appeals:Row[]}){
 const {t,lang}=x;
 const f=useForm({appealId:"",outcome:"",approved:"",decisionRef:"",decisionSha:""});
 const v=f.v;
 const save=()=>{
  const m=minor(v.approved);
  if(!f.check({appealId:!uuid.test(v.appealId)&&t.required,outcome:!v.outcome&&t.required,approved:m===null&&t.badAmount,decisionRef:!v.decisionRef.trim()&&t.required,decisionSha:!hex.test(v.decisionSha)&&t.badSha}))return;
  void f.send(x.run,"appeal-decision/"+v.appealId,{expectedVersion:Number(claim.version),claimId:claim.id,outcome:v.outcome,approvedMinor:m,decisionRef:v.decisionRef.trim(),decisionSha256:v.decisionSha});
 };
 return <Form title={t.recordAppeal} onSubmit={save} lang={lang}>
  <p>{t.total} {x.money(claim.total_minor,claim.currency)} · {t.approvedCol} {x.money(claim.approved_minor,claim.currency)}</p>
  <FormSection legend={t.payerAnswer} columns={2}>
   <Field label={t.appealId} lang={lang} required error={f.errors.appealId}><select value={v.appealId} onChange={f.set("appealId")}><option value="">{t.choose}</option>
    {appeals.filter(a=>a.status==="SUBMITTED").map(a=><option key={a.id} value={a.id}>{text(a.ground_code)}{a.created_at?" · "+x.day(text(a.created_at).slice(0,10)):""}</option>)}</select></Field>
   <Field label={t.appealOutcome} lang={lang} required error={f.errors.outcome}><select value={v.outcome} onChange={f.set("outcome")}><option value="">{t.choose}</option>
    {["OVERTURNED","PARTIAL","UPHELD"].map(k=><option key={k} value={k}>{insuranceCodeLabel(k,lang)}</option>)}</select></Field>
   <Field label={t.approved} lang={lang} required error={f.errors.approved}><input inputMode="numeric" value={v.approved} maxLength={15} onChange={f.set("approved")}/></Field>
   <Field label={t.decisionRef} lang={lang} required error={f.errors.decisionRef}><input value={v.decisionRef} maxLength={160} autoComplete="off" onChange={f.set("decisionRef")}/></Field>
   <div className="field-wide"><Field label={t.decisionSha} lang={lang} required wide hint={t.shaHint} error={f.errors.decisionSha}><input value={v.decisionSha} maxLength={64} spellCheck={false} autoComplete="off" onChange={f.set("decisionSha")}/></Field>
    <button type="button" className={actions.secondary} onClick={()=>void sha256Hex([v.appealId,v.decisionRef.trim(),v.outcome,new Date().toISOString()].join("|")).then(h=>f.put("decisionSha",h))}>{lang==="fr"?"Calculer l'empreinte":"Auto-generate digest"}</button></div>
  </FormSection>
  <FormError message={f.refusal}/>
  <FormActions primary={t.recordAppeal} icon={<Gavel size={18} aria-hidden="true"/>} busy={x.busy}/>
 </Form>;
}
