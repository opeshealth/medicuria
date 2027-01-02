"use client";
/** Identifiers, contacts, addresses and aliases of a patient. An entry is retired with a reason, not erased. */
import {SIGN_IN_AGAIN,useForgetOnNewPerson} from "../../lib/ui/forget-on-new-person";
import {clientIntents,requestIntent,uuidV4} from "../../lib/uuid";
import {stateLabel,refusedMessage} from "../../lib/clinical/server-message";
import {containDialogFocus,focusDialogCancel} from "../../lib/ui/dialog";

import {RefusalState} from "../app-shell/RefusalState";
import {DateInput} from "../ui/DateInput";
import {HeadAction,PanelHead} from "../ui/PanelHead";
import {InFrontDialog} from "../dashboards/kit";
import {useCallback,useEffect,useRef,useState} from "react";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {bff,reason,uuid} from "../../lib/clinical-bff";
import {codeFromWords} from "../../lib/signing/codes";
import {ATTRIBUTE_KINDS,EMPTY_FORM,activeCodes,attributeBody,describe,searchBody,type AttributeForm,type AttributeItem,type AttributeKind,type GovernedCode} from "../../lib/registry/attributes";
import styles from "../../app/workforce/referrals/referrals.module.css";
import act from "../shared-pickers/actions.module.css";
import {Archive,Check,PencilLine,Plus,RefreshCw,Save,Search,Send,Trash2,X} from "lucide-react";
import {fullAddress,linkAddress} from "../../lib/patient-context/plain-address.ts";
import ps from "./patient-search.module.css";
import {confirmEnding} from "../ui/confirm-ending";
type Lang="en"|"fr";
const dict={
 en:{title:"Identifiers, contacts, address and aliases",kind:"Type",code:"Governed code",issuer:"Issuer",value:"Value",line1:"Address line 1",line2:"Address line 2",locality:"Town or city",region:"Region",postal:"Postal code",country:"Country",add:"Add",retire:"Retire",reason:"Reason for retiring (for example: entered in error)",none:"Nothing recorded.",noCodes:"No governed code is active for this type. An authorized person must propose one and a different person approve it, unless your hospital lets one person do both.",unavailable:"Not available: your role cannot read these fields, or the facility has not configured key custody. This is not an empty record.",saved:"Saved.",refused:"Refused: ",invalid:"Check the entered values.",
  IDENTIFIER:"Identifier",CONTACT:"Contact",ADDRESS:"Address",ALIAS:"Alias",OCCUPATION:"Occupation",
  searchTitle:"Find a patient by name and birth date",name:"Full legal name",dob:"Date of birth",search:"Search",searchNote:"Exact match on the keyed index after normalising spacing, case and accents. Every search is audited. No result is not proof the patient is new.",noResult:"No indexed match.",searchUnavailable:"Search is unavailable: role, key custody or search limit is not configured.",limited:"Search limit reached; try again shortly.",select:"Select",
  govTitle:"Governed identifier systems and contact uses",kindCode:"Code type",system:"Identifier system",use:"Contact use",label:"Label (English)",labelFr:"Label (French)",issuerReq:"Issuer required",propose:"Propose",approve:"Approve",reject:"Reject",retireCode:"Retire code",askRemove:"Ask to remove",standardNote:"The standard list is ready to use. To remove a standard code, choose Ask to remove; a different person then chooses Reject, unless your hospital lets one person do both.",status:"Status",proposeUsual:"Propose the usual codes",govNote:"Empty until the hospital adds its codes. Propose the usual codes puts forward the usual identity documents and phone numbers; choose a reason first. Approval and retirement need a different person, unless your hospital lets one person do both. Until a code is approved, registration cannot keep an identity document or a phone number.",govReason:"Reason",choose:"Choose",govNeed:"Choose the reason first.",reasons:{HOSPITAL_POLICY:"Decision of the hospital",NO_LONGER_USED:"No longer used",CORRECTION:"Correction of a mistake"},govEmpty:"No codes are configured."},
 fr:{title:"Identifiants, contacts, adresse et alias",kind:"Type",code:"Code gouverné",issuer:"Émetteur",value:"Valeur",line1:"Adresse, ligne 1",line2:"Adresse, ligne 2",locality:"Ville",region:"Région",postal:"Code postal",country:"Pays",add:"Ajouter",retire:"Retirer",reason:"Motif du retrait (par exemple : saisi par erreur)",none:"Rien d'enregistré.",noCodes:"Aucun code gouverné actif pour ce type. Une personne autorisée doit en proposer un et une autre personne l'approuver, sauf si votre hôpital permet à une seule personne de faire les deux.",unavailable:"Indisponible : votre rôle ne permet pas de lire ces champs, ou la garde des clés n'est pas configurée. Ce n'est pas un dossier vide.",saved:"Enregistré.",refused:"Refusé : ",invalid:"Vérifiez les valeurs saisies.",
  IDENTIFIER:"Identifiant",CONTACT:"Contact",ADDRESS:"Adresse",ALIAS:"Alias",OCCUPATION:"Profession",
  searchTitle:"Rechercher un patient par nom et date de naissance",name:"Nom légal complet",dob:"Date de naissance",search:"Rechercher",searchNote:"Correspondance exacte sur l'index à clé après normalisation des espaces, de la casse et des accents. Chaque recherche est auditée. L'absence de résultat ne prouve pas que le patient est nouveau.",noResult:"Aucune correspondance indexée.",searchUnavailable:"Recherche indisponible : rôle, garde des clés ou limite de recherche non configurés.",limited:"Limite de recherche atteinte ; réessayez bientôt.",select:"Sélectionner",
  govTitle:"Systèmes d'identifiants et usages de contact gouvernés",kindCode:"Type de code",system:"Système d'identifiant",use:"Usage de contact",label:"Libellé (anglais)",labelFr:"Libellé (français)",issuerReq:"Émetteur requis",propose:"Proposer",approve:"Approuver",reject:"Rejeter",retireCode:"Retirer le code",askRemove:"Demander le retrait",standardNote:"La liste standard est prête à l’emploi. Pour retirer un code standard, choisissez Demander le retrait ; une autre personne choisit ensuite Rejeter, sauf si votre hôpital permet à une seule personne de faire les deux.",status:"État",proposeUsual:"Proposer les codes usuels",govNote:"Vide tant que l'hôpital n'ajoute pas ses codes. Proposer les codes usuels propose les pièces d'identité et les numéros de téléphone usuels ; choisissez d'abord un motif. L'approbation et le retrait exigent une autre personne, sauf si votre hôpital permet à une seule personne de faire les deux. Tant qu'aucun code n'est approuvé, l'enregistrement ne peut garder ni pièce d'identité ni numéro de téléphone.",govReason:"Motif",choose:"Choisir",govNeed:"Choisissez d’abord le motif.",reasons:{HOSPITAL_POLICY:"Décision de l’hôpital",NO_LONGER_USED:"N’est plus utilisé",CORRECTION:"Correction d’une erreur"},govEmpty:"Aucun code configuré."}
} as const;
function Text({id,label,value,onChange,disabled=false,max}:{id:string;label:string;value:string;onChange:(v:string)=>void;disabled?:boolean;max?:number}){
 return <label className={styles.field} htmlFor={id}>{label}<input id={id} value={value} maxLength={max} disabled={disabled} spellCheck={false} autoComplete="off" onChange={e=>onChange(e.target.value)}/></label>;
}
export type AttributeLeaveGuard=(proceed:()=>void)=>void;
/**
 * Further identifiers and contacts of a patient. An answer that belongs to another patient is thrown away, and unsaved input is asked about before
 * changing patient.
 */
export function PatientAttributesPanel({patientId,lang,editable,onGuardReady}:{patientId:string;lang:Lang;editable:boolean;onGuardReady?:(guard:AttributeLeaveGuard)=>void}){
 const t=dict[lang];
 const copy=lang==="fr"?{dirty:"Attributs non enregistrés",help:"Enregistrez avec Ajouter, poursuivez la saisie ou abandonnez les modifications avant de changer de patient.",keep:"Continuer la saisie",discard:"Abandonner les modifications",save:"Enregistrer et continuer",retry:"Réessayer le chargement",unknown:"Enregistrement non confirmé. Conservez les valeurs et réessayez."}:{dirty:"Unsaved patient attributes",help:"Save with Add, keep editing, or discard the changes before switching patient.",keep:"Keep editing",discard:"Discard changes",save:"Save attribute and continue",retry:"Retry loading attributes",unknown:"Save not confirmed. Keep these values and retry."};
 const [items,setItems]=useState<AttributeItem[]|null>(null),[codes,setCodes]=useState<GovernedCode[]>([]);
 const [failed,setFailed]=useState(false),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[loadedFor,setLoadedFor]=useState<string|null>(null);
 const [f,setF]=useState<AttributeForm>(EMPTY_FORM),[why,setWhy]=useState("");
 const generation=useRef(0),activePatient=useRef(patientId),pendingCommand=useRef(false),denied=useRef(false);
 const command=useRef<{key:string;id:string}|null>(null),leaveAction=useRef<(()=>void)|null>(null),dialog=useRef<HTMLDialogElement>(null);
 const dirty=JSON.stringify(f)!==JSON.stringify({...EMPTY_FORM,kind:f.kind})||!!why;
 const dirtyRef=useRef(dirty);dirtyRef.current=dirty;activePatient.current=patientId;
 const ready=loadedFor===patientId&&!failed&&!denied.current;
 const validItems=(value:unknown):value is {items:AttributeItem[]}=>!!value&&typeof value==="object"&&Array.isArray((value as {items:unknown}).items)&&(value as {items:AttributeItem[]}).items.every(item=>item&&uuid.test(item.attributeId)&&ATTRIBUTE_KINDS.includes(item.kind)&&!!item.fields&&typeof item.fields==="object"&&Object.values(item.fields).every(field=>typeof field==="string"));
 const scrub=()=>{generation.current++;denied.current=true;setLoadedFor(null);setItems(null);setCodes([]);setF(EMPTY_FORM);setWhy("");setNotice("");setFailed(true);command.current=null;leaveAction.current=null;dialog.current?.close();};
 const rejected=(status:number)=>{if(status===401){setNotice(SIGN_IN_AGAIN[lang]);setFailed(f=>f||loadedFor!==patientId);return true;}if([403,404].includes(status)){scrub();return true;}return false;};
 useForgetOnNewPerson(scrub);
 const load=useCallback(async()=>{
  const id=patientId,epoch=++generation.current;setLoadedFor(null);setItems(null);
  const r=await bff<{items:AttributeItem[]}>("registry","GET","attributes/"+id);
  if(epoch!==generation.current||activePatient.current!==id)return null;
  if(!r.ok){if(!rejected(r.status))setFailed(true);return null;}
  if(!validItems(r.data)){setFailed(true);return null;}
  const c=await bff<{items:GovernedCode[]}>("registry","GET","attribute-codes");
  if(epoch!==generation.current||activePatient.current!==id)return null;
  if(!c.ok){if(!rejected(c.status))setFailed(true);return null;}
  if(!c.data||!Array.isArray(c.data.items)){setFailed(true);return null;}
  setItems(r.data.items);setCodes(c.data.items);setLoadedFor(id);setFailed(false);denied.current=false;return r.data.items;
 },[patientId]);
 useEffect(()=>{denied.current=false;setF(EMPTY_FORM);setWhy("");setNotice("");command.current=null;void load();return()=>{generation.current++;};},[load]);
 const requestLeave=useCallback((proceed:()=>void)=>{if(pendingCommand.current)return;if(!dirtyRef.current){proceed();return;}leaveAction.current=proceed;dialog.current?.showModal();focusDialogCancel(dialog.current);},[]);
 useEffect(()=>{onGuardReady?.(requestLeave);return()=>onGuardReady?.(proceed=>proceed());},[onGuardReady,requestLeave]);
 useEffect(()=>{const guard=(event:BeforeUnloadEvent)=>{if(dirtyRef.current||pendingCommand.current){event.preventDefault();event.returnValue="";}};window.addEventListener("beforeunload",guard);return()=>window.removeEventListener("beforeunload",guard);},[]);
 useEffect(()=>{const guard=(event:MouseEvent)=>{if((!dirtyRef.current&&!pendingCommand.current)||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;const anchor=(event.target as Element)?.closest?.("a[href]") as HTMLAnchorElement|null;if(!anchor||anchor.target==="_blank"||anchor.hasAttribute("download"))return;const target=linkAddress(anchor),current=new URL(fullAddress().href);if(!["http:","https:"].includes(target.protocol)||target.href===current.href||(target.origin===current.origin&&target.pathname===current.pathname&&target.search===current.search))return;event.preventDefault();event.stopPropagation();requestLeave(()=>window.location.assign(target.href));};document.addEventListener("click",guard,true);return()=>document.removeEventListener("click",guard,true);},[requestLeave]);
 const set=(k:keyof AttributeForm)=>(v:string)=>{if(!ready||pendingCommand.current)return;setNotice("");setF(s=>({...s,[k]:v}));};
 const available=activeCodes(codes,f.kind),needsCode=f.kind==="IDENTIFIER"||f.kind==="CONTACT";
 const commandId=(route:string,body:object)=>{const key=JSON.stringify({route,body});if(command.current?.key!==key)command.current={key,id:uuidV4()};return command.current.id;};
 const add=async():Promise<boolean>=>{
  if(!editable||!ready||pendingCommand.current)return false;
  const payload=attributeBody(f,codes,"");if(!payload){setNotice(t.invalid);return false;}
  delete payload.commandId;const id=patientId,epoch=generation.current,route="attributes/"+id;
  const body={...payload,commandId:commandId(route,payload)};pendingCommand.current=true;setBusy(true);setNotice("");
  try{const r=await bff<{attributeId:string;replay:boolean}>("registry","POST",route,{body});
   if(epoch!==generation.current||activePatient.current!==id)return false;
   if(!r.ok){if(!rejected(r.status))setNotice(refusedMessage(t.refused,r.error,lang));return false;}
   if(!r.data||!uuid.test(r.data.attributeId)||typeof r.data.replay!=="boolean"){setNotice(copy.unknown);return false;}
   const readback=await load();if(activePatient.current!==id||denied.current)return false;
   const saved=readback?.find(item=>item.attributeId===r.data.attributeId&&item.kind===f.kind&&(item.code??"")===(payload.code??"")&&Object.entries(payload).filter(([key])=>!["kind","code"].includes(key)).every(([key,value])=>item.fields[key]===value));
   if(!saved){setNotice(copy.unknown);return false;}
   setNotice(t.saved);setF({...EMPTY_FORM,kind:f.kind});command.current=null;return true;
  }finally{pendingCommand.current=false;setBusy(false);}
 };
 const retire=async(id:string)=>{
  if(!editable||!ready||pendingCommand.current||!items?.some(item=>item.attributeId===id))return;
  const reasonCode=codeFromWords(why);
  if(!reason.test(reasonCode)){setNotice(t.invalid);return;}
  const patient=patientId,epoch=generation.current,route="attribute-retire/"+id,payload={reasonCode};
  const body={...payload,commandId:commandId(route,payload)};pendingCommand.current=true;setBusy(true);setNotice("");
  try{const r=await bff<{status:string;replay:boolean}>("registry","POST",route,{body});
   if(epoch!==generation.current||activePatient.current!==patient)return;
   if(!r.ok){if(!rejected(r.status))setNotice(refusedMessage(t.refused,r.error,lang));return;}
   if(r.data?.status!=="RETIRED"||typeof r.data.replay!=="boolean"){setNotice(copy.unknown);return;}
   const readback=await load();if(activePatient.current!==patient||denied.current)return;
   if(!readback||readback.some(item=>item.attributeId===id)){setNotice(copy.unknown);return;}
   setNotice(t.saved);setWhy("");command.current=null;
  }finally{pendingCommand.current=false;setBusy(false);}
 };
 const leave=async(saveFirst:boolean)=>{if(pendingCommand.current)return;if(saveFirst&&(!await add()||why))return;const action=leaveAction.current;leaveAction.current=null;setF(EMPTY_FORM);setWhy("");dialog.current?.close();action?.();};
 return <div className={styles.panel} data-m01-attributes="" aria-busy={busy||!ready&&!failed}>
  <h3>{t.title}</h3>
  <dialog onKeyDown={containDialogFocus} ref={dialog} aria-labelledby="at-unsaved-title" onCancel={event=>{event.preventDefault();if(!busy){leaveAction.current=null;dialog.current?.close();}}}>
   <h3 id="at-unsaved-title">{copy.dirty}</h3><p>{copy.help}</p>
   <button type="button" disabled={busy||!ready||!!why} onClick={()=>void leave(true)}><Save className={ps.icon} size={20} aria-hidden="true"/>{copy.save}</button>{" "}
   <button className={act.secondary} type="button" disabled={busy} onClick={()=>void leave(false)}><Trash2 className={ps.icon} size={20} aria-hidden="true"/>{copy.discard}</button>{" "}
   <button type="button" disabled={busy} data-dialog-cancel onClick={()=>{leaveAction.current=null;dialog.current?.close();}}><PencilLine className={ps.icon} size={20} aria-hidden="true"/>{copy.keep}</button>
  </dialog>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {dirty&&ready&&<p role="status">{copy.dirty}</p>}
  {failed&&denied.current?<p className={styles.muted} role="status">{t.unavailable}</p>/* a refusal is not an outage */:failed?<div role="alert"><RefusalState kind="unreachable"/><button type="button" disabled={busy} onClick={()=>void load()}><RefreshCw className={ps.icon} size={20} aria-hidden="true"/>{copy.retry}</button></div>:ready&&items&&(!items.length?<p className={styles.muted}>{t.none}</p>:
   <ul>{items.map(i=><li key={i.attributeId}>{t[i.kind]}{i.code?" · "+i.code:""} · <bdi>{describe(i)}</bdi>{editable&&<> <button className={act.secondary} type="button" disabled={busy} onClick={()=>void retire(i.attributeId)}><Archive className={ps.icon} size={20} aria-hidden="true"/>{t.retire}</button></>}</li>)}</ul>)}
  {editable&&!failed&&<fieldset disabled={busy||!ready}>
   <Text id="at-why" max={64} label={t.reason} value={ready?why:""} onChange={value=>{setWhy(value);setNotice("");}}/>
   <div className={styles.grid}>
    <label className={styles.field} htmlFor="at-kind">{t.kind}<select id="at-kind" value={f.kind} onChange={e=>{const kind=e.target.value as AttributeKind;requestLeave(()=>{setF({...EMPTY_FORM,kind});setWhy("");setNotice("");});}}>{ATTRIBUTE_KINDS.map(k=><option key={k} value={k}>{t[k]}</option>)}</select></label>
    {needsCode&&<label className={styles.field} htmlFor="at-code">{t.code}<select id="at-code" value={ready?f.code:""} onChange={e=>set("code")(e.target.value)}><option value="">-</option>{available.map(c=><option key={c.codeId} value={c.code}>{lang==="fr"?c.labelFr:c.labelEn}</option>)}</select></label>}
    {f.kind==="IDENTIFIER"&&<Text id="at-issuer" label={t.issuer} value={ready?f.issuer:""} onChange={set("issuer")}/>}
    {f.kind!=="ADDRESS"&&<Text id="at-value" label={t.value} value={ready?f.value:""} onChange={set("value")}/>}
    {f.kind==="ADDRESS"&&<>
     <Text id="at-l1" label={t.line1} value={ready?f.line1:""} onChange={set("line1")}/><Text id="at-l2" label={t.line2} value={ready?f.line2:""} onChange={set("line2")}/>
     <Text id="at-loc" label={t.locality} value={ready?f.locality:""} onChange={set("locality")}/><Text id="at-reg" label={t.region} value={ready?f.region:""} onChange={set("region")}/>
     <Text id="at-pc" label={t.postal} value={ready?f.postalCode:""} onChange={set("postalCode")}/><Text id="at-cty" label={t.country} value={ready?f.country:""} onChange={set("country")}/></>}
   </div>
   {needsCode&&!available.length&&<p className={styles.muted} role="note">{t.noCodes}</p>}
   <div className={styles.actions}><button type="button" disabled={busy||!ready||(needsCode&&!available.length)} onClick={()=>void add()}><Plus className={ps.icon} size={20} aria-hidden="true"/>{t.add}</button></div>
  </fieldset>}
 </div>;
}
export type SearchHit={patientId:string;identityStatus:string;revision:number;basis:string};
/** Search by name and birth date. */
export function PatientSearchForm({lang,onPick}:{lang:Lang;onPick:(id:string)=>void}){
 const t=dict[lang];
 const [name,setName]=useState(""),[dob,setDob]=useState(""),[hits,setHits]=useState<SearchHit[]|null>(null),[msg,setMsg]=useState(""),[busy,setBusy]=useState(false);
 const run=async()=>{
  const body=searchBody(name,dob);
  if(!body){setMsg(t.invalid);setHits(null);return;}
  setBusy(true);setMsg("");
  try{const r=await bff<{items:SearchHit[]}>("registry","POST","search",{body});
   if(r.ok){setHits(r.data.items);}else{setHits(null);setMsg(r.status===429?t.limited:t.searchUnavailable);}
  }finally{setBusy(false);}
 };
 return <div className={styles.panel} data-m01-search="">
  <h3>{t.searchTitle}</h3><p className={styles.muted}>{t.searchNote}</p>
  <div className={styles.grid}><Text id="sr-name" label={t.name} value={name} onChange={setName}/><label className={styles.field} htmlFor="sr-dob">{t.dob}<DateInput id="sr-dob" type="date" value={dob} onChange={e=>setDob(e.target.value)}/></label></div>
  <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void run()}><Search className={ps.icon} size={20} aria-hidden="true"/>{t.search}</button></div>
  <div aria-live="polite">{msg&&<p role="alert">{msg}</p>}{hits&&(!hits.length?<p role="status">{t.noResult}</p>:<ul>{hits.map(h=><li key={h.patientId}><HitName id={h.patientId} lang={lang}/> · {stateLabel(h.identityStatus,lang)} · r{h.revision} <button className={act.secondary} type="button" onClick={()=>onPick(h.patientId)}><Check className={ps.icon} size={20} aria-hidden="true"/>{t.select}</button></li>)}</ul>)}</div>
 </div>;
}
/** The kinds of identifier and contact the hospital uses: propose, approve, retire. */
export function AttributeCodeGovernance({lang}:{lang:Lang}){
 const t=dict[lang];
 const [codes,setCodes]=useState<GovernedCode[]|null>(null),[failed,setFailed]=useState(false),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const [g,setG]=useState({codeKind:"IDENTIFIER_SYSTEM",code:"",labelEn:"",labelFr:"",issuerRequired:false,reasonCode:""});
 /** The form that proposes a code: open in front of the list, from the button of the panel head. */
 const [proposing,setProposing]=useState(false);
 const load=useCallback(async()=>{const r=await bff<{items:GovernedCode[]}>("registry","GET","attribute-codes");if(r.ok){setCodes(r.data.items);setFailed(false);}else{setCodes(null);setFailed(true);}},[]);
 useEffect(()=>{void load();},[load]);
 const post=async(route:string,body:object)=>{
  if(!g.reasonCode){setNotice(t.govNeed);return false;}
  setBusy(true);setNotice("");
  // One commandId per intent (route + inputs), also sent as the Idempotency-Key: a retry after a lost answer replays, never duplicates.
  const plain={reasonCode:g.reasonCode,...body},intent=requestIntent("POST","registry/"+route,plain),commandId=clientIntents.id(intent);
  try{const r=await bff("registry","POST",route,{body:{commandId,...plain},idempotencyKey:commandId});
   clientIntents.settle(intent,r.status);
   setNotice(r.ok?t.saved:refusedMessage(t.refused,r.error,lang));if(r.ok)await load();
   return r.ok;
  }finally{setBusy(false);}
 };
 return <div className={styles.panel} data-m01-code-governance="">
  {/* The actions of the panel stand in its head, above the list; the form that proposes a code opens in front. */}
  <PanelHead actions={<>
   <HeadAction primary hook="m01-code-propose" label={t.propose} icon={Plus} disabled={busy} onClick={()=>{setNotice("");setProposing(true);}}/>
   {/* Setting m01.registration.defaultAttributeCodes: proposes only the codes this hospital never had; a different person approves each one. */}
   <button className="button-secondary" type="button" disabled={busy||codes===null} data-m01-propose-usual="" onClick={()=>void post("attribute-code-defaults",{})}><Plus aria-hidden="true"/><span>{t.proposeUsual}</span></button></>}>
   <h2>{t.govTitle}</h2><p className={styles.muted}>{t.standardNote}</p><p className={styles.muted}>{t.govNote}</p>
  </PanelHead>
  <div aria-live="polite">{!proposing&&notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {/* Every decision of this list carries its reason: chosen here, above the list. */}
  <div className={styles.grid}><label className={styles.field} htmlFor="gv-reason">{t.govReason}<select id="gv-reason" value={g.reasonCode} onChange={e=>setG(s=>({...s,reasonCode:e.target.value}))}><option value="">{t.choose}</option>{Object.entries(t.reasons).map(([code,word])=><option key={code} value={code}>{word}</option>)}</select></label></div>
  {failed?<div role="alert"><RefusalState kind="unreachable"/></div>:codes&&(!codes.length?<p className={styles.muted}>{t.govEmpty}</p>:
   <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t.kindCode}</th><th>{t.code}</th><th>{t.label}</th><th>{t.labelFr}</th><th>{t.status}</th><th></th></tr></thead>
    <tbody>{codes.map(c=><tr key={c.codeId}><td>{c.codeKind==="IDENTIFIER_SYSTEM"?t.system:t.use}</td><td><code>{c.code}</code></td><td>{c.labelEn}</td><td>{c.labelFr}</td><td>{stateLabel(c.status,lang)}</td>
     <td>{c.status==="PROPOSED"?<><button type="button" disabled={busy} onClick={()=>void post("attribute-code-decision/"+c.codeId,{approve:true})}><Check className={ps.icon} size={20} aria-hidden="true"/>{t.approve}</button> <button type="button" disabled={busy} onClick={()=>void post("attribute-code-decision/"+c.codeId,{approve:false})}><X className={ps.icon} size={20} aria-hidden="true"/>{t.reject}</button></>:c.installed?(codes!.some(x=>x.status==="PROPOSED"&&x.codeKind===c.codeKind&&x.code===c.code)?null:<button type="button" disabled={busy} data-m01-ask-remove="" onClick={()=>void post("attribute-codes",{codeKind:c.codeKind,code:c.code,labelEn:c.labelEn,labelFr:c.labelFr,issuerRequired:c.issuerRequired})}><Archive className={ps.icon} size={20} aria-hidden="true"/>{t.askRemove}</button>):<button type="button" disabled={busy} onClick={()=>void confirmEnding(lang,t.retireCode,(lang==="fr"?c.labelFr:c.labelEn)+" · "+c.code,lang==="fr"?"Ce choix ne peut plus être donné à un patient. Les dossiers qui l’ont le gardent.":"This choice can no longer be given to a patient. Records that have it keep it.").then(yes=>{if(yes)void post("attribute-code-retire/"+c.codeId,{});})}><Archive className={ps.icon} size={20} aria-hidden="true"/>{t.retireCode}</button>}</td></tr>)}</tbody></table></div>)}
  <InFrontDialog open={proposing} onClose={()=>setProposing(false)} title={t.propose} icon={Plus} lang={lang} busy={busy}>
  {proposing&&notice&&<p className={styles.notice} role="alert">{notice}</p>}
  <div className={styles.grid}>
   <label className={styles.field} htmlFor="gv-kind">{t.kindCode}<select id="gv-kind" value={g.codeKind} onChange={e=>setG(s=>({...s,codeKind:e.target.value,issuerRequired:false}))}><option value="IDENTIFIER_SYSTEM">{t.system}</option><option value="CONTACT_USE">{t.use}</option></select></label>
   <Text id="gv-code" label={t.code} value={g.code} onChange={v=>setG(s=>({...s,code:v}))}/>
   <Text id="gv-en" label={t.label} value={g.labelEn} onChange={v=>setG(s=>({...s,labelEn:v}))}/>
   <Text id="gv-fr" label={t.labelFr} value={g.labelFr} onChange={v=>setG(s=>({...s,labelFr:v}))}/>
   <label className={styles.field} htmlFor="gv-reason-new">{t.govReason}<select id="gv-reason-new" value={g.reasonCode} onChange={e=>setG(s=>({...s,reasonCode:e.target.value}))}><option value="">{t.choose}</option>{Object.entries(t.reasons).map(([code,word])=><option key={code} value={code}>{word}</option>)}</select></label></div>
  {g.codeKind==="IDENTIFIER_SYSTEM"&&<label className={styles.field} htmlFor="gv-iss"><span><input id="gv-iss" type="checkbox" checked={g.issuerRequired} onChange={e=>setG(s=>({...s,issuerRequired:e.target.checked}))}/> {t.issuerReq}</span></label>}
  <div className={styles.actions}><button type="button" className="button-primary" disabled={busy} onClick={()=>void post("attribute-codes",{codeKind:g.codeKind,code:g.code,labelEn:g.labelEn,labelFr:g.labelFr,issuerRequired:g.issuerRequired}).then(ok=>{if(ok){setProposing(false);setG(s=>({...s,code:"",labelEn:"",labelFr:"",issuerRequired:false}));}})}><Send aria-hidden="true"/><span>{t.propose}</span></button></div>
  </InFrontDialog>
 </div>;
}

/** A search hit by name and record number (never an identifier fragment). */
function HitName({id,lang}:{id:string;lang:"en"|"fr"}){const who=usePatientIdentities([id]);return <>{patientLabel(who[id],lang)}</>;}
