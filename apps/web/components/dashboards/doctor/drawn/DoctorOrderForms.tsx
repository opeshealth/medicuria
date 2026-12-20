"use client";
/**
 * Drawn order forms of 2-doctor.html (menu "Orders & prescriptions", 18 Dec 2026): "Hold or cancel a medicine" (Stops further doses;
 * Patient, Medicine, Action Hold/Cancel, Reason; Confirm) through the existing M08 order transition, "Bedside transfusion check" (Two people
 * check before transfusion; Patient, Unit number, Patient identity checked, Second checker; Confirm check), and the result review
 * dialog's "Order a repeat test" and "Call the patient back". The bedside check uses the M15 unit action BEDSIDE_CHECK. Where no service exists the form says "Not connected" and stores nothing.
 */
import {useEffect,useRef,useState} from "react";
import {Check,FlaskConical,Phone} from "lucide-react";
import {medicationCall} from "../../../../lib/medication/client";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {uuidV4} from "../../../../lib/uuid";
import {PatientTaskLink} from "../../../encounters/PatientTaskLink";
import {api as bloodApi,ref as unitRefPattern,type Unit} from "../../../../lib/blood-bank/client";
import {readWristband} from "../../../../lib/blood-bank/bedside";
import {NotConnected} from "../DrawnMore";
import {csrfHeader} from "../../../../lib/clinical-bff";
import {Acts,Btn,Drawer,Field,cx,type Lang} from "./Kit";

const TEXT={
 en:{hold:"Hold or cancel a medicine",holdLine:"Stops further doses",medicine:"Medicine",action:"Action",holdW:"Hold",cancelW:"Cancel",reason:"Reason",confirm:"Confirm",
  choose:"Choose…",noOrders:"No open medicine order could be read.",saved:"Recorded.",refused:"Not recorded: ",needAll:"Choose the medicine and the reason.",
  reasons:{ADVERSE_REACTION:"Adverse reaction",CLINICAL_DECISION:"Clinical decision",PATIENT_REQUEST:"Patient request",DUPLICATE_ORDER:"Duplicate order"},
  tx:"Bedside transfusion check",txLine:"Two people check before transfusion",patient:"Patient",unit:"Unit number",idChecked:"Patient identity checked",yes:"Yes",no:"No",second:"Second checker",confirmCheck:"Confirm check",
  txNot:"Not connected: the doctor's bedside check has no service of its own yet. The blood bank's bedside verification records it.",scanBand:"Scan the wristband",scanUnit:"Scan the unit label",noUnit:"No issued unit carries this number.",needYes:"Check the patient's identity first.",badBand:"The wristband could not be read; scan again.",mismatch:"Stop: the wristband does not match the patient the unit was reserved for.",checks:"Checks recorded: ",openTx:"Open bedside transfusion verification",
  review:"Review result",repeat:"Order a repeat test",call:"Call the patient back",phone:"Phone",message:"Message",record:"Record the call",
  callNot:"Write what you told the patient.",callDone:"Call recorded.",callBad:"The number must be digits, with + ( ) . - or spaces.",close:"Close"},
 fr:{hold:"Suspendre ou annuler un médicament",holdLine:"Arrête les prises suivantes",medicine:"Médicament",action:"Action",holdW:"Suspendre",cancelW:"Annuler",reason:"Motif",confirm:"Confirmer",
  choose:"Choisir…",noOrders:"Aucune prescription ouverte n’a pu être lue.",saved:"Enregistré.",refused:"Non enregistré : ",needAll:"Choisissez le médicament et le motif.",
  reasons:{ADVERSE_REACTION:"Réaction indésirable",CLINICAL_DECISION:"Décision clinique",PATIENT_REQUEST:"Demande du patient",DUPLICATE_ORDER:"Prescription en double"},
  tx:"Contrôle transfusionnel au lit",txLine:"Deux personnes contrôlent avant la transfusion",patient:"Patient",unit:"Numéro de poche",idChecked:"Identité du patient vérifiée",yes:"Oui",no:"Non",second:"Second contrôleur",confirmCheck:"Confirmer le contrôle",
  txNot:"Non connecté : le contrôle au lit du médecin n’a pas encore de service. La vérification au lit de la banque de sang l’enregistre.",scanBand:"Scanner le bracelet",scanUnit:"Scanner l’étiquette de la poche",noUnit:"Aucune poche délivrée ne porte ce numéro.",needYes:"Vérifiez d’abord l’identité du patient.",badBand:"Le bracelet n’a pas pu être lu ; scannez à nouveau.",mismatch:"Arrêt : le bracelet ne correspond pas au patient pour qui la poche est réservée.",checks:"Contrôles enregistrés : ",openTx:"Ouvrir la vérification transfusionnelle au lit",
  review:"Revoir le résultat",repeat:"Demander un nouveau test",call:"Rappeler le patient",phone:"Téléphone",message:"Message",record:"Noter l’appel",
  callNot:"Écrivez ce que vous avez dit au patient.",callDone:"Appel noté.",callBad:"Le numéro ne contient que des chiffres, + ( ) . - ou des espaces.",close:"Fermer"},
} as const;

type Order={orderId:string;version:number;medication:string;status:string};

export function HoldMedicineDrawer({lang,onClose}:{lang:Lang;onClose:()=>void}){
 const t=TEXT[lang];
 const [orders,setOrders]=useState<Order[]|null>(null),[id,setId]=useState(""),[act,setAct]=useState<"HOLD"|"CANCEL">("HOLD"),[why,setWhy]=useState(""),[msg,setMsg]=useState<string|null>(null),[busy,setBusy]=useState(false);
 const pending=useRef<Record<string,string>>({});
 useEffect(()=>{let live=true;void medicationCall<{items?:Order[]}>("GET","worklist").then(r=>{if(live)setOrders(r.ok?(r.data.items??[]).filter(o=>o&&typeof o.orderId==="string"):[]);});return()=>{live=false;};},[]);
 const submit=async()=>{
  const o=orders?.find(x=>x.orderId===id);
  if(!o||!why){setMsg(t.needAll);return;}
  const body={ifVersion:o.version,action:act,reasonCode:why,effectiveAt:new Date().toISOString()};
  const intent=o.orderId+JSON.stringify({...body,effectiveAt:""});
  const commandId=pending.current[intent]??(pending.current[intent]=uuidV4());
  setBusy(true);
  const r=await medicationCall("POST","transition/"+o.orderId,{commandId,...body});
  setBusy(false);
  if(r.ok||(r.status>0&&r.status<500))delete pending.current[intent];
  setMsg(r.ok?t.saved:t.refused+r.error);
 };
 return <Drawer title={t.hold} onClose={onClose} lang={lang}>
  <p>{t.holdLine}</p>
  {orders&&!orders.length&&<NotConnected>{t.noOrders}</NotConnected>}
  <Field id="hm-med" label={t.medicine+" *"}><select id="hm-med" className={cx.in} value={id} onChange={e=>setId(e.target.value)}><option value="">{t.choose}</option>{(orders??[]).map(o=><option key={o.orderId} value={o.orderId}>{o.medication}</option>)}</select></Field>
  <Field id="hm-act" label={t.action}><select id="hm-act" className={cx.in} value={act} onChange={e=>setAct(e.target.value as "HOLD"|"CANCEL")}><option value="HOLD">{t.holdW}</option><option value="CANCEL">{t.cancelW}</option></select></Field>
  <Field id="hm-why" label={t.reason+" *"}><select id="hm-why" className={cx.in} value={why} onChange={e=>setWhy(e.target.value)}><option value="">{t.choose}</option>{Object.entries(t.reasons).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></Field>
  {msg&&<p role="status">{msg}</p>}
  <Acts><Btn primary icon={Check} busy={busy} onClick={()=>void submit()}>{t.confirm}</Btn><Btn onClick={onClose}>{t.close}</Btn></Acts>
 </Drawer>;
}

/** Bedside transfusion check through the existing M15 unit action BEDSIDE_CHECK (permission m15:bedside_verify, checked by the service).
 * The unit is found among issued units by its scanned label; the service compares the wristband with the reservation and refuses a mismatch.
 * Each person records their own check; the second checker field shows how many checks the service has counted. */
export function TransfusionCheckDrawer({lang,onClose}:{lang:Lang;onClose:()=>void}){
 const t=TEXT[lang];
 const [units,setUnits]=useState<Unit[]|null>(null),[band,setBand]=useState(""),[unitRef,setUnitRef]=useState(""),[idOk,setIdOk]=useState(""),[msg,setMsg]=useState<string|null>(null),[busy,setBusy]=useState(false),[tick,setTick]=useState(0);
 const pending=useRef<Record<string,string>>({});
 useEffect(()=>{let live=true;void bloodApi<Unit[]>("GET","units",{query:{limit:200,state:"ISSUED"}}).then(r=>{if(live)setUnits(r.ok&&Array.isArray(r.data)?r.data.filter(u=>u&&typeof u.unitId==="string"):[]);});return()=>{live=false;};},[tick]);
 const unit=(units??[]).find(u=>u.unitRef.toLowerCase()===unitRef.trim().toLowerCase())??null;
 const submit=async()=>{
  if(idOk!=="yes"){setMsg(t.needYes);return;}
  const w=readWristband(band);
  if(w.kind!=="patient"){setMsg(t.badBand);return;}
  if(!unitRefPattern.test(unitRef.trim())||!unit){setMsg(t.noUnit);return;}
  const body={action:"BEDSIDE_CHECK",expectedVersion:unit.version,scannedUnitRef:unitRef.trim(),scannedPatientRef:w.patientId};
  const intent=unit.unitId+JSON.stringify(body);
  const commandId=pending.current[intent]??(pending.current[intent]=uuidV4());
  setBusy(true);
  const r=await bloodApi<Unit>("POST","action/"+unit.unitId,{body:{...body,commandId}});
  setBusy(false);
  if(r.ok||(r.status>0&&r.status<500))delete pending.current[intent];
  setMsg(r.ok?t.saved:r.error==="bedside_identity_mismatch"?t.mismatch:t.refused+r.error);
  setTick(n=>n+1);
 };
 return <Drawer title={t.tx} onClose={onClose} lang={lang}>
  <p>{t.txLine}</p>
  <Field id="tx-p" label={t.patient}><input id="tx-p" className={cx.in} value={band} placeholder={t.scanBand} autoComplete="off" onChange={e=>setBand(e.target.value)}/></Field>
  <Field id="tx-u" label={t.unit}><input id="tx-u" className={cx.in} value={unitRef} placeholder={t.scanUnit} autoComplete="off" onChange={e=>setUnitRef(e.target.value)}/></Field>
  <Field id="tx-i" label={t.idChecked}><select id="tx-i" className={cx.in} value={idOk} onChange={e=>setIdOk(e.target.value)}><option value="">{t.choose}</option><option value="yes">{t.yes}</option><option value="no">{t.no}</option></select></Field>
  <Field id="tx-s" label={t.second}><input id="tx-s" className={cx.in} readOnly value={unit?t.checks+(unit.reservation?.bedsideChecksPassed??0):""}/></Field>
  {msg&&<p role="status">{msg}</p>}
  <Acts><Btn primary icon={Check} busy={busy} onClick={()=>void submit()}>{t.confirmCheck}</Btn><Btn href={screenPath("M15-S05")}>{t.openTx}</Btn></Acts>
 </Drawer>;
}

/** The drawn Transfusion request now sends to the blood bank (operations-core M15 V600/V630); it lives in TransfusionRequestForm. */
export {TransfusionRequestDrawer} from "./TransfusionRequestForm";

/** The result review dialog's further actions: the repeat test goes through the existing laboratory order screen for this patient. */
export function ResultReviewDrawer({lang,patientId,what,onClose}:{lang:Lang;patientId:string;what:string;onClose:()=>void}){
 const t=TEXT[lang],[call,setCall]=useState(false);
 const [phone,setPhone]=useState(""),[msg,setMsg]=useState(""),[busy,setBusy]=useState(false),[said,setSaid]=useState(""),[err,setErr]=useState("");
 const cmd=useRef<{key:string;id:string}|null>(null);
 /** V800: one call record (outcome REACHED, what was said, the number dialled, the result it was about); a retry resends the same command id. */
 const record=async()=>{
  const m=msg.trim(),n=phone.trim();
  if(!m){setErr(t.callNot);return;}
  if(n&&!/^[+0-9][0-9 ().-]{4,39}$/.test(n)){setErr(t.callBad);return;}
  const body={patientId:patientId.toLowerCase(),outcome:"REACHED",message:m.slice(0,1000),...(what.trim()?{regarding:what.trim().slice(0,200)}:{}),...(n?{numberDialled:n}:{})};
  const key=JSON.stringify(body);if(cmd.current?.key!==key)cmd.current={key,id:uuidV4()};
  setBusy(true);setErr("");setSaid("");
  try{
   const r=await fetch("/api/clinical/triage/patient-calls",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},credentials:"same-origin",cache:"no-store",redirect:"error",body:JSON.stringify({commandId:cmd.current.id,...body})});
   if(r.ok){cmd.current=null;setMsg("");setSaid(t.callDone);}
   else{const j=await r.json().catch(()=>null) as {code?:string}|null;setErr(t.refused+(j?.code??String(r.status)));}
  }catch{setErr(t.refused+"network");}
  finally{setBusy(false);}
 };
 return <Drawer title={t.review+" · "+what} onClose={onClose} lang={lang}>
  <Acts>
   <PatientTaskLink screen="M11-S02" patient={patientId} className="button-primary"><FlaskConical aria-hidden="true"/>{t.repeat}</PatientTaskLink>
   <Btn icon={Phone} onClick={()=>setCall(true)}>{t.call}</Btn>
  </Acts>
  {call&&<>
   <Field id="rr-ph" label={t.phone}><input id="rr-ph" className={cx.in} type="tel" inputMode="tel" maxLength={40} value={phone} onChange={e=>setPhone(e.target.value)}/></Field>
   <Field id="rr-msg" label={t.message}><textarea id="rr-msg" className={cx.in} maxLength={1000} value={msg} onChange={e=>setMsg(e.target.value)}/></Field>
   {err&&<p className={cx.note} role="alert">{err}</p>}
   <p className={cx.note} role="status">{said}</p>
   <Acts><Btn primary icon={Check} busy={busy} onClick={()=>void record()}>{t.record}</Btn></Acts>
  </>}
 </Drawer>;
}
