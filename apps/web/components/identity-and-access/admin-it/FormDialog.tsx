"use client";
/** Form dialog of the drawn administration registers (15-administration-it.html), opened by Register.tsx. A form with no service behind it can be read
 * but not sent, and says why. */
import {useId,useState,type FormEvent} from "react";
import {Btn,Dialog,Field,Ico,type FormValues} from "./ui";
import css from "./admin-it.module.css";
import {TEXT} from "../../../lib/identity-and-access/admin-it/text";
import {bi,checkForm,fieldLabel,type Lang,type Row} from "../../../lib/identity-and-access/admin-it/model";
import type {Bi,FieldDef} from "../../../lib/identity-and-access/admin-it/spec-types";
import type {Ctx,Wire} from "../../../lib/identity-and-access/admin-it/bindings";
import {refusal} from "../AccessFrame";
import {showTime} from "../../../lib/facility-profile";

/** What a form needs: the drawn fields, the box for a reason, the confirmation, and what sending it does (nothing, when it is not connected). */
export type FormSpec={
 title:string;submit:string;intro?:string;fields:FieldDef[];reason?:boolean;reasonLabel?:string;confirm?:Bi;subject?:string;
 wire:Wire|null;row?:Row;why:string;create?:(values:FormValues,ctx:Ctx)=>Promise<{ok:true;text?:string}|{ok:false;code:string}>;
};
const MESSAGE:Record<string,{en:string;fr:string}>={
 reason:{en:"Give a reason of at least 5 characters.",fr:"Donnez un motif d’au moins 5 caractères."},
 at:{en:"The service withdraws access at once: choose today, or leave the date for a later change.",fr:"Le service retire l’accès tout de suite : choisissez aujourd’hui."}
};

export function FormDialog({spec,lang,ctx,onClose,onDone}:{spec:FormSpec;lang:Lang;ctx:Ctx;onClose:()=>void;onDone:(message:string)=>void}){
 const t=TEXT[lang];
 const [values,setValues]=useState<FormValues>({});
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const [shown,setShown]=useState<{label:string;value:string;note:string}|null>(null);
 const uid=useId(),errId=uid+"e",ncId=uid+"n";
 const wire=spec.wire;
 const fields=[...spec.fields,...(wire?.add??[])];
 const connected=Boolean(spec.row?wire:spec.create);
 const set=(k:string)=>(v:string|boolean|File|null)=>setValues(p=>({...p,[k]:v}));
 const reasonRequired=Boolean(spec.reason)&&!wire?.noReason;
 const submit=async(e:FormEvent)=>{
  e.preventDefault();
  if(!connected||busy)return;
  const miss=checkForm(fields,values,{reason:reasonRequired,confirm:Boolean(spec.confirm)});
  if(miss){
   const f=fields.find(x=>x.k===miss.field);
   const label=miss.field==="why"?(spec.reasonLabel??t.reasonOrNote):miss.field==="ok"?"":f?fieldLabel(f,lang):miss.field;
   setError(miss.why==="confirm"?t.tickConfirm:(miss.why==="number"?t.fillNumber:miss.why==="date"?t.fillDate:miss.why==="time"?t.fillTime:t.fillIn)+label);
   return;
  }
  const bad=wire?.check?.(values,ctx);
  if(bad){setError(MESSAGE[bad]?MESSAGE[bad][lang]:t.fillIn+bad);return;}
  setBusy(true);setError("");
  try{
   const r=spec.row&&wire?await wire.run(spec.row,values,ctx):spec.create?await spec.create(values,ctx):{ok:false as const,code:"not_connected"};
   // "nothing_changed" is this screen's own refusal (a correction with no changed field), said in the drawing's words.
   if(!r.ok){setError(r.code==="nothing_changed"?(lang==="fr"?"Aucun changement.":"Nothing was changed."):refusal(lang,r.code));return;}
   if("shown" in r&&r.shown){setShown(r.shown);return;}
   if("text" in r&&r.text){onDone(r.text);return;}
   onDone(t.saved);
  }finally{setBusy(false);}
 };
 return <Dialog title={spec.title} onClose={shown?()=>onDone(t.saved):onClose} closeLabel={t.close}>
  {shown?<div className="cx-form" role="status">
   <p><b>{shown.label}</b></p>
   <p>{t.codeOnce} <b>{shown.note?showTime(shown.note):""}</b>.</p>
   <p className={css.codeBox}>{shown.value}</p>
   <p className="fnote">{t.codeNote}</p>
   <Btn label={t.close} icon="check" primary onClick={()=>onDone(t.saved)}/>
  </div>:<form className="cx-form" noValidate onSubmit={submit} aria-label={spec.title}>
   {spec.subject&&<p><b>{spec.subject}</b></p>}
   {spec.intro&&<p className="fnote">{spec.intro}</p>}
   {fields.map(f=><Field key={f.k} f={f} lang={lang} value={values[f.k]} onChange={set(f.k)}/>)}
   {reasonRequired?<label><span>{spec.reasonLabel??t.reasonOrNote} *</span>
    <textarea name="why" rows={3} aria-required="true" value={typeof values.why==="string"?values.why:""} onChange={e=>set("why")(e.target.value)}/></label>:null}
   {spec.confirm&&<label className="chk"><input type="checkbox" name="ok" checked={values.ok===true} onChange={e=>set("ok")(e.target.checked)}/> {bi(spec.confirm,lang)}</label>}
   {spec.reason&&wire?.noReason&&<p className="fnote">{lang==="fr"?"Le service n’enregistre pas de motif pour cette étape.":"The service records no reason for this step."}</p>}
   <p id={errId} role="alert" style={{color:"var(--danger,#B42318)",fontWeight:600,margin:"6px 0"}}>{error}</p>
   {!connected&&<div id={ncId} className={css.ncForm} role="note"><b>{t.notConnected}</b>{spec.create||!spec.row?t.notConnectedCreate:t.notConnectedStep}<br/>{t.notConnectedWhy}{spec.why}</div>}
   <button type="submit" className="button-primary b wide" disabled={!connected||busy} aria-describedby={!connected?ncId:undefined}><Ico name="check"/><span>{busy?t.sending:spec.submit}</span></button>
  </form>}
 </Dialog>;
}
