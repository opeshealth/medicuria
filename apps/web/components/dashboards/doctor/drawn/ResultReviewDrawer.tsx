"use client";
/**
 * "Result · name", as drawn (2-doctor.html detail()): the patient with the allergies, the result with its values, "What did you do?" for a critical one,
 * "Acknowledge and record, then next" / "Mark reviewed, then next", and the next steps (Prescribe, Repeat test, Call patient, Admit, Follow-up, Full record, Print).
 *
 * Acknowledging keeps the calls of the full screens, and the owner decides: laboratory critical value -> critical/{id}/acknowledge, laboratory report ->
 * reports/{latest}/acknowledge, imaging -> each open critical alert, then reports/{version}/acknowledge. A blood bank result has no acknowledgement of its own.
 * Only after that is the review kept for the Reviewed tab (clinical-core V1172). A retry sends the same command ids, so nothing is recorded twice.
 * The result itself, and its paper with the letterhead, are drawn by ResultReport.tsx.
 * The read-back tick is the owners' own rule for critical values: the doctor states it, this page never states it for them.
 */
import {sendSave} from "../../../../lib/answer-lost";
import {PhoneInput} from "../../../ui/PhoneInput";
import {useEffect,useRef,useState} from "react";
import {AlertTriangle,Bed,CalendarPlus,Check,ExternalLink,FlaskConical,Phone,Pill as PillIcon,Printer,Repeat,User} from "lucide-react";
import {bff,type Result} from "../../../../lib/clinical-bff";
import {imaging} from "../../../../lib/imaging/client";
import {intentIds} from "../../../../lib/uuid";
import {refusedMessage,serverMessage,stateLabel} from "../../../../lib/clinical/server-message";
import {rowFacts} from "../../../../lib/consultation/queue-row-words.mjs";
import {plainCode} from "../../../../lib/dashboards/plain-code";
import {recordNumber} from "../../../../lib/registry/patient-search";
import {phoneOf} from "../../../../lib/consultation/patient-card.mjs";
import type {AttributeItem} from "../../../../lib/registry/attributes";
import {showTime} from "../../../../lib/facility-profile";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {useModuleOn} from "../../../../lib/app-shell/viewer-access";
import {usePatientAllergyStatus} from "../../../../lib/allergies/use-patient-allergy";
import {allergyGapWords} from "../../../../lib/allergies/allergy-reading.mjs";
import type {PatientIdentity} from "../../../shared-pickers/pickers";
import {PatientTaskLink} from "../../../encounters/PatientTaskLink";
import {CALL_ANSWERS,callRecord,type CallAnswer} from "../../../../lib/patient-call-record.mjs";
import {useStaffNames} from "../../../notes/use-staff-names";
import {printDocument} from "../../../print/PrintPreview";
import {fill,text,type Desk,type ResultItem} from "../desk";
import {Acts,Btn,Drawer,Field,Ic,PatientWho,Pill,cx,type Lang} from "./Kit";
import {reportNote} from "../../../../lib/dashboards/doctor.mjs";
import {Facts,ImagingReport,LabReport,Lines,paperHead,readImaging,readLab,resultPaper,type ImagingData,type LabData} from "./ResultReport";

const TEXT={
 en:{title:"Result · {n}",mrn:"MRN",allergy:"Allergy: ",noAllergy:"No known allergy",critical:"Critical: {v}. Act and record what you did.",notValidated:"Not yet validated by the laboratory. You can act now; the same alert will show when it is validated.",notReleased:"Not released yet",replaced:"The laboratory replaced or withdrew this value. Read the order again.",reading:"Reading the result…",failed:"The result could not be read here. Open the full result.",
  test:"Test",result:"Result",did:"What did you do?",choose:"Choose an action…",readBack:"I read this critical result back and confirm it.",
  ack:"Acknowledge and record, then next",mark:"Mark reviewed, then next",needAction:"Choose what you did before acknowledging.",needRead:"Confirm that you read the critical result back.",notYours:"Only the doctor who was told, a doctor caring for this patient, or the escalation can acknowledge this result.",
  notKept:"The result is acknowledged, but it could not be added to your Reviewed list: ",retry:"Add to Reviewed",next:"Next result",reviewed:"Reviewed by you",
  rx:"Prescribe",repeat:"Repeat test",call:"Call patient",admit:"Admit",follow:"Follow-up",record:"Full record",print:"Print",full:"Open full result",grouping:"Blood group",crossmatch:"Cross-match",
  phone:"Phone",message:"Message",saveCall:"Record the call",callNot:"Write what you told the patient.",callDone:"Call recorded.",callHow:"What happened?",calls:{REACHED:"The patient was reached",NO_ANSWER:"No answer",MESSAGE_LEFT:"Message left",WRONG_NUMBER:"Wrong number"},callBad:"The number must be digits, with + ( ) . - or spaces.",refused:"Not recorded: "},
 fr:{title:"Résultat · {n}",mrn:"N° de dossier",allergy:"Allergie : ",noAllergy:"Aucune allergie connue",critical:"Critique : {v}. Agissez et notez ce que vous avez fait.",notValidated:"Pas encore validé par le laboratoire. Vous pouvez agir dès maintenant ; la même alerte indiquera la validation.",notReleased:"Pas encore libéré",replaced:"Le laboratoire a remplacé ou retiré cette valeur. Relisez la demande.",reading:"Lecture du résultat…",failed:"Le résultat n’a pas pu être lu ici. Ouvrez le résultat complet.",
  test:"Examen",result:"Résultat",did:"Qu’avez-vous fait ?",choose:"Choisir une action…",readBack:"J’ai relu ce résultat critique et je le confirme.",
  ack:"Accuser réception et noter, puis suivant",mark:"Marquer comme lu, puis suivant",needAction:"Choisissez ce que vous avez fait avant d’accuser réception.",needRead:"Confirmez que vous avez relu le résultat critique.",notYours:"Seul le médecin prévenu, un médecin qui suit ce patient, ou le relais peut accuser réception de ce résultat.",
  notKept:"L’accusé de réception est enregistré, mais le résultat n’a pas pu être ajouté à vos résultats examinés : ",retry:"Ajouter aux examinés",next:"Résultat suivant",reviewed:"Examiné par vous",
  rx:"Prescrire",repeat:"Refaire le test",call:"Appeler le patient",admit:"Hospitaliser",follow:"Suivi",record:"Dossier complet",print:"Imprimer",full:"Ouvrir le résultat complet",grouping:"Groupe sanguin",crossmatch:"Épreuve de compatibilité",
  phone:"Téléphone",message:"Message",saveCall:"Noter l’appel",callNot:"Écrivez ce que vous avez dit au patient.",callDone:"Appel noté.",callHow:"Que s’est-il passé ?",calls:{REACHED:"Le patient a répondu",NO_ANSWER:"Pas de réponse",MESSAGE_LEFT:"Message laissé",WRONG_NUMBER:"Mauvais numéro"},callBad:"Le numéro ne contient que des chiffres, + ( ) . - ou des espaces.",refused:"Non enregistré : "},
} as const;
type Row=Record<string,unknown>;
type Alert={id:string;version:number;may:boolean};
type Loaded={lab:LabData|null;img:ImagingData|null;/** The laboratory's latest released report, and whether it is already acknowledged. */report:{id:string;acknowledged:boolean}|null;alerts:Alert[]};
async function load(item:ResultItem):Promise<Loaded|null>{
 if(item.source==="BLOOD")return {lab:null,img:null,report:null,alerts:[]};
 if(item.source==="IMAGING"){
  // The version that was listed, so the doctor signs for exactly what is on the page.
  const img=await readImaging(item.sourceId,item.versionRef,item.notVerified);
  return img&&img!=="none"?{lab:null,img,report:null,alerts:img.alerts.filter(a=>a.status==="OPEN").map(a=>({id:String(a.alertId),version:Number(a.version),may:a.canAcknowledge===true}))}:null;
 }
 // A critical alert carries the code of its test only: the hospital's name is read with the result, so no paper is printed with the code.
 const lab=await readLab(item.sourceId,item.source==="LAB_CRITICAL");
 return lab&&{lab,img:null,report:lab.report?{id:String(lab.report.reportId).toLowerCase(),acknowledged:!!lab.report.acknowledgedAt}:null,alerts:[]};
}

export function ResultReviewDrawer({lang,item,who,desk,done,onClose,onReviewed}:{lang:Lang;item:ResultItem;who:PatientIdentity|undefined;desk:Desk;/** Set when it is opened from Reviewed. */done?:{action:string|null}|null;
 onClose:()=>void;onReviewed:(item:ResultItem)=>void}){
 const t=TEXT[lang],booking=useModuleOn("M02");
 const [data,setData]=useState<Loaded|null>(null),[phase,setPhase]=useState<"reading"|"ready"|"failed">("reading");
 const [did,setDid]=useState(""),[readBack,setReadBack]=useState(false),[busy,setBusy]=useState(false),[err,setErr]=useState(""),[owned,setOwned]=useState(false),[calling,setCalling]=useState(false);
 const ids=useRef(intentIds()),names=useStaffNames();
 const allergy=usePatientAllergyStatus(item.patientId,lang);
 // One read per result: the page mounts the drawer again (key) for the next one.
 useEffect(()=>{let live=true;
  // Each read that got no answer was asked once more by its own client (lib/read-again.mjs): not again here.
  void load(item).then(d=>{if(live){setData(d);setPhase(d?"ready":"failed");}});return()=>{live=false;};},[item]);
 const patient=who?.name??"—",facts=who&&!who.loading?rowFacts({administrativeSex:who.sex??null,ageYears:who.age,ageMonths:who.ageMonths,ageEstimated:who.ageEstimated},lang):"";
 const action=desk.reviewActions.find(a=>a.code===did),doneAction=done?.action?desk.reviewActions.find(a=>a.code===done.action)?.[lang]??stateLabel(done.action,lang):null;
 const blocked=item.critical&&(item.source==="LAB_CRITICAL"?!item.mayAcknowledge:!!data?.alerts.length&&data.alerts.some(a=>!a.may));
 /** One owner command; the id stays the same until the service gives a definite answer. */
 const send=async(route:string,body:Row,call:(route:string,body:Row,id:string)=>Promise<Result<unknown>>)=>{
  const intent=route+JSON.stringify(body),id=ids.current.id(intent),r=await call(route,{commandId:id,...body},id);
  ids.current.settle(intent,r.status);
  return r;
 };
 /** One laboratory command; the caller's command id travels as the retry key. */
 const lab=(route:string,body:Row,id:string)=>bff<unknown>("lab","POST",route,{body,idempotencyKey:id});
 const img=(route:string,body:Row)=>imaging<unknown>("POST",route,body);
 /** The owner's acknowledgement. Returns the refusal code, or null when every step answered. */
 const acknowledge=async():Promise<string|null>=>{
  const note=action?{note:action[lang]}:{};
  if(item.source==="LAB_CRITICAL"){const r=await send("critical/"+item.ownId+"/acknowledge",{readBackConfirmed:true,...note},lab);return r.ok?null:r.error;}
  if(item.source==="LAB"){
   // An order without a released report has nothing to acknowledge; a report someone already acknowledged keeps that record.
   if(!data?.report||data.report.acknowledged)return null;
   const r=await send("reports/"+data.report.id+"/acknowledge",{},lab);return r.ok?null:r.error;
  }
  if(item.source==="IMAGING"){
   for(const a of data?.alerts??[]){const r=await send("critical-alerts/"+a.id+"/acknowledge",{readBackConfirmed:true,expectedVersion:a.version,...note},img);if(!r.ok&&r.error!=="alert_closed")return r.error;}
   // Nobody verified the report yet: the doctor confirms the critical finding only, and the verified report comes back to the list for its own review.
   if(item.notVerified)return null;
   const r=await send("reports/"+item.versionRef+"/acknowledge",{},img);return r.ok?null:r.error;
  }
  return null;
 };
 /** Closes the review of a result. A critical one needs the action taken and the read-back, and is acknowledged at its service first; that step is not
  * repeated when only the second one failed. */
 const record=async()=>{
  if(!owned){
   if(item.critical&&!action){setErr(t.needAction);return;}
   if(item.critical&&!readBack){setErr(t.needRead);return;}
  }
  setBusy(true);setErr("");
  if(!owned){
   const refused=await acknowledge();
   if(refused){setErr(serverMessage(refused,lang));setBusy(false);return;}
   setOwned(true);
  }
  // The version that was listed: a result that arrived since, or a corrected report, is another version and comes back to the list.
  const version=item.notVerified?null:item.versionRef;
  const kept=await send("result-reviews",{source:item.source,sourceId:item.sourceId,...(version?{versionRef:version}:{}),patientId:item.patientId,resultName:item.name.slice(0,200),critical:item.critical,...(did?{actionCode:did}:{})},
   (route,body,id)=>bff<unknown>("beds","POST",route,{body,idempotencyKey:id}));
  setBusy(false);
  if(!kept.ok){setErr(refusedMessage(item.source==="BLOOD"?t.refused:t.notKept,kept.error,lang));return;}
  onReviewed(item);
 };
 // Validated values the laboratory has not released, also beside an earlier report: the doctor sees them, and is told so.
 const unreleased=item.unreleased||!!data?.lab?.unreleased.length;
 const screen=item.source==="IMAGING"?"M12-S01":item.source==="LAB_CRITICAL"?"M11-S08":"M11-S09";
 // The name of the test in words. What is recorded (resultName) keeps the listed one, so a repeated press stays the same command.
 const alertCode=item.source==="LAB_CRITICAL"?text(data?.lab?.critical?.find(n=>String(n.notificationId).toLowerCase()===item.ownId)?.testCode):null;
 const itemName=item.source!=="LAB_CRITICAL"?item.name:data?.lab?.tests[alertCode??item.name]??plainCode(item.name,lang);
 const title=fill(t.title,{n:patient}),head=paperHead(lang,data?.lab??null,data?.img??null,names);
 // What the page says about the result, and the result: the same on the screen and on the paper.
 const result=(print:boolean)=><>
   {item.critical&&<p data-read-first=""><Pill tone="crit" icon={AlertTriangle}>{fill(t.critical,{v:item.value??text(data?.img?.study.impression)??itemName})}</Pill></p>}
   {item.state==="NOT_VALIDATED"&&<p data-not-released="" className={cx.note}><Ic icon={AlertTriangle}/> {t.notValidated}</p>}
   {item.state==="REPLACED"&&<p className={cx.note} role="alert"><Ic icon={AlertTriangle}/> {t.replaced}</p>}
   {reportNote(item,lang)&&<p data-not-verified=""><Pill tone="warn" icon={AlertTriangle}>{reportNote(item,lang)}</Pill></p>}
   {unreleased&&<p data-not-released=""><Pill tone="warn" icon={AlertTriangle}>{t.notReleased}</Pill></p>}
   {data&&item.blood&&<Lines head={[t.test,t.result]} rows={[[item.blood.kind==="GROUPING"?t.grouping:t.crossmatch,<b key="v">{item.blood.value}</b>]]}/>}
   {!print&&data&&<Facts rows={head.facts}/>}
   {data?.img&&<ImagingReport lang={lang} data={data.img} names={names}/>}
   {data?.lab&&<LabReport lang={lang} data={data.lab} names={names} paper={print}/>}</>;
 const allergyLine=allergy.status==="present"?t.allergy+allergy.summary:allergy.status==="none"?t.noAllergy:allergyGapWords(allergy.why,lang);
 // "Print": the paper is shown first, as drawn, with the hospital's letterhead.
 const print=()=>printDocument(resultPaper({lang,...head,who,patientId:item.patientId,children:<><p><b>{itemName}</b> · {item.dept+(item.at?" · "+showTime(item.at):"")}<br/>{allergyLine}</p>{result(true)}</>,
  record:{kind:item.source==="IMAGING"?"IMAGING_REPORT":item.source==="BLOOD"?"RESULT":"LAB_RESULT",ref:item.sourceId,version:Number(data?.lab?.report?.reportVersion??data?.img?.study.versionNo??1)||1,name:itemName}}),lang);
 return <Drawer title={title} onClose={onClose} width={860} lang={lang}>
   <PatientWho who={who} lang={lang} line={[facts,t.mrn+" "+recordNumber(item.patientId)].filter(Boolean).join(" · ")}/>
   <p><Pill tone={allergy.status==="present"?"urg":allergy.status==="none"?"ok":"warn"} icon={AlertTriangle}>{allergyLine}</Pill></p>
   <p><b>{itemName}</b><br/><small>{item.dept+(item.at?" · "+showTime(item.at):"")}</small></p>
   {phase==="reading"&&<p role="status">{t.reading}</p>}
   {phase==="failed"&&<p role="alert">{t.failed}</p>}
   {result(false)}
  <div className={cx.gap10}/>
  {done?<p><Pill tone="ok" icon={Check}>{t.reviewed+(doneAction?" · "+doneAction:"")}</Pill></p>:<>
   {item.critical&&!owned&&<>
    <Field id="rr-did" label={t.did}><select id="rr-did" className={cx.in} value={did} onChange={e=>setDid(e.target.value)}><option value="">{t.choose}</option>{desk.reviewActions.map(a=><option key={a.code} value={a.code}>{a[lang]}</option>)}</select></Field>
    <p><label htmlFor="rr-read"><input id="rr-read" type="checkbox" checked={readBack} onChange={e=>setReadBack(e.target.checked)}/> {t.readBack}</label></p></>}
   {err&&<p className={cx.note} role="alert">{err}</p>}
   {phase==="ready"&&<Acts><Btn primary wide tall icon={Check} busy={busy} why={blocked&&!owned?t.notYours:null} onClick={()=>void record()}>{owned?t.retry:item.critical?t.ack:t.mark}</Btn>
    {/* The clinical acknowledgement is done; only the doctor's own list failed, so the doctor can go on. */}
    {owned&&<Btn onClick={()=>onReviewed(item)}>{t.next}</Btn>}</Acts>}
  </>}
  <Acts>
   <PatientTaskLink screen="M08-S03" patient={item.patientId} className={cx.sm}><Ic icon={PillIcon}/>{t.rx}</PatientTaskLink>
   <PatientTaskLink screen={item.source==="IMAGING"?"M12-S02":"M11-S02"} patient={item.patientId} className={cx.sm}><Ic icon={Repeat}/>{t.repeat}</PatientTaskLink>
   <Btn icon={Phone} onClick={()=>setCalling(v=>!v)}>{t.call}</Btn>
   <PatientTaskLink screen="M04-S03" patient={item.patientId} className={cx.sm}><Ic icon={Bed}/>{t.admit}</PatientTaskLink>
   {booking&&<PatientTaskLink screen="M02-S04" patient={item.patientId} query={{view:"book"}} className={cx.sm}><Ic icon={CalendarPlus}/>{t.follow}</PatientTaskLink>}
   <PatientTaskLink screen="M01-S03" patient={item.patientId} className={cx.sm}><Ic icon={User}/>{t.record}</PatientTaskLink>
   {phase==="ready"&&<Btn icon={Printer} onClick={print}>{t.print}</Btn>}
   {item.source==="BLOOD"?<Btn icon={FlaskConical} href={screenPath("M15-S03")}>{t.full}</Btn>
    :<PatientTaskLink screen={screen} patient={item.patientId} order={item.source==="LAB"?item.sourceId:undefined} className={cx.sm}><Ic icon={ExternalLink}/>{t.full}</PatientTaskLink>}
  </Acts>
  {calling&&<CallBack lang={lang} patientId={item.patientId} what={itemName}/>}
 </Drawer>;
}

/** "Call patient": one call record (V800: whether the patient was reached, what was said, the number dialled, the result it was about); a retry sends the same command id. */
function CallBack({lang,patientId,what}:{lang:Lang;patientId:string;what:string}){
 const t=TEXT[lang],ids=useRef(intentIds());
 const [phone,setPhone]=useState(""),[msg,setMsg]=useState(""),[outcome,setOutcome]=useState<CallAnswer>("REACHED"),[busy,setBusy]=useState(false),[said,setSaid]=useState(""),[err,setErr]=useState("");
 // The number on the registration record, when this doctor may read it (the registry decides). What was typed meanwhile stays; every number can be changed.
 useEffect(()=>{
  let live=true;
  void bff<{items:AttributeItem[]}>("registry","GET","attributes/"+patientId).then(r=>{
   if(!live||!r.ok||!Array.isArray(r.data?.items))return;
   // The registry lists the oldest first: the newest number of the patient is the one to call.
   const known=phoneOf(r.data.items.filter(i=>i.kind==="CONTACT").map(i=>({use:i.code,labelEn:null,labelFr:null,value:i.fields.value??null})).reverse());
   if(known)setPhone(p=>p||known);
  });
  return()=>{live=false;};
 },[patientId]);
 /** Records a phone call to the patient (what was said, the number dialled). The same words keep their command id until a definite answer. */
 const record=async()=>{
  const n=phone.trim();
  if(outcome==="REACHED"&&!msg.trim()){setErr(t.callNot);return;}
  if(n&&!/^[+0-9][0-9 ().-]{4,39}$/.test(n)){setErr(t.callBad);return;}
  const body=callRecord({patientId,outcome,message:msg,regarding:what,phone:n});
  const intent=JSON.stringify(body),commandId=ids.current.id(intent);
  setBusy(true);setErr("");setSaid("");
  try{
   const r=await sendSave("patient_calls","/api/clinical/triage/patient-calls",{body:{commandId,...body},key:commandId,noKeyHeader:true});
   ids.current.settle(intent,r.status);
   if(r.ok){setMsg("");setSaid(t.callDone);}
   else setErr(refusedMessage(t.refused,r.code,lang));
  }
  finally{setBusy(false);}
 };
 return <>
  <Field id="rr-ph" label={t.phone}><PhoneInput id="rr-ph" className={cx.in} maxLength={40} value={phone} onValueChange={setPhone}/></Field>
  <Field id="rr-how" label={t.callHow}><select id="rr-how" className={cx.in} value={outcome} onChange={e=>setOutcome(e.target.value as CallAnswer)}>{CALL_ANSWERS.map(a=><option key={a} value={a}>{t.calls[a]}</option>)}</select></Field>
  <Field id="rr-msg" label={t.message}><textarea id="rr-msg" className={cx.in} maxLength={1000} value={msg} onChange={e=>setMsg(e.target.value)}/></Field>
  {err&&<p className={cx.note} role="alert">{err}</p>}
  <p className={cx.note} role="status">{said}</p>
  <Acts><Btn primary icon={Check} busy={busy} onClick={()=>void record()}>{t.saveCall}</Btn></Acts>
 </>;
}
