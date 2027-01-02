"use client";
/**
 * The whole prescription of one patient on one screen (owner, 28 December 2026: "we need to simplify prescription dispensing").
 * Each line: the medicine, the dose in plain words ("1 morning, 1 evening, for 5 days") with the prescription's own words under it, the
 * quantity (as written, in packs, and the single ones the treatment needs), the batch to take and the stock. "Dispense" gives one line,
 * "Dispense all" gives every line; the preparation checks, who receives, the identity check and the instructions are answered once for the
 * patient instead of once for each medicine.
 *
 * Safety is unchanged. A line goes this short way only when nothing is open for it (lib/pharmacy/dispense-sheet.mjs, lineBlock): an allergy
 * on record, an interaction that was found, a controlled medicine, a second person, a witness, a change of medicine, a missing payment or
 * stock from two batches keep the step-by-step form (dispense.tsx), which "Step by step" opens. Every step is still the pharmacy service's
 * own command and the service may refuse any of them: stock is reserved and taken, the release is asked from the medication service, the
 * hand-over and its audit are written by the service.
 */
import {useContext,useEffect,useRef,useState,type ReactNode} from "react";
import {AlertTriangle,CheckCheck,CircleCheck,ClipboardCheck,Info,Pill,Printer} from "lucide-react";
import {usePatientAllergyStatus} from "../../../lib/allergies/use-patient-allergy";
import {allergyGapWords} from "../../../lib/allergies/allergy-reading.mjs";
import {medicationCall} from "../../../lib/medication/client";
import {isControlledName} from "../../../lib/pharmacy/controlled-names.mjs";
import {controlOf} from "../../../lib/pharmacy/medicine-control.mjs";
import {sameUnit} from "../../../lib/pharmacy/quantity-words.mjs";
import {releaseBody} from "../../../lib/pharmacy/release-checks.mjs";
import {pregnancyWords,stillToGive} from "../../../lib/pharmacy/dose-line.mjs";
import {batchesFor,giveLine,isWaiting,lineBlock,onlyUnchecked,plainDose,quantityProblem,sheetFits,sheetWords,treatmentNeeds,writtenDose} from "../../../lib/pharmacy/dispense-sheet.mjs";
import {stateLabel} from "../../../lib/clinical/server-message";
import {facilityToday} from "../../../lib/facility-profile";
import {uuidV4} from "../../../lib/uuid";
import {INTERACTION_ACK,type InteractionScreen} from "../../medication/InteractionPanel";
import {FirstDayLink} from "../../facility-configuration/FirstDayLink";
import {B,Check,Field,Note,Ok,PaymentTag,Tag,css,isId,s,monthYear,qty as num,useIo,useRead,useSay,type Row} from "./kit";
import {PhoneInput} from "../../ui/PhoneInput";
import {actWord,isFinished,stageOf,statusOf,usePatientName,word,type MedicineNames} from "./data";
import {PharmacyTechnician,codesOf,refusalWords,ruleOf} from "./dispense";
import {receiverOf} from "./next-step";

type Config=Row[];
type Facts={rx?:Row|"failed";screen?:InteractionScreen|"failed"};
/** The drawn reasons for giving less, by the service's code (the same list as the step-by-step form). */
const LESS:Record<string,[string,string]>={LOW_STOCK:["Low stock","Stock bas"],PATIENT_ASKED_PART:["Patient asked for part","Le patient n’en veut qu’une partie"],DOCTOR_CHANGED:["Doctor changed it","Le médecin a changé"]};
const keyOf=(r:Row)=>s(r.orderRef).toLowerCase();

export function DispenseSheet({first,rows,med,sameNote,onStepByStep,onChanged,label}:{/** The line that was pressed. */first:Row;/** The queue as it was read. */rows:Row[];med:MedicineNames;sameNote?:ReactNode;
 /** Opens the step-by-step form of one line. */onStepByStep:(r:Row)=>void;/** Something was given: the page reads its list again. */onChanged:()=>void;/** The labels of the supplies just made, to print in one job (one label on each sheet). */label:(dispenseIds:string[],close:()=>void)=>ReactNode}){
 const {lang,say}=useSay();const {get,post,busy,toast}=useIo();const technician=useContext(PharmacyTechnician);
 const patientRef=s(first.patientRef).toLowerCase();
 // Nothing is given while the patient has no name on this screen.
 const {hold:nameHold}=usePatientName(first,lang);
 const mine=(r:Row)=>isId(patientRef)?s(r.patientRef).toLowerCase()===patientRef:keyOf(r)===keyOf(first);
 // The lines this sheet opened with stay on it, so a line that was given still shows its label.
 const [keys]=useState(()=>rows.filter(r=>mine(r)&&!isFinished(r)&&isId(r.orderRef)).map(keyOf).filter((k,i,a)=>a.indexOf(k)===i));
 const [tick,setTick]=useState(0),[now,setNow]=useState<Row[]>(rows);
 const again=useRead<Row[]>(tick?"queue":null,tick);
 useEffect(()=>{if(Array.isArray(again))setNow(again);},[again]);
 const rowOf=(k:string):Row=>now.find(r=>keyOf(r)===k&&mine(r))??rows.find(r=>keyOf(r)===k)??first;
 const stock=useRead<Row[]>("stock",tick);
 const prep=codesOf(useRead<Config>("config/PREPARATION_CHECKS"));
 const checks=codesOf(useRead<Config>("config/RECIPIENT_CHECKS"));
 const rules=useRead<Config>("config/DISPENSING"),controls=useRead<Config>("config/PRODUCT_CONTROL");
 const allergy=usePatientAllergyStatus(isId(patientRef)?patientRef:null,lang);
 // The prescription (dose, times, days) and the interaction screening of each line, read once.
 const [facts,setFacts]=useState<Record<string,Facts>>({});
 const alive=useRef(true),asked=useRef(new Set<string>());
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{
  for(const id of keys){
   if(asked.current.has(id))continue;asked.current.add(id);
   void medicationCall<Row>("GET","prescription/"+id).then(r=>{if(alive.current)setFacts(f=>({...f,[id]:{...f[id],rx:r.ok&&r.data?r.data:"failed"}}));});
   void medicationCall<InteractionScreen>("GET","interactionScreen/"+id).then(r=>{if(alive.current)setFacts(f=>({...f,[id]:{...f[id],screen:r.ok&&r.data?r.data:"failed"}}));});
  }
 },[keys]);
 const [qtys,setQtys]=useState<Record<string,string>>({}),[less,setLess]=useState<Record<string,string>>({});
 const [picked,setPicked]=useState<string[]>([]),[ackNone,setAckNone]=useState(false);
 const [toChosen,setTo]=useState<string|null>(null),[who,setWho]=useState(""),[phone,setPhone]=useState(""),[idc,setIdc]=useState(""),[ack,setAck]=useState(false);
 const [err,setErr]=useState(""),[lineErr,setLineErr]=useState<Record<string,string>>({});
 // The supplies made on this sheet: a line that stopped goes on with its own supply, and a line that was given offers its label.
 const made=useRef<Record<string,string>>({}),reviewCmd=useRef<Record<string,string>>({});
 const [given,setGiven]=useState<Record<string,string>>({}),[labelFor,setLabelFor]=useState<string[]>([]);
 const today=facilityToday();
 const rulesRead=Array.isArray(rules)&&Array.isArray(controls);
 // Setting TECHNICIAN_MAY_DISPENSE, on unless the hospital switched it off.
 const techOff=technician&&!ruleOf(rules,"TECHNICIAN_MAY_DISPENSE",true);
 const secondForAll=(codesOf(rules,"SECOND_CHECK_SCOPE")??[]).includes("ALL");
 const partialReasonRequired=ruleOf(rules,"PARTIAL_REASON_REQUIRED",true);
 const own=codesOf(rules,"PARTIAL_REASONS"),lessReasons=own&&own.length?own.filter(v=>v!=="ALLERGY_DOCTOR_ASKED"):Object.keys(LESS);

 const lineOf=(k:string)=>{
  const row=rowOf(k),product=s(row.productCode),unit=s(row.unit),f=facts[k]??{};
  const rx=f.rx&&f.rx!=="failed"?f.rx:null,screen=f.screen&&f.screen!=="failed"?f.screen:null;
  const owed=stillToGive(row.quantity,row.suppliedQuantity),quantity=qtys[k]??num(owed);
  const batches=batchesFor(stock,product,unit,today);
  // The medicine's own rule (controlled or not, its unit), as the step-by-step form reads it.
  const raw=Array.isArray(controls)?controls.find(c=>c.status==="ACTIVE"&&c.configKey===product)?.body:undefined;
  const body=(()=>{try{return typeof raw==="string"?JSON.parse(raw) as Row:raw as Row|undefined;}catch{return undefined;}})();
  const entry=med.entries.find(e=>e.id.toUpperCase()===product.toUpperCase()||e.code.toUpperCase()===product.toUpperCase());
  const rule=Array.isArray(controls)&&entry?controlOf(controls,entry):null;
  const stage=given[k]?"Handed over":stageOf(row);
  // Only a line still to verify, with nothing open on its queue row, is given here; the others keep their own form.
  const open=!given[k]&&stage==="To verify"&&sheetFits(row);
  const block=!open?"":lineBlock({nameHold,technicianOff:techOff,technician,allergy,allergyHold:Array.isArray(rules)?ruleOf(rules,"ALLERGY_HOLD",true):null,
   screen:f.screen==="failed"?"failed":screen,rulesRead,controlled:body?.controlled===true||isControlledName(med(product)),secondForAll,unclassified:rule?.state==="none",
   otherRule:!sameUnit(s(body?.unit),unit),stock,batches,rxRead:f.rx==="failed"?"failed":Boolean(rx)});
  const wrong=open&&!block?quantityProblem({quantity,owed,batches,partialReason:less[k],partialReasonRequired}):"";
  const formulation=med.detailOf(product)?.formulation;
  return {k,row,product,unit,rx,screen,owed,quantity,batches,stage,open,block,wrong,
   plain:plainDose(rx,med(product),lang),written:rx?writtenDose(rx,lang):"",needs:treatmentNeeds(rx,med(product),formulation,lang)};
 };
 const lines=keys.map(lineOf);
 const toGive=lines.filter(l=>l.open),ready=toGive.filter(l=>!l.block&&!l.wrong);
 // No interaction list in this hospital, or nothing could be compared: the person says once that they checked the medicines themselves.
 const tickNeeded=toGive.some(l=>!l.block&&onlyUnchecked(l.screen));
 const firstRx=lines.map(l=>l.rx).find(Boolean);
 // The ward nurse for an admitted patient, the patient for an outpatient, as the medication service says; it can be changed.
 const to=receiverOf(toChosen,Array.isArray(controls),firstRx?.admitted);
 // Setting RECIPIENT_NAME_REQUIRED: a controlled medicine never goes this way, so the name is required here only when the hospital always asks it.
 const nameAsked=(codesOf(rules,"RECIPIENT_NAME_REQUIRED")?.[0]??"CONTROLLED")==="ALWAYS";
 const pregnancy=pregnancyWords(firstRx?.patientState,lang);

 const missing=()=>{
  if(nameHold)return nameHold;
  if(prep===null||checks===null)return say("The pharmacy’s rules are not read yet. Try again in a moment.","Les règles de la pharmacie ne sont pas encore lues. Réessayez dans un instant.");
  if(prep.some(c=>!picked.includes(c)))return say("Tick the preparation checks.","Cochez les contrôles de préparation.");
  if(tickNeeded&&!ackNone)return say("The system checked no interaction. Tick that you checked the medicines together yourself.","Le système n’a contrôlé aucune interaction. Cochez que vous avez vérifié vous-même les médicaments ensemble.");
  if(!to)return say("Choose who receives the medicines.","Choisissez qui reçoit les médicaments.");
  if(to!=="The patient"&&nameAsked&&who.trim().length<2)return refusalWords("recipient_name_required",lang);
  if(!idc)return say("Choose the identity check.","Choisissez la vérification d’identité.");
  if(!ack)return say("Tick that the instructions were explained.","Cochez que les instructions ont été expliquées.");
  return "";
 };
 /** Gives the named lines one after the other and stops at the first one the service refuses; what was given stays given. */
 const run=async(which:string[])=>{
  setErr("");const no=missing();if(no)return setErr(no);
  const other=to!=="The patient";let count=0;const labels:string[]=[];
  for(const k of which){
   const l=lineOf(k);
   if(!l.open||l.block||l.wrong){setLineErr(e=>({...e,[k]:sheetWords(l.block||l.wrong||"unavailable",lang)}));break;}
   setLineErr(e=>({...e,[k]:""}));
   const scr=l.screen;
   // The review the medication service asks before the release: recorded with the person's own tick, never by itself.
   const review=scr&&onlyUnchecked(scr)?async()=>{
    const body:Record<string,unknown>={commandId:reviewCmd.current[k]||(reviewCmd.current[k]=uuidV4()),ifVersion:scr.orderVersion};
    if(scr.acknowledgementRequired)body.acknowledgement=INTERACTION_ACK;
    const r=await medicationCall<unknown>("POST","interactionReview/"+k,body);
    if(r.ok)return "";
    if(r.status!==0&&r.status!==503)delete reviewCmd.current[k];
    return r.error||"unavailable";
   }:undefined;
   const r=await giveLine({get:route=>get<unknown>(route),post,...(review?{review}:{})},{dispenseId:made.current[k],orderRef:k,productCode:l.product,quantity:l.quantity,unit:l.unit,
    locationCode:s(l.batches[0]?.locationCode),partialReasonCode:Number(l.quantity)<Number(l.owed)?less[k]||null:null,releaseBody:releaseBody({}),checks:picked,
    handover:{recipientRef:to,recipientCheckCode:idc,instructionsAcknowledged:ack,collectedBy:other?to==="Ward nurse"?"WARD_STAFF":"RELATIVE":"PATIENT",recipientName:other?who.trim()||null:null,recipientPhone:other?phone.trim()||null:null}});
   if(r.dispenseId)made.current[k]=r.dispenseId;
   if(!r.done){setLineErr(e=>({...e,[k]:sheetWords(r.reason,lang)||refusalWords(r.reason,lang)}));break;}
   count++;const id=r.dispenseId;setGiven(g=>({...g,[k]:id}));labels.push(id);
  }
  setTick(n=>n+1);onChanged();
  if(count){toast(count>1?say(`${count} medicines handed over`,`${count} médicaments remis`):say("Handed over","Remis"));setLabelFor(labels);}
 };

 const working=say("Working…","En cours…");
 const stockWords=(l:ReturnType<typeof lineOf>)=>{
  if(stock==="failed")return say("The stock could not be read. Trying again…","Le stock n’a pas pu être lu. Nouvel essai en cours…");
  if(!Array.isArray(stock))return say("Reading the stock…","Lecture du stock…");
  const b=l.batches[0];if(!b)return say("No usable batch in stock","Aucun lot utilisable en stock");
  const all=l.batches.reduce((n,x)=>n+Number(s(x.available)||"0"),0);
  return say(`Batch ${s(b.batchNo)||"—"} · expires ${monthYear(b.expiryDate)} · ${num(all)} in stock`,`Lot ${s(b.batchNo)||"—"} · expire ${monthYear(b.expiryDate)} · ${num(all)} en stock`);
 };
 const allOff=nameHold||(busy&&working)||(!toGive.length&&say("Nothing is left to give on this screen.","Il ne reste rien à remettre sur cet écran."))
  ||(ready.length<toGive.length&&say("A medicine is not ready: give the ready ones one by one, the others step by step.","Un médicament n’est pas prêt : remettez les médicaments prêts un par un, les autres pas à pas."));
 return <div data-testid="pharmacy-dispense-sheet">
  {sameNote}
  {techOff&&<Note tone="warn" icon={AlertTriangle}>{refusalWords("technician_dispensing_off",lang)}</Note>}
  {nameHold&&<div role="status" data-patient-name-hold=""><Note tone="warn" icon={AlertTriangle}>{nameHold}</Note></div>}
  {allergy.status==="present"?<Note tone="danger" icon={AlertTriangle}><b>{say("Allergic to ","Allergique à ")}{allergy.summary}.</b> {say("Each medicine is checked against it on its own form: press Step by step.","Chaque médicament est vérifié sur son propre formulaire : appuyez sur Pas à pas.")}</Note>
   :allergy.status==="none"?<Note tone="ok" icon={CircleCheck}>{say("Allergy check: nothing found.","Contrôle des allergies : rien trouvé.")}</Note>
   :<Note tone="warn" icon={AlertTriangle}>{allergyGapWords(allergy.why,lang)+(lang==="fr"?". Vérifiez-les avec le patient avant la remise.":". Check them with the patient before giving.")}</Note>}
  {pregnancy&&<Note tone="warn" icon={Info}><b data-pregnancy="">{pregnancy}</b></Note>}
  {lines.map(l=>{
   const packs=med.packs(l.product,l.quantity),state=l.open?l.block?isWaiting(l.block)?"reading":"held":"ready":given[l.k]?"given":"other";
   return <div key={l.k} className={css.line} data-sheet-line={l.k} data-line-state={state}>
    <span><b>{med(l.product)}</b>{s(l.row.paymentState)&&<> <PaymentTag r={l.row}/></>}
     <br/><b data-plain-dose="">{l.plain||l.written||(facts[l.k]?.rx==="failed"?say("The dose could not be read. Open the prescription before giving.","La dose n’a pas pu être lue. Ouvrez l’ordonnance avant de remettre."):say("Reading the prescription…","Lecture de l’ordonnance…"))}</b>
     {l.plain&&l.written&&<><br/><small data-written-dose="">{say("As written: ","Tel que prescrit : ")}{l.written}</small></>}
     <br/><small>{say("Prescribed: ","Prescrit : ")}<b>{num(l.row.quantity)}</b>{l.owed!==num(l.row.quantity)&&<> · <b>{say("still to give","reste à remettre")} {num(l.owed)}</b></>}{l.needs&&<> · {l.needs}</>}</small>
     {state!=="given"&&state!=="other"&&<><br/><small data-stock="">{stockWords(l)}</small></>}
     {l.open&&l.block&&!isWaiting(l.block)&&<><br/><Tag tone="Held" text={word(lang,"Held")}/> <small>{sheetWords(l.block,lang)}</small></>}
     {l.open&&l.block&&isWaiting(l.block)&&<><br/><small role="status">{sheetWords(l.block,lang)}</small></>}
     {!l.open&&<><br/><Tag tone={given[l.k]?"Handed over":statusOf(l.row)} text={word(lang,given[l.k]?"Handed over":statusOf(l.row))}/></>}
     {l.open&&!l.block&&packs&&<><br/><b data-pack-words="">{packs}</b></>}
     {l.open&&!l.block&&Number(l.quantity)<Number(l.owed)&&<Field label={say("Reason for giving less","Motif pour donner moins")}><select value={less[l.k]??""} onChange={e=>{const v=e.target.value;setLess(x=>({...x,[l.k]:v}));setLineErr(x=>({...x,[l.k]:""}));}}><option value="">{say("Choose…","Choisir…")}</option>{lessReasons.map(v=><option key={v} value={v}>{LESS[v]?say(...LESS[v]):stateLabel(v,lang)}</option>)}</select></Field>}
     {lineErr[l.k]&&<><br/><span role="alert" className={css.err}>{lineErr[l.k]}</span></>}</span>
    <span className={css.rowActions}>
     {l.open&&!l.block&&<label className={css.f} style={{width:96}}>{say("Quantity","Quantité")}<input type="number" min={0} max={Number(l.owed)||undefined} value={l.quantity} onChange={e=>{const v=e.target.value;setQtys(x=>({...x,[l.k]:v}));setLineErr(x=>({...x,[l.k]:""}));}}/></label>}
     {l.open&&!l.block&&<B icon={Pill} primary off={nameHold||(busy&&working)||(l.wrong&&l.wrong!=="partial_reason"&&sheetWords(l.wrong,lang))} onClick={()=>void run([l.k])}>{say("Dispense","Dispenser")}</B>}
     {given[l.k]?<B icon={Printer} onClick={()=>setLabelFor([given[l.k]])}>{say("Label","Étiquette")}</B>
      :l.open?(!l.block||!isWaiting(l.block))&&<B icon={ClipboardCheck} off={busy&&working} onClick={()=>onStepByStep(l.row)}>{say("Step by step","Pas à pas")}</B>
      :<B icon={ClipboardCheck} primary off={busy&&working} onClick={()=>onStepByStep(l.row)}>{say(...actWord(l.row))}</B>}
    </span></div>;})}
  {toGive.length>0&&<>
   {(prep??[]).map(c=><Check key={c} label={stateLabel(c,lang)} checked={picked.includes(c)} onChange={on=>{setPicked(x=>on?[...x,c]:x.filter(v=>v!==c));setErr("");}}/>)}
   {prep&&!prep.length&&<><Note tone="warn" icon={AlertTriangle}>{refusalWords("preparation_checks_not_configured",lang)}</Note><FirstDayLink lang={lang}/></>}
   {tickNeeded&&<><Note icon={Info}><b>{say("Interaction:","Interaction :")}</b> {say("no list to compare with in this hospital. Nothing was checked.","aucune liste de comparaison dans cet hôpital. Rien n’a été contrôlé.")}</Note>
    <Check label={say("I checked these medicines together myself","J’ai vérifié moi-même ces médicaments ensemble")} checked={ackNone} onChange={on=>{setAckNone(on);setErr("");}}/></>}
   {firstRx?.admitted===true&&<p data-ward="">{say("Admitted: ","Hospitalisé : ")}<b>{s(firstRx.ward)||say("ward not named","service non précisé")}</b></p>}
   <Field label={say("Received by","Reçu par")}><select value={to} onChange={e=>{setTo(e.target.value);setErr("");}}><option value="">{say("Choose…","Choisir…")}</option>{[["The patient","Le patient"],["A relative","Un proche"],["Ward nurse","Infirmier du service"]].map(([en,fr])=><option key={en} value={en}>{say(en,fr)}</option>)}</select></Field>
   {to&&to!=="The patient"&&<><Field label={nameAsked?say("Name of the person who collects *","Nom de la personne qui retire *"):say("Name of the person who collects","Nom de la personne qui retire")}><input value={who} maxLength={120} autoComplete="off" onChange={e=>{setWho(e.target.value);setErr("");}}/></Field>
    {to==="A relative"&&<Field label={say("Phone (if any)","Téléphone (le cas échéant)")}><PhoneInput value={phone} onValueChange={setPhone} maxLength={40}/></Field>}</>}
   <Field label={say("Identity check","Vérification d’identité")}><select value={idc} onChange={e=>{setIdc(e.target.value);setErr("");}}><option value="">{say("Choose…","Choisir…")}</option>{(checks??[]).map(c=><option key={c} value={c}>{stateLabel(c,lang)}</option>)}</select></Field>
   {checks&&!checks.length&&<><Note tone="warn" icon={AlertTriangle}>{refusalWords("recipient_checks_not_configured",lang)}</Note><FirstDayLink lang={lang}/></>}
   <Check label={say("Instructions explained to the patient","Instructions expliquées au patient")} checked={ack} onChange={on=>{setAck(on);setErr("");}}/>
   <Ok err={err} icon={CheckCheck} off={allOff} onClick={()=>void run(ready.map(l=>l.k))}>{ready.length>1?say(`Dispense all ${ready.length} and print labels`,`Dispenser les ${ready.length} et imprimer les étiquettes`):say("Dispense and print label","Dispenser et imprimer l’étiquette")}</Ok></>}
  {labelFor.length>0&&label(labelFor,()=>setLabelFor([]))}
 </div>;
}
