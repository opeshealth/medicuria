"use client";
/**
 * The drawn Transfusion request (2-doctor.html yTx "Request" card): Product, Units, Urgency, Haemoglobin, Why it is needed, consent, Send request.
 * Sends to the blood bank through POST /api/blood-bank/proxy/requests (operations-core M15 V600, m15:request). One command id per intent is kept
 * until the server answers, so a retry after a lost reply never makes a second request.
 * On opening it also reads the open transfusion reactions (GET open-reactions, m15:read) and shows those of the patients on this form first,
 * as the drawing's red line does. A reaction stays here until a physician has reviewed it.
 */
import {useEffect,useRef,useState} from "react";
import {Check} from "lucide-react";
import {uuidV4} from "../../../../lib/uuid";
import {api as bloodApi,type OpenReaction} from "../../../../lib/blood-bank/client";
import {showTime} from "../../../../lib/facility-profile";
import {serverMessage} from "../../../../lib/clinical/server-message";
import {CriticalAlert,CriticalAlerts} from "../../kit";
import {Acts,Btn,Drawer,Field,cx,type Lang} from "./Kit";

export type BloodRequest={requestId:string;patientRef:string;product:string;units:number;urgency:string;status:string;version:number;createdAt:string};
const PRODUCTS=["PACKED_RED_CELLS","WHOLE_BLOOD","PLATELETS","PLASMA"] as const;
const URGENCY=["ROUTINE","URGENT","EMERGENCY"] as const;
const REQ={
 en:{title:"Transfusion",request:"Request",patient:"Patient *",choose:"Choose…",product:"Product",products:["Packed red cells","Whole blood","Platelets","Plasma"],units:"Units",urgency:"Urgency",urg:["Routine","Urgent","Emergency"],
  hb:"Haemoglobin g/dL",why:"Why it is needed *",consent:"Patient consented after risks were explained",
  now:"The blood cannot wait for the blood group and cross-match. I sign the emergency release.",nowWhy:"Why it cannot wait *",nowHelp:"The blood bank gives a unit the hospital allows for a patient whose group is not known. The two checks at the bedside stay. The group and cross-match are done afterwards, and another person reviews this release.",nowNeed:"Write why the blood cannot wait.",send:"Send request",close:"Close",
  sent:"Sent to the blood bank.",refused:"Not sent: ",need:"Choose the patient and write why it is needed.",badHb:"Haemoglobin must be a number from 0 to 30.",
  rx:"Reaction reported",rxStopped:"Transfusion stopped. Keep the line open with saline, call the senior, send the bag and samples to the blood bank.",rxRunning:"The transfusion is not recorded as stopped. See the patient now.",rxOpen:"Open the reaction",bag:"Bag",rxUnread:"Transfusion reactions could not be read. This does not mean there are none."},
 fr:{title:"Transfusion",request:"Demande",patient:"Patient *",choose:"Choisir…",product:"Produit",products:["Culot globulaire","Sang total","Plaquettes","Plasma"],units:"Unités",urgency:"Urgence",urg:["Routine","Urgente","Extrême urgence"],
  hb:"Hémoglobine g/dL",why:"Motif de la demande *",consent:"Le patient a consenti après explication des risques",
  now:"Le sang ne peut pas attendre le groupage et l’épreuve de compatibilité. Je signe la délivrance en urgence vitale.",nowWhy:"Pourquoi il ne peut pas attendre *",nowHelp:"La banque de sang délivre une poche que l’hôpital autorise quand le groupe est inconnu. Les deux contrôles au chevet restent. Le groupage et l’épreuve de compatibilité sont faits après, et une autre personne revoit cette délivrance.",nowNeed:"Indiquez pourquoi le sang ne peut pas attendre.",send:"Envoyer la demande",close:"Fermer",
  sent:"Envoyée à la banque de sang.",refused:"Non envoyée : ",need:"Choisissez le patient et indiquez le motif.",badHb:"L’hémoglobine doit être un nombre entre 0 et 30.",
  rx:"Réaction signalée",rxStopped:"Transfusion arrêtée. Garder la voie ouverte avec du sérum physiologique, appeler le senior, envoyer la poche et les échantillons à la banque de sang.",rxRunning:"L’arrêt de la transfusion n’est pas enregistré. Voir le patient maintenant.",rxOpen:"Ouvrir la réaction",bag:"Poche",rxUnread:"Les réactions transfusionnelles n’ont pas pu être lues. Cela ne veut pas dire qu’il n’y en a pas."},
} as const;

export function TransfusionRequestDrawer({lang,onClose,patients,onSent}:{lang:Lang;onClose:()=>void;patients:{id:string;label:string}[];onSent?:()=>void}){
 const t=REQ[lang];
 // Opened from one patient's chart, the form already names that patient.
 const [patient,setPatient]=useState(patients.length===1?patients[0].id:""),[product,setProduct]=useState<string>(PRODUCTS[0]),[units,setUnits]=useState("1"),[urgency,setUrgency]=useState<string>(URGENCY[0]);
 const [hb,setHb]=useState(""),[why,setWhy]=useState(""),[consent,setConsent]=useState(false),[now,setNow]=useState(false),[nowWhy,setNowWhy]=useState(""),[busy,setBusy]=useState(false),[msg,setMsg]=useState<string|null>(null);
 const pending=useRef<Record<string,string>>({});
 // Open reactions: null = could not be read (said on the form); a person without the right to read them (403) simply sees none here.
 const [reactions,setReactions]=useState<OpenReaction[]|null>([]);
 useEffect(()=>{
  let live=true;
  void bloodApi<OpenReaction[]>("GET","open-reactions").then(r=>{if(live)setReactions(r.ok&&Array.isArray(r.data)?r.data:!r.ok&&[401,403].includes(r.status)?[]:null);});
  return()=>{live=false;};
 },[]);
 const mine=(reactions??[]).flatMap(x=>{const p=patients.find(y=>y.id.toLowerCase()===x.patientRef.toLowerCase());return p?[{...x,label:p.label}]:[];});
 /** Another patient: nothing written about the previous one stays on the form, the consent tick included. */
 const pickPatient=(id:string)=>{
  if(id!==patient){setProduct(PRODUCTS[0]);setUnits("1");setUrgency(URGENCY[0]);setHb("");setWhy("");setConsent(false);setNow(false);setNowWhy("");setMsg(null);}
  setPatient(id);
 };
 const submit=async()=>{
  if(!patient||why.trim().length<3){setMsg(t.need);return;}
  const signed=urgency==="EMERGENCY"&&now;
  if(signed&&nowWhy.trim().length<3){setMsg(t.nowNeed);return;}
  const h=hb.trim()?Number(hb.replace(",",".")):null;
  if(h!==null&&(!Number.isFinite(h)||h<0||h>30)){setMsg(t.badHb);return;}
  const body={patientRef:patient,product,units:Number(units),urgency,haemoglobin:h,indication:why.trim(),consentRecorded:consent,...(signed?{emergencyReason:nowWhy.trim()}:{})};
  const intent=JSON.stringify(body);
  const commandId=pending.current[intent]??(pending.current[intent]=uuidV4());
  setBusy(true);
  const r=await bloodApi<BloodRequest>("POST","requests",{body:{...body,commandId}});
  setBusy(false);
  if(r.ok||(r.status>0&&r.status<500))delete pending.current[intent];
  if(r.ok){setMsg(t.sent);onSent?.();}else setMsg(t.refused+serverMessage(r.error,lang));
 };
 return <Drawer title={t.title} onClose={onClose} lang={lang}>
  {mine.length>0&&<CriticalAlerts label={t.rx}>{mine.map(x=><CriticalAlert key={x.unitId} id={"tx-reaction-"+x.unitId} title={t.rx+" · "+x.label}
   detail={t.bag+" "+x.unitRef+(x.reportedAt?" · "+showTime(x.reportedAt):"")+". "+(x.transfusionStopped===false?t.rxRunning:t.rxStopped)}
   href={"/workforce/blood-bank/transfusion-reactions?record="+encodeURIComponent(x.unitRef)} actionLabel={t.rxOpen}/>)}</CriticalAlerts>}
  {reactions===null&&<p role="alert">{t.rxUnread}</p>}
  <h3>{t.request}</h3>
  <Field id="txr-pt" label={t.patient}><select id="txr-pt" className={cx.in} value={patient} disabled={busy} onChange={e=>pickPatient(e.target.value)}><option value="">{t.choose}</option>{patients.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></Field>
  <Field id="txr-p" label={t.product}><select id="txr-p" className={cx.in} value={product} onChange={e=>setProduct(e.target.value)}>{PRODUCTS.map((x,i)=><option key={x} value={x}>{t.products[i]}</option>)}</select></Field>
  <Field id="txr-u" label={t.units}><select id="txr-u" className={cx.in} value={units} onChange={e=>setUnits(e.target.value)}>{["1","2","3","4"].map(x=><option key={x}>{x}</option>)}</select></Field>
  <Field id="txr-g" label={t.urgency}><select id="txr-g" className={cx.in} value={urgency} onChange={e=>setUrgency(e.target.value)}>{URGENCY.map((x,i)=><option key={x} value={x}>{t.urg[i]}</option>)}</select></Field>
  <Field id="txr-h" label={t.hb}><input id="txr-h" className={cx.in} inputMode="decimal" value={hb} onChange={e=>setHb(e.target.value)}/></Field>
  <Field id="txr-w" label={t.why}><textarea id="txr-w" className={cx.in} rows={2} value={why} onChange={e=>setWhy(e.target.value)} maxLength={1000}/></Field>
  <label><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> {t.consent}</label>
  {urgency==="EMERGENCY"&&<label><input type="checkbox" checked={now} aria-describedby="txr-now-help" onChange={e=>setNow(e.target.checked)}/> {t.now}</label>}
  {urgency==="EMERGENCY"&&<p id="txr-now-help">{t.nowHelp}</p>}
  {urgency==="EMERGENCY"&&now&&<Field id="txr-nw" label={t.nowWhy}><textarea id="txr-nw" className={cx.in} rows={2} value={nowWhy} onChange={e=>setNowWhy(e.target.value)} maxLength={500}/></Field>}
  {msg&&<p role="status">{msg}</p>}
  <Acts><Btn primary icon={Check} busy={busy} onClick={()=>void submit()}>{t.send}</Btn><Btn onClick={onClose}>{t.close}</Btn></Acts>
 </Drawer>;
}
