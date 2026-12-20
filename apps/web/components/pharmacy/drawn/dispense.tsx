"use client";
/**
 * The drawing's one dispense drawer (5-pharmacy.html, dispense()): "Give medicine", "Second check" or "Hand over", by where the prescription
 * stands. Every step is the pharmacy service's own command (the same routes as lib/pharmacy/dispense-in-one.mjs); the service may refuse
 * any of them and the refusal is shown on the drawer's error line. Safety stays on: the allergy read, the drug interaction screening and its
 * review (recorded before the release is requested), the controlled-medicine witness, and a different person for the second check.
 * An approved change of medicine is the one given: its product and its approval go with the reservation. A controlled medicine (or every one,
 * hospital setting SECOND_CHECK_SCOPE) stops for a second, different person, whom the service enforces; the others go straight to the hand-over, as drawn.
 * "Change medicine" opens the existing substitution flow (propose, approve by a different person, reject): kept pending owner decision,
 * patient safety (the drawing has the button but no substitution screen).
 */
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {AlertTriangle,CircleCheck,FileText,Info,MessageCircleQuestion,Package,PauseCircle,Play,Printer,Replace,Send,ShieldCheck,Undo2,Users} from "lucide-react";
import {usePatientAllergyStatus} from "../../../lib/allergies/use-patient-allergy";
import {medicationCall} from "../../../lib/medication/client";
import {INTERACTION_ACK,type InteractionScreen} from "../../medication/InteractionPanel";
import {stateLabel,serverMessage} from "../../../lib/clinical/server-message";
import {uuidV4} from "../../../lib/uuid";
import {StaffPicker} from "../../dashboards/kit";
import {useCurrentStaff} from "../../app-shell/CurrentStaff";
import {staffName,useStaffNames} from "../../notes/use-staff-names";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {stashOrder} from "../task-context";
import {SUBSTITUTION_VIEW} from "./route";
import {B,Check,Field,Note,Ok,Tag,css,isId,s,useIo,useRead,useSay,NOT_YET,type Row} from "./kit";
import {DocPreview} from "./prints";
import {priorityOf,stageOf,statusOf,word,type MedicineNames} from "./data";

type Config=Row[];
/** Codes of one hospital list in use (pharmacy settings); null while unread. */
export function codesOf(v:Config|null|"failed",key="DEFAULT"):string[]|null{
 if(!Array.isArray(v))return null;const body=v.find(r=>r.status==="ACTIVE"&&r.configKey===key)?.body;
 try{const x=(typeof body==="string"?JSON.parse(body):body) as {codes?:unknown}|undefined;return Array.isArray(x?.codes)?x.codes.map(String):[];}catch{return [];}
}
/** Refusals of this drawer that need the pharmacy's own words; the rest use the shared ones. */
const OWN:Record<string,[string,string]>={
 release_approver_must_be_independent:["The person who prepared this medicine cannot check it. A different person must do it.","La personne qui a préparé ce médicament ne peut pas le contrôler. Une autre personne doit le faire."],
 outcome_unknown_use_status_lookup:["The release answer was lost. Look up its status under Exceptions first.","La réponse de libération a été perdue. Consultez d’abord son état dans Exceptions."],
 stop_requested:["The doctor asked to stop this prescription. It cannot be handed over.","Le médecin a demandé l’arrêt de cette ordonnance. Elle ne peut pas être remise."],
 order_not_active:["The doctor stopped or changed this prescription. Reload the queue.","Le médecin a arrêté ou modifié cette ordonnance. Rechargez la file."],
};
export const refusalWords=(e:string,lang:"en"|"fr")=>OWN[e]?.[lang==="fr"?1:0]??serverMessage(e,lang);
const QTY=/^[0-9]{1,14}([.][0-9]{1,4})?$/;

export function DispenseDrawer({row,patient,med,onDone,onLabel}:{row:Row;patient:string;med:MedicineNames;onDone:(msg:string)=>void;onLabel:(dispenseId:string)=>void}){
 const {lang,say}=useSay();const {get,post,busy}=useIo();
 const stage=stageOf(row),orderRef=s(row.orderRef).toLowerCase();
 const me=useCurrentStaff(),staff=useStaffNames();
 const stock=useRead<Row[]>("stock");
 const prep=codesOf(useRead<Config>("config/PREPARATION_CHECKS"));
 const checks=codesOf(useRead<Config>("config/RECIPIENT_CHECKS"));
 const dispenseId=isId(row.latestDispenseId)?s(row.latestDispenseId).toLowerCase():"";
 const d=useRead<Row>(dispenseId?"dispenses/"+dispenseId:null);
 const disp=d&&d!=="failed"?d:null;
 // What is given: before the reservation the approved change of medicine when there is one, afterwards the medicine that was reserved.
 const swapId=isId(row.approvedSubstitutionId)&&s(row.approvedSubstituteCode)?s(row.approvedSubstitutionId).toLowerCase():"";
 const prescribed=s(row.productCode),product=stage==="To verify"?(swapId?s(row.approvedSubstituteCode):prescribed):s(disp?.productCode)||prescribed;
 // The questions of this prescription, so the doctor's answer is read before the medicine is given.
 const care=useRead<Row>(isId(orderRef)?"orders/"+orderRef+"/care":null);
 const questions=care&&care!=="failed"&&Array.isArray(care.questions)?care.questions as Row[]:[];
 // The dispense made in this drawer: pressing the button again after a refusal continues it instead of reserving twice.
 const made=useRef("");
 const allergy=usePatientAllergyStatus(s(row.patientRef)||null,lang);
 const [screen,setScreen]=useState<InteractionScreen|null|"failed">(null);
 useEffect(()=>{if(!isId(orderRef))return;let live=true;void medicationCall<InteractionScreen>("GET","interactionScreen/"+orderRef).then(r=>{if(live)setScreen(r.ok?r.data:"failed");});return()=>{live=false;};},[orderRef]);
 const [err,setErr]=useState("");
 const [qty,setQty]=useState(s(row.quantity)),[picked,setPicked]=useState<string[]>([]),[ackInt,setAckInt]=useState(false),[reason,setReason]=useState("");
 const [to,setTo]=useState(""),[idc,setIdc]=useState(""),[wit,setWit]=useState(""),[ack,setAck]=useState(false),[c2,setC2]=useState(false);
 const reviewCmd=useRef("");
 const [careMode,setCareMode]=useState<""|"ask"|"hold"|"counsel">(""),[careCode,setCareCode]=useState("OTHER"),[careMsg,setCareMsg]=useState(""),[shortReason,setShortReason]=useState(""),[docSlip,setDocSlip]=useState(false);
 const heldActive=s(row.holdStatus)==="ACTIVE";
 // FEFO: the batch that expires first with stock for this medicine; its location is where the stock is taken from.
 const batches=Array.isArray(stock)?stock.filter(b=>s(b.productCode)===product&&Number(s(b.available)||"0")>0&&s(b.status||"ACTIVE").toUpperCase()==="ACTIVE").sort((a,b)=>(Boolean(b.useFirst)?1:0)-(Boolean(a.useFirst)?1:0)||s(a.expiryDate).localeCompare(s(b.expiryDate))):null;
 const fefo=batches?.[0];
 const inStock=batches?batches.reduce((n,b)=>n+Number(s(b.available)||"0"),0):null;
 const refused=(e:string)=>setErr(e==="busy"?"":refusalWords(e,lang));
 const scr=screen&&screen!=="failed"?screen:null;
 const witnessNeeded=Boolean(disp?.witnessRequired);

 // Safety notes, as the drawing places them under the patient line.
 const safety=<>
  {allergy.status==="present"?<Note tone="danger" icon={AlertTriangle}><b>{say("Allergic to ","Allergique à ")}{allergy.summary}.</b> {say(`Check ${med(product)} against it before giving it, or ask the doctor.`,`Vérifiez ${med(product)} avant de le remettre, ou demandez au médecin.`)}</Note>
   :allergy.status==="none"?<Note tone="ok" icon={CircleCheck}>{say("Allergy check: nothing found.","Contrôle des allergies : rien trouvé.")}</Note>
   :<Note tone="warn" icon={AlertTriangle}>{say("Allergies could not be read. Check them with the patient before giving.","Les allergies n’ont pas pu être lues. Vérifiez-les avec le patient avant la remise.")}</Note>}
  {product!==prescribed&&<Note tone="warn" icon={Replace}><b>{say("Changed medicine: ","Médicament changé : ")}{med(prescribed)} → {med(product)}.</b> {say("The interaction check was made for the prescribed medicine. Check the new one yourself before giving it.","Le contrôle des interactions a été fait pour le médicament prescrit. Vérifiez vous-même le nouveau avant de le remettre.")}</Note>}
  {row.substitutionWaiting===true&&stage==="To verify"&&<Note icon={Users}>{say("A change of medicine waits for another person’s approval (Medication Review).","Un changement de médicament attend l’approbation d’une autre personne (Revue des traitements).")}</Note>}
  {questions.map(q=><Note key={s(q.questionId)} tone={s(q.status)==="REPLIED"?"ok":"warn"} icon={MessageCircleQuestion}><b>{say("Asked the doctor: ","Demandé au médecin : ")}</b>{s(q.message)}<br/>{s(q.status)==="REPLIED"?<><b>{say("Answer from ","Réponse de ")}{staffName(staff,s(q.repliedBy),lang)}{say(": "," : ")}</b>{s(q.replyText)}</>:say("No answer yet.","Pas encore de réponse.")}</Note>)}
  {screen==="failed"&&<Note tone="warn" icon={AlertTriangle}>{say("The interaction check could not be read. Nothing can be released until it is read.","Le contrôle des interactions n’a pas pu être lu. Rien ne peut être libéré avant sa lecture.")}</Note>}
  {scr?.status==="NOT_CONFIGURED"&&<Note icon={Info}><b>{say("Interaction:","Interaction :")}</b> {say("not configured in this hospital. Nothing was checked.","non configurée dans cet hôpital. Rien n’a été contrôlé.")}</Note>}
  {scr?.findings.map((f,i)=><Note key={i} tone={scr.blocked?"danger":"warn"} icon={AlertTriangle}><b>{med(product)} + {f.with.map(w=>w.medication).join(", ")}</b>: {stateLabel(f.severity,lang)}.</Note>)}
  {scr&&stage!=="Ready to hand over"&&!scr.pharmacyReview&&(scr.acknowledgementRequired||(scr.status==="FINDINGS"&&!scr.overrideRequired&&!scr.blocked))&&<Check label={say("I reviewed this interaction","J’ai examiné cette interaction")} checked={ackInt} onChange={setAckInt}/>}
  {scr&&!scr.pharmacyReview&&scr.overrideRequired&&<Field label={say("Reason to continue","Motif pour continuer")}><select value={reason} onChange={e=>setReason(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{scr.overrideReasonCodes.map(c=><option key={c} value={c}>{stateLabel(c,lang)}</option>)}</select></Field>}
 </>;
 const review=async()=>{
  if(!scr||scr.status==="CLEAR"||scr.pharmacyReview)return true;
  const body:Record<string,unknown>={commandId:reviewCmd.current||(reviewCmd.current=uuidV4()),ifVersion:scr.orderVersion};
  if(scr.acknowledgementRequired)body.acknowledgement=INTERACTION_ACK;
  if(scr.overrideRequired)body.overrideReasonCode=reason;
  const r=await medicationCall<unknown>("POST","interactionReview/"+orderRef,body);
  if(r.ok)return true;if(r.status!==0&&r.status!==503)reviewCmd.current="";refused(r.error);return false;
 };
 const afterReview=async(id:string)=>{
  // Prescribed -> Checked -> Reserved: reserve stock, record the interaction review, ask for the release, record the preparation checks.
  for(let turn=0;turn<4;turn++){
   const x=await get<Row>("dispenses/"+id);if(!x){refused("unavailable");return false;}
   const st=s(x.status);
   if(st==="PREPARED"||st==="AUTHORIZED")return true;
   if(st==="RESERVED"){if(!await review())return false;const r=await post("dispenses/"+id+"/release-request",{});if(!r.ok){refused(r.error);return false;}continue;}
   if(st==="RELEASE_REQUESTED"){const r=await post("dispenses/"+id+"/preparation",{checks:picked});if(!r.ok){refused(r.error);return false;}continue;}
   refused(st);return false;
  }
  return true;
 };
 // Asks for the release decision and reads it back: the service answers 200 for a refusal by the medication service too, so only AUTHORIZED is "ready".
 const releaseNow=async(id:string)=>{
  const r=await post("dispenses/"+id+"/release-consumption",{});if(!r.ok){refused(r.error);return false;}
  const x=await get<Row>("dispenses/"+id);if(!x){refused("unavailable");return false;}
  if(s(x.status)==="AUTHORIZED")return true;
  setErr(say("The medication service did not release this medicine. Open Exceptions, or ask the doctor.","Le service des médicaments n’a pas libéré ce médicament. Ouvrez Exceptions, ou demandez au médecin."));return false;
 };

 // ---- Give medicine (To verify, To prepare) ----
 const give=async()=>{
  setErr("");
  if(scr?.blocked)return setErr(say("An interaction on the hospital's list stops this prescription. It cannot be dispensed.","Une interaction de la liste de l’hôpital arrête cette prescription."));
  if(screen==="failed"||!scr)return setErr(say("The interaction check must be read first.","Le contrôle des interactions doit d’abord être lu."));
  if(!scr.pharmacyReview&&scr.status!=="CLEAR"&&(scr.overrideRequired?!reason:!ackInt))return setErr(say("Review the interaction first.","Examinez d’abord l’interaction."));
  if(!QTY.test(qty)||Number(qty)<=0||(inStock!==null&&Number(qty)>inStock)||Number(qty)>Number(s(row.quantity)||qty))return setErr(say("Quantities must be whole numbers, not above what was asked or what is in stock.","Les quantités ne doivent dépasser ni la demande ni le stock."));
  if(Number(qty)<Number(s(row.quantity)||qty)&&!shortReason)return setErr(say("Choose the reason if you give less.","Choisissez le motif si vous donnez moins."));
   if(prep&&prep.some(c=>!picked.includes(c)))return setErr(say("Tick the preparation check.","Cochez le contrôle de préparation."));
  let id=stage==="To verify"?made.current:dispenseId;
  if(!id){
   if(!fefo)return setErr(say("No usable batch in stock","Aucun lot utilisable en stock"));
   const r=await post("dispenses",{orderRef,productCode:product,quantity:qty,unit:s(row.unit),locationCode:s(fefo.locationCode),substitutionId:swapId||null,partialReasonCode:shortReason||null});
   if(!r.ok)return refused(r.error);
   const list=await get<Row[]>("orders/"+orderRef+"/dispenses");
   // Only a dispense of this prescription: a list for another order is refused, never acted on.
   id=s((Array.isArray(list)?list:[]).find(x=>x.status==="RESERVED"&&s(x.orderRef).toLowerCase()===orderRef)?.dispenseId).toLowerCase();
   if(!id)return refused("unavailable");
   made.current=id;
  }
  if(!await afterReview(id))return;
  // The service says whether this medicine needs a second person. Only its clear "no" goes on to the release here.
  const now=await get<Row>("dispenses/"+id);
  if(now?.secondPersonRequired===false){
   if(s(now.status)==="AUTHORIZED"||await releaseNow(id))onDone(say("Stock reserved. Ready to hand over","Stock réservé. Prêt à remettre"));
   return;
  }
  onDone(say("Stock reserved. Sent for second check","Stock réservé. Envoyé au second contrôle"));
 };
 // ---- Second check (a different person takes the release decision) ----
 const second=async()=>{
  setErr("");if(!c2)return setErr(say("Tick the check.","Cochez le contrôle."));
  if(!dispenseId)return refused("unavailable");
  if(s(disp?.status)==="RELEASE_REQUESTED"){if(!await afterReview(dispenseId))return;}
  if(await releaseNow(dispenseId))onDone(say("Released. Ready to hand over","Libéré. Prêt à remettre"));
 };
 // ---- Hand over ----
 const hand=async()=>{
  setErr("");
  if(!to||!idc||(witnessNeeded&&!wit)||!ack)return setErr(say("Fill who receives, the identity check"+(witnessNeeded?", the witness":"")+" and tick the instructions.","Indiquez qui reçoit, la vérification d’identité"+(witnessNeeded?", le témoin":"")+" et cochez les instructions."));
  const r=await post("dispenses/"+dispenseId+"/handover",{recipientRef:to,recipientCheckCode:idc,quantity:s(disp?.quantity)||s(row.quantity),instructionsAcknowledged:ack,witnessId:wit?wit.toLowerCase():null,occurredAt:new Date().toISOString()});
  if(r.ok){onDone(say("Handed over","Remis"));onLabel(dispenseId);}else refused(r.error);
 };
 const release=async()=>{setErr("");const r=await post("dispenses/"+dispenseId+"/reservation-release",{});if(r.ok)onDone(say("Reservation released","Réservation libérée"));else refused(r.error);};

 const second_=stage==="Awaiting second check",ready=stage==="Ready to hand over";
 const pri=priorityOf(row),st=statusOf(row);
 const notYet=say(...NOT_YET);
 const line=<div className={css.line}><span><b>{med(product)}</b> · {say("asked","demandé")} {s(row.quantity)}<br/><small>{allergy.status==="present"?say("Check the allergy above","Vérifiez l’allergie ci-dessus"):!batches?"…":!fefo?say("No usable batch in stock","Aucun lot utilisable en stock"):say(`Batch ${s(fefo.batchNo)} · expires ${s(fefo.expiryDate)} · ${inStock} in stock (earliest expiry first)`,`Lot ${s(fefo.batchNo)} · expire ${s(fefo.expiryDate)} · ${inStock} en stock (premier périmé, premier sorti)`)}</small></span>
  {ready||second_?<b>{s(disp?.quantity)||s(row.quantity)}</b>:!fefo&&batches?<Tag tone="Held" text={word(lang,"Held")}/>:<label className={css.f} style={{width:96}}>{say("Quantity","Quantité")}<input type="number" min={0} max={inStock??undefined} value={qty} onChange={e=>setQty(e.target.value)}/></label>}</div>;
 const careSubmit=async()=>{
  setErr("");
  if(careMode==="ask"){
   if(careMsg.trim().length<3||careMsg.length>1000)return setErr(say("Write the question (at least 3 letters).","Écrivez la question (au moins 3 lettres)."));
   const r=await post("orders/"+orderRef+"/questions",{reasonCode:careCode,message:careMsg.trim(),dispenseId:dispenseId||null});
   if(r.ok)onDone(say("Question sent to the doctor","Question envoyée au médecin"));else refused(r.error);return;
  }
  if(careMode==="counsel"){
   if(careMsg.trim().length<3||careMsg.trim().length>200)return setErr(say("Write what to explain (3 to 200 letters).","Écrivez ce qu’il faut expliquer (3 à 200 lettres)."));
   const r=await post("counselling",{patientRef:s(row.patientRef).toLowerCase(),dispenseId:dispenseId||null,topic:careMsg.trim(),note:null});
   if(r.ok)onDone(say("Added to Counselling","Ajouté au Conseil"));else refused(r.error);return;
  }
  if(careMsg.trim().length<3||careMsg.length>400)return setErr(say("Write a reason of at least 3 letters.","Écrivez un motif d’au moins 3 lettres."));
  const r=heldActive?await post("holds/"+s(row.holdId).toLowerCase()+"/release",{reason:careMsg.trim()}):await post("orders/"+orderRef+"/holds",{reason:careMsg.trim(),dispenseId:dispenseId||null});
  if(r.ok)onDone(heldActive?say("Hold removed","Attente levée"):say("Prescription on hold","Ordonnance mise en attente"));else refused(r.error);
 };
 const actions=<><div className={css.bar} style={{marginTop:10}}>
  <B icon={MessageCircleQuestion} onClick={()=>{setCareMode(careMode==="ask"?"":"ask");setErr("");}}>{say("Ask the doctor","Demander au médecin")}</B>
  {second_||ready?<B icon={Undo2} off={busy&&notYet} onClick={()=>void release()}>{say("Release reserved stock","Libérer le stock réservé")}</B>:<Link className={css.b} href={screenPath("M13-S02")+"?view="+SUBSTITUTION_VIEW} onClick={()=>stashOrder(row)}
   aria-label={say("Change medicine: propose, approve or reject a substitution","Changer de médicament : proposer, approuver ou rejeter une substitution")}><Replace aria-hidden="true"/><span>{say("Change medicine","Changer de médicament")}</span></Link>}
  <B icon={heldActive?Play:PauseCircle} onClick={()=>{setCareMode(careMode==="hold"?"":"hold");setErr("");}}>{heldActive?say("Remove hold","Lever l’attente"):say("Put on hold","Mettre en attente")}</B>
  <B icon={FileText} onClick={()=>setDocSlip(true)}>{say("Patient instructions","Conseils au patient")}</B>
  <B icon={MessageCircleQuestion} onClick={()=>{setCareMode(careMode==="counsel"?"":"counsel");setErr("");}}>{say("Counselling needed","Conseil nécessaire")}</B></div>
  {careMode==="counsel"&&<><Field label={say("What to explain","Ce qu’il faut expliquer")}><input value={careMsg} maxLength={200} onChange={e=>{setCareMsg(e.target.value);setErr("");}}/></Field>
   <Ok err={err} icon={Send} off={busy&&say("Working…","En cours…")} onClick={()=>void careSubmit()}>{say("Add to Counselling","Ajouter au Conseil")}</Ok></>}
  {careMode==="ask"&&<><Field label={say("Reason","Motif")}><select value={careCode} onChange={e=>setCareCode(e.target.value)}>{[["ALLERGY","Allergy","Allergie"],["INTERACTION","Interaction","Interaction"],["DOSE","Dose","Dose"],["QUANTITY","Quantity","Quantité"],["OTHER","Other","Autre"]].map(([v,en,fr])=><option key={v} value={v}>{say(en,fr)}</option>)}</select></Field>
   <Field label={say("Question for the doctor (3 to 1000 letters)","Question pour le médecin (3 à 1000 lettres)")}><textarea rows={3} value={careMsg} onChange={e=>{setCareMsg(e.target.value);setErr("");}}/></Field>
   <Ok err={err} icon={Send} off={busy&&say("Working…","En cours…")} onClick={()=>void careSubmit()}>{say("Send question","Envoyer la question")}</Ok></>}
  {careMode==="hold"&&<><Field label={say("Reason","Motif")}><textarea rows={3} value={careMsg} onChange={e=>{setCareMsg(e.target.value);setErr("");}}/></Field>
   <Ok err={err} icon={heldActive?Play:PauseCircle} off={busy&&say("Working…","En cours…")} onClick={()=>void careSubmit()}>{heldActive?say("Remove hold","Lever l’attente"):say("Put on hold","Mettre en attente")}</Ok></>}</>;
 let form;
 // Who prepared it, and whether this medicine needs somebody else now. The service refuses the preparer whatever is shown here.
 const preparedBy=s(disp?.preparedBy),twoPeople=disp?.secondPersonRequired!==false,samePerson=twoPeople&&!!me&&preparedBy.toLowerCase()===me.toLowerCase();
 const preparer=preparedBy?samePerson?say("Prepared by you.","Préparé par vous."):say("Prepared by ","Préparé par ")+staffName(staff,preparedBy,lang)+".":say("Prepared at the pharmacy.","Préparé à la pharmacie.");
 if(second_)form=<>
  <Note tone={samePerson?"danger":twoPeople?"warn":""} icon={Users}>{preparer} {twoPeople?say("A different person must check before hand over.","Une autre personne doit contrôler avant la remise."):say("This medicine does not need a second person.","Ce médicament n’exige pas de seconde personne.")}</Note>
  <Field label={say("Second person","Seconde personne")}><select disabled aria-describedby="ph-second-why"><option>{say("You (signed in)","Vous (connecté)")}</option></select></Field><span id="ph-second-why" className={css.srOnly}>{say("The person signed in is recorded as the second person; for a medicine that needs two people the service refuses the person who prepared it.","La personne connectée est enregistrée comme seconde personne ; pour un médicament qui exige deux personnes, le service refuse celle qui a préparé.")}</span>
  <Check label={say("Right patient, medicine, dose and expiry checked","Bon patient, médicament, dose et péremption contrôlés")} checked={c2} onChange={setC2}/>
  <Ok err={err} icon={ShieldCheck} off={samePerson?say("Another person must check it","Une autre personne doit le contrôler"):busy&&say("Working…","En cours…")} onClick={()=>void second()}>{say("Release for hand over","Libérer pour la remise")}</Ok></>;
 else if(ready)form=<>
  <Field label={say("Received by","Reçu par")}><select value={to} onChange={e=>setTo(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{[["The patient","Le patient"],["A relative","Un proche"],["Ward nurse","Infirmier du service"]].map(([en,fr])=><option key={en} value={en}>{say(en,fr)}</option>)}</select></Field>
  <Field label={say("Identity check","Vérification d’identité")}><select value={idc} onChange={e=>setIdc(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{(checks??[]).map(c=><option key={c} value={c}>{stateLabel(c,lang)}</option>)}</select></Field>
  {witnessNeeded&&<div className={css.f}><StaffPicker id="ph-wit" label={say("Witness (controlled medicine)","Témoin (médicament contrôlé)")} lang={lang} value={wit} onChange={setWit}/></div>}
  <Check label={say("Instructions explained to the patient","Instructions expliquées au patient")} checked={ack} onChange={setAck}/>
  <Ok err={err} icon={Printer} off={busy&&notYet} onClick={()=>void hand()}>{say("Hand over and print label","Remettre et imprimer l’étiquette")}</Ok></>;
 else form=<>
  <Field label={say("Reason if you give less","Motif si vous donnez moins")}><select value={shortReason} onChange={e=>setShortReason(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{[["LOW_STOCK","Low stock","Stock faible"],["PATIENT_ASKED_PART","Patient asked for part","Le patient n’en veut qu’une partie"],["DOCTOR_CHANGED","Doctor changed it","Le médecin a changé"],["ALLERGY_DOCTOR_ASKED","Allergy, doctor asked","Allergie, le médecin a demandé"]].map(([v,en,fr])=><option key={v} value={v}>{say(en,fr)}</option>)}</select></Field>
  {(prep??[]).map(c=><Check key={c} label={stateLabel(c,lang)} checked={picked.includes(c)} onChange={on=>setPicked(x=>on?[...x,c]:x.filter(v=>v!==c))}/>)}
  {prep&&!prep.length&&<Note tone="warn" icon={AlertTriangle}>{say("Preparation checks are not set up. An authorised person adds them under Settings.","Les contrôles de préparation ne sont pas définis. Une personne autorisée les ajoute dans Paramètres.")}</Note>}
  <Ok err={err} icon={Package} off={(busy||Boolean(scr?.blocked)||(batches!==null&&!fefo))&&(scr?.blocked?say("An interaction stops this prescription","Une interaction arrête cette prescription"):notYet)} onClick={()=>void give()}>{say("Reserve stock and mark ready","Réserver le stock et marquer prêt")}</Ok></>;
 return <div data-testid="pharmacy-dispense-drawer">
  <p>— · {say("— years","— ans")} · — · — · <Tag tone={pri} text={word(lang,pri)}/> <Tag tone={st} text={word(lang,st)}/></p>
  {safety}{line}{actions}{form}
  {docSlip&&<DocPreview docId="slip" lang={lang} onClose={()=>setDocSlip(false)} data={{med,person:()=>patient,today:new Date().toISOString().slice(0,10),rx:{patientLine:patient,prescriber:"",allergy:allergy.status==="present"?allergy.summary:"",items:[{medicine:med(product),dose:"",route:"",frequency:"",duration:"",quantity:`${s(row.quantity)} ${s(row.unit)}`}]}}}/>}
 </div>;
}
export const drawerTitle=(stage:string,patient:string,say:(en:string,fr:string)=>string)=>(stage==="Awaiting second check"?say("Second check","Second contrôle"):stage==="Ready to hand over"?say("Hand over","Remise"):say("Give medicine","Remettre le médicament"))+" · "+patient;
