"use client";
/**
 * Shared workbench of the operations modules (procurement, stores, maintenance, transport, facility settings, documents, notifications). It lists the
 * records of one module, creates them and moves them along the steps of lib/operations-screen-flows.json, through /api/operations/proxy. The
 * operations service decides every step; an answer that does not match what was sent is never shown as success.
 */
import {facilityInputToIso} from "./dashboards/kit";
import {SIGN_IN_AGAIN,stayOpen,useForgetOnNewPerson} from "../lib/ui/forget-on-new-person";
import {useCurrentStaff} from "./app-shell/CurrentStaff";
import {isStill} from "./app-shell/person-now";
import {DetailPanel} from "./ui/DetailPanel";
import {uuidV4} from "../lib/uuid";
import {answerCode,sameCommand} from "../lib/answer-lost";
import {RecordLink} from "./record-detail/RecordDetail";
import {DETAIL_TEXT} from "./record-detail/record-detail-text";
import {recordPath} from "./record-detail/detail-routes.mjs";
import {useFacilityProfile,facilityToday} from "../lib/facility-profile";
import {useUnsavedNavigation} from "./notes/use-unsaved-navigation";
import {RefusalState} from "./app-shell/RefusalState";
import {OutsideShell} from "./app-shell/ShellControls";
import {UnreadList,type ReadFailure} from "./app-shell/ListRead";
import {refusalKind} from "../lib/app-shell/module-status.mjs";
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {ArrowRight,Check,Download,LogIn,LogOut,Plus,RefreshCw,RotateCcw} from "lucide-react";
import {OpsLangProvider,OpsLangSwitch,Tx,codeLabel,columnLabel,useOpsLang,type TFn} from "./OpsLang";
import {lookup,type Key,type Lang} from "../lib/ops-lang/i18n";
import styles from "../app/workforce/operations/operations.module.css";
import screenFlows from "../lib/operations-screen-flows.json";
import {useFacilityLists} from "../lib/settings/use-facility-codes";
import {EvidencePanel,EVIDENCE_MODULES} from "./EvidencePanel";
import {RequiredNote} from "./dashboards/kit/Form";
import {Badge,FacilityDateTimeInput,InFrontDialog,StateMessage,TabList,TabPanel,confirmAccessible} from "./dashboards/kit";
import {useSessionDraft} from "../lib/ui/use-session-draft";
import {ActionButton,useCapabilities} from "./ui/ActionButton";
import {operationsRefusalText} from "../lib/operations/refusals.mjs";
// ===== import slot M21 begin =====
import {ProcurementPanel} from "./ProcurementPanel";
import {ProcurementReportPanel,RequisitionExtPanel,SupplierDocumentsPanel} from "./ProcurementExtPanel";
import {ProcurementCodeDatalists,ProcurementContractsPanel,ProcurementGovernancePanel,QuotationComparisonPanel} from "./ProcurementGovernancePanel";
// ===== import slot M21 end =====
// ===== import slot M22 begin =====
import {StoresControlPanel} from "./StoresControlPanel";
import {ModuleSettingsPanel} from "./settings/ModuleSettingsPanel";
import {STOCK_CLASSES,m22RefusalMessage} from "../lib/stores-stock-class";
// ===== import slot M22 end =====
// ===== import slot M23 begin =====
import {M23DetailScreens,m23PanelActions} from "./maintenance/AssetDetailScreens";
import {useAutoRefresh} from "../lib/app-shell/auto-refresh";
// ===== import slot M23 end =====
// ===== import slot M25 begin =====
import {TransportHandoverNote} from "./transport/TransportHandoverNote";
// ===== import slot M25 end =====

type Item={id:string;cell:string;facility:string;module:string;recordType:string;status:string;version:number;
 createdBy:string;lastActor:string;fields:Record<string,string|number>};
type Step={from:string;action:string;to:string;permission:string;makerChecker:boolean;evidence:string};
type Module={id:string;name:string;recordTypes:string[];allowedFields:string[];steps:Step[]};
type Balance={lot:string;bin:string;onHand:number;reserved:number;held:number;available:number;version:number};
type DomainDetails={module:string;itemId:string;aggregateVersion:number;rows:Record<string,string|number|null>[]};
type Field={key:string;label:string;kind?:"number"|"datetime"|"email"|"text";required?:boolean};
const D=(key:string,label:string,kind:Field["kind"]="text",required=false):Field=>({key,label,kind,required});
const SHAPES:Record<string,{recordTypes:string[];fields:Field[]}>={
 M21:{recordTypes:["REQUISITION","SUPPLIER"],fields:[
  D("title","Requisition / supplier name","text",true),D("supplierRef","Qualified supplier ID"),D("costCentre","Cost centre"),D("urgencyCode","Urgency code"),D("departmentCode","Department code"),D("deliveryNeedCode","Delivery need code"),D("paymentTermsCode","Payment terms code"),
  D("amountMinor","Amount (minor currency units)","number"),D("currency","Currency (ISO code)"),
  D("purchaseRef","Purchase order reference"),D("receiptRef","Goods receipt reference"),
  D("invoiceRef","Invoice reference"),D("registrationRef","Supplier registration"),
  D("taxRef","Tax identification"),D("qualificationRef","Qualification certificate"),
  D("phone","Contact phone"),D("email","Supplier email","email"),D("address","Supplier address"),D("description","Details")]},
 M22:{recordTypes:["STOCK_ITEM","STOCK_REQUEST"],fields:[
  D("title","Item or request title","text",true),D("stockClass","Stock class / Classe de stock"),D("sku","SKU"),D("lot","Lot/batch code"),
  D("bin","Storage bin"),D("unit","Stock unit"),D("quantity","Requested quantity","number"),
  D("receiptRef","Verified goods receipt"),D("issueRef","Stock issue reference"),D("warehouseRef","Warehouse reference"),
  D("requestedByRef","Requester reference"),D("adjustmentReason","Count adjustment reason"),D("description","Details")]},
 M23:{recordTypes:["ASSET","WORK_ORDER","FACILITY_REQUEST"],fields:[
  D("title","Asset / work order","text",true),D("serial","Serial number"),D("manufacturer","Manufacturer"),
  D("model","Equipment model"),D("severity","Work order severity (LOW, MEDIUM, HIGH, CRITICAL)"),D("supplierName","Supplier"),D("installedOn","Installation date (YYYY-MM-DD)"),D("warrantyExpiresOn","Warranty expiry (YYYY-MM-DD)"),D("serviceRef","Service identifier"),D("locationRef","Facility location"),
  D("safetyClass","Biomedical safety class"),D("assetRef","Asset ID"),D("technicianRef","Assigned technician (workforce member ID on shift)"),
  D("workOrderRef","Work order reference"),D("inspectionRef","Independent inspection"),D("conditionCode","Condition"),
  D("dueAt","Maintenance due date","datetime"),D("description","Maintenance notes"),
  D("requestCategory","Kind of problem"),
  D("disposalRef","Disposal evidence reference"),D("disposalMethod","Disposal method")]},
 M25:{recordTypes:["TRIP","VEHICLE"],fields:[
  D("title","Transport request / vehicle","text",true),D("vehicleRef","Qualified vehicle ID"),
  D("driverRef","Driver identifier"),D("originRef","Origin facility/location"),
  D("destinationRef","Destination facility/location"),D("requestPriority","Dispatch priority"),
  D("handoverRef","Approved handover reference"),D("plate","Vehicle registration"),
  D("inspectionRef","Vehicle safety certificate"),D("vehicleType","Ambulance / transport type"),
  D("transferKind","PATIENT or NON_PATIENT (set at assignment; undeclared = PATIENT)"),D("consentRef","Patient transfer consent proof reference"),
  D("receivingFacilityRef","Receiving facility acceptance proof reference"),
  D("requesterRef","Requester reference"),D("neededAt","Time needed","datetime"),D("crewRef","Crew reference"),D("routeRef","Route reference"),D("equipmentCheckRef","Equipment check reference"),D("departedAt","Departure time","datetime"),D("arrivedAt","Arrival time","datetime"),D("receiverRef","Receiver reference"),D("delayReason","Delay reason"),D("cancellationReason","Cancellation reason"),D("vehicleOverrideReason","Emergency: why it leaves anyway"),
  D("capacity","Passenger capacity","number"),D("description","Route notes")]},
 M29:{recordTypes:["CONFIGURATION","SERVICE"],fields:[
  D("title","Department / service","text",true),D("locationRef","Place"),
  D("departmentRef","Department"),D("serviceCode","Service code"),
  D("schemaVersion","Version of these settings"),D("changeImpact","What this change means for the hospital"),
  D("parentRef","Part of"),D("effectiveAt","Effective date","datetime"),
  D("retiredReason","Retirement reason"),D("description","Change notes")]},
 M31:{recordTypes:["TEMPLATE","DOCUMENT"],fields:[
  D("title","Template / document title","text",true),D("templateRef","Approved template ID"),
  D("schemaVersion","Template schema version"),D("documentRef","Document reference"),
  D("contentDigest","SHA-256 content digest"),D("storageRef","Immutable object-storage reference"),
  D("signatureRef","Independently verified signature reference"),D("previousRef","Previous signed version"),
  D("retentionCode","Legal retention class"),D("language","Document language"),
  D("renderVersion","Renderer version"),D("fieldSchemaDigest","SHA-256 field schema digest"),D("amendmentReason","Amendment reason"),D("description","Description")]},
 M37:{recordTypes:["MESSAGE","ROUTE"],fields:[
  D("title","Notification / route title","text",true),D("recipientRef","Authorized recipient reference"),
  D("templateRef","Approved message template"),D("channel","internal / email / sms / push"),
  D("deliveryRef","Verified delivery receipt"),D("dueAt","Delivery deadline","datetime"),
  D("severity","Escalation severity"),D("retryPolicy","Bounded retry policy"),
  D("escalationRef","Escalation route"),D("routingRef","Route identifier"),D("description","Nonclinical message description")]}
};
/** Closed lists the service enforces or documents; the stored value is the code. */
const CHOICES:Record<string,string[]>={
 "M23.severity":["LOW","MEDIUM","HIGH","CRITICAL"],"M23.safetyClass":["LOW","MEDIUM","HIGH","CRITICAL"],
 "M25.transferKind":["PATIENT","NON_PATIENT"],"M31.language":["en","fr"],"M37.channel":["internal","email","sms","push"]
};
/** Fields chosen from a list of the control panel, with the hospital's words. While a list cannot be read the field stays free, and the service checks it. */
const HOSPITAL_LISTS:Record<string,string>={"M23.requestCategory":"facility_categories","M23.disposalMethod":"disposal_methods"};
/** Fields that hold the identifier of another record of the same module: chosen by its title from the loaded records. */
const RECORD_REFS:Record<string,string>={
 "M21.supplierRef":"SUPPLIER","M23.assetRef":"ASSET","M23.workOrderRef":"WORK_ORDER","M25.vehicleRef":"VEHICLE","M31.templateRef":"TEMPLATE"
};
const endpoint="/api/operations/proxy/";
const RESP_INVALID="Response unavailable or invalid.";
const ITEM_UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
/** True only when the answer is the record that was sent: same module, type and values, and the same hospital when it is known. */
function confirmedCreatedItem(value:unknown,moduleId:string,recordType:string,submitted:Record<string,string|number>,scope?:{cell:string;facility:string}):value is Item{
 if(!value||typeof value!=="object"||Array.isArray(value))return false;
 const item=value as Item;
 if(![item.id,item.cell,item.facility,item.createdBy,item.lastActor].every(id=>typeof id==="string"&&ITEM_UUID.test(id))||item.module!==moduleId||item.recordType!==recordType||!Number.isSafeInteger(item.version)||item.version!==1||typeof item.status!=="string"||!item.status.match(/^[A-Z][A-Z0-9_]{0,63}$/))return false;
 if(scope&&(item.cell.toLowerCase()!==scope.cell.toLowerCase()||item.facility.toLowerCase()!==scope.facility.toLowerCase()))return false;
 if(!item.fields||typeof item.fields!=="object"||Array.isArray(item.fields)||!Object.values(item.fields).every(v=>typeof v==="string"||typeof v==="number"&&Number.isFinite(v)))return false;
 return Object.entries(submitted).every(([key,v])=>item.fields[key]===v);
}

type TransitionBody = {
 action:string;
 expectedVersion:number;
 fields:Record<string,string|number>;
 commandId:string;
};
type MovementBody = {
 movement:string;
 lot:string;
 bin:string;
 quantity:number;
 referenceCode:string;
 expectedVersion:number;
 commandId:string;
};
type RecordAttempt = {
 kind:"transition"|"stock";
 key:string;
 before:Item;
 fingerprint:string;
 body:TransitionBody|MovementBody;
 toStatus:string;
 uncertain:boolean;
};
/** One record at one version. A step started on an older version is another key and is not repeated on the newer one. */
function recordKey(item:Item){
 return item.cell+"/"+item.facility+"/"+item.module+"/"+item.id+"/"+item.version;
}
/**
 * True only when the answer is the same record one version later, in the expected status, with exactly the changed fields. Otherwise the step counts
 * as not confirmed.
 */
function confirmedItem(value:unknown,before:Item,status:string,patch:Record<string,string|number>):value is Item{
 if(!value||typeof value!=="object"||Array.isArray(value))return false;
 const item=value as Item;
 if(item.id!==before.id||item.module!==before.module||item.cell!==before.cell||
  item.facility!==before.facility||item.recordType!==before.recordType||
  item.createdBy!==before.createdBy||!ITEM_UUID.test(item.lastActor)||
  !Number.isSafeInteger(item.version)||item.version!==before.version+1||item.status!==status)return false;
 if(!item.fields||typeof item.fields!=="object"||Array.isArray(item.fields))return false;
 const expected={...before.fields,...patch};
 return Object.keys(item.fields).length===Object.keys(expected).length&&
  Object.entries(expected).every(([key,value])=>item.fields[key]===value);
}
function sameRecord(left:Item,right:Item){
 return left.cell===right.cell&&left.facility===right.facility&&left.module===right.module&&left.id===right.id;
}
/** True when a re-read record is the same one and not older than the version already on screen. */
function confirmedRead(value:unknown,before:Item):value is Item{
 if(!value||typeof value!=="object"||Array.isArray(value))return false;
 const item=value as Item;
 return sameRecord(item,before)&&item.recordType===before.recordType&&item.createdBy===before.createdBy&&
  typeof item.lastActor==="string"&&ITEM_UUID.test(item.lastActor)&&
  Number.isSafeInteger(item.version)&&item.version>=before.version&&
  typeof item.status==="string"&&/^[A-Z][A-Z0-9_]{0,63}$/.test(item.status)&&
  !!item.fields&&typeof item.fields==="object"&&!Array.isArray(item.fields)&&
  Object.values(item.fields).every(value=>typeof value==="string"||typeof value==="boolean"||typeof value==="number"&&Number.isFinite(value));
}
/** True when a stock balance adds up: available is on hand less reserved and held, and nothing is below zero. */
function confirmedBalance(value:unknown,lot:string,bin:string):value is Balance{
 if(!value||typeof value!=="object"||Array.isArray(value))return false;
 const balance=value as Balance;
 return balance.lot===lot&&balance.bin===bin&&
  [balance.onHand,balance.reserved,balance.held,balance.available,balance.version].every(Number.isSafeInteger)&&
  balance.onHand>=0&&balance.reserved>=0&&balance.held>=0&&balance.reserved<=balance.onHand-balance.held&&
  balance.available===balance.onHand-balance.reserved-balance.held&&balance.version>=1;
}

function csrf(){
 if(typeof document==="undefined")return "";
 const pair=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return pair?decodeURIComponent(pair.split("=").slice(1).join("=")):"";
}
/** One call to the operations proxy. A refusal is thrown as an error whose message is the service's code and whose status is the HTTP status. */
async function call<T>(path:string,init?:{method?:"POST";body?:unknown}):Promise<T>{
 // A save whose answer was lost may be saved: it gets a code of its own, and the next press sends the first command again (lib/answer-lost.ts).
 const method=init?.method||"GET",sent=init?.method?sameCommand("operations",method,path,init.body,""):null;
 const refused=(code:string,status?:number)=>{const told=answerCode("operations",method,path,code);sent?.settle(told);const error=new Error(told) as Error&{status?:number};error.status=status;return error;};
 const asked=fetch(endpoint+path,{
  method:init?.method||"GET",credentials:"same-origin",cache:"no-store",
  headers:{"Accept":"application/json",...(init?.method?{"Content-Type":"application/json",
   "x-synq-ops-csrf":csrf()}: {})},
  ...(init?.method?{body:JSON.stringify(sent?sent.command.body:init.body)}:{})
 });
 const res=sent?await asked.catch(()=>{throw refused("operations_unavailable");}):await asked;
 let value:unknown;
 try{value=await res.json();}catch{throw sent?refused("operations_unavailable"):new Error(RESP_INVALID);}
 if(!res.ok)throw refused(value&&typeof value==="object"&&"error" in value?
  String((value as {error:unknown}).error):"operations_unavailable",res.status);
 sent?.settle(null);return value as T;
}
/**
 * The typed form as values for the service: whole numbers, times read in the hospital's time zone, empty fields left out. A value that cannot be read
 * stops the form with the field's name.
 */
function readForm(values:Record<string,string>,fields:Field[],t:TFn){
 const typed:Record<string,string|number>={};
 for(const {key,kind} of fields){
  const value=(values[key]||"").trim();
  if(!value)continue;
  if(kind==="number"){
   const num=Number(value);
   if(!Number.isSafeInteger(num)||num<0)throw Error(t("wb.invalidAmount",{field:key}));
   typed[key]=num;
  }else if(kind==="datetime"){
   const date=new Date(facilityInputToIso(value));
   if(Number.isNaN(date.getTime()))throw Error(t("wb.invalidDate",{field:key}));
   typed[key]=date.toISOString();
  }else typed[key]=value;
 }
 return typed;
}
/** What the service needs before an M29 draft can be reviewed and published. */
function m29Missing(recordType:string,v:Record<string,string|number>,lang:Lang){
 const fr=lang==="fr";
 if(!v.changeImpact)return fr?"saisissez le résumé d’impact révisé":"enter the reviewed impact summary";
 if(recordType==="SERVICE")return v.serviceCode?"":fr?"saisissez le code du catalogue des services":"enter the service catalogue code";
 if(!v.schemaVersion)return fr?"saisissez la version du schéma de configuration":"enter the configuration schema version";
 return v.locationRef||v.serviceCode?"":fr?"saisissez un identifiant de lieu ou un code de service":"enter a location identifier or a service catalogue code";
}
function friendly(error:unknown,t:TFn,lang:Lang){
 if(error instanceof Error)return error.message===RESP_INVALID?t("common.responseInvalid"):(m22RefusalMessage(error.message,lang)||operationsRefusalText(error.message,lang));
 return t("common.requestFailed");
}
type Props={moduleId:string;screenId:string;name:string;nameFr:string;action:string;inputGroups:string;children?:ReactNode};
/**
 * One operations screen. After a create without an answer, the same record is sent again with its first command id; a different one is refused until
 * that is settled, so a lost reply cannot create two records.
 */
export function OperationsWorkbench({moduleId,screenId,name,nameFr,children}:Props){
 useFacilityProfile();
 const definition=SHAPES[moduleId];
 const flow=screenFlows.flows[screenId as keyof typeof screenFlows.flows];
 const allowedTypes:string[]=flow.recordTypes;
 const allowedActions:Set<string>=new Set(flow.actions);
 const allowedMovements:string[]=flow.movements;
 const displayedFields=new Set<string>(flow.fields);
 const canCreate=new Set(["M21-S01","M21-S02","M21-S06","M22-S01","M22-S02","M22-S03",
  "M23-S01","M23-S03","M25-S01","M25-S02","M29-S02","M31-S02","M31-S04",
  "M37-S01","M37-S03"]).has(screenId);
 const {lang,change:changeLang}=useOpsLang();
 const t:TFn=(k,vars)=>lookup(lang,k,vars).text;
 const hospitalLists=useFacilityLists(moduleId==="M23"?"/api/operations/proxy/M23/facility-settings":null,lang);
 const fieldLabel=(f:Field)=>t(("wbf."+moduleId+"."+f.key) as Key);
 const [moduleSpec,setSpec]=useState<Module|null>(null);
 const [items,setItems]=useState<Item[]>([]);
 const [selection,setSelected]=useState<Item|null>(null);
 const selected=selection?.module===moduleId?selection:null;
 const [balances,setBalances]=useState<Balance[]>([]),[balancesRead,setBalancesRead]=useState<ReadFailure|"ready"|null>(null);
 const [detailsFailure,setDetailsFailure]=useState<ReadFailure|null>(null);
 const [details,setDetails]=useState<DomainDetails|null>(null);
 const [recordType,setRecordType]=useState(allowedTypes[0]);
 const [newValues,setNewValues]=useState<Record<string,string>>({});
 const [changeValues,setChangeValues]=useState<Record<string,string>>({});
 const [movement,setMovement]=useState(allowedMovements[0]||"RECEIVE");
 const [stockValues,setStockValues]=useState<Record<string,string>>({});
 const [recordQuery,setRecordQuery]=useState("");
 const [statusFilter,setStatusFilter]=useState("ALL");
 const [busy,setBusy]=useState(false);
 const commandPending=useRef(false);
 const currentItem=useRef<Item|null>(null);
 const currentModule=useRef(moduleId);currentModule.current=moduleId;
 const readEpoch=useRef(0);
 const reviewFocus=useRef<string|null>(null);
 const mounted=useRef(true);
 const sessionBoundary=useRef(csrf());
 const staffNow=useRef<string|null>(null);const staffId=useCurrentStaff();staffNow.current=staffId;
 const takingUp=useRef(false);
 const draftScope=useRef<string|null>(null);
 const drafts=useRef({change:{} as Record<string,string>,stock:{} as Record<string,string>});
 const attempts=useRef(new Map<string,RecordAttempt>());
 const earlierDrafts=useRef(new Map<string,{item:Item;change:Record<string,string>;stock:Record<string,string>}>());
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 function clearPrivateDrafts(){
  readEpoch.current++;reviewFocus.current=null;
  attempts.current.clear();earlierDrafts.current.clear();createAttempt.current=null;
  draftScope.current=null;drafts.current={change:{},stock:{}};currentItem.current=null;
  setSelected(null);setChangeValues({});setStockValues({});setNewValues({});setDetails(null);setBalances([]);
  // The create form in front closes with the drafts: it must not open by itself for the next person or on the next screen.
  setCreating(false);
 }
 function sameSession(){
  if(sessionBoundary.current===csrf())return true;
  // Another sign-in than the one this page works with, or none: nothing is sent and nothing typed is lost until the server has said who it is.
  signInEnded();void takeUpAgain();return false;
 }
 /** What was typed and the command ids stay on the page; the same person signs in again and presses the same button. */
 function signInEnded(){setState(stayOpen("authorized","signin"));setNotice(SIGN_IN_AGAIN[lang]);}
 function forgetPerson(){sessionBoundary.current=csrf();clearPrivateDrafts();setItems([]);setState("signin");}
 async function takeUpAgain(){
  if(takingUp.current)return;takingUp.current=true;
  try{
   const now=csrf(),who=await isStill(staffNow.current);
   if(!mounted.current||csrf()!==now)return;
   if(who==="other")forgetPerson();
   else if(who==="same"){sessionBoundary.current=now;setNotice(shown=>shown===SIGN_IN_AGAIN.en||shown===SIGN_IN_AGAIN.fr?"":shown);void refresh().catch(()=>{});}
  }finally{takingUp.current=false;}
 }
 useForgetOnNewPerson(()=>{forgetPerson();clearCreateDraft();});
 useEffect(()=>{
  clearPrivateDrafts();sessionBoundary.current=csrf();setRecordQuery("");setStatusFilter("ALL");
 },[moduleId,screenId]);
 const restoreCreateDraft=useCallback((draft:Record<string,string>)=>setNewValues(draft),[]);
 const {restored:draftRestored,clearDraft:clearCreateDraft}=useSessionDraft({
  owner:staffId,
  scope:`ops.${moduleId}.${screenId}`,
  values:newValues,
  onRestore:restoreCreateDraft
 });
 useEffect(()=>{
  const check=()=>{sameSession();};
  window.addEventListener("focus",check);
  document.addEventListener("visibilitychange",check);
  return()=>{window.removeEventListener("focus",check);document.removeEventListener("visibilitychange",check);};
 },[]);
 const unresolvedAttempt=(item:Item)=>[...attempts.current.values()].find(attempt=>attempt.uncertain&&sameRecord(attempt.before,item));
 const dirtyRecord=()=>[...Object.values(drafts.current.change),...Object.values(drafts.current.stock)].some(value=>value.trim());
 const bindItem=(item:Item|null,discard=false)=>{
  const nextKey=item?recordKey(item):null;
  if(draftScope.current!==nextKey){
   if(!discard&&(dirtyRecord()||!!currentItem.current&&!!unresolvedAttempt(currentItem.current)))return false;
   drafts.current={change:{},stock:{}};
   setChangeValues({});setStockValues({});
   draftScope.current=nextKey;
   setDetails(null);setBalances([]);
  }
  currentItem.current=item;setSelected(item);
  return true;
 };
 const createAttempt=useRef<{moduleId:string;uncertain:boolean;fingerprint:string;body:{recordType:string;fields:Record<string,string|number>;commandId:string};scope?:{cell:string;facility:string}}|null>(null);
 useUnsavedNavigation({dirty:
  Object.values(newValues).some(value=>value.trim())||dirtyRecord()||
  !!createAttempt.current?.uncertain||[...attempts.current.values()].some(attempt=>attempt.uncertain)||
  earlierDrafts.current.size>0,pending:commandPending,lang});
 const [state,setState]=useState<"loading"|"authorized"|"signin"|"unavailable">("loading");
 const [notice,setNotice]=useState("");
 const [refusal,setRefusal]=useState<{status?:number;code?:string}>({});
 const moduleRoute=moduleId+"/items";
 const refresh=useCallback(async()=>{
  if(!sameSession())return;
  const epoch=++readEpoch.current,boundary=csrf();
  let catalog:Module[],records:Item[];
  try{[catalog,records]=await Promise.all([
   call<Module[]>("catalog"),call<Item[]>(moduleRoute+"?limit=50")
  ]);}catch(error){
   if(!sameSession()||epoch!==readEpoch.current||boundary!==csrf()||currentModule.current!==moduleId)return;
   throw error;
  }
  if(!sameSession()||epoch!==readEpoch.current||boundary!==csrf()||currentModule.current!==moduleId)return;
  setSpec(catalog.find(m=>m.id===moduleId)||null);setItems(records);setState("authorized");
  const previous=currentItem.current;
  if(previous&&previous.module===moduleId){
   const next=records.find(item=>item.id===previous.id);
   if(next&&next.version>=previous.version&&!bindItem(next))setNotice(t("wb.recordRevision"));
  }
 },[moduleId,moduleRoute,lang]);
 // Audit SY-11: the list refreshes every 30 s while the page is visible and online, but never while a record or the new-record
 // form has unsaved typing or a command is waiting for its answer. A changed open record is handled by refresh() as before.
 useAutoRefresh(()=>{
  if(commandPending.current||dirtyRecord()||Object.values(newValues).some(value=>value.trim()))return;
  return refresh().catch(()=>undefined);
 },state==="authorized");
 useEffect(()=>{
  let current=true;
  const epoch=++readEpoch.current,boundary=csrf();
  Promise.all([call<Module[]>("catalog"),call<Item[]>(moduleRoute+"?limit=50")])
   .then(([catalog,records])=>{
    if(!current||!sameSession()||epoch!==readEpoch.current||boundary!==csrf())return;
    setSpec(catalog.find(m=>m.id===moduleId)||null);setItems(records);setState("authorized");
   })
   .catch(error=>{
    if(!current||!sameSession()||epoch!==readEpoch.current||boundary!==csrf())return;
    setState((error as {status?:number}).status===401?stayOpen("authorized","signin"):"unavailable");
    setRefusal({status:(error as {status?:number}).status,code:(error as Error).message});
    setNotice(friendly(error,t,lang));
   });
  return()=>{current=false;};
 },[moduleId,moduleRoute]);
 const selectedAttempt=selected?unresolvedAttempt(selected):undefined;
 useEffect(()=>{
  if(!selected||state!=="authorized"||reviewFocus.current!==recordKey(selected))return;
  reviewFocus.current=null;
  if(sameSession())document.getElementById("record-detail-heading")?.focus();
 },[selected,state]);
 const actions=useMemo(()=>moduleSpec?.steps.filter(x=>
  x.from===selected?.status&&allowedActions.has(x.action))||[],
  [moduleSpec,selected?.status,allowedActions]);
 const fields=definition.fields.filter(f=>displayedFields.has(f.key));
 // The actions this person's role allows, asked once per screen: a button the role cannot use is disabled with that reason before any click.
 const MOVEMENT_PERMISSION:Record<string,string>={RECEIVE:"m22:receive",RESERVE:"m22:reserve",ISSUE:"m22:issue",RELEASE:"m22:release",RETURN:"m22:return"};
 const createPermission=moduleId.toLowerCase()+":create";
 /** The create form opens in front of the list, from the "Create a record" button of the page head (never beside or under the list). */
 const [creating,setCreating]=useState(false);
 const caps=useCapabilities("operations",[createPermission,...(moduleSpec?.steps??[]).filter(x=>allowedActions.has(x.action)).map(x=>x.permission),
  ...(moduleId==="M22"?allowedMovements.map(m=>MOVEMENT_PERMISSION[m]):[])]);
 const viewItems=useMemo(()=>items.filter(item=>allowedTypes.includes(item.recordType)),[items,allowedTypes]);
 const statusBuckets=useMemo(()=>{
  const counts=new Map<string,number>();
  for(const item of viewItems)counts.set(item.status,(counts.get(item.status)??0)+1);
  return [...counts.entries()].sort((a,b)=>b[1]-a[1]);
 },[viewItems]);
 const filteredViewItems=useMemo(()=>{
  const q=recordQuery.trim().toLowerCase();
  return viewItems.filter(item=>{
   if(statusFilter!=="ALL"&&item.status!==statusFilter)return false;
   if(!q)return true;
   return item.recordType.toLowerCase().includes(q)
    ||item.status.toLowerCase().includes(q)
    ||item.id.toLowerCase().includes(q)
    ||Object.values(item.fields).some(v=>String(v).toLowerCase().includes(q));
  });
 },[viewItems,statusFilter,recordQuery]);
 const exportRecordsCsv=()=>{
  if(typeof window==="undefined"||filteredViewItems.length===0)return;
  const cell=(v:unknown)=>`"${String(v??"").replaceAll('"','""')}"`;
  const header=["ID","Module","Type","Title","Status","Version"].map(cell).join(",");
  const rows=filteredViewItems.map(item=>[item.id,item.module,item.recordType,item.fields.title||item.recordType,item.status,item.version].map(cell).join(","));
  const blob=new Blob(["\uFEFF"+[header,...rows].join("\r\n")],{type:"text/csv;charset=utf-8"});
  const url=URL.createObjectURL(blob);
  const a=document.createElement("a");
  a.href=url;
  a.download=`${screenId.toLowerCase()}-records-${facilityToday()}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
 };
 const fieldsForScreen=fields;
 const setField=(key:string,value:string,change=false)=>{
  if(commandPending.current)return;
  if(!change){setNewValues(old=>({...old,[key]:value}));return;}
  const item=currentItem.current;
  if(!item||item.module!==moduleId||draftScope.current!==recordKey(item)||unresolvedAttempt(item))return;
  drafts.current.change={...drafts.current.change,[key]:value};
  setChangeValues(drafts.current.change);
 };
 const signOut=async()=>{
  if(commandPending.current)return;
  readEpoch.current++;commandPending.current=true;setBusy(true);setNotice("");
  try{
   await call("catalog");
   const response=await fetch("/api/operations/auth/logout",{method:"POST",
    credentials:"same-origin",headers:{"x-synq-ops-csrf":csrf()}});
   if(!response.ok)throw Error("logout_failed");
   clearPrivateDrafts();clearCreateDraft();setItems([]);setState("signin");setNotice(t("wb.signedOut"));
  }catch(error){setNotice(t("wb.notCompleted",{detail:friendly(error,t,lang)}));}
  finally{commandPending.current=false;setBusy(false);}
 };
 const createRecord=async(retryOriginal=false)=>{
  if(commandPending.current||!sameSession())return;
  let parsed:Record<string,string|number>|null=null;
  try{parsed=readForm(newValues,fields,t);}catch(error){if(!retryOriginal){setNotice(t("wb.notCompleted",{detail:friendly(error,t,lang)}));return;}}
  // A draft cannot be edited later, so refuse one that review or publication would reject for ever.
  const missing=moduleId==="M29"&&parsed&&!createAttempt.current?m29Missing(recordType,parsed,lang):"";
  if(missing){setNotice(t("wb.notCompleted",{detail:missing}));return;}
  const fingerprint=parsed?JSON.stringify({moduleId,recordType,fields:parsed}):null;
  if(!retryOriginal&&createAttempt.current&&createAttempt.current.fingerprint!==fingerprint){setNotice(t("wb.createRetryOriginal",{retry:t("wb.retrySubmittedCreate")}));return;}
  if(!createAttempt.current&&parsed){const known=items.find(item=>ITEM_UUID.test(item.cell)&&ITEM_UUID.test(item.facility));createAttempt.current={moduleId,uncertain:false,fingerprint:fingerprint!,body:{recordType,fields:parsed,commandId:uuidV4()},...(known?{scope:{cell:known.cell,facility:known.facility}}:{})};}
  const attempt=createAttempt.current;if(!attempt||attempt.moduleId!==moduleId)return;
  const submittedBoundary=csrf();
  const currentCreate=()=>{
   const validSession=sameSession();
   return validSession&&mounted.current&&currentModule.current===moduleId&&
    submittedBoundary===csrf()&&createAttempt.current===attempt;
  };
  const clearsCurrentDraft=attempt.fingerprint===fingerprint;
  readEpoch.current++;commandPending.current=true;setBusy(true);setNotice("");
  try{
   const created=await call<unknown>(moduleRoute,{method:"POST",body:attempt.body});
   if(!currentCreate())return;
   if(!confirmedCreatedItem(created,moduleId,attempt.body.recordType,attempt.body.fields,attempt.scope))throw Error(RESP_INVALID);
   // Keep unsent record-bound drafts with their existing selected record.
   const keepCurrent=selected&&(!!unresolvedAttempt(selected)||Object.values(changeValues).some(value=>value.trim())||Object.values(stockValues).some(value=>value.trim()));
   if(!keepCurrent)bindItem(created,true);
   if(clearsCurrentDraft){setNewValues({});clearCreateDraft();}createAttempt.current=null;
   setCreating(false);setNotice(t("wb.created"));
   try{await refresh();}catch(error){
    if((error as {status?:number}).status===401){signInEnded();}
    setNotice(t("wb.createdRefreshUnavailable",{detail:friendly(error,t,lang)}));
   }
  }catch(error){
   if(!currentCreate())return;
   const status=(error as {status?:number})?.status;
   if(status===401){if(!attempt.uncertain)createAttempt.current=null;signInEnded();return;}
   if(!attempt.uncertain&&(status===400||status===422)){createAttempt.current=null;setNotice(t("wb.notCompleted",{detail:friendly(error,t,lang)}));}
   else{attempt.uncertain=true;setNotice(t("wb.createUnconfirmed",{detail:friendly(error,t,lang),create:t("wb.createRecord"),retry:t("wb.retrySubmittedCreate")}));}
  }
  finally{commandPending.current=false;setBusy(false);}
 };
 function open(item:Item|null){
  if(commandPending.current||!sameSession())return;
  if(item&&currentItem.current&&recordKey(currentItem.current)===recordKey(item))return;
  if(dirtyRecord()||!!currentItem.current&&!!unresolvedAttempt(currentItem.current)){
   void confirmAccessible(t("wb.recordDiscard"),lang).then(ok=>{if(ok&&!commandPending.current&&sameSession())bindItem(item,true);});
   return;
  }
  bindItem(item,true);
 }
 function stockField(key:string,value:string){
  const item=currentItem.current;
  if(commandPending.current||!item||item.module!==moduleId||draftScope.current!==recordKey(item)||unresolvedAttempt(item))return;
  drafts.current.stock={...drafts.current.stock,[key]:value};
  setStockValues(drafts.current.stock);
 }
 function currentAttempt(attempt:RecordAttempt){
  const item=currentItem.current;
  return sameSession()&&mounted.current&&currentModule.current===attempt.before.module&&!!item&&
   sameRecord(item,attempt.before)&&item.version>=attempt.before.version&&draftScope.current===recordKey(item);
 }
 function hideDeniedRecord(before:Item){
  readEpoch.current++;
  setItems(rows=>rows.filter(item=>!sameRecord(item,before)));
  if(currentItem.current&&sameRecord(currentItem.current,before))bindItem(null,true);
 }
 async function restorePending(attempt:RecordAttempt){
  if(commandPending.current||!sameSession()||!attempt.uncertain)return;
  if(dirtyRecord()&&!(await confirmAccessible(t("wb.recordDiscard"),lang)))return;
  const boundary=csrf(),module=moduleId;
  reviewFocus.current=null;readEpoch.current++;commandPending.current=true;setBusy(true);setNotice("");
  try{
   const value=await call<unknown>(attempt.before.module+"/items/"+attempt.before.id);
   if(!sameSession()||!mounted.current||boundary!==csrf()||currentModule.current!==module||attempts.current.get(attempt.key)!==attempt)return;
   if(!confirmedRead(value,attempt.before)){
    hideDeniedRecord(attempt.before);
    throw Error(RESP_INVALID);
   }
   reviewFocus.current=recordKey(value);bindItem(value,true);
  }catch(error){
   if(!sameSession()||!mounted.current||boundary!==csrf()||currentModule.current!==module||attempts.current.get(attempt.key)!==attempt)return;
   const status=(error as {status?:number}).status;
   if(status===401){signInEnded();}
   else if(status===403||status===404)hideDeniedRecord(attempt.before);
   setNotice(t("wb.notCompleted",{detail:friendly(error,t,lang)}));
  }finally{commandPending.current=false;if(mounted.current)setBusy(false);}
 }
 async function runRecordAttempt(attempt:RecordAttempt){
  if(commandPending.current||!currentAttempt(attempt))return;
  readEpoch.current++;commandPending.current=true;setBusy(true);setNotice("");
  const itemPath=attempt.before.module+"/items/"+attempt.before.id;
  let readingReplay=false;
  try{
   if(attempt.uncertain){
    readingReplay=true;
    const current=await call<unknown>(itemPath);
    if(!currentAttempt(attempt))throw Error(RESP_INVALID);
    if(!confirmedRead(current,attempt.before)){hideDeniedRecord(attempt.before);throw Error(RESP_INVALID);}
    readingReplay=false;
   }
   const result=await call<unknown>(itemPath+(attempt.kind==="transition"?"/transitions":"/movements"),{
    method:"POST",body:attempt.body
   });
   if(!currentAttempt(attempt))throw Error(RESP_INVALID);
   let acknowledged:Item;
   let stockRows:Balance[]|null=null;
   if(attempt.kind==="transition"){
    const body=attempt.body as TransitionBody;
    if(!confirmedItem(result,attempt.before,attempt.toStatus,body.fields))throw Error(RESP_INVALID);
    acknowledged=result;
   }else{
    const body=attempt.body as MovementBody;
    if(!confirmedBalance(result,body.lot,body.bin))throw Error(RESP_INVALID);
    // Balance receipts do not contain item, movement or command identifiers.
    // Bind them only through existing scoped reads; never compare ledger and aggregate revisions.
    const first=await call<unknown>(itemPath);
    if(!confirmedItem(first,attempt.before,attempt.before.status,{}))throw Error(RESP_INVALID);
    const balancesResult=await call<unknown>(itemPath+"/balances");
    const last=await call<unknown>(itemPath);
    if(!confirmedItem(last,attempt.before,attempt.before.status,{})||!Array.isArray(balancesResult))throw Error(RESP_INVALID);
    const bound=balancesResult.find(value=>confirmedBalance(value,body.lot,body.bin));
    if(!bound||!confirmedBalance(bound,body.lot,body.bin)||
     ["onHand","reserved","held","available","version"].some(key=>bound[key as keyof Balance]!==result[key as keyof Balance]))throw Error(RESP_INVALID);
    if(!balancesResult.every(value=>value&&typeof value==="object"&&
     typeof value.lot==="string"&&typeof value.bin==="string"&&confirmedBalance(value,value.lot,value.bin)))throw Error(RESP_INVALID);
    acknowledged=last;stockRows=balancesResult as Balance[];
   }
   if(!currentAttempt(attempt))throw Error(RESP_INVALID);
   attempts.current.delete(attempt.key);
   // Only the acknowledged form is cleared. Other unsent fields stay visibly bound to their old revision.
   const remaining={
    change:attempt.kind==="transition"?{}:drafts.current.change,
    stock:attempt.kind==="stock"?{}:drafts.current.stock
   };
   if([...Object.values(remaining.change),...Object.values(remaining.stock)].some(value=>value.trim())){
    const draftItem=currentItem.current!;
    earlierDrafts.current.set(recordKey(draftItem),{item:draftItem,...remaining});
   }
   bindItem(acknowledged,true);
   if(stockRows){setBalances(stockRows);setBalancesRead("ready");}
   setNotice(attempt.kind==="transition"?
    t("wb.actionRecorded",{action:codeLabel(t,(attempt.body as TransitionBody).action)}):t("wb.movementRecorded"));
   try{await refresh();}
   catch(error){
    if(mounted.current&&currentModule.current===attempt.before.module){
     if((error as {status?:number}).status===401){signInEnded();}
     setNotice(t("wb.recordRefresh",{detail:friendly(error,t,lang)}));
    }
   }
  }catch(error){
   const status=(error as {status?:number})?.status;
   if(status===401){
    if(!attempt.uncertain)attempts.current.delete(attempt.key);
    signInEnded();return;
   }
   if(readingReplay&&(status===403||status===404))hideDeniedRecord(attempt.before);
   const definitive=!attempt.uncertain&&typeof status==="number"&&status>=400&&status<500&&status!==408;
   if(definitive)attempts.current.delete(attempt.key);
   else attempt.uncertain=true;
   if(mounted.current&&currentModule.current===attempt.before.module&&sameSession())setNotice(definitive?
    t("wb.notCompleted",{detail:friendly(error,t,lang)}):t("wb.recordUnconfirmed",{detail:friendly(error,t,lang)}));
  }finally{
   commandPending.current=false;
   if(mounted.current)setBusy(false);
  }
 }
 function submitRecord(kind:"transition"|"stock",step?:Step){
  if(commandPending.current||!sameSession())return;
  const item=currentItem.current;
  if(!item||item.module!==moduleId||draftScope.current!==recordKey(item)||
   !ITEM_UUID.test(item.id)||!Number.isSafeInteger(item.version)||item.version<1||item.version>=Number.MAX_SAFE_INTEGER)return;
  const latest=items.find(value=>value.id===item.id);
  if(latest&&latest.version!==item.version){setNotice(t("wb.recordRevision"));return;}
  try{
   const key=recordKey(item);
   const unresolved=unresolvedAttempt(item);
   if(unresolved&&unresolved.key!==key){setNotice(t("wb.recordChanged"));return;}
   let body:Omit<TransitionBody,"commandId">|Omit<MovementBody,"commandId">;
   if(kind==="transition"){
    if(!step||step.from!==item.status)return;
    body={action:step.action,expectedVersion:item.version,fields:readForm(drafts.current.change,fieldsForScreen,t)};
   }else{
    const values=drafts.current.stock,quantity=Number(values.quantity);
    if(!allowedMovements.includes(movement)||!Number.isSafeInteger(quantity)||quantity<1||quantity>1_000_000)throw Error(RESP_INVALID);
    body={movement,lot:values.lot,bin:values.bin,quantity,referenceCode:values.referenceCode,expectedVersion:item.version};
   }
   const fingerprint=JSON.stringify({kind,key,body});
   const prior=attempts.current.get(key);
   if(prior&&prior.fingerprint!==fingerprint){setNotice(t("wb.recordChanged"));return;}
   const attempt:RecordAttempt=prior||{
    kind,key,before:{...item,fields:{...item.fields}},fingerprint,
    body:{...body,commandId:uuidV4()},toStatus:step?.to||item.status,uncertain:false
   };
   attempts.current.set(key,attempt);
   void runRecordAttempt(attempt);
  }catch(error){setNotice(t("wb.notCompleted",{detail:friendly(error,t,lang)}));}
 }
 useEffect(()=>{
  if(!selected||state!=="authorized"){
   setDetails(null);setBalances([]);return;
  }
  let current=true;
  const item=selected;
  const path=moduleRoute+"/"+item.id;
  const failed=(error:unknown):ReadFailure=>({status:(error as {status?:number}).status,code:(error as Error).message});
  setDetailsFailure(null);setBalancesRead(null);
  call<DomainDetails>(path+"/details")
   .then(data=>{if(current)setDetails(data);})
   .catch(error=>{if(current){setDetails(null);setDetailsFailure(failed(error));setNotice(t("wb.detailsUnavailable",{detail:friendly(error,t,lang)}));}});
  if(moduleId==="M22"&&item.recordType==="STOCK_ITEM"){
   call<Balance[]>(path+"/balances")
    .then(data=>{if(current){setBalances(data);setBalancesRead("ready");}})
    .catch(error=>{if(current){setBalances([]);setBalancesRead(failed(error));setNotice(t("wb.balancesUnavailable",{detail:friendly(error,t,lang)}));}});
  }
  return ()=>{current=false;};
 },[selected?.id,selected?.version,state,moduleId,moduleRoute]);
 /** A stored identifier is shown as the record's title when it is loaded; an identifier itself is never shown to staff. */
 const readable=(value:unknown):ReactNode=>{
  const text=String(value);
  if(!ITEM_UUID.test(text))return text;
  const known=items.find(item=>item.id===text);
  return known?String(known.fields.title||codeLabel(t,known.recordType)):"—";
 };
 const printField=(field:Field,value:string,handler:(key:string,v:string)=>void,prefix:string)=>{
  const id=prefix+"-"+moduleId+"-"+field.key;
  const locked=busy||prefix==="change"&&!!selected&&!!selectedAttempt;
  const choices=CHOICES[moduleId+"."+field.key];
  const refType=RECORD_REFS[moduleId+"."+field.key];
  const records=refType?items.filter(item=>item.recordType===refType):[];
  // A truncated list must not hide a record, so a full page of results keeps free entry.
  const own=hospitalLists[HOSPITAL_LISTS[moduleId+"."+field.key]??""];
  const options=own?own.map(o=>({value:o.code,label:o.label})):choices?choices.map(v=>({value:v,label:field.key==="language"?(v==="fr"?"Français":"English"):codeLabel(t,v)}))
   :records.length&&items.length<50?records.map(item=>({value:item.id,label:String(item.fields.title||item.id.slice(0,8))+" · "+codeLabel(t,item.status)})):null;
  if(options){
   return <label className={styles.opsField} htmlFor={id} key={field.key}>
    <span>{fieldLabel(field)}</span>
    <select id={id} name={field.key} value={value} disabled={locked} onChange={e=>handler(field.key,e.target.value)}>
     <option value="">—</option>
     {!!value&&!options.some(o=>o.value===value)&&<option value={value}>{value}</option>}
     {options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
   </label>;
  }
  if(field.key==="description"){
   return <label className={styles.opsField+" "+styles.opsWide} htmlFor={id} key={field.key}>
    <span>{fieldLabel(field)}</span>
    <textarea id={id} name={field.key} rows={4} maxLength={2048} value={value} disabled={locked} onChange={e=>handler(field.key,e.target.value)}/>
   </label>;
  }
  if(field.key==="stockClass"){
   return <label className={styles.opsField} htmlFor={id} key={field.key}>
    <span>{fieldLabel(field)}{prefix==="create"&&recordType==="STOCK_ITEM"?" *":""}</span>
    <select id={id} name={field.key} value={value} disabled={busy||prefix==="change"&&!!selected&&!!selectedAttempt} required={prefix==="create"&&recordType==="STOCK_ITEM"}
     aria-describedby={id+"-hint"} onChange={e=>handler(field.key,e.target.value)}>
     <option value="">{t("wb.selectClass")}</option>
     {STOCK_CLASSES.map(c=><option key={c.id} value={c.id}>{lang==="fr"?c.fr:c.en}</option>)}
    </select>
    <small id={id+"-hint"} className={styles.caption}><Tx lang={lang} k="wb.stockHint"/></small>
   </label>;
  }
  if(field.kind==="datetime"){
   return <div className={styles.opsField} key={field.key}>
    <FacilityDateTimeInput id={id} label={fieldLabel(field)} lang={lang} required={prefix==="create"&&field.required} disabled={locked} value={value} onChange={val=>handler(field.key,val)}/>
   </div>;
  }
  return <label className={styles.opsField} htmlFor={id} key={field.key}>
   <span>{fieldLabel(field)}{prefix==="create"&&field.required&&<span aria-hidden="true"> *</span>}</span>
   <input id={id} name={field.key} required={prefix==="create"&&field.required} disabled={locked} type={field.kind==="number"?"number":
    field.kind==="email"?"email":"text"}
    min={field.kind==="number"?"0":undefined}
    list={moduleId==="M21"&&field.key.endsWith("Code")?"m21-codes-"+field.key:undefined}
    step={field.kind==="number"?"1":undefined}
    value={value} onChange={e=>handler(field.key,e.target.value)}
    maxLength={field.kind==="number"?undefined:2048} autoComplete="off"
    placeholder={field.kind==="text"?t("wb.enter",{label:fieldLabel(field).toLowerCase()}):undefined}/>
  </label>;
 };
 const safetyRequirement=codeLabel(t,flow.safety,"gate.");
 const safetySentence=safetyRequirement.charAt(0).toLocaleUpperCase(lang)+safetyRequirement.slice(1);
 return <OpsLangProvider lang={lang}><section className={styles.opsWorkbench} aria-labelledby="workbench-heading" lang={lang} data-module-id={moduleId} data-screen-id={screenId}>
  <div className={styles.opsHeader}>
   <div>
    <OpsLangSwitch lang={lang} change={changeLang}/>
    <h1 id="workbench-heading" lang={lang}>{lang==="fr"?nameFr:name}</h1>
    <p className={styles.caption}>{t("wb.workflowGate",{gate:safetySentence})}</p>
   </div>
   <div className={styles.opsToolbar}>
    {/* Page action: in the page head, filled; its form opens in front. A job without the right to create is not offered it. */}
    {state==="authorized"&&canCreate&&caps.can(createPermission)!==false&&<button type="button" className="button-primary" aria-haspopup="dialog" data-open-create="" disabled={busy} onClick={()=>setCreating(true)}><Plus aria-hidden="true"/>{t("wb.createTitle")}</button>}
    <button type="button" onClick={()=>refresh().catch(err=>{
     setState((err as {status?:number}).status===401?stayOpen("authorized","signin"):"unavailable");setRefusal({status:(err as {status?:number}).status,code:(err as Error).message});
     setNotice(friendly(err,t,lang));
    })} disabled={busy} className="button-secondary"><RefreshCw aria-hidden="true"/>{t("common.refresh")}</button>
    <OutsideShell><button type="button" className="button-secondary" onClick={()=>void signOut()} disabled={busy||state!=="authorized"}><LogOut aria-hidden="true"/>{t("wb.signOut")}</button></OutsideShell>
   </div>
  </div>
  {notice&&!creating&&!(state==="unavailable"&&refusal.code==="workforce_shift_inactive")&&<p role="alert" className={styles.opsAlert}>{notice}</p>}
  {state==="loading"&&<StateMessage kind="loading" message={t("wb.loading")}/>}
  {state==="signin"&&<StateMessage kind="login" title={t("wb.signinRequired")} message={t("wb.signinNote")}
   action={<a href="/login?workspace=operations" className={styles.opsLink}><LogIn aria-hidden="true" className="icon-md"/> {t("wb.signinLink")}</a>}/>}
  {state==="unavailable"&&<div role="alert"><RefusalState status={refusal.status} code={refusal.code}>{refusalKind(refusal.status,refusal.code)==="setup"&&<p><strong>{t("wb.unavailableTitle")}</strong> {t("wb.unavailableNote")}</p>}</RefusalState></div>}
  {state==="authorized"&&<>
   {[...attempts.current.values()].some(attempt=>attempt.uncertain)&&<section className={styles.opsPanel} aria-label={t("wb.pendingRequests")}>
    <h2>{t("wb.pendingRequests")}</h2>
    <div className={styles.opsActions}>{[...attempts.current.values()].filter(attempt=>attempt.uncertain).map((attempt,index)=>
     <div key={attempt.key} className={styles.opsAction}><button type="button" className="button-secondary" disabled={busy} onClick={()=>void restorePending(attempt)}>
      <RefreshCw aria-hidden="true"/>{t("wb.reviewRequest",{n:index+1})}
     </button></div>)}</div>
   </section>}
   <h2 className="visually-hidden">{t("wb.workArea")}</h2>
   <div className={styles.opsSingle}>
    <section className={styles.opsPanel} aria-label={t("wb.records")}>
     <h3><Tx lang={lang} k="wb.records"/></h3>
     {viewItems.length>0&&<div className={styles.opsRecordFilterBar}>
      <input
       type="search"
       value={recordQuery}
       onChange={e=>setRecordQuery(e.target.value)}
       placeholder={lang==="fr"?"Rechercher un titre ou un code…":"Search a title or a code…"}
       aria-label={lang==="fr"?"Rechercher dans la liste":"Search the list"}
      />
      {filteredViewItems.length>0&&<button type="button" className={styles.opsExportBtn} onClick={exportRecordsCsv}>
       <Download size={16} aria-hidden="true"/>{lang==="fr"?"Exporter en CSV":"Export CSV"}
      </button>}
     </div>}
     {viewItems.length===0?<StateMessage kind="empty" message={lang==="fr"?"Rien n'est enregistré ici pour le moment.":"Nothing is recorded here yet."}/>:<>
      <TabList idPrefix="ops-records" label={lang==="fr"?"Filtrer par statut":"Filter by status"} active={statusFilter} onChange={setStatusFilter}
       tabs={[{key:"ALL",label:lang==="fr"?"Tous":"All",count:viewItems.length},...statusBuckets.map(([st,cnt])=>({key:st,label:codeLabel(t,st),count:cnt}))]}/>
      <TabPanel idPrefix="ops-records" tabKey={statusFilter} active>
       {filteredViewItems.length===0?<StateMessage kind="empty" message={lang==="fr"?"Rien ne correspond à cette recherche.":"Nothing matches this search."}
         action={<button type="button" className="button-secondary" onClick={()=>{setRecordQuery("");setStatusFilter("ALL");}}><RotateCcw aria-hidden="true"/>{lang==="fr"?"Effacer la recherche":"Clear the search"}</button>}/>
        :<ul className={styles.opsRecords}>{filteredViewItems.map(item=><li key={item.id}>
         <button type="button" onClick={()=>open(item)} disabled={busy} className={styles.opsRecord}
          aria-haspopup="dialog" aria-pressed={selected?.id===item.id}>
          <strong>{String(item.fields.title||codeLabel(t,item.recordType))}</strong>
          <small>{codeLabel(t,item.recordType)} · {t("wb.version")} {item.version}</small>
          <Badge>{codeLabel(t,item.status)}</Badge>
         </button>
         {moduleId==="M23"&&item.recordType==="WORK_ORDER"&&<RecordLink href={recordPath("workOrder",item.id)} label={DETAIL_TEXT[lang].openRecord}/>}
         {moduleId==="M22"&&item.recordType==="STOCK_ITEM"&&<RecordLink href={recordPath("stockItem",item.id)} label={DETAIL_TEXT[lang].openRecord}/>}
        </li>)}</ul>}
      </TabPanel>
     </>}
    </section>
   </div>
   <InFrontDialog open={canCreate&&creating} onClose={()=>setCreating(false)} title={t("wb.createTitle")} icon={Plus} lang={lang} busy={busy} dirty={false}>
    {canCreate&&<section aria-labelledby="create-record-heading">
     <h3 id="create-record-heading" className="visually-hidden">{t("wb.createTitle")}</h3>
     {creating&&notice&&<p role="alert" className={styles.opsAlert}>{notice}</p>}
     <p className={styles.caption}>{t("wb.createNote")}</p>
     <label className={styles.opsField}>{t("wb.recordType")}
      <select value={recordType} disabled={busy} onChange={e=>setRecordType(e.target.value)}>
       {allowedTypes.map(rt=><option key={rt} value={rt}>{codeLabel(t,rt)}</option>)}
      </select>
     </label>
     <form onSubmit={e=>{e.preventDefault();void createRecord();}}>
      <RequiredNote lang={lang}/>
      {draftRestored&&<p role="status" className={styles.caption}>{lang==="fr"?"Brouillon local restauré pour cette session.":"Session draft restored."} <button type="button" className="button-secondary" onClick={()=>{setNewValues({});clearCreateDraft();}}><RotateCcw aria-hidden="true"/>{lang==="fr"?"Effacer le brouillon":"Discard draft"}</button></p>}
      <div className={styles.opsFields}>
       {fields.filter(f=>!(moduleId==="M31"&&recordType==="DOCUMENT"&&f.key==="signatureRef")&&!(f.key==="stockClass"&&recordType!=="STOCK_ITEM"))
         .map(f=>printField(f,newValues[f.key]||"",(k,v)=>setField(k,v),"create"))}
      </div>
      {caps.can(createPermission)===false?<ActionButton type="submit" tone="primary" lang={lang} allowed={false} icon={Plus} label={t("wb.createRecord")}/>:
      <button type="submit" disabled={busy||!newValues.title?.trim()||(moduleId==="M22"&&recordType==="STOCK_ITEM"&&!newValues.stockClass)} className={styles.opsPrimary}>
       <Plus aria-hidden="true"/>{busy?t("wb.processing"):t("wb.createRecord")}
      </button>}
      {createAttempt.current?.uncertain&&<button type="button" className="button-secondary" data-create-retry="" disabled={busy} onClick={()=>void createRecord(true)}><RefreshCw aria-hidden="true"/>{t("wb.retrySubmittedCreate")}</button>}
     </form>
    </section>}
   </InFrontDialog>
   {/* The chosen record opens in front of the list, not below it. */}
   <DetailPanel open={!!selected} onClose={()=>{if(!busy)open(null);}} closeLabel={t("wb.closeDetail")} wide
    title={selected?String(selected.fields.title||codeLabel(t,selected.recordType)):t("wb.records")}>
   {selected&&<section aria-labelledby="record-detail-heading">
    {notice&&<p role="alert" className={styles.opsAlert}>{notice}</p>}
    <div className={styles.opsHeader}>
     <div><h3 id="record-detail-heading" tabIndex={-1} className="visually-hidden">{String(selected.fields.title||codeLabel(t,selected.recordType))}</h3>
      <p className={styles.caption}>{codeLabel(t,selected.recordType)} · {codeLabel(t,selected.status)} · {t("wb.version")} {selected.version}</p></div>
    </div>
    {selectedAttempt&&<p className={styles.caption}>
     {codeLabel(t,selectedAttempt.kind==="transition"?
      (selectedAttempt.body as TransitionBody).action:(selectedAttempt.body as MovementBody).movement)} ·
     <button type="button" className="button-secondary" disabled={busy} onClick={()=>{const attempt=selectedAttempt;if(attempt)void runRecordAttempt(attempt);}}><RefreshCw aria-hidden="true"/>{t("wb.recordRetry")}</button>
    </p>}
    {[...earlierDrafts.current.entries()].filter(([,draft])=>
     draft.item.cell===selected.cell&&draft.item.facility===selected.facility&&
     draft.item.module===selected.module&&draft.item.id===selected.id).map(([key,draft])=>
     <details key={key} data-unsent-revision={draft.item.version}>
      <summary>{t("wb.recordRevision")} · v{draft.item.version}</summary>
      <dl>{Object.entries({...draft.change,...draft.stock}).map(([field,value])=>
       <div key={field}><dt>{(()=>{const label=definition.fields.find(entry=>entry.key===field);return label?fieldLabel(label):t(("wb.stock."+field) as Key);})()}</dt><dd>{value}</dd></div>)}</dl>
     </details>)}
    <dl className={styles.opsDetails}>
     {Object.entries(selected.fields).map(([key,value])=><div key={key}><dt>{(()=>{const fd=definition.fields.find(f=>f.key===key);return fd?fieldLabel(fd):columnLabel(t,key);})()}</dt><dd>{readable(value)}</dd></div>)}
    </dl>
    <h4>{t("wb.domainTitle")}</h4>
    {detailsFailure?<UnreadList failure={detailsFailure}/>:!details||details.itemId!==selected.id?<p className={styles.caption}>{t("wb.loadingDetails")}</p>:
     details.rows.length===0?<p className={styles.caption}>{t("wb.noProjection")}</p>:
      <div className={styles.opsTableWrap} role="region" aria-label={t("wb.domainRegion")}>
       <table className={styles.opsTable}>
        <thead><tr><th>{t("wb.field")}</th>{details.rows.map((_,i)=><th key={i}>{t("wb.recordN",{n:i+1})}</th>)}</tr></thead>
        <tbody>{Object.keys(details.rows[0]).map(key=><tr key={key}>
         <th scope="row">{columnLabel(t,key)}</th>
         {details.rows.map((row,i)=><td key={i}>{row[key]===null?"—":readable(row[key])}</td>)}
        </tr>)}</tbody>
       </table>
      </div>}
    {EVIDENCE_MODULES.has(moduleId)&&moduleSpec&&<EvidencePanel call={call} moduleId={moduleId} itemId={selected.id} status={selected.status} version={selected.version} steps={moduleSpec.steps}/>}
    {moduleId==="M21"&&selected.recordType==="REQUISITION"&&<ProcurementPanel call={call}
     itemId={selected.id} status={selected.status} version={selected.version} screenId={screenId}
     onChanged={()=>{refresh().catch(()=>undefined);}}/>}
    {moduleId==="M21"&&selected.recordType==="REQUISITION"&&<RequisitionExtPanel call={call} itemId={selected.id}
     status={selected.status} screenId={screenId}/>}
    {moduleId==="M21"&&screenId==="M21-S03"&&selected.recordType==="REQUISITION"&&<QuotationComparisonPanel call={call} itemId={selected.id} status={selected.status}/>}
    {moduleId==="M21"&&selected.recordType==="SUPPLIER"&&<SupplierDocumentsPanel call={call} supplierId={selected.id} screenId={screenId}/>}
    {moduleId==="M21"&&screenId==="M21-S06"&&selected.recordType==="SUPPLIER"&&<ProcurementContractsPanel call={call} supplierId={selected.id}/>}
    {moduleId==="M23"&&<M23DetailScreens screenId={screenId} item={selected} steps={actions}
     call={call} onChanged={()=>{refresh().catch(()=>undefined);}}/>}
    {/* M23: transitions rendered by the dedicated panel are hidden here so each is reachable exactly once */}
    {(()=>{const hidden=moduleId==="M23"?m23PanelActions(screenId,selected.recordType):[];
     const shown=actions.filter(a=>!hidden.includes(a.action));
     if(hidden.length>0&&shown.length===0)return null;
     return <>
    {shown.length>0&&<>
    <h4>{t("wb.updateTitle")}</h4>
    <p className={styles.caption}>{t("wb.updateNote")}</p>
    <div className={styles.opsFields}>
     {fields.filter(f=>(f.key!=="title"||selected.status.endsWith("DRAFT"))&&f.key!=="stockClass")
      .map(f=>printField(f,changeValues[f.key]||"",(k,v)=>setField(k,v,true),"change"))}
    </div>
    </>}
    <h4>{t("wb.transitionsTitle")}</h4>
    {shown.length===0?<p>{t("wb.noTransition")}</p>:
     <div className={styles.opsActions}>
      {shown.map(step=><div className={styles.opsAction} key={step.action}>
       <ActionButton lang={lang} icon={ArrowRight} label={codeLabel(t,step.action)} busy={busy} allowed={caps.can(step.permission)} onClick={()=>submitRecord("transition",step)}/>
       <small>{codeLabel(t,step.to)}{step.makerChecker?" · "+t("wb.independentReviewer"):""}
        {step.evidence?" · "+t("wb.verified",{evidence:step.evidence}):""}</small>
       {moduleId==="M25"&&step.action==="HANDOVER"&&<TransportHandoverNote lang={lang}/>}
      </div>)}
     </div>}
     </>;})()}
    {moduleId==="M22"&&selected.recordType==="STOCK_ITEM"&&allowedMovements.length>0&&
     <section className={styles.opsStock} aria-label={t("wb.inventoryRegion")}>
      <h4>{t("wb.ledger")}</h4>
      {balancesRead!=="ready"?<UnreadList failure={balancesRead} reading={!balancesRead}/>:balances.length===0?<p>{t("wb.noBalance")}</p>:
       <div className={styles.opsTableWrap}><table className={styles.opsTable}><thead><tr>
        <th>{t("wb.lot")}</th><th>{t("wb.bin")}</th><th>{t("wb.onHand")}</th><th>{t("wb.reserved")}</th><th>{t("wb.held")}</th><th>{t("wb.available")}</th></tr></thead>
        <tbody>{balances.map(b=><tr key={b.lot+"/"+b.bin}><td>{b.lot}</td><td>{b.bin}</td>
         <td>{b.onHand}</td><td>{b.reserved}</td><td>{b.held}</td><td>{b.available}</td></tr>)}</tbody></table></div>}
      <form onSubmit={e=>{e.preventDefault();submitRecord("stock");}}>
       <div className={styles.opsFields}>
        <label className={styles.opsField}>{t("wb.movement")}
         <select value={movement} disabled={busy||!!selectedAttempt} onChange={e=>{if(!commandPending.current)setMovement(e.target.value);}}>
          {allowedMovements.map(v=><option key={v} value={v}>{codeLabel(t,v)}</option>)}
         </select>
        </label>
        {["lot","bin","quantity","referenceCode"].map(k=><label className={styles.opsField} key={k}>
         <span>{t(("wb.stock."+k) as Key)}</span>
         <input disabled={busy||!!selectedAttempt} type={k==="quantity"?"number":"text"} min={k==="quantity"?"1":undefined} step={k==="quantity"?"1":undefined}
          list={k==="lot"||k==="bin"?"m22-stock-"+k:undefined}
          value={stockValues[k]||""} onChange={e=>stockField(k,e.target.value)}
          required maxLength={160}/></label>)}
       </div>
       {(["lot","bin"] as const).map(k=><datalist id={"m22-stock-"+k} key={k}>{[...new Set(balances.map(b=>b[k]))].map(v=><option key={v} value={v}/>)}</datalist>)}
       <p className={styles.caption}>{t("wb.stockNote")}</p>
       <ActionButton type="submit" tone="primary" lang={lang} icon={Check} label={t("wb.recordMovement")} allowed={caps.can(MOVEMENT_PERMISSION[movement])}
        busy={busy} disabled={!stockValues.lot||!stockValues.bin||!stockValues.referenceCode||!(Number(stockValues.quantity)>0)}/>
      </form>
     </section>}
   </section>}
   </DetailPanel>
   {moduleId==="M21"&&screenId==="M21-S01"&&<ProcurementReportPanel call={call}/>}
   {moduleId==="M21"&&screenId==="M21-S01"&&<ProcurementGovernancePanel call={call}/>}
   {moduleId==="M21"&&<ProcurementCodeDatalists call={call}/>}
   {moduleId==="M22"&&<StoresControlPanel screenId={screenId} selectedItemId={selected&&selected.recordType==="STOCK_ITEM"?selected.id:null}/>}
   {["M21-S01","M22-S01","M23-S01","M25-S01"].includes(screenId)&&<ModuleSettingsPanel base={"/api/operations/proxy/"+moduleId+"/facility-settings"} lang={lang}/>}
  </>}
 {children}
 </section></OpsLangProvider>;
}
