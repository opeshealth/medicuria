"use client";
/**
 * "Result · name", as drawn (2-doctor.html detail()): the patient with the allergies, the result with its values, "What did you do?" for a critical one,
 * "Acknowledge and record, then next" / "Mark reviewed, then next", and the next steps (Prescribe, Repeat test, Call patient, Admit, Follow-up, Full record, Print).
 *
 * Acknowledging keeps the calls of the full screens, and the owner decides: laboratory critical value -> critical/{id}/acknowledge, laboratory report ->
 * reports/{latest}/acknowledge, imaging -> each open critical alert, then reports/{version}/acknowledge. A blood bank result has no acknowledgement of its own.
 * Only after that is the review kept for the Reviewed tab (clinical-core V1172). A retry sends the same command ids, so nothing is recorded twice.
 * The read-back tick is the owners' own rule for critical values: the doctor states it, this page never states it for them.
 */
import {useEffect,useRef,useState,type ReactNode} from "react";
import {AlertTriangle,Bed,CalendarPlus,Check,ExternalLink,FlaskConical,Phone,Pill as PillIcon,Printer,Repeat,User} from "lucide-react";
import {bff,csrfHeader,type Result} from "../../../../lib/clinical-bff";
import {imaging} from "../../../../lib/imaging/client";
import {intentIds} from "../../../../lib/uuid";
import {serverMessage,stateLabel} from "../../../../lib/clinical/server-message";
import {plainCode} from "../../../../lib/dashboards/plain-code";
import {criticalGap} from "../../../../lib/lab/critical-check.mjs";
import {rowFacts} from "../../../../lib/consultation/queue-row-words.mjs";
import {recordNumber} from "../../../../lib/registry/patient-search";
import {showTime} from "../../../../lib/facility-profile";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {useModuleOn} from "../../../../lib/app-shell/viewer-access";
import {usePatientAllergyStatus} from "../../../../lib/allergies/use-patient-allergy";
import {allergyGapWords} from "../../../../lib/allergies/allergy-reading.mjs";
import type {PatientIdentity} from "../../../shared-pickers/pickers";
import {PatientTaskLink} from "../../../encounters/PatientTaskLink";
import {CALL_ANSWERS,callRecord,type CallAnswer} from "../../../../lib/patient-call-record.mjs";
import {emptyLineWord,notReported,type EmptyLine} from "../../../lab/lab-workflow";
import {printElement} from "../../../consultation/print-document";
import {fill,text,type Desk,type ResultItem} from "../desk";
import {Acts,Btn,Drawer,Field,Ic,PatientWho,Pill,cx,type Lang,type Tone} from "./Kit";

const TEXT={
 en:{title:"Result · {n}",mrn:"MRN",allergy:"Allergy: ",noAllergy:"No known allergy",critical:"Critical: {v}. Act and record what you did.",notValidated:"Not yet validated by the laboratory. You can act now; the same alert will show when it is validated.",notReleased:"Not released yet",replaced:"The laboratory replaced or withdrew this value. Read the order again.",reading:"Reading the result…",failed:"The result could not be read here. Open the full result.",
  test:"Test",result:"Result",range:"Normal range",unit:"Unit",flag:"Flag",below:"Below {v}",above:"Above {v}",report:"Report",detail:"Detail",findings:"Findings",conclusion:"Conclusion",compared:"Compared with",earlier:"Earlier: ",noEarlier:"No earlier result",
  unverified:"{n} value(s) are not verified yet and are not shown.",none:"No verified value is recorded.",notEvaluated:"No range set",normal:"Normal",high:"High",low:"Low",outside:"Out of range",did:"What did you do?",choose:"Choose an action…",readBack:"I read this critical result back and confirm it.",
  ack:"Acknowledge and record, then next",mark:"Mark reviewed, then next",needAction:"Choose what you did before acknowledging.",needRead:"Confirm that you read the critical result back.",notYours:"Only the doctor who was told, a doctor caring for this patient, or the escalation can acknowledge this result.",
  notKept:"The result is acknowledged, but it could not be added to your Reviewed list: ",retry:"Add to Reviewed",next:"Next result",reviewed:"Reviewed by you",
  rx:"Prescribe",repeat:"Repeat test",call:"Call patient",admit:"Admit",follow:"Follow-up",record:"Full record",print:"Print",full:"Open full result",grouping:"Blood group",crossmatch:"Cross-match",
  phone:"Phone",message:"Message",saveCall:"Record the call",callNot:"Write what you told the patient.",callDone:"Call recorded.",callHow:"What happened?",calls:{REACHED:"The patient was reached",NO_ANSWER:"No answer",MESSAGE_LEFT:"Message left",WRONG_NUMBER:"Wrong number"},callBad:"The number must be digits, with + ( ) . - or spaces.",refused:"Not recorded: "},
 fr:{title:"Résultat · {n}",mrn:"N° de dossier",allergy:"Allergie : ",noAllergy:"Aucune allergie connue",critical:"Critique : {v}. Agissez et notez ce que vous avez fait.",notValidated:"Pas encore validé par le laboratoire. Vous pouvez agir dès maintenant ; la même alerte indiquera la validation.",notReleased:"Pas encore libéré",replaced:"Le laboratoire a remplacé ou retiré cette valeur. Relisez la demande.",reading:"Lecture du résultat…",failed:"Le résultat n’a pas pu être lu ici. Ouvrez le résultat complet.",
  test:"Examen",result:"Résultat",range:"Valeurs normales",unit:"Unité",flag:"Alerte",below:"Moins de {v}",above:"Plus de {v}",report:"Compte rendu",detail:"Détail",findings:"Description",conclusion:"Conclusion",compared:"Comparé à",earlier:"Avant : ",noEarlier:"Aucun résultat antérieur",
  unverified:"{n} valeur(s) ne sont pas encore validées et ne sont pas affichées.",none:"Aucune valeur validée n’est enregistrée.",notEvaluated:"Aucune norme définie",normal:"Normal",high:"Élevé",low:"Bas",outside:"Hors norme",did:"Qu’avez-vous fait ?",choose:"Choisir une action…",readBack:"J’ai relu ce résultat critique et je le confirme.",
  ack:"Accuser réception et noter, puis suivant",mark:"Marquer comme lu, puis suivant",needAction:"Choisissez ce que vous avez fait avant d’accuser réception.",needRead:"Confirmez que vous avez relu le résultat critique.",notYours:"Seul le médecin prévenu, un médecin qui suit ce patient, ou le relais peut accuser réception de ce résultat.",
  notKept:"L’accusé de réception est enregistré, mais le résultat n’a pas pu être ajouté à vos résultats examinés : ",retry:"Ajouter aux examinés",next:"Résultat suivant",reviewed:"Examiné par vous",
  rx:"Prescrire",repeat:"Refaire le test",call:"Appeler le patient",admit:"Hospitaliser",follow:"Suivi",record:"Dossier complet",print:"Imprimer",full:"Ouvrir le résultat complet",grouping:"Groupe sanguin",crossmatch:"Épreuve de compatibilité",
  phone:"Téléphone",message:"Message",saveCall:"Noter l’appel",callNot:"Écrivez ce que vous avez dit au patient.",callDone:"Appel noté.",callHow:"Que s’est-il passé ?",calls:{REACHED:"Le patient a répondu",NO_ANSWER:"Pas de réponse",MESSAGE_LEFT:"Message laissé",WRONG_NUMBER:"Mauvais numéro"},callBad:"Le numéro ne contient que des chiffres, + ( ) . - ou des espaces.",refused:"Non enregistré : "},
} as const;
type Row=Record<string,unknown>;
type Alert={id:string;version:number;may:boolean};
type Loaded={values:Row[];unverified:number;/** The verified values a correction replaced, by result id. */corrected:Record<string,Row>;/** Lines the released report has no value for. */notReported:EmptyLine[];/** Reviewed answers of outside laboratories on this order. */outside:Row[];/** The laboratory's latest released report, and whether it is already acknowledged. */report:{id:string;acknowledged:boolean}|null;study:Row|null;alerts:Alert[]};
const EMPTY:Loaded={values:[],unverified:0,corrected:{},notReported:[],outside:[],report:null,study:null,alerts:[]};
const rowsOf=(b:unknown,k:string)=>Array.isArray((b as Row|null)?.[k])?(b as Record<string,Row[]>)[k]:[];
const show=(num:unknown,words:unknown)=>num!==null&&num!==undefined&&num!==""?String(num):text(words);

/** A critical value the laboratory has entered but not validated: the doctor was alerted about it, so it is shown, marked. */
const early=(v:Row)=>v.status==="ENTERED"&&String(v.interpretation??"").startsWith("CRITICAL_");
async function load(item:ResultItem):Promise<Loaded|null>{
 if(item.source==="BLOOD")return EMPTY;
 if(item.source==="IMAGING"){
  const r=await imaging<Row>("GET","requests/"+item.sourceId);
  if(!r.ok)return null;
  // The version that was listed, so the doctor signs for exactly what is on the page.
  const study=rowsOf(r.data,"reports").find(v=>String(v.versionId).toLowerCase()===item.versionRef)??null;
  return study?{...EMPTY,study,alerts:rowsOf(r.data,"criticalAlerts").filter(a=>a.status==="OPEN").map(a=>({id:String(a.alertId),version:Number(a.version),may:a.canAcknowledge===true}))}:null;
 }
 const [values,reports]=await Promise.all([bff<Row>("lab","GET","orders/"+item.sourceId+"/results"),bff<Row>("lab","GET","orders/"+item.sourceId+"/reports")]);
 if(!values.ok||!reports.ok)return null;
 const all=rowsOf(values.data,"results"),last=rowsOf(reports.data,"reports").sort((a,b)=>Number(b.reportVersion)-Number(a.reportVersion))[0];
 return {...EMPTY,values:all.filter(v=>v.status==="VERIFIED"||early(v)),unverified:all.filter(v=>v.status==="ENTERED"&&!early(v)).length,corrected:Object.fromEntries(all.filter(v=>v.status==="AMENDED").map(v=>[String(v.resultId),v])),notReported:notReported(last),outside:rowsOf(values.data,"outsideResults"),report:last?{id:String(last.reportId).toLowerCase(),acknowledged:!!last.acknowledgedAt}:null};
}

export function ResultReviewDrawer({lang,item,who,desk,done,onClose,onReviewed}:{lang:Lang;item:ResultItem;who:PatientIdentity|undefined;desk:Desk;/** Set when it is opened from Reviewed. */done?:{action:string|null}|null;
 onClose:()=>void;onReviewed:(item:ResultItem)=>void}){
 const t=TEXT[lang],booking=useModuleOn("M02");
 const [data,setData]=useState<Loaded|null>(null),[phase,setPhase]=useState<"reading"|"ready"|"failed">("reading");
 const [did,setDid]=useState(""),[readBack,setReadBack]=useState(false),[busy,setBusy]=useState(false),[err,setErr]=useState(""),[owned,setOwned]=useState(false),[calling,setCalling]=useState(false);
 const ids=useRef(intentIds()),paper=useRef<HTMLDivElement>(null);
 const allergy=usePatientAllergyStatus(item.patientId,lang);
 // One read per result: the page mounts the drawer again (key) for the next one.
 useEffect(()=>{let live=true;void load(item).then(d=>{if(live){setData(d);setPhase(d?"ready":"failed");}});return()=>{live=false;};},[item]);
 const patient=who?.name??"—",facts=who&&!who.loading?rowFacts({administrativeSex:who.sex??null,ageYears:who.age},lang):"";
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
  const version=item.versionRef;
  const kept=await send("result-reviews",{source:item.source,sourceId:item.sourceId,...(version?{versionRef:version}:{}),patientId:item.patientId,resultName:item.name.slice(0,200),critical:item.critical,...(did?{actionCode:did}:{})},
   (route,body,id)=>bff<unknown>("beds","POST",route,{body,idempotencyKey:id}));
  setBusy(false);
  if(!kept.ok){setErr((item.source==="BLOOD"?t.refused:t.notKept)+serverMessage(kept.error,lang));return;}
  onReviewed(item);
 };
 const range=(r:Row)=>{const a=show(r.referenceLower,null),b=show(r.referenceUpper,null);return a&&b?a+" – "+b:b?fill(t.below,{v:b}):a?fill(t.above,{v:a}):"—";};
 const tone=(i:string|null):Tone=>!i||i==="NOT_EVALUATED"?"grey":i.startsWith("CRITICAL")?"urg":i==="NORMAL"||i==="WITHIN_REFERENCE"?"ok":"warn";
 /** The service says in or out of its range; high or low is read from the same row's own limits. */
 const flagWord=(r:Row,flag:string|null)=>!flag||flag==="NOT_EVALUATED"?t.notEvaluated:flag==="WITHIN_REFERENCE"?t.normal:flag!=="OUTSIDE_REFERENCE"?plainCode(flag,lang)
  :r.referenceUpper!=null&&Number(r.valueNumeric)>Number(r.referenceUpper)?t.high:r.referenceLower!=null&&Number(r.valueNumeric)<Number(r.referenceLower)?t.low:t.outside;
 const before=(data?.values??[]).flatMap(r=>{const v=show(r.previousValueNumeric,r.previousValueText);return v?[stateLabel(r.analyteCode,lang)+" "+v+(text(r.previousUnit)?" "+r.previousUnit:"")+(text(r.previousObservedAt)?", "+showTime(String(r.previousObservedAt)):"")]:[];});
 // More than two columns do not fit a phone: there each line becomes a block with the column name beside each value (data-stack). The roles keep it a table for a screen reader.
 const table=(head:string[],rows:ReactNode[][])=><table className={cx.dl} role="table" data-stack={head.length>2?"":undefined}><thead role="rowgroup"><tr role="row">{head.map(h=><th key={h} scope="col" role="columnheader">{h}</th>)}</tr></thead><tbody role="rowgroup">{rows.map((r,i)=><tr key={i} role="row">{r.map((c,j)=><td key={j} role="cell" data-label={head[j]}>{c}</td>)}</tr>)}</tbody></table>;
 // Validated values the laboratory has not released: the doctor sees them, and is told so.
 const unreleased=item.unreleased||(item.source==="LAB"||item.source==="LAB_CRITICAL")&&!!data&&!data.report&&data.values.some(v=>v.status==="VERIFIED");
 const screen=item.source==="IMAGING"?"M12-S01":item.source==="LAB_CRITICAL"?"M11-S08":"M11-S09";
 return <Drawer title={fill(t.title,{n:patient})} onClose={onClose} width={860} lang={lang}>
  <div ref={paper}>
   <PatientWho who={who} lang={lang} line={[facts,t.mrn+" "+recordNumber(item.patientId)].filter(Boolean).join(" · ")}/>
   <p><Pill tone={allergy.status==="present"?"urg":allergy.status==="none"?"ok":"warn"} icon={AlertTriangle}>{allergy.status==="present"?t.allergy+allergy.summary:allergy.status==="none"?t.noAllergy:allergyGapWords(allergy.why,lang)}</Pill></p>
   <p><b>{item.name}</b><br/><small>{item.dept+(item.at?" · "+showTime(item.at):"")}</small></p>
   {item.critical&&<p><Pill tone="urg" icon={AlertTriangle}>{fill(t.critical,{v:item.value??item.name})}</Pill></p>}
   {item.state==="NOT_VALIDATED"&&<p className={cx.note}><Ic icon={AlertTriangle}/> {t.notValidated}</p>}
   {item.state==="REPLACED"&&<p className={cx.note} role="alert"><Ic icon={AlertTriangle}/> {t.replaced}</p>}
   {unreleased&&<p><Pill tone="warn" icon={AlertTriangle}>{t.notReleased}</Pill></p>}
   {phase==="reading"&&<p role="status">{t.reading}</p>}
   {phase==="failed"&&<p role="alert">{t.failed}</p>}
   {data&&item.blood&&table([t.test,t.result],[[item.blood.kind==="GROUPING"?t.grouping:t.crossmatch,item.blood.value]])}
   {data?.study&&table([t.report,t.detail],[[t.findings,text(data.study.findings)??"—"],[t.conclusion,text(data.study.impression)??"—"],...(text(data.study.comparison)?[[t.compared,text(data.study.comparison)]]:[])])}
   {data&&(item.source==="LAB"||item.source==="LAB_CRITICAL")&&<>
    {data.values.length?table([t.test,t.result,t.range,t.unit,t.flag],data.values.map(r=>{const flag=text(r.interpretation);return [text(r.analyteName)??stateLabel(r.analyteCode,lang),<b key="v">{show(r.valueNumeric,r.valueText)??stateLabel(r.valueKind,lang)}</b>,range(r),text(r.unit)??"—",
     <Pill key="f" tone={tone(flag)}>{flagWord(r,flag)+(early(r)?" · "+(lang==="fr"?"pas encore validé":"not yet validated"):"")}</Pill>];})):data.outside.length?null:<p>{t.none}</p>}
    {/* The answer of an outside laboratory, in their words: no range of this hospital was compared with it. */}
    {data.outside.map(r=><p key={String(r.sendoutId)} className={cx.note} data-outside-result=""><b>{(text(r.testText)??"—")+": "}</b>{text(r.resultText)??"—"}<br/><small>{[(lang==="fr"?"Laboratoire extérieur : ":"Outside laboratory: ")+(text(r.outsideLabName)??"—"),text(r.theirReportNo)?(lang==="fr"?"compte rendu ":"report ")+r.theirReportNo:"",text(r.reviewedAt)?showTime(String(r.reviewedAt)):"",text(r.comment)??""].filter(Boolean).join(" · ")}</small></p>)}
    {/* A corrected value names the value it replaced: the doctor may already have been told, or have acted on, the first one. */}
    {data.values.filter(r=>r.status==="VERIFIED"&&r.amendsResultId).map(r=>{const old=data.corrected[String(r.amendsResultId)],was=old?show(old.valueNumeric,old.valueText):null;return <p key={"c"+String(r.resultId)} className={cx.note}><Ic icon={AlertTriangle}/> {(lang==="fr"?"Corrigé par le laboratoire : ":"Corrected by the laboratory: ")+(text(r.analyteName)??stateLabel(r.analyteCode,lang))+(was?(lang==="fr"?", valeur rendue avant : ":", value reported before: ")+was+(text(old?.unit)?" "+old?.unit:""):"")}</p>;})}
    {/* Values no critical limit was compared with: no alert would have been raised for them. */}
    {data.values.map(r=>({r,g:criticalGap(r,lang)})).filter(x=>x.g).map(({r,g})=><p key={String(r.resultId)} className={cx.note}>{g!.warn&&<><Ic icon={AlertTriangle}/>{" "}</>}{(text(r.analyteName)??stateLabel(r.analyteCode,lang))+": "+g!.words}</p>)}
    {data.notReported.length>0&&<p className={cx.note}>{[...new Set(data.notReported.map(l=>emptyLineWord(l,lang)))].map(w=>w+(lang==="fr"?" : ":": ")+data.notReported.filter(l=>emptyLineWord(l,lang)===w).map(l=>stateLabel(l.analyteCode,lang)).join(", ")).join(". ")}</p>}
    {data.unverified>0&&<p className={cx.note}>{fill(t.unverified,{n:data.unverified})}</p>}
    <small>{t.earlier+(before.length?before.join("; "):t.noEarlier)}</small></>}
  </div>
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
   {phase==="ready"&&<Btn icon={Printer} onClick={()=>{if(paper.current)printElement(paper.current,fill(t.title,{n:patient}),lang);}}>{t.print}</Btn>}
   {item.source==="BLOOD"?<Btn icon={FlaskConical} href={screenPath("M15-S03")}>{t.full}</Btn>
    :<PatientTaskLink screen={screen} patient={item.patientId} order={item.source==="LAB"?item.sourceId:undefined} className={cx.sm}><Ic icon={ExternalLink}/>{t.full}</PatientTaskLink>}
  </Acts>
  {calling&&<CallBack lang={lang} patientId={item.patientId} what={item.name}/>}
 </Drawer>;
}

/** "Call patient": one call record (V800: whether the patient was reached, what was said, the number dialled, the result it was about); a retry sends the same command id. */
function CallBack({lang,patientId,what}:{lang:Lang;patientId:string;what:string}){
 const t=TEXT[lang],ids=useRef(intentIds());
 const [phone,setPhone]=useState(""),[msg,setMsg]=useState(""),[outcome,setOutcome]=useState<CallAnswer>("REACHED"),[busy,setBusy]=useState(false),[said,setSaid]=useState(""),[err,setErr]=useState("");
 /** Records a phone call to the patient (what was said, the number dialled). The same words keep their command id until a definite answer. */
 const record=async()=>{
  const n=phone.trim();
  if(outcome==="REACHED"&&!msg.trim()){setErr(t.callNot);return;}
  if(n&&!/^[+0-9][0-9 ().-]{4,39}$/.test(n)){setErr(t.callBad);return;}
  const body=callRecord({patientId,outcome,message:msg,regarding:what,phone:n});
  const intent=JSON.stringify(body),commandId=ids.current.id(intent);
  setBusy(true);setErr("");setSaid("");
  try{
   const r=await fetch("/api/clinical/triage/patient-calls",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},credentials:"same-origin",cache:"no-store",redirect:"error",body:JSON.stringify({commandId,...body})});
   ids.current.settle(intent,r.status);
   if(r.ok){setMsg("");setSaid(t.callDone);}
   else{const j=await r.json().catch(()=>null) as {code?:string}|null;setErr(t.refused+serverMessage(j?.code??"request_failed",lang));}
  }catch{setErr(t.refused+serverMessage("clinical_unavailable",lang));}
  finally{setBusy(false);}
 };
 return <>
  <Field id="rr-ph" label={t.phone}><input id="rr-ph" className={cx.in} type="tel" inputMode="tel" maxLength={40} value={phone} onChange={e=>setPhone(e.target.value)}/></Field>
  <Field id="rr-how" label={t.callHow}><select id="rr-how" className={cx.in} value={outcome} onChange={e=>setOutcome(e.target.value as CallAnswer)}>{CALL_ANSWERS.map(a=><option key={a} value={a}>{t.calls[a]}</option>)}</select></Field>
  <Field id="rr-msg" label={t.message}><textarea id="rr-msg" className={cx.in} maxLength={1000} value={msg} onChange={e=>setMsg(e.target.value)}/></Field>
  {err&&<p className={cx.note} role="alert">{err}</p>}
  <p className={cx.note} role="status">{said}</p>
  <Acts><Btn primary icon={Check} busy={busy} onClick={()=>void record()}>{t.saveCall}</Btn></Acts>
 </>;
}
