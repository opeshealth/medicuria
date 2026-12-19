"use client";
/**
 * The drawn Transfusion request (2-doctor.html yTx "Request" card): Product, Units, Urgency, Haemoglobin, Why it is needed, consent, Send request.
 * Sends to the blood bank through POST /api/blood-bank/proxy/requests (operations-core M15 V600, m15:request). One command id per intent is kept
 * until the server answers, so a retry after a lost reply never makes a second request.
 */
import {useRef,useState} from "react";
import {Check} from "lucide-react";
import {uuidV4} from "../../../../lib/uuid";
import {api as bloodApi} from "../../../../lib/blood-bank/client";
import {Acts,Btn,Drawer,Field,cx,type Lang} from "./Kit";

export type BloodRequest={requestId:string;patientRef:string;product:string;units:number;urgency:string;status:string;version:number;createdAt:string};
const PRODUCTS=["PACKED_RED_CELLS","WHOLE_BLOOD","PLATELETS","PLASMA"] as const;
const URGENCY=["ROUTINE","URGENT","EMERGENCY"] as const;
const REQ={
 en:{title:"Transfusion",request:"Request",patient:"Patient *",choose:"Choose…",product:"Product",products:["Packed red cells","Whole blood","Platelets","Plasma"],units:"Units",urgency:"Urgency",urg:["Routine","Urgent","Emergency"],
  hb:"Haemoglobin g/dL",why:"Why it is needed *",consent:"Patient consented after risks were explained",send:"Send request",close:"Close",
  sent:"Sent to the blood bank.",refused:"Not sent: ",need:"Choose the patient and write why it is needed.",badHb:"Haemoglobin must be a number from 0 to 30."},
 fr:{title:"Transfusion",request:"Demande",patient:"Patient *",choose:"Choisir…",product:"Produit",products:["Culot globulaire","Sang total","Plaquettes","Plasma"],units:"Unités",urgency:"Urgence",urg:["Routine","Urgente","Extrême urgence"],
  hb:"Hémoglobine g/dL",why:"Motif de la demande *",consent:"Le patient a consenti après explication des risques",send:"Envoyer la demande",close:"Fermer",
  sent:"Envoyée à la banque de sang.",refused:"Non envoyée : ",need:"Choisissez le patient et indiquez le motif.",badHb:"L’hémoglobine doit être un nombre entre 0 et 30."},
} as const;

export function TransfusionRequestDrawer({lang,onClose,patients,onSent}:{lang:Lang;onClose:()=>void;patients:{id:string;label:string}[];onSent?:()=>void}){
 const t=REQ[lang];
 const [patient,setPatient]=useState(""),[product,setProduct]=useState<string>(PRODUCTS[0]),[units,setUnits]=useState("1"),[urgency,setUrgency]=useState<string>(URGENCY[0]);
 const [hb,setHb]=useState(""),[why,setWhy]=useState(""),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[msg,setMsg]=useState<string|null>(null);
 const pending=useRef<Record<string,string>>({});
 const submit=async()=>{
  if(!patient||why.trim().length<3){setMsg(t.need);return;}
  const h=hb.trim()?Number(hb.replace(",",".")):null;
  if(h!==null&&(!Number.isFinite(h)||h<0||h>30)){setMsg(t.badHb);return;}
  const body={patientRef:patient,product,units:Number(units),urgency,haemoglobin:h,indication:why.trim(),consentRecorded:consent};
  const intent=JSON.stringify(body);
  const commandId=pending.current[intent]??(pending.current[intent]=uuidV4());
  setBusy(true);
  const r=await bloodApi<BloodRequest>("POST","requests",{body:{...body,commandId}});
  setBusy(false);
  if(r.ok||(r.status>0&&r.status<500))delete pending.current[intent];
  if(r.ok){setMsg(t.sent);onSent?.();}else setMsg(t.refused+r.error);
 };
 return <Drawer title={t.title} onClose={onClose} lang={lang}>
  <h3>{t.request}</h3>
  <Field id="txr-pt" label={t.patient}><select id="txr-pt" className={cx.in} value={patient} onChange={e=>setPatient(e.target.value)}><option value="">{t.choose}</option>{patients.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></Field>
  <Field id="txr-p" label={t.product}><select id="txr-p" className={cx.in} value={product} onChange={e=>setProduct(e.target.value)}>{PRODUCTS.map((x,i)=><option key={x} value={x}>{t.products[i]}</option>)}</select></Field>
  <Field id="txr-u" label={t.units}><select id="txr-u" className={cx.in} value={units} onChange={e=>setUnits(e.target.value)}>{["1","2","3","4"].map(x=><option key={x}>{x}</option>)}</select></Field>
  <Field id="txr-g" label={t.urgency}><select id="txr-g" className={cx.in} value={urgency} onChange={e=>setUrgency(e.target.value)}>{URGENCY.map((x,i)=><option key={x} value={x}>{t.urg[i]}</option>)}</select></Field>
  <Field id="txr-h" label={t.hb}><input id="txr-h" className={cx.in} inputMode="decimal" value={hb} onChange={e=>setHb(e.target.value)}/></Field>
  <Field id="txr-w" label={t.why}><textarea id="txr-w" className={cx.in} rows={2} value={why} onChange={e=>setWhy(e.target.value)} maxLength={1000}/></Field>
  <label><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> {t.consent}</label>
  {msg&&<p role="status">{msg}</p>}
  <Acts><Btn primary icon={Check} busy={busy} onClick={()=>void submit()}>{t.send}</Btn><Btn onClick={onClose}>{t.close}</Btn></Acts>
 </Drawer>;
}
