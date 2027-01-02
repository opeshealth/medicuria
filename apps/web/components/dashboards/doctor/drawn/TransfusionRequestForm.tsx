"use client";
/**
 * The drawn Transfusion request (2-doctor.html yTx "Request" card): Product, Units, Urgency, Haemoglobin, Why it is needed, consent, Send request.
 * Sends to the blood bank through POST /api/blood-bank/proxy/requests (operations-core M15 V600, m15:request). One command id per intent is kept
 * until the server answers, so a retry after a lost reply never makes a second request.
 * On opening it also reads the open transfusion reactions (GET open-reactions, m15:read) and shows those of the patients on this form first,
 * as the drawing's red line does. A reaction stays here until a physician has reviewed it.
 */
import {useEffect,useRef,useState} from "react";
import {Check,Signature} from "lucide-react";
import {uuidV4} from "../../../../lib/uuid";
import {api as bloodApi,type OpenReaction,type PolicyStatus} from "../../../../lib/blood-bank/client";
import {bloodOptionsNow,useBloodOptions} from "../../../../lib/blood-bank/options";
import {productWords} from "../../../../lib/blood-bank/bedside";
import {showTime} from "../../../../lib/facility-profile";
import {useMayRead} from "../../../../lib/app-shell/viewer-access";
import {refusedMessage,serverMessage} from "../../../../lib/clinical/server-message";
import {CriticalAlert,CriticalAlerts} from "../../kit";
import {Acts,Btn,Drawer,Field,cx,type Lang} from "./Kit";

export type BloodRequest={requestId:string;patientRef:string;product:string;units:number;urgency:string;status:string;version:number;createdAt:string;emergencySignedAt?:string|null;emergencyReviewedAt?:string|null};
const URGENCY=["ROUTINE","URGENT","EMERGENCY"] as const;
const REQ={
 en:{title:"Transfusion",request:"Request",patient:"Patient *",choose:"Choose…",product:"Product",units:"Units",urgency:"Urgency",urg:["Routine","Urgent","Emergency"],
  hb:"Haemoglobin g/dL",why:"Why it is needed *",consent:"Patient consented after risks were explained",
  now:"The blood cannot wait for the blood group and cross-match. I sign the emergency release.",nowWhy:"Why it cannot wait *",nowHelp:"The blood bank gives a unit the hospital allows for a patient whose group is not known. The two checks at the bedside stay. The group and cross-match are done afterwards, and another person reviews this release.",doctorSigns:"If the blood cannot wait for the blood group and cross-match, send the request, then call a doctor: only a doctor signs the emergency release, on the request already sent.",nowNeed:"Write why the blood cannot wait.",send:"Send request",close:"Close",
  sent:"Sent to the blood bank.",refused:"Not sent: ",need:"Choose the patient and write why it is needed.",badHb:"Haemoglobin must be a number from 0 to 30.",badUnits:(n:number)=>`Units: a whole number from 1 to ${n}.`,
  rx:"Reaction reported",rxStopped:"Transfusion stopped. Keep the line open with saline, call the senior, send the bag and samples to the blood bank.",rxRunning:"The transfusion is not recorded as stopped. See the patient now.",rxOpen:"Open the reaction",bag:"Bag",rxUnread:"Transfusion reactions could not be read. This does not mean there are none.",
  waiting:"Requests already sent",signed:"Emergency release signed",signNow:"Sign the emergency release",signDone:"Signed. The blood bank can give the blood now.",sentUnread:"The requests already sent could not be read.",
  noRule:"This hospital has not yet named the units that may be given when the blood group is not known, so the blood bank cannot give blood on this signature. The blood bank enters them (Blood bank rules, compatibility rule, recipient group not known) and a second person approves. Call the blood bank now."},
 fr:{title:"Transfusion",request:"Demande",patient:"Patient *",choose:"Choisir…",product:"Produit",units:"Unités",urgency:"Urgence",urg:["Routine","Urgente","Extrême urgence"],
  hb:"Hémoglobine g/dL",why:"Motif de la demande *",consent:"Le patient a consenti après explication des risques",
  now:"Le sang ne peut pas attendre le groupage et l’épreuve de compatibilité. Je signe la délivrance en urgence vitale.",nowWhy:"Pourquoi il ne peut pas attendre *",nowHelp:"La banque de sang délivre une poche que l’hôpital autorise quand le groupe est inconnu. Les deux contrôles au chevet restent. Le groupage et l’épreuve de compatibilité sont faits après, et une autre personne revoit cette délivrance.",doctorSigns:"Si le sang ne peut pas attendre le groupage et l’épreuve de compatibilité, envoyez la demande, puis appelez un médecin : seul un médecin signe la délivrance en urgence vitale, sur la demande déjà envoyée.",nowNeed:"Indiquez pourquoi le sang ne peut pas attendre.",send:"Envoyer la demande",close:"Fermer",
  sent:"Envoyée à la banque de sang.",refused:"Non envoyée : ",need:"Choisissez le patient et indiquez le motif.",badHb:"L’hémoglobine doit être un nombre entre 0 et 30.",badUnits:(n:number)=>`Unités : un nombre entier de 1 à ${n}.`,
  rx:"Réaction signalée",rxStopped:"Transfusion arrêtée. Garder la voie ouverte avec du sérum physiologique, appeler le senior, envoyer la poche et les échantillons à la banque de sang.",rxRunning:"L’arrêt de la transfusion n’est pas enregistré. Voir le patient maintenant.",rxOpen:"Ouvrir la réaction",bag:"Poche",rxUnread:"Les réactions transfusionnelles n’ont pas pu être lues. Cela ne veut pas dire qu’il n’y en a pas.",
  waiting:"Demandes déjà envoyées",signed:"Délivrance en urgence vitale signée",signNow:"Signer la délivrance en urgence vitale",signDone:"Signée. La banque de sang peut délivrer le sang maintenant.",sentUnread:"Les demandes déjà envoyées n’ont pas pu être lues.",
  noRule:"Cet hôpital n’a pas encore indiqué les poches utilisables quand le groupe sanguin est inconnu : la banque de sang ne peut pas délivrer de sang sur cette signature. La banque de sang les saisit (Règles de la banque de sang, règle de compatibilité, groupe du receveur inconnu) et une deuxième personne approuve. Appelez la banque de sang maintenant."},
} as const;

/** Statuses in which blood can still be given on the request. */
const OPEN=["REQUESTED","ACKNOWLEDGED","CROSSMATCHED","RESERVED"];
/** Said when the hospital has named no unit for a patient whose group is not known. Nothing is assumed: the rule is the hospital's, entered by the blood bank. */
export function NoEmergencyUnits({lang}:{lang:Lang}){
 const [none,setNone]=useState(false);
 useEffect(()=>{let live=true;void bloodApi<PolicyStatus>("GET","policy").then(r=>{if(live)setNone(r.ok&&r.data?.emergencyRules===0);});return()=>{live=false;};},[]);
 return none?<p role="alert" className={cx.note} data-no-emergency-units=""><strong>{REQ[lang].noRule}</strong></p>:null;
}
/**
 * TST4: the emergency release of a request that was already sent, so no second request is needed. The service keeps one signature per request and
 * takes the same command again after a lost reply; the two checks at the bedside and the review by another person stay.
 */
export function EmergencySignature({lang,requestId,onSigned}:{lang:Lang;requestId:string;onSigned?:()=>void}){
 const t=REQ[lang],maySign=useMayRead("bloodEmergencySign"),[open,setOpen]=useState(false),[why,setWhy]=useState(""),[busy,setBusy]=useState(false),[done,setDone]=useState(false),[msg,setMsg]=useState<string|null>(null);
 const kept=useRef<{intent:string;commandId:string}|null>(null),id="txs-"+requestId;
 /** The doctor signs that blood is given before the group and cross-match are known. A reason is required; the release is reviewed afterwards. */
 const sign=async()=>{
  const reason=why.trim();if(reason.length<3){setMsg(t.nowNeed);return;}
  if(kept.current?.intent!==reason)kept.current={intent:reason,commandId:uuidV4()};
  setBusy(true);setMsg(null);
  const r=await bloodApi<BloodRequest>("POST","request-emergency-release/"+requestId,{body:{commandId:kept.current.commandId,reason}});
  setBusy(false);
  if(r.ok){setDone(true);onSigned?.();return;}
  if(r.status>0&&r.status<500&&r.status!==401)kept.current=null;
  setMsg(serverMessage(r.error,lang));
 };
 if(done)return <p role="status">{t.signDone}</p>;
 // The service refuses anybody but a doctor: the others read whom to call.
 if(!maySign)return <p className={cx.note}>{t.doctorSigns}</p>;
 if(!open)return <Acts><Btn icon={Signature} onClick={()=>setOpen(true)}>{t.signNow}</Btn></Acts>;
 return <><NoEmergencyUnits lang={lang}/><p id={id+"-help"}>{t.now} {t.nowHelp}</p>
  <Field id={id} label={t.nowWhy}><textarea id={id} className={cx.in} rows={2} value={why} aria-describedby={id+"-help"} onChange={e=>setWhy(e.target.value)} maxLength={500}/></Field>
  {msg&&<p role="alert">{msg}</p>}
  <Acts><Btn primary icon={Signature} busy={busy} onClick={()=>void sign()}>{t.signNow}</Btn></Acts></>;
}

/** The blood products a doctor may ask for in this hospital (setting blood_request_products), for the consultation page's own search field too. The page also
 * calls useBloodOptions, so it is drawn again when the hospital's list arrives. */
export const bloodProducts=(lang:Lang):{code:string;label:string}[]=>bloodOptionsNow().products.map(x=>({code:x.code,label:x[lang]}));

export function TransfusionRequestDrawer({lang,onClose,patients,onSent,firstProduct}:{lang:Lang;/** The product already chosen on the consultation page. */firstProduct?:string;onClose:()=>void;patients:{id:string;label:string}[];onSent?:()=>void}){
 const t=REQ[lang],maySign=useMayRead("bloodEmergencySign"),options=useBloodOptions(),offered=options.products;
 const nameOf=(code:string)=>offered.find(x=>x.code===code)?.[lang]??productWords(code,lang);
 // Opened from one patient's chart, the form already names that patient.
 const [patient,setPatient]=useState(patients.length===1?patients[0].id:""),[picked,setProduct]=useState<string>(firstProduct??""),[units,setUnits]=useState("1"),[urgency,setUrgency]=useState<string>(URGENCY[0]);
 const [hb,setHb]=useState(""),[why,setWhy]=useState(""),[consent,setConsent]=useState(false),[now,setNow]=useState(false),[nowWhy,setNowWhy]=useState(""),[busy,setBusy]=useState(false),[msg,setMsg]=useState<string|null>(null);
 // The product chosen, while the hospital still offers it; otherwise the first of its list.
 const product=offered.some(x=>x.code===picked)?picked:offered[0]?.code??"";
 const pending=useRef<Record<string,string>>({});
 // Open reactions: null = could not be read (said on the form); a person without the right to read them (403) simply sees none here.
 const [reactions,setReactions]=useState<OpenReaction[]|null>([]);
 useEffect(()=>{
  let live=true;
  void bloodApi<OpenReaction[]>("GET","open-reactions").then(r=>{if(live)setReactions(r.ok&&Array.isArray(r.data)?r.data:!r.ok&&[401,403].includes(r.status)?[]:null);});
  return()=>{live=false;};
 },[]);
 // The requests of this patient the blood bank still works on; null = could not be read.
 const [sent,setSent]=useState<BloodRequest[]|null>([]),[sentTurn,setSentTurn]=useState(0);
 useEffect(()=>{
  let live=true;if(!patient){setSent([]);return;}
  void bloodApi<BloodRequest[]>("GET","requests",{query:{limit:200,patientRef:patient}}).then(r=>{if(live)setSent(r.ok&&Array.isArray(r.data)?r.data.filter(x=>x.patientRef?.toLowerCase()===patient.toLowerCase()&&OPEN.includes(x.status)):null);});
  return()=>{live=false;};
 },[patient,sentTurn]);
 const mine=(reactions??[]).flatMap(x=>{const p=patients.find(y=>y.id.toLowerCase()===x.patientRef.toLowerCase());return p?[{...x,label:p.label}]:[];});
 /** Another patient: nothing written about the previous one stays on the form, the consent tick included. */
 const pickPatient=(id:string)=>{
  if(id!==patient){setProduct("");setUnits("1");setUrgency(URGENCY[0]);setHb("");setWhy("");setConsent(false);setNow(false);setNowWhy("");setMsg(null);}
  setPatient(id);
 };
 /** Sends the blood request. A reason is always required, and a second one when blood is needed before the tests; the haemoglobin, when given, must be a
  * possible value. */
 const submit=async()=>{
  if(!patient||why.trim().length<3){setMsg(t.need);return;}
  const signed=urgency==="EMERGENCY"&&now;
  if(signed&&nowWhy.trim().length<3){setMsg(t.nowNeed);return;}
  const count=Number(units);
  if(!Number.isInteger(count)||count<1||count>options.maxUnits){setMsg(t.badUnits(options.maxUnits));return;}
  const h=hb.trim()?Number(hb.replace(",",".")):null;
  if(h!==null&&(!Number.isFinite(h)||h<0||h>30)){setMsg(t.badHb);return;}
  const body={patientRef:patient,product,units:count,urgency,haemoglobin:h,indication:why.trim(),consentRecorded:consent,...(signed?{emergencyReason:nowWhy.trim()}:{})};
  const intent=JSON.stringify(body);
  const commandId=pending.current[intent]??(pending.current[intent]=uuidV4());
  setBusy(true);
  const r=await bloodApi<BloodRequest>("POST","requests",{body:{...body,commandId}});
  setBusy(false);
  if(r.ok||(r.status>0&&r.status<500&&r.status!==401))delete pending.current[intent];
  // Sent: what was written for this request is cleared, so a second press never asks for the same blood twice; the request now stands in the list above.
  if(r.ok){setUnits("1");setUrgency(URGENCY[0]);setHb("");setWhy("");setConsent(false);setNow(false);setNowWhy("");setMsg(t.sent);setSentTurn(n=>n+1);onSent?.();}else setMsg(refusedMessage(t.refused,r.error,lang));
 };
 return <Drawer title={t.title} onClose={onClose} lang={lang}>
  {mine.length>0&&<CriticalAlerts label={t.rx}>{mine.map(x=><CriticalAlert key={x.unitId} id={"tx-reaction-"+x.unitId} title={t.rx+" · "+x.label}
   detail={t.bag+" "+x.unitRef+(x.reportedAt?" · "+showTime(x.reportedAt):"")+". "+(x.transfusionStopped===false?t.rxRunning:t.rxStopped)}
   href={"/workforce/blood-bank/transfusion-reactions?record="+encodeURIComponent(x.unitRef)} actionLabel={t.rxOpen}/>)}</CriticalAlerts>}
  {reactions===null&&<p role="alert">{t.rxUnread}</p>}
  <h3>{t.request}</h3>
  <Field id="txr-pt" label={t.patient}><select id="txr-pt" className={cx.in} value={patient} disabled={busy} onChange={e=>pickPatient(e.target.value)}><option value="">{t.choose}</option>{patients.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></Field>
  {sent===null&&<p role="alert">{t.sentUnread}</p>}
  {!!sent?.length&&<section aria-label={t.waiting} data-blood-sent=""><h3>{t.waiting}</h3>{sent.map(x=><div key={x.requestId}>
   <p>{nameOf(x.product)+" × "+x.units+" · "+(t.urg[URGENCY.findIndex(y=>y===x.urgency)]??x.urgency)+" · "+showTime(x.createdAt)}{x.emergencySignedAt?" · "+t.signed:""}</p>
   {x.urgency==="EMERGENCY"&&!x.emergencySignedAt&&<EmergencySignature lang={lang} requestId={x.requestId} onSigned={()=>onSent?.()}/>}</div>)}</section>}
  <Field id="txr-p" label={t.product}><select id="txr-p" className={cx.in} value={product} onChange={e=>setProduct(e.target.value)}>{offered.map(x=><option key={x.code} value={x.code}>{x[lang]}</option>)}</select></Field>
  <Field id="txr-u" label={t.units}><input id="txr-u" className={cx.in} type="number" inputMode="numeric" min={1} max={options.maxUnits} value={units} onChange={e=>setUnits(e.target.value)}/></Field>
  <Field id="txr-g" label={t.urgency}><select id="txr-g" className={cx.in} value={urgency} onChange={e=>setUrgency(e.target.value)}>{URGENCY.map((x,i)=><option key={x} value={x}>{t.urg[i]}</option>)}</select></Field>
  <Field id="txr-h" label={t.hb}><input id="txr-h" className={cx.in} inputMode="decimal" value={hb} onChange={e=>setHb(e.target.value)}/></Field>
  <Field id="txr-w" label={t.why}><textarea id="txr-w" className={cx.in} rows={2} value={why} onChange={e=>setWhy(e.target.value)} maxLength={1000}/></Field>
  <label><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> {t.consent}</label>
  {urgency==="EMERGENCY"&&!maySign&&<p className={cx.note}>{t.doctorSigns}</p>}
  {urgency==="EMERGENCY"&&maySign&&<label><input type="checkbox" checked={now} aria-describedby="txr-now-help" onChange={e=>setNow(e.target.checked)}/> {t.now}</label>}
  {urgency==="EMERGENCY"&&maySign&&<p id="txr-now-help">{t.nowHelp}</p>}
  {urgency==="EMERGENCY"&&now&&<NoEmergencyUnits lang={lang}/>}
  {urgency==="EMERGENCY"&&now&&<Field id="txr-nw" label={t.nowWhy}><textarea id="txr-nw" className={cx.in} rows={2} value={nowWhy} onChange={e=>setNowWhy(e.target.value)} maxLength={500}/></Field>}
  {msg&&<p role="status">{msg}</p>}
  <Acts><Btn primary icon={Check} busy={busy} onClick={()=>void submit()}>{t.send}</Btn><Btn onClick={onClose}>{t.close}</Btn></Acts>
 </Drawer>;
}
