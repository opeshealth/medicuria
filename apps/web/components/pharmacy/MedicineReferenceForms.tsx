"use client";
/**
 * Hospital medicine reference and relations, the forms (drawn Drug detail): propose a reference or a relation (interaction, substitute),
 * approve or reject a waiting proposal, retire an approved entry. Contract: contracts/openapi/medicuria-m13-pharmacy-medicine-reference-v1.yaml.
 * The server decides everything: who may propose (pharmacy.config.propose) or decide (pharmacy.config.review), that the decider is a
 * different person, and the shapes. Each command keeps one Idempotency-Key per intent, so a retry after a lost reply makes no duplicate.
 */
import {askClearNumber} from "../../lib/clear-number";
import {useRef,useState} from "react";
import {Archive,CheckCheck,Plus,X as XIcon} from "lucide-react";
import {bff} from "../../lib/clinical-bff";
import {serverMessage} from "../../lib/clinical/server-message";
import {uuidV4} from "../../lib/uuid";
import {css} from "./drawn/dw-classes";

type Lang="en"|"fr";type Row=Record<string,unknown>;
const s=(v:unknown)=>v===null||v===undefined?"":String(v);
const list=(v:unknown):Row[]=>Array.isArray(v)?v.filter(r=>r&&typeof r==="object") as Row[]:[];
const CODE=/^[A-Z0-9_.-]{1,80}$/,UUIDV=/^[0-9a-f-]{36}$/i;

/**
 * Proposes and decides the reference facts of a medicine and its relations to others (interaction, substitute). What is retired stays in the history.
 */
export function MedicineReferenceForms({lang,productCode,data,names,choices,onDone}:{lang:Lang;productCode:string;data:Row|null;names:(code:unknown)=>string;choices:{code:string;name:string}[];onDone:()=>void}){
 const say=(en:string,fr:string)=>lang==="fr"?fr:en;
 const intents=useRef<Record<string,string>>({});
 const [err,setErr]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const [open,setOpen]=useState<""|"ref"|"rel">("");
 const [brands,setBrands]=useState(""),[strength,setStrength]=useState(""),[dose,setDose]=useState(""),[caution,setCaution]=useState(""),[reorder,setReorder]=useState(""),[source,setSource]=useState("");
 const [kind,setKind]=useState("INTERACTION"),[other,setOther]=useState(""),[severity,setSeverity]=useState(""),[action,setAction]=useState(""),[advice,setAdvice]=useState(""),[relSource,setRelSource]=useState("");
 const [why,setWhy]=useState("");
 const post=async(route:string,body:Record<string,unknown>,done:string)=>{
  const intent=route+" "+JSON.stringify(body);const key=intents.current[intent]??(intents.current[intent]=uuidV4());
  setBusy(true);setErr("");setNotice("");
  const r=await bff<Row>("pharmacy","POST",route,{body,idempotencyKey:key});setBusy(false);
  if(r.ok||(r.status!==0&&r.status!==502&&r.status!==503&&r.status!==504))delete intents.current[intent];
  if(!r.ok){setErr(serverMessage(r.error,lang));return false;}
  setNotice(done);setOpen("");setWhy("");onDone();return true;
 };
 if(!CODE.test(productCode))return null;
 const ref=data?.reference&&typeof data.reference==="object"?data.reference as Row:null;
 const pending=data?.pending&&typeof data.pending==="object"?data.pending as Row:null;
 const relations=[...list(data?.pairs),...list(data?.substitutes)];
 const decide=(what:"reference"|"relations",id:string,approve:boolean)=>{
  if(!UUIDV.test(id))return;
  if(!approve&&why.trim().length<3)return setErr(say("Write why it is rejected.","Écrivez pourquoi c’est rejeté."));
  void post("medicine-"+what+"/"+id.toLowerCase()+"/decision",{approve,note:why.trim()||null},approve?say("Approved","Approuvé"):say("Rejected","Rejeté"));
 };
 const retire=(what:"reference"|"relations",id:string)=>{
  if(!UUIDV.test(id))return;
  if(why.trim().length<3)return setErr(say("Write why it is retired.","Écrivez pourquoi c’est retiré."));
  void post("medicine-"+what+"/"+id.toLowerCase()+"/retire",{reason:why.trim()},say("Retired","Retiré"));
 };
 const btn=(icon:typeof Plus,label:string,onClick:()=>void,primary=false)=>{const I=icon;return <button type="button" className={css.b+(primary?" "+css.p:"")} disabled={busy} onClick={onClick}><I aria-hidden="true"/><span>{label}</span></button>;};
 const field=(label:string,node:React.ReactNode)=><label className={css.g} style={{display:"block",marginTop:8}}>{label}{node}</label>;
 return <section className={css.sec} data-pharmacy-reference-forms>
  <h2><span>{say("Hospital reference","Référence de l’hôpital")}</span></h2>
  <p className={css.g}>{say("Entered with its source and used only after a different person approves it. Nothing is deleted: an entry is retired.","Saisie avec sa source et utilisée seulement après approbation par une autre personne. Rien n’est supprimé : une entrée est retirée.")}</p>
  {notice&&<p role="status">{notice}</p>}
  {err&&<p className={css.g} role="alert">{err}</p>}
  {field(say("Reason or note (to reject or retire)","Motif ou note (pour rejeter ou retirer)"),<textarea className={css.q} style={{width:"100%"}} rows={2} value={why} onChange={e=>setWhy(e.target.value)}/>)}
  {pending&&<div className={css.line}><span><b>{say("Waiting for approval","En attente d’approbation")}</b> · {[s(pending.strength),s(pending.usualAdultDose),s(pending.caution)].filter(Boolean).join(" · ")||"—"} · {say("source","source")} {s(pending.source)}</span>
   <span className={css.bar}>{btn(CheckCheck,say("Approve","Approuver"),()=>decide("reference",s(pending.referenceId),true),true)}{btn(XIcon,say("Reject","Rejeter"),()=>decide("reference",s(pending.referenceId),false))}</span></div>}
  {ref&&<div className={css.line}><span>{say("Approved reference","Référence approuvée")} · {say("source","source")} {s(ref.source)}</span><span>{btn(Archive,say("Retire","Retirer"),()=>retire("reference",s(ref.referenceId)))}</span></div>}
  {relations.map(r=><div key={s(r.relationId)} className={css.line}><span>{s(r.kind)==="INTERACTION"?say("Interaction","Interaction"):say("Substitute","Substitut")} · {names(r.otherCode)} · {s(r.status)==="PROPOSED"?say("waiting for approval","en attente d’approbation"):say("approved","approuvé")}</span>
   <span className={css.bar}>{s(r.status)==="PROPOSED"?<>{btn(CheckCheck,say("Approve","Approuver"),()=>decide("relations",s(r.relationId),true),true)}{btn(XIcon,say("Reject","Rejeter"),()=>decide("relations",s(r.relationId),false))}</>:btn(Archive,say("Retire","Retirer"),()=>retire("relations",s(r.relationId)))}</span></div>)}
  <div className={css.bar} style={{marginTop:10}}>
   {!pending&&btn(Plus,say("Propose reference text","Proposer la référence"),()=>setOpen(open==="ref"?"":"ref"))}
   {btn(Plus,say("Propose an interaction or substitute","Proposer une interaction ou un substitut"),()=>setOpen(open==="rel"?"":"rel"))}
  </div>
  {open==="ref"&&<div>
   {field(say("Brand names (comma between)","Marques (séparées par des virgules)"),<input className={css.q} value={brands} onChange={e=>setBrands(e.target.value)}/>)}
   {field(say("Strength","Dosage"),<input className={css.q} value={strength} onChange={e=>setStrength(e.target.value)}/>)}
   {field(say("Usual adult dose","Dose adulte usuelle"),<input className={css.q} value={dose} onChange={e=>setDose(e.target.value)}/>)}
   {field(say("Caution","Précaution"),<textarea className={css.q} style={{width:"100%"}} rows={2} value={caution} onChange={e=>setCaution(e.target.value)}/>)}
   {field(say("Reorder level","Seuil de réapprovisionnement"),<input className={css.q} inputMode="decimal" value={reorder} onChange={e=>setReorder(e.target.value)}/>)}
   {field(say("Source (document or committee decision)","Source (document ou décision du comité)"),<input className={css.q} value={source} onChange={e=>setSource(e.target.value)}/>)}
   <div className={css.bar} style={{marginTop:8}}>{btn(Plus,say("Propose","Proposer"),()=>{
    if(source.trim().length<3)return setErr(say("Write the source.","Écrivez la source."));
    const unclear=askClearNumber(reorder,lang==="fr");if(unclear)return setErr(unclear);
    if(reorder.trim()&&!/^[0-9]+(\.[0-9]+)?$/.test(reorder.trim()))return setErr(say("The reorder level is a number.","Le seuil est un nombre."));
    void post("medicines/"+productCode+"/reference",{brandNames:brands.split(",").map(b=>b.trim()).filter(Boolean),strength:strength.trim()||null,usualAdultDose:dose.trim()||null,caution:caution.trim()||null,reorderLevel:reorder.trim()||null,source:source.trim()},say("Proposed. A different person approves it.","Proposé. Une autre personne l’approuve."));
   },true)}</div>
  </div>}
  {open==="rel"&&<div>
   {field(say("Kind","Type"),<select className={css.q} value={kind} onChange={e=>setKind(e.target.value)}><option value="INTERACTION">{say("Interaction","Interaction")}</option><option value="SUBSTITUTE">{say("Substitute","Substitut")}</option></select>)}
   {field(say("Other medicine","Autre médicament"),<select className={css.q} value={other} onChange={e=>setOther(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{choices.filter(c=>CODE.test(c.code)&&c.code!==productCode).map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select>)}
   {kind==="INTERACTION"&&<>{field(say("Severity","Gravité"),<select className={css.q} value={severity} onChange={e=>setSeverity(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option><option value="MAJOR">{say("Major","Majeure")}</option><option value="MODERATE">{say("Moderate","Modérée")}</option><option value="MINOR">{say("Minor","Mineure")}</option></select>)}
    {field(say("Action","Action"),<input className={css.q} value={action} onChange={e=>setAction(e.target.value)}/>)}</>}
   {field(say("Advice","Conseil"),<textarea className={css.q} style={{width:"100%"}} rows={2} value={advice} onChange={e=>setAdvice(e.target.value)}/>)}
   {field(say("Source (approved list or decision)","Source (liste approuvée ou décision)"),<input className={css.q} value={relSource} onChange={e=>setRelSource(e.target.value)}/>)}
   <div className={css.bar} style={{marginTop:8}}>{btn(Plus,say("Propose","Proposer"),()=>{
    if(!other||relSource.trim().length<3||(kind==="INTERACTION"&&(!severity||!action.trim())))return setErr(say("Choose the medicine, write the source, and for an interaction the severity and action.","Choisissez le médicament, écrivez la source et, pour une interaction, la gravité et l’action."));
    void post("medicines/"+productCode+"/relations",{kind,otherCode:other,severity:kind==="INTERACTION"?severity:null,action:kind==="INTERACTION"?action.trim():null,advice:advice.trim()||null,source:relSource.trim()},say("Proposed. A different person approves it.","Proposé. Une autre personne l’approuve."));
   },true)}</div>
  </div>}
 </section>;
}
