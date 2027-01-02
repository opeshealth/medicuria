"use client";
/**
 * The pharmacist's pages, exactly as the owner's drawing draws them (5-pharmacy.html, <pha_pages.js> PG[...]): one .page with its h2 and the
 * drawn bars, tabs, lists, sections and drawers, in the drawing's order and words (English and French). This is the only UI on these routes
 * for the pharmacist: the older pharmacy screens are not rendered under, beside or behind them (they stay in the code for other roles).
 * Reads and commands are the pharmacy service's own (/api/pharmacy/proxy). A drawn part with no service yet stays in its drawn place,
 * disabled, with the reason read out by screen readers. Nothing here is sample data.
 */
import {DateInput} from "../../ui/DateInput";
import {SupplierProfilePage} from "./Pharmacy360";
import {PrintListLink} from "../../print-lists/PrintListLink";
import {printStockList} from "../../stock-office/StockHeadActions";
import {useModuleOn} from "../../../lib/app-shell/viewer-access";
import {PharmacyMedicineRequests,useAskingUnit} from "../../stores/PharmacyMedicineRequests";
import Link from "next/link";
import {FirstDayLink} from "../../facility-configuration/FirstDayLink";
import {createContext,useCallback,useContext,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import type {PharmacyFocus} from "./route";
import {allergyStateFrom,usePatientAllergyStatus} from "../../../lib/allergies/use-patient-allergy";
import {allergyCall} from "../../../lib/allergies/client";
import {allergyGapWords,allergyWords} from "../../../lib/allergies/allergy-reading.mjs";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {AlertTriangle,Archive,ArrowLeft,ArrowLeftRight,ArrowUpCircle,Barcode,BookOpen,CalendarClock,Check as CheckIcon,CheckCheck,CircleCheck,ClipboardCheck,Download,Eye,FileText,FolderOpen,Hand,Info,List as ListIcon,Lock,MessageCircleQuestion,MoreHorizontal,PauseCircle,Pill,Play,Plus,Printer,RefreshCw,Send,ShieldCheck,Replace,ShoppingCart,SlidersHorizontal,X,Trash2,Truck,Undo2,Users} from "lucide-react";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {sameNames} from "../../../lib/registry/same-name";
import {PatientPicker,usePatientIdentities} from "../../shared-pickers/pickers";
import {LiveBox} from "../../shared-pickers/LiveBox";
import {CounterSaleMark,useMayMark} from "./CounterSaleMark";
import {SameNameNote} from "../../dashboards/kit";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {askClearNumber} from "../../../lib/clear-number";
import {amountWords} from "../../../lib/consultation/prescription-paper.mjs";
import {quantityWords} from "../../../lib/pharmacy/quantity-words.mjs";
import {showDay} from "../../record-detail/medicine-links.mjs";
import {stateLabel,serverMessage} from "../../../lib/clinical/server-message";
import {batchHref,medicineHref,prescriptionHref,stockViewHref} from "../detail-links";
import {Dw5} from "../../drawn/Dw5";
import {ReportActions,ReportFigures} from "../../reports/ReportParts";
import type {ReportDoc} from "../../reports/report-model";
import {B,Bar,Card,Check,Field,Lead,Line,List,Note,Ok,Packs,PaymentTag,PharmacyFrame,Table2,Tabs,Tag,css,drawnOverrides,isId,rowsOf,s,qty,monthYear,useDrawer,useIo,useRead,useSay,useUnread,fromRead,NOT_READ,NOT_YET,type Col,type Row,type Rows} from "./kit";
import {RETURN_FATE,RETURN_STATE,ReturnState,returnFate,NotSuppliedForm,GivenInErrorForm,ReturnGivenForm,RegisterForm as ControlledRegisterForm} from "./SupplyForms";
import {paymentFilterOf,paymentFilters,paymentWords} from "../../../lib/payment-state";
import {notSuppliedWords} from "../../../lib/pharmacy/not-supplied";
import {withMedicineTotals} from "../../../lib/pharmacy/medicine-totals";
import {reviewClosed,reviewWaits} from "../../../lib/pharmacy/review-state";
import {doseLine,doseParts} from "../../../lib/pharmacy/dose-line.mjs";
import {asGiven,changeBody,changeMissing,DOSE_UNITS,newDoseWords} from "../../../lib/pharmacy/changed-medicine.mjs";
import {isFinished,isPart,notListed,actWord,nameOf,priorityOf,since,sortedWaiting,waitsForPayment,stageOf,statusOf,stockState,useClock,useMedicineNames,word} from "./data";
import {refusalWords,DispenseDrawer,PatientOf,PharmacyTechnician,codesOf,drawerTitle,type CareKind} from "./dispense";
import {allergyNotRead,deliveryReason,openProblemOf,readyNow,stoppedByChange,factText} from "./next-step";
import {DocPreview} from "./prints";
import {labelsDoc,medicineLabel} from "./prints-doc";
import {PrintPreview} from "../../print/PrintPreview";
import type {PrintDoc} from "../../print/print-doc";
import {NotReceived} from "./NotReceived";
import {DispenseSheet} from "./DispenseSheet";
import {sheetFits} from "../../../lib/pharmacy/dispense-sheet.mjs";
import {DecideClaimForm} from "./SupplierClaims";
import {DepartmentSupplies} from "./DepartmentSupplies";
import {MedicineList} from "./MedicineList";
import {countScope,toDestroy,type DocData,type DocId} from "./prints-data";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {InFrontDialog} from "../../dashboards/kit";
import {medicationCall} from "../../../lib/medication/client";
import {createMedicineRequest,failure,getCatalogue,listRequests,newCommandId,retryable,type CatalogueEntry,type StockRequestSummary} from "../../../lib/stock-requests/api";
import {refusalText} from "../../../lib/stock-requests/labels";
import {facilityToday} from "../../../lib/facility-profile";
import {useStaffDirectory} from "../../../lib/hr/staff-directory";
import type {InteractionScreen} from "../../medication/InteractionPanel";
import {batchCodes,isBatchOf} from "../../../lib/pharmacy/medicine-codes.mjs";
import {lastDayOf,missingOf,placeCode,receiveInOne,type Delivery,type ReceiveField} from "../../../lib/pharmacy/receive-delivery.mjs";
import {AT_ONCE,approvalOf,expiredLines,expiredToApprove,removalOf,roomFor,sendEach,waitingForWitness,type SentAll} from "../../../lib/pharmacy/expired-stock.mjs";
import {controlBody,controlOf} from "../../../lib/pharmacy/medicine-control.mjs";
import {pharmacySettingBody,type PharmacySettingKind} from "../../../lib/pharmacy/settings";
import {LEVELS_NOT_READ,PHARMACY_STOCK_TEXT,StockCountPage,outOfStock,reservedWords} from "../PharmacyStockPages";
import {neverReceived} from "../../../lib/pharmacy/medicine-list";
import {PAIR_CHANGES,pairChanges,waitingPairs} from "../../../lib/facility-configuration/medicine-settings";
import {PHARMACY_DETAIL_TEXT} from "../PharmacyDetailPages";
import {useSecondPerson} from "../use-second-person";
import {secondPersonWords} from "../../../lib/pharmacy/second-person";
import {staffName,useStaffNames} from "../../notes/use-staff-names";
import {useCurrentStaff} from "../../app-shell/CurrentStaff";

export type PharmacyPage="queue"|"dispensing"|"patients"|"druginfo"|"inventory"|"procurement"|"reports"|"review"|"counselling"|"interactions"|"stock"|"returns"|"users"|"settings"|"count";
export const PHARMACY_PAGE_TITLE:Record<Exclude<PharmacyPage,"count">,[string,string]>={queue:["Prescription Queue","File des ordonnances"],dispensing:["Dispensing","Dispensation"],patients:["Patient Medications","Médicaments du patient"],
 druginfo:["Drug Information","Information sur les médicaments"],inventory:["Inventory","Inventaire"],procurement:["Request medicines from the store","Demander des médicaments au magasin"],reports:["Reports","Rapports"],review:["Medication Review","Revue médicamenteuse"],
 counselling:["Counselling","Conseil"],interactions:["Drug Interactions","Interactions médicamenteuses"],stock:["Stock & Expiry","Stock et péremption"],returns:["Returns & Waste","Retours et pertes"],users:["Users & Roles","Utilisateurs et rôles"],settings:["Settings","Réglages"]};

/** The record the address points at (a prescription, a medicine, a batch, a stock view); the page that holds it opens it once. */
const FocusContext=createContext<PharmacyFocus>({});
const useFocus=()=>useContext(FocusContext);
/** What this job may do with stock (server-side rights; the service checks each again): record movements, and approve them. */
export const StockRights=createContext({record:true,approve:true,classify:true});
/** Runs `act` once, the first time `ready` is true. */
function useOnce(ready:boolean,act:()=>void){const done=useRef(false);useEffect(()=>{if(ready&&!done.current){done.current=true;act();}});}
export function PharmacyDrawnPage({page,focus={},accounts=false,technician=false,records=true,rules=true}:{page:PharmacyPage;focus?:PharmacyFocus;/** May approve stock movements and see supplier accounts. */accounts?:boolean;technician?:boolean;/** May register batches and record movements. */records?:boolean;/** May propose a pharmacy rule, such as the classification of a medicine. */rules?:boolean}){
 const P={queue:QueuePage,dispensing:DispensingPage,patients:PatientsPage,druginfo:DrugInfoPage,inventory:InventoryPage,procurement:ProcurementPage,reports:ReportsPage,review:ReviewPage,counselling:CounsellingPage,interactions:InteractionsPage,stock:StockPage,returns:ReturnsPage,users:UsersPage,settings:SettingsPage,count:CountPage}[page];
 const titlePair:[string,string]=page==="count"?["Stock count","Inventaire"]:PHARMACY_PAGE_TITLE[page];
 return <PharmacyFrame title={titlePair} page={page}><StockRights.Provider value={{record:records,approve:accounts,classify:rules}}><PharmacyTechnician.Provider value={technician}><FocusContext.Provider value={focus}>{focus.supplier?<SupplierPage supplier={focus.supplier} accounts={accounts}/>:<P/>}</FocusContext.Provider></PharmacyTechnician.Provider></StockRights.Provider></PharmacyFrame>;
}
/** The drawn supplier profile (5-pharmacy.html, Supplier profile), opened on the inventory page with ?supplier=. */
function SupplierPage({supplier,accounts}:{supplier:string;accounts:boolean}){
 const {lang}=useSay();const rights=useContext(StockRights);
 return <SupplierProfilePage supplier={supplier} lang={lang} accounts={accounts} records={rights.record}/>;
}

/** The drawn stock count page (its own record page) inside the drawn frame, for the pharmacist role. */
function CountPage(){
 const {lang}=useSay();const {get}=useIo();const med=useMedicineNames(lang);const rights=useContext(StockRights);
 return <StockCountPage lang={lang} get={get} medicine={med} records={rights.record} approve={rights.approve}/>;
}

/** The queue read shared by the queue, dispensing, patient and review pages, with names and the dispense drawer. */
export function useQueue(){
 const {lang,say}=useSay();const {get,toast}=useIo();const [tick,setTick]=useState(0);
 // The list reads itself again every 30 seconds, with the rows kept on the screen: a new prescription or an answer appears without a reload.
 const [again,setAgain]=useState<{tick:number;rows:Row[]}|null>(null),first=useRead<Row[]>("queue",tick);
 useAutoRefresh(async()=>{const v=await get<Row[]>("queue");if(Array.isArray(v))setAgain({tick,rows:v});});
 const raw=first!==null&&again?.tick===tick?again.rows:first;const rows=rowsOf(raw);
 const names=usePatientNames(rows?.map(r=>s(r.patientRef))??[],rows?.length);const med=useMedicineNames(lang);
 // HAZ-24: two patients of the same name in the queue are both marked, on their rows and in the dispense drawer.
 const refs=(rows??[]).map(r=>s(r.patientRef).toLowerCase()).filter(isId),known=usePatientIdentities(refs);
 // A pharmacist whose registry read is refused still has the name the queue gives.
 const same=sameNames(refs,id=>known[id]?.name?known[id]:{name:s(rows?.find(r=>s(r.patientRef).toLowerCase()===id&&!isId(r.patientLabel))?.patientLabel)});
 const sameNote=(r:Row)=><SameNameNote is={same.get(s(r.patientRef).toLowerCase())} lang={lang}/>;
 const drawer=useDrawer();
 // The doctor answered while this page is open: said once, for each question that was waiting here.
 const waitingFor=useRef(new Set<string>());
 useEffect(()=>{
  if(!rows)return;
  const answered=rows.filter(r=>s(r.questionStatus)==="REPLIED"&&waitingFor.current.has(s(r.orderRef)));
  waitingFor.current=new Set(rows.filter(r=>s(r.questionStatus)==="OPEN").map(r=>s(r.orderRef)));
  if(answered.length)toast(say("The doctor answered: ","Le médecin a répondu : ")+answered.map(r=>nameOf(r,names)).join(", "));
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[raw]);
 const [labelFor,setLabelFor]=useState("");
 const settled=(m:string)=>{drawer.close();toast(m);setTick(n=>n+1);};
 /** The drawn side steps of one prescription, each in its own drawer (Ask the doctor, Put on hold, Change medicine, Release reserved stock). */
 const care=(kind:CareKind,r:Row)=>{
  const who=nameOf(r,names),held=s(r.holdStatus)==="ACTIVE";
  if(kind==="ask")drawer.open({title:<>{say("Ask the doctor","Demander au médecin")} · <PatientOf r={r}/></>,body:<AskForm r={r} done={settled}/>});
  else if(kind==="hold")drawer.open({title:<>{held?say("On hold","En attente"):say("Put on hold","Suspendre")} · <PatientOf r={r}/></>,body:<HoldForm r={r} release={held} done={settled}/>});
  else if(kind==="notsupplied")drawer.open({title:<>{say("Not supplied","Non remis")} · <PatientOf r={r}/></>,body:<NotSuppliedForm r={r} med={med} done={settled}/>});
  else if(kind==="release")drawer.open({title:say("Release reserved stock","Libérer le stock réservé"),body:<ReleaseStockForm r={r} patient={who} done={settled}/>});
  else drawer.open({title:<>{say("Change medicine","Changer de médicament")} · <PatientOf r={r}/></>,body:<SubstituteForm r={r} med={med} done={settled}/>});
 };
 // Stock reserved and nobody else has to check: the hand-over of the same prescription opens at once, in the same drawer, instead of a second search in the list.
 const goOn=async(r:Row,m:string)=>{toast(m);const next=readyNow(await get<Row[]>("queue"),s(r.orderRef),s(r.productCode),stageOf);if(next)disp(next);else drawer.close();setTick(n=>n+1);};
 const disp=(r:Row,/** The step-by-step form of this one line, also where the one-screen sheet would open. */classic?:boolean)=>{
  // The doctor's stop comes first. Before the release the pharmacist settles it here; after the release two people do, under Exceptions.
  if(isId(r.orderStopId)){drawer.open({title:<>{say("Stop requested","Arrêt demandé")} · <PatientOf r={r}/></>,body:<StopForm r={r} med={med} done={m=>{drawer.close();toast(m);setTick(n=>n+1);}}/>});return;}
  // After the release a stop is a problem two people settle: its own drawer opens here, on the exception of that dispense.
  if(r.stopRequested===true){drawer.open({title:<>{say("Stop requested","Arrêt demandé")} · <PatientOf r={r}/></>,body:<StopException r={r} patient={nameOf(r,names)} done={settled}/>});return;}
  if(s(r.holdStatus)==="ACTIVE"){drawer.open({title:<>{say("On hold","En attente")} · <PatientOf r={r}/></>,body:<HoldForm r={r} release done={()=>{drawer.close();toast(say("Hold removed","Attente levée"));setTick(n=>n+1);}}/>});return;}
  const st=stageOf(r);
  if(st==="Handed over"&&isId(r.latestDispenseId)){setLabelFor(s(r.latestDispenseId));return;}
  // A problem opens as itself, not as the list it stands in.
  if(st==="Exception"){drawer.open({title:<>{say("Problem","Problème")} · <PatientOf r={r}/></>,body:s(r.latestDispenseStatus)==="DENIED"?<DeniedRelease r={r} patient={nameOf(r,names)} done={settled}/>:<StopException r={r} patient={nameOf(r,names)} done={settled}/>});return;}
  // One screen for the whole prescription of the patient, when nothing is open for this line (lib/pharmacy/dispense-sheet.mjs); "Step by step" there opens the form below.
  if(!classic&&st==="To verify"&&sheetFits(r)&&rows){drawer.open({title:<>{say("Dispense","Dispenser")} · <PatientOf r={r}/></>,wide:true,body:<DispenseSheet key={s(r.patientRef)+" "+s(r.orderRef)} first={r} rows={rows} med={med} sameNote={sameNote(r)} onStepByStep={x=>disp(x,true)} onChanged={()=>setTick(n=>n+1)} label={(ids,close)=><LabelsPreview ids={ids} onClose={close} med={med}/>}/>});return;}
  drawer.open({title:<>{drawerTitle(st,say)} · <PatientOf r={r}/></>,body:<>{sameNote(r)}<DispenseDrawer key={s(r.orderRef)+" "+s(r.latestDispenseId)+" "+st} row={r} med={med} onDone={(m,handOverNow)=>{if(handOverNow){void goOn(r,m);return;}drawer.close();toast(m);setTick(n=>n+1);}} onLabel={id=>setLabelFor(id)} onCare={kind=>care(kind,r)}/></>});
 };
 return {raw,rows,names,sameNote,med,disp,care,drawer,refresh:()=>setTick(n=>n+1),labelFor,setLabelFor};
}
const pid=(r:Row)=>s(r.orderRef).slice(0,8).toUpperCase();
/** Formulary restriction codes in words; a code that is not a caution (NOT_HIGH_ALERT) shows nothing. */
const CAUTION:Record<string,[string,string]>={HIGH_ALERT:["High-alert medicine","Médicament à haut risque"],CONTROLLED:["Controlled drug","Stupéfiant"],COLD_CHAIN:["Keep cold","Garder au froid"]};
const caution=(lang:string,code:string)=>{if(/^NOT_/.test(code))return "";const w=CAUTION[code];return w?w[lang==="fr"?1:0]:code.replace(/_/g," ").toLowerCase().replace(/^./,c=>c.toUpperCase());};

/** A paper is opened only when what it prints has been read: an unread list would print as an empty one. */
function useDocOpener(open:(id:DocId)=>void){
 const {say}=useSay();const {fail}=useIo();
 return (id:DocId,...reads:unknown[])=>reads.some(v=>v===null||v===undefined||v==="failed")?fail(say("These records are not read yet. Try again in a moment.","Ces données ne sont pas encore lues. Réessayez dans un instant.")):open(id);
}
/** Pharmacy queue: the next patient to serve and everybody who waits. Prescriptions on hold, stopped or held for payment (pay first) are never offered as the next one; they stay in the list with their tag. */
function QueuePage(){
 const {say}=useSay();const {fail}=useIo();const q=useQueue();const {time}=useClock();
 const waiting=q.rows?sortedWaiting(q.rows.filter(r=>!isFinished(r))):null,more=notListed(q.rows);
 const next=waiting?.find(r=>!r.stopRequested&&stageOf(r)!=="Exception"&&s(r.holdStatus)!=="ACTIVE"&&!waitsForPayment(r));
 const whyNone=q.raw==="failed"?say("The queue could not be read.","La file n’a pas pu être lue."):waiting===null?say("Reading the queue…","Lecture de la file…"):waiting.length?say("Those waiting are on hold, stopped, have a problem or wait for payment at the cashier.","Celles qui attendent sont suspendues, arrêtées, ont un problème ou attendent le paiement à la caisse."):say("No prescription is waiting.","Aucune ordonnance n’attend.");
 const {order}=useFocus();
 useOnce(!!order&&!!q.rows,()=>{const r=q.rows?.find(x=>s(x.orderRef).toLowerCase()===order!.toLowerCase());if(r)q.disp(r);});
 return <>
  {/* As drawn the button keeps its colour with nothing to take: pressing it says why, and the same words stand beside it. */}
  <Bar><B icon={Play} primary onClick={()=>next?q.disp(next):fail(whyNone)}>{say("Take next prescription","Prendre l’ordonnance suivante")}</B><B icon={Barcode} onClick={()=>q.drawer.open({title:say("Scan barcode","Scanner le code-barres"),body:<ScanForm q={q}/>})}>{say("Scan barcode","Scanner le code-barres")}</B>
   {!next&&<span data-why-off style={{alignSelf:"center"}}>{whyNone}</span>}</Bar>
  <NotReceived med={q.med} onSent={q.refresh}/>
  {more>0&&<Note tone="warn" icon={AlertTriangle}>{say(`The list is cut: ${more} older prescriptions also wait. Give, or mark as not supplied, what is finished.`,`La liste est coupée : ${more} ordonnances plus anciennes attendent aussi. Servez, ou notez comme non remis, ce qui est terminé.`)}</Note>}
  {q.raw==="failed"?<Note tone="danger" icon={AlertTriangle}>{say("The queue could not be read. This does not mean it is empty. Trying again…","La file n’a pas pu être lue. Cela ne signifie pas qu’elle est vide. Nouvel essai en cours…")}</Note>
   :<QueueList rows={waiting} q={q} time={time}/>}
  {q.drawer.node}<LabelPreview id={q.labelFor} onClose={()=>q.setLabelFor("")} med={q.med}/>
 </>;
}
/** The table of the queue, sorted by time, patient, priority or payment. */
function QueueList({rows,q,time}:{rows:Rows<Row>;q:ReturnType<typeof useQueue>;time:(v:unknown)=>string}){
 const {lang,say}=useSay();
 const cols:Col<Row>[]=[{head:say("Time","Heure"),cell:r=>time(since(r)),sort:r=>since(r)},{head:say("Patient","Patient"),cell:r=><>{nameOf(r,q.names)}{q.sameNote(r)}{allergyNotRead(r)&&<><br/><small>{say("Allergies not read yet","Allergies pas encore lues")}</small></>}</>,sort:r=>nameOf(r,q.names)},
  {head:say("Prescription","Ordonnance"),cell:r=><Link className={css.blue} href={prescriptionHref(r.orderRef)??"#"} >{pid(r)}</Link>,sort:r=>pid(r)},
  {head:say("Priority","Priorité"),cell:r=><Tag tone={priorityOf(r)} text={word(lang,priorityOf(r))}/>,sort:r=>priorityOf(r)},
  {head:say("Payment","Paiement"),cell:r=><PaymentTag r={r}/>,sort:r=>paymentWords(r,"pharmacy",lang==="fr")},
  {head:say("Status","État"),cell:r=><><Tag tone={statusOf(r)} text={word(lang,statusOf(r))}/>{isPart(r)&&<><br/><small>{say(`${qty(r.suppliedQuantity)} of ${qty(r.quantity)} given`,`${qty(r.suppliedQuantity)} sur ${qty(r.quantity)} remis`)}</small></>}
   {s(r.questionStatus)==="OPEN"&&<><br/><small>{say("Asked the doctor","Demandé au médecin")}</small></>}{s(r.questionStatus)==="REPLIED"&&<><br/><small><b>{say("The doctor answered","Le médecin a répondu")}</b></small></>}
   {s(r.notSuppliedReason)&&<><br/><small>{notSuppliedWords(r.notSuppliedReason,lang)}</small></>}</>,sort:r=>statusOf(r)},
  {head:"",cell:r=><span className={css.rowActions}><B icon={Pill} primary onClick={()=>q.disp(r)}>{say(...actWord(r))}</B><B icon={MoreHorizontal} onClick={()=>q.drawer.open({title:<PatientOf r={r}/>,body:<More r={r} q={q}/>})}>{say("More","Plus")}</B></span>}];
 return <List rows={rows} per={12} urgent={r=>priorityOf(r)==="Urgent"} keyOf={r=>s(r.orderRef)+s(r.productCode)} label={say("Prescription Queue","File des ordonnances")} search={r=>nameOf(r,q.names)+" "+q.med(r.productCode)}
  chips={[{key:"Urgent",text:say("Urgent","Urgent")},{key:"Normal",text:say("Normal","Normal")},{key:"Counselling",text:say("Counselling","Conseil")},...paymentFilters("pharmacy",lang==="fr")]} chipOf={r=>[priorityOf(r),...(r.counsellingRequired===true?["Counselling"]:[]),...(paymentFilterOf(r)?[paymentFilterOf(r)!]:[])]}
  empty={say("Nothing is waiting.","Rien en attente.")} cols={cols} open={q.disp}/>;
}
const ASK_REASONS:[string,string,string][]=[["ALLERGY","Allergy","Allergie"],["INTERACTION","Interaction","Interaction"],["DOSE","Dose","Dose"],["QUANTITY","Quantity","Quantité"],["OTHER","Other","Autre"]];
export function AskForm({r,done}:{r:Row;done:(m:string)=>void}){
 const {lang,say}=useSay();const {post,busy}=useIo();const [code,setCode]=useState("OTHER"),[msg,setMsg]=useState(""),[hold,setHold]=useState(false),[err,setErr]=useState("");
 return <><Field label={say("Reason","Motif")}><select value={code} onChange={e=>setCode(e.target.value)}>{ASK_REASONS.map(([v,en,fr])=><option key={v} value={v}>{say(en,fr)}</option>)}</select></Field>
  <Field label={say("Question for the doctor (3 to 1000 letters)","Question pour le médecin (3 à 1000 lettres)")}><textarea rows={4} value={msg} onChange={e=>{setMsg(e.target.value);setErr("");}}/></Field>
  {s(r.holdStatus)!=="ACTIVE"&&<Check label={say("Hold the medicine until I read the answer","Retenir le médicament jusqu’à ce que je lise la réponse")} checked={hold} onChange={setHold}/>}
  <Ok err={err} icon={Send} off={busy&&say("Working…","En cours…")} onClick={()=>{if(msg.trim().length<3||msg.length>1000)return setErr(say("Write the question (at least 3 letters).","Écrivez la question (au moins 3 lettres)."));
   void post("orders/"+s(r.orderRef).toLowerCase()+"/questions",{reasonCode:code,message:msg.trim(),dispenseId:isId(r.latestDispenseId)?s(r.latestDispenseId).toLowerCase():null,...(hold?{hold:true}:{})}).then(x=>x.ok?done(x.data?.doctorTold===false?say("Question saved, but the message did not reach the doctor. Call them.","Question enregistrée, mais le message n’est pas parvenu au médecin. Appelez-le."):say("Question sent to the doctor","Question envoyée au médecin")):setErr(serverMessage(x.error,lang)));}}>{say("Send question","Envoyer la question")}</Ok></>;
}
export function HoldForm({r,release,done}:{r:Row;release?:boolean;done:(m:string)=>void}){
 const {lang,say}=useSay();const {post,busy}=useIo();const [why,setWhy]=useState(""),[err,setErr]=useState("");
 return <>{release&&<Note icon={PauseCircle}>{say("On hold: ","En attente : ")}{s(r.holdReason)||"—"}</Note>}
  <Field label={say("Reason","Motif")}><textarea rows={3} value={why} onChange={e=>{setWhy(e.target.value);setErr("");}}/></Field>
  <Ok err={err} icon={release?Play:PauseCircle} off={busy&&say("Working…","En cours…")} onClick={()=>{if(!release&&(why.trim().length<3||why.length>400))return setErr(say("Write a reason of at least 3 letters.","Écrivez un motif d’au moins 3 lettres."));
   if(why.trim()&&why.trim().length<3)return setErr(say("Write a reason of at least 3 letters.","Écrivez un motif d’au moins 3 lettres."));
   void post(release?"holds/"+s(r.holdId).toLowerCase()+"/release":"orders/"+s(r.orderRef).toLowerCase()+"/holds",release?{reason:why.trim()}:{reason:why.trim(),dispenseId:isId(r.latestDispenseId)?s(r.latestDispenseId).toLowerCase():null}).then(x=>x.ok?done(release?say("Hold removed","Attente levée"):say("Prescription on hold","Ordonnance mise en attente")):setErr(refusalWords(x.error,lang)));}}>{release?say("Remove hold","Lever l’attente"):say("Put on hold","Suspendre")}</Ok></>;
}
/** The dose and the whole quantity of the new medicine. Always empty at first: the old figures belong to the other strength. */
type NewAmounts={dose:string;unit:string;quantity:string};
function NewAmountFields({v,set,r}:{v:NewAmounts;set:(v:NewAmounts)=>void;r:Row}){
 const {lang,say}=useSay();
 return <><Field label={say("Dose of the new medicine, each time","Dose du nouveau médicament, à chaque prise")}><input inputMode="decimal" maxLength={12} value={v.dose} onChange={e=>set({...v,dose:e.target.value})}/></Field>
  <Field label={say("Unit of that dose","Unité de cette dose")}><select value={v.unit} onChange={e=>set({...v,unit:e.target.value})}><option value="">{say("Choose…","Choisir…")}</option>{DOSE_UNITS.map(u=><option key={u} value={u}>{amountWords({value:"1",unitCode:u},lang).replace(/^1\s*/,"")||u}</option>)}</select></Field>
  <Field label={say("Quantity to give in all","Quantité totale à remettre")}><input inputMode="decimal" maxLength={12} value={v.quantity} onChange={e=>set({...v,quantity:e.target.value})}/></Field>
  <Note tone="warn" icon={AlertTriangle}>{say(`Prescribed: ${quantityWords(r.quantity,r.unit,lang)} of the old medicine. Another strength needs another dose and another quantity.`,`Prescrit : ${quantityWords(r.quantity,r.unit,lang)} de l’ancien médicament. Un autre dosage demande une autre dose et une autre quantité.`)}</Note></>;
}
/** Who approves a change of medicine: the hospital's rule SUBSTITUTION_SECOND_PERSON; without an approved version the service's default holds. */
export const changeWords=(rule?:string):[string,string]=>rule==="NEVER"?["One pharmacist may ask for the change and approve it.","Un seul pharmacien peut demander le changement et l’approuver."]
 :rule==="ALWAYS"?["A different person approves every change of medicine.","Une autre personne approuve tout changement de médicament."]
 :["A substitute on the hospital's approved list is approved by the pharmacist alone. Any other one needs a different person.","Un substitut de la liste approuvée de l’hôpital est approuvé par le pharmacien seul. Tout autre exige une autre personne."];
/** Drawn "Change medicine": another medicine for the prescribed one, with a reason. A different person approves it before it can be given.
 *  The hospital's stocked medicines come first, then the rest of the approved list. The choice is saved as the medicines-list entry, the code
 *  prescriptions carry; a stocked code that the list does not hold is offered as it is saved. */
function SubstituteForm({r,med,done}:{r:Row;med:ReturnType<typeof useMedicineNames>;done:(m:string)=>void}){
 const {lang,say}=useSay();const {post,busy}=useIo();const stock=rowsOf(useRead<Row[]>("stock"));
 const changeRule=codesOf(useRead<Row[]>("config/DISPENSING"),"SUBSTITUTION_SECOND_PERSON");
 const from=s(r.productCode);const [to,setTo]=useState(""),[why,setWhy]=useState(""),[err,setErr]=useState(""),[amounts,setAmounts]=useState<NewAmounts>({dose:"",unit:"",quantity:""});
 const held=new Set((stock??[]).flatMap(batchCodes)),choices=med.entries.map(e=>({code:e.id,name:e.name,stocked:held.has(e.id),product:e.code}));
 const listed=new Set(med.entries.flatMap(e=>[e.id,e.code]));
 // The prescribed medicine is not offered, whatever code a batch of it carries.
 const own=new Set([from.toUpperCase(),...(stock??[]).filter(b=>isBatchOf(b,from)).flatMap(batchCodes)]);
 const options=[...choices.filter(c=>c.stocked),...[...new Set((stock??[]).filter(b=>!batchCodes(b).some(c=>listed.has(c))).map(b=>s(b.productCode)).filter(Boolean))].map(code=>({code,name:med(code)})),...choices.filter(c=>!c.stocked)].filter(o=>!own.has(o.code));
 const [q,setQ]=useState("");const plain=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 const asked=plain(q).split(/\s+/).filter(Boolean),matches=asked.length?options.filter(o=>{const hay=plain(o.name+" "+o.code);return asked.every(w=>hay.includes(w));}):[],found=matches.slice(0,20);
 return <><Field label={say("Medicine to replace","Médicament à remplacer")}><select value={from} onChange={()=>undefined}><option value={from}>{med(from)}</option></select></Field>
  {/* Search while typing in the shared box (shared-pickers/LiveBox): the whole medicines list is too long to scroll. In stock first, as before. */}
  <Field label={say("Replace with","Remplacer par")}><LiveBox id="ph-change-to" value={q} label={say("Replace with","Remplacer par")} listLabel={say("Medicines","Médicaments")} placeholder={say("Type the name of the medicine","Saisissez le nom du médicament")} describedBy="ph-change-to-status"
   options={found.map(o=>({v:o.code,l:o.name,sub:"stocked" in o&&!o.stocked?say("Not in stock","Pas en stock"):undefined}))} chosen={to} onType={v=>{setQ(v);setTo("");setErr("");}} onAsk={()=>undefined} onPick={v=>{setTo(v);setQ(options.find(o=>o.code===v)?.name??"");setErr("");}}/></Field>
  <small id="ph-change-to-status" role="status">{to?say("Chosen: ","Choisi : ")+med(to):!q.trim()?say("Type at least one letter, then choose from the list.","Saisissez au moins une lettre, puis choisissez dans la liste."):matches.length?matches.length>found.length?say(`${matches.length} medicines found: the first ${found.length} are shown. Type more to narrow.`,`${matches.length} médicaments trouvés : les ${found.length} premiers sont affichés. Saisissez davantage pour préciser.`):say("Choose from the list.","Choisissez dans la liste."):say("No medicine with these words.","Aucun médicament avec ces mots.")}</small>
  <NewAmountFields v={amounts} set={v=>{setAmounts(v);setErr("");}} r={r}/>
  <Field label={say("Reason (3 letters or more)","Motif (3 lettres ou plus)")}><textarea rows={3} maxLength={400} value={why} onChange={e=>{setWhy(e.target.value);setErr("");}}/></Field>
  {changeRule&&<Note icon={Info}>{say(...changeWords(changeRule[0]))}</Note>}
  <Ok err={err} icon={Replace} off={busy&&say("Working…","En cours…")} onClick={()=>{if(!to||why.trim().length<3)return setErr(say("Choose two different medicines and write the reason.","Choisissez deux médicaments différents et écrivez le motif."));
   const unclear=askClearNumber(amounts.dose,lang==="fr")||askClearNumber(amounts.quantity,lang==="fr")||changeMissing(amounts,lang);if(unclear)return setErr(unclear);
   void post("orders/"+s(r.orderRef).toLowerCase()+"/substitutions",changeBody(to,why,amounts)).then(x=>x.ok?done(say("Substitution proposed","Substitution proposée")):setErr(refusalWords(x.error,lang)));}}>{say("Propose","Proposer")}</Ok></>;
}
/** Drawn "Release reserved stock": the stock goes back on the shelf. The reason travels in the release request itself, and the
 *  service stores it on the dispense and in the release's audit record (P48). It is also kept as a note of the prescription so the
 *  doctor sees it; `noted` stops a second note when only the release has to be tried again. */
function ReleaseStockForm({r,patient,done}:{r:Row;patient:string;done:(m:string)=>void}){
 const {lang,say}=useSay();const {get,post,busy}=useIo();const [why,setWhy]=useState(""),[err,setErr]=useState("");const noted=useRef("");
 const go=async()=>{
  const reason=why.trim();if(reason.length<3)return setErr(say("Write a reason of at least 3 letters.","Écrivez un motif d’au moins 3 lettres."));
  if(noted.current!==reason){const n=await post("orders/"+s(r.orderRef).toLowerCase()+"/notes",{note:say("Reserved stock released: ","Stock réservé libéré : ")+reason});if(!n.ok)return setErr(refusalWords(n.error,lang));noted.current=reason;}
  // Everything still reserved for this prescription: a quantity taken from two batches has two reservations.
  const order=s(r.orderRef).toLowerCase(),all=await get<Row[]>("orders/"+order+"/dispenses");
  if(!Array.isArray(all))return setErr(refusalWords("unavailable",lang));
  const live=all.filter(d=>s(d.orderRef).toLowerCase()===order&&["RESERVED","RELEASE_REQUESTED","PREPARED","AUTHORIZED","DENIED"].includes(s(d.status)));
  if(!live.length)return setErr(say("Nothing is reserved any more. Reload the page.","Rien n’est plus réservé. Rechargez la page."));
  for(const d of live){const x=await post("dispenses/"+s(d.dispenseId).toLowerCase()+"/reservation-release",{reason});if(!x.ok)return setErr(refusalWords(x.error,lang));}
  done(say("Reservation released","Réservation libérée"));
 };
 return <><p>{patient}. {say("The stock goes back on the shelf.","Le stock retourne en rayon.")}</p>
  <Field label={say("Reason","Motif")}><textarea rows={3} maxLength={400} value={why} onChange={e=>{setWhy(e.target.value);setErr("");}}/></Field>
  <Ok err={err} icon={Undo2} off={busy&&say("Working…","En cours…")} onClick={()=>void go()}>{say("Release","Libérer")}</Ok></>;
}
/** The answer to the release was lost: asks the medication service what it decided. It never gives a second release. */
function AskAnswer({id,done}:{id:string;done:(m:string)=>void}){
 const {lang,say}=useSay();const {post,busy,toast,fail}=useIo();
 return <B icon={RefreshCw} off={busy&&say("Working…","En cours…")} onClick={()=>void post("dispenses/"+id.toLowerCase()+"/status-lookup",{}).then(r=>!r.ok?fail(refusalWords(r.error,lang)):s(r.data?.status)==="CONSUME_PENDING"?toast(say("There is still no answer. Try again in a moment.","Il n’y a toujours pas de réponse. Réessayez dans un instant.")):done(say("The answer was read. The prescription is up to date","La réponse a été lue. L’ordonnance est à jour")))}>{say("Look up the release answer","Consulter la réponse de libération")}</B>;
}
/** Why the medication service refused, in words; the codes the counter already has words for are not repeated here. */
const DENIAL:Record<string,[string,string]>={ticket_expired:["too much time passed since the release was asked","trop de temps a passé depuis la demande de libération"],order_version_changed:["the doctor changed the prescription","le médecin a modifié l’ordonnance"],
 rule_package_changed:["the hospital’s medicine rules changed meanwhile","les règles de l’hôpital sur les médicaments ont changé entre-temps"],safety_revision_changed:["the patient’s allergies, weight or other safety facts changed meanwhile","les allergies, le poids ou d’autres données de sécurité du patient ont changé entre-temps"],
 safety_inputs_incomplete:["safety facts of the patient are missing","des données de sécurité du patient manquent"]};
/** The medication service refused the release. No problem is opened for that, so this drawer says why and puts the stock back; then the prescription starts again. */
function DeniedRelease({r,patient,done}:{r:Row;patient:string;done:(m:string)=>void}){
 const {lang,say}=useSay();const read=useRead<Row>("dispenses/"+s(r.latestDispenseId).toLowerCase()),why=read&&read!=="failed"&&Array.isArray(read.decision)?s((read.decision as Row[])[0]?.denialCode):"";
 return <><Note tone="danger" icon={Hand}><b>{say("The medication service refused this release.","Le service des médicaments a refusé cette libération.")}</b> {why&&<>{say("Reason: ","Motif : ")}{DENIAL[why]?say(...DENIAL[why]):refusalWords(why,lang)}{DENIAL[why]?". ":" "}</>}{say("Do not hand it over. Put the stock back, then start again or ask the doctor.","Ne le remettez pas. Remettez le stock en rayon, puis recommencez ou demandez au médecin.")}</Note>
  <ReleaseStockForm r={r} patient={patient} done={done}/></>;
}
/** A stop asked after the release: the exception of that dispense, proposed by one person and confirmed by another. */
function StopException({r,patient,done}:{r:Row;patient:string;done:(m:string)=>void}){
 const {say}=useSay();const read=useRead<Row[]>("exceptions"),rows=rowsOf(read);
 if(read==="failed")return <Note tone="danger" icon={AlertTriangle}>{say("The stop request could not be read. Do not hand over this medicine.","La demande d’arrêt n’a pas pu être lue. Ne remettez pas ce médicament.")}</Note>;
 if(!rows)return <p className={css.g} role="status">{say("Loading…","Chargement…")}</p>;
 // The doctor's stop, or another problem of this supply (for example an answer that never came).
 const stop=r.stopRequested===true,e=openProblemOf(rows,s(r.latestDispenseId),stop);
 const warn=!stop?<Note tone="warn" icon={AlertTriangle}>{say("This supply has a problem. It cannot be handed over before it is settled.","Cette remise a un problème. Elle ne peut pas être faite avant qu’il soit réglé.")}</Note>:<Note tone="danger" icon={Hand}><b>{stoppedByChange(r)?say("The patient’s medicines or safety facts changed after this was prepared.","Les médicaments ou les données de sécurité du patient ont changé après la préparation."):say("The doctor asked to stop this prescription.","Le médecin a demandé l’arrêt de cette ordonnance.")}</b> {say("It cannot be handed over.","Elle ne peut pas être remise.")}</Note>;
 return e?<>{warn}<ExceptionBody e={{...e,patientRef:s(e.patientRef)||s(r.patientRef)}} patient={patient} done={done}/></>
  :<>{warn}<Bar>{s(r.latestDispenseStatus)==="CONSUME_PENDING"&&<AskAnswer id={s(r.latestDispenseId)} done={done}/>}<B icon={FolderOpen} href={screenPath("M13-S02")+"?view=exceptions"}>{say("Open Exceptions","Ouvrir les exceptions")}</B></Bar></>;
}
/** The drawn "Stop requested" drawer: the pharmacist writes what was done, the reserved stock is freed and the doctor reads it on the prescription. */
function StopForm({r,med,done}:{r:Row;med:(c:unknown)=>string;done:(m:string)=>void}){
 const {lang,say}=useSay();const {post,busy}=useIo();const [what,setWhat]=useState(""),[err,setErr]=useState("");
 return <><Note tone="danger" icon={Hand}><b>{s(r.sourceStatus)==="HELD"?say("The doctor put this prescription on hold.","Le médecin a mis cette ordonnance en attente."):s(r.sourceStatus)==="COMPLETED"?say("This prescription is finished.","Cette ordonnance est terminée."):say("The doctor asked to stop this prescription.","Le médecin a demandé l’arrêt de cette ordonnance.")}</b> {say("It cannot be handed over.","Elle ne peut pas être remise.")}</Note>
  <p>{med(r.productCode)} × {quantityWords(r.quantity,r.unit,lang)}</p>
  <Field label={say("What was done","Ce qui a été fait")}><textarea rows={3} maxLength={1000} value={what} onChange={e=>{setWhat(e.target.value);setErr("");}}/></Field>
  <Ok err={err} icon={Hand} off={busy&&say("Working…","En cours…")} onClick={()=>{if(what.trim().length<3)return setErr(say("Write what was done.","Écrivez ce qui a été fait."));
   void post("stops/"+s(r.orderStopId).toLowerCase()+"/confirmation",{whatWasDone:what.trim()}).then(x=>x.ok?done(say("Stop confirmed, stock released, doctor told","Arrêt confirmé, stock libéré, médecin informé")):setErr(refusalWords(x.error,lang)));}}>{say("Confirm the stop","Confirmer l’arrêt")}</Ok></>;
}
/** Typed barcode entry (the camera scanner is not drawn): a prescription, dispense, medicine or batch code typed or pasted opens its record. */
export function ScanForm({q}:{q:ReturnType<typeof useQueue>}){
 const {lang,say}=useSay();const [code,setCode]=useState(""),[err,setErr]=useState("");
 // The drawer reads for itself: it may have been opened before the page had its lists.
 const stock=rowsOf(useRead<Row[]>("stock")),queue=rowsOf(useRead<Row[]>("queue"))??q.rows,names=useMedicineNames(lang);
 const look=()=>{
  const c=code.trim().toLowerCase();if(c.length<4)return setErr(say("Type or scan a code of at least 4 letters.","Tapez ou scannez un code d’au moins 4 lettres."));
  const order=(queue??[]).find(r=>s(r.orderRef).toLowerCase().startsWith(c)||s(r.latestDispenseId).toLowerCase().startsWith(c)||s(r.orderRef).slice(0,8).toLowerCase()===c||s(r.productCode).toLowerCase()===c);
  if(order){q.disp(order);return;}
  const batch=(stock??[]).find(b=>s(b.batchNo).toLowerCase()===c||s(b.batchId).toLowerCase().startsWith(c));
  if(batch){location.assign(batchHref(batch.batchId)??"#");return;}
  const med=names.list.find(m=>m.code.toLowerCase()===c||m.name.toLowerCase()===c);
  if(med){location.assign(medicineHref(med.code)??"#");return;}
  if(!queue||!stock||names.state==="reading"||names.state==="failed")return setErr(say("Not everything could be read yet, so this code may still exist. Try again in a moment.","Tout n’a pas encore pu être lu : ce code existe peut-être. Réessayez dans un instant."));
  setErr(say("Nothing matches this code.","Aucun élément ne correspond à ce code."));
 };
 return <><Field label={say("Barcode or code","Code-barres ou code")}><input value={code} onChange={e=>{setCode(e.target.value);setErr("");}} onKeyDown={e=>{if(e.key==="Enter")look();}} autoFocus/></Field>
  <Note icon={Info}>{say("Type the code from the prescription, dispense, medicine or batch label.","Tapez le code de l’étiquette de l’ordonnance, de la dispensation, du médicament ou du lot.")}</Note>
  <Ok err={err} icon={Barcode} onClick={look}>{say("Look up","Rechercher")}</Ok></>;
}
/** Earlier medicines given to this patient (drawing: Dashboard panel tab Patient History), read for this patient alone: the hospital's list is cut. */
function PatientHistory({r,med,label,done}:{r:Row;med:(c:unknown)=>string;/** The label of one supply again. */label:(id:string)=>void;done:(m:string)=>void}){
 const {lang,say}=useSay();const patient=s(r.patientRef).toLowerCase();const raw=useRead<Row[]>(isId(patient)?"patients/"+patient+"/dispenses":null),all=rowsOf(raw),unread=useUnread();
 const mine=all?.filter(d=>s(d.orderRef)!==s(r.orderRef));
 // A medicine given on an earlier day opens here: it may come back, or have reached the wrong person.
 const [open,setOpen]=useState<Row|null>(null);
 if(open)return <GivenDetail d={open} med={med} label={()=>label(s(open.dispenseId))} done={done}/>;
 if(all===null)return <p className={css.g} role="status">{unread(raw)}</p>;
 return mine&&mine.length?<>{mine.map(d=><Line key={s(d.dispenseId)}><span><b>{monthYear(d.handedOverAt??d.reservedAt)}</b> · {med(d.productCode)}</span><span>{quantityWords(d.quantity,d.unit,lang)} · {stateLabel(d.status,lang)}{["HANDED_OVER","RECONCILED"].includes(s(d.status))&&<> <B icon={FolderOpen} onClick={()=>setOpen(d)}>{say("Open","Ouvrir")}</B></>}</span></Line>)}</>:<p className={css.g}>{say("No earlier medicine given.","Aucun médicament remis auparavant.")}</p>;
}
/** Pharmacist notes on a prescription (drawing: Dashboard panel tab Notes, Save note). */
function NoteForm({r,done}:{r:Row;done:(m:string)=>void}){
 const {lang,say}=useSay();const {post,busy}=useIo();const order=s(r.orderRef).toLowerCase();const [note,setNote]=useState(""),[err,setErr]=useState("");
 const raw=useRead<Row[]>(isId(order)?"orders/"+order+"/notes":null),notes=rowsOf(raw);
 return <>{raw==="failed"&&<Note tone="warn" icon={AlertTriangle}>{say(...NOT_READ)}</Note>}{notes?.map((n,i)=><Line key={s(n.noteId)||i}><span>{s(n.note)}</span><span className={css.g}>{monthYear(n.createdAt??n.recordedAt)}</span></Line>)}
  <Field label={say("Note","Note")}><textarea rows={4} placeholder={say("Write a note for this prescription","Écrivez une note pour cette ordonnance")} value={note} onChange={e=>{setNote(e.target.value);setErr("");}}/></Field>
  <Ok err={err} icon={CheckIcon} off={busy&&say("Working…","En cours…")} onClick={()=>{if(!isId(order)||note.trim().length<3||note.length>1000)return setErr(say("Write the note (at least 3 letters).","Écrivez la note (au moins 3 lettres)."));
   void post("orders/"+order+"/notes",{note:note.trim()}).then(x=>x.ok?done(say("Note saved","Note enregistrée")):setErr(serverMessage(x.error,lang)));}}>{say("Save note","Enregistrer la note")}</Ok></>;
}
/**
 * The other actions on a prescription: ask the doctor, history, notes, hold, give reserved stock back, or not supplied. Only those its stage allows
 * are shown.
 */
export function More({r,q}:{r:Row;q:ReturnType<typeof useQueue>}){
 const {say}=useSay();const {toast}=useIo();
 const done=(m:string)=>{q.drawer.close();toast(m);q.refresh();};
 const held=s(r.holdStatus)==="ACTIVE";
 return <div className={css.bar}><B icon={Pill} primary onClick={()=>q.disp(r)}>{say(...actWord(r))}</B><B icon={FolderOpen} href={prescriptionHref(r.orderRef)}>{say("Show details","Voir le détail")}</B>
  <B icon={MessageCircleQuestion} onClick={()=>q.care("ask",r)}>{say("Ask the doctor","Demander au médecin")}</B>
  <B icon={BookOpen} onClick={()=>q.drawer.open({title:<>{say("Patient History","Historique du patient")} · <PatientOf r={r}/></>,body:<PatientHistory r={r} med={q.med} label={q.setLabelFor} done={done}/>})}>{say("Patient History","Historique du patient")}</B>
  <B icon={FileText} onClick={()=>q.drawer.open({title:<>{say("Notes","Notes")} · <PatientOf r={r}/></>,body:<NoteForm r={r} done={done}/>})}>{say("Notes","Notes")}</B>
  {held?<B icon={Play} onClick={()=>q.care("hold",r)}>{say("Remove hold","Lever l’attente")}</B>
   :<B icon={PauseCircle} onClick={()=>q.care("hold",r)}>{say("Put on hold","Suspendre")}</B>}
  {["To prepare","Awaiting second check","Ready to hand over"].includes(stageOf(r))&&<B icon={Undo2} onClick={()=>q.care("release",r)}>{say("Release reserved stock","Libérer le stock réservé")}</B>}
  {stageOf(r)==="To verify"&&<B icon={X} onClick={()=>q.care("notsupplied",r)}>{say("Not supplied","Non remis")}</B>}</div>;
}

/** The drawing's dispensing label preview, from the recorded dispense. */
/** The words of one dispensing label, once the dispense and its instructions were read. */
function useLabelWords(id:string,med:(c:unknown)=>string){
 const {lang}=useSay();const d=useRead<Row>(id?"dispenses/"+id.toLowerCase():null);const {time,date}=useClock();
 const x=d&&d!=="failed"?d:null;
 const names=usePatientNames(x?[s(x.patientRef)]:[]);
 const handedAt=s(x?.handedOverAt)||s((x?.handover as Row[]|undefined)?.[0]?.occurredAt);
 // The instructions come from the prescription itself, in French and English; a part it lacks is said to be missing, never filled in.
 const [rx,setRx]=useState<{order:string;data:Row|null}|null>(null),order=s(x?.orderRef).toLowerCase();
 useEffect(()=>{if(!isId(order))return;let live=true;void medicationCall<Row>("GET","prescription/"+order).then(r=>{if(live)setRx({order,data:r.ok&&r.data?r.data:null});});return()=>{live=false;};},[order]);
 const how=rx&&rx.order===order?rx:null;
 // Printed only once the dispense and its instructions were read (or could not be read, which the label then says).
 const said=x&&how?JSON.stringify(medicineLabel({patient:s(x.patientRef)?names(x.patientRef):"-",
  facts:[["Médicament · Medicine",med(x.productCode)],["Quantité · Quantity",quantityWords(x.quantity,x.unit,lang)],["Lot · Batch",s(x.batchNo)||"-"],["Exp. · Expiry",showDay(x.expiryDate)||"-"]],
  how:{title:"Comment prendre · How to take",lines:how.data?[doseLine(asGiven(how.data,x),"fr")??"Dose non enregistrée, demandez au pharmacien",doseLine(asGiven(how.data,x),"en")??"Dose not recorded, ask the pharmacist",...(isId(x.substitutionId)?["Remplace · Replaces: "+med(x.originalProductCode)]:[]),
   ...(isId(x.substitutionId)&&!s(x.newDoseValue)?["Dose du nouveau médicament non enregistrée, demandez au pharmacien · Dose of the new medicine not recorded, ask the pharmacist"]:[])]:["Consignes non lues, demandez au pharmacien · Instructions not read, ask the pharmacist"]},
  notes:[`Délivré · Dispensed ${date(handedAt)} ${time(handedAt)} · Réf. ${s(x.dispenseId).slice(0,8).toUpperCase()}`,"Données enregistrées uniquement · Recorded details only"],ref:s(x.dispenseId),record:"PHARMACY_LABEL"})):"";
 return {said,failed:d==="failed",noOrder:Boolean(x)&&!isId(order)};
}
export function LabelPreview({id,onClose,med}:{id:string;onClose:()=>void;med:(c:unknown)=>string}){
 const {lang,say}=useSay();const {said,failed,noOrder}=useLabelWords(id,med);
 const label=useMemo(()=>said?JSON.parse(said) as PrintDoc:null,[said]);
 if(!id)return null;
 if(label)return <PrintPreview doc={label} lang={lang} onClose={onClose}/>;
 return <InFrontDialog open onClose={onClose} title={say("Dispensing label","Étiquette de dispensation")} lang={lang} initialFocus="close" dirty={false}><p role="status">{failed?say("The dispense could not be read.","La dispensation n'a pas pu être lue."):noOrder?say("This dispense names no prescription, so its label cannot be printed.","Cette dispensation ne nomme aucune ordonnance, son étiquette ne peut donc pas être imprimée."):say("Reading…","Lecture…")}</p></InFrontDialog>;
}
/** Reads one label for LabelsPreview and hands its words up; "" while it is read, null when it cannot be printed. */
function LabelRead({id,med,onWords}:{id:string;med:(c:unknown)=>string;onWords:(id:string,said:string|null)=>void}){
 const {said,failed,noOrder}=useLabelWords(id,med),out=failed||noOrder?null:said;
 useEffect(()=>{onWords(id,out);},[id,out,onWords]);
 return null;
}
/** The labels of several medicines given together as ONE print job of the one print engine: one label on each sheet, in the order they were given.
 *  A label that could not be read is not left out silently: its sheet says so, with the reference of the supply. */
export function LabelsPreview({ids,onClose,med}:{ids:string[];onClose:()=>void;med:(c:unknown)=>string}){
 const {lang,say}=useSay();const [words,setWords]=useState<Record<string,string|null>>({});
 const onWords=useCallback((id:string,said:string|null)=>setWords(w=>w[id]===said?w:{...w,[id]:said}),[]);
 const many=ids.length>1,ready=many&&ids.every(id=>words[id]===null||Boolean(words[id]));
 const said=ready?JSON.stringify(labelsDoc(ids.map(id=>({id,doc:words[id]?JSON.parse(words[id] as string) as PrintDoc:null})))):"";
 const doc=useMemo(()=>said?JSON.parse(said) as PrintDoc:null,[said]);
 if(!ids.length)return null;
 if(!many)return <LabelPreview id={ids[0]} onClose={onClose} med={med}/>;
 return <>{ids.map(id=><LabelRead key={id} id={id} med={med} onWords={onWords}/>)}
  {doc?<PrintPreview doc={doc} lang={lang} onClose={onClose}/>
   :<InFrontDialog open onClose={onClose} title={say("Dispensing labels","Étiquettes de dispensation")} lang={lang} initialFocus="close" dirty={false}><p role="status">{say(`Reading ${ids.length} labels…`,`Lecture de ${ids.length} étiquettes…`)}</p></InFrontDialog>}</>;
}
/** Today's facility date (YYYY-MM-DD) for document numbers and windows. */
const todayStr=()=>facilityToday();

// ---------------- Dispensing ----------------
const DTABS=["Given today","To verify","To prepare","Awaiting second check","Ready to hand over","Exceptions"] as const;
type DTab=typeof DTABS[number];
const DTAB_FR:Record<DTab,string>={"Given today":"Remis aujourd’hui","To verify":"À vérifier","To prepare":"À préparer","Awaiting second check":"En attente de second contrôle","Ready to hand over":"Prêt à remettre","Exceptions":"Exceptions"};
/** What was given today, what is overdue, and the exceptions to clear up. */
function DispensingPage(){
 const technician=useContext(PharmacyTechnician);const {lang,say}=useSay();const q=useQueue();const {time,isToday}=useClock();const {get,post,toast}=useIo();
 const [tab,setTab]=useState<DTab>(()=>typeof location!=="undefined"&&new URLSearchParams(location.search).get("view")==="exceptions"?"Exceptions":"Given today");
 const [tick,setTick]=useState(0);
 const dispensesRead=useRead<Row[]>("dispenses",tick),dispenses=rowsOf(dispensesRead);const exceptionsRead=useRead<Row[]>("exceptions",tick),exceptions=rowsOf(exceptionsRead);
 const summary=useRead<Row>("reports/summary/1",tick);const [doc,setDoc]=useState<DocId|null>(null);const openDoc=useDocOpener(setDoc);
 const [overdue,setOverdue]=useState<Row[]|"failed"|null>(null);
 // "Check for overdue releases": nothing late is said in the drawn message; late ones, or a failed check, stay on the page.
 // It also sends again what the medication service was not told yet; a person without that right still gets the list.
 const sweep=async()=>{await post("exceptions/sweep",{});const r=await get<Row[]>("overdue-releases");setOverdue(Array.isArray(r)?r:"failed");if(Array.isArray(r)&&!r.length)toast(say("Checked now. No overdue release","Contrôlé maintenant. Aucune libération en retard"));q.refresh();setTick(x=>x+1);};
 const stockRows=rowsOf(useRead<Row[]>("stock",tick));const moveRows=rowsOf(useRead<Row[]>("movements",tick));
 // The problem read may not name the patient: the dispense it belongs to does.
 const refOf=(e:Row)=>s(e.patientRef)||s(dispenses?.find(d=>s(d.dispenseId)===s(e.dispenseId))?.patientRef);
 const names=usePatientNames([...(dispenses??[]),...(exceptions??[])].map(r=>s(r.patientRef)));
 const settled=(m:string)=>{q.drawer.close();toast(m);q.refresh();setTick(x=>x+1);};
 const openExc=(e:Row)=>q.drawer.open({title:s(e.exceptionId).slice(0,8).toUpperCase()+" · "+(s(e.status)==="PROPOSED"?say("confirm","confirmer"):stateLabel(e.kind,lang)),body:<ExceptionBody e={{...e,patientRef:refOf(e)}} patient={names(refOf(e))} done={settled}/>});
 const openGiven=(d:Row)=>q.drawer.open({title:s(d.dispenseId).slice(0,8).toUpperCase()+" · "+names(d.patientRef),body:<GivenDetail d={d} med={q.med} label={()=>q.setLabelFor(s(d.dispenseId))} done={settled}/>});
 const given=dispenses?.filter(d=>["HANDED_OVER","RECONCILED"].includes(s(d.status))&&isToday(d.handedOverAt)).sort((a,b)=>s(b.handedOverAt).localeCompare(s(a.handedOverAt)))??null;
 const open=exceptions?.filter(e=>s(e.status)!=="RESOLVED")??null;
 // Prescriptions the doctor stopped before the release: settled by one person, so they are listed above the two-person problems.
 const stops=q.rows?.filter(r=>isId(r.orderStopId))??[];
 const n=(t:DTab)=>t==="Exceptions"?open&&q.rows?open.length+stops.length:"—":t==="Given today"?given?.length??"—":q.rows?.filter(r=>stageOf(r)===t).length??"—";
 const st=(e:Row)=>({OPEN:"Open",PROPOSED:"Proposed",RESOLVED:"Resolved"} as Record<string,string>)[s(e.status)]??s(e.status);
 const body=tab==="Exceptions"?<List rows={fromRead(exceptionsRead,r=>r)} keyOf={e=>s(e.exceptionId)} label={say("Exceptions","Exceptions")} open={openExc} search={e=>names(refOf(e))+s(e.kind)+s(e.evidence)} chips={[{key:"Open",text:say("Open","Ouverte")},{key:"Proposed",text:say("Proposed","Proposé")},{key:"Resolved",text:say("Resolved","Résolue")}]} chipOf={st}
   empty={say("Nothing matches.","Rien ne correspond.")} cols={[{head:say("Number","Numéro"),cell:e=>s(e.exceptionId).slice(0,8).toUpperCase(),sort:e=>s(e.exceptionId)},{head:say("Kind","Nature"),cell:e=><Tag tone={["STOP_REQUESTED","OUTCOME_UNKNOWN"].includes(s(e.kind))?"Stop requested":"Open"} text={stateLabel(e.kind,lang)}/>,sort:e=>s(e.kind)},{head:say("Patient","Patient"),cell:e=>names(refOf(e)),sort:e=>names(refOf(e))},
    {head:say("What happened","Ce qui s’est passé"),cell:e=>factText(e.evidence)||stateLabel(e.kind,lang)},{head:say("State","État"),cell:e=><Tag tone={st(e)} text={word(lang,st(e))}/>,sort:st},
    {head:"",cell:e=>st(e)==="Resolved"?stopNotAnswered(e)&&!technician?<RetryStop e={e} done={settled}/>:"—":technician?say("The pharmacist settles it","Le pharmacien le règle"):<B icon={CheckCheck} primary onClick={()=>openExc(e)}>{st(e)==="Proposed"?say("Confirm outcome","Confirmer l’issue"):say("Propose outcome","Proposer une issue")}</B>}]}/>
  :tab==="Given today"?<><Lead>{say("Given today. To give a medicine, open it from the queue.","Donnés aujourd’hui. Pour donner, ouvrez depuis la file.")}</Lead>
   <List rows={fromRead(dispensesRead,()=>given??[])} per={10} open={openGiven} keyOf={d=>s(d.dispenseId)} label={say("Given today","Remis aujourd’hui")} search={d=>names(d.patientRef)+q.med(d.productCode)} chips={[{key:"Handed over",text:say("Handed over","Remis")},{key:"Reconciled",text:say("Reconciled","Rapproché")}]} chipOf={d=>s(d.status)==="RECONCILED"?"Reconciled":"Handed over"}
    empty={say("Nothing matches.","Rien ne correspond.")} cols={[{head:say("Time","Heure"),cell:d=>time(d.handedOverAt),sort:d=>s(d.handedOverAt)},{head:say("Patient","Patient"),cell:d=>names(d.patientRef),sort:d=>names(d.patientRef)},{head:say("Medicine","Médicament"),cell:d=>Number(d.quantity)<Number(d.orderedQuantity)?`${q.med(d.productCode)} (${say(`${qty(d.quantity)} of ${qty(d.orderedQuantity)}`,`${qty(d.quantity)} sur ${qty(d.orderedQuantity)}`)})`:`${q.med(d.productCode)} × ${qty(d.quantity)}`,sort:d=>q.med(d.productCode)},{head:say("Given to","Remis à"),cell:d=>s(d.recipientRef)||"—"},
     {head:"",cell:d=><B icon={Printer} onClick={()=>q.setLabelFor(s(d.dispenseId))}>{say("Print label","Imprimer l’étiquette")}</B>}]}/></>
  :<QueueList rows={fromRead(q.raw,all=>sortedWaiting(all.filter(r=>stageOf(r)===tab)))} q={q} time={time}/>;
 return <>
  <Tabs label={say("Dispensing","Dispensation")} active={tab} onChange={setTab} tabs={DTABS.map(t=>({key:t,text:say(t,DTAB_FR[t]),count:n(t)}))}/>
  {tab==="Exceptions"&&stops.length>0&&<Card title={say("Stop requested by the doctor","Arrêt demandé par le médecin")}>{stops.map(r=><Line key={s(r.orderStopId)}><span><b>{nameOf(r,q.names)}</b>: {q.med(r.productCode)} × {qty(r.quantity)}<br/><span className={css.g}>{time(r.stopReceivedAt)}</span></span><B icon={Hand} primary onClick={()=>q.disp(r)}>{say("See stop request","Voir la demande d’arrêt")}</B></Line>)}</Card>}
  {body}
  <Bar><B icon={RefreshCw} onClick={()=>void sweep()}>{say("Check for overdue releases","Contrôler les libérations en retard")}</B><B icon={FileText} onClick={()=>openDoc("daily",dispenses,exceptions,summary)}>{say("Daily dispensing report","Rapport de dispensation du jour")}</B></Bar>
  {overdue==="failed"?<Note tone="danger" icon={AlertTriangle}>{say("The overdue releases could not be checked. Try again.","Les libérations en retard n’ont pas pu être contrôlées. Réessayez.")}</Note>
   :overdue&&overdue.length>0&&<Note tone="danger" icon={AlertTriangle}>{say(`${overdue.length} release${overdue.length===1?"":"s"} past the promised time. Open the Exceptions tab to act on them.`,`${overdue.length} libération${overdue.length===1?"":"s"} après le délai promis. Ouvrez l’onglet Exceptions pour agir.`)}</Note>}
  {doc&&<DocPreview docId={doc} lang={lang} onClose={()=>setDoc(null)} data={{dispenses:dispenses??[],stock:stockRows??[],moves:moveRows??[],exceptions:exceptions??[],summary:summary&&summary!=="failed"?summary:null,med:q.med,person:v=>names(v),today:todayStr()}}/>}
  {q.drawer.node}<LabelPreview id={q.labelFor} onClose={()=>q.setLabelFor("")} med={q.med}/>
 </>;
}
/** A settled stop the prescriber's side has not confirmed receiving yet. */
const stopNotAnswered=(e:Row)=>s(e.status)==="RESOLVED"&&s(e.stopConfirmationStatus)==="PENDING";
/** Sends the confirmation of a settled stop again. The outcome and the stock do not change. */
function RetryStop({e,done}:{e:Row;done:(m:string)=>void}){
 const {lang,say}=useSay();const {post,busy,toast,fail}=useIo();
 return <B icon={Send} primary off={busy&&say("Working…","En cours…")} onClick={()=>void post("exceptions/"+s(e.exceptionId).toLowerCase()+"/retry-stop",{}).then(r=>{
  if(!r.ok)return fail(refusalWords(r.error,lang));
  if(s(r.data?.stopConfirmationStatus)==="PENDING")return toast(say("Sent, but the stop is still not confirmed. Try again later.","Envoyé, mais l’arrêt n’est pas encore confirmé. Réessayez plus tard."));
  done(say("Stop confirmed","Arrêt confirmé"));})}>{say("Retry stop","Renvoyer l’arrêt")}</B>;
}
const OUTCOMES:[string,string,string][]=[["HANDED_OVER","Handed over","Remis"],["NOT_HANDED_OVER","Not handed over","Non transmis"],["NO_STOCK_EFFECT","No effect on stock","Sans effet sur le stock"]];
/** One problem, as drawn: open (propose an outcome with evidence), proposed (a different person confirms) or resolved (read only). */
function ExceptionBody({e,patient,done}:{e:Row;patient:string;done:(m:string)=>void}){
 const technician=useContext(PharmacyTechnician);// a problem is settled by a pharmacist; the service refuses anybody else
 const {lang,say}=useSay();const two=useSecondPerson();const {post,busy,toast,fail}=useIo();const me=useCurrentStaff(),staff=useStaffNames();const [err,setErr]=useState(""),[print,setPrint]=useState(false);
 const all=rowsOf(useRead<Row[]>(print?"exceptions":null)),names=usePatientNames((all??[]).map(x=>s(x.patientRef)));const med=useMedicineNames(lang);
 const id=s(e.exceptionId).toLowerCase(),state=s(e.status),what=factText(e.evidence)||stateLabel(e.kind,lang);
 const outcome=(v:unknown)=>{const o=OUTCOMES.find(x=>x[0]===s(v));return o?say(o[1],o[2]):s(v)||"—";};
 const lead=<p><b>{patient}</b> · {what}</p>;
 if(state==="RESOLVED")return <>{lead}<p><Tag tone="Resolved" text={word(lang,"Resolved")}/> {outcome(e.proposedOutcome)} {s(e.proposedEvidence)}</p>
  {stopNotAnswered(e)&&<><Note tone="warn" icon={AlertTriangle}>{say("The confirmation of this stop has not arrived at the prescriber yet.","La confirmation de cet arrêt n’est pas encore arrivée au prescripteur.")}</Note>{!technician&&<Bar><RetryStop e={e} done={done}/></Bar>}</>}</>;
 if(technician)return <>{lead}<Note icon={Info}>{say("The pharmacist settles it.","Le pharmacien le règle.")}</Note></>;
 if(state==="PROPOSED"){
  const mine=two.problems&&!!me&&s(e.proposedBy).toLowerCase()===me.toLowerCase();
  return <>{lead}<p>{say("Proposed: ","Proposé : ")}<b>{outcome(e.proposedOutcome)}</b> · {s(e.proposedEvidence)||"—"} · {say("by ","par ")}{staffName(staff,s(e.proposedBy),lang)}</p>
   {mine?<Note tone="warn" icon={Users}>{say("You proposed this. A different person confirms.","Vous l’avez proposé. Une autre personne confirme.")}</Note>
    :<Ok err={err} icon={CheckCheck} off={busy&&say("Working…","En cours…")} onClick={()=>void post("exceptions/"+id+"/resolution",{}).then(r=>r.ok?done(say("Problem resolved","Problème résolu")):setErr(refusalWords(r.error,lang)))}>{say("Confirm","Confirmer")}</Ok>}</>;
 }
 return <>{lead}<ProposeOutcome e={e} done={done}>
   <Bar>{s(e.dispenseStatus)==="CONSUME_PENDING"&&isId(e.dispenseId)&&<AskAnswer id={s(e.dispenseId)} done={done}/>}{s(e.kind)==="UNCONFIRMED_HANDOVER"&&isId(e.dispenseId)&&<B icon={Send} off={busy&&say("Working…","En cours…")} onClick={()=>void post("dispenses/"+s(e.dispenseId).toLowerCase()+"/handover-confirmation",{}).then(r=>r.ok?toast(say("Confirmation sent","Confirmation envoyée")):fail(refusalWords(r.error,lang)))}>{say("Send confirmation to prescriber again","Renvoyer la confirmation au prescripteur")}</B>}
    <B icon={Printer} onClick={()=>setPrint(true)}>{say("Print problem list","Imprimer la liste des problèmes")}</B></Bar></ProposeOutcome>
  {print&&all&&<DocPreview docId="problems" lang={lang} onClose={()=>setPrint(false)} data={{exceptions:all.map(x=>s(x.exceptionId)===s(e.exceptionId)?{...x,patientRef:s(x.patientRef)||s(e.patientRef)}:x),med,person:v=>s(v)&&s(v)===s(e.patientRef)?patient:names(v),today:todayStr()}}/>}</>;
}
function ProposeOutcome({e,done,children}:{e:Row;done:(m:string)=>void;children?:ReactNode}){
 const {lang,say}=useSay();const two=useSecondPerson();const {post,busy}=useIo();const [out,setOut]=useState(""),[ev,setEv]=useState(""),[err,setErr]=useState("");
 return <><Field label={say("Outcome","Issue")}><select value={out} onChange={x=>setOut(x.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{OUTCOMES.map(([v,en,fr])=><option key={v} value={v}>{say(en,fr)}</option>)}</select></Field>
  <Field label={s(e.kind)==="STOP_REQUESTED"?say("What was done","Ce qui a été fait"):say("Evidence (3 to 1000 letters)","Preuve (3 à 1000 lettres)")}><textarea rows={3} value={ev} onChange={x=>setEv(x.target.value)}/></Field>
  {children}
  <Ok err={err} icon={s(e.kind)==="STOP_REQUESTED"?Hand:Send} off={busy&&say("Working…","En cours…")} onClick={()=>{if(!out||ev.trim().length<3||ev.length>1000)return setErr(say("Choose the outcome and write the evidence.","Choisissez l’issue et écrivez la preuve."));
   void post("exceptions/"+s(e.exceptionId).toLowerCase()+"/proposal",{outcome:out,evidence:ev.trim()}).then(r=>r.ok?done(secondPersonWords(two.problems,say("Proposed. A different person confirms","Proposé. Une autre personne confirme"),"said",lang)):setErr(refusalWords(r.error,lang)));}}>{s(e.kind)==="STOP_REQUESTED"?say("Confirm the stop","Confirmer l’arrêt"):say("Submit","Envoyer")}</Ok></>;
}
/** One supply handed over: what, which batch, to whom and by whom; the label again; and Reconcile for a different person. */
export function GivenDetail({d,med,label,done}:{d:Row;med:(c:unknown)=>string;label:()=>void;done:(m:string)=>void}){
 const {lang,say}=useSay();const two=useSecondPerson();const {post,busy}=useIo();const me=useCurrentStaff(),staff=useStaffNames();const [err,setErr]=useState("");
 const read=useRead<Row>("dispenses/"+s(d.dispenseId).toLowerCase()),x=read&&read!=="failed"?read:null,h=(x?.handover as Row[]|undefined)?.[0];
 const by=s(x?.handedOverBy)||s(h?.actorId)||s(d.handedOverBy),closed=s(x?.status??d.status)==="RECONCILED",mine=two.problems&&!!me&&!!by&&by.toLowerCase()===me.toLowerCase(),st=closed?"Reconciled":"Handed over";
 const technician=useContext(PharmacyTechnician),rights=useContext(StockRights),wrong=Boolean(s(x?.givenInErrorAt)||s(d.givenInErrorAt)),[step,setStep]=useState<""|"error"|"return">("");
 const taken=s(h?.recipientName);
 if(x&&step==="error")return <GivenInErrorForm d={d} done={done}/>;
 if(x&&step==="return")return <ReturnGivenForm d={d} x={x} done={done}/>;
 return <><p>{med(d.productCode)} × {quantityWords(d.quantity,d.unit,lang)} · {say("batch","lot")} {s(x?.batchNo)||s(d.batchNo)||"—"} · {s(h?.recipientRef)||s(d.recipientRef)||"—"}{taken&&<> ({taken})</>} · {say("by","par")} {by?staffName(staff,by,lang):"—"}</p>
  <p><Tag tone={st} text={word(lang,st)}/> {wrong&&<Tag tone="Given in error" text={word(lang,"Given in error")}/>}</p>
  <Bar><B icon={Printer} onClick={label}>{say("Print label","Imprimer l’étiquette")}</B>
   {x&&rights.record&&<B icon={Undo2} onClick={()=>setStep("return")}>{say("Record a return","Noter un retour")}</B>}
   {x&&!wrong&&!technician&&<B icon={AlertTriangle} onClick={()=>setStep("error")}>{say("Given in error","Remis par erreur")}</B>}</Bar>
  {closed||technician?null:read==="failed"?<Note tone="warn" icon={AlertTriangle}>{say("This supply could not be read. Try again.","Cette remise n’a pas pu être lue. Réessayez.")}</Note>
   :!x?<p className={css.g} role="status">{say("Loading…","Chargement…")}</p>
   :mine?<Note tone="warn" icon={Users}>{say("You handed this over. A different person reconciles it.","Vous avez remis ce médicament. Une autre personne le rapproche.")}</Note>
   :<Ok err={err} icon={CheckCheck} off={busy&&say("Working…","En cours…")} onClick={()=>void post("dispenses/"+s(d.dispenseId).toLowerCase()+"/reconciliation",{}).then(r=>r.ok?done(say("Reconciled","Rapproché")):setErr(refusalWords(r.error,lang)))}>{say("Reconcile","Rapprocher")}</Ok>}</>;
}

// ---------------- Patient Medications ----------------
function PatientsPage(){
 const {lang,say}=useSay();const q=useQueue();
 // One medicine opens at once; with several each prescription is listed, so that none is out of reach.
 const show=(g:Row[])=>g.length===1?location.assign(prescriptionHref(g[0].orderRef)??"#"):q.drawer.open({title:<PatientOf r={g[0]}/>,body:<>{g.map(r=><Line key={s(r.orderRef)+s(r.productCode)}><span><b>{q.med(r.productCode)}</b> × {quantityWords(r.quantity,r.unit,lang)}<br/><Tag tone={statusOf(r)} text={word(lang,statusOf(r))}/></span><B icon={FolderOpen} href={prescriptionHref(r.orderRef)}>{say("Open","Ouvrir")}</B></Line>)}</>});
 const people=useMemo(()=>{const m=new Map<string,Row[]>();for(const r of q.rows??[]){if(s(r.status)==="CANCELLED")continue;/* stopped by the doctor: not a current medicine */const k=s(r.patientRef);m.set(k,[...(m.get(k)??[]),r]);}return q.rows?[...m.values()]:null;},[q.rows]);
 return <>{q.drawer.node}<List rows={fromRead(q.raw,()=>people??[])} per={12} keyOf={g=>s(g[0].patientRef)} label={say("Patient Medications","Médicaments du patient")} search={g=>nameOf(g[0],q.names)+g.map(r=>q.med(r.productCode)).join(" ")}
  chips={[{key:"Has allergy",text:say("Has allergy","A une allergie")},{key:"None known",text:say("None known","Aucune connue")},...(q.rows?.some(allergyNotRead)?[{key:"Not read",text:say("Allergies not read yet","Allergies pas encore lues")}]:[])]} chipOf={g=>g.some(r=>r.allergyOnRecord===true)?["Has allergy"]:g.some(r=>r.allergyOnRecord===false)?["None known"]:g.some(allergyNotRead)?["Not read"]:[]}
  empty={say("Nothing matches.","Rien ne correspond.")} open={show}
  cols={[{head:say("Patient","Patient"),cell:g=>nameOf(g[0],q.names),sort:g=>nameOf(g[0],q.names)},{head:say("Current medicines","Médicaments actuels"),cell:g=>say(`${g.length} active`,`${g.length} en cours`),sort:g=>g.length},
   {head:say("Allergy","Allergie"),cell:g=><AllergyCell patient={s(g[0].patientRef)}/>,sort:g=>g.some(r=>r.allergyOnRecord===true)?0:g.some(r=>r.allergyOnRecord===false)?1:2},{head:"",cell:g=><B icon={FolderOpen} onClick={()=>show(g)}>{say("Open record","Ouvrir le dossier")}</B>}]}/></>;
}
function AllergyCell({patient}:{patient:string}){const {lang,say}=useSay();const a=usePatientAllergyStatus(patient||null,lang);return <>{a.status==="present"?a.summary:a.status==="none"?say("None known","Aucune connue"):allergyGapWords(a.why,lang)}</>;}

// ---------------- Drug Information ----------------
function DrugInfoPage(){
 const {lang,say}=useSay();const two=useSecondPerson();const med=useMedicineNames(lang);const drawer=useDrawer();const {toast}=useIo();const rights=useContext(StockRights);const [tick,setTick]=useState(0);
 const show=(code:string)=>drawer.open({title:med(code),body:<MedicineDetail code={code} />});
 // A row opens the full medicine page, as drawn. The pharmacy keeps its codes in capitals.
 const go=(code:string)=>{const to=medicineHref(code.toUpperCase());if(to)location.assign(to);else show(code);};
 const {medicine}=useFocus();
 useOnce(!!medicine&&med.list.length>0,()=>show(medicine!));
 const classify=(id:string)=>drawer.open({title:say("Controlled medicine","Médicament contrôlé")+" · "+med(id),body:<ClassifyForm id={id} done={()=>{drawer.close();toast(secondPersonWords(two.settings,say("Classification proposed. Another person approves.","Classement proposé. Une autre personne approuve."),"said",lang));setTick(n=>n+1);}}/>});
 // Which medicines are sold without a prescription is said here, where the medicine is managed.
 const {mayMark,maySee}=useMayMark(),[marked,setMarked]=useState(0),mark=(id:string)=>drawer.open({title:say("Sold without a prescription","Vendu sans ordonnance")+" · "+med(id),body:<CounterSaleMark id={id} name={med(id)} done={m=>{drawer.close();toast(m);setMarked(n=>n+1);}}/>});
 return <>{/* The list was read and holds nothing: a new hospital reads what is missing. */med.state==="ready"&&!med.entries.length&&<Note tone="warn" icon={Info}>{say("No medicine is approved in the hospital’s medicines list yet, so none can be classified, received or given. The list is submitted and approved under First-day clinical set-up.","Aucun médicament n’est encore approuvé dans la liste de l’hôpital : aucun ne peut être classé, reçu ou remis. La liste est soumise et approuvée dans Mise en service clinique.")}</Note>}<MedicineList med={med} tick={tick} classify={rights.classify?classify:undefined} mark={mayMark?mark:undefined} sold={maySee?marked:undefined} open={go} dose={code=><DoseCell code={code}/>} caution={code=>{const c=med.detailOf(code)?.restrictions.map(r=>caution(lang,r)).filter(Boolean).join(", ");return c?<span>{c}</span>:<span title={say(...NOT_YET)}>—</span>;}}/>
  <p className={css.g} style={{marginTop:10}}>{say("Doses and cautions come from the hospital's approved drug reference. A dash means that nothing is approved for that medicine yet.","Les doses et précautions viennent de la référence approuvée de l’hôpital. Un tiret indique que rien n’est encore approuvé pour ce médicament.")}</p>{rights.classify&&<Bar><FirstDayLink lang={lang}/></Bar>}{drawer.node}</>;
}
/**
 * Classify one medicine as controlled or not (its PRODUCT_CONTROL rule). The largest quantity and the unit are asked, never proposed; a controlled
 * medicine always has a witness. It is in force after another person approves it under Settings.
 */
function ClassifyForm({id,done}:{id:string;done:()=>void}){
 const {lang,say}=useSay();const two=useSecondPerson();const {post,busy}=useIo();const med=useMedicineNames(lang);const stock=rowsOf(useRead<Row[]>("stock")),rulesRead=useRead<Row[]>("config/PRODUCT_CONTROL"),rules=rowsOf(rulesRead);
 const units=useUnits(id,med,stock),entry=med.entries.find(e=>e.id===id),now=rules&&entry?controlOf(rules,entry,med.entries.filter(e=>e.code===entry.code).length>1):null;
 const [f,setF]=useState<{c?:string;w?:string;q?:string;u?:string;src?:string}>({}),[err,setErr]=useState("");
 const set=(k:keyof typeof f)=>(e:{target:{value:string}})=>{setErr("");setF(x=>({...x,[k]:e.target.value}));};
 if(!now)return <p className={css.g} role={rulesRead==="failed"?"alert":"status"}>{rulesRead==="failed"?say(...NOT_READ):say("Loading pharmacy records…","Chargement des dossiers de la pharmacie…")}</p>;
 // What is in force stands in the form; a medicine never classified starts empty.
 const c=f.c??(now.state==="none"?"":now.state==="controlled"?"yes":"no"),q=f.q??s(now.body?.maxDispenseQuantity),u=f.u??(s(now.body?.unit)||units.own(id)),wit=f.w??(now.body?.witnessRequired===true?"yes":"no");
 return <>
  <p>{now.state==="none"?say("Not classified: the pharmacy cannot give this medicine until this is approved.","Non classé : la pharmacie ne peut pas remettre ce médicament tant que ceci n’est pas approuvé."):secondPersonWords(two.settings,say("The rule in use stays until another person approves the new one.","La règle en vigueur reste jusqu’à ce qu’une autre personne approuve la nouvelle."),"note",lang)}</p>
  {now.waiting&&<Note tone="warn" icon={AlertTriangle}>{say("A proposal for this medicine already waits under Settings.","Une proposition pour ce médicament attend déjà dans Réglages.")}</Note>}
  <Field label={say("Controlled medicine *","Médicament contrôlé *")}><select value={c} onChange={set("c")}><option value="">{say("Choose…","Choisir…")}</option><option value="yes">{say("Yes, controlled","Oui, contrôlé")}</option><option value="no">{say("No","Non")}</option></select></Field>
  {c==="yes"?<Note icon={Info}>{say("A controlled medicine always needs a witness and a second person.","Un médicament contrôlé exige toujours un témoin et une seconde personne.")}</Note>
   :c==="no"&&<Field label={say("Witness required","Témoin requis")}><select value={wit} onChange={set("w")}><option value="no">{say("No","Non")}</option><option value="yes">{say("Yes","Oui")}</option></select></Field>}
  <Field label={say("Largest quantity per dispense *","Quantité maximale par dispensation *")}><input inputMode="decimal" value={q} onChange={set("q")}/></Field><Packs text={med.packs(id,q)}/>
  <Field label={say("Unit *","Unité *")}><select value={u} onChange={set("u")}><option value="">{say("Choose…","Choisir…")}</option>{units.units.map(([v,en,fr])=><option key={v} value={v}>{say(en,fr)}</option>)}</select></Field>
  <Field label={say("Source of the decision (law, committee, document) *","Source de la décision (loi, comité, document) *")}><input maxLength={400} value={f.src??""} onChange={set("src")}/></Field>
  <Note icon={Info}>{say("Another pharmacist approves it under Settings, Waiting for review.","Un autre pharmacien l’approuve dans Réglages, En attente de revue.")}</Note>
  <Ok err={err} icon={Send} off={busy&&say("Working…","En cours…")} onClick={()=>{const unclear=askClearNumber(q,lang==="fr");if(unclear)return setErr(unclear);const body=controlBody({controlled:c?c==="yes":null,maxQty:q,unit:u,witness:wit==="yes"}),source=(f.src??"").trim();
   if(!body||source.length<3)return setErr(say("Still to fill: ","Reste à remplir : ")+[!c&&say("controlled or not","contrôlé ou non"),!(Number(q)>0)&&say("largest quantity (a number above 0)","quantité maximale (un nombre supérieur à 0)"),!u&&say("unit","unité"),source.length<3&&say("source","source")].filter(Boolean).join(", ")+".");
   void post("config/PRODUCT_CONTROL",{key:now.key,body,sourceCitation:source}).then(r=>r.ok?done():setErr(r.error==="permission_denied"?say("Your job cannot propose this. The pharmacist and the pharmacy technician can.","Votre poste ne permet pas cette proposition. Le pharmacien et le préparateur en pharmacie le peuvent."):r.error==="busy"?"":serverMessage(r.error,lang)));}}>{say("Send for approval","Envoyer pour approbation")}</Ok></>;
}
/** The usual adult dose of the hospital's approved reference for one row shown (at most one page of rows is read). No reference: a dash, never a guess. */
function DoseCell({code}:{code:string}){
 const c=code.toUpperCase();const read=useRead<Row>(/^[A-Z0-9_.-]{1,80}$/.test(c)?"medicines/"+c+"/reference":null);
 return <>{s((read&&read!=="failed"?read.reference as Row|null:null)?.usualAdultDose)||"—"}</>;
}
/** One medicine: its code and the hospital's batches of it, read from the pharmacy service. Caution text is the formulary entry's restrictions when recorded; no service gives a usual adult dose yet. */
/* It reads the stock itself: the drawer may open before the page has it. */
function MedicineDetail({code}:{code:string}){
 const read=useRead<Row[]>("stock"),stock=rowsOf(read),unread=useUnread();
 const {lang,say}=useSay();const md=useMedicineNames(lang);const batches=stock?.filter(b=>isBatchOf(b,code))??null;
 return <><Line><span>{say("Code","Code")}</span><b>{code}</b></Line>
  <Line><span>{say("Usual adult dose","Dose adulte habituelle")}</span><span><DoseCell code={code}/></span></Line>
  <Line><span>{say("Caution","Précaution")}</span>{(()=>{const c=md.detailOf(code)?.restrictions.map(r=>caution(lang,r)).filter(Boolean).join(", ");return c?<span>{c}</span>:<span title={say(...NOT_YET)}>—</span>;})()}</Line>
  <Card title={say("Batches","Lots")}>{batches===null?<p className={css.g} role="status">{unread(read)}</p>:batches.length?<Table2 label={say("Batches","Lots")} head={[say("Batch","Lot"),say("Expiry","Péremption"),say("On hand","En stock"),say("Status","État")]}
   rows={batches.map(b=>[<Link key="b" className={css.blue} href={batchHref(b.batchId)??"#"}>{s(b.batchNo)||"—"}</Link>,monthYear(b.expiryDate),qty(b.onHand)||"0",<Tag key="t" tone={stockState(b)} text={word(lang,stockState(b))}/>])}/>:<p className={css.g}>{say("No batch of this medicine.","Aucun lot de ce médicament.")}</p>}</Card></>;
}
/** One batch from the pharmacy service, with the hold actions the service records (quarantine, recall, release). */
function BatchDetail({id,med,done}:{id:string;med:ReturnType<typeof useMedicineNames>;done:(m:string)=>void}){
 const {lang,say}=useSay();const two=useSecondPerson();const {post,busy}=useIo();const b=useRead<Row>("batches/"+id);const [why,setWhy]=useState(""),[err,setErr]=useState("");
 const [supplier,setSupplier]=useState(""),[supQty,setSupQty]=useState(""),[supLoc,setSupLoc]=useState(""),[supCode,setSupCode]=useState(""),[supWhy,setSupWhy]=useState("");
 const adjOutReasons=codesOf(useRead<Row[]>("config/MOVEMENT_REASONS"),"ADJUST_OUT");
 if(b===null)return <p className={css.g}>{say("Loading…","Chargement…")}</p>;
 if(b==="failed")return <Note tone="danger" icon={AlertTriangle}>{say("This batch could not be read.","Ce lot n’a pas pu être lu.")}</Note>;
 const held=s(b.status)==="QUARANTINED";
 const balances=Array.isArray(b.balances)?b.balances as Row[]:[];
 const onHandTotal=balances.reduce((n,x)=>n+Number(s(x.onHand)||"0"),0);
 const useFirst=Boolean(b.useFirst);
 const supLocEff=supLoc||s(balances[0]?.locationCode);
 const useFirstAct=()=>{if(!useFirst&&why.trim().length<3)return setErr(say("Give the reason in the Reason field above.","Indiquez le motif dans le champ Motif ci-dessus."));void post("batches/"+id+"/use-first",{useFirst:!useFirst,reason:why.trim()}).then(r=>r.ok?done(useFirst?say("Use-first mark removed","Marque « à utiliser en premier » retirée"):say("Marked to be used first","Marqué à utiliser en premier")):setErr(serverMessage(r.error,lang)));};
 const supplierAct=()=>{const unclear=askClearNumber(supQty,lang==="fr");if(unclear)return setErr(unclear);const q=(supQty||String(onHandTotal)).trim();if(!/^[0-9]+(\.[0-9]+)?$/.test(q)||Number(q)<=0)return setErr(say("Enter a quantity above 0.","Saisissez une quantité supérieure à 0."));if(!supplier.trim()||!supCode||supWhy.trim().length<3||!supLocEff)return setErr(say("Fill the supplier, the reason code and the reason (at least 3 letters).","Remplissez le fournisseur, le code motif et le motif (au moins 3 lettres)."));void post("batches/"+id+"/return-to-supplier",{quantity:q,locationCode:supLocEff,supplierRef:supplier.trim(),reasonCode:supCode,reason:supWhy.trim()}).then(r=>r.ok?done(secondPersonWords(two.stock,say("Return proposed, waiting for a second person","Retour proposé, en attente d’une seconde personne"),"said",lang)):setErr(refusalWords(r.error,lang)));};
 const act=(path:string,body:Record<string,unknown>,m:string)=>{if(path!=="quarantine-release"&&!why.trim())return setErr(say("Give the reason.","Indiquez le motif."));void post("batches/"+id+"/"+path,body).then(r=>r.ok?done(m):setErr(refusalWords(r.error,lang)));};
 return <><Line><span>{say("Medicine","Médicament")}</span><b>{med(b.productCode)}</b></Line><Line><span>{say("Batch","Lot")}</span><b>{s(b.batchNo)||"—"}</b></Line>
  <Line><span>{say("Expiry","Péremption")}</span><span>{showDay(b.expiryDate)||"—"}</span></Line><Line><span>{say("On hand","En stock")}</span><span>{quantityWords(onHandTotal,b.unit,lang)}</span></Line>
  <Line><span>{say("Status","État")}</span><Tag tone={stockState(b)} text={word(lang,stockState(b))}/></Line>
  {held?<Ok err={err} icon={Undo2} off={busy&&say("Working…","En cours…")} onClick={()=>act("quarantine-release",{},say("Released from quarantine","Quarantaine levée"))}>{say("Release from quarantine","Lever la quarantaine")}</Ok>
   :<><Field label={say("Reason","Motif")}><input value={why} onChange={e=>{setWhy(e.target.value);setErr("");}}/></Field>
    <Bar><B icon={Lock} off={busy&&say("Working…","En cours…")} onClick={()=>act("quarantine",{reason:why.trim()},say("Batch quarantined","Lot mis en quarantaine"))}>{say("Quarantine","Quarantaine")}</B>
     <B icon={AlertTriangle} off={busy&&say("Working…","En cours…")} onClick={()=>act("recall",{reason:why.trim()},say("Batch recalled","Lot rappelé"))}>{say("Recall","Rappeler")}</B></Bar>
    {err&&<p className={css.err} role="alert">{err}</p>}</>}
   {s(b.status)==="ACTIVE"&&<><Line><span>{say("Use first","À utiliser en premier")}</span>{useFirst?<Tag tone="Pending" text={word(lang,"Use first")}/>:<span>—</span>}</Line>
    <Bar><B icon={ArrowUpCircle} off={busy&&say("Working…","En cours…")} onClick={useFirstAct}>{useFirst?say("Remove use first","Retirer « à utiliser en premier »"):say("Move to use first","Marquer à utiliser en premier")}</B></Bar></>}
   {s(b.status)!=="RECALLED"&&<><h3 style={{marginTop:14}}>{say("Return to supplier","Retour au fournisseur")}</h3>
    <Field label={say("Quantity","Quantité")}><input inputMode="decimal" value={supQty} placeholder={String(onHandTotal)} onChange={e=>setSupQty(e.target.value)}/></Field><Packs text={med.packs(b.productCode,supQty)}/>
    <Field label={say("Location","Emplacement")}><select value={supLocEff} onChange={e=>setSupLoc(e.target.value)}>{balances.map(x=><option key={s(x.locationCode)} value={s(x.locationCode)}>{s(x.locationCode)}</option>)}</select></Field>
    <Field label={say("Supplier","Fournisseur")}><input value={supplier} onChange={e=>setSupplier(e.target.value)}/></Field>
    <Field label={say("Reason code","Code motif")}><select value={supCode} onChange={e=>setSupCode(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{(adjOutReasons??[]).map(c=><option key={c} value={c}>{stateLabel(c,lang)}</option>)}</select></Field>
    {adjOutReasons&&!adjOutReasons.length&&<><Note tone="warn" icon={AlertTriangle}>{refusalWords("movement_reasons_not_configured",lang)}</Note><FirstDayLink lang={lang}/></>}
    <Field label={say("Reason","Motif")}><textarea rows={2} value={supWhy} onChange={e=>setSupWhy(e.target.value)}/></Field>
    <Note icon={Info}>{secondPersonWords(two.stock,say("Stock falls only after a different person approves.","Le stock ne baisse qu’après l’approbation d’une autre personne."),"note",lang)}</Note>
    <Ok err="" icon={Truck} off={busy&&say("Working…","En cours…")} onClick={supplierAct}>{say("Propose return","Proposer le retour")}</Ok></>}
  </>;
}

// ---------------- Inventory, Stock & Expiry, Returns & Waste: stock and movements ----------------
export function useStock(){
 const {lang}=useSay();const [tick,setTick]=useState(0);const read=useRead<Row[]>("stock",tick),stockRead=useMemo(()=>Array.isArray(read)?withMedicineTotals(read,facilityToday()):read,[read]),movesRead=useRead<Row[]>("movements",tick),stock=rowsOf(stockRead),moves=rowsOf(movesRead);const med=useMedicineNames(lang);
 return {stock,moves,stockRead,movesRead,med,refresh:()=>setTick(n=>n+1)};
}
const TYPE:Record<string,[string,string]>={RECEIPT:["Receipt","Réception"],RETURN:["Return","Retour"],ADJUST_IN:["Adjustment in","Ajustement positif"],ADJUST_OUT:["Adjustment out","Ajustement négatif"]};
/** Where a movement comes from: the drawn words, then the hospital's own storage places as its stock names them; "Other" keeps free text. */
const SOURCES:[string,string][]=[["Central stores","Magasin central"],["Supplier","Fournisseur"],["Count","Comptage"]];
const sourceWord=(v:unknown,say:(en:string,fr:string)=>string)=>{const w=SOURCES.find(x=>x[0]===s(v));return w?say(...w):s(v);};
/** The drawn units of a batch. The hospital's own spelling (rule of the medicine, or stock already held) always wins over these. */
const UNITS:[string,string][]=[["Tablet","Comprimé"],["Capsule","Gélule"],["Vial","Flacon"],["Ampoule","Ampoule"],["Inhaler","Inhalateur"],["Sachet","Sachet"]];
/** A storage place or a source in words: the drawn words, or the hospital's own code read as words. */
const placeWord=(v:unknown,lang:"en"|"fr")=>stateLabel(v,lang);
/** The storage places offered: those the stock already uses, then the two the drawing names. */
const STANDARD_PLACES=["MAIN_SHELVES","FRIDGE"];
const placesOf=(stock:Row[]|null)=>[...new Set([...(stock??[]).map(x=>s(x.locationCode)).filter(Boolean),...STANDARD_PLACES])];
/** A refused stock command in words; a missing right says which jobs have it. */
const stockRefusal=(e:string,lang:"en"|"fr")=>e==="permission_denied"?(lang==="fr"?"Votre poste ne permet pas d’enregistrer du stock. Le pharmacien et le préparateur en pharmacie le peuvent.":"Your job cannot record stock. The pharmacist and the pharmacy technician can.")
 :e==="duplicate_record"?(lang==="fr"?"Ce lot de ce médicament est déjà enregistré. Choisissez-le dans la liste des lots.":"This batch of this medicine is already registered. Choose it in the batch list."):refusalWords(e,lang);
/** The storage place: one of the list, or a new one the person writes. */
function PlacePick({value,onChange,stock,label}:{value:string;onChange:(v:string)=>void;stock:Row[]|null;label?:string}){
 const {lang,say}=useSay();const [other,setOther]=useState(false);
 return <><Field label={label??say("Put away in","Rangé dans")}><select value={other?"*":value} onChange={e=>{const v=e.target.value;setOther(v==="*");onChange(v==="*"?"":v);}}><option value="">{say("Choose…","Choisir…")}</option>{placesOf(stock).map(l=><option key={l} value={l}>{placeWord(l,lang)}</option>)}<option value="*">{say("Other place","Autre endroit")}</option></select></Field>
  {other&&<Field label={say("Name of the place","Nom de l’endroit")}><input value={value} maxLength={40} onChange={e=>onChange(e.target.value)}/></Field>}</>;
}
const ownMove=(m:Row,me:string|null)=>!!me&&s(m.proposedBy).toLowerCase()===me.toLowerCase();
const moveState=(m:Row)=>({PROPOSED:"Proposed",PENDING:"Proposed",APPROVED:"Approved",REJECTED:"Rejected"} as Record<string,string>)[s(m.status)]??s(m.status);
/** Proposes one stock movement. A return also says whose medicine it was and its condition, because the service refuses it otherwise. */
export function MoveForm({kind,stock,med,done}:{kind?:string;stock:Row[]|null;med:ReturnType<typeof useMedicineNames>;done:()=>void}){
 const {lang,say}=useSay();const two=useSecondPerson();const {post,busy}=useIo();
 const [place,setPlace]=useState("");const [k,setK]=useState(kind??""),[batch,setBatch]=useState(""),[qty,setQty]=useState(""),[src,setSrc]=useState(""),[other,setOther]=useState(false),[code,setCode]=useState(""),[err,setErr]=useState("");
 // A return says whose medicine it is and in which state it comes back: the service refuses it otherwise.
 const [patient,setPatient]=useState(""),[state,setState]=useState(""),[out,setOut]=useState(""),back=k==="RETURN",rule=codesOf(useRead<Row[]>("config/DISPENSING"),"RETURN_DEFAULT")?.[0],fate=returnFate(state,out,rule);
 const reasons=codesOf(useRead<Row[]>("config/MOVEMENT_REASONS"),k||"RECEIPT");
 // One batch may stand in two places: the row chosen says which one is moved.
 const b=stock?.find(x=>s(x.batchId).toLowerCase()+"|"+s(x.locationCode)===batch);
 return <>{kind?<p><b>{say(...TYPE[kind])}</b></p>:<Field label={say("Movement","Mouvement")}><select value={k} onChange={e=>setK(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{["RETURN","ADJUST_IN","ADJUST_OUT"].map(t=><option key={t} value={t}>{say(...TYPE[t])}</option>)}</select></Field>}
  <Field label={say("Batch","Lot")}><select value={batch} onChange={e=>setBatch(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{(stock??[]).map(x=><option key={s(x.batchId)+s(x.locationCode)} value={s(x.batchId).toLowerCase()+"|"+s(x.locationCode)}>{[s(x.batchNo),med(x.productCode),s(x.locationCode)?placeWord(x.locationCode,lang):""].filter(Boolean).join(" · ")}</option>)}</select></Field>
  <Field label={say("Quantity","Quantité")}><input type="number" value={qty} onChange={e=>setQty(e.target.value)}/></Field><Packs text={b?med.packs(b.productCode,qty):""}/>
  <Field label={say("Source or location","Source ou emplacement")}><select value={other?"*":src} onChange={e=>{const v=e.target.value;setOther(v==="*");setSrc(v==="*"?"":v);}}><option value="">{say("Choose…","Choisir…")}</option>{SOURCES.map(([en,fr])=><option key={en} value={en}>{say(en,fr)}</option>)}{[...new Set((stock??[]).map(x=>s(x.locationCode)).filter(Boolean))].map(l=><option key={l} value={l}>{placeWord(l,lang)}</option>)}<option value="*">{say("Other","Autre")}</option></select></Field>
  {other&&<Field label={say("Write the source or location","Écrivez la source ou l’emplacement")}><input value={src} maxLength={120} onChange={e=>setSrc(e.target.value)}/></Field>}
  <Field label={say("Reason code","Code motif")}><select value={code} onChange={e=>setCode(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{(reasons??[]).map(c=><option key={c} value={c}>{stateLabel(c,lang)}</option>)}</select></Field>
  {k&&reasons&&!reasons.length&&<><Note tone="warn" icon={AlertTriangle}>{refusalWords("movement_reasons_not_configured",lang)}</Note><FirstDayLink lang={lang}/></>}
  {back&&<><PatientPicker id="ph-return-patient" value={patient} onChange={v=>{setPatient(v);setErr("");}} lang={lang} label={say("Patient who brings it back","Patient qui le rapporte")}/><ReturnState state={state} onState={v=>{setState(v);setErr("");}} fate={fate} onFate={setOut}/></>}
  {/* A batch that was never received has no place yet: without one the service refuses the movement. */}
  {b&&!s(b.locationCode)&&<PlacePick value={place} onChange={setPlace} stock={stock}/>}
  <Note icon={Info}>{secondPersonWords(two.stock,say("Stock changes only after a different person approves.","Le stock ne change qu’après l’approbation d’une autre personne."),"note",lang)}</Note>
  <Ok err={err} icon={Send} off={busy&&say("Working…","En cours…")} onClick={()=>{const location=s(b?.locationCode)||placeCode(place);if(!k||!b||!location||!/^[0-9]+$/.test(qty)||+qty<=0||!src.trim()||!code)return setErr(say("Fill every field. Quantity is a whole number above 0.","Remplissez chaque champ. La quantité est un nombre entier supérieur à 0."));
   if(back&&(!isId(patient)||!state))return setErr(refusalWords("return_details_required",lang));
   if(k==="ADJUST_OUT"&&+qty>Number(s(b.available)||"0"))return setErr(say(`Only ${s(b.available)} in this batch.`,`Seulement ${s(b.available)} dans ce lot.`));
   void post("movements",{movementType:k,batchId:s(b.batchId).toLowerCase(),locationCode:location,quantity:qty,sourceRef:src.trim(),reasonCode:code,...(back?{patientRef:patient.toLowerCase(),returnCondition:state,returnOutcome:fate}:{})}).then(r=>r.ok?done():setErr(stockRefusal(r.error,lang)));}}>{say("Propose","Proposer")}</Ok></>;
}
/** The unit of a new batch: it must be the one of the medicine's rule and of the prescription, or the batch could never be given. */
function useUnits(m:string,med:ReturnType<typeof useMedicineNames>,stock:Row[]|null){
 const rules=rowsOf(useRead<Row[]>("config/PRODUCT_CONTROL"));
 // The rule may be saved under the entry or under its product code.
 const ruleUnit=(id:string)=>{const product=med.entries.find(e=>e.id===id)?.code,active=rules?.filter(q=>s(q.status)==="ACTIVE"),b=(active?.find(q=>s(q.configKey)===id)??active?.find(q=>s(q.configKey)===product))?.body;try{return s((typeof b==="string"?JSON.parse(b) as Row:b as Row|undefined)?.unit);}catch{return "";}};
 const governed=m?ruleUnit(m):"",held=[...new Set([governed,...(stock??[]).map(b=>s(b.unit))].filter(Boolean))];
 const units=[...held.map(v=>[v,stateLabel(v,"en"),stateLabel(v,"fr")] as const),...UNITS.filter(([en])=>!held.some(h=>h.toLowerCase()===en.toLowerCase())).map(([en,fr])=>[en,en,fr] as const)];
 // A new batch of a medicine with a rule is offered in the unit of the rule only: in another unit it could never be given.
 const forBatch=governed?units.filter(([v])=>v===governed):units;
 return {governed,units,forBatch,own:(id:string)=>ruleUnit(id)||s(stock?.find(b=>isBatchOf(b,id))?.unit)};
}
/**
 * Receive delivery in one go (22 December 2026): the medicine, its batch (one already registered, or a new one with its number, expiry and unit),
 * the quantity, where it is put away, where it comes from and the reason. The batch is registered and the receipt proposed by one press; a different
 * person still approves before the stock changes. It reads the stock and the medicines itself, because the drawer may open before the page has them.
 */
export function ReceiveForm({codes,batch="",onBatch,start,done}:{/** Only this medicine (the medicine page); every medicine when absent. */codes?:string[];/** A stores request whose receipt was just confirmed: its medicine, its counted quantity and its number are known. */start?:{medicine:string;quantity:string;source:string};batch?:string;/** The new batch was saved although the receipt was not. */onBatch?:()=>void;done:()=>void}){
 const {lang,say}=useSay();const {post,busy}=useIo();const med=useMedicineNames(lang);const stockRead=useRead<Row[]>("stock"),stock=rowsOf(stockRead);
 const wanted=new Set((codes??[]).map(c=>c.toUpperCase())),own=med.entries.filter(e=>wanted.has(e.id)||wanted.has(e.code)),entries=own.length?own:med.entries;
 const [f,setF]=useState<Delivery>({productCode:"",batchId:batch.toLowerCase(),batchNo:"",expiry:"",unit:"",quantity:start?.quantity??"",place:"",source:start?.source??"Supplier",reasonCode:""});
 const [find,setFind]=useState(""),[other,setOther]=useState(Boolean(start)),[err,setErr]=useState(""),[saved,setSaved]=useState("");
 const set=(k:keyof Delivery,v:string)=>{setErr("");setF(x=>({...x,[k]:v}));};
 const fixed=stock?.find(b=>s(b.batchId).toLowerCase()===f.batchId);
 // The medicine the page was opened for, or the one of the batch it was opened for.
 const known=start?.medicine?med.entries.find(e=>[e.id,e.code].some(c=>c.toUpperCase()===start.medicine.toUpperCase()))?.id:"";
 const medicine=f.productCode||known||(fixed?s(fixed.productCode):entries.length===1?entries[0].id:"");
 const units=useUnits(medicine,med,stock),unit=f.unit||(medicine?units.own(medicine):"");
 const batches=medicine?[...new Map((stock??[]).filter(b=>isBatchOf(b,medicine)&&s(b.status)==="ACTIVE").map(b=>[s(b.batchId).toLowerCase(),b])).values()]:[];
 const place=f.place||s(stock?.find(b=>s(b.batchId).toLowerCase()===f.batchId&&s(b.locationCode))?.locationCode);
 const reasons=codesOf(useRead<Row[]>("config/MOVEMENT_REASONS"),"RECEIPT"),reasonCode=f.reasonCode||deliveryReason(reasons,Boolean(start));
 const words:Record<ReceiveField,string>={medicine:say("medicine","médicament"),batchNo:say("batch number","numéro de lot"),expiry:say("expiry as MM/YYYY","péremption au format MM/AAAA"),unit:say("unit","unité"),quantity:say("quantity (a whole number above 0)","quantité (un nombre entier supérieur à 0)"),place:say("where it is put away","endroit de rangement"),source:say("where it comes from","provenance"),reason:say("reason","motif")};
 const shown=find.trim()?entries.filter(e=>(e.name+" "+e.code).toLowerCase().includes(find.trim().toLowerCase())):entries;
 const send=async()=>{
  const delivery:Delivery={...f,productCode:medicine,unit,place,reasonCode},missing=missingOf(delivery);
  if(missing.length)return setErr(say("Still to fill: ","Reste à remplir : ")+missing.map(k=>words[k]).join(", ")+".");
  // A second press while the first is still on its way is refused by the page itself and says nothing.
  const r=await receiveInOne(post,delivery);
  if(r.done)return done();
  if(r.batchId&&!f.batchId){set("batchId",r.batchId);setSaved(f.batchNo.trim());onBatch?.();}
  if(r.error!=="busy")setErr((r.stoppedAt==="receipt"?say("The batch is registered, the receipt is not. ","Le lot est enregistré, la réception ne l’est pas. "):"")+stockRefusal(r.error,lang));
 };
 return <>
  {fixed&&batch?<p><b>{med(fixed.productCode)}</b></p>:<>
   {entries.length>12&&<Field label={say("Find the medicine","Chercher le médicament")}><input type="search" value={find} onChange={e=>setFind(e.target.value)}/></Field>}
   <Field label={say("Medicine *","Médicament *")}><select value={medicine} disabled={Boolean(saved)} onChange={e=>{setErr("");setF(x=>({...x,productCode:e.target.value,batchId:"",unit:""}));}}><option value="">{say("Choose…","Choisir…")}</option>{(medicine&&!shown.some(e=>e.id===medicine)?[...entries.filter(e=>e.id===medicine),...shown]:shown).map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></Field>
   {!med.entries.length&&<p className={css.g} role="status">{say("The medicines list is being read. If it stays empty, no medicine is approved in this hospital's list yet.","La liste des médicaments est en cours de lecture. Si elle reste vide, aucun médicament n’est encore approuvé dans la liste de l’hôpital.")}</p>}</>}
  <Field label={say("Batch *","Lot *")}><select value={f.batchId} disabled={Boolean(saved||batch)} onChange={e=>set("batchId",e.target.value)}><option value="">{say("New batch","Nouveau lot")}</option>{saved&&<option value={f.batchId}>{saved}</option>}{(fixed&&!batches.includes(fixed)?[fixed,...batches]:batches).filter(b=>!saved||s(b.batchId).toLowerCase()!==f.batchId).map(b=><option key={s(b.batchId)} value={s(b.batchId).toLowerCase()}>{s(b.batchNo)} · {monthYear(b.expiryDate)}</option>)}</select></Field>
  {!f.batchId&&<><Field label={say("Batch number *","Numéro de lot *")}><input value={f.batchNo} maxLength={60} onChange={e=>set("batchNo",e.target.value)}/></Field>
   <Field label={say("Expiry (MM/YYYY) *","Péremption (MM/AAAA) *")}><input value={f.expiry} inputMode="numeric" maxLength={7} placeholder={say("MM/YYYY","MM/AAAA")} onChange={e=>set("expiry",e.target.value)}/></Field>
   {lastDayOf(f.expiry)&&lastDayOf(f.expiry)<facilityToday()&&<Note tone="warn" icon={AlertTriangle}>{say("This expiry is in the past. Check the box.","Cette péremption est passée. Vérifiez la boîte.")}</Note>}
   <Field label={say("Unit *","Unité *")}><select value={unit} onChange={e=>set("unit",e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{units.forBatch.map(([v,en,fr])=><option key={v} value={v}>{say(en,fr)}</option>)}</select></Field>
   {units.governed&&unit&&unit!==units.governed&&<Note tone="warn" icon={AlertTriangle}>{say(`The rule of this medicine uses ${stateLabel(units.governed,lang)}. A batch in another unit cannot be given.`,`La règle de ce médicament utilise ${stateLabel(units.governed,lang)}. Un lot dans une autre unité ne pourra pas être remis.`)}</Note>}</>}
  <Field label={say("Quantity received *","Quantité reçue *")}><input type="number" min={1} step={1} value={f.quantity} onChange={e=>set("quantity",e.target.value)}/></Field><Packs text={medicine?med.packs(medicine,f.quantity):""}/>
  <PlacePick value={place} onChange={v=>set("place",v)} stock={stock}/>
  <Field label={say("Where it comes from *","Provenance *")}><select value={other?"*":f.source} onChange={e=>{const v=e.target.value;setOther(v==="*");set("source",v==="*"?"":v);}}><option value="">{say("Choose…","Choisir…")}</option>{SOURCES.map(([en,fr])=><option key={en} value={en}>{say(en,fr)}</option>)}<option value="*">{say("Other, or the supplier's name","Autre, ou le nom du fournisseur")}</option></select></Field>
  {other&&<Field label={say("Write where it comes from","Écrivez la provenance")}><input value={f.source} maxLength={120} onChange={e=>set("source",e.target.value)}/></Field>}
  <Field label={say("Reason *","Motif *")}><select value={reasonCode} onChange={e=>set("reasonCode",e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{(reasons??[]).map(c=><option key={c} value={c}>{stateLabel(c,lang)}</option>)}</select></Field>
  {reasons&&!reasons.length&&<Note tone="warn" icon={AlertTriangle}>{say("No reason for a delivery is set up. The pharmacy technician proposes one under Settings, Stock movement reasons; the pharmacist approves it.","Aucun motif de livraison n’est défini. Le préparateur en pharmacie en propose un dans Réglages, Motifs de mouvement de stock ; le pharmacien l’approuve.")}</Note>}
  <Note icon={Info}>{say("The stock goes up after another pharmacist approves the receipt under Inventory, Movements.","Le stock augmente après qu’un autre pharmacien a approuvé la réception dans Inventaire, Mouvements.")}</Note>
  <Ok err={err} icon={Truck} off={busy&&say("Working…","En cours…")} onClick={()=>void send()}>{say("Receive delivery","Réceptionner la livraison")}</Ok></>;
}
/** Procurement: the requests to the stores. A confirmed delivery opens the batch form at once, with what the request already says; the batch number and the expiry are read from the box. */
function ProcurementPage(){
 const rights=useContext(StockRights);
 return <PharmacyMedicineRequests batchForm={rights.record?(r,done)=><ReceiveForm start={{medicine:r.medicineCode??"",quantity:String(r.quantityReceived??""),source:r.requestNo}} done={done}/>:undefined}/>;
}
/** Registers a batch. The expiry is typed as month and year and counts to the last day of that month. */
export function RegisterForm({med,stock,done}:{med:ReturnType<typeof useMedicineNames>;stock:Row[]|null;done:()=>void}){
 const {lang,say}=useSay();const {post,busy}=useIo();const [m,setM]=useState(""),[n,setN]=useState(""),[x,setX]=useState(""),[u,setU]=useState(""),[err,setErr]=useState("");
 const {governed,forBatch,own}=useUnits(m,med,stock);
 return <><Field label={say("Medicine","Médicament")}><select value={m} onChange={e=>{const v=e.target.value;setM(v);const unit=own(v);if(unit)setU(unit);}}><option value="">{say("Choose…","Choisir…")}</option>{med.entries.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></Field>
  <Field label={say("Batch number","Numéro de lot")}><input value={n} onChange={e=>setN(e.target.value)}/></Field><Field label={say("Expiry (MM/YYYY)","Péremption (MM/AAAA)")}><input value={x} onChange={e=>setX(e.target.value)}/></Field>
  <Field label={say("Unit","Unité")}><select value={u} onChange={e=>setU(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{forBatch.map(([v,en,fr])=><option key={v} value={v}>{say(en,fr)}</option>)}</select></Field>
  {governed&&u&&u!==governed&&<Note tone="warn" icon={AlertTriangle}>{say(`The rule of this medicine uses ${governed}. A batch in another unit cannot be given.`,`La règle de ce médicament utilise ${governed}. Un lot dans une autre unité ne pourra pas être remis.`)}</Note>}
  <Ok err={err} icon={Plus} off={busy&&say("Working…","En cours…")} onClick={()=>{const mm=/^(0[1-9]|1[0-2])\/(20\d\d)$/.exec(x);if(!m||!n.trim()||!mm||!u.trim())return setErr(say("Fill every field; expiry as MM/YYYY; the batch number must be new.","Remplissez chaque champ ; péremption au format MM/AAAA ; le numéro de lot doit être nouveau."));
   const last=new Date(Date.UTC(+mm[2],+mm[1],0)).toISOString().slice(0,10);
   void post("batches",{productCode:m,batchNo:n.trim(),expiryDate:last,unit:u.trim()}).then(r=>r.ok?done():setErr(stockRefusal(r.error,lang)));}}>{say("Register","Enregistrer")}</Ok></>;
}
/** The state a medicine came back in and what becomes of it; empty for any other movement. */
const returnWords=(m:Row,say:(en:string,fr:string)=>string)=>[RETURN_STATE[s(m.returnCondition)],RETURN_FATE[s(m.returnOutcome)]].filter(Boolean).map(w=>say(...w)).join(" · ");
/** One movement, read only: what moved, why, and who wrote and decided it. */
function MoveDetail({m,med,who,certificate}:{m:Row;med:(c:unknown)=>string;who:(id:unknown)=>string;/** Prints the destruction certificate of a medicine that was taken out to be destroyed. */certificate?:()=>void}){
 const {lang,say}=useSay();const {date}=useClock();
 const by=(id:unknown,at:unknown)=>[who(id),s(at)?date(at):""].filter(Boolean).join(" · ");
 const facts:[string,ReactNode][]=[[say("Medicine","Médicament"),<b key="m">{med(m.productCode)}</b>],[say("Batch","Lot"),<Link key="b" className={css.blue} href={batchHref(m.batchId)??"#"}>{s(m.batchNo)||"—"}</Link>],[say("Quantity","Quantité"),qty(m.quantity)],
  [say("Place","Emplacement"),s(m.locationCode)?placeWord(m.locationCode,lang):"—"],[say("Reason","Motif"),s(m.reasonCode)?stateLabel(m.reasonCode,lang):"—"],[say("Source","Source"),sourceWord(m.sourceRef,say)||"—"],
  ...(returnWords(m,say)?[[say("Condition and outcome","État et suite"),returnWords(m,say)] as [string,ReactNode]]:[]),[say("Written by","Écrit par"),by(m.proposedBy,m.proposedAt)],...(s(m.decidedBy)?[[say("Decided by","Décidé par"),by(m.decidedBy,m.decidedAt)] as [string,ReactNode]]:[]),
  ...(toDestroy(m)||s(m.witnessId)?[[say("Witness","Témoin"),s(m.witnessId)?by(m.witnessId,m.witnessedAt):say("Witness not recorded","Témoin non enregistré")] as [string,ReactNode]]:[]),
  [say("State","État"),<Tag key="s" tone={moveState(m)} text={word(lang,moveState(m))}/>]];
 return <>{facts.map(([k,v])=><Line key={k}><span>{k}</span><span>{v}</span></Line>)}
  {certificate&&toDestroy(m)&&<Bar><B icon={Printer} primary onClick={certificate}>{say("Destruction certificate","Certificat de destruction")}</B></Bar>}</>;
}
/** The two answers as two buttons: one press decides, there is no list to open first. */
function ApproveReject({err,busy,decide}:{err:string;busy:boolean;decide:(approve:boolean)=>void}){
 const {say}=useSay();const wait=busy&&say("Working…","En cours…");
 return <><Ok err={err} icon={CheckCheck} off={wait} onClick={()=>decide(true)}>{say("Approve","Approuver")}</Ok>
  <Bar><B icon={X} off={wait} onClick={()=>decide(false)}>{say("Reject","Rejeter")}</B></Bar></>;
}
function Decide({m,med,by,done}:{m:Row;med:(c:unknown)=>string;by:string;done:()=>void}){
 const {lang,say}=useSay();const {post,busy}=useIo();const [note,setNote]=useState(""),[err,setErr]=useState(""),[wit,setWit]=useState("");const pinRef=useRef<HTMLInputElement>(null);
 // A controlled medicine is destroyed in front of a witness, who types their own PIN; the PIN is never kept in the page. To reject needs none.
 const needed=m.witnessNeeded===true;
 const decide=async(approve:boolean)=>{
  const pin=pinRef.current?.value??"",named=needed&&approve;
  if(named&&(!wit.trim()||!pin))return setErr(refusalWords("witness_required",lang));
  const r=await post("movements/"+s(m.movementId).toLowerCase()+"/decision",{approve,note:note.trim()||null},named?{witnessStaffId:wit.trim(),witnessPin:pin}:undefined);
  if(pinRef.current)pinRef.current.value="";
  if(r.ok)done();else setErr(refusalWords(r.error,lang));
 };
 return <><p>{med(m.productCode)} × {qty(m.quantity)} · {sourceWord(m.sourceRef,say)||"—"} · {s(m.reasonCode)?stateLabel(m.reasonCode,lang):"—"}<br/>{returnWords(m,say)&&<>{returnWords(m,say)}<br/></>}<small>{say("Proposed by ","Proposé par ")}{by}</small></p>
  <Field label={say("Note","Note")}><textarea rows={3} maxLength={400} value={note} onChange={e=>setNote(e.target.value)}/></Field>
  {needed&&<><Note tone="warn" icon={Users}><b>{say("Witness of the destruction (controlled medicine)","Témoin de la destruction (médicament contrôlé)")}.</b> {say("A nurse, pharmacist or doctor who neither wrote nor approves this removal watches the destruction and types their own staff ID and PIN.","Un infirmier, pharmacien ou médecin qui n’a ni écrit ni approuvé cette sortie assiste à la destruction et saisit son propre identifiant et son PIN.")}</Note>
   <Field label={say("Witness staff ID","Identifiant du témoin")}><input autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={64} value={wit} onChange={e=>{setWit(e.target.value);setErr("");}}/></Field>
   <Field label={say("Witness PIN","PIN du témoin")}><input ref={pinRef} type="password" inputMode="numeric" autoComplete="off" data-lpignore="true" data-1p-ignore="" maxLength={256} defaultValue=""/></Field></>}
  <ApproveReject err={err} busy={busy} decide={approve=>void decide(approve)}/></>;
}
function moveList(rows:Rows<Row>,med:(c:unknown)=>string,say:(en:string,fr:string)=>string,lang:"en"|"fr",open:(m:Row)=>void,who:(id:unknown)=>string,me:string|null,approve:boolean){
 return <List rows={rows} per={8} keyOf={m=>s(m.movementId)} label={say("Movements","Mouvements")} search={m=>s(m.batchNo)+med(m.productCode)+s(m.movementType)+s(m.sourceRef)} chips={[{key:"Proposed",text:say("Proposed","Proposé")},{key:"Approved",text:say("Approved","Approuvé")},{key:"Rejected",text:say("Rejected","Rejeté")}]} chipOf={moveState}
  empty={say("Nothing matches.","Rien ne correspond.")} open={open} cols={[{head:say("Number","Numéro"),cell:m=>s(m.movementId).slice(0,8).toUpperCase(),sort:m=>s(m.movementId)},{head:say("Type","Type"),cell:m=>say(...(TYPE[s(m.movementType)]??[s(m.movementType),s(m.movementType)])),sort:m=>s(m.movementType)},
   {head:say("Medicine","Médicament"),cell:m=>`${med(m.productCode)} × ${qty(m.quantity)} · ${s(m.batchNo)}`},{head:say("By","Par"),cell:m=>who(m.proposedBy),sort:m=>who(m.proposedBy)},{head:say("State","État"),cell:m=><Tag tone={moveState(m)} text={word(lang,moveState(m))}/>,sort:moveState},
   {head:"",cell:m=>moveState(m)!=="Proposed"?"—":ownMove(m,me)?say("Another person approves","Une autre personne approuve"):!approve?say("The pharmacist approves","Le pharmacien approuve"):<B icon={CheckCheck} primary onClick={()=>open(m)}>{say("Approve or reject","Approuver ou rejeter")}</B>}]}/>;
}
function stockList(rows:Rows<Row>,med:(c:unknown)=>string,say:(en:string,fr:string)=>string,lang:"en"|"fr",problem:boolean,act?:(b:Row)=>ReactNode){
 const chips=[["Low","Bas"],["Expiring","Expire bientôt"],["Expired","Périmé"],["Quarantined","En quarantaine"],["Recalled","Rappelé"]].map(([en,fr])=>({key:en,text:say(en,fr)}));
 return <List rows={rows} per={problem?12:10} keyOf={b=>s(b.batchId)+s(b.locationCode)} label={say("Stock","Stock")} search={b=>med(b.productCode)+s(b.batchNo)+s(b.locationCode)} chips={chips} chipOf={b=>stockState(b)} empty={say("Nothing matches.","Rien ne correspond.")} open={b=>location.assign(batchHref(b.batchId)??"#")}
  cols={problem?[{head:say("Medicine","Médicament"),cell:b=><Link className={css.blue} style={{fontWeight:700,textDecoration:"none"}} href={medicineHref(b.productCode)??"#"}>{med(b.productCode)}</Link>,sort:b=>med(b.productCode)},
   {head:say("Problem","Problème"),cell:b=>{const st=stockState(b);return st==="Low"?say(`${qty(b.medicineAvailable??b.available)} units left`,`${qty(b.medicineAvailable??b.available)} unités restantes`):st==="Expired"?say("Expired ","Périmé ")+showDay(b.expiryDate):st==="Expiring"?say("Expires ","Expire ")+showDay(b.expiryDate):word(lang,st);},sort:b=>stockState(b)},{head:"",cell:b=>act?.(b)}]
  :[{head:say("Medicine","Médicament"),cell:b=><Link className={css.blue} style={{fontWeight:700,textDecoration:"none"}} href={medicineHref(b.productCode)??"#"}>{med(b.productCode)}</Link>,sort:b=>med(b.productCode)},{head:say("Batch","Lot"),cell:b=><Link className={css.blue} style={{textDecoration:"underline",fontWeight:700}} href={batchHref(b.batchId)??"#"}>{s(b.batchNo)}</Link>,sort:b=>s(b.batchNo)},{head:say("Expires","Expire"),cell:b=>monthYear(b.expiryDate),sort:b=>s(b.expiryDate)},
   {head:say("In stock","En stock"),cell:b=>reservedWords(b,"",lang)?<>{qty(b.available)}<br/><small className={css.g}>{reservedWords(b,"",lang)}</small></>:qty(b.available),sort:b=>Number(s(b.available)||0)},{head:say("State","État"),cell:b=><Tag tone={stockState(b)} text={word(lang,stockState(b))}/>,sort:b=>stockState(b)},{head:"",cell:b=><B icon={FolderOpen} href={batchHref(b.batchId)}>{say("Open batch","Ouvrir le lot")}</B>}]}/>;
}
/** Moves stock of one batch from one store to another. */
function TransferForm({stock,med,done}:{stock:Row[]|null;med:ReturnType<typeof useMedicineNames>;done:()=>void}){
 const {lang,say}=useSay();const two=useSecondPerson();const {post,busy}=useIo();
 const [sel,setSel]=useState(""),[dest,setDest]=useState(""),[qty,setQty]=useState(""),[why,setWhy]=useState(""),[err,setErr]=useState("");
 const row=(stock??[]).find(x=>s(x.batchId).toLowerCase()+"|"+s(x.locationCode)===sel);
 return <><Field label={say("Batch and from store","Lot et magasin de départ")}><select value={sel} onChange={e=>setSel(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{(stock??[]).filter(x=>s(x.locationCode)&&Number(s(x.available))>0).map(x=><option key={s(x.batchId)+s(x.locationCode)} value={s(x.batchId).toLowerCase()+"|"+s(x.locationCode)}>{s(x.batchNo)} · {med(x.productCode)} · {placeWord(s(x.locationCode),lang)} · {quantityWords(x.available,x.unit,lang)}</option>)}</select></Field>
  {/* The places the pharmacy already uses, in words; nobody has to know a location code. */}
  <PlacePick value={dest} onChange={setDest} stock={stock} label={say("To store","Vers le magasin")}/>
  <Field label={say("Quantity","Quantité")}><input type="number" value={qty} onChange={e=>setQty(e.target.value)}/></Field><Packs text={row?med.packs(row.productCode,qty):""}/>
  <Field label={say("Reason","Motif")}><textarea rows={3} value={why} onChange={e=>setWhy(e.target.value)}/></Field>
  <Note icon={Info}>{secondPersonWords(two.stock,say("Stock moves only after a different person approves.","Le stock ne se déplace qu’après l’approbation d’une autre personne."),"note",lang)}</Note>
  <Ok err={err} icon={Send} off={busy&&say("Working…","En cours…")} onClick={()=>{const to=dest.trim().toUpperCase().replace(/\s+/g,"_");if(!row||!/^[A-Z0-9_.-]{1,40}$/.test(to)||to===s(row.locationCode)||!/^[0-9]+$/.test(qty)||+qty<=0||why.trim().length<3)return setErr(say("Choose a batch, a different destination store, a quantity above 0 and a reason.","Choisissez un lot, un magasin de destination différent, une quantité supérieure à 0 et un motif."));
   if(+qty>Number(s(row.available)||"0"))return setErr(say(`Only ${quantityWords(row.available,row.unit,"en")} available in this store.`,`Seulement ${quantityWords(row.available,row.unit,"fr")} disponibles dans ce magasin.`));
   void post("transfers",{batchId:s(row.batchId).toLowerCase(),sourceLocationCode:s(row.locationCode),destinationLocationCode:to,quantity:qty,reason:why.trim()}).then(r=>r.ok?done():setErr(["batch_expired","batch_recalled","batch_quarantined"].includes(r.error)?say("This batch is expired, recalled or on hold: it may only go to a quarantine place.","Ce lot est périmé, rappelé ou bloqué : il ne peut aller que dans un emplacement de quarantaine."):refusalWords(r.error,lang)));}}>{say("Propose transfer","Proposer le transfert")}</Ok></>;
}
function TransferDecideForm({t,done}:{t:Row;done:()=>void}){
 const {lang,say}=useSay();const {post,busy}=useIo();const [note,setNote]=useState(""),[err,setErr]=useState("");
 return <><p>{s(t.batchNo)} · {placeWord(s(t.sourceLocationCode),lang)} → {placeWord(s(t.destinationLocationCode),lang)} · {qty(t.quantity)}<br/><small>{s(t.reason)}</small></p>
  <Field label={say("Note","Note")}><textarea rows={2} maxLength={400} value={note} onChange={e=>setNote(e.target.value)}/></Field>
  <ApproveReject err={err} busy={busy} decide={approve=>void post("transfers/"+s(t.transferId).toLowerCase()+"/decision",{approve,note:note.trim()||null}).then(r=>r.ok?done():setErr(refusalWords(r.error,lang)))}/></>;
}
type OutRows=ReturnType<typeof outOfStock>;
/** The out-of-stock rows of these pages, with the medicines never received that have an approved reorder level. */
function useOut(x:ReturnType<typeof useStock>,queue:Row[]|null|"failed"){
 const refs=useRead<Row>("medicine-reference/active"),{stock}=x,{entries,state}=x.med,today=facilityToday();
 const never=useMemo(()=>stock&&refs&&refs!=="failed"&&Array.isArray(refs.references)?neverReceived(entries,stock,refs.references as Row[],today):[],[stock,refs,entries,today]);
 return {out:stock&&queue?outOfStock(stock,rowsOf(queue)??[],today,never):null,levelsFailed:refs==="failed"||state==="failed"||state==="refused"};
}
/** The drawn out-of-stock table: why, who waits for the medicine, Substitute, Request from stores, and what the stock office holds in the same group. */
function OutTable({rows,stockRead,med,queueFailed,levelsFailed,drawer,done}:{levelsFailed:boolean;rows:OutRows|null;stockRead:Rows<Row>;med:ReturnType<typeof useMedicineNames>;queueFailed:boolean;drawer:ReturnType<typeof useDrawer>;done:(m:string)=>void}){
 const {lang,say}=useSay();const y=PHARMACY_STOCK_TEXT[lang];
 const names=usePatientNames((rows??[]).flatMap(r=>r.waiting.map(w=>s(w.patientRef))));
 const [catalogue,setCatalogue]=useState<CatalogueEntry[]|null>(null);
 useEffect(()=>{let live=true;void getCatalogue().then(c=>{if(live)setCatalogue(c);},()=>{if(live)setCatalogue([]);});return()=>{live=false;};},[]);
 const sameGroup=(code:string)=>{const n=med(code).toLowerCase(),self=catalogue?.find(c=>c.title.toLowerCase().includes(n)||n.includes(c.title.toLowerCase()));return self?catalogue!.filter(c=>c.stockClass===self.stockClass&&c.available>0&&c.stockItemId!==self.stockItemId).map(c=>c.title):[];};
 if(!rows)return stockRead==="failed"?<Note tone="danger" icon={AlertTriangle}>{say(...NOT_READ)}</Note>:<p className={css.g} role="status">{say("Loading pharmacy records…","Chargement des dossiers de la pharmacie…")}</p>;
 return <>{queueFailed&&<Note tone="warn" icon={AlertTriangle}>{say("The queue could not be read: who is waiting is not known.","La file n’a pas pu être lue : on ne sait pas qui attend.")}</Note>}
  {levelsFailed&&<Note tone="warn" icon={AlertTriangle}>{say(...LEVELS_NOT_READ)}</Note>}
  <Table2 label={say("Out of stock","En rupture")} head={[say("Medicine","Médicament"),say("Why","Pourquoi"),say("Waiting on it","En attente"),""]} rows={rows.map(o=>[
   <Link key="m" className={css.blue} style={{fontWeight:700}} href={medicineHref(o.code)??"#"}>{med(o.code)}</Link>,y.why[o.why],
   queueFailed?"—":o.waiting.length?<span key="w">{o.waiting.map((w,i)=><span key={s(w.orderRef)+i}>{i>0&&<br/>}<Link className={css.blue} style={{fontWeight:700}} href={prescriptionHref(w.orderRef)??"#"}>{nameOf(w,names)}</Link> × {qty(w.quantity)}</span>)}</span>:y.nobody,
   <span key="a">{o.waiting.length>0&&<B icon={Replace} onClick={()=>drawer.open({title:say("Change medicine","Changer de médicament")+" · "+nameOf(o.waiting[0],names),body:<SubstituteForm r={o.waiting[0]} med={med} done={done}/>})}>{y.substitute}</B>} <B icon={ShoppingCart} onClick={()=>drawer.open({title:say("Request from stores","Demander au magasin"),body:<StoresRequestForm code={o.code} med={med} done={done}/>})}>{say("Request from stores","Demander au magasin")}</B>
    <br/><span className={css.g}>{y.sameGroup} {catalogue===null?say("reading the stores…","lecture du magasin…"):sameGroup(o.code).join(", ")||y.sameGroupNone}</span></span>])}/>
  <p className={css.g} style={{marginTop:8}}>{y.outFoot}</p></>;
}
/** Drawn "Request from stores" for one medicine: the pharmacy's own medicine request, listed under Procurement. The general stock office never holds medicines. */
export function StoresRequestForm({code,med,done}:{code:string;med:ReturnType<typeof useMedicineNames>;done:(m:string)=>void}){
 const {lang,say}=useSay();const [n,setN]=useState(""),[err,setErr]=useState(""),[busy,setBusy]=useState(false);const id=useRef(""),asking=useAskingUnit();
 const send=async()=>{
  const unclear=askClearNumber(n,lang==="fr");if(unclear)return setErr(unclear);
  const quantity=Number(n);if(!Number.isSafeInteger(quantity)||quantity<1)return setErr(say("Choose the medicine and a quantity above 0.","Choisissez le médicament et une quantité supérieure à 0."));
  // The same command id is kept while no answer came, so a retry never makes a second request.
  if(!id.current)id.current=newCommandId();setBusy(true);setErr("");
  try{await createMedicineRequest({unitCode:asking.unitCode,medicineCode:/^[A-Z0-9_.-]{1,80}$/.test(code)&&!isId(code)?code:null,medicineName:med(code),quantity,unit:null,commandId:id.current});id.current="";done(say("Request sent to stores","Demande envoyée au magasin"));}
  catch(e){const f=failure(e);if(!retryable(f))id.current="";setErr(f.kind==="denied"?say("Your job cannot request medicines from the stores.","Votre poste ne permet pas de demander des médicaments au magasin."):refusalText(lang,f.code));}
  finally{setBusy(false);}
 };
 return <><p><b>{med(code)}</b></p>{asking.field}<Field label={say("Quantity","Quantité")}><input type="number" min={1} value={n} onChange={e=>{setN(e.target.value);id.current="";setErr("");}}/></Field><Packs text={med.packs(code,n)}/>
  <Note icon={Info}>{say("The stores approve and deliver. The pharmacy records the delivery under Inventory.","Le magasin approuve et livre. La pharmacie enregistre la livraison dans l’inventaire.")}</Note>
  <Ok err={err} icon={Send} off={busy&&say("Working…","En cours…")} onClick={()=>void send()}>{say("Send request","Envoyer la demande")}</Ok></>;
}
/** Drawn "Write off": the whole remaining quantity of one expired batch, with the reason; it leaves the stock when a different person approves. */
function WriteOffForm({b,med,done}:{b:Row;med:(c:unknown)=>string;done:(m:string)=>void}){
 const {lang,say}=useSay();const two=useSecondPerson();const {post,busy}=useIo();const [why,setWhy]=useState(""),[code,setCode]=useState(""),[err,setErr]=useState("");
 const reasons=codesOf(useRead<Row[]>("config/MOVEMENT_REASONS"),"ADJUST_OUT");const left=qty(b.available);
 // The hospital's own reason list: its expiry reason is proposed first, the person can choose another.
 const chosen=code||(reasons?.find(c=>/EXP/.test(c))??(reasons?.length===1?reasons[0]:""));
 return <><p>{med(b.productCode)}<br/>{say(`${left} units, batch ${s(b.batchNo)}. `,`${left} unités, lot ${s(b.batchNo)}. `)}{secondPersonWords(two.stock,say("A second person approves.","Une seconde personne approuve."),"note",lang)}</p>
  <Field label={say("Reason code","Code motif")}><select value={chosen} onChange={e=>setCode(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{(reasons??[]).map(c=><option key={c} value={c}>{stateLabel(c,lang)}</option>)}</select></Field>
  {reasons&&!reasons.length&&<Note tone="warn" icon={AlertTriangle}>{say("No reason is set up for stock going out. An authorised person adds one under Settings.","Aucun motif n’est défini pour les sorties de stock. Une personne autorisée en ajoute un dans Réglages.")}</Note>}
  <Field label={say("Reason","Motif")}><textarea rows={3} maxLength={120} value={why} onChange={e=>{setWhy(e.target.value);setErr("");}}/></Field>
  <Ok err={err} icon={Trash2} off={busy&&say("Working…","En cours…")} onClick={()=>{if(why.trim().length<3||!chosen)return setErr(say("Choose the reason code and write a reason of at least 3 letters.","Choisissez le code motif et écrivez un motif d’au moins 3 lettres."));
   void post("movements",{movementType:"ADJUST_OUT",batchId:s(b.batchId).toLowerCase(),locationCode:s(b.locationCode),quantity:left,sourceRef:why.trim(),reasonCode:chosen}).then(r=>r.ok?done(say("Write-off proposed","Perte proposée")):setErr(refusalWords(r.error,lang)));}}>{say("Propose write-off","Proposer la perte")}</Ok></>;
}
/** The lines of a grouped step, each with its box to leave it out. */
function PickLines({rows,keyOf,off,setOff,med,left,label}:{rows:Row[];keyOf:(r:Row)=>string;off:Set<string>;setOff:(s:Set<string>)=>void;med:(c:unknown)=>string;left:(r:Row)=>unknown;label:string}){
 const {say}=useSay();
 return <Table2 label={label} head={["",say("Medicine","Médicament"),say("Batch","Lot"),say("Quantity","Quantité")]} rows={rows.map(r=>{const k=keyOf(r);return [
  <input key="c" type="checkbox" checked={!off.has(k)} aria-label={med(r.productCode)+" "+s(r.batchNo)} onChange={e=>{const n=new Set(off);if(e.target.checked)n.delete(k);else n.add(k);setOff(n);}}/>,med(r.productCode),
  <span key="b">{s(r.batchNo)}<br/><small className={css.g}>{s(r.expiryDate)?monthYear(r.expiryDate)+" · ":""}{placeWord(r.locationCode,"en"===say("en","fr")?"en":"fr")}</small></span>,qty(left(r))];})}/>;
}
/** What a grouped step did, with every line that was refused and why. */
function SentWords({r,what,med}:{r:SentAll;what:string;med:(c:unknown)=>string}){
 const {lang,say}=useSay();
 return <Note tone={r.failed.length?"warn":"ok"} icon={r.failed.length?AlertTriangle:CircleCheck}>{r.done} {what}{r.failed.map(x=><span key={s(x.item.movementId)+s(x.item.batchId)+s(x.item.locationCode)}><br/>{med(x.item.productCode)} · {s(x.item.batchNo)}: {stockRefusal(x.error,lang)}</span>)}{r.stopped&&<><br/>{say("The rest was not sent.","Le reste n’a pas été envoyé.")}</>}</Note>;
}
const lineKey=(r:Row)=>s(r.movementId)||s(r.batchId)+"|"+s(r.locationCode);
/** Propose the removal of every expired batch, up to 50 with one press: one movement for each batch, and another person approves before the stock changes. */
function RemoveExpiredForm({changed}:{changed:()=>void}){
 const {lang,say}=useSay();const two=useSecondPerson();const {post}=useIo();const x=useStock();
 const reasons=codesOf(useRead<Row[]>("config/MOVEMENT_REASONS"),"ADJUST_OUT"),[code,setCode]=useState(""),reason=code||(reasons?.find(c=>/EXP/.test(c))??"");
 const [note,setNote]=useState(()=>say("Expired stock","Stock périmé")),[seen,setSeen]=useState(false),[off,setOff]=useState(new Set<string>()),[err,setErr]=useState(""),[sent,setSent]=useState<SentAll|null>(null),[at,setAt]=useState<number|null>(null);
 const lines=x.stock&&x.moves?expiredLines(x.stock,x.moves,facilityToday()):null,room=roomFor(x.moves??[]),shown=lines?.slice(0,room)??[],picked=shown.filter(r=>!off.has(lineKey(r)));
 const go=async()=>{
  if(!picked.length||!reason||note.trim().length<3||!seen)return setErr(say("Choose at least one batch and a reason, write a note, and tick that the boxes are set aside.","Choisissez au moins un lot et un motif, écrivez une note et cochez que les boîtes sont mises de côté."));
  setErr("");setSent(null);setAt(0);const r=await sendEach(post,picked,b=>removalOf(b,reason,note.trim()),setAt);setAt(null);setSent(r);setSeen(false);x.refresh();if(r.done)changed();
 };
 return <>
  {sent&&<SentWords r={sent} what={two.stock?say("removals proposed. Another person approves them.","sorties proposées. Une autre personne les approuve."):say("removals proposed. They wait for approval.","sorties proposées. Elles attendent une approbation.")} med={x.med}/>}
  {!lines?<p className={css.g} role="status">{x.stockRead==="failed"||x.movesRead==="failed"?say(...NOT_READ):say("Loading pharmacy records…","Chargement des dossiers de la pharmacie…")}</p>
  :!lines.length?<p>{say("No expired batch is left to propose.","Aucun lot périmé ne reste à proposer.")}</p>
  :!room?<Note tone="warn" icon={AlertTriangle}>{say("Too many movements wait for approval. Another person approves them first under Stock & Expiry, then you continue.","Trop de mouvements attendent une approbation. Une autre personne les approuve d’abord dans Stock et péremption, puis vous continuez.")}</Note>
  :<><p>{say(`${lines.length} expired batches. ${shown.length} are listed here, the oldest first; the next ones follow after you send these.`,`${lines.length} lots périmés. ${shown.length} sont listés ici, les plus anciens d’abord ; les suivants viennent après l’envoi.`)}</p>
   <PickLines rows={shown} keyOf={lineKey} off={off} setOff={setOff} med={x.med} left={r=>r.available} label={say("Expired batches","Lots périmés")}/>
   <Field label={say("Reason *","Motif *")}><select value={reason} onChange={e=>setCode(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{(reasons??[]).map(c=><option key={c} value={c}>{stateLabel(c,lang)}</option>)}</select></Field>
   {reasons&&!reasons.some(c=>/EXP/.test(c))&&<Note tone="warn" icon={AlertTriangle}>{say("No reason for expired stock is set up. The pharmacy technician or the pharmacist proposes one under Settings, Stock movement reasons, Adjustment out; another pharmacist approves it.","Aucun motif pour le stock périmé n’est défini. Le préparateur ou le pharmacien en propose un dans Réglages, Motifs de mouvement de stock, Ajustement négatif ; un autre pharmacien l’approuve.")}</Note>}
   <Field label={say("Note *","Note *")}><input maxLength={120} value={note} onChange={e=>setNote(e.target.value)}/></Field>
   <Check label={say("The boxes are taken off the shelf and set aside","Les boîtes sont retirées du rayon et mises de côté")} checked={seen} onChange={setSeen}/>
   <Note icon={Info}>{secondPersonWords(two.stock,say("The stock goes down only after a different person approves.","Le stock ne baisse qu’après l’approbation d’une autre personne."),"note",lang)}</Note>
   <Ok err={err} icon={Send} off={at!==null&&say(`Sending ${at} of ${picked.length}…`,`Envoi ${at} sur ${picked.length}…`)} onClick={()=>void go()}>{say(`Propose removal of ${picked.length}`,`Proposer la sortie de ${picked.length}`)}</Ok></>}</>;
}
/** The second person: approve the removals another person proposed for expired batches, up to 50 with one press. Each keeps its own decision record. */
function ApproveExpiredForm({changed}:{changed:()=>void}){
 const {say}=useSay();const two=useSecondPerson();const {post}=useIo();const x=useStock();const me=useCurrentStaff();
 const [seen,setSeen]=useState(false),[off,setOff]=useState(new Set<string>()),[err,setErr]=useState(""),[sent,setSent]=useState<SentAll|null>(null),[at,setAt]=useState<number|null>(null);
 const all=x.stock&&x.moves?expiredToApprove(x.moves,x.stock,facilityToday(),two.stock?me:null):null,alone=waitingForWitness(x.moves??[]).length,shown=all?.slice(0,AT_ONCE)??[],picked=shown.filter(r=>!off.has(lineKey(r)));
 const go=async()=>{
  if(!picked.length||!seen)return setErr(say("Choose at least one line and tick that you checked the boxes.","Choisissez au moins une ligne et cochez que vous avez vérifié les boîtes."));
  setErr("");setSent(null);setAt(0);const r=await sendEach(post,picked,approvalOf,setAt);setAt(null);setSent(r);setSeen(false);x.refresh();if(r.done)changed();
 };
 return <>
  {sent&&<SentWords r={sent} what={say("removals approved. The stock is lower now.","sorties approuvées. Le stock a baissé.")} med={x.med}/>}
  {alone>0&&<Note icon={Users}>{say(`${alone} waiting removals of controlled medicines need a witness. Approve them one by one under Inventory, Movements.`,`${alone} sorties de médicaments contrôlés en attente exigent un témoin. Approuvez-les une par une dans Inventaire, Mouvements.`)}</Note>}
  {!all?<p className={css.g} role="status">{x.stockRead==="failed"||x.movesRead==="failed"?say(...NOT_READ):say("Loading pharmacy records…","Chargement des dossiers de la pharmacie…")}</p>
  :!all.length?<p>{say("No removal of expired stock waits for you.","Aucune sortie de stock périmé ne vous attend.")}</p>
  :<><PickLines rows={shown} keyOf={lineKey} off={off} setOff={setOff} med={x.med} left={r=>r.quantity} label={say("Expired batches","Lots périmés")}/>
   <Check label={say("I checked these boxes: they are expired and set aside","J’ai vérifié ces boîtes : elles sont périmées et mises de côté")} checked={seen} onChange={setSeen}/>
   <p className={css.g}>{say("To reject one, open it under Inventory, Movements.","Pour en rejeter une, ouvrez-la dans Inventaire, Mouvements.")}</p>
   <Ok err={err} icon={CheckCheck} off={at!==null&&say(`Approving ${at} of ${picked.length}…`,`Approbation ${at} sur ${picked.length}…`)} onClick={()=>void go()}>{say(`Approve ${picked.length}`,`Approuver ${picked.length}`)}</Ok></>}</>;
}
/** Why a patient is counselled, in words; a topic written by a person is shown as written. */
const topicWord=(v:unknown,say:(en:string,fr:string)=>string)=>s(v)==="NEW_MEDICINE"?say("New medicine","Nouveau médicament"):s(v)==="CONTROLLED_MEDICINE"?say("Controlled medicine","Médicament contrôlé"):s(v);
/** Stock, movements and what is out of stock. */
function InventoryPage(){
 const {lang,say}=useSay();const two=useSecondPerson();const {toast}=useIo();const x=useStock();const drawer=useDrawer();const [tab,setTab]=useState<"Stock"|"Movements"|"Out of stock">(()=>typeof location!=="undefined"&&new URLSearchParams(location.search).get("tab")==="movements"?"Movements":"Stock");const [doc,setDoc]=useState<DocId|null>(null);const me=useCurrentStaff(),staff=useStaffNames();const who=(id:unknown)=>s(id)?staffName(staff,s(id),lang):"—";const [ttick,setTTick]=useState(0);const transfersRead=useRead<Row[]>("transfers",ttick),transfers=rowsOf(transfersRead);const openDoc=useDocOpener(setDoc),unread=useUnread();
 const ok=(m:string)=>()=>{drawer.close();toast(m);x.refresh();};
 const {batch}=useFocus();
 useOnce(isId(batch),()=>drawer.open({title:say("Batch","Lot"),body:<BatchDetail id={batch!.toLowerCase()} med={x.med} done={m=>ok(m)()}/>}));
 const rights=useContext(StockRights);
 // The same list as the Out of stock page: nothing usable left, or never received while a prescription waits for it or with a reorder level.
 const queue=useRead<Row[]>("queue",ttick),{out,levelsFailed}=useOut(x,queue);
 return <>
  <Bar>{rights.record&&<><B icon={Truck} primary onClick={()=>drawer.open({title:say("Receive delivery","Réceptionner la livraison"),body:<ReceiveForm onBatch={x.refresh} done={ok(secondPersonWords(two.stock,say("Delivery recorded, waiting for a second person","Livraison enregistrée, en attente d’une seconde personne"),"said",lang))}/>})}>{say("Receive delivery","Réceptionner la livraison")}</B>
   <B icon={SlidersHorizontal} onClick={()=>drawer.open({title:say("Stock movement","Mouvement de stock"),body:<MoveForm stock={x.stock} med={x.med} done={ok(secondPersonWords(two.stock,say("Movement proposed, waiting for a second person","Mouvement proposé, en attente d’une seconde personne"),"said",lang))}/>})}>{say("Adjust stock","Ajuster le stock")}</B>
   <B icon={ArrowLeftRight} onClick={()=>drawer.open({title:say("Move between stores","Déplacer entre magasins"),body:<TransferForm stock={x.stock} med={x.med} done={ok(secondPersonWords(two.stock,say("Transfer proposed, waiting for a second person","Transfert proposé, en attente d’une seconde personne"),"said",lang))}/>})}>{say("Move between stores","Déplacer entre magasins")}</B>
   <B icon={Plus} onClick={()=>drawer.open({title:say("Register batch","Enregistrer un lot"),body:<RegisterForm med={x.med} stock={x.stock} done={ok(say("Batch registered. Receive a delivery to add stock","Lot enregistré. Recevez une livraison pour ajouter du stock"))}/>})}>{say("Register batch","Enregistrer un lot")}</B></>}
   {tab==="Movements"?<B icon={Printer} onClick={()=>openDoc("moves",x.moves)}>{say("Print stock movements","Imprimer les mouvements de stock")}</B>
    :tab==="Out of stock"?<PrintListLink list="pharmacy-low-stock" className={css.b} label={["Print low stock and out of stock","Imprimer le stock bas et les ruptures"]}/>
    :<PrintListLink list="pharmacy-batches" className={css.b} label={["Print stock by batch","Imprimer le stock par lot"]}/>}
   <B icon={Printer} onClick={()=>openDoc("restock",x.stock)}>{say("Restock list","Liste de réappro")}</B></Bar>
  <Bar><B icon={ClipboardCheck} href={stockViewHref("count")}>{say("Stock count","Inventaire")}</B><B icon={CalendarClock} href={stockViewHref("expiry")}>{say("Expiry list","Liste des péremptions")}</B></Bar>
  {!rights.record&&<Note icon={Info}>{say("Your job reads the stock. The pharmacist and the pharmacy technician receive deliveries and record movements.","Votre poste consulte le stock. Le pharmacien et le préparateur en pharmacie réceptionnent les livraisons et enregistrent les mouvements.")}</Note>}
  <DepartmentSupplies stock={x.stock} med={x.med} record={rights.record} approve={rights.approve} who={who} onSettled={x.refresh}/>
  <Tabs label={say("Inventory","Inventaire")} active={tab} onChange={setTab} tabs={[{key:"Stock",text:say("Stock","Stock"),count:x.stock?.length??"—"},{key:"Movements",text:say("Movements","Mouvements"),count:x.moves?.length??"—"},{key:"Out of stock",text:say("Out of stock","En rupture"),count:out?.length??"—"}]}/>
  {tab==="Stock"?stockList(x.stockRead,x.med,say,lang,false):tab==="Movements"?<>{moveList(x.movesRead,x.med,say,lang,m=>{if(moveState(m)!=="Proposed"||!rights.approve||two.stock&&ownMove(m,me))return drawer.open({title:say(...(TYPE[s(m.movementType)]??["Movement","Mouvement"])),body:<MoveDetail m={m} med={x.med} who={who}/>});drawer.open({title:s(m.movementId).slice(0,8).toUpperCase()+" · "+say(...(TYPE[s(m.movementType)]??["",""])),body:<Decide m={m} med={x.med} by={who(m.proposedBy)} done={ok(say("Decision recorded","Décision enregistrée"))}/>});},who,two.stock?me:null,rights.approve)}
   <DepartmentSupplies settled stock={x.stock} med={x.med} record={rights.record} approve={rights.approve} who={who}/>
   <Card title={say("Transfers between stores","Transferts entre magasins")}>{transfers===null?<p className={css.g} role="status">{unread(transfersRead)}</p>:transfers.length?transfers.map(t=><Line key={s(t.transferId)}><span>{s(t.batchNo)} · {x.med(t.productCode)} × {qty(t.quantity)}<br/><small>{placeWord(s(t.sourceLocationCode),lang)} → {placeWord(s(t.destinationLocationCode),lang)} · {s(t.reason)}</small></span><span>{s(t.status)==="PROPOSED"&&!rights.approve?say("The pharmacist approves","Le pharmacien approuve"):s(t.status)==="PROPOSED"?<B icon={CheckCheck} primary onClick={()=>drawer.open({title:say("Transfer","Transfert"),body:<TransferDecideForm t={t} done={()=>{drawer.close();toast(say("Decision recorded","Décision enregistrée"));x.refresh();setTTick(n=>n+1);}}/>})}>{say("Approve or reject","Approuver ou rejeter")}</B>:<Tag tone={s(t.status)} text={word(lang,s(t.status)==="APPROVED"?"Approved":s(t.status)==="REJECTED"?"Rejected":"Proposed")}/>}</span></Line>):<p className={css.g}>{say("None.","Aucun.")}</p>}</Card></>
   :<OutTable rows={out} stockRead={x.stockRead} med={x.med} queueFailed={queue==="failed"} levelsFailed={levelsFailed} drawer={drawer} done={m=>{ok(m)();setTTick(n=>n+1);}}/>}
  {doc&&<DocPreview docId={doc} lang={lang} onClose={()=>setDoc(null)} data={{stock:x.stock??[],moves:x.moves??[],med:x.med,person:()=> "—",today:todayStr()}}/>}
  {drawer.node}</>;
}
/** What needs attention: low, near expiry or out of stock while prescriptions ask for it. */
function StockPage(){
 const {lang,say}=useSay();const {toast}=useIo();const x=useStock();const drawer=useDrawer();const [qtick,setQtick]=useState(0);
 const queue=useRead<Row[]>("queue",qtick),{out,levelsFailed}=useOut(x,queue);
 const done=(m:string)=>{drawer.close();toast(m);x.refresh();setQtick(n=>n+1);};
 const request=(code:string)=>drawer.open({title:say("Request from stores","Demander au magasin"),body:<StoresRequestForm code={code} med={x.med} done={done}/>});
 const {view}=useFocus();const [tab,setTab]=useState<"Needs attention"|"Out of stock">(view==="out"?"Out of stock":"Needs attention");
 const [doc,setDoc]=useState<DocId|null>(null);const summary=useRead<Row>("reports/summary/1");
 const openDoc=useDocOpener(setDoc),unread=useUnread();
 const controlled=summary&&summary!=="failed"?((summary as Row).controlled as Row[]|undefined)??[]:null;
 const technician=useContext(PharmacyTechnician);
 const need=fromRead(x.stockRead,all=>all.filter(b=>!["OK","Empty"].includes(stockState(b))));
 const rights=useContext(StockRights),me=useCurrentStaff(),old=x.stock&&x.moves?expiredLines(x.stock,x.moves,facilityToday()).length:0,toApprove=x.stock&&x.moves&&rights.approve?expiredToApprove(x.moves,x.stock,facilityToday(),me).length:0;
 return <>
  {(rights.record&&old>0||toApprove>0)&&<Bar>
   {rights.record&&old>0&&<B icon={Trash2} primary onClick={()=>drawer.open({title:say("Remove expired batches","Sortir les lots périmés"),wide:true,body:<RemoveExpiredForm changed={x.refresh}/>})}>{say("Remove expired batches","Sortir les lots périmés")} ({old})</B>}
   {toApprove>0&&<B icon={CheckCheck} onClick={()=>drawer.open({title:say("Approve expired removals","Approuver les sorties de périmés"),wide:true,body:<ApproveExpiredForm changed={x.refresh}/>})}>{say("Approve expired removals","Approuver les sorties de périmés")} ({toApprove})</B>}</Bar>}
  <Bar><B icon={CalendarClock} href={stockViewHref("expiry")}>{say("Expiry list","Liste des péremptions")}</B><B icon={ClipboardCheck} href={stockViewHref("count")}>{say("Stock count","Inventaire")}</B>
   {tab==="Out of stock"?<PrintListLink list="pharmacy-low-stock" className={css.b} label={["Print low stock and out of stock","Imprimer le stock bas et les ruptures"]}/>
    :<PrintListLink list="pharmacy-expiry" className={css.b} label={["Print expired and expiring medicines","Imprimer les périmés et bientôt périmés"]}/>}
   {/* The answer to "Request from stores" and "Confirm receipt" are there; the technician has the page in the menu. */}
   {!technician&&<B icon={ShoppingCart} href={screenPath("M21-S01")}>{say("Requests to the stores","Demandes au magasin")}</B>}</Bar>
  <Tabs label={say("Stock & Expiry","Stock et péremption")} active={tab} onChange={setTab} tabs={[{key:"Needs attention",text:say("Needs attention","À surveiller"),count:Array.isArray(need)?need.length:"—"},{key:"Out of stock",text:say("Out of stock","En rupture"),count:out?.length??"—"}]}/>
  {tab==="Out of stock"?<OutTable rows={out} stockRead={x.stockRead} med={x.med} queueFailed={queue==="failed"} levelsFailed={levelsFailed} drawer={drawer} done={done}/>:stockList(need,x.med,say,lang,true,b=>{const st=stockState(b);return st==="Low"||st==="Out of stock"?<B icon={ShoppingCart} onClick={()=>request(s(b.productCode))}>{say("Request from stores","Demander au magasin")}</B>:st==="Expired"?rights.record&&Number(s(b.available)||"0")>0?<B icon={Trash2} onClick={()=>drawer.open({title:say("Write off ","Passer en perte ")+x.med(b.productCode),body:<WriteOffForm b={b} med={x.med} done={done}/>})}>{say("Write off","Passer en perte")}</B>:<B icon={FolderOpen} href={batchHref(b.batchId)}>{say("Open batch","Ouvrir le lot")}</B>:<B icon={Lock} href={batchHref(b.batchId)}>{st==="Expiring"?say("Open batch","Ouvrir le lot"):say("Quarantine","Quarantaine")}</B>;})}
  <Card title={say("Controlled register","Registre des stupéfiants")}>{controlled===null?<Line><span role="status">{unread(summary)}</span></Line>:controlled.length?controlled.map(c=><Line key={s(c.productCode)+s(c.unit)}><span>{x.med(c.productCode)} · {say("witness needed","témoin requis")}</span><b>{quantityWords(c.available,c.unit,lang)} {say("left","restants")}</b></Line>):<Line><span>{say("No controlled medicine is set up in this hospital yet.","Aucun médicament contrôlé n’est encore défini dans cet hôpital.")}</span></Line>}</Card>
  <Bar><B icon={Printer} onClick={()=>openDoc("expiry",x.stock)}>{say("Expiry and recall list","Liste des péremptions et rappels")}</B><B icon={BookOpen} onClick={()=>drawer.open({title:say("Controlled register","Registre des stupéfiants"),body:<ControlledRegisterForm med={x.med}/>})}>{say("Controlled register","Registre des stupéfiants")}</B><B icon={Printer} onClick={()=>openDoc("restock",x.stock)}>{say("Restock list","Liste de réappro")}</B></Bar>
  {doc&&<DocPreview docId={doc} lang={lang} onClose={()=>setDoc(null)} data={{stock:x.stock??[],moves:x.moves??[],summary:summary&&summary!=="failed"?summary:null,med:x.med,person:()=> "—",today:todayStr()}}/>}
  {drawer.node}</>;
}
/** Returned and written-off medicines. */
function ReturnsPage(){
 const {lang,say}=useSay();const two=useSecondPerson();const {toast}=useIo();const x=useStock();const drawer=useDrawer();const {date}=useClock();const me=useCurrentStaff(),staff=useStaffNames();const who=(id:unknown)=>s(id)?staffName(staff,s(id),lang):"—";
 const ok=(m:string)=>()=>{drawer.close();toast(m);x.refresh();};
 const rights=useContext(StockRights);const waste=x.moves?.filter(m=>["RETURN","ADJUST_OUT"].includes(s(m.movementType)))??null;const [doc,setDoc]=useState<DocId|null>(null),[gone,setGone]=useState<Row|null>(null);/* The controlled medicines of the hospital, for the destruction certificate. */const sums=useRead<Row>("reports/summary/1"),controlledOnes=sums&&sums!=="failed"&&Array.isArray(sums.controlled)?(sums.controlled as Row[]).map(c=>s(c.productCode)):null;const openDoc=useDocOpener(setDoc),unread=useUnread();
 // Claims to a supplier wait for a second person like a return does; where they cannot be read, the card says so.
 const [ctick,setCtick]=useState(0),followRead=useRead<Row>("supplier-follow-up",ctick),claims=followRead&&followRead!=="failed"&&Array.isArray(followRead.claims)?(followRead.claims as Row[]).filter(c=>s(c.status)==="PROPOSED"):[];
 return <>
  <Bar>{rights.record&&<><B icon={Undo2} primary onClick={()=>drawer.open({title:say("Stock movement","Mouvement de stock"),body:<MoveForm kind="RETURN" stock={x.stock} med={x.med} done={ok(secondPersonWords(two.stock,say("Movement proposed, waiting for a second person","Mouvement proposé, en attente d’une seconde personne"),"said",lang))}/>})}>{say("Record a return","Noter un retour")}</B>
   <B icon={Trash2} onClick={()=>drawer.open({title:say("Stock movement","Mouvement de stock"),body:<MoveForm kind="ADJUST_OUT" stock={x.stock} med={x.med} done={ok(secondPersonWords(two.stock,say("Movement proposed, waiting for a second person","Mouvement proposé, en attente d’une seconde personne"),"said",lang))}/>})}>{say("Record waste","Noter une perte")}</B></>}
   <B icon={FileText} onClick={()=>openDoc("moves",x.moves)}>{say("Stock movement report","Rapport des mouvements de stock")}</B></Bar>
  {/* The service gives the 200 latest decided movements: a list that stops there must say so. */}
  {(x.moves?.filter(m=>moveState(m)!=="Proposed").length??0)>=200&&<Note icon={Info}>{say("This page and its report show the 200 latest decided movements only.","Cette page et son rapport ne montrent que les 200 derniers mouvements décidés.")}</Note>}
  <List rows={fromRead(x.movesRead,()=>[...(waste??[])].sort((a,b)=>s(b.proposedAt).localeCompare(s(a.proposedAt))))} keyOf={m=>s(m.movementId)} label={say("Returns & Waste","Retours et pertes")} search={m=>x.med(m.productCode)+s(m.movementType)} empty={say("Nothing matches.","Rien ne correspond.")}
   open={m=>drawer.open({title:say(...(TYPE[s(m.movementType)]??["Movement","Mouvement"])),body:<MoveDetail m={m} med={x.med} who={who} certificate={()=>{setGone(m);setDoc("destroyed");}}/>})}
   cols={[{head:say("Date","Date"),cell:m=>date(m.proposedAt)},{head:say("Medicine","Médicament"),cell:m=><Link className={css.blue} style={{fontWeight:700,textDecoration:"underline"}} href={medicineHref(m.productCode)??"#"}>{x.med(m.productCode)}</Link>,sort:m=>x.med(m.productCode)},{head:say("Type","Type"),cell:m=>say(...(TYPE[s(m.movementType)]??["—","—"])),sort:m=>s(m.movementType)},{head:say("State","État"),cell:m=><Tag tone={moveState(m)} text={word(lang,moveState(m))}/>,sort:moveState},{head:say("Quantity","Quantité"),cell:m=>qty(m.quantity),sort:m=>Number(qty(m.quantity)||0)},{head:say("Condition and outcome","État et suite"),cell:m=>returnWords(m,say)||"—"}]}/>
  <Card title={say("Returns and write-offs waiting","Retours et pertes en attente")}>{waste===null&&<p className={css.g} role="status">{unread(x.movesRead)}</p>}{followRead==="failed"&&<p className={css.g} role="status">{say("The claims to suppliers could not be read.","Les réclamations aux fournisseurs n’ont pas pu être lues.")}</p>}
   {claims.map(c=><Line key={s(c.claimId)}><span>{say("Claim to the supplier","Réclamation au fournisseur")} · {x.med(c.productCode)} · {s(c.batchNo)}<br/><small>{s(c.supplierRef)}: {s(c.whatIsWrong)}</small></span><span><Tag tone="Proposed" text={word(lang,"Proposed")}/> {two.supplier&&!!me&&s(c.proposedBy).toLowerCase()===me.toLowerCase()?say("Another person approves","Une autre personne approuve"):!rights.approve?say("The pharmacist approves","Le pharmacien approuve"):<B icon={CheckCheck} onClick={()=>drawer.open({title:say("Claim to the supplier","Réclamation au fournisseur"),body:<DecideClaimForm c={c} med={x.med} by={who(c.proposedBy)} done={m=>{ok(m)();setCtick(n=>n+1);}}/>})}>{say("Approve or reject","Approuver ou rejeter")}</B>}</span></Line>)}
   {waste!==null&&followRead!==null&&followRead!=="failed"&&!claims.length&&!waste.some(m=>moveState(m)==="Proposed")&&<p className={css.g}>{say("None.","Aucun.")}</p>}{(waste??[]).filter(m=>moveState(m)==="Proposed").map(m=><Line key={s(m.movementId)}><span>{s(m.movementId).slice(0,8).toUpperCase()} · {x.med(m.productCode)} × {qty(m.quantity)} · {say(...(TYPE[s(m.movementType)]??["",""]))}</span><span><Tag tone="Proposed" text={word(lang,"Proposed")}/> {two.stock&&ownMove(m,me)?say("Another person approves","Une autre personne approuve"):!rights.approve?say("The pharmacist approves","Le pharmacien approuve"):<B icon={CheckCheck} onClick={()=>drawer.open({title:s(m.movementId).slice(0,8).toUpperCase()+" · "+say(...(TYPE[s(m.movementType)]??["",""])),body:<Decide m={m} med={x.med} by={who(m.proposedBy)} done={ok(say("Decision recorded","Décision enregistrée"))}/>})}>{say("Approve or reject","Approuver ou rejeter")}</B>}</span></Line>)}</Card>
  {doc&&<DocPreview docId={doc} lang={lang} onClose={()=>setDoc(null)} data={{stock:x.stock??[],moves:x.moves??[],move:gone,controlled:gone&&controlledOnes?.includes(s(gone.productCode))?true:undefined,med:x.med,person:()=> "—",today:todayStr()}}/>}
  {drawer.node}</>;
}

// ---------------- Procurement, Counselling, Medication Review, Drug Interactions ----------------
function CounsellingDoneForm({r,done}:{r:Row;done:(m:string)=>void}){
 const {date}=useClock(),staff=useStaffNames();
 const {lang,say}=useSay();const {post,busy}=useIo();const med=useMedicineNames(lang);const technician=useContext(PharmacyTechnician);const [explained,setExplained]=useState(false),[note,setNote]=useState(""),[err,setErr]=useState("");
 const facts=<><p>{topicWord(r.topic,say)}{s(r.note)&&<><br/>{s(r.note)}</>}</p>
  {prescriptionHref(r.orderRef)&&<Line><b>{med(r.productCode)}</b><B icon={FolderOpen} href={prescriptionHref(r.orderRef)}>{say("Open prescription","Ouvrir l’ordonnance")}</B></Line>}</>;
 if(s(r.status)==="DONE")return <>{facts}<Line><span>{say("Done","Terminé")}</span><span>{date(r.doneAt)} · {staffName(staff,s(r.doneBy),lang)}</span></Line>{s(r.doneNote)&&<p>{s(r.doneNote)}</p>}</>;
 // The service lets only a pharmacist record the advice as given.
 if(technician)return <>{facts}<Note icon={Info}>{say("The pharmacist gives this advice.","Le pharmacien donne ce conseil.")}</Note></>;
 return <>{facts}
  <Check label={say("The patient explained it back","Le patient l’a répété avec ses mots")} checked={explained} onChange={setExplained}/>
  <Field label={say("Note","Note")}><textarea rows={3} value={note} onChange={e=>{setNote(e.target.value);setErr("");}}/></Field>
  <Ok err={err} icon={CheckIcon} off={busy&&say("Working…","En cours…")} onClick={()=>{if(!explained)return setErr(say("Tick after the patient explained it back.","Cochez après que le patient l’a répété avec ses mots."));void post("counselling/"+s(r.recordId).toLowerCase()+"/done",{note:note.trim()||null,explainedBack:true}).then(x=>x.ok?done(say("Counselling recorded","Conseil enregistré")):setErr(serverMessage(x.error,lang)));}}>{say("Mark done","Marquer comme fait")}</Ok></>;
}
function CounsellingPage(){
 const technician=useContext(PharmacyTechnician);
 const {lang,say}=useSay();const {toast}=useIo();const [tick,setTick]=useState(0);
 const read=useRead<Row[]>("counselling",tick),rows=rowsOf(read);
 const names=usePatientNames((rows??[]).map(r=>s(r.patientRef)));
 const drawer=useDrawer();
 const stateOf=(c:Row):string=>s(c.status)==="DONE"?"Done":"Waiting";
 const show=(c:Row)=>drawer.open({title:say("Counselling","Conseil")+" · "+names(c.patientRef),body:<CounsellingDoneForm r={c} done={m=>{drawer.close();toast(m);setTick(n=>n+1);}}/>});
 return <><List open={show} rows={fromRead(read,r=>r)} keyOf={c=>s(c.recordId)} label={say("Counselling","Conseil")} search={c=>names(c.patientRef)+" "+s(c.topic)} chips={[{key:"Waiting",text:say("Waiting","En attente")},{key:"Done",text:say("Done","Terminé")}]} chipOf={stateOf}
  empty={say("Nothing matches.","Rien ne correspond.")} cols={[{head:say("Patient","Patient"),cell:c=>names(c.patientRef),sort:c=>names(c.patientRef)},{head:say("Topic","Sujet"),cell:c=>topicWord(c.topic,say)},{head:say("State","État"),cell:c=><Tag tone={stateOf(c)} text={word(lang,stateOf(c))}/>,sort:stateOf},{head:"",cell:c=>stateOf(c)==="Done"?"—":technician?say("The pharmacist gives it","Le pharmacien le donne"):<B icon={CheckIcon} onClick={()=>show(c)}>{say("Mark done","Marquer comme fait")}</B>}]}/>
  {drawer.node}</>;
}
function ReviewDecisionForm({r,start="",done}:{r:Row;start?:string;done:(decision:string,doctorTold:boolean)=>void}){
 const {lang,say}=useSay();const {post,busy}=useIo();const [dec,setDec]=useState(start),[note,setNote]=useState(""),[err,setErr]=useState("");
 const opts:[string,string,string][]=[["AUTHORIZE","Authorize","Autoriser"],["HOLD","Hold","Suspendre"],["CANCEL","Cancel order","Annuler la prescription"],["ASK","Ask the doctor","Demander au médecin"]];
 return <><Field label={say("Decision","Décision")}><select value={dec} onChange={e=>setDec(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{opts.map(([v,en,fr])=><option key={v} value={v}>{say(en,fr)}</option>)}</select></Field>
  <Field label={say("Note","Note")}><textarea rows={3} value={note} onChange={e=>{setNote(e.target.value);setErr("");}}/></Field>
  <Note icon={Info}>{say("Authorize opens the second check. Hold puts the prescription on hold. Cancel stops the prescription: nothing more is given, the reserved stock goes back and the doctor reads your note. Ask sends the note to the doctor as a question.","Autoriser ouvre le second contrôle. Suspendre met l’ordonnance en attente. Annuler arrête l’ordonnance : plus rien n’est remis, le stock réservé est libéré et le médecin lit votre note. Demander envoie la note au médecin comme question.")}</Note>
  <Ok err={err} icon={ShieldCheck} off={busy&&say("Working…","En cours…")} onClick={()=>{if(!dec)return setErr(say("Choose a decision.","Choisissez une décision."));if(dec!=="AUTHORIZE"&&note.trim().length<3)return setErr(say("Write why (at least 3 letters), unless you authorize.","Écrivez pourquoi (au moins 3 lettres), sauf si vous autorisez."));
   void post("orders/"+s(r.orderRef).toLowerCase()+"/reviews",{decision:dec,note:note.trim()||null,dispenseId:isId(r.latestDispenseId)?s(r.latestDispenseId).toLowerCase():null}).then(x=>x.ok?done(dec,(x.data as Row|null|undefined)?.doctorTold!==false):setErr(refusalWords(x.error,lang)));}}>{say("Record","Enregistrer")}</Ok></>;
}
/** Drawn "Substitution" decision. The service refuses the person who proposed it. */
function SubstitutionForm({v,line,done}:{v:Row;line:string;done:(m:string)=>void}){
 const {lang,say}=useSay();const {post,busy}=useIo();const [dec,setDec]=useState(""),[err,setErr]=useState("");
 const dose=newDoseWords(v,lang);
 return <><p><b>{line}</b><br/>{s(v.reason)}</p>
  {dose?<p>{say("New dose: ","Nouvelle dose : ")}<b>{dose}</b> · {say("quantity in all: ","quantité totale : ")}<b>{quantityWords(v.newQuantity,v.unit,lang)}</b></p>:<Note tone="warn" icon={AlertTriangle}>{say("Asked without a dose for the new medicine. Reject it and propose it again with the dose.","Demandé sans dose pour le nouveau médicament. Rejetez-le et proposez-le de nouveau avec la dose.")}</Note>}
  <Field label={say("Decision","Décision")}><select value={dec} onChange={e=>{setDec(e.target.value);setErr("");}}><option value="">{say("Choose…","Choisir…")}</option><option value="1">{say("Approve","Approuver")}</option><option value="0">{say("Reject","Rejeter")}</option></select></Field>
  <Ok err={err} icon={CheckCheck} off={busy&&say("Working…","En cours…")} onClick={()=>{if(!dec)return setErr(say("Choose approve or reject.","Choisissez approuver ou rejeter."));
   void post("substitutions/"+s(v.substitutionId).toLowerCase()+"/decision",{approve:dec==="1"}).then(x=>x.ok?done(dec==="1"?say("Substitution approved. It is the medicine given from now on.","Substitution approuvée. C’est désormais le médicament remis."):say("Substitution rejected","Substitution rejetée")):setErr(serverMessage(x.error,lang)));}}>{say("Record decision","Enregistrer la décision")}</Ok></>;
}
/** The drawn card: every substitution of the prescriptions still to be given, with who proposed it; its proposer cannot decide it. */
function SubstitutionCard({q}:{q:ReturnType<typeof useQueue>}){
 const {lang,say}=useSay();const {toast}=useIo();const me=useCurrentStaff(),staff=useStaffNames();const [tick,setTick]=useState(0);
 const read=useRead<Row[]>("substitutions",tick),rows=rowsOf(read);
 const names=usePatientNames(rows?.map(v=>s(v.patientRef))??[]);
 const state:Record<string,string>={PROPOSED:"Proposed",APPROVED:"Approved",REJECTED:"Rejected"};
 return <Card title={say("Substitutions waiting for approval","Substitutions en attente d’approbation")}>
  {read==="failed"?<Note tone="danger" icon={AlertTriangle}>{say("The substitutions could not be read. This does not mean none is waiting.","Les substitutions n’ont pas pu être lues. Cela ne signifie pas qu’aucune n’attend.")}</Note>
   :!rows?<Line><span className={css.g} role="status">{say("Loading…","Chargement…")}</span></Line>
   :!rows.length?<Line><span className={css.g}>{say("None.","Aucune.")}</span></Line>
   :rows.map(v=>{const st=state[s(v.status)]??s(v.status),line=nameOf(v,names)+": "+q.med(v.originalProductCode)+" → "+q.med(v.substituteProductCode);
    return <Line key={s(v.substitutionId)}><span><b>{nameOf(v,names)}</b>: {q.med(v.originalProductCode)} → {q.med(v.substituteProductCode)}<br/><span className={css.g}>{newDoseWords(v,lang)&&<>{newDoseWords(v,lang)} · {quantityWords(v.newQuantity,v.unit,lang)} · </>}{s(v.reason)} · {say("proposed by ","proposé par ")}{staffName(staff,s(v.requestedBy),lang)}</span></span>
     <span><Tag tone={st} text={word(lang,st)}/> {st!=="Proposed"?null:v.singlePersonAllowed!==true&&me&&s(v.requestedBy).toLowerCase()===me.toLowerCase()?say("Another person approves","Une autre personne approuve")
      :<B icon={CheckCheck} primary onClick={()=>q.drawer.open({title:say("Substitution","Substitution"),body:<SubstitutionForm v={v} line={line} done={m=>{q.drawer.close();toast(m);setTick(n=>n+1);q.refresh();}}/>})}>{say("Approve or reject","Approuver ou rejeter")}</B>}</span></Line>;})}
 </Card>;
}
/** Prescriptions a pharmacist must decide: second check, stopped, on hold, or an allergy recorded after the order. */
function ReviewPage(){
 const {lang,say}=useSay();const {toast}=useIo();const q=useQueue();
 const rows=fromRead(q.raw,all=>all.filter(r=>!reviewClosed(r)&&(stageOf(r)==="Awaiting second check"||Boolean(r.stopRequested)||s(r.holdStatus)==="ACTIVE"||r.allergyAfterOrder===true)));
 const stateOf=(r:Row):string=>reviewWaits(r)?"Waiting":"Done";
 const told:Record<string,[string,string]>={AUTHORIZE:["Approved","Approuvé"],HOLD:["On hold","Suspendu"],CANCEL:["Prescription cancelled. The doctor was told.","Ordonnance annulée. Le médecin est prévenu."],ASK:["Question sent to the doctor","Question envoyée au médecin"]};
 /** The decision is saved, but the message did not leave: the pharmacist must know it. */
 const untold:Record<string,[string,string]>={CANCEL:["Prescription cancelled. The doctor could not be told yet. Call the doctor.","Ordonnance annulée. Le médecin n’a pas encore pu être prévenu. Appelez le médecin."],
  ASK:["Question saved. The doctor could not be told yet. Call the doctor.","Question enregistrée. Le médecin n’a pas encore pu être prévenu. Appelez le médecin."]};
 /** The decision form, opened by a row (no choice yet) or by one of the three drawn buttons (that choice already set). */
 const decide=(r:Row,start="")=>r.stopRequested===true?q.disp(r):q.drawer.open({title:<>{say("Review","Examiner")} · <PatientOf r={r}/></>,body:<ReviewDecisionForm r={r} start={start} done={(dec,heard)=>{q.drawer.close();toast(say(...((heard?told:untold)[dec]??told[dec]??["Recorded","Enregistré"])));q.refresh();if(dec==="AUTHORIZE")q.disp(r);}}/>});
 // An allergy written after the prescription brings it onto this page: while some are not read, the page may be short, and says so.
 const unread=new Set((q.rows??[]).filter(allergyNotRead).map(r=>s(r.patientRef))).size;
 return <>
  {unread>0&&<Note tone="warn" icon={AlertTriangle}>{say(`Allergies not read yet for ${unread} ${unread===1?"patient":"patients"}. A prescription may be missing here. Read the list again in a moment.`,`Allergies pas encore lues pour ${unread} ${unread===1?"patient":"patients"}. Une ordonnance peut manquer ici. Relisez la liste dans un instant.`)} <B icon={RefreshCw} onClick={q.refresh}>{say("Read again","Relire")}</B></Note>}
  <List rows={rows} keyOf={r=>s(r.orderRef)+s(r.productCode)} label={say("Medication Review","Revue médicamenteuse")} search={r=>nameOf(r,q.names)+q.med(r.productCode)} chips={[{key:"Waiting",text:say("Waiting","En attente")},{key:"Done",text:say("Done","Terminé")}]} chipOf={stateOf}
   empty={say("Nothing matches.","Rien ne correspond.")} open={r=>decide(r)}
   cols={[{head:say("Patient","Patient"),cell:r=>nameOf(r,q.names),sort:r=>nameOf(r,q.names)},{head:say("Why it needs review","Pourquoi une revue"),cell:r=>(r.stopRequested?stoppedByChange(r)?say("The patient’s medicines or safety facts changed","Les médicaments ou les données de sécurité du patient ont changé"):say("Doctor asked to stop","Le médecin a demandé l’arrêt"):r.allergyAfterOrder===true?say("Allergy recorded after prescribing","Allergie notée après la prescription"):s(r.holdStatus)==="ACTIVE"?say("On hold at the pharmacy","En attente à la pharmacie"):say("Independent check before hand over","Contrôle indépendant avant la remise"))+" · "+q.med(r.productCode)},
    {head:say("State","État"),cell:r=><Tag tone={stateOf(r)} text={word(lang,stateOf(r))}/>,sort:stateOf},{head:"",cell:r=>r.stopRequested===true?<B icon={Hand} primary onClick={()=>q.disp(r)}>{say("See stop request","Voir la demande d’arrêt")}</B>:stateOf(r)==="Done"?"—"
     :<span className={css.rowActions}><B icon={CheckIcon} onClick={()=>decide(r,"AUTHORIZE")}>{say("Approve","Approuver")}</B><B icon={PauseCircle} onClick={()=>decide(r,"HOLD")}>{say("Hold","Suspendre")}</B><B icon={X} onClick={()=>decide(r,"CANCEL")}>{say("Cancel order","Annuler la prescription")}</B></span>}]}/>
  <SubstitutionCard q={q}/>
  {q.drawer.node}</>;
}
type IxPair={a:string[];b:string[];severity:string;code:string;action:string};
type IxVersion=Row&{version:number;status:string;proposedByMe?:boolean;ownProposalAllowed?:boolean;payload?:Row};
const IX_SEV=["CONTRAINDICATED","MAJOR","MODERATE","MINOR"],IX_ACT=["BLOCK","OVERRIDE_REQUIRED","INFORM"];
/** The severity and the action in words, the same as on the interaction list page: the codes stay in the record. */
const ixSeverity=(v:string,lang:"en"|"fr")=>(PHARMACY_DETAIL_TEXT[lang].severity as Record<string,string>)[v]??stateLabel(v,lang),ixAction=(v:string,lang:"en"|"fr")=>(PHARMACY_STOCK_TEXT[lang].act as Record<string,string>)[v]??stateLabel(v,lang);
/** Proposes a new version of the interaction list with one pair added or removed. The list in force changes only when it is approved. */
/** `reasons`: the reasons of the list in force. They travel with every new version; without them a pair that needs a reason could not be prescribed any more. */
function IxProposeForm({entries,activePairs,reasons,removePair,done}:{entries:{id:string;name:string}[];activePairs:IxPair[];reasons:string[];removePair?:IxPair;done:(m:string)=>void}){
 const {lang,say}=useSay();const [busy,setBusy]=useState(false);
 const [a,setA]=useState(""),[b,setB]=useState(""),[sev,setSev]=useState("MAJOR"),[act,setAct]=useState("INFORM"),[code,setCode]=useState(""),[ev,setEv]=useState(""),[err,setErr]=useState("");
 const pairName=(p:IxPair)=>[...p.a,...p.b].map(id=>entries.find(e=>e.id===id)?.name??id.slice(0,8)).join(" + ");
 const submit=async()=>{
  if(removePair){
   if(ev.trim().length<6)return setErr(say("Evidence reference (at least 6 letters).","Référence de la preuve (au moins 6 lettres)."));
   const pairs=activePairs.filter(p=>!(p.a.join()===removePair.a.join()&&p.b.join()===removePair.b.join()));
   setBusy(true);const r=await medicationCall("POST","configPropose",{kind:"M08_INTERACTION_CONTENT",payload:{pairs,overrideReasonCodes:reasons},evidenceRef:ev.trim()});setBusy(false);
   if(r.ok)done(say("Removal proposed as a new version","Retrait proposé comme nouvelle version"));else setErr(serverMessage(r.error,lang));return;
  }
  if(!a||!b||a===b||!/^[A-Z][A-Z0-9_]{2,63}$/.test(code.trim())||ev.trim().length<6)return setErr(say("Choose two different medicines, a severity, an action, a code and an evidence reference.","Choisissez deux médicaments différents, une gravité, une action, un code et une référence de preuve."));
  if(activePairs.some(p=>[...p.a].includes(a)&&[...p.b].includes(b)||[...p.a].includes(b)&&[...p.b].includes(a)))return setErr(say("This pair is already in the approved list.","Cette paire est déjà dans la liste approuvée."));
  setBusy(true);const r=await medicationCall("POST","configPropose",{kind:"M08_INTERACTION_CONTENT",payload:{pairs:[...activePairs,{a:[a],b:[b],severity:sev,code:code.trim(),action:act}],overrideReasonCodes:reasons},evidenceRef:ev.trim()});setBusy(false);
  if(r.ok)done(say("Proposed as a new version. Another person approves.","Proposé comme nouvelle version. Une autre personne approuve."));else setErr(serverMessage(r.error,lang));
 };
 return <>{removePair?<p><b>{pairName(removePair)}</b></p>:<>
  <Field label={say("First medicine","Premier médicament")}><select value={a} onChange={e=>setA(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{entries.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></Field>
  <Field label={say("Second medicine","Second médicament")}><select value={b} onChange={e=>setB(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{entries.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></Field>
  <Field label={say("Severity","Gravité")}><select value={sev} onChange={e=>setSev(e.target.value)}>{IX_SEV.map(v=><option key={v} value={v}>{ixSeverity(v,lang)}</option>)}</select></Field>
  <Field label={say("Action","Action")}><select value={act} onChange={e=>setAct(e.target.value)}>{IX_ACT.map(v=><option key={v} value={v}>{ixAction(v,lang)}</option>)}</select></Field>
  <Field label={say("Code","Code")}><input value={code} onChange={e=>setCode(e.target.value)}/></Field></>}
  <Field label={say("Evidence reference (at least 6 letters)","Référence de la preuve (au moins 6 lettres)")}><input value={ev} onChange={e=>{setEv(e.target.value);setErr("");}}/></Field>
  <Note icon={Info}>{say("A different person approves the new version.","Une autre personne approuve la nouvelle version.")}</Note>
  <Ok err={err} icon={Send} off={busy&&say("Working…","En cours…")} onClick={()=>void submit()}>{removePair?say("Propose removal","Proposer le retrait"):say("Propose","Proposer")}</Ok></>;
}
/** The drawn page: the interactions found in the waiting prescriptions, each with Review prescription; the hospital's list opens from its button.
 *  Each prescription is screened by the medication service (the same check as the dispense drawer). One that was not checked is said so: it is never "nothing found". */
function InteractionsPage(){
 const {lang,say}=useSay();const q=useQueue();const [list,setList]=useState(false);
 const waiting=q.rows?.filter(r=>!isFinished(r)&&s(r.status)!=="CANCELLED"&&isId(r.orderRef))??null;
 const refs=waiting?.map(r=>s(r.orderRef).toLowerCase()).join(",")??null;
 const [found,setFound]=useState<Record<string,InteractionScreen|"failed">>({});
 useEffect(()=>{if(!refs)return;let live=true;setFound({});const todo=refs.split(",");
  // Four at a time, so a long queue does not flood the service.
  const work=async()=>{for(let id=todo.shift();id&&live;id=todo.shift()){const at=id;const x=await medicationCall<InteractionScreen>("GET","interactionScreen/"+at);if(live)setFound(f=>({...f,[at]:x.ok?x.data:"failed"}));}};
  for(let i=0;i<4;i++)void work();return()=>{live=false;};},[refs]);
 if(list)return <InteractionListSection back={()=>setList(false)}/>;
 const total=waiting?.length??0,read=waiting?waiting.map(r=>({r,x:found[s(r.orderRef).toLowerCase()]})):[],checked=read.filter(v=>v.x).length;
 const failed=read.filter(v=>v.x==="failed").length,open=read.filter(v=>v.x&&v.x!=="failed"&&v.x.status==="NOT_CONFIGURED").length;
 const hits=read.flatMap(({r,x})=>x&&x!=="failed"?(x.findings??[]).map((f,i)=>({key:s(r.orderRef)+i,r,f})):[]);
 return <><Bar><B icon={ListIcon} primary onClick={()=>setList(true)}>{say("Interaction list","Liste des interactions")}</B></Bar>
  {q.raw==="failed"&&<Note tone="danger" icon={AlertTriangle}>{say("The queue could not be read. This does not mean it is empty. Trying again…","La file n’a pas pu être lue. Cela ne signifie pas qu’elle est vide. Nouvel essai en cours…")}</Note>}
  {hits.map(h=><Note key={h.key} tone="danger" icon={AlertTriangle}><b>{q.med(h.r.productCode)} + {h.f.with.map(w=>w.medication).join(", ")}</b>: {stateLabel(h.f.severity,lang).toLowerCase()}. {nameOf(h.r,q.names)}. <B icon={ShieldCheck} onClick={()=>q.disp(h.r)}>{say("Review prescription","Examiner l’ordonnance")}</B></Note>)}
  {failed>0&&<Note tone="warn" icon={AlertTriangle}>{say(`${failed} waiting prescription${failed===1?"":"s"} could not be checked. Check them before giving anything.`,`${failed} ordonnance${failed===1?"":"s"} en attente n’${failed===1?"a":"ont"} pas pu être contrôlée${failed===1?"":"s"}. Contrôlez avant toute remise.`)}</Note>}
  {open>0&&<Note tone="warn" icon={AlertTriangle}>{say(`No approved interaction list: ${open} waiting prescription${open===1?" was":"s were"} not checked.`,`Aucune liste d’interactions approuvée : ${open} ordonnance${open===1?"":"s"} en attente non contrôlée${open===1?"":"s"}.`)}</Note>}
  {q.raw!=="failed"&&(waiting===null||checked<total)?<p className={css.g} role="status">{waiting===null?say("Loading…","Chargement…"):say(`Checking: ${checked} of ${total}`,`Contrôle : ${checked} sur ${total}`)}</p>
   :q.raw!=="failed"&&!failed&&!open&&<Note tone="ok" icon={CircleCheck}>{hits.length?say("No other interaction in the waiting prescriptions.","Aucune autre interaction dans les ordonnances en attente."):say("No interaction in the waiting prescriptions.","Aucune interaction dans les ordonnances en attente.")}</Note>}
  <p className={css.g}>{say("The hospital's approved reference supplies the interaction list.","La référence approuvée de l’hôpital fournit la liste.")}</p>
  {q.drawer.node}<LabelPreview id={q.labelFor} onClose={()=>q.setLabelFor("")} med={q.med}/></>;
}
/** Every pair of a version that waits, what differs from the list in force first, so that the person who approves reads what they approve. */
function WaitingPairs({version,pairs,active,nameOfId}:{version:IxVersion;pairs:IxPair[];active:IxPair[];nameOfId:(id:string)=>string}){
 const {lang,say}=useSay(),effect=(p:IxPair)=>ixSeverity(p.severity,lang)+", "+ixAction(p.action,lang)+", "+stateLabel(p.code,lang);
 const reasons=Array.isArray(version.payload?.overrideReasonCodes)?version.payload.overrideReasonCodes as string[]:[];
 return <Card title={say(`Version ${s(version.version)} waiting: the pairs to approve`,`Version ${s(version.version)} en attente : les paires à approuver`)}>
  <Table2 label={say("Pairs of the waiting version","Paires de la version en attente")} head={[say("Change","Changement"),say("Pair","Paire"),say("In force now","En vigueur"),say("After approval","Après approbation")]} rows={pairChanges(active,pairs).map(c=>[say(...PAIR_CHANGES[c.change]),`${c.pair.a.map(nameOfId).join(" / ")} + ${c.pair.b.map(nameOfId).join(" / ")}`,c.change==="new"?"—":effect(c.before??c.pair),c.change==="removed"?"—":effect(c.pair)])}/>
  <p className={css.g}>{say("Reasons for going past an interaction","Motifs pour passer outre une interaction")}: {reasons.map(r=>stateLabel(r,lang)).join(", ")||say("none","aucun")}</p></Card>;
}
/** The hospital's interaction list: its pairs, a proposal of a pair or a removal, and the versions, approved as one by another person. */
function InteractionListSection({back}:{back:()=>void}){
 const {lang,say}=useSay();const {toast}=useIo();const drawer=useDrawer();const med=useMedicineNames(lang);
 const [versions,setVersions]=useState<Rows<IxVersion>>(null),[pairs,setPairs]=useState<Rows<IxPair>>(null),[reasons,setReasons]=useState<string[]>([]),[entries,setEntries]=useState<{id:string;name:string}[]>([]),[namesUnread,setNamesUnread]=useState(false),[err,setErr]=useState(""),[tick,setTick]=useState(0);
 useEffect(()=>{let live=true;setVersions(null);setPairs(null);setErr("");
  void Promise.all([medicationCall<{items:Row[]}>("GET","configList"),medicationCall<{pairs:IxPair[];overrideReasonCodes?:string[]}>("GET","interactionList")]).then(([v,p])=>{if(!live)return;
   if(v.ok)setVersions(((v.data.items??[]) as Row[]).filter(x=>s(x.kind)==="M08_INTERACTION_CONTENT") as IxVersion[]);else{setVersions("failed");setErr(serverMessage(v.error,lang));}
   // With no approved version there is no list to read; with one, a list that does not answer is not an empty list.
   setReasons(p.ok?(p.data.overrideReasonCodes??[]):[]);setPairs(p.ok?(p.data.pairs??[]):v.ok&&!(v.data.items??[]).some(x=>s(x.kind)==="M08_INTERACTION_CONTENT"&&s(x.status)==="ACTIVE")?[]:"failed");});
  return()=>{live=false;};},[tick,lang]);
 useEffect(()=>{let live=true;setNamesUnread(false);const unread=()=>{if(live)setNamesUnread(true);};(async()=>{try{const out:{id:string;name:string}[]=[];
   for(let page=0;page<50;page++){const r=await fetch("/api/content/proxy/formulary?status=APPROVED&size=100&page="+page,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});const body=r.ok?await r.json() as {items?:Row[];total?:number}:null;if(!body||!Array.isArray(body.items)){unread();return;}for(const e of body.items){const nm=s(e.productDisplayEn)||s(e.productDisplayFr)||s(e.productCode);if(nm&&s(e.id))out.push({id:s(e.id).toLowerCase(),name:nm});}if(body.items.length<100||(typeof body.total==="number"&&out.length>=body.total))break;}
   if(live)setEntries(out);}catch{unread();}})();return()=>{live=false;};},[tick]);
 const known=rowsOf(versions as Row[]|null|"failed") as IxVersion[]|null;const active=known?.find(v=>s(v.status)==="ACTIVE");const draft=known?.find(v=>s(v.status)==="DRAFT");
 const nameOfId=(id:string)=>entries.find(e=>e.id===id.toLowerCase())?.name??(namesUnread?say("Name not read","Nom non lu"):med(id));
 /** Why this version cannot be approved now, or false. The pairs, the list in force and the names must all be on the page first. */
 const cannotApprove=(v:IxVersion)=>!waitingPairs(v.payload)?say("The pairs of this version could not be read, so it cannot be approved.","Les paires de cette version n’ont pas pu être lues : elle ne peut pas être approuvée."):!Array.isArray(pairs)||!entries.length||namesUnread?say("The list in force or the medicine names are not read yet.","La liste en vigueur ou les noms des médicaments ne sont pas encore lus."):false;
 const decideVersion=async(v:IxVersion,approve:boolean)=>{
  const r=approve?await medicationCall("POST","configApprove/interactions-"+v.version,{}):await medicationCall("POST","configRetire/interactions-"+v.version,{});
  if(r.ok){toast(approve?say("Version approved","Version approuvée"):say("List retired","Liste retirée"));setTick(n=>n+1);}else setErr(serverMessage(r.error,lang));
 };
 const done=(m:string)=>{drawer.close();toast(m);setTick(n=>n+1);};
 return <>
  <Bar><B icon={ArrowLeft} onClick={back}>{say("Back to Drug Interactions","Retour aux interactions médicamenteuses")}</B><B icon={Plus} primary off={draft?say("A version is already waiting for approval.","Une version attend déjà l’approbation."):!Array.isArray(pairs)?say("The present list is not read yet; a proposal without it would drop its pairs.","La liste actuelle n’est pas encore lue ; une proposition sans elle perdrait ses paires."):false} onClick={()=>drawer.open({title:say("Propose an interaction pair","Proposer une paire d’interactions"),body:<IxProposeForm reasons={reasons} entries={entries} activePairs={Array.isArray(pairs)?pairs:[]} done={done}/>})}>{say("Propose a pair","Proposer une paire")}</B></Bar>
  {err&&<Note tone="danger" icon={AlertTriangle}>{err}</Note>}
  {namesUnread&&<Note tone="warn" icon={AlertTriangle}>{say("The medicine names could not be read, so the pairs below cannot be told apart. Do not approve or retire a list until the names are shown.","Les noms des médicaments n’ont pas pu être lus : les paires ci-dessous ne peuvent pas être distinguées. N’approuvez et ne retirez aucune liste avant que les noms s’affichent.")} <B icon={RefreshCw} onClick={()=>setTick(n=>n+1)}>{say("Try again","Réessayer")}</B></Note>}
  {versions===null||pairs===null?<p className={css.g} role="status">{say("Loading…","Chargement…")}</p>:<>
   {known&&!active&&<Note tone="warn" icon={AlertTriangle}>{say("No approved list: the app answers Not configured and asks for acknowledgement.","Aucune liste approuvée : l’application répond Non configuré et demande une prise de connaissance.")}</Note>}
   <Table2 label={say("Interaction list","Liste des interactions")} head={[say("Pair","Paire"),say("Severity","Gravité"),say("Action","Action"),say("Code","Code"),""]} rows={fromRead(pairs,all=>all.map(p=>[`${p.a.map(nameOfId).join(" + ")} + ${p.b.map(nameOfId).join(" + ")}`,<Tag key="s" tone={p.severity==="CONTRAINDICATED"||p.severity==="MAJOR"?"Urgent":p.severity==="MODERATE"?"Pending":"Normal"} text={ixSeverity(p.severity,lang)}/>,ixAction(p.action,lang),p.code,<B key="r" icon={Archive} off={Boolean(draft)&&say("A version is already waiting for approval.","Une version attend déjà l’approbation.")} onClick={()=>drawer.open({title:say("Retire this pair","Retirer cette paire"),body:<IxProposeForm reasons={reasons} entries={entries} activePairs={all} removePair={p} done={done}/>})}>{say("Retire","Retirer")}</B>]))}/>
   {Array.isArray(pairs)&&known?.filter(v=>s(v.status)==="DRAFT").map(v=>{const own=waitingPairs(v.payload);return own&&<WaitingPairs key={s(v.version)} version={v} pairs={own} active={pairs} nameOfId={nameOfId}/>;})}
   <Card title={say("Versions (the whole list is approved as one)","Versions (la liste entière est approuvée d’un bloc)")}>{!known?<Line><span role="status">{say(...NOT_READ)}</span></Line>:known.length?known.map(v=><Line key={s(v.version)+s(v.status)}><span><b>{say("Version","Version")} {s(v.version)}</b> · {stateLabel(v.status,lang)} · {say("evidence","référence")} {s(v.evidenceRef)||"—"}</span><span>{s(v.status)==="DRAFT"?v.proposedByMe===true&&v.ownProposalAllowed!==true?<span className={css.g}>{say("You proposed it: another person approves","Vous l’avez proposée : une autre personne approuve")}</span>:<B icon={CheckCheck} primary off={cannotApprove(v)} onClick={()=>void decideVersion(v,true)}>{say("Approve this version","Approuver cette version")}</B>:s(v.status)==="ACTIVE"?<B icon={Archive} onClick={()=>drawer.open({title:say("Retire the interaction list","Retirer la liste d’interactions"),body:<><Note tone="danger" icon={AlertTriangle}>{say("Screening will answer Not configured until a new list is approved.","Le contrôle répondra « Non configuré » jusqu’à l’approbation d’une nouvelle liste.")}</Note><Bar><B icon={Archive} primary onClick={()=>{drawer.close();void decideVersion(v,false);}}>{say("Retire","Retirer")}</B></Bar></>})}>{say("Retire the list","Retirer la liste")}</B>:null}</span></Line>):<p className={css.g}>{say("No version has been proposed.","Aucune version n’a été proposée.")}</p>}</Card>
   <p className={css.g} style={{marginTop:8}}>{known?.some(v=>v.ownProposalAllowed===true)?say("Versions are proposed and approved here. This hospital allows one person to do both.","Les versions sont proposées et approuvées ici. Cet hôpital permet à une seule personne de faire les deux."):say("Versions are proposed and approved here. A different person approves.","Les versions sont proposées et approuvées ici. Une autre personne approuve.")}</p></>}
  {drawer.node}</>;
}

// ---------------- Reports ----------------
/** A unit as staff read it, with the words of the printed prescription (UNIT: units, unités); a unit written by the hospital (mL, IU) stays as it is. */
const unitWord=(u:unknown,lang:"en"|"fr",n:unknown=2)=>amountWords({value:Number(n)||0,unitCode:s(u)},lang).replace(/^\S+ ?/,"");
/** The papers that are about one record, not about the period. */
const NEEDS_RECORD:DocId[]=["label","slip","countsheet","variance","shelf","calllist"];
/** Which record the paper is for: a supply, a prescription, a stock count or a batch, each from the pharmacy's own lists. */
function PickRecordForm({id,dispenses,stock,med,onLabel,onPick}:{id:DocId;dispenses:Row[]|null;stock:Row[]|null;med:(c:unknown)=>string;onLabel:(dispenseId:string)=>void;onPick:(d:Partial<DocData>)=>void}){
 const {lang,say}=useSay();const {get}=useIo();const {date}=useClock();const [v,setV]=useState(""),[err,setErr]=useState(""),[busy,setBusy]=useState(false);
 const isCount=id==="countsheet"||id==="variance";
 const queue=useRead<Row[]>(id==="slip"?"queue":null),counts=useRead<Row[]>(isCount?"counts":null);
 const asked=id==="slip"?queue:counts;
 const rows=id==="label"?dispenses?.filter(d=>["HANDED_OVER","RECONCILED"].includes(s(d.status)))??null:id==="shelf"?stock:rowsOf(asked);
 const names=usePatientNames((rows??[]).map(x=>s(x.patientRef)).filter(Boolean));
 const key=(x:Row)=>id==="label"?s(x.dispenseId):id==="shelf"?s(x.batchId)+"|"+s(x.locationCode):id==="slip"?s(x.orderRef):s(x.countId);
 const text=(x:Row)=>id==="shelf"?`${med(x.productCode)} · ${s(x.batchNo)} · ${monthYear(x.expiryDate)} · ${s(x.locationCode)}`:isCount?`${date(x.startedAt)} · ${countScope(x,med,lang)}`:`${nameOf(x,names)} · ${med(x.productCode)} × ${qty(x.quantity)}`;
 const go=async()=>{
  const x=rows?.find(o=>key(o)===v);if(!x)return setErr(say("Choose the record first.","Choisissez d’abord l’enregistrement."));
  if(id==="label")return onLabel(s(x.dispenseId));
  if(id==="shelf")return onPick({batch:x});
  setBusy(true);
  try{
   if(isCount){const c=await get<Row>("counts/"+s(x.countId).toLowerCase());if(c)onPick({count:c});else setErr(say("This count could not be read.","Cet inventaire n’a pas pu être lu."));return;}
   // Dose, route, frequency and duration come from the prescription itself. Without them the paper would tell the patient nothing.
   const p=await medicationCall<Row>("GET","prescription/"+s(x.orderRef).toLowerCase());
   if(!p.ok)return setErr(say("The prescription could not be read. The instructions cannot be printed without it.","L’ordonnance n’a pas pu être lue. Les consignes ne peuvent pas être imprimées sans elle."));
   // The paper always says what is known about allergies, or that they could not be read.
   const patient=s(x.patientRef).toLowerCase(),al=isId(patient)?await allergyCall<unknown>("GET","summary/"+patient):null;
   const allergy=allergyWords(al?.ok?allergyStateFrom(al.data,patient,lang==="fr"?"fr":"en"):{status:"unknown",why:al?.status===403?"denied":"unread"},lang);
   onPick({rx:{orderRef:s(x.orderRef).toLowerCase(),patientLine:nameOf(x,names),prescriber:"",allergy,items:[{medicine:med(x.productCode),...(({dose,route,frequency,duration})=>({dose,route,frequency,duration}))(doseParts(p.data,lang==="fr"?"fr":"en")),how:doseLine(p.data,"fr")+" · "+doseLine(p.data,"en"),quantity:quantityWords(x.quantity,x.unit,lang)}]}});
  }finally{setBusy(false);}
 };
 const what=id==="shelf"?say("Batch","Lot"):isCount?say("Stock count","Inventaire"):id==="slip"?say("Prescription","Ordonnance"):say("Medicine given","Médicament donné");
 return <><Field label={what}><select value={v} onChange={e=>{setV(e.target.value);setErr("");}}><option value="">{rows===null?asked==="failed"?say("The list could not be read","La liste n’a pas pu être lue"):say("Loading…","Chargement…"):say("Choose…","Choisir…")}</option>{(rows??[]).map(x=><option key={key(x)} value={key(x)}>{text(x)}</option>)}</select></Field>
  {rows&&!rows.length&&<Note icon={Info}>{say("There is no record for this paper yet.","Il n’y a pas encore d’enregistrement pour ce document.")}</Note>}
  <Ok err={err} icon={Eye} off={busy&&say("Working…","En cours…")} onClick={()=>void go()}>{say("Preview","Aperçu")}</Ok></>;
}
/** The drawn ring: given in full against given in part or not given, the total in the middle, and the key. */
function FillRing({full,part,none}:{full:number;part:number;none:number}){
 const {say}=useSay();const total=full+part+none,len=total?full/total*301.6:0,rest=total?301.6-len:0;
 return <div className="ph-ring"><svg viewBox="0 0 120 120" width="120" height="120" role="img" aria-label={say(`${full} of ${total} given in full`,`${full} sur ${total} donnés en totalité`)}>
   <circle cx="60" cy="60" r="48" fill="none" strokeWidth="16" style={{stroke:"var(--navy)"}} strokeDasharray={`${len} ${301.6-len}`} transform="rotate(-90 60 60)"/>
   <circle cx="60" cy="60" r="48" fill="none" strokeWidth="16" style={{stroke:"var(--link)"}} strokeDasharray={`${rest} ${301.6-rest}`} strokeDashoffset={-len} transform="rotate(-90 60 60)"/>
   <text x="60" y="67" textAnchor="middle">{total}</text></svg>
  <ul><li><span className="ph-key" style={{background:"var(--navy)"}}/>{say("Given in full","Donné en totalité")}<b>{full}</b></li>
   <li><span className="ph-key" style={{background:"var(--link)"}}/><span>{say("Given in part or not given","Donné en partie ou pas donné")}<br/><small>{say(`${part} in part · ${none} not given yet`,`${part} en partie · ${none} pas encore donnés`)}</small></span><b>{part+none}</b></li></ul></div>;
}
/** The day before a day (YYYY-MM-DD), on the calendar: no clock and no time zone is involved. */
const dayBefore=(d:string)=>{const x=new Date(d+"T12:00:00Z");if(Number.isNaN(x.getTime()))return "";x.setUTCDate(x.getUTCDate()-1);return x.toISOString().slice(0,10);};
/** Pharmacy figures for today, yesterday or another chosen day, the last 7 days or the last 30 days (the service counts back from today), beside the same number of days before when it
 * gives them, and the papers that can be printed. The daily paper stands under Documents; Print and Export give the period on screen. */
function ReportsPage(){
 const {lang,say}=useSay();const {toast}=useIo();const drawer=useDrawer();const [per,setPer]=useState<"Today"|"Week"|"Month">("Today");const {date}=useClock();
 const [picked,setPicked]=useState<Partial<DocData>>({}),[labelFor,setLabelFor]=useState("");
 const days=per==="Today"?1:per==="Week"?7:30;
 const openDoc=useDocOpener(id=>setDoc(id)),unread=useUnread();const dispenses=rowsOf(useRead<Row[]>("dispenses"));const stock=rowsOf(useRead<Row[]>("stock"));const moves=rowsOf(useRead<Row[]>("movements"));const exceptions=rowsOf(useRead<Row[]>("exceptions"));
 // Another day than today: the service counts that one day of the hospital's calendar (GET reports/summary/day/{day}).
 const [oneDay,setOneDay]=useState("");const todayIs=facilityToday(),yesterday=dayBefore(todayIs);
 const summaryRaw=useRead<Row>(/^\d{4}-\d{2}-\d{2}$/.test(oneDay)&&oneDay<=todayIs?"reports/summary/day/"+oneDay:"reports/summary/"+days);const summary=summaryRaw&&summaryRaw!=="failed"?summaryRaw:null;
 const [doc,setDoc]=useState<DocId|null>(null);
 const handedRows=(summary?.handedRows as Row[]|undefined)??[];
 const names=usePatientNames(handedRows.map(r=>s(r.patientRef)));
 const byProduct=(summary?.byProduct as Row[]|undefined)??[];
 const partials=(summary?.partials as Row[]|undefined)??[];
 const controlled=(summary?.controlled as Row[]|undefined)??[];
 const last7=(summary?.last7 as Row[]|undefined)??[];
 /** Rows of the summary; a summary not read yet, or that failed, is not an empty table. */
 const ofSummary=(rows:ReactNode[][]):Rows<ReactNode[]>=>summary?rows:summaryRaw==="failed"?"failed":null;
 const medNames=useMedicineNames(lang),csvStaff=useStaffNames();
 const download=()=>{
  const esc=(v:unknown)=>`"${s(v).replaceAll('"','""')}"`;
  // Headings in the language of the page; "by" is the person's name (their staff reference only while the name cannot be read, as on the papers).
  const lines=[[say("Time","Heure"),say("Patient","Patient"),say("Medicine","Médicament"),say("Quantity","Quantité"),say("Unit","Unité"),say("Handed over by","Remis par")].map(esc).join(","),...handedRows.map(r=>[s(r.occurredAt||r.handedOverAt),names(r.patientRef),medNames(r.productCode),qty(r.quantity),s(r.unit),isId(r.handedOverBy)?staffName(csvStaff,s(r.handedOverBy),lang):s(r.handedOverBy)].map(esc).join(","))];
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\ufeff"+lines.join("\r\n")],{type:"text/csv;charset=utf-8"}));a.download="pharmacy-dispensing.csv";a.click();URL.revokeObjectURL(a.href);
  toast(say("Report exported","Rapport exporté"));
 };
 /** Five papers are about one record: that record is asked for first, then the preview opens with it. */
 const preview=(id:DocId,title:string)=>{
  if(id==="controlled"){drawer.open({title,body:<ControlledRegisterForm med={medNames}/>});return;}
  setPicked({});
  if(!NEEDS_RECORD.includes(id))return openDoc(id,...(id==="restock"||id==="expiry"?[stock]:id==="moves"?[moves]:id==="problems"?[exceptions]:id==="daily"?[dispenses,summary]:[summary]));
  drawer.open({title,body:<PickRecordForm id={id} dispenses={dispenses} stock={stock} med={medNames} onLabel={v=>{drawer.close();setLabelFor(v);}} onPick={v=>{drawer.close();setPicked(v);setDoc(id);}}/>});
 };
 const unitsOf=(rows:Row[])=>{const by=new Map<string,number>();for(const x of rows)by.set(s(x.unit),(by.get(s(x.unit))??0)+Number(s(x.units)||"0"));return [...by].map(([u,n])=>`${qty(n)} ${unitWord(u,lang,n)}`).join(" · ");};
 // Units of each kind of movement when the service gives them; until then the number of movements, said as such. Units are never added across kinds.
 const moved=summary?.movedUnits as Row[]|undefined,movedOf=(type:string,events:unknown)=>moved?unitsOf(moved.filter(x=>s(x.movementType)===type))||"0":say(`${s(events)} movements`,`${s(events)} mouvements`);
 const why:Record<string,[string,string]>={LOW_STOCK:["Low stock","Stock bas"],PATIENT_ASKED_PART:["Patient asked for part","Le patient n’en veut qu’une partie"],DOCTOR_CHANGED:["Doctor changed it","Le médecin a changé"],ALLERGY_DOCTOR_ASKED:["Allergy, doctor asked","Allergie, le médecin a demandé"]};
 // The seven days up to today, or up to the chosen day; a day with no hand-over is drawn as 0, not left out.
 const today=facilityToday(),weekEnd=/^\d{4}-\d{2}-\d{2}$/.test(oneDay)&&oneDay<today?oneDay:today,weekTitle=weekEnd===today?say("Handed over, last 7 days","Remis, 7 derniers jours"):say(`Handed over, 7 days up to ${date(weekEnd)}`,`Remis, 7 jours jusqu’au ${date(weekEnd)}`),week=Array.from({length:7},(_,i)=>{const d=new Date(weekEnd+"T12:00:00Z");d.setUTCDate(d.getUTCDate()-6+i);const day=d.toISOString().slice(0,10);return {day,name:i===6&&day===today?say("Today","Aujourd’hui"):d.toLocaleDateString(lang==="fr"?"fr-FR":"en-GB",{weekday:"short",timeZone:"UTC"}),n:Number(s(last7.find(x=>s(x.day).slice(0,10)===day)?.count)||"0")};});
 const docs:[DocId,string,string,string,string][]=[["label","Dispensing label","Étiquette de dispensation","Étiquette de dispensation","100×75 mm"],["restock","Restock list","Liste de réappro","Liste de réapprovisionnement","A4"],["daily","Daily dispensing report","Rapport de dispensation du jour","Rapport journalier de dispensation","A4"],["partial","Not fully given","Pas donné en totalité","Délivrances partielles","A5"],["slip","Patient instructions","Consignes au patient","Conseils de prise","80mm"],["controlled","Controlled drugs register","Registre des stupéfiants","Registre des stupéfiants","A4"],["moves","Stock movement report","Rapport des mouvements de stock","Mouvements de stock","A4"],["expiry","Expiry and recall list","Liste des péremptions et rappels","Péremptions et rappels","A4"],["problems","Dispensing problems","Problèmes de dispensation","Incidents de dispensation","A5"],["countsheet","Stock count sheet","Feuille d’inventaire","Fiche d’inventaire","A4"],["variance","Count variance report","Rapport des écarts de comptage","Rapport des écarts","A4"],["shelf","Expiry shelf label","Étiquette de péremption","Étiquette de péremption","100×75 mm"]];
 // The end of the period is the first moment not counted: the last day shown is the one before it.
 const lastDay=summary?date(new Date(Date.parse(s(summary.to))-1).toISOString()):"",firstDay=summary?date(s(summary.from)):"",periodWords=firstDay===lastDay?firstDay:say(`${firstDay} to ${lastDay}`,`${firstDay} au ${lastDay}`);
 const earlier=summary?.previous as Row|undefined,was=(k:string)=>earlier&&s(earlier[k])!==""?Number(s(earlier[k])):null,now=(k:string)=>summary&&s(summary[k])!==""?Number(s(summary[k])):null;
 const unreadWhy=summary?undefined:unread(summaryRaw)??say("Loading…","Chargement…");
 const days7=week.map(d=>[d.name+" "+date(d.day),d.n] as [string,number]);
 const report:ReportDoc={title:say("Pharmacy report","Rapport de la pharmacie"),period:periodWords,before:earlier?say("the same number of days just before","le même nombre de jours juste avant"):undefined,file:"pharmacy-report",
  figures:[{key:"e",label:say("Hand-overs","Remises"),value:now("handedEvents"),before:was("handedEvents")},{key:"p",label:say("Prescriptions served","Ordonnances servies"),value:now("handedPrescriptions"),before:was("handedPrescriptions")},
   {key:"n",label:say("Patients served","Patients servis"),value:now("handedPatients"),before:was("handedPatients")},{key:"f",label:say("Given in full","Donné en totalité"),value:now("fillFull")},{key:"o",label:say("Medicines out of stock","Médicaments en rupture"),value:now("outOfStockProducts")}],
  charts:[{key:"week",title:weekTitle,days:true,rows:days7,unread:unreadWhy},
   {key:"fill",title:say("How medicines were filled","Comment les ordonnances ont été servies"),unread:unreadWhy,rows:[[say("Given in full","Donné en totalité"),now("fillFull")??0],[say("Given in part","Donné en partie"),now("fillPartial")??0],[say("Not given yet","Pas encore donné"),now("fillNone")??0]]}],
  detail:{title:say("Given by medicine group","Donnés par classe de médicaments"),head:[say("Group","Groupe"),say("Prescriptions","Ordonnances"),say("Units","Unités"),say("Unit","Unité")],numeric:[1,2],unread:unreadWhy,
   rows:byProduct.map(r=>[medNames(r.productCode),s(r.prescriptions),s(r.units),unitWord(r.unit,lang)])}};
 return <>
  <Bar>{(["Today","Yesterday","Week","Month"] as const).map(t=>{const on=t==="Yesterday"?oneDay===yesterday&&!!oneDay:!oneDay&&per===t;
    return <button key={t} type="button" className={`${css.b} ${on?css.p:""}`} aria-pressed={on} data-report-period={t} onClick={()=>{if(t==="Yesterday")setOneDay(yesterday);else{setOneDay("");setPer(t);}}}><CalendarClock aria-hidden="true"/> {say(t,{Today:"Aujourd’hui",Yesterday:"Hier",Week:"Semaine",Month:"Mois"}[t])}</button>;})}
   <Field label={say("Another day","Un autre jour")}><DateInput type="date" value={oneDay} max={todayIs} data-report-day="" onChange={e=>setOneDay(e.target.value)}/></Field>
   <B icon={Download} off={!summary&&(unread(summaryRaw)??false)} onClick={download}>{say("Download the hand-overs","Télécharger les remises")}</B><ReportActions lang={lang==="fr"?"fr":"en"} doc={report} off={!summary}/></Bar>
  <p className={css.g}>{summaryRaw==="failed"?say("These figures could not be read. This does not mean they are empty. Trying again…","Ces chiffres n’ont pas pu être lus. Cela ne signifie pas qu’ils sont vides. Nouvel essai en cours…"):summary?<span data-pharmacy-period="">{periodWords} · {say(`${s(summary.handedEvents)} handed over.`,`${s(summary.handedEvents)} remises.`)}</span>:say("Loading…","Chargement…")}</p>
  <ReportFigures lang={lang==="fr"?"fr":"en"} figures={report.figures}/>
  <Card title={say("Documents","Documents")}><Table2 head={[say("Document","Document"),say("French title","Titre français"),say("Paper","Papier"),""]} rows={docs.map(([id,en,name,fr,paper])=>[<span key="d">{say(en,name)}</span>,fr,paper,<B key="p" icon={Eye} onClick={()=>preview(id,say(en,name))}>{say("Preview","Aperçu")}</B>])}/></Card>
  <Card title={say("Given by medicine group","Donnés par classe de médicaments")}><Table2 head={[say("Group","Groupe"),say("Prescriptions","Ordonnances"),say("Units","Unités")]} rows={ofSummary(byProduct.map(r=>[medNames(r.productCode)+" · "+unitWord(r.unit,lang),s(r.prescriptions),s(r.units)]))}/></Card>
  <Card title={say("Not fully given","Pas donné en totalité")}><Table2 head={[say("Patient","Patient"),say("Medicine","Médicament"),say("Given","Donné"),say("Why","Pourquoi")]} rows={ofSummary(partials.map(r=>[names(r.patientRef),medNames(r.productCode),say(`${qty(r.given)} of ${qty(r.ordered)} ${unitWord(r.unit,lang,r.ordered)}`,`${qty(r.given)} sur ${qty(r.ordered)} ${unitWord(r.unit,lang,r.ordered)}`),s(r.partialReasonCode)?(why[s(r.partialReasonCode)]?say(...why[s(r.partialReasonCode)]):stateLabel(r.partialReasonCode,lang)):say("Not fully given yet","Pas encore donné en totalité")]))}/></Card>
  <Card title={say("Stock movement and controlled drugs","Mouvements de stock et médicaments contrôlés")}><Table2 head={[say("Item","Article"),say("Quantity","Quantité")]} rows={ofSummary(!summary?[]:[[say("Received","Reçu"),movedOf("RECEIPT",summary.receivedEvents)],[say("Given","Donné"),unitsOf(byProduct)||"0"],[say("Returned","Retourné"),movedOf("RETURN",summary.returnedEvents)],[say("Broken or expired","Cassé ou périmé"),movedOf("ADJUST_OUT",summary.wasteEvents)],...controlled.map(c=>[`${medNames(c.productCode)} ${say("left","restant")}`,quantityWords(c.available,c.unit,lang)]),[say("Medicines out of stock","Médicaments en rupture"),s(summary.outOfStockProducts)],[(d=>say(`Batches expiring in ${d} days`,`Lots qui périment dans ${d} jours`))(s(summary.expiryWarningDays??90)),s(summary.batchesExpiringSoon??summary.batchesExpiring90)]])}/></Card>
  {/* The drawn charts, with the drawing's own .ph-bar, .ph-cols and .ph-ring. Bars are compared only inside one unit. */}
  <Card title={say("Units given, by medicine group","Unités données, par classe")}>{byProduct.length?byProduct.map(r=>{const max=Math.max(1,...byProduct.filter(x=>s(x.unit)===s(r.unit)).map(x=>Number(s(x.units)||"0")));return <div className="ph-bar" key={s(r.productCode)+s(r.unit)}><span>{medNames(r.productCode)}</span><span aria-hidden="true"><i style={{width:Math.round(Number(s(r.units)||"0")/max*100)+"%"}}/></span><b>{qty(r.units)} {unitWord(r.unit,lang,r.units)}</b></div>;}):<small>{unread(summaryRaw)??say("Nothing to show.","Rien à afficher.")}</small>}</Card>
  <Card title={weekTitle}>{summary?<div className="ph-cols">{week.map(d=><div key={d.day} title={date(d.day)}><b>{d.n}</b><i aria-hidden="true" style={{height:Math.round(d.n/Math.max(1,...week.map(x=>x.n))*100)}}/><span>{d.name}</span></div>)}</div>:<small>{unread(summaryRaw)??say("Nothing to show.","Rien à afficher.")}</small>}</Card>
  <Card title={say("How medicines were filled","Comment les ordonnances ont été servies")}>{summary?<FillRing full={Number(s(summary.fillFull)||"0")} part={Number(s(summary.fillPartial)||"0")} none={Number(s(summary.fillNone)||"0")}/>:<small>{unread(summaryRaw)??say("Nothing to show.","Rien à afficher.")}</small>}</Card>
  {drawer.node}<LabelPreview id={labelFor} onClose={()=>setLabelFor("")} med={medNames}/>
  {doc&&<DocPreview docId={doc} lang={lang} onClose={()=>setDoc(null)} data={{dispenses:dispenses??[],stock:stock??[],moves:moves??[],exceptions:exceptions??[],summary,med:medNames,person:v=>names(v),today:todayStr(),...picked}}/>}
 </>;
}

// ---------------- Users & Roles, Settings ----------------
function AdminAskForm({done}:{done:(m:string)=>void}){
 const {lang,say}=useSay();const {post,busy}=useIo();const staff=useStaffNames();const [who,setWho]=useState(""),[what,setWhat]=useState(""),[err,setErr]=useState("");
 return <><Field label={say("Staff member","Agent")}><select value={who} onChange={e=>{setWho(e.target.value);setErr("");}}><option value="">{say("Choose…","Choisir…")}</option>{staff.people.map(p=><option key={p.practitionerId} value={p.practitionerId}>{p.displayName}</option>)}</select></Field>
  {/* An empty list stops this form: say why. */staff.state!=="loading"&&!staff.people.length&&<Note tone="warn" icon={AlertTriangle}>{staff.state==="unavailable"?say("The staff list could not be read. Close and open this form again, or ask the administrator directly.","La liste du personnel n’a pas pu être lue. Fermez et rouvrez ce formulaire, ou demandez directement à l’administrateur."):say("No staff member is registered yet. The hospital administrator adds staff accounts.","Aucun agent n’est encore enregistré. L’administrateur de l’hôpital ajoute les comptes du personnel.")}</Note>}
  <Field label={say("Change asked","Changement demandé")}><textarea rows={4} value={what} onChange={e=>{setWhat(e.target.value);setErr("");}}/></Field>
  <Ok err={err} icon={Send} off={busy&&say("Working…","En cours…")} onClick={()=>{if(!isId(who)||what.trim().length<5||what.length>1000)return setErr(say("Choose a person and say what changes.","Choisissez une personne et le changement."));
   void post("admin-requests",{staffRef:who.toLowerCase(),changeAsked:what.trim()}).then(x=>x.ok?done(say("Request sent to the administrator","Demande envoyée à l’administrateur")):setErr(serverMessage(x.error,lang)));}}>{say("Send","Envoyer")}</Ok></>;
}
function AdminCloseForm({id,done}:{id:string;done:(m:string)=>void}){
 const {lang,say}=useSay();const {post,busy}=useIo();const [note,setNote]=useState(""),[err,setErr]=useState("");
 return <><Field label={say("What was done","Ce qui a été fait")}><textarea rows={3} value={note} onChange={e=>{setNote(e.target.value);setErr("");}}/></Field>
  <Ok err={err} icon={CheckCheck} off={busy&&say("Working…","En cours…")} onClick={()=>{if(!isId(id)||note.trim().length<3||note.length>1000)return setErr(say("Write what was done.","Écrivez ce qui a été fait."));
   void post("admin-requests/"+id.toLowerCase()+"/close",{note:note.trim()}).then(x=>x.ok?done(say("Request closed","Demande clôturée")):setErr(serverMessage(x.error,lang)));}}>{say("Close","Fermer")}</Ok></>;
}
/** People whose post or department is the pharmacy, from the staff directory. */
function UsersPage(){
 const {lang,say}=useSay();const {toast}=useIo();const drawer=useDrawer();const [tick,setTick]=useState(0);const staff=useStaffNames();
 const directory=useStaffDirectory();
 // The people whose post or department is the pharmacy, from the hospital staff directory. The state is shown when the directory gives it.
 const team=directory.entries.filter(p=>/pharm/i.test(p.role+" "+p.department));
 const stateOf=(p:unknown)=>s((p as Row).status),states=team.some(p=>stateOf(p));
 const sent=useRead<Row[]>("admin-requests",tick);const who=(v:unknown)=>staffName(staff,s(v),lang);
 const done=(m:string)=>{drawer.close();toast(m);setTick(n=>n+1);};
 return <><p className={css.g}>{say("Who works in the pharmacy. Only the hospital administrator creates accounts or changes roles.","Personnel de la pharmacie. Seul l’administrateur crée les comptes ou change les rôles.")}</p>
  {directory.phase==="failed"?<Note tone="warn" icon={AlertTriangle}>{say("The staff list could not be read. This does not mean nobody works here.","La liste du personnel n’a pas pu être lue. Cela ne signifie pas que personne ne travaille ici.")}</Note>
   :directory.phase==="loading"?<p className={css.g} role="status">{say("Loading…","Chargement…")}</p>
   :<Table2 label={say("Users & Roles","Utilisateurs et rôles")} head={[say("Staff member","Agent"),say("Name","Nom"),say("Job","Poste"),...(states?[say("State","État")]:[])]} rows={team.map(p=>[p.id,p.displayName,p.role,...(states?[stateLabel(stateOf(p),lang)]:[])])}/>}
  {sent==="failed"&&<Note tone="warn" icon={AlertTriangle}>{say("The requests already sent could not be read. Trying again…","Les demandes déjà envoyées n’ont pas pu être lues. Nouvel essai en cours…")}</Note>}
  {Array.isArray(sent)&&sent.length>0&&<Table2 label={say("Requests sent to the administrator","Demandes envoyées à l’administrateur")} head={[say("Staff member","Agent"),say("Change asked","Changement demandé"),say("Asked by","Demandé par"),say("State","État")]} rows={sent.map(r=>[who(r.staffRef),s(r.changeAsked),who(r.requestedBy),s(r.status)==="SENT"?<B key="c" icon={CheckCheck} onClick={()=>drawer.open({title:say("Close the request","Clore la demande"),body:<AdminCloseForm id={s(r.requestId)} done={done}/>})}>{say("Close","Fermer")}</B>:<span key="d">{say("Closed","Clôturé")} · {s(r.closeNote)}</span>])}/>}
  <div className={css.bar} style={{marginTop:12}}><B icon={Send} primary onClick={()=>drawer.open({title:say("Ask the administrator","Demander à l’administrateur"),body:<AdminAskForm done={done}/>})}>{say("Ask the administrator for a change","Demander un changement à l’administrateur")}</B></div>
 </>;
}
const RULE_KINDS:[string,string,string][]=[["PRODUCT_CONTROL","Controlled medicines and limits","Médicaments contrôlés et limites"],["MOVEMENT_REASONS","Stock movement reasons","Motifs de mouvement de stock"],["RECIPIENT_CHECKS","Recipient checks","Contrôles du destinataire"],["PREPARATION_CHECKS","Preparation checks","Contrôles de préparation"],["RELEASE_TIMING","Release timing","Délai de libération"],["COUNT_REASONS","Count reasons","Motifs d’inventaire"],["STATISTICS","Statistics","Statistiques"],["DISPENSING","Second check and giving less","Second contrôle et remise partielle"]];
const DISPENSING_WORDS:Record<string,[string,string]>={SECOND_CHECK_SCOPE:["Medicines that need a second person","Médicaments qui exigent une seconde personne"],PARTIAL_REASON_REQUIRED:["Giving less needs a reason","Remettre moins exige un motif"],PARTIAL_REASONS:["Reasons for giving less","Motifs de remise partielle"],ALLERGY_HOLD:["Hold a medicine when the patient has an allergy","Retenir un médicament quand le patient a une allergie"],TECHNICIAN_MAY_DISPENSE:["Pharmacy technicians may dispense","Les préparateurs en pharmacie peuvent dispenser"],MEDICINES_WAIT_FOR_PAYMENT:["Medicines wait for payment","Les médicaments attendent le paiement"],
 COUNSELLING_REQUIRED_FOR:["Advice is given for","Un conseil est donné pour"],COUNSELLING_BLOCKS_HANDOVER:["Advice must be given before the medicine","Le conseil doit être donné avant le médicament"],MEDICINE_EXPIRY_WARNING_DAYS:["Warn before expiry","Alerte avant péremption"],PRESCRIPTION_GROUP_MINUTES:["Medicines that arrive together share one prescription number, within","Les médicaments qui arrivent ensemble partagent un numéro d’ordonnance, dans un délai de"],
 SUBSTITUTION_SECOND_PERSON:["Change of medicine needs a second person","Le changement de médicament exige une seconde personne"],RECIPIENT_NAME_REQUIRED:["Name of the person who collects is needed","Le nom de la personne qui retire est exigé"],
 NOT_SUPPLIED_REASONS:["Reasons for not supplying","Motifs de non-remise"],RETURN_DEFAULT:["What happens to a returned medicine","Ce que devient un médicament rendu"],QUARANTINE_PLACES:["Quarantine places","Emplacements de quarantaine"]};
/** The DISPENSING rules that hold one of a few choices; the first is the default. */
const CHOICES:Record<string,[string,string,string][]>={
 COUNSELLING_REQUIRED_FOR:[["NEW_MEDICINE,CONTROLLED","New and controlled medicines","Les nouveaux médicaments et les médicaments contrôlés"],["NEW_MEDICINE","New medicines","Les nouveaux médicaments"],["CONTROLLED","Controlled medicines","Les médicaments contrôlés"],["NONE","No medicine","Aucun médicament"]],
 SUBSTITUTION_SECOND_PERSON:[["NOT_APPROVED_SUBSTITUTE","Only when it is not on the approved list","Seulement s’il n’est pas sur la liste approuvée"],["ALWAYS","Always","Toujours"],["NEVER","Never","Jamais"]],
 RECIPIENT_NAME_REQUIRED:[["CONTROLLED","For controlled medicines","Pour les médicaments contrôlés"],["ALWAYS","Always","Toujours"],["NEVER","Never","Jamais"]],
 RETURN_DEFAULT:[["DESTROY","Destroy it","Le détruire"],["BACK_TO_STOCK","Put it back in stock","Le remettre en stock"]]};
/** The decision on one rule. The rule itself is written above it, so nobody retires or approves the wrong one. */
function ConfigReviewForm({r,done}:{r:{configId:string;status:string;rule:string};done:(m:string)=>void}){
 const {lang,say}=useSay();const {post,busy}=useIo();const [dec,setDec]=useState(""),[note,setNote]=useState(""),[err,setErr]=useState("");
 return <><p><b>{r.rule}</b></p>{r.status==="PROPOSED"?<><Field label={say("Decision","Décision")}><select value={dec} onChange={e=>setDec(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option><option value="1">{say("Approve","Approuver")}</option><option value="0">{say("Reject","Rejeter")}</option></select></Field>
  <Field label={say("Reason for rejecting","Motif du rejet")}><input value={note} onChange={e=>{setNote(e.target.value);setErr("");}}/></Field>
  <Ok err={err} icon={CheckCheck} off={busy&&say("Working…","En cours…")} onClick={()=>{if(!dec)return setErr(say("Choose approve or reject.","Choisissez approuver ou rejeter."));if(dec==="0"&&note.trim().length<3)return setErr(say("Write the reason for rejecting.","Écrivez le motif du rejet."));void post("config/versions/"+r.configId.toLowerCase()+"/review",{approve:dec==="1",note:dec==="1"?null:note.trim()}).then(x=>x.ok?done(say("Decision recorded","Décision enregistrée")):setErr(serverMessage(x.error,lang)));}}>{say("Record decision","Enregistrer la décision")}</Ok></>
  :<Ok err={err} icon={Archive} off={busy&&say("Working…","En cours…")} onClick={()=>void post("config/versions/"+r.configId.toLowerCase()+"/retire",{}).then(x=>x.ok?done((x.data as {status?:string}|undefined)?.status==="RETIREMENT_WAITING"?say("Asked. Another person retires the rule of a controlled medicine.","Demandé. Une autre personne retire la règle d’un médicament contrôlé."):say("Retired","Retiré")):setErr(serverMessage(x.error,lang)))}>{say("Retire","Retirer")}</Ok>}</>;
}
/** Proposes a pharmacy rule with its source. */
function SettingsProposeForm({done}:{done:(m:string)=>void}){
 const {lang,say}=useSay();const two=useSecondPerson();const {post,busy}=useIo();
 const [kind,setKind]=useState<PharmacySettingKind>("MOVEMENT_REASONS");
 const [f,setF]=useState<Record<string,string>>({});const [err,setErr]=useState("");
 const set=(k:string)=>(e:{target:{value:string}})=>setF(x=>({...x,[k]:e.target.value}));
 const field=(k:string,label:string,type="text")=><Field label={label}><DateInput type={type} value={f[k]??""} onChange={set(k)} autoComplete="off" spellCheck={false}/></Field>;
 const yesNo=(k:string,label:string)=><Field label={label}><select value={f[k]??"false"} onChange={set(k)}><option value="false">{say("No","Non")}</option><option value="true">{say("Yes","Oui")}</option></select></Field>;
 const keyOf=()=>kind==="PRODUCT_CONTROL"?(f.key??"").trim():kind==="MOVEMENT_REASONS"?(f.key||"RECEIPT"):kind==="STATISTICS"?(f.key||"TRACER_MEDICINES"):kind==="DISPENSING"?(f.key||"SECOND_CHECK_SCOPE"):"DEFAULT";
 return <><p>{secondPersonWords(two.settings,say("A new value is a proposal. It applies only after another authorised person approves it.","Une nouvelle valeur est une proposition. Elle ne s’applique qu’après l’approbation d’une autre personne autorisée."),"note",lang)}</p>
  <Field label={say("Setting group","Groupe de paramètres")}><select value={kind} onChange={e=>{setKind(e.target.value as PharmacySettingKind);setF({});}}>{RULE_KINDS.map(([k,en,fr])=><option key={k} value={k}>{say(en,fr)}</option>)}</select></Field>
  {kind==="PRODUCT_CONTROL"&&field("key",say("Medicine code","Code du médicament"))}
  {kind==="MOVEMENT_REASONS"&&<Field label={say("Movement type","Type de mouvement")}><select value={f.key||"RECEIPT"} onChange={set("key")}>{[["RECEIPT","Receipt","Réception"],["RETURN","Return","Retour"],["ADJUST_IN","Adjustment in","Ajustement positif"],["ADJUST_OUT","Adjustment out","Ajustement négatif"]].map(([v,en,fr])=><option key={v} value={v}>{say(en,fr)}</option>)}</select></Field>}
  {kind==="STATISTICS"&&<Field label={say("Definition","Définition")}><select value={f.key||"TRACER_MEDICINES"} onChange={set("key")}>{[["TRACER_MEDICINES","Tracer medicines (medicine codes)","Médicaments traceurs (codes)"],["LOSS_REASONS","Adjustment reasons that are losses","Motifs d’ajustement qui sont des pertes"],["RELEASE_WAIT_HOURS","Hours before a dispense counts as stuck in release","Heures avant qu’une délivrance soit comptée bloquée"],["MOVEMENT_WAIT_HOURS","Hours before a movement request counts as waiting too long","Heures avant qu’une demande de mouvement soit comptée en attente"]].map(([v,en,fr])=><option key={v} value={v}>{say(en,fr)}</option>)}</select></Field>}
  {kind==="DISPENSING"&&<Field label={say("Rule","Règle")}><select value={f.key||"SECOND_CHECK_SCOPE"} onChange={e=>setF(x=>({source:x.source??"",key:e.target.value}))}>{Object.entries(DISPENSING_WORDS).filter(([v])=>v!=="ALLERGY_HOLD").map(([v,[en,fr]])=><option key={v} value={v}>{say(en,fr)}</option>)}</select></Field>}
  {kind==="DISPENSING"&&(f.key||"SECOND_CHECK_SCOPE")==="SECOND_CHECK_SCOPE"?<Field label={say("Applies to","S’applique à")}><select value={f.scope??"CONTROLLED"} onChange={set("scope")}><option value="CONTROLLED">{say("Controlled medicines","Médicaments contrôlés")}</option><option value="ALL">{say("Every medicine","Tous les médicaments")}</option></select></Field>
   :kind==="DISPENSING"&&(f.key==="PARTIAL_REASON_REQUIRED"||f.key==="COUNSELLING_BLOCKS_HANDOVER"||f.key==="TECHNICIAN_MAY_DISPENSE"||f.key==="MEDICINES_WAIT_FOR_PAYMENT")?<Field label={f.key==="MEDICINES_WAIT_FOR_PAYMENT"?say("An outpatient pays before the medicine is handed over","Un patient externe paie avant la remise du médicament"):f.key==="TECHNICIAN_MAY_DISPENSE"?say("Technicians dispense ordinary medicines","Les préparateurs dispensent les médicaments ordinaires"):f.key==="COUNSELLING_BLOCKS_HANDOVER"?say("The medicine waits for the advice","Le médicament attend le conseil"):say("Reason needed","Motif exigé")}><select value={f.required??(f.key==="COUNSELLING_BLOCKS_HANDOVER"?"false":"true")} onChange={set("required")}><option value="true">{say("Yes","Oui")}</option><option value="false">{say("No","Non")}</option></select></Field>
   :kind==="DISPENSING"&&CHOICES[f.key]?<Field label={say("Choice","Choix")}><select value={f.codes??CHOICES[f.key][0][0]} onChange={set("codes")}>{CHOICES[f.key].map(([v,en,fr])=><option key={v} value={v}>{say(en,fr)}</option>)}</select></Field>
   :kind==="DISPENSING"&&f.key==="PRESCRIPTION_GROUP_MINUTES"?field("minutes",say("Minutes (0 to 1440; 0 gives each medicine its own number)","Minutes (0 à 1440 ; 0 donne un numéro à chaque médicament)"),"number")
   :kind==="DISPENSING"&&f.key==="MEDICINE_EXPIRY_WARNING_DAYS"?field("days",say("Days (1 to 730)","Jours (1 à 730)"),"number")
   :kind==="STATISTICS"&&(f.key==="RELEASE_WAIT_HOURS"||f.key==="MOVEMENT_WAIT_HOURS")?field("hours",say("Hours","Heures"),"number")
   :kind==="RELEASE_TIMING"?<>{field("unconfirmed",say("Seconds before an unconfirmed release becomes an exception","Secondes avant qu’une libération non confirmée devienne une exception"),"number")}{field("escalation",say("Seconds before the exception is escalated","Secondes avant l’escalade de l’exception"),"number")}</>
   :kind==="PRODUCT_CONTROL"?<>{yesNo("controlled",say("Controlled medicine","Médicament contrôlé"))}{yesNo("witness",say("Witness required","Témoin requis"))}{field("maxQty",say("Largest quantity per dispense","Quantité maximale par dispensation"))}{field("unit",say("Unit","Unité"))}</>
   :field("codes",say("List entries, separated by commas","Éléments de la liste, séparés par des virgules"))}
  {field("source",say("Source of the value (document, committee decision)","Source de la valeur (document, décision du comité)"))}
  <Ok err={err} icon={Send} off={busy&&say("Working…","En cours…")} onClick={()=>{const key=keyOf(),body=pharmacySettingBody(kind,f),source=(f.source??"").trim();if(!body||!/^[A-Z0-9_.-]{2,80}$/.test(key)||source.length<3||source.length>400)return setErr(say("Check the values: list entries in capital letters, numbers of at least 1, and a source.","Vérifiez les valeurs : éléments en majuscules, nombres d’au moins 1, et une source."));
   void post("config/"+kind,{key,body,sourceCitation:source}).then(x=>x.ok?done(secondPersonWords(two.settings,say("Proposed. Another person approves.","Proposé. Une autre personne approuve."),"said",lang)):setErr(serverMessage(x.error,lang)));}}>{say("Propose","Proposer")}</Ok></>;
}
/** One pharmacy setting in words (never a raw key such as DEFAULT): the list entries, the release times, the medicine's control limits or the hours. */
const MOVE_WORDS:Record<string,[string,string]>={RECEIPT:["Receipt","Réception"],RETURN:["Return","Retour"],ADJUST_IN:["Adjustment in","Ajustement positif"],ADJUST_OUT:["Adjustment out","Ajustement négatif"]};
const STAT_WORDS:Record<string,[string,string]>={TRACER_MEDICINES:["Tracer medicines","Médicaments traceurs"],LOSS_REASONS:["Adjustment reasons that are losses","Motifs d’ajustement qui sont des pertes"],RELEASE_WAIT_HOURS:["Stuck in release after","Bloquée en libération après"],MOVEMENT_WAIT_HOURS:["Movement request waiting too long after","Demande de mouvement en attente trop longue après"]};
export function durationWords(sec:number,lang:"en"|"fr"):string{
 const fr=lang==="fr";const parts:[number,string,string][]=[[86400,"day","jour"],[3600,"hour","heure"],[60,"minute","minute"],[1,"second","seconde"]];
 const out:string[]=[];let r=Math.max(0,Math.floor(sec));
 for(const [n,en,f] of parts){const q=Math.floor(r/n);if(q>0){out.push(q+" "+(fr?f:en)+(q>1?"s":""));r-=q*n;}if(out.length===2)break;}
 return out.length?out.join(fr?" et ":" and "):(fr?"0 seconde":"0 seconds");
}
/** A stored rule as a sentence people can read. */
export function ruleWords(kind:string,r:Row,lang:"en"|"fr",med:(code:unknown)=>string):string{
 const fr=lang==="fr";const say=(en:string,f:string)=>fr?f:en;let b:Record<string,unknown>|null=null;
 try{const v=typeof r.body==="string"?JSON.parse(r.body):r.body;b=v&&typeof v==="object"?v as Record<string,unknown>:null;}catch{b=null;}
 const key=s(r.configKey);
 const codes=Array.isArray(b?.codes)?(b!.codes as unknown[]).map(c=>kind==="STATISTICS"&&key==="TRACER_MEDICINES"?med(c):stateLabel(String(c),lang)).join(", "):"";
 if(kind==="RELEASE_TIMING"&&b){const a=Number(b.unconfirmedExceptionSeconds),e=Number(b.escalationSeconds);
  return say("Unconfirmed release becomes an exception after ","Une libération non confirmée devient une exception après ")+(Number.isFinite(a)?durationWords(a,lang):"—")+say("; escalated after ","; escalade après ")+(Number.isFinite(e)?durationWords(e,lang):"—");}
 if(kind==="PRODUCT_CONTROL"&&b)return med(key)+" · "+(b.controlled===true?say("controlled","contrôlé"):say("not controlled","non contrôlé"))+" · "+(b.witnessRequired===true?say("witness required","témoin requis"):say("no witness","sans témoin"))+" · "+say("at most ","au plus ")+quantityWords(b.maxDispenseQuantity,b.unit,lang);
 if(kind==="STATISTICS"&&b&&typeof b.hours==="number"){const w=STAT_WORDS[key];return (w?say(w[0],w[1]):key)+" "+b.hours+" "+say(b.hours===1?"hour":"hours",b.hours===1?"heure":"heures");}
 if(kind==="DISPENSING"&&b&&DISPENSING_WORDS[key]){const w=say(DISPENSING_WORDS[key][0],DISPENSING_WORDS[key][1])+": ";
  if(typeof b.required==="boolean")return w+(b.required?say("yes","oui"):say("no","non"));
  if(key==="SECOND_CHECK_SCOPE")return w+(Array.isArray(b.codes)&&b.codes.includes("ALL")?say("every medicine","tous les médicaments"):say("controlled medicines","médicaments contrôlés"));
  if(typeof b.minutes==="number")return w+b.minutes+" "+say(b.minutes===1?"minute":"minutes",b.minutes>1?"minutes":"minute");
  const pick=CHOICES[key]?.find(c=>Array.isArray(b?.codes)&&[...b.codes].sort().join()===c[0].split(",").sort().join());if(pick)return w+say(pick[1],pick[2]);
  return w+codes;}
 const head=kind==="MOVEMENT_REASONS"&&MOVE_WORDS[key]?say(MOVE_WORDS[key][0],MOVE_WORDS[key][1])+": ":kind==="STATISTICS"&&STAT_WORDS[key]?say(STAT_WORDS[key][0],STAT_WORDS[key][1])+": ":"";
 if(codes)return head+codes;
 return key&&key!=="DEFAULT"?stateLabel(key,lang):say("Whole pharmacy","Toute la pharmacie");
}
/** The pharmacy's rules in force and those that wait for a review. */
function SettingsPage(){
 const {lang,say}=useSay();const {toast}=useIo();const drawer=useDrawer();const [tick,setTick]=useState(0);
 const reads=RULE_KINDS.map(([k])=>useRead<Row[]>("config/"+k,tick)); // fixed list: same hooks every render
 const med=useMedicineNames(lang);
 // A technician proposes a rule; deciding on one is the pharmacist’s, so those buttons are not offered (the service refuses them too).
 const technician=useContext(PharmacyTechnician);
 const rows=reads.every(r=>r!==null)?RULE_KINDS.flatMap(([k,en,fr],i)=>(rowsOf(reads[i])??[]).map(r=>({k,group:say(en,fr),rule:ruleWords(k,r,lang,med)+(typeof r.retirementAskedByMe==="boolean"?" · "+say("retiring it was asked, another person decides","retrait demandé, une autre personne décide"):""),st:s(r.status)==="ACTIVE"?"In use":"Waiting for review",id:s(r.configId)||k+s(r.configKey)+s(r.version),configId:s(r.configId),status:s(r.status)}))):null;
 const done=(m:string)=>{drawer.close();toast(m);setTick(n=>n+1);};
 return <><p style={{marginBottom:14}}>{say("The pharmacist proposes the pharmacy rules (second check, witness, reasons); another authorised person approves them.","Le pharmacien propose les règles de pharmacie (second contrôle, témoin, motifs) ; une autre personne autorisée les approuve.")}</p>
  <Bar><B icon={Plus} primary onClick={()=>drawer.open({title:say("Propose a pharmacy rule","Proposer une règle de pharmacie"),body:<SettingsProposeForm done={done}/>})}>{say("Propose a change","Proposer un changement")}</B><Link href="/workforce/clinical/first-day-setup">{say("First-day clinical set-up","Mise en service clinique")}</Link></Bar>
  {rows&&rows.length>0&&reads.includes("failed")&&<Note tone="warn" icon={AlertTriangle}>{say("Some rules could not be read, so this list is not complete. Trying again…","Certaines règles n’ont pas pu être lues : cette liste est incomplète. Nouvel essai en cours…")}</Note>}
  <List rows={rows&&!rows.length&&reads.includes("failed")?"failed":rows} per={10} keyOf={r=>r.id} label={say("Settings","Réglages")} search={r=>r.group+" "+r.rule} chips={[{key:"In use",text:say("In use","En service")},{key:"Waiting for review",text:say("Waiting for review","En attente de revue")}]} chipOf={r=>r.st} empty={rows&&!rows.length?say("No pharmacy rule is in use yet. Start with First-day clinical set-up above: it proposes the usual lists.","Aucune règle de pharmacie n’est encore en vigueur. Commencez par Mise en service clinique ci-dessus : les listes usuelles y sont proposées."):say("Nothing matches.","Rien ne correspond.")}
   cols={[{head:say("Group","Groupe"),cell:r=>r.group,sort:r=>r.group},{head:say("Rule","Règle"),cell:r=>r.rule},{head:say("State","État"),cell:r=><Tag tone={r.st} text={word(lang,r.st)}/>,sort:r=>r.st},{head:"",cell:r=>r.configId&&!technician?<B icon={r.status==="PROPOSED"?CheckCheck:Archive} onClick={()=>drawer.open({title:r.group,body:<ConfigReviewForm r={{configId:r.configId,status:r.status,rule:r.rule}} done={done}/>})}>{r.status==="PROPOSED"?say("Review","Examiner"):say("Retire","Retirer")}</B>:null}]}/>
  {drawer.node}</>;
}

// ---------------- Stock requests (the drawing's DEPTSTOCK page) ----------------
const DS_STATUS:[string,string][]=[["All","Tous"],["Draft","Brouillon"],["Submitted","Envoyée"],["Approved","Approuvée"],["Picking","En préparation"],["Issued","Délivrée"],["Part issued","Délivrée en partie"],["Received","Reçue"],["Rejected","Rejetée"],["Cancelled","Annulée"]];
/** Department stock requests to the stock office: the pharmacy's own requests from the stock office service (M22), with New request into that flow. */
export function PharmacyStockRequests(){
 const storesOn=useModuleOn("M22");
 const [lang]=useShellLanguage();const say=(en:string,fr:string)=>lang==="fr"?fr:en;const [tab,setTab]=useState("All");const [q,setQ]=useState("");
 const [rows,setRows]=useState<StockRequestSummary[]|null>(null);const [fail,setFail]=useState("");
 useEffect(()=>{let live=true;void listRequests({scope:"mine"}).then(r=>{if(live)setRows(r);}).catch(e=>{if(live){setRows([]);setFail(failure(e).kind==="notYet"?say("Not available yet","Pas encore disponible"):say("Requests could not be read.","Les demandes n’ont pas pu être lues."));}});return()=>{live=false;};},[lang]);
 const tabKey:string=({All:"All",Draft:"DRAFT",Submitted:"SUBMITTED",Approved:"APPROVED",Picking:"PICKED",Issued:"ISSUED","Part issued":"PART_ISSUED",Received:"RECEIVED",Rejected:"REJECTED",Cancelled:"CANCELLED"} as Record<string,string>)[tab]??tab;
 // The state in words, never the service's code: English and French.
 const statusFr:Record<string,string>={DRAFT:"Brouillon",HEAD_APPROVAL:"Approbation du responsable",SUBMITTED:"Envoyée",APPROVED:"Approuvée",REJECTED:"Rejetée",PICKED:"En préparation",ISSUED:"Délivrée",PART_ISSUED:"Délivrée en partie",RECEIVED:"Reçue",CANCELLED:"Annulée"};
 const statusEn:Record<string,string>={DRAFT:"Draft",HEAD_APPROVAL:"Waiting for the head's approval",SUBMITTED:"Submitted",APPROVED:"Approved",REJECTED:"Rejected",PICKED:"Being picked",ISSUED:"Issued",PART_ISSUED:"Part issued",RECEIVED:"Received",CANCELLED:"Cancelled"};
 const stateWords=(code:string)=>(lang==="fr"?statusFr[code]:statusEn[code])??stateLabel(code,lang);
 // The list carries the number, the state and the date needed (no item and no reason): the search covers exactly these, and says so.
 const shown=(rows??[]).filter(r=>(tabKey==="All"||r.status===tabKey)&&(!q.trim()||(r.requestNo+" "+stateWords(r.status)+" "+r.status+" "+s(r.neededBy).slice(0,10)).toLowerCase().includes(q.trim().toLowerCase())));
 return <Dw5 className={drawnOverrides.host}><div id="ds-root" lang={lang} data-pharmacy-page="stockreq"><div className={css.dsPage}>
  <div className={css.dsHead}><div><h1>{say("Request other items from the store","Demander d’autres articles au magasin")}</h1><p>{say("Pharmacy · requests sent to the stock office","Pharmacie · demandes envoyées au magasin")}</p></div>
   <div className={css.dsActions}>{storesOn&&<a className={`${css.dsB} ${css.p}`} href="/workforce/stock-requests/new"><Plus className={css.dsI} aria-hidden="true"/>{say("New request","Nouvelle demande")}</a>}
    {!!shown.length&&<button type="button" className={css.dsB} aria-haspopup="dialog" onClick={()=>printStockList({title:say("Pharmacy requests to the store","Demandes de la pharmacie au magasin"),lang:lang==="fr"?"fr":"en",
     cols:[say("Request","Demande"),say("Items","Articles"),say("State","État"),say("Needed by","Requis pour le")],rows:shown.map(r=>[<b key="r">{r.requestNo}</b>,r.lineCount,stateWords(r.status),s(r.neededBy)?showDay(r.neededBy):"—"])})}><Printer className={css.dsI} aria-hidden="true"/>{say("Print list","Imprimer la liste")}</button>}</div></div>
  <div className={css.dsTabs} role="group" aria-label={say("Status","État")}>{DS_STATUS.map(([en,fr])=>{const keyMap:Record<string,string>={All:"All",Draft:"DRAFT",Submitted:"SUBMITTED",Approved:"APPROVED",Picking:"PICKED",Issued:"ISSUED","Part issued":"PART_ISSUED",Received:"RECEIVED",Rejected:"REJECTED",Cancelled:"CANCELLED"};const key=keyMap[en]??en;const count=key==="All"?(rows?.length??0):(rows??[]).filter(r=>r.status===key).length;return <button key={en} type="button" className={`${css.dsTab} ${tab===en?css.on:""}`} aria-pressed={tab===en} onClick={()=>setTab(en)}>{say(en,fr)} <b>{rows===null?"—":count}</b></button>;})}</div>
  <input className={`${css.dsIn} ${css.dsSearch}`} value={q} onChange={e=>setQ(e.target.value)} placeholder={say("Search number, state or date needed","Rechercher un numéro, un état ou la date requise")} aria-label={say("Search requests","Rechercher des demandes")}/>
  {fail&&<div className={`${css.dsCard}`} role="alert">{fail}</div>}
  {rows===null?<div className={`${css.dsCard} ${css.dsEmpty}`} role="status">{say("Loading…","Chargement…")}</div>
   :shown.length?<div className={css.dsCard}><table className={"list-rows ds-t "+css.tbl} aria-label={say("Request other items from the store","Demander d’autres articles au magasin")}><thead><tr><th scope="col">{say("Request","Demande")}</th><th scope="col">{say("Items","Articles")}</th><th scope="col">{say("State","État")}</th><th scope="col">{say("Needed by","Requis pour le")}</th></tr></thead><tbody>{shown.map(r=><tr key={r.requestNo}><td data-label={say("Request","Demande")}><Link className={css.blue} href={"/workforce/stock-requests/"+encodeURIComponent(r.requestNo)}>{r.requestNo}</Link></td><td data-label={say("Items","Articles")}>{r.lineCount}</td><td data-label={say("State","État")}>{stateWords(r.status)}</td><td data-label={say("Needed by","Requis pour le")}>{s(r.neededBy).slice(0,10)}</td></tr>)}</tbody></table></div>
   :<div className={`${css.dsCard} ${css.dsEmpty}`} role="status">{say("No stock requests yet. Use New request to ask the stock office for items.","Aucune demande de stock. Utilisez Nouvelle demande pour demander des articles au magasin.")}</div>}
 </div></div></Dw5>;
}
