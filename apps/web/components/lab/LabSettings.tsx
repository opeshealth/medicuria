"use client";
import {useCallback,useEffect,useState} from "react";
import {LAB_REFERENCE_SYSTEM,OfferedLabPicker} from "./OfferedLabPicker";
import type {ReactNode} from "react";
import {Archive,Check,Send,X} from "lucide-react";
import {Field,FormActions,FormError,FormSection,RequiredNote,StateMessage,WorklistTable} from "../dashboards/kit";
import {UnreadList} from "../app-shell/ListRead";
import {stateLabel} from "../../lib/clinical/server-message";
import {labSettingBody,LAB_SETTING_KINDS,type LabSettingKind} from "../../lib/lab/settings";
const I={size:20,"aria-hidden":true} as const;
/**
 * M11 laboratory settings (governed configuration): test catalogue, reference intervals, critical limits, rejection reasons and the critical-result
 * escalation timer. A proposal is used only after a DIFFERENT person activates it (the service refuses the proposer and checks the permissions).
 * Nothing is pre-filled or suggested: every value and its source come from the hospital.
 */
type Row=Record<string,unknown>;
type Locale="en"|"fr";
const text={
 en:{title:"Laboratory settings",intro:"A new value is a proposal. It applies only after a different authorised person activates it. Clinical values come from the hospital's approved source.",
  kind:"Setting group",kinds:{TEST:"Tests",REFERENCE_INTERVAL:"Reference intervals",CRITICAL_LIMIT:"Critical limits",REJECTION_REASON:"Specimen rejection reasons",ESCALATION_TIMER:"Critical result escalation timer"} as Record<LabSettingKind,string>,
  labels:{testCode:"Test code",display:"Name shown to staff",terminologySystem:"Terminology system",terminologyCode:"Terminology code",specimenTypeCode:"Specimen type code",requiredAnalytes:"Required analyte codes, separated by commas",analyteCode:"Analyte code",unit:"Unit",lowerBound:"Lower limit",upperBound:"Upper limit",reasonCode:"Reason code",timerSeconds:"Seconds before escalation",escalateToRoleCode:"Role code to escalate to",sourceRef:"Source of the value (document, committee decision)"} as Record<string,string>,
  propose:"Propose",activate:"Activate",reject:"Reject",retire:"Retire",note:"Reason for rejecting",value:"Value",version:"Version",status:"Status",source:"Source",action:"Action",none:"No version yet.",
  invalid:"Check the values. Each required field and the source must be filled; a limit needs at least one bound.",noteRequired:"Enter the reason for rejecting."},
 fr:{title:"Paramètres du laboratoire",intro:"Une nouvelle valeur est une proposition. Elle s’applique seulement après son activation par une autre personne autorisée. Les valeurs cliniques viennent de la source approuvée de l’hôpital.",
  kind:"Groupe de paramètres",kinds:{TEST:"Examens",REFERENCE_INTERVAL:"Intervalles de référence",CRITICAL_LIMIT:"Limites critiques",REJECTION_REASON:"Motifs de rejet d’échantillon",ESCALATION_TIMER:"Délai d’escalade des résultats critiques"} as Record<LabSettingKind,string>,
  labels:{testCode:"Code de l’examen",display:"Nom affiché au personnel",terminologySystem:"Système terminologique",terminologyCode:"Code terminologique",specimenTypeCode:"Code du type d’échantillon",requiredAnalytes:"Codes des analytes requis, séparés par des virgules",analyteCode:"Code de l’analyte",unit:"Unité",lowerBound:"Limite inférieure",upperBound:"Limite supérieure",reasonCode:"Code du motif",timerSeconds:"Secondes avant escalade",escalateToRoleCode:"Code du rôle destinataire de l’escalade",sourceRef:"Source de la valeur (document, décision du comité)"} as Record<string,string>,
  propose:"Proposer",activate:"Activer",reject:"Rejeter",retire:"Retirer",note:"Motif du rejet",value:"Valeur",version:"Version",status:"État",source:"Source",action:"Action",none:"Aucune version pour l’instant.",
  invalid:"Vérifiez les valeurs. Chaque champ requis et la source doivent être remplis ; une limite exige au moins une borne.",noteRequired:"Saisissez le motif du rejet."},
};
const FIELDS:Record<LabSettingKind,string[]>={
 TEST:["testCode","display","terminologySystem","terminologyCode","specimenTypeCode","requiredAnalytes"],
 REFERENCE_INTERVAL:["testCode","analyteCode","unit","lowerBound","upperBound"],
 CRITICAL_LIMIT:["testCode","analyteCode","unit","lowerBound","upperBound"],
 REJECTION_REASON:["reasonCode","display"],
 ESCALATION_TIMER:["timerSeconds","escalateToRoleCode"],
};
const s=(v:unknown)=>v==null?"":String(v);
export function LabSettings({lang,get,post,busy}:{lang:Locale;get:<X,>(route:string)=>Promise<X|null>;post:(route:string,body:Record<string,unknown>)=>Promise<boolean>;busy:boolean}){
 const t=text[lang];
 const [open,setOpen]=useState(false);
 const [kind,setKind]=useState<LabSettingKind>("TEST"),[rows,setRows]=useState<Row[]|null>(null);
 const [f,setF]=useState<Record<string,string>>({}),[note,setNote]=useState(""),[error,setError]=useState("");
 const load=useCallback(async()=>{setRows(null);const r=await get<{versions:Row[]}>("config/"+kind);setRows(r&&Array.isArray(r.versions)?r.versions:null);},[get,kind]);
 useEffect(()=>{if(open)void load();},[load,open]);
 const propose=()=>{
  const body=labSettingBody(kind,f);
  if(!body){setError(t.invalid);return;}
  setError("");
  void post("config/"+kind,body).then(ok=>{if(ok){setF({});void load();}});
 };
 const review=(id:string,decision:"ACTIVATE"|"REJECT")=>{
  if(decision==="REJECT"&&!note.trim()){setError(t.noteRequired);return;}
  setError("");
  void post("config/versions/"+id+"/review",{decision,...(decision==="REJECT"?{note:note.trim()}:{})}).then(ok=>{if(ok)void load();});
 };
 const value=(r:Row):string=>[s(r.display),s(r.testCode),s(r.analyteCode),Array.isArray(r.requiredAnalytes)?r.requiredAnalytes.join(", "):"",s(r.specimenTypeCode),
  r.lowerBound!=null||r.upperBound!=null?s(r.lowerBound??"…")+" – "+s(r.upperBound??"…"):"",s(r.unit),s(r.reasonCode),r.timerSeconds!=null?s(r.timerSeconds)+" s":"",s(r.escalateToRoleCode)].filter(Boolean).join(" · ");
 const actionsFor=(r:Row):ReactNode=>r.status==="PROPOSED"?<><button type="button" disabled={busy} onClick={()=>review(s(r.configId),"ACTIVATE")}><Check {...I}/>{t.activate}</button><button type="button" disabled={busy} onClick={()=>review(s(r.configId),"REJECT")}><X {...I}/>{t.reject}</button></>
  :r.status==="ACTIVE"?<button type="button" disabled={busy} onClick={()=>void post("config/versions/"+s(r.configId)+"/retire",{}).then(ok=>{if(ok)void load();})}><Archive {...I}/>{t.retire}</button>:null;
 return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>{t.title}</summary>
  {open&&<><p>{t.intro}</p>
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();propose();}}>
    <RequiredNote lang={lang}/>
    <FormSection legend={t.kinds[kind]} columns={2}>
     <Field lang={lang} label={t.kind}><select id="m11set-kind" value={kind} onChange={e=>{setKind(e.target.value as LabSettingKind);setF({});setError("");}}>{LAB_SETTING_KINDS.map(k=><option key={k} value={k}>{t.kinds[k]}</option>)}</select></Field>
     {kind==="TEST"&&<OfferedLabPicker lang={lang} value={f.terminologySystem===LAB_REFERENCE_SYSTEM?f.terminologyCode??"":""} onPick={(x,display)=>setF(v=>({...v,testCode:x.refCode,display,terminologySystem:LAB_REFERENCE_SYSTEM,terminologyCode:x.refCode,sourceRef:"Cameroon national laboratory reference CM-2026-12-06 ("+x.refCode+")"}))}/>}
     {[...FIELDS[kind],"sourceRef"].map(k=><Field key={k} lang={lang} label={t.labels[k]} required={k!=="lowerBound"&&k!=="upperBound"}><input id={"m11set-"+k} type={k==="timerSeconds"?"number":"text"} min={k==="timerSeconds"?1:undefined} step={k==="timerSeconds"?1:undefined} inputMode={k==="lowerBound"||k==="upperBound"?"decimal":k==="timerSeconds"?"numeric":undefined} value={f[k]??""} autoComplete="off" spellCheck={false} onChange={e=>setF(x=>({...x,[k]:e.target.value}))}/></Field>)}
    </FormSection>
    <FormError message={error}/>
    <FormActions primary={t.propose} icon={<Send {...I}/>} busy={busy}/>
   </form>
   {!rows?<UnreadList/>:!rows.length?<StateMessage kind="empty" message={t.none}/>:<>
    {rows.some(r=>r.status==="PROPOSED")&&<div className="form-stack"><Field lang={lang} label={t.note}><input id="m11set-note" value={note} maxLength={300} onChange={e=>setNote(e.target.value)}/></Field></div>}
    <WorklistTable caption={t.kinds[kind]} rows={rows} rowKey={r=>s(r.configId)} columns={[
     {key:"value",label:t.value,render:value},{key:"version",label:t.version,render:(r:Row)=>s(r.version)},{key:"source",label:t.source,render:(r:Row)=>s(r.sourceRef)},
     {key:"status",label:t.status,render:(r:Row)=>stateLabel(r.status,lang)},{key:"action",label:t.action,render:actionsFor}]}/></>}
  </>}
 </details>;
}
