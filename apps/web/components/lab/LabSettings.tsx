"use client";
/**
 * Laboratory settings: tests, reference ranges, critical limits, specimen rejection reasons and the critical result escalation timer.
 * A new value is a proposal; it applies only after a DIFFERENT authorised person activates it (the laboratory service refuses the proposer
 * and checks the permissions). Nothing is suggested here: every value and its source come from the hospital.
 */
import {useCallback,useEffect,useState} from "react";
import type {ReactNode} from "react";
import {Archive,Check,RotateCw,Send,X} from "lucide-react";
import {Badge,Field,FormActions,FormError,FormSection,Panel,RequiredNote,StateMessage,TabList,TabPanel,WorklistTable,type ConfirmRequest} from "../dashboards/kit";
import {stateLabel} from "../../lib/clinical/server-message";
import {labSettingBody,LAB_SETTING_KINDS,type LabSettingKind} from "../../lib/lab/settings";
import {LAB_REFERENCE_SYSTEM,OfferedLabPicker} from "./OfferedLabPicker";
import {useStaffNames} from "../notes/use-staff-names";
import css from "./lab-workspace.module.css";

type Row=Record<string,unknown>;
type Locale="en"|"fr";
const text={
 en:{intro:"A new value is a proposal. It applies only after a different authorised person activates it. Clinical values come from the hospital's approved source.",
  groups:"Setting groups",kinds:{TEST:"Tests",REFERENCE_INTERVAL:"Reference ranges",CRITICAL_LIMIT:"Critical limits",REJECTION_REASON:"Rejection reasons",ESCALATION_TIMER:"Escalation timer"} as Record<LabSettingKind,string>,
  labels:{testCode:"Test code",display:"Name shown to staff",terminologySystem:"Terminology system",terminologyCode:"Terminology code",specimenTypeCode:"Specimen type code",requiredAnalytes:"Analyte codes, separated by commas",analyteCode:"Analyte code",unit:"Unit",lowerBound:"Lower limit",upperBound:"Upper limit",reasonCode:"Reason code",timerSeconds:"Seconds before escalation",escalateToRoleCode:"Role to escalate to",sourceRef:"Source of the value (document or committee decision)"} as Record<string,string>,
  boundHint:"Fill in at least one of the two limits.",proposeSection:"Propose a new value",propose:"Propose",current:"Values",activate:"Activate",reject:"Reject",retire:"Retire",note:"Reason for rejecting",proposedBy:"Proposed by",you:"You",staffUnknown:"Staff member",ownProposal:"Your proposal: another authorised person must review it.",
  value:"Value",version:"Version",state:"Status",source:"Source",action:"Action",none:"No value yet.",loading:"Loading…",failed:"The settings could not be loaded. Nothing was changed.",retry:"Try again",
  invalid:"Fill in every required field and the source. A range or limit needs at least one bound.",noteRequired:"Give the reason for rejecting.",
  confirmActivate:"Activate this value? It applies to the laboratory at once.",confirmReject:"Reject this proposal?",confirmRetire:"Retire this value? The laboratory stops using it at once."},
 fr:{intro:"Une nouvelle valeur est une proposition. Elle s’applique seulement après son activation par une autre personne autorisée. Les valeurs cliniques viennent de la source approuvée de l’hôpital.",
  groups:"Groupes de paramètres",kinds:{TEST:"Examens",REFERENCE_INTERVAL:"Intervalles de référence",CRITICAL_LIMIT:"Limites critiques",REJECTION_REASON:"Motifs de rejet",ESCALATION_TIMER:"Délai d’escalade"} as Record<LabSettingKind,string>,
  labels:{testCode:"Code de l’examen",display:"Nom affiché au personnel",terminologySystem:"Système terminologique",terminologyCode:"Code terminologique",specimenTypeCode:"Code du type d’échantillon",requiredAnalytes:"Codes des analytes, séparés par des virgules",analyteCode:"Code de l’analyte",unit:"Unité",lowerBound:"Limite inférieure",upperBound:"Limite supérieure",reasonCode:"Code du motif",timerSeconds:"Secondes avant escalade",escalateToRoleCode:"Rôle destinataire de l’escalade",sourceRef:"Source de la valeur (document ou décision du comité)"} as Record<string,string>,
  boundHint:"Renseignez au moins une des deux limites.",proposeSection:"Proposer une nouvelle valeur",propose:"Proposer",current:"Valeurs",activate:"Activer",reject:"Rejeter",retire:"Retirer",note:"Motif du rejet",proposedBy:"Proposé par",you:"Vous",staffUnknown:"Membre du personnel",ownProposal:"Votre proposition : une autre personne autorisée doit l’examiner.",
  value:"Valeur",version:"Version",state:"État",source:"Source",action:"Action",none:"Aucune valeur pour l’instant.",loading:"Chargement…",failed:"Les paramètres n’ont pas pu être chargés. Rien n’a été modifié.",retry:"Réessayer",
  invalid:"Renseignez chaque champ obligatoire et la source. Un intervalle ou une limite exige au moins une borne.",noteRequired:"Indiquez le motif du rejet.",
  confirmActivate:"Activer cette valeur ? Elle s’applique aussitôt au laboratoire.",confirmReject:"Rejeter cette proposition ?",confirmRetire:"Retirer cette valeur ? Le laboratoire cesse aussitôt de l’utiliser."},
};
const FIELDS:Record<LabSettingKind,string[]>={
 TEST:["testCode","display","terminologySystem","terminologyCode","specimenTypeCode","requiredAnalytes"],
 REFERENCE_INTERVAL:["testCode","analyteCode","unit","lowerBound","upperBound"],
 CRITICAL_LIMIT:["testCode","analyteCode","unit","lowerBound","upperBound"],
 REJECTION_REASON:["reasonCode","display"],
 ESCALATION_TIMER:["timerSeconds","escalateToRoleCode"],
};
const s=(v:unknown)=>v==null?"":String(v);
const isBound=(k:string)=>k==="lowerBound"||k==="upperBound";
type Lists=Record<LabSettingKind,Row[]|null>;
const NOTHING=Object.fromEntries(LAB_SETTING_KINDS.map(k=>[k,null])) as Lists;

export function LabSettings({lang,get,post,busy,confirm}:{lang:Locale;get:<X,>(route:string,optional?:boolean)=>Promise<X|null>;post:(route:string,body?:Record<string,unknown>)=>Promise<boolean>;busy:boolean;confirm:(request:ConfirmRequest)=>Promise<boolean>}){
 const t=text[lang];
 const [kind,setKind]=useState<LabSettingKind>("TEST"),[lists,setLists]=useState<Lists>(NOTHING),[failed,setFailed]=useState(false);
 const [f,setF]=useState<Record<string,string>>({}),[notes,setNotes]=useState<Record<string,string>>({}),[error,setError]=useState(""),[noteError,setNoteError]=useState<Record<string,string>>({});
 const staff=useStaffNames();
 const who=(r:Row)=>r.proposedByMe?t.you:staff.people.find(p=>p.practitionerId.toLowerCase()===s(r.proposedBy).toLowerCase())?.displayName??t.staffUnknown;
 // Every group is read on open so each tab can show how many proposals wait for a decision.
 const load=useCallback(async()=>{
  const found=await Promise.all(LAB_SETTING_KINDS.map(k=>get<{versions:Row[]}>("config/"+k,true)));
  setLists(Object.fromEntries(LAB_SETTING_KINDS.map((k,i)=>[k,found[i]&&Array.isArray(found[i]?.versions)?found[i]!.versions:null])) as Lists);
  setFailed(found.some(r=>!r));
 },[get]);
 useEffect(()=>{void load();},[load]);
 const versions=lists[kind];
 const propose=async()=>{
  const body=labSettingBody(kind,f);
  if(!body){setError(t.invalid);return;}
  setError("");
  if(await post("config/"+kind,body)){setF({});void load();}
 };
 const value=(r:Row):string=>[s(r.display),s(r.testCode),s(r.analyteCode),Array.isArray(r.requiredAnalytes)?r.requiredAnalytes.join(", "):"",s(r.specimenTypeCode),
  r.lowerBound!=null||r.upperBound!=null?s(r.lowerBound??"…")+" – "+s(r.upperBound??"…"):"",s(r.unit),s(r.reasonCode),r.timerSeconds!=null?s(r.timerSeconds)+" s":"",s(r.escalateToRoleCode)].filter(Boolean).join(" · ");
 const decide=async(r:Row,decision:"ACTIVATE"|"REJECT")=>{
  const id=s(r.configId),note=notes[id]??"";
  if(decision==="REJECT"&&!note.trim()){setNoteError({[id]:t.noteRequired});return;}
  setNoteError({});
  if(!await confirm({title:decision==="ACTIVATE"?t.activate:t.reject,message:`${decision==="ACTIVATE"?t.confirmActivate:t.confirmReject} ${t.kinds[kind]}: ${value(r)}`,confirmLabel:decision==="ACTIVATE"?t.activate:t.reject,tone:decision==="ACTIVATE"?"primary":"danger"}))return;
  if(await post("config/versions/"+s(r.configId)+"/review",{decision,...(decision==="REJECT"?{note:note.trim()}:{})})){setNotes(x=>{const n={...x};delete n[id];return n;});void load();}
 };
 const retire=async(r:Row)=>{
  if(!await confirm({title:t.retire,message:`${t.confirmRetire} ${t.kinds[kind]}: ${value(r)}`,confirmLabel:t.retire,tone:"danger"}))return;
  if(await post("config/versions/"+s(r.configId)+"/retire"))void load();
 };
 const actionsFor=(r:Row):ReactNode=>r.status==="PROPOSED"?(r.proposedByMe?<span className={css.helper}>{t.ownProposal}</span>:<div className={css.rowActions}>
   <Field lang={lang} label={t.note} error={noteError[s(r.configId)]}><input id={"m11set-note-"+s(r.configId)} value={notes[s(r.configId)]??""} maxLength={300} onChange={e=>{const v=e.target.value,id=s(r.configId);setNotes(x=>({...x,[id]:v}));}}/></Field>
   <button type="button" className={css.secondary} disabled={busy} onClick={()=>void decide(r,"ACTIVATE")}><Check aria-hidden="true"/>{t.activate}</button>
   <button type="button" className={css.danger} disabled={busy} onClick={()=>void decide(r,"REJECT")}><X aria-hidden="true"/>{t.reject}</button></div>)
  :r.status==="ACTIVE"?<button type="button" className={css.danger} disabled={busy} onClick={()=>void retire(r)}><Archive aria-hidden="true"/>{t.retire}</button>:"—";
 return <div className={css.stack}>
  <p className={css.helper}>{t.intro}</p>
  <TabList tabs={LAB_SETTING_KINDS.map(k=>({key:k,label:t.kinds[k],count:lists[k]?.filter(r=>r.status==="PROPOSED").length}))} active={kind} onChange={next=>{setKind(next);setF({});setError("");setNoteError({});}} label={t.groups} idPrefix="lab-settings"/>
  <TabPanel idPrefix="lab-settings" tabKey={kind} active className={css.stack}>
   <Panel title={t.current+" · "+t.kinds[kind]}>
    {!versions?(failed?<StateMessage kind="error" message={t.failed} action={<button type="button" className={css.secondary} onClick={()=>void load()}><RotateCw aria-hidden="true"/>{t.retry}</button>}/>:<StateMessage kind="loading" message={t.loading}/>)
     :!versions.length?<StateMessage kind="empty" message={t.none}/>:<>
      <WorklistTable caption={t.kinds[kind]} rows={versions} rowKey={r=>s(r.configId)} columns={[
       {key:"value",label:t.value,render:value},{key:"version",label:t.version,numeric:true,render:r=>s(r.version)},{key:"source",label:t.source,render:r=>s(r.sourceRef)},{key:"proposedBy",label:t.proposedBy,render:who},
       {key:"status",label:t.state,render:r=><Badge tone={r.status==="ACTIVE"?"good":r.status==="PROPOSED"?"warning":undefined}>{stateLabel(r.status,lang)}</Badge>},
       {key:"action",label:t.action,render:actionsFor}]}/>
     </>}
   </Panel>
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void propose();}}>
    <RequiredNote lang={lang}/>
    <FormSection legend={t.proposeSection+" · "+t.kinds[kind]} columns={2}>
     {kind==="TEST"&&<OfferedLabPicker lang={lang} value={f.terminologySystem===LAB_REFERENCE_SYSTEM?f.terminologyCode??"":""} onPick={(x,display)=>setF(v=>({...v,testCode:x.refCode,display,terminologySystem:LAB_REFERENCE_SYSTEM,terminologyCode:x.refCode,sourceRef:"Cameroon national laboratory reference CM-2026-12-06 ("+x.refCode+")"}))}/>}
     {[...FIELDS[kind],"sourceRef"].map(k=><Field key={k} lang={lang} label={t.labels[k]} required={!isBound(k)} hint={isBound(k)?t.boundHint:undefined}><input id={"m11set-"+k} type={k==="timerSeconds"?"number":"text"} min={k==="timerSeconds"?1:undefined} step={k==="timerSeconds"?1:undefined} inputMode={isBound(k)?"decimal":k==="timerSeconds"?"numeric":undefined} value={f[k]??""} autoComplete="off" spellCheck={false} onChange={e=>setF(x=>({...x,[k]:e.target.value}))}/></Field>)}
    </FormSection>
    <FormError message={error}/>
    <FormActions primary={t.propose} primaryClassName={css.primary} icon={<Send aria-hidden="true"/>} busy={busy}/>
   </form>
  </TabPanel>
 </div>;
}
