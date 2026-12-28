"use client";
/**
 * The drawn form of 19-health-programmes (docs/drawings/19-health-programmes.html: #veil #box .cx-form): title and Close, an optional line of help, the fields in the
 * drawn order and words, one error line, one wide submit button. A form whose step has no service yet shows the drawn fields, says why in one line and cannot be sent.
 */
import {DateInput} from "../../ui/DateInput";
import {useEffect,useId,useRef,useState,type FormEvent} from "react";
import {Check,X} from "lucide-react";
import type {Field} from "../../../lib/programmes/drawn/spec.generated.ts";
import {L2,checkForm,fieldLabel,type Lang} from "../../../lib/programmes/drawn/logic.ts";
import {W} from "../../../lib/programmes/drawn/words";
import {isPatientField,type OrderKind} from "../../../lib/programmes/drawn/hospital-orders.ts";
import {PatientCombobox} from "../../shared-pickers/pickers";
import {HospitalOrder} from "./HospitalOrder";
import {CasePicker} from "./CasePicker";
import {ChildVaccineCard} from "./ChildVaccineCard";
import type {ChildVaccines} from "../../../lib/maternity/client";
import {caseFills,isCaseField,type CaseChoice} from "../../../lib/programmes/drawn/cases.ts";
import css from "./drawn.module.css";

export type FormSpec={
 title:string;intro?:string;fields:Field[];confirm?:boolean;reason?:boolean;reasonLabel?:string;file?:boolean;submit:string;
 /** One line saying why the form cannot be sent; null when a service takes it. */
 notConnected:string|null;
 values?:Record<string,string>;
 /** The hospital's own order that the line keeps: asked with the patient, whose name is already known when `patient` is given. */
 order?:{kind:OrderKind;patient?:string};
 /** The page whose "Case" is chosen here, and the case or person the form was opened for. */
 cases?:{screen:string;asked:string};
 /** The malaria vaccine: the doses on the child's own record are shown as soon as the child is chosen. */
 childCard?:(card:ChildVaccines|null)=>void;
 send:(vals:Record<string,string>)=>Promise<string|null>;
};

/** The form of a programme step in the side panel. It checks the fields first and stays open with the reason when the service refuses. */
export function FormDrawer({spec,lang,onClose}:{spec:FormSpec;lang:Lang;onClose:()=>void}){
 const w=W[lang],id=useId(),box=useRef<HTMLDivElement>(null);
 const [vals,setVals]=useState<Record<string,string>>(spec.values??{});
 /** The patient the chosen case names. A patient chosen by hand stays in view, so that a wrong choice can be changed. */
 const [ofCase,setOfCase]=useState("");
 const [err,setErr]=useState(""),[busy,setBusy]=useState(false);
 useEffect(()=>{
  const back=document.activeElement as HTMLElement|null;
  box.current?.querySelector<HTMLElement>("input,select,textarea,button.b")?.focus();
  const key=(e:KeyboardEvent)=>{
   if(e.key==="Escape"){e.stopPropagation();onClose();return;}
   if(e.key!=="Tab"||!box.current)return;
   const f=[...box.current.querySelectorAll<HTMLElement>("input,select,textarea,button:not(:disabled)")].filter(x=>x.offsetParent!==null);
   if(!f.length)return;
   const first=f[0],last=f[f.length-1];
   if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
   else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
  };
  document.addEventListener("keydown",key,true);
  return()=>{document.removeEventListener("keydown",key,true);back?.focus?.();};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 const set=(k:string,v:string)=>setVals(x=>({...x,[k]:v}));
 const submit=async(e:FormEvent)=>{
  e.preventDefault();
  if(spec.notConnected||busy)return;
  const fail=checkForm(spec.fields,vals,lang,{fill:w.fill,zero:w.zero,tick:w.tick,date:w.date},{confirm:spec.confirm,reason:spec.reason});
  if(fail){setErr(fail);return;}
  if(spec.file&&!vals.file){setErr(w.chooseFile);return;}
  setBusy(true);setErr("");
  const out=await spec.send(vals);
  setBusy(false);
  if(out)setErr(out);else onClose();
 };
 const star=(f:Field)=>f.req?" *":"";
 const chosen=spec.order?spec.order.patient??vals[spec.fields.find(isPatientField)?.k??"patientRef"]??"":"";
 // Another patient has other orders.
 const setPatient=(k:string,v:string)=>setVals(x=>({...x,[k]:v,ownerRef:""}));
 // The chosen case also names its patient, so the patient is not asked a second time.
 const setCase=(k:string,c:CaseChoice|null)=>{setOfCase(c?.patient??"");setVals(x=>({...x,[k]:c?.value??"",...(spec.order&&c&&c.patient!==x.patientRef?{patientRef:c.patient,ownerRef:""}:{}),...(c&&spec.cases?caseFills(spec.cases.screen,c):{})}));};
 const control=(f:Field)=>{
  const name=id+f.k,v=vals[f.k]??"";
  if(f.type==="select")return <select id={name} name={f.k} value={v} required={f.req} aria-required={f.req} onChange={e=>set(f.k,e.target.value)}><option value="">—</option>{f.opts.map(o=><option key={o} value={o}>{L2(o,lang)}</option>)}</select>;
  if(f.type==="area")return <textarea id={name} name={f.k} rows={3} value={v} aria-required={f.req} onChange={e=>set(f.k,e.target.value)}/>;
  return <DateInput id={name} name={f.k} type={f.type==="number"?"number":f.type==="date"?"date":"text"} min={f.type==="number"?0:undefined} inputMode={f.type==="number"?"decimal":undefined} value={v} aria-required={f.req} onChange={e=>set(f.k,e.target.value)}/>;
 };
 return <div id="veil" style={{display:"block",zIndex:"var(--layer-modal)"/* above the bar at the top, which hid the title and Close */}} onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
  <div id="box" className="page cx" role="dialog" aria-modal="true" aria-labelledby={id+"t"} ref={box}>
   <form className="cx-form" noValidate onSubmit={submit}>
    <div className="ch"><h2 id={id+"t"}>{spec.title}</h2>
     <button type="button" className="button-secondary b" onClick={onClose}><X aria-hidden="true"/><span>{w.close}</span></button></div>
    {spec.intro&&<p className="fnote">{spec.intro}</p>}
    {spec.notConnected&&<p className={css.nc} role="status">{w.notConnectedLine}{spec.notConnected}</p>}
    {spec.order&&!spec.order.patient&&!spec.fields.some(isPatientField)&&!(ofCase&&vals.patientRef===ofCase)&&<PatientCombobox id={id+"patient"} value={vals.patientRef??""} onChange={v=>setPatient("patientRef",v)} lang={lang}/>}
    {spec.fields.map(f=>isPatientField(f)
     ?<PatientCombobox key={f.k} id={id+f.k} value={vals[f.k]??""} onChange={v=>setPatient(f.k,v)} lang={lang}/>
     :spec.cases&&isCaseField(f)
     ?<CasePicker key={f.k} id={id+f.k} name={f.k} label={fieldLabel(f,lang)} screen={spec.cases.screen} asked={spec.cases.asked} value={vals[f.k]??""} onPick={c=>setCase(f.k,c)} onType={v=>set(f.k,v)} lang={lang}/>
     :f.type==="check"
     ?<label key={f.k} className="chk"><input type="checkbox" name={f.k} checked={vals[f.k]==="true"} onChange={e=>set(f.k,String(e.target.checked))}/> {fieldLabel(f,lang)}</label>
     :<label key={f.k} htmlFor={id+f.k}><span>{fieldLabel(f,lang)}{star(f)}</span>{control(f)}</label>)}
    {spec.order&&chosen&&<HospitalOrder key={chosen} kind={spec.order.kind} patient={chosen} value={vals.ownerRef??""} onChange={v=>set("ownerRef",v)} lang={lang}/>}
    {spec.childCard&&vals.f0&&<ChildVaccineCard key={vals.f0} patient={vals.f0} dose={vals.f1??""} day={vals.f3??""} onRead={spec.childCard} lang={lang}/>}
    {spec.file&&<label htmlFor={id+"file"}><span>{w.file} *</span><input id={id+"file"} type="file" name="file" aria-required="true" onChange={e=>set("file",e.target.files?.[0]?.name??"")}/></label>}
    {spec.reason&&<label htmlFor={id+"why"}><span>{spec.reasonLabel??w.reasonNote} *</span><textarea id={id+"why"} name="why" rows={3} aria-required="true" value={vals.why??""} onChange={e=>set("why",e.target.value)}/></label>}
    {spec.confirm&&<label className="chk"><input type="checkbox" name="ok" checked={vals.ok==="true"} onChange={e=>set("ok",String(e.target.checked))}/> {w.checked}</label>}
    <p id="ferr" role="alert">{err}</p>
    <button type="submit" className="button-primary b wide" disabled={!!spec.notConnected||busy} aria-disabled={!!spec.notConnected||busy}><Check aria-hidden="true"/><span>{spec.submit}</span></button>
   </form>
  </div>
 </div>;
}

