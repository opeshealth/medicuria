/**
 * Department stock requests (M22, record type DEPT_REQUEST): typed calls through the operations proxy.
 * Contract: contracts/openapi/medicuria-operations-m22-stock-requests-v1.json. The web holds no rule: every status, quantity, number,
 * permission and unit membership comes from the server, and every refusal is the server's own code.
 * Every write carries a commandId (one per intent, kept for a retry after a lost reply) and the expectedVersion last read.
 */
import {OperationsError,call} from "../facility-configuration/api";
import {allPages} from "../all-pages";
import {departmentName} from "../service-names";

export {OperationsError};

export const REQUEST_STATUSES=["DRAFT","HEAD_APPROVAL","SUBMITTED","APPROVED","REJECTED","PICKED","ISSUED","PART_ISSUED","RECEIVED","CANCELLED"] as const;
export type RequestStatus=(typeof REQUEST_STATUSES)[number];
export const PRIORITIES=["ROUTINE","URGENT","EMERGENCY"] as const;
export type Priority=(typeof PRIORITIES)[number];
export type UnitRole="REQUESTER"|"HEAD";

export type RefusalCode="back_order_exists"|"batch_recalled"|"cancel_after_picking_denied"|"idempotency_collision"|"insufficient_available_stock"|"insufficient_department_stock"|"internal_error"|"invalid_reference"
 |"invalid_stock_request"|"invalid_transition"|"laboratory_stock_requests_off"|"lot_expired"|"m22_medication_item_refused"|"mortuary_or_resource_integrity_conflict"|"not_found"
 |"not_unit_member"|"operations_unavailable"|"receipt_by_issuer_denied"|"self_approval_denied"|"self_membership_denied"|"short_reason_required"|"stale_stock_balance"
 |"stale_version"|"stock_not_released";

export type RequestUnit={unitCode:string;en:string;fr:string;roles:UnitRole[];
 /** This hospital has switched off new requests from this department (m22.laboratory.mayRequestStock); the service refuses them. */requestsOff?:boolean;
 /** The hospital lets this department ask for medicines (M22 medicine_request_units); an older service omits it. */mayRequestMedicines?:boolean};
/** The departments a new request can be made for. */
export const askingUnits=(units:RequestUnit[])=>units.filter(u=>u.requestsOff!==true);
export type CatalogueEntry={stockItemId:string;sku:string;title:string;unit:string|null;stockClass:string;available:number};
export type StockRequestSummary={requestNo:string;unitCode:string;status:RequestStatus;priority:Priority;neededBy:string;requestedBy:string;
 requestedByName:string|null;createdAt:string;submittedAt:string|null;lineCount:number;backOrderQuantity:number;version:number;
 /** Stock classes of the lines (Category filter); older servers omit it. */ stockClasses?:string[];
 /** Item name on the first line; older servers omit it. */ firstTitle?:string|null;/** Number of the issue note. */ issueRef?:string|null;
 /** Received, but less than was approved. */ partReceived?:boolean;
 /** The back-order request that supplies the rest, and the request this one completes. */ followedBy?:string|null;backOrderOf?:string|null;
 /** Value of what the stores issued; null when a cost is missing, or for a department. */ issuedValueMinor?:number|null;currency?:string|null};
export type StockRequestLine={lineNo:number;stockItemId:string;sku:string;title:string;unit:string|null;quantityRequested:number;
 quantityApproved:number|null;quantityPicked:number;quantityIssued:number;quantityReceived:number;approvalNote:string|null;
 /** Stock office callers only; null for department callers. */
 available:number|null};
export type StockRequestPick={pickId:string;lineNo:number;lot:string;bin:string;expiryDate:string|null;quantity:number;state:"PICKED"|"ISSUED"|"UNDONE";
 issueRef:string|null;pickedBy:string;pickedAt:string};
export type StockRequestEvent={at:string;actorId:string;actorName:string|null;action:string;fromStatus:RequestStatus|null;toStatus:RequestStatus;note:string|null};
export type StockRequest={requestId:string;requestNo:string;unitCode:string;status:RequestStatus;priority:Priority;neededBy:string;reason:string;
 approvalRequired:boolean;headApprovalRequired:boolean;receiptByOtherRequired:boolean;requestedBy:string;createdAt:string;submittedAt:string|null;
 headApprovedBy:string|null;headApprovedAt:string|null;approvedBy:string|null;approvedAt:string|null;approvalNote:string|null;
 rejectedBy:string|null;rejectedAt:string|null;rejectionReason:string|null;pickedBy:string|null;pickedAt:string|null;
 issueRef:string|null;issuedBy:string|null;issuedAt:string|null;carriedBy:string|null;receivedBy:string|null;receivedAt:string|null;
 /** The hospital lets the person who made the request also decide it. */ ownDecisionAllowed?:boolean;
 shortReason:string|null;cancelledBy:string|null;cancelledAt:string|null;cancelReason:string|null;
 lines:StockRequestLine[];
 /** Empty for department callers. */
 picks:StockRequestPick[];
 history:StockRequestEvent[];version:number;followedBy?:string|null;backOrderOf?:string|null};
export type UnitMember={actorId:string;role:UnitRole;/** DEPARTMENT: from the staff record; ADMINISTRATOR: added by a person. */ source?:string|null;addedBy:string|null;addedAt:string|null};
export type UnitDirectoryEntry={unitCode:string;en:string;fr:string;members:UnitMember[]};
/** One line that arrived short: an enquiry the stock office closes (no balance changes, the stock left the store at issue). */
export type ShortDelivery={enquiryId:string;requestNo:string;unitCode:string;lineNo:number;stockItemId:string;sku:string|null;title:string|null;unit:string|null;
 lot:string|null;bin:string|null;issueRef:string|null;quantityIssued:number;quantityMissing:number;reason:string;state:"OPEN"|"CLOSED";
 reportedBy:string;reportedAt:string;closedBy:string|null;closedAt:string|null;finding:string|null;/** Who reported it may close it too. */ownDecisionAllowed?:boolean};
/** The pharmacy's own request to the stores: one medicine and a quantity. It is never a stock office item. */
export type MedicineRequest={requestNo:string;unitCode:string;medicineCode:string|null;medicineName:string;quantity:number;unit:string|null;
 status:"WAITING"|"APPROVED"|"REJECTED"|"RECEIVED";requestedBy:string;requestedAt:string;decidedBy:string|null;decidedAt:string|null;decisionNote:string|null;
 receivedBy:string|null;receivedAt:string|null;quantityReceived:number|null;receiptNote:string|null;version:number};
export type PickInput={lineNo:number;lot:string;bin:string;quantity:number;expiryDate?:string|null};
export type RequestLineInput={stockItemId:string;quantity:number};

/** A list of the stores is read to its last page: a hospital has more items and requests than one answer holds. */
const whole=<T,>(path:string,o:Record<string,string|number|null|undefined>,keyOf:(row:T)=>string)=>
 allPages<T>((offset,limit)=>call<T[]>(BASE+path+query({...o,limit,offset:offset||undefined})),keyOf);
const BASE="M22/stores/";
export const REQUEST_NO=/^REQ-[0-9]{4,9}$/;
const no=(requestNo:string)=>{if(!REQUEST_NO.test(requestNo))throw new OperationsError("invalid_reference",400);return requestNo;};
const query=(o:Record<string,string|number|null|undefined>)=>{
 const q=new URLSearchParams();
 for(const [k,v] of Object.entries(o))if(v!==null&&v!==undefined&&v!=="")q.set(k,String(v));
 const s=q.toString();return s?"?"+s:"";
};

/** A fresh id for one intent. */
export const newCommandId=()=>crypto.randomUUID();

// ---------- reads ----------
/** A unit made from a department of Human Resources carries its English name twice: a French reader gets the name the header shows for that department. */
export const inFrench=<U extends {en:string;fr:string}>(units:U[]):U[]=>units.map(u=>u.en===u.fr?{...u,fr:departmentName(u.fr,"fr")}:u);
export const getRequestUnits=async()=>inFrench(await call<RequestUnit[]>(BASE+"request-units"));
/** The unit code of the front desk (M22 setting reception_stock_unit): what the reception drawing alone asks for is shown for this unit. */
export const getReceptionUnit=()=>call<{unitCode:string}>(BASE+"reception-unit");
/** New request helpers of one department (round 3): cupboard per item from par levels, and active kits (stores classes only). */
export type HelperItem={stockItemId:string;sku:string;title:string;unit:string|null;available:number};
export type UnitHelpers={unitCode:string;cupboard:(HelperItem&{parQuantity:number;cupboardQuantity:number;belowPar:number})[];
 kits:{kitId:string;nameEn:string;nameFr:string;lines:(HelperItem&{quantity:number})[]}[]};
export const getUnitHelpers=(unitCode:string)=>call<UnitHelpers>(BASE+"request-units/"+encodeURIComponent(unitCode)+"/helpers");
export const getCatalogue=(q?:string)=>whole<CatalogueEntry>("request-catalogue",{q:q?.trim().slice(0,80)},r=>r.stockItemId);
export const listRequests=(o:{scope:"mine"|"queue";unit?:string|null;status?:RequestStatus|null;q?:string|null})=>
 whole<StockRequestSummary>("requests",{scope:o.scope,unit:o.unit,status:o.status,q:o.q?.trim().slice(0,80)},r=>r.requestNo);
export const getRequest=(requestNo:string)=>call<StockRequest>(BASE+"requests/"+no(requestNo));
export const getPickSuggestion=(requestNo:string)=>call<PickInput[]>(BASE+"requests/"+no(requestNo)+"/pick-suggestion");

// ---------- department writes (m22:request plus unit membership, checked by the server) ----------
const post=<T,>(path:string,body:unknown)=>call<T>(BASE+path,{method:"POST",body});
export const createRequest=(b:{unitCode:string;neededBy:string;priority:Priority;reason:string;lines:RequestLineInput[];submit:boolean;commandId:string})=>
 post<StockRequest>("requests",b);
export const saveDraft=(requestNo:string,b:{neededBy:string;priority:Priority;reason:string;lines:RequestLineInput[];expectedVersion:number;commandId:string})=>
 post<StockRequest>("requests/"+no(requestNo)+"/draft",b);
export const submitRequest=(requestNo:string,b:{expectedVersion:number;commandId:string})=>post<StockRequest>("requests/"+no(requestNo)+"/submit",b);
export const cancelRequest=(requestNo:string,b:{reason:string;expectedVersion:number;commandId:string})=>post<StockRequest>("requests/"+no(requestNo)+"/cancel",b);
export const confirmReceipt=(requestNo:string,b:{lines:{lineNo:number;quantityReceived:number}[];shortReason:string|null;expectedVersion:number;commandId:string})=>
 post<StockRequest>("requests/"+no(requestNo)+"/receipt",b);
export const headDecision=(requestNo:string,b:{decision:"APPROVE"|"REJECT";reason:string|null;expectedVersion:number;commandId:string})=>
 post<StockRequest>("requests/"+no(requestNo)+"/head-decision",b);

// ---------- stock office writes ----------
export const approveRequest=(requestNo:string,b:{lines:{lineNo:number;approvedQuantity:number;note:string|null}[];note:string|null;expectedVersion:number;commandId:string})=>
 post<StockRequest>("requests/"+no(requestNo)+"/approve",b);
export const rejectRequest=(requestNo:string,b:{reason:string;expectedVersion:number;commandId:string})=>post<StockRequest>("requests/"+no(requestNo)+"/reject",b);
export const pickRequest=(requestNo:string,b:{picks:{lineNo:number;lot:string;bin:string;quantity:number}[];expectedVersion:number;commandId:string})=>
 post<StockRequest>("requests/"+no(requestNo)+"/pick",b);
export const undoPick=(requestNo:string,b:{expectedVersion:number;commandId:string})=>post<StockRequest>("requests/"+no(requestNo)+"/undo-pick",b);
export const issueRequest=(requestNo:string,b:{carriedBy:string;expectedVersion:number;commandId:string})=>post<StockRequest>("requests/"+no(requestNo)+"/issue",b);
/** Drawn "Create back-order": the rest of a received part delivery as a new approved request, which is returned. */
export const createBackOrder=(requestNo:string,b:{expectedVersion:number;commandId:string})=>post<StockRequest>("requests/"+no(requestNo)+"/back-order",b);
export const getUnitDirectory=async()=>inFrench(await call<UnitDirectoryEntry[]>(BASE+"request-unit-directory"));
export const addUnitMember=(unitCode:string,b:{actorId:string;role:UnitRole;commandId:string})=>
 post<UnitMember[]>("request-units/"+encodeURIComponent(unitCode)+"/members",b);
export const listShortDeliveries=()=>whole<ShortDelivery>("short-deliveries",{},r=>r.enquiryId);
export const closeShortDelivery=(enquiryId:string,b:{finding:string;commandId:string})=>
 post<ShortDelivery>("short-deliveries/"+encodeURIComponent(enquiryId)+"/close",b);

// ---------- medicines the pharmacy asks the stores for (its own register, never a stock office item) ----------
/** Units allowed to ask are the setting M22 medicine_request_units; the pharmacy is the shipped one. */
export const PHARMACY_UNIT="PHARMACY";
/** The person's units that may ask for medicines, as the service says. An older service says nothing: then only the pharmacy may. */
export const medicineUnits=(units:RequestUnit[])=>units.filter(u=>u.mayRequestMedicines??u.unitCode===PHARMACY_UNIT);
/**
 * The server enters a person in the unit of their HR department when they read their own units (setting M22 request_unit_from_department). Without that
 * read, a pharmacist who opens the pharmacy pages first is refused with not_unit_member. A read that fails stops nothing: the server decides on the request.
 */
const enterOwnUnits=()=>getRequestUnits().then(()=>undefined,()=>undefined);
export const listMedicineRequests=async(scope:"mine"|"queue")=>{
 if(scope==="mine")await enterOwnUnits();
 return whole<MedicineRequest>("medicine-requests",{scope},r=>r.requestNo);
};
export const createMedicineRequest=async(b:{unitCode:string;medicineCode:string|null;medicineName:string;quantity:number;unit:string|null;commandId:string})=>{
 await enterOwnUnits();
 return post<MedicineRequest>("medicine-requests",b);
};
export const decideMedicineRequest=(requestNo:string,b:{decision:"APPROVE"|"REJECT";note:string|null;expectedVersion:number;commandId:string})=>
 post<MedicineRequest>("medicine-requests/"+encodeURIComponent(requestNo)+"/decision",b);
export const receiveMedicineRequest=(requestNo:string,b:{quantityReceived:number;note:string|null;expectedVersion:number;commandId:string})=>
 post<MedicineRequest>("medicine-requests/"+encodeURIComponent(requestNo)+"/receipt",b);

// ---------- what a failed call means on screen ----------
export type Failure={kind:"notYet"|"unavailable"|"denied"|"login"|"notFound"|"refused";code:string};
/**
 * Sorts a failure for the screen. "notYet": the proxy or the service does not have the route yet (the app's "Not available yet").
 * "refused": a business refusal from the service (shown with the one CriticalAlert). Nothing here decides a rule.
 */
export function failure(e:unknown):Failure{
 if(!(e instanceof OperationsError))return {kind:"unavailable",code:"operations_unavailable"};
 const code=e.message;
 if(code==="route_denied"||code==="operations_protocol_error"||(e.status===404&&code==="invalid_path"))return {kind:"notYet",code};
 if(e.status===401||code==="sign_in_required")return {kind:"login",code};
 if(e.status===403&&code!=="self_approval_denied"&&code!=="not_unit_member"&&code!=="receipt_by_issuer_denied"&&code!=="self_membership_denied"&&code!=="laboratory_stock_requests_off")return {kind:"denied",code};
 if(e.status===404&&code==="not_found")return {kind:"notFound",code};
 if(e.status===503||code==="operations_unavailable"||code==="operations_answer_lost"||code==="operations_upstream_unavailable")return {kind:"unavailable",code};
 return {kind:"refused",code};
}
/** A failure after which the same commandId must be kept, because the server may have done it (lost reply). */
export const retryable=(f:Failure)=>f.kind==="unavailable";

// ---------- the stock a department holds, and its book (V1850; m22:request plus unit membership, checked by the server) ----------
/** One article the department holds: a stock item of the stores, or a medicine of a medicine request. low: nothing left, or below the par level. */
/** quantity is below zero when doses took more than the book held; toCount asks the department to count the article. reorderLevel, doseUnit and dosePerUnit are set by its head. */
export type DepartmentStockItem={itemKey:string;stockItemId:string|null;medicineCode:string|null;name:string;unit:string|null;quantity:number;parQuantity:number|null;low:boolean;updatedAt:string;
 reorderLevel?:number|null;toCount?:boolean;doseUnit?:string|null;dosePerUnit?:number|null};
export const MOVEMENT_KINDS=["RECEIVED","USED","RETURNED","EXPIRED","ADJUSTED","CORRECTED"] as const;
export type MovementKind=(typeof MOVEMENT_KINDS)[number];
/** One line of the book. quantity is the change of what the department holds; balanceAfter what it held afterwards. */
export type DepartmentStockMovement={movementId:string;itemKey:string;name:string;unit:string|null;kind:MovementKind;quantity:number;balanceAfter:number;
 reference:string|null;note:string|null;actorId:string;recordedAt:string;
 /** A line a dose wrote by itself (USED) or the correction of that dose (CORRECTED): the dose, the patient's hospital number, the ward, and what the book lacked. actorId is the nurse. */
 doseId?:string|null;patientLabel?:string|null;wardCode?:string|null;shortBy?:number;
 /** Answer to a return just written: whether it waits in the stores' list of returns. */
 storesTold?:boolean};
/** Lines of the book read at a time; a full page means earlier lines may follow. */
export const BOOK_PAGE=100;
const unitPath=(unitCode:string)=>{if(!/^[A-Z0-9_]{2,32}$/.test(unitCode))throw new OperationsError("invalid_reference",400);return "department-stock/"+unitCode;};
export const getDepartmentStock=(unitCode:string)=>call<{unitCode:string;items:DepartmentStockItem[];head?:boolean}>(BASE+unitPath(unitCode));
/** The head of the department sets the level under which an article shows as low, and how much of the dose unit one counted unit holds (both or neither). */
export const setDepartmentArticle=(unitCode:string,b:{itemKey:string;reorderLevel:number|null;doseUnit:string|null;dosePerUnit:number|null})=>
 post<{itemKey:string;reorderLevel:number|null;doseUnit:string|null;dosePerUnit:number|null}>(unitPath(unitCode)+"/article-settings",b);
export const getDepartmentBook=(unitCode:string,o:{itemKey?:string|null;offset?:number}={})=>
 call<DepartmentStockMovement[]>(BASE+unitPath(unitCode)+"/movements"+query({itemKey:o.itemKey,limit:BOOK_PAGE,offset:o.offset||undefined}));
/** quantity: how many were used, sent back or thrown away; for ADJUSTED the quantity counted. A delivery is never written here: the receipt of its request writes it. */
export const recordDepartmentStock=(unitCode:string,b:{itemKey:string;kind:Exclude<MovementKind,"RECEIVED"|"CORRECTED">;quantity:number;note:string|null;commandId:string})=>
 post<DepartmentStockMovement>(unitPath(unitCode)+"/movements",b);
