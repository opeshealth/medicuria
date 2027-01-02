"use client";
/**
 * The hospitals patients are referred to. HospitalField is the choice in a referral: one hospital of the list, or another one written by name (it joins the
 * list at once, so a referral never waits for the administrator). ReceivingHospitals is the administrator's list in the referral settings: add, correct, hide.
 * Entries are never deleted, because old referrals keep the name.
 */
import {useCallback,useRef,useState} from "react";
import {PhoneInput} from "../ui/PhoneInput";
import {PrintShownButton} from "../drawn-support/PrintShownButton";
import {Building2,Check,Pencil,Plus,X} from "lucide-react";
import {api,uuid} from "../../lib/referrals/client";
import {hospitalBody,hospitalName,parseHospitals,type Hospital,type HospitalForm} from "../../lib/referrals/hospitals.mjs";
import {refusedMessage} from "../../lib/clinical/server-message";
import {uuidV4} from "../../lib/uuid";
import {useJsonRead} from "../dashboards/doctor/DrawnMore";
import styles from "./referral-workspace.module.css";

type Lang="en"|"fr";
const T={
 en:{choose:"Choose…",hospital:"Hospital",other:"Another hospital",name:"Name of the hospital",town:"Town",phone:"Telephone",add:"Add this hospital",save:"Save",cancel:"Cancel",edit:"Correct",shown:"Offered in the list",on:"This hospital uses Medicuria and answers here itself",onHint:"Leave empty for any other hospital: it receives nothing by itself, and the doctor writes its reply.",
  title:"Hospitals patients are referred to",none:"No hospital yet. Add the hospitals you refer patients to.",unread:"The list of hospitals could not be read. Write the hospital by name.",check:"Write the name of the hospital; the telephone number holds figures only.",
  retry:"The answer did not arrive. Press the button again: nothing is recorded twice.",failed:"Not saved: ",saved:"Saved.",hidden:"Not offered",action:"Action",own:"Medicuria identifier (only if that hospital uses Medicuria too)",badOwn:"This is not a Medicuria identifier. Leave it empty if you do not have one."},
 fr:{choose:"Choisir…",hospital:"Hôpital",other:"Un autre hôpital",name:"Nom de l’hôpital",town:"Ville",phone:"Téléphone",add:"Ajouter cet hôpital",save:"Enregistrer",cancel:"Annuler",edit:"Corriger",shown:"Proposé dans la liste",on:"Cet hôpital utilise Medicuria et répond ici lui-même",onHint:"Laissez vide pour tout autre hôpital : il ne reçoit rien de lui-même et le médecin écrit sa réponse.",
  title:"Hôpitaux où les patients sont orientés",none:"Aucun hôpital pour l’instant. Ajoutez les hôpitaux où vous orientez des patients.",unread:"La liste des hôpitaux n’a pas pu être lue. Écrivez l’hôpital par son nom.",check:"Écrivez le nom de l’hôpital ; le numéro de téléphone ne contient que des chiffres.",
  retry:"La réponse n’est pas arrivée. Appuyez de nouveau : rien n’est enregistré deux fois.",failed:"Non enregistré : ",saved:"Enregistré.",hidden:"Non proposé",action:"Action",own:"Identifiant Medicuria (seulement si cet hôpital utilise aussi Medicuria)",badOwn:"Ce n’est pas un identifiant Medicuria. Laissez vide si vous n’en avez pas."},
} as const;
const URL_LIST="/api/referrals/proxy/hospitals",EMPTY:HospitalForm={name:"",town:"",phone:""};
/** Every entry, hidden ones too: an old referral still shows its hospital's name. */
export const useHospitals=(again=0)=>useJsonRead<Hospital[]>(URL_LIST,parseHospitals,again);

/** Saves one entry. The same words pressed again after a lost answer use the same key, so the service records them once. */
function useSaveHospital(lang:Lang,onSaved:(h:Hospital)=>void){
 const t=T[lang],[busy,setBusy]=useState(false),[error,setError]=useState(""),kept=useRef<{of:string;key:string}|null>(null),sending=useRef(false);
 const save=useCallback(async(route:string,body:object)=>{
  if(sending.current)return;
  sending.current=true;setBusy(true);setError("");
  try{
   const page=await api<unknown>("GET","page",{query:{limit:1}}),scope=page.ok?page.commandScope??"":"",of=route+JSON.stringify(body);
   if(kept.current?.of!==of)kept.current={of,key:uuidV4()};
   const r=await api<unknown>("POST",route,{body,command:{key:kept.current.key,scope}});
   if(!r.ok){setError(r.status===0||r.status>=500?t.retry:refusedMessage(t.failed,r.error,lang));if(r.status>=400&&r.status<500&&r.status!==401)kept.current=null;return;}
   kept.current=null;
   const saved=parseHospitals([r.data])?.[0];
   if(saved)onSaved(saved);else setError(t.retry);
  }finally{sending.current=false;setBusy(false);}
 },[lang,onSaved,t]);
 return {busy,error,setError,save};
}
function HospitalInputs({form,setForm,lang,id}:{form:HospitalForm;setForm:(f:HospitalForm)=>void;lang:Lang;id:string}){
 const t=T[lang];
 return <>
  <label className="field" htmlFor={id+"-name"}><span>{t.name} *</span><input id={id+"-name"} value={form.name} maxLength={160} autoComplete="off" onChange={e=>setForm({...form,name:e.target.value})}/></label>
  <label className="field" htmlFor={id+"-town"}><span>{t.town}</span><input id={id+"-town"} value={form.town} maxLength={80} autoComplete="off" onChange={e=>setForm({...form,town:e.target.value})}/></label>
  <label className="field" htmlFor={id+"-phone"}><span>{t.phone}</span><PhoneInput id={id+"-phone"} value={form.phone} maxLength={40} onValueChange={phone=>setForm({...form,phone})}/></label>
 </>;
}
/** The receiving hospital of one referral. onChange gives its identifier and its name; known: the identifiers earlier referrals used. */
export function HospitalField({id,label,lang,value,onChange,known=[],error:shownError}:{known?:string[];id:string;label:string;lang:Lang;value:string;onChange:(id:string,name:string)=>void;error?:string}){
 const t=T[lang],[tick,setTick]=useState(0),[adding,setAdding]=useState(false),[form,setForm]=useState(EMPTY),read=useHospitals(tick);
 const {busy,error,setError,save}=useSaveHospital(lang,h=>{setAdding(false);setForm(EMPTY);setTick(n=>n+1);onChange(h.id,hospitalName(h));});
 const named=read.data??[],
  // A hospital already used in a referral but not yet named stays choosable by its identifier, as before.
  list=[...named.filter(h=>h.active||h.id===value),...known.filter(k=>!named.some(h=>h.id===k)).map(k=>({id:k,name:k,town:"",phone:""}))],write=adding||(read.phase!=="reading"&&list.length===0);
 const add=()=>{const body=hospitalBody(form);if(!body){setError(t.check);return;}void save("hospital-add",body);};
 return <div className="field">
  {list.length>0&&<><label htmlFor={id}>{label}</label>
   <select id={id} value={value} aria-invalid={shownError?true:undefined} aria-describedby={shownError?id+"-said":undefined} onChange={e=>{const h=list.find(x=>x.id===e.target.value);onChange(h?.id??"",h?hospitalName(h):"");}}>
    <option value="">{t.choose}</option>{list.map(h=><option key={h.id} value={h.id}>{hospitalName(h)+(h.phone?" · "+h.phone:"")}</option>)}</select></>}
  {shownError&&<span id={id+"-said"} className="field-error" role="alert">{shownError}</span>}
  {!write&&read.phase!=="reading"&&<button type="button" className="button-secondary" onClick={()=>setAdding(true)}><Plus aria-hidden="true"/>{t.other}</button>}
  {write&&<fieldset disabled={busy}><legend>{list.length>0?t.other:label}</legend>
   {read.phase!=="ready"&&<p className="field-hint" role="status">{t.unread}</p>}
   <HospitalInputs form={form} setForm={setForm} lang={lang} id={id+"-new"}/>
   {error&&<p className="field-error" role="alert">{error}</p>}
   <div className="form-actions"><button type="button" className="button-secondary" onClick={add}><Check aria-hidden="true"/>{t.add}</button>
    {list.length>0&&<button type="button" className="button-quiet" onClick={()=>{setAdding(false);setError("");}}><X aria-hidden="true"/>{t.cancel}</button>}</div>
  </fieldset>}
 </div>;
}
/** The administrator's list. */
export function ReceivingHospitals({lang}:{lang:Lang}){
 const t=T[lang],[tick,setTick]=useState(0),read=useHospitals(tick),[open,setOpen]=useState<Hospital|"new"|null>(null),[form,setForm]=useState(EMPTY),[active,setActive]=useState(true),[onMed,setOnMed]=useState(false),[done,setDone]=useState(false),[own,setOwn]=useState("");
 const {busy,error,setError,save}=useSaveHospital(lang,()=>{setOpen(null);setDone(true);setTick(n=>n+1);});
 const start=(h:Hospital|"new")=>{setOpen(h);setOwn("");setDone(false);setError("");setForm(h==="new"?EMPTY:{name:h.name,town:h.town,phone:h.phone});setActive(h==="new"||h.active);setOnMed(h!=="new"&&h.onMedicuria);};
 const send=()=>{
  const body=hospitalBody(form);if(!body||!open){setError(t.check);return;}
  const ownId=own.trim().toLowerCase();
  if(open==="new"&&ownId&&!uuid.test(ownId)){setError(t.badOwn);return;}
  void (open==="new"?save("hospital-add",ownId?{...body,hospitalId:ownId}:body):save("hospital-change/"+open.id,{...body,active,onMedicuria:onMed,expectedVersion:open.version}));
 };
 return <section className={"cx-card su-panel "+(styles.wide??"")} aria-label={t.title}><header><h2><Building2 aria-hidden="true" size={16}/> {t.title}</h2></header>
  {/* The action of the card, and the form it opens, stand above the list, never under it. */}
  {open?<fieldset disabled={busy}><legend>{open==="new"?t.other:hospitalName(open)}</legend><HospitalInputs form={form} setForm={setForm} lang={lang} id="receiving-hospital"/>
   {open==="new"&&<label className="field" htmlFor="receiving-hospital-own"><span>{t.own}</span><input id="receiving-hospital-own" value={own} spellCheck={false} autoComplete="off" onChange={e=>setOwn(e.target.value)}/></label>}
   {open!=="new"&&<label><input type="checkbox" checked={active} onChange={e=>setActive(e.target.checked)}/> {t.shown}</label>}
   {open!=="new"&&<><label><input type="checkbox" checked={onMed} onChange={e=>setOnMed(e.target.checked)}/> {t.on}</label><p className="field-hint">{t.onHint}</p></>}
   {error&&<p className="field-error" role="alert">{error}</p>}
   <div className="form-actions"><button type="button" className="button-primary" onClick={send}><Check aria-hidden="true"/>{t.save}</button><button type="button" className="button-secondary" onClick={()=>setOpen(null)}><X aria-hidden="true"/>{t.cancel}</button></div>
  </fieldset>:<div className="button-row"><button type="button" className="button-secondary" onClick={()=>start("new")}><Plus aria-hidden="true"/>{t.other}</button><PrintShownButton lang={lang} title={t.title} scope="section"/></div>}
  {read.phase==="ready"&&(read.data!.length===0?<p className="note">{t.none}</p>:<div className="list-rows-wrap"><table className="list-rows">
   <thead><tr><th scope="col">{t.hospital}</th><th scope="col">{t.town}</th><th scope="col">{t.phone}</th><th scope="col">{t.shown}</th><th scope="col">{t.action}</th></tr></thead>
   <tbody>{read.data!.map(h=><tr key={h.id}><td data-primary="" data-label={t.hospital}>{h.name}</td><td data-label={t.town}>{h.town||"—"}</td><td data-label={t.phone} className="tabular">{h.phone||"—"}</td>
    <td data-label={t.shown}>{h.active?t.shown:t.hidden}</td><td data-action=""><button type="button" className="button-secondary" onClick={()=>start(h)}><Pencil aria-hidden="true"/>{t.edit}</button></td></tr>)}</tbody></table></div>)}
  {read.phase!=="ready"&&read.phase!=="reading"&&<p className="note" role="alert">{t.unread}</p>}
  {done&&<p className="note" role="status">{t.saved}</p>}
 </section>;
}
