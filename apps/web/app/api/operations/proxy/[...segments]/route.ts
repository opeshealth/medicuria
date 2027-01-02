/**
 * Web door to the operations service: purchasing, stores, maintenance, transport, hospital settings, documents, notices and the mortuary. An address
 * passes only when a pattern below names it for that method; everything else is refused, so a new service address is closed until it is listed here. The
 * service itself decides who may do what.
 */
import {operationsSegmentAuthorized} from "../../../../../lib/issue71-module-gate.mjs";
import {serviceBearer} from "../../../../../lib/service-token";
import {memberRead} from "../../../../../lib/service-token-exchange.mjs";
import {askWithArrivingRights} from "../../../../../lib/identity-and-access/arriving-rights.mjs";
import {NextRequest,NextResponse} from "next/server";
import {readBoundedBody} from "../../../../../lib/bounded-body";
import {OPS_COOKIE,opsCheckCsrf,opsCheckOrigin,opsConfig}
 from "../../../../../lib/operations-auth";

type RouteContext={params:Promise<{segments:string[]}>};
const moduleIds="M(?:21|22|23|25|29|31|37)";
const uuid="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
const listing=new RegExp("^"+moduleIds+"/items$");
const record=new RegExp("^"+moduleIds+"/items/"+uuid+"$");
const stockBalances=new RegExp("^M22/items/"+uuid+"/balances$");
const domainDetails=new RegExp("^"+moduleIds+"/items/"+uuid+"/details$");
const transitions=new RegExp("^"+moduleIds+"/items/"+uuid+"/transitions$");
const stockMovement=new RegExp("^M22/items/"+uuid+"/movements$");
// M23 preventive maintenance: READ-ONLY views for the existing M23 screens. Planning, linking, calibration and approvals are not proxied.
const m23Reads=/^M23\/maintenance\/(?:policies|plans|calendar|planner\/health|inspections\/pending)$/;
// M23-S03 settings form: propose a maintenance interval policy and the second-person decision. The service enforces m23:pm_propose / m23:pm_approve, maker-checker and the safe bounds.
const m23PolicyWrites=/^M23\/maintenance\/policies(?:\/(?:LOW|MEDIUM|HIGH|CRITICAL)\/versions\/[1-9][0-9]{0,5}\/decision)?$/;
const m23Limited=/^M23\/maintenance\/(?:plans|calendar|inspections\/pending)$/;
const isoInstant=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/;
// M37 notification delivery: only the documented connector routes (queue/attempts/receipts reads; acknowledge, template, sweeps and dispatch writes; preferences by PUT).
const m37Queue=/^connectors\/M37\/queue$/;
// Messages addressed to the signed-in person only; the server takes the recipient from the verified token.
const m37Inbox=/^connectors\/M37\/inbox$/;
const m37Item=new RegExp("^connectors/M37/"+uuid+"/(?:attempts|receipts)$");
const m37Ack=new RegExp("^connectors/M37/"+uuid+"/acknowledge$");
const m37Writes=/^connectors\/M37\/(?:templates|templates\/activate|escalations\/sweep|unconfirmed\/sweep|dispatch)$/;
const m37Preferences=/^connectors\/M37\/preferences$/;
// Per-person per-type notification toggles (V519): the signed-in person's own rows only; the service takes the actor from the token.
const m37TypePreferences=/^connectors\/M37\/notification-preferences$/;
// M37 redrive of a dead-lettered notification (POST) and hospital delivery settings (GET/PUT, optimistic revision). Scheduling is allowed (POST only); the provider callback is NOT proxied.
const m37Redrive=new RegExp("^connectors/M37/"+uuid+"/redrive$");
// settings/critical-acknowledgement-note (V1278): when a critical message needs a note to be acknowledged; m37:deliver reads, m37:approve changes.
// settings/critical-repeat (V1645): how often an unanswered critical alert is called again; the same two rights.
const m37Settings=/^connectors\/M37\/(?:settings|settings\/critical-acknowledgement-note|settings\/critical-repeat|settings\/urgent-alert-receivers|settings\/alert-cover|settings\/emergency-alert-role|settings\/doctor-on-duty-role|allocation|limits)$/;
// M37 schedule a QUEUED notification (POST {at}); the server validates the window (not past, at most 30 days) and state.
const m37Schedule=new RegExp("^connectors/M37/"+uuid+"/schedule$");
const mortuaryList=/^M27\/cases$/;
const mortuaryCase=new RegExp("^M27/cases/"+uuid+"$");
const mortuaryActions=new RegExp("^M27/cases/"+uuid+"/actions$");
const mortuaryCustody=new RegExp("^M27/cases/"+uuid+"/custody$");
const mortuaryApprovals=new RegExp("^M27/cases/"+uuid+"/approvals$");
const mortuaryHolds=new RegExp("^M27/cases/"+uuid+"/holds$");
const mortuaryAudit=new RegExp("^M27/cases/"+uuid+"/audit$");
// ----- extension points: a module PR adds code ONLY between its own slot markers (keeps parallel PRs conflict-free) -----
type ExtraQuery={test:(path:string)=>boolean;keys:string[];validate?:(params:URLSearchParams,url:URL)=>string|null};
const extraGet:RegExp[]=[];
// M37-S03: whether receipt (callback) keys are set. Read only; the keys stay in the secret store.
extraGet.push(/^connectors\/M37\/receipt-keys$/);
// M37 message texts with their versions and state (read only here; the writes are in m37Writes). The service asks m37:approve or m37:activate.
extraGet.push(/^connectors\/M37\/templates$/);
const extraPost:RegExp[]=[];
// M37-S03 role routes: read (GET), propose (POST) and activate (POST). The server requires two different people (m37:approve proposes, m37:activate activates).
const m37RoleRoutes=/^connectors\/M37\/role-routes$/;
const m37RoleActivate=/^connectors\/M37\/role-routes\/activate$/;
extraGet.push(m37RoleRoutes);
extraPost.push(m37RoleRoutes,m37RoleActivate);
// Reception Messages (New message / Reply): one internal staff message to a person or an activated role. The service requires m37:create.
const m37Compose=/^connectors\/M37\/compose$/;
extraPost.push(m37Compose);
const extraLimited:RegExp[]=[];
const extraQuery:ExtraQuery[]=[];
// Evidence issuance requests and decisions (maker-checker). Mortuary is deliberately absent: M27 evidence has its own path.
const evidenceRequests=new RegExp("^"+moduleIds+"/items/"+uuid+"/evidence-requests$");
const evidenceDecision=new RegExp("^"+moduleIds+"/items/"+uuid+"/evidence-requests/"+uuid+"/decision$");
extraGet.push(evidenceRequests);
extraPost.push(evidenceRequests,evidenceDecision);
// M27-S01 authority evidence: list and record requests, then a different person's issue/reject decision or a revocation.
const m27Evidence=/^M27\/authority-evidence\/requests$/;
extraGet.push(m27Evidence);
extraPost.push(m27Evidence,new RegExp("^M27/authority-evidence/requests/"+uuid+"/(?:decision|revocation)$"));
// PA-05/PA-07: the M27 evidence settings (approved issuers, longest validity): read, propose, and a different person's decision.
// The service requires m27:evidence_configure to propose or decide and refuses the proposer (independent_checker_required).
extraGet.push(/^M27\/authority-evidence\/settings$/);
extraPost.push(/^M27\/authority-evidence\/settings\/(?:issuers|max_validity_days)(?:\/[1-9][0-9]{0,8}\/decision)?$/);
extraQuery.push({test:p=>m27Evidence.test(p),keys:["state"],validate:(sp,url)=>{
 const st=sp.get("state");
 if(st!==null){if(!/^(?:PENDING|ISSUED|REJECTED|REVOKED)$/.test(st))return "invalid_state";url.searchParams.set("state",st);}
 return null;
}});
// M27 drawn registers (V940, drawing 16): intake, register, custody moves, release review, handover. List takes kind and limit.
const m27Registers=/^M27\/registers$/;
extraGet.push(m27Registers,new RegExp("^M27/registers/"+uuid+"(?:/history)?$"));
extraPost.push(m27Registers,new RegExp("^M27/registers/"+uuid+"/step$"));
extraLimited.push(m27Registers);
extraQuery.push({test:p=>m27Registers.test(p),keys:["kind"],validate:(sp,url)=>{
 const k=sp.get("kind");
 if(k!==null){if(!/^(?:INTAKE|MOVE|RELEASE|HANDOVER)$/.test(k))return "invalid_kind";url.searchParams.set("kind",k);}
 return null;
}});
// Facility settings of one module: read, and change one setting (optimistic version, reason and commandId in the body).
extraGet.push(/^M(?:21|22|23|25|27)\/facility-settings$/);
extraPost.push(/^M(?:21|22|23|25|27)\/facility-settings\/[a-z][a-z0-9_]{2,59}$/);
// The M31 settings (largest file, file types, second person of an administration step) had an API but no way in from the browser.
extraGet.push(/^M31\/facility-settings$/);
extraPost.push(/^M31\/facility-settings\/[a-z][a-z0-9_]{2,59}$/);
// ===== proxy slot M21 begin =====
// M21 procurement evidence: requisition lines, goods receipt, supplier invoice, three-way read model and PO/GRN print data models.
const m21Read=new RegExp("^M21/procurement/"+uuid+"(?:/documents/purchase-order|/goods-receipt-document/[A-Za-z0-9_.:-]{1,80})?$");
const m21Write=new RegExp("^M21/procurement/"+uuid+"/(?:lines|receipts|invoice)$");
extraGet.push(m21Read);
extraPost.push(m21Write);
// M21 extension: quotations, conflict declarations, returns, supplier documents, reports.
const m21ExtItem=new RegExp("^M21/procurement/"+uuid+"/(?:quotations|conflict-declarations|returns)$");
const m21ExtSupplier=new RegExp("^M21/procurement/suppliers/"+uuid+"/documents$");
extraGet.push(m21ExtItem,m21ExtSupplier,/^M21\/procurement\/reports\/summary$/);
extraPost.push(m21ExtItem,m21ExtSupplier);
// M21 governance: minimum-quotation policy (governed configuration), RFQ comparison, supplier contracts, budget/supplier reports, fail-closed seam status. Seam dispatch is intentionally NOT proxied.
const m21Policy=/^M21\/procurement\/policy$/;
const m21Compare=new RegExp("^M21/procurement/"+uuid+"/quotation-comparison$");
const m21Contracts=new RegExp("^M21/procurement/suppliers/"+uuid+"/contracts$");
extraGet.push(m21Policy,m21Compare,m21Contracts,/^M21\/procurement\/reports\/(?:budget-commitments|supplier-performance)$/,/^M21\/procurement\/integrations\/status$/);
extraPost.push(m21Policy,m21Contracts);
// M21 maker-checker activation of a proposed policy and governed code sets (hospital-supplied vocabularies; nothing is seeded).
const m21CodeSet="(?:URGENCY|DEPARTMENT|DELIVERY_NEED|PAYMENT_TERMS)";
const m21Code="[A-Za-z0-9][A-Za-z0-9_.-]{0,63}";
extraGet.push(/^M21\/procurement\/code-sets$/);
extraPost.push(/^M21\/procurement\/policy\/[1-9][0-9]{0,8}\/activate$/,
 new RegExp("^M21/procurement/code-sets/"+m21CodeSet+"/codes$"),
 new RegExp("^M21/procurement/code-sets/"+m21CodeSet+"/codes/"+m21Code+"/versions/[1-9][0-9]{0,8}/activate$"));
// M21 procurement office reads (ProcurementOfficeApi, GET only, m21:read checked by the service): the drawn stock office and pharmacy
// supplier, order, receipt and invoice lists. The office writes that are allowed are listed one by one further down.
const m21OfficeReads=/^M21\/procurement\/office\/(?:requisitions|orders|receipts|invoices|suppliers|quotations-overview|contracts|supplier-returns|supplier-statements|supplier-debts|three-way|budgets|supplier-categories|supplier-performance|supplier-returns-credit)$/;
extraGet.push(m21OfficeReads);
extraLimited.push(m21OfficeReads);
// M21 supplier payments and supplier documents (V620): list (m21:read, optional supplierRef) and record (m21:match / m21:qualify, checked by the service).
const m21SupplierRecords=/^M21\/procurement\/office\/(?:supplier-payments|supplier-documents)$/;
extraGet.push(m21SupplierRecords);
extraLimited.push(m21SupplierRecords);
extraPost.push(m21SupplierRecords);
extraQuery.push({test:p=>m21SupplierRecords.test(p),keys:["supplierRef"],validate:(sp,url)=>{
 const v=sp.get("supplierRef");
 if(v!==null){if(!/^[A-Za-z0-9_.:-]{1,80}$/.test(v))return "invalid_filter";url.searchParams.set("supplierRef",v);}
 return null;
}});
// M21 order delivery dates (V660), orders of a budget category and on-time delivery. Permissions (m21:read, m21:order) are checked by the service.
const m21DeliveryDates=new RegExp("^M21/procurement/office/orders/"+uuid+"/delivery-dates$");
extraGet.push(m21DeliveryDates,/^M21\/procurement\/office\/(?:budgets\/orders|delivery-performance)$/);
extraLimited.push(/^M21\/procurement\/office\/budgets\/orders$/);
extraPost.push(m21DeliveryDates);
extraQuery.push({test:p=>p==="M21/procurement/office/budgets/orders",keys:["costCentre","currency"],validate:(sp,url)=>{
 const c=sp.get("costCentre"),cur=sp.get("currency");
 if(!c||c.length>160||/[\u0000-\u001f]/.test(c)||!cur||!/^[A-Za-z]{3}$/.test(cur))return "invalid_filter";
 url.searchParams.set("costCentre",c);url.searchParams.set("currency",cur);return null;
}});
// M21 drawn procurement forms (V980, ProcurementFormsApi): supplier registration, edit, approval and change decision, statement totals,
// supplier category edit, contract extend/end, three-way match decision, order approve/reject/cancel, requisition, quotation and choice.
// Permissions, second person, facility (RLS) and idempotency are checked by the service.
const m21FormsPost=new RegExp("^M21/procurement/forms/(?:suppliers|requisitions|suppliers/"+uuid+"/(?:edit|registration|approve|change-decision|status-requests|statement-totals)"
 +"|supplier-categories/"+uuid+"/edit|contracts/"+uuid+"/(?:extend|end)|orders/"+uuid+"/(?:match|decision|cancel)|requisitions/"+uuid+"/(?:quotations|choice))$");
extraPost.push(m21FormsPost);
extraGet.push(/^M21\/procurement\/forms$/,/^M21\/procurement\/forms\/item-categories$/);
extraLimited.push(/^M21\/procurement\/forms$/);
extraQuery.push({test:p=>p==="M21/procurement/forms",keys:["kind","subjectId"],validate:(sp,url)=>{
 const k=sp.get("kind"),s=sp.get("subjectId");
 if(k!==null){if(!/^[A-Z_]{1,32}$/.test(k))return "invalid_filter";url.searchParams.set("kind",k);}
 if(s!==null){if(!new RegExp("^"+uuid+"$").test(s))return "invalid_filter";url.searchParams.set("subjectId",s);}
 return null;
}});
// Drawn supplier category and supplier return steps, and the two printed buying documents (ProcurementOfficeApi; the service checks the permission).
extraPost.push(new RegExp("^M21/procurement/office/(?:supplier-categories/"+uuid+"/state|supplier-returns/"+uuid+"/credit)$"));
// First save of the stock and buying registers (StockOfficeApi, ProcurementOfficeApi); the service checks the permission of each.
extraPost.push(/^M22\/stores\/office\/(?:temperature|donations|loans|complaints|inspections|disposals|recalls|kits)$/,/^M21\/procurement\/office\/(?:budgets|supplier-categories)$/);
// Products, quotations and batches of one supplier (ProcurementOfficeApi, m21:read).
extraGet.push(new RegExp("^M21/procurement/office/suppliers/"+uuid+"/supplied$"));
extraGet.push(new RegExp("^M21/procurement/office/documents/"+uuid+"/(?:purchase-requisition|request-for-quotation)$"));
// ===== proxy slot M21 end =====
// ===== proxy slot M22 begin =====
// M22 stores controls (lots/reorder/adjustments/transfers/issue notes/trace) and cycle counts.
const storesCode="[A-Za-z0-9_.:-]{1,80}";
const storesReads=new RegExp("^M22/stores/(?:reports/(?:reorder|expiry|returns-review|classification-review)|adjustments|stock-counts|issue-notes/"+storesCode+"|lots/"+storesCode+"/trace)$");
const storesWrites=new RegExp("^(?:M22/stores/(?:movements/"+uuid+"/custody|returns/"+uuid+"/disposition|items/"+uuid+"/(?:lots|adjustments|transfers|reorder-level)|stock-counts/"+uuid+"/adjustment|adjustments/"+uuid+"/decision)|integrations/M22/stock-counts/"+uuid+"(?:/review)?)$");
const storesLimited=/^M22\/stores\/(?:reports\/(?:reorder|expiry|returns-review)|adjustments|stock-counts)$/;
extraGet.push(storesReads);
extraPost.push(storesWrites);
extraLimited.push(storesLimited);
extraQuery.push({test:p=>p==="M22/stores/adjustments",keys:["state"],validate:(sp,url)=>{
 const st=sp.get("state");
 if(st!==null){if(!/^(?:PENDING|APPROVED|REJECTED)$/.test(st))return "invalid_state";url.searchParams.set("state",st);}
 return null;
}});
extraQuery.push({test:p=>p==="M22/stores/reports/expiry",keys:["withinDays"],validate:(sp,url)=>{
 const days=sp.get("withinDays");
 if(days!==null){if(!/^\d{1,4}$/.test(days)||Number(days)>3650)return "invalid_range";url.searchParams.append("withinDays",days);}
 return null;
}});
// M22 department stock requests (contract medicuria-operations-m22-stock-requests-v1). The service checks m22:request and unit membership, or m22:read/approve/reserve/issue/configure.
// "My request units" carries the caller's own HR token when there is one: the service reads the person's department in the staff register,
// which gives their unit (setting request_unit_from_department). Without it the service answers with the units an administrator gave.
const m22OwnUnits=/^M22\/stores\/request-units$/;
const stockReqNo="REQ-[0-9]{4,9}",stockReqUnit="[A-Z0-9_]{2,32}";
extraGet.push(new RegExp("^M22/stores/(?:short-deliveries|medicine-requests|request-unit-directory|request-units(?:/"+stockReqUnit+"/(?:members|helpers))?|reception-unit|request-catalogue|requests|requests/"+stockReqNo+"(?:/pick-suggestion)?)$"));
extraPost.push(new RegExp("^M22/stores/(?:requests|requests/"+stockReqNo+"/(?:draft|submit|cancel|receipt|head-decision|approve|reject|pick|undo-pick|issue|back-order)|short-deliveries/"+uuid+"/close|medicine-requests(?:/SR-[0-9]{3,9}/(?:decision|receipt))?|request-units/"+stockReqUnit+"/members)$"));
extraLimited.push(/^M22\/stores\/(?:request-catalogue|requests|short-deliveries|medicine-requests|issued-lines)$/);
extraGet.push(/^M22\/stores\/issued-lines$/);
// The stock a department holds and its book (V1850): what it holds now, the lines of the book page by page, and a line a member writes (used, sent back,
// expired, counted). The service checks m22:request and membership of the unit; the stock office reads every unit.
const m22DepartmentBook=new RegExp("^M22/stores/department-stock/"+stockReqUnit+"/movements$");
extraGet.push(new RegExp("^M22/stores/department-stock/"+stockReqUnit+"(?:/movements)?$"));
extraPost.push(m22DepartmentBook);
// The head of department sets the levels of one article (V1851). The doses themselves arrive from the clinical service, never through this proxy.
extraPost.push(new RegExp("^M22/stores/department-stock/"+stockReqUnit+"/article-settings$"));
extraLimited.push(m22DepartmentBook);
extraQuery.push({test:p=>m22DepartmentBook.test(p),keys:["itemKey"],validate:(sp,url)=>{
 const key=sp.get("itemKey");
 if(key!==null){if(key.length>200||!/^(?:ITEM|MED):.{1,190}$/.test(key))return "invalid_filter";url.searchParams.set("itemKey",key);}
 return null;
}});
extraQuery.push({test:p=>p==="M22/stores/medicine-requests",keys:["scope"],validate:(sp,url)=>{
 const scope=sp.get("scope");if(scope!=="mine"&&scope!=="queue")return "invalid_filter";url.searchParams.set("scope",scope);return null;
}});
extraQuery.push({test:p=>p==="M22/stores/requests",keys:["scope","unit","status","q"],validate:(sp,url)=>{
 const scope=sp.get("scope"),unit=sp.get("unit"),st=sp.get("status"),q=sp.get("q");
 if(scope!=="mine"&&scope!=="queue")return "invalid_filter";url.searchParams.set("scope",scope);
 if(unit!==null){if(!/^[A-Z0-9_]{2,32}$/.test(unit))return "invalid_filter";url.searchParams.set("unit",unit);}
 if(st!==null){if(!/^(?:DRAFT|HEAD_APPROVAL|SUBMITTED|APPROVED|REJECTED|PICKED|ISSUED|PART_ISSUED|RECEIVED|CANCELLED)$/.test(st))return "invalid_state";url.searchParams.set("status",st);}
 if(q!==null){if(q.length>80)return "invalid_filter";url.searchParams.set("q",q);}
 return null;
}});
extraQuery.push({test:p=>p==="M22/stores/request-catalogue",keys:["q"],validate:(sp,url)=>{
 const q=sp.get("q");if(q!==null){if(q.length>80)return "invalid_filter";url.searchParams.set("q",q);}return null;
}});
// M22 stores office reads (StockOfficeApi, GET only, the service checks m22:read or the listed permission): the drawn stock office lists,
// barcode lookup, KPIs, ledger and an item's stock card. No office write is proxied here.
const m22OfficeLists=/^M22\/stores\/office\/(?:items-overview|stores-bins|ledger|batch-reconciliation|transfers|held-batches|counts|ward-consumption|controlled|audit|temperature|par-levels|kits|donations|loans|complaints|inspections|disposals|recalls|intake-holds|count-plan|count-freezes)$/;
const m22StockCard=new RegExp("^M22/stores/office/items/"+uuid+"/stock-card$");
extraGet.push(m22OfficeLists,m22StockCard,/^M22\/stores\/office\/(?:barcode|kpis|topup-days|periods|periods\/checklist)$/);
// Store of each bin, for the drawn Store filters (round 3, 2026-12-19).
extraGet.push(/^M22\/stores\/office\/bin-stores$/);
extraLimited.push(m22OfficeLists,m22StockCard);
// Month close and sign (StockOfficeApi POST /periods/close and /periods/sign; the service checks the permission, the version and the second signer).
extraPost.push(/^M22\/stores\/office\/periods\/(?:close|sign)$/);
extraQuery.push({test:p=>p==="M22/stores/office/barcode",keys:["code"],validate:(sp,url)=>{
 const c=sp.get("code");
 if(c===null||!/^[A-Za-z0-9_.:\/-]{1,160}$/.test(c))return "invalid_filter";url.searchParams.set("code",c);
 return null;
}});
extraQuery.push({test:p=>p==="M22/stores/office/ledger",keys:["itemId","lot"],validate:(sp,url)=>{
 const item=sp.get("itemId"),lot=sp.get("lot");
 if(item!==null){if(!new RegExp("^"+uuid+"$").test(item))return "invalid_filter";url.searchParams.set("itemId",item);}
 if(lot!==null){if(!/^[A-Za-z0-9_.:-]{1,80}$/.test(lot))return "invalid_filter";url.searchParams.set("lot",lot);}
 return null;
}});
// M22 stock office commands (StockOfficeCommandsApi): stores journal preview/post to finance, variance reasons, below-par request,
// "Create requisition for all" (preview and raise) and an item's cost centre. Permissions (m22:read, m22:adjust, m22:count/issue,
// m22:request or m22:reorder, m21:create) are checked by the service.
const m22Journal=/^M22\/stores\/office\/(?:journal|journal\/postings)$/;
extraGet.push(m22Journal,/^M22\/stores\/office\/(?:variance-reasons|reorder\/requisitions\/preview)$/);
extraLimited.push(/^M22\/stores\/office\/variance-reasons$/);
extraPost.push(/^M22\/stores\/office\/(?:journal\/post|variance-reasons|par-levels\/request-below-par|reorder\/requisitions)$/,
 new RegExp("^M22/stores/office/items/"+uuid+"/cost-centre$"));
extraQuery.push({test:p=>m22Journal.test(p),keys:["month"],validate:(sp,url)=>{
 const m=sp.get("month");
 if(m!==null){if(!/^\d{4}-\d{2}(?:-01)?$/.test(m))return "invalid_period";url.searchParams.set("month",m);}
 return null;
}});
extraQuery.push({test:p=>p==="M22/stores/office/variance-reasons",keys:["kind","all"],validate:(sp,url)=>{
 const k=sp.get("kind"),all=sp.get("all");
 if(k!=="COUNT"&&k!=="WARD_CONSUMPTION")return "invalid_filter";url.searchParams.set("kind",k);
 if(all!==null){if(all!=="true"&&all!=="false")return "invalid_filter";url.searchParams.set("all",all);}
 return null;
}});
// Linked records of one stock record (StockLinkedRecordsApi GET /linked-records, read only; the service checks m22:read and m21:read for buying links).
extraGet.push(/^M22\/stores\/office\/linked-records$/);
extraQuery.push({test:p=>p==="M22/stores/office/linked-records",keys:["kind","ref"],validate:(sp,url)=>{
 const k=sp.get("kind"),r=sp.get("ref");
 if(k===null||!/^(?:REQUISITION|ORDER|RECEIPT|RETURN|REQUEST|ISSUE)$/.test(k))return "invalid_filter";
 if(r===null||!/^[A-Za-z0-9_.:\/-]{1,160}$/.test(r))return "invalid_filter";
 url.searchParams.set("kind",k);url.searchParams.set("ref",r);return null;
}});
// Drawn stock office figures (StockOfficeReadsApi, S315 to S377): reconciliations, batches in every state, reorder suggestions,
// count sheets, approvals, losses, report tabs, list totals, supplier scores and balance. The service checks m22:read (m21:read for
// buying figures); every list answers with the total of all records and one page, so nothing is capped silently.
const m22OfficeReads=/^M22\/stores\/office\/(?:reconciliations\/(?:three-way-match|ward-consumption|controlled-register|supplier-statements|stock-and-accounts|batch-trace)|batches|reorder-suggestions|count-sheets|approvals|currency-names|losses|reports\/(?:stock|usage|expiry|requests|buying)|list-totals|supplier-scores|supplier-balance)$/;
extraGet.push(m22OfficeReads);
extraLimited.push(/^M22\/stores\/office\/(?:reconciliations\/[a-z-]+|batches|reorder-suggestions|count-sheets|supplier-scores)$/);
extraQuery.push({test:p=>/^M22\/stores\/office\/(?:reconciliations\/[a-z-]+|batches)$/.test(p),keys:["state","view","q"],validate:(sp,url)=>{
 const st=sp.get("state"),v=sp.get("view"),q=sp.get("q");
 if(st!==null){if(!/^(?:WAITING|BALANCED|DIFFERENCE|REASON_RECORDED)$/.test(st))return "invalid_state";url.searchParams.set("state",st);}
 if(v!==null){if(!/^(?:ALL|AVAILABLE|EXPIRED|EXPIRING|QUARANTINE|RECALLED|HELD|CONTROLLED)$/.test(v))return "invalid_filter";url.searchParams.set("view",v);}
 if(q!==null){if(q.length>80)return "invalid_filter";url.searchParams.set("q",q);}
 return null;
}});
extraQuery.push({test:p=>p==="M22/stores/office/losses",keys:["month"],validate:(sp,url)=>{
 const m=sp.get("month");
 if(m!==null){if(!/^\d{4}-\d{2}$/.test(m))return "invalid_period";url.searchParams.set("month",m);}
 return null;
}});
extraQuery.push({test:p=>p==="M22/stores/office/list-totals",keys:["list"],validate:(sp,url)=>{
 const l=sp.get("list");
 if(l===null||!/^[a-z-]{2,40}$/.test(l))return "invalid_filter";url.searchParams.set("list",l);return null;
}});
extraQuery.push({test:p=>p==="M22/stores/office/supplier-balance",keys:["supplierId"],validate:(sp,url)=>{
 const s=sp.get("supplierId");
 if(s===null||!new RegExp("^"+uuid+"$").test(s))return "invalid_filter";url.searchParams.set("supplierId",s);return null;
}});
// Supplier invoice with its lines (StockOfficeReadsApi POST /invoices/{itemId}; the service checks m21:order and the commandId).
extraPost.push(new RegExp("^M22/stores/office/invoices/"+uuid+"$"));
// Steps on the drawn stock pages (StockOfficeApi POST; the service checks the permission, the facility, the second person and the commandId):
// use this batch first, donation decision, quarantine release or refusal, temperature excursion and its decision, recall close, count freeze.
extraPost.push(new RegExp("^M22/stores/office/(?:lots/use-first|excursions|count-freezes|count-freezes/"+uuid+"/end|donations/"+uuid+"/decision|intake-holds/"+uuid+"/decision|recalls/"+uuid+"/(?:close|answers|excursion-decision))$"));
// Open recalls of the batches the caller's own departments received (StockOfficeApi GET, m22:request).
extraGet.push(/^M22\/stores\/office\/recalls\/department$/);
// Printed store documents and the movements of a month for the accounts (StockOfficeApi GET, m22:read).
extraGet.push(/^M22\/stores\/office\/(?:print-document|periods\/export)$/);
extraQuery.push({test:p=>p==="M22/stores/office/print-document",keys:["kind","key"],validate:(sp,url)=>{
 const k=sp.get("kind"),r=sp.get("key");
 if(k===null||!/^(?:STOCK_CARD|TEMPERATURE_LOG|RECALL_NOTICE|TRANSFER_NOTE|RETURN_NOTE|ADJUSTMENT|DISPOSAL_CERTIFICATE)$/.test(k))return "invalid_filter";
 if(r===null||!/^[A-Za-z0-9_.:\/-]{1,160}$/.test(r))return "invalid_filter";
 url.searchParams.set("kind",k);url.searchParams.set("key",r);return null;
}});
extraQuery.push({test:p=>/^M22\/stores\/office\/periods\/(?:checklist|export)$/.test(p),keys:["month"],validate:(sp,url)=>{
 const m=sp.get("month");
 if(m===null||!/^\d{4}-\d{2}(?:-\d{2})?$/.test(m))return "invalid_period";url.searchParams.set("month",m);return null;
}});
extraLimited.push(new RegExp("^M22/stores/lots/"+storesCode+"/trace$"));
// Opening stock from Excel (V1870): the template, the check of a filled file (writes nothing), sending it in, the files sent and their lines, and the
// decision of a leader. The file travels as base64 in the JSON body. The service checks m22:receive to send, the leader jobs the hospital picked to apply.
const m22OpeningFile=/^M22\/stores\/opening-stock(?:\/check)?$/;
const m22OpeningDecision=new RegExp("^M22/stores/opening-stock/"+uuid+"/decision$");
const m22OpeningLines=new RegExp("^M22/stores/opening-stock/"+uuid+"/lines$");
/** Reading and applying a file of several thousand lines takes longer than a click: these three wait up to a minute. A lost answer is safe, the same command answers the first answer. */
const m22OpeningSlow=(p:string)=>m22OpeningFile.test(p)||m22OpeningDecision.test(p);
extraGet.push(/^M22\/stores\/opening-stock(?:\/template)?$/,new RegExp("^M22/stores/opening-stock/"+uuid+"(?:/lines)?$"));
extraPost.push(m22OpeningFile,m22OpeningDecision);
extraLimited.push(/^M22\/stores\/opening-stock$/,m22OpeningLines);
extraQuery.push({test:p=>m22OpeningLines.test(p),keys:["offset"],validate:(sp,url)=>{
 const o=sp.get("offset");
 if(o!==null){if(!/^\d{1,5}$/.test(o)||Number(o)>20000)return "invalid_range";url.searchParams.set("offset",o);}
 return null;
}});
// ===== proxy slot M22 end =====
// ===== proxy slot M23 begin =====
// M23 holds, asset history, calibration, work-order costs/parts/service refs, occurrence link/completion and reports.
const m23Maint="^M23/maintenance/";
const m23ExtraRead=new RegExp(m23Maint+"(?:holds|technicians|reports/lifecycle|reports/availability|assets/"+uuid+"/history|work-orders/"+uuid+"/parts)$");
const m23ExtraWrite=new RegExp(m23Maint+"(?:assets/"+uuid+"/(?:holds|calibrations)|holds/"+uuid+"/release|work-orders/"+uuid+"/(?:service-references|costs|parts)|occurrences/"+uuid+"/(?:work-order|completion))$");
extraGet.push(m23ExtraRead);
extraPost.push(m23ExtraWrite);
// PA-05/PA-12: M23-S03 maintenance plans. Propose a plan or a new version (m23:pm_propose), the second-person decision (m23:pm_approve,
// maker-checker refused by the service) and the planner's generate/escalate runs (m23:pm_plan_run). The service enforces every permission.
extraPost.push(new RegExp(m23Maint+"(?:plans|plans/"+uuid+"/versions|plans/"+uuid+"/versions/[1-9][0-9]{0,5}/decision|planner/(?:generate|escalate))$"));
extraLimited.push(/^M23\/maintenance\/(?:holds|reports\/availability|assets\/[^/]+\/history|work-orders\/[^/]+\/parts)$/);
extraQuery.push({test:p=>p==="M23/maintenance/holds",keys:["activeOnly"],validate:(sp,url)=>{
 const a=sp.get("activeOnly");
 if(a!==null){if(a!=="true"&&a!=="false")return "invalid_filter";url.searchParams.set("activeOnly",a);}
 return null;
}});
extraQuery.push({test:p=>p==="M23/maintenance/reports/availability",keys:["from","to"],validate:(sp,url)=>{
 const f=sp.get("from"),t=sp.get("to");
 if(!f||!t||!isoInstant.test(f)||!isoInstant.test(t))return "invalid_range";
 url.searchParams.set("from",f);url.searchParams.set("to",t);
 return null;
}});
// ===== proxy slot M23 end =====
// ===== proxy slot M25 begin =====
// M25 transport board and trip timeline (read-only).
const m25Reads=new RegExp("^M25/transport/(?:board|trips/"+uuid+"/timeline)$");
extraGet.push(m25Reads);
extraLimited.push(m25Reads,/^M25\/transport\/reports\/utilization$/);
extraQuery.push({test:p=>p==="M25/transport/board",keys:["staleAfterMinutes"]});
// M25 execution and exceptions: driver dispatch response, trip event log, exception raise/resolve/list. The GPS callback is NOT proxied.
const m25Trip="^M25/transport/trips/"+uuid+"/";
const m25Writes=new RegExp(m25Trip+"(?:dispatch-response|events|exceptions)$|^M25/transport/exceptions/"+uuid+"/resolve$");
const m25ExtraReads=new RegExp(m25Trip+"events$|^M25/transport/exceptions$");
extraGet.push(m25ExtraReads);
extraLimited.push(m25ExtraReads);
extraPost.push(m25Writes);
// M25 fleet, vehicle checks and trip cost decisions (V622, TransportFleetApi): lists (m25:read) and writes (checked by the service).
const m25FleetLists=/^M25\/transport\/(?:vehicles|vehicle-checks|costs)$/;
const m25FleetWrites=new RegExp("^M25/transport/(?:vehicles|vehicle-checks)$|^M25/transport/(?:vehicles|vehicle-checks)/"+uuid+"/step$|^M25/transport/costs/"+uuid+"/decision$");
extraGet.push(m25FleetLists);
extraLimited.push(m25FleetLists);
extraPost.push(m25FleetWrites);
extraQuery.push({test:p=>p==="M25/transport/exceptions",keys:["state","tripId"],validate:(sp,url)=>{
 const st=sp.get("state"),trip=sp.get("tripId");
 if(st!==null){if(!/^(?:OPEN|CLOSED|ALL)$/.test(st))return "invalid_state";url.searchParams.set("state",st);}
 if(trip!==null){if(!new RegExp("^"+uuid+"$").test(trip))return "invalid_filter";url.searchParams.set("tripId",trip);}
 return null;
}});
// PA-13 / PA-15: trip cost references (m25:cost, enforced by the service) and the vehicle utilisation report (bounded range, at most 366 days).
extraPost.push(new RegExp(m25Trip+"costs$"));
extraGet.push(/^M25\/transport\/reports\/utilization$/);
extraQuery.push({test:p=>p==="M25/transport/reports/utilization",keys:["from","to"],validate:(sp,url)=>{
 const f=sp.get("from"),t=sp.get("to");
 if(!f||!t||!isoInstant.test(f)||!isoInstant.test(t))return "invalid_range";
 url.searchParams.set("from",f);url.searchParams.set("to",t);
 return null;
}});
// M25 drawn transport registers (V920, TransportRegisterApi): one screen's cases, one case's steps, a new case, a drawn step (checked by the service).
const m25RegisterLists=/^M25\/transport\/registers\/(?:trequest|assign|trips|exceptions)$/;
extraGet.push(m25RegisterLists,new RegExp("^M25/transport/registers/cases/"+uuid+"(?:/steps)?$"));
extraLimited.push(m25RegisterLists);
extraPost.push(new RegExp("^M25/transport/vehicles/"+uuid+"/availability$"));
extraPost.push(/^M25\/transport\/registers\/cases$/,new RegExp("^M25/transport/registers/cases/"+uuid+"/step$"));
// ===== proxy slot M25 end =====
// ===== proxy slot M29 begin =====
// M29 in-force publication read model (read-only; publish, rollback and decisions stay on the generic item routes).
const m29InForce=/^M29\/publications\/in-force$/;
extraGet.push(m29InForce);
// M29 hierarchy tree and change impact read models (read-only).
const m29Hierarchy=/^M29\/hierarchy$/;
const m29Impact=new RegExp("^M29/items/"+uuid+"/impact$");
extraGet.push(m29Hierarchy,m29Impact);
// M29 shared facility profile: read by any admitted staff member, changed by PUT with m29:settings_manage (checked by the service).
const m29Profile=/^M29\/facility-profile$/;
const m29ProfileHistory=/^M29\/facility-profile\/history$/;
extraGet.push(m29Profile,m29ProfileHistory);
extraLimited.push(m29ProfileHistory);
// M29 changes of the profile that wait for another person: read, propose, and decide one (the service checks who may, and never the author).
const m29ProfileChanges=/^M29\/facility-profile\/changes$/;
extraGet.push(m29ProfileChanges);
extraPost.push(m29ProfileChanges,new RegExp("^M29/facility-profile/changes/"+uuid+"/decision$"));
// M29 settings: who approves a change of the configuration and of the profile.
extraGet.push(/^M29\/facility-settings$/);
// Who changed which setting, over every module the person may read: a module, a period, a person and a page.
extraGet.push(/^facility-settings\/history$/);
extraLimited.push(/^facility-settings\/history$/);
extraQuery.push({test:p=>p==="facility-settings/history",keys:["module","from","to","staff","offset"],validate:(sp,url)=>{
 for(const [k,ok] of [["module",/^M\d{2}$/],["from",isoInstant],["to",isoInstant],["staff",new RegExp("^"+uuid+"$")],["offset",/^\d{1,6}$/]] as [string,RegExp][]){
  const v=sp.get(k);
  if(v===null)continue;
  if(!ok.test(v))return "invalid_filter";
  url.searchParams.set(k,v);
 }
 return null;
}});
extraPost.push(/^M29\/facility-settings\/[a-z][a-z0-9_]{2,59}$/);
// M29 display profile: hospital name and print identity for any signed-in member of the facility. GET only, no query; the service scopes it to the token's facility.
const m29ProfileDisplay=/^M29\/facility-profile\/display$/;
extraGet.push(m29ProfileDisplay);
// M29 hospital areas: the active list for any signed-in member (GET, no query), the administrator view with its version (GET settings,
// m29:read) and the change of the whole list (POST, m29:settings_manage, optimistic version, reason and commandId). The service checks each.
const m29Areas=/^M29\/hospital-areas$/;
extraGet.push(m29Areas,/^M29\/hospital-areas\/settings$/);
extraPost.push(m29Areas);
// M29 emergency status (read by any signed-in member; declare/stand down by POST) and the mass-casualty board (list by incident, record, commands).
extraGet.push(/^M29\/emergency-status$/,/^M29\/emergency-status\/history$/,/^M29\/casualties$/,new RegExp("^M29/casualties/"+uuid+"/events$"));
extraPost.push(/^M29\/emergency-status$/,/^M29\/casualties$/,new RegExp("^M29/casualties/"+uuid+"/commands$"));
extraQuery.push({test:p=>p==="M29/casualties",keys:["incident"]});
// ===== proxy slot M29 end =====
// ===== proxy slot M31 begin =====
// M31 retention review: read-only catalogue and review-due views (no deletion route is proxied).
const m31Retention=/^M31\/retention\/(?:review-due|catalogue)$/;
extraGet.push(m31Retention);
extraLimited.push(m31Retention);
// M31 template designer storage and the e-signature request (fails closed without a configured provider).
const m31Definition=new RegExp("^M31/templates/"+uuid+"/definition$");
const m31SignatureRequest=new RegExp("^M31/items/"+uuid+"/signature-requests$");
extraGet.push(m31Definition);
extraPost.push(m31Definition,m31SignatureRequest);
// The usual templates of a new hospital: the list, and the two presses (prepare, then publish by another person).
extraGet.push(/^M31\/usual-templates$/);
extraPost.push(/^M31\/usual-templates\/(?:prepare|publish)$/);
// M31-S04 document content, M31-S05 review/signature/amendment and M31-S06 archive/print release; only paging and status reach the query string.
const m31Archive=/^M31\/documents$/;
const m31Content=new RegExp("^M31/documents/"+uuid+"/content$");
extraGet.push(m31Archive,m31Content,new RegExp("^M31/documents/"+uuid+"$"));
extraPost.push(m31Content,new RegExp("^M31/documents/"+uuid+"/(?:print-releases|signing-reviews|signatures|amendments|native-signatures|countersigning-reviews|countersignatures)$"));
// Internal signatures: keys of signers, verification and revocation.
const m31Keys=/^M31\/(?:signer-credentials|signing-settings)$/;
extraGet.push(m31Keys,/^M31\/print-branding$/,new RegExp("^M31/documents/"+uuid+"/signatures$"));
// M31 prints today (counts only): the reception "Documents printed today, from this desk" chart.
extraGet.push(/^M31\/documents\/prints\/summary$/);
extraPost.push(m31Keys,/^M31\/(?:print-settings|signing-settings\/[1-9][0-9]{0,8}\/decision)$/,new RegExp("^M31/signer-credentials/"+uuid+"/(?:decision|revocation)$"),new RegExp("^M31/signatures/"+uuid+"/revocation$"));
extraLimited.push(m31Archive);
extraQuery.push({test:p=>m31Archive.test(p),keys:["status","offset"],validate:(sp,url)=>{
 const status=sp.get("status"),offset=sp.get("offset");
 if(status!==null){if(!/^DOCUMENT_[A-Z]{1,20}$/.test(status))return "invalid_state";url.searchParams.set("status",status);}
 if(offset!==null){if(!/^\d{1,6}$/.test(offset))return "invalid_limit";url.searchParams.set("offset",offset);}
 return null;
}});
extraQuery.push({test:p=>p==="M31/documents/prints/summary",keys:["from","to"],validate:(sp,url)=>{
 const iso=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;
 const from=sp.get("from"),to=sp.get("to");
 if(!from||!to||!iso.test(from)||!iso.test(to))return "invalid_window";
 url.searchParams.set("from",from);url.searchParams.set("to",to);
 return null;
}});
// M31 general print releases (V960): any printed document records its copy number and verification code; the history of one document.
extraPost.push(/^M31\/print-releases$/);
extraGet.push(/^M31\/print-releases$/);
extraQuery.push({test:p=>p==="M31/print-releases",keys:["documentKind","documentRef"],validate:(sp,url)=>{
 const k=sp.get("documentKind")??"",r=sp.get("documentRef")??"";
 if(!/^[A-Z][A-Z0-9_]{1,47}$/.test(k)||!/^[A-Za-z0-9._:-]{1,120}$/.test(r))return "invalid_print_release";
 url.searchParams.set("documentKind",k);url.searchParams.set("documentRef",r);
 return null;
}});
// Drawing 15 record pages (V1240): attachments and corrections of an administration record; the file of one attachment.
const adminRecord="admin-records/[a-z][a-z0-9-]{1,47}/[A-Za-z0-9._:|-]{1,80}";
const adminRecordFile=new RegExp("^"+"(?:"+adminRecord+"|governance/records/director-(?:approvals|supplies|incidents|reports|account)/[A-Za-z0-9._:|-]{1,120})/attachments/"+uuid+"$"); // also the director record pages (governance, V1240 store)
const adminRecordAttach=new RegExp("^"+"(?:"+adminRecord+"|governance/records/director-(?:approvals|supplies|incidents|reports|account)/[A-Za-z0-9._:|-]{1,120})/attachments$");
extraGet.push(new RegExp("^"+adminRecord+"$"),adminRecordFile);
extraPost.push(adminRecordAttach,new RegExp("^"+adminRecord+"/corrections$"));
// Drawn steps with no module service (V1241).
extraGet.push(/^admin-registers\/[a-z][a-z0-9-]{1,47}\/steps$/);
extraPost.push(/^admin-registers\/[a-z][a-z0-9-]{1,47}\/[A-Za-z0-9._:-]{1,80}\/steps$/);
// Document store (operations V1140, owner decision 19 Dec 2026): images and attachments kept on the hospital backup drive or server.
// List (owner and subject only), store (base64 body, the service checks the size setting) and download one file (hash checked upstream).
const documentStoreFile=new RegExp("^documents/"+uuid+"/file$");
extraGet.push(/^documents$/,documentStoreFile);
extraPost.push(/^documents$/);
extraQuery.push({test:p=>p==="documents",keys:["owner","subject"],validate:(sp,url)=>{
 const o=sp.get("owner")??"",s=sp.get("subject")??"";
 if(!/^[a-z][a-z-]{1,31}$/.test(o)||!/^[A-Za-z0-9._:|-]{1,120}$/.test(s))return "invalid_document";
 url.searchParams.set("owner",o);url.searchParams.set("subject",s);
 return null;
}});
// ===== proxy slot M31 end =====
// ===== proxy slot M27 begin =====
// M27 mortuary: P17 custody/release record data model (SAMPLE_ONLY) and the counts-only register summary. Both are read-only; no issue, print-confirm or signing route is proxied.
const m27ReleaseRecord=new RegExp("^M27/cases/"+uuid+"/release-record$");
const m27Summary=/^M27\/cases\/reports\/summary$/;
extraGet.push(m27ReleaseRecord,m27Summary);
// Read-only pick lists for the intake and custody forms (on-shift receivers; decedents with current intake proofs).
extraGet.push(/^M27\/(?:custody-receivers|intake-candidates)$/);
// Evidence already in force that the next step (or an intake) can use, so the officer picks it; and the non-clinical mortality reference of a decedent. Read only.
extraGet.push(new RegExp("^M27/cases/"+uuid+"/evidence-options$"),new RegExp("^M27/decedents/"+uuid+"/(?:intake-evidence|mortality-reference)$"));

// ===== proxy slot M27 end =====
// ===== proxy slot M14 begin =====
// M14 surgery (built at the product owner's direction; Issue #71 review pending): the documented M14Api routes only. Consent proofs and config issuance are not writable here beyond the maker-checker endpoints.
const m14Case="^M14/cases/"+uuid;
const m14Reads=new RegExp("^M14/(?:config|config/status|cases|handovers/incoming|handovers/receivers)$|"+m14Case+"$");
const m14Writes=new RegExp("^M14/(?:config|config/decision|cases)$|"+m14Case+"/(?:schedule|cancel|checklist|exceptions|exception-approvals|readiness|start|anaesthesia|intraop|outcome|closure|recovery|handover(?:/acknowledge)?)$");
extraGet.push(m14Reads);
extraPost.push(m14Writes,new RegExp(m14Case.replace(/^\^?/,"^")+"/operative-summary(?:/signatures)?$"));
extraGet.push(new RegExp(m14Case.replace(/^\^?/,"^")+"/operative-summary$"));
extraLimited.push(/^M14\/cases$/);
// Patients sent to theatre by the ward or the emergency department (M14WardLinkApi, contract medicuria-m14-ward-links-v1): the waiting
// requests, and closing one; for the ward, the theatre cases of one patient (medicines given, orders) and its "Before theatre" form.
// Sending a request is done by the services themselves, so it is not open here.
extraGet.push(new RegExp("^M14/patients/"+uuid+"/cases$"));
// A stay ends with an operation still booked: the list, and asking theatre to cancel (M14StayEndApi).
extraGet.push(new RegExp("^M14/patients/"+uuid+"/still-booked$"));
// What a record holds before a merge closes it (contract medicuria-merge-check-v1): numbers only.
extraGet.push(new RegExp("^M(?:14|25)/merge-check/"+uuid+"$"));
extraPost.push(new RegExp("^M14/cases/"+uuid+"/stay-ended$"));
extraPost.push(new RegExp(m14Case.replace(/^\^?/,"^")+"/ward-preparation$"));
extraGet.push(/^M14\/theatre-requests$/);
extraPost.push(new RegExp("^M14/theatre-requests/"+uuid+"/close$"));
// M14 theatre sterilisation (contracts/openapi/medicuria-m14-cssd-v1.json): sets, cycles, sterilisers, biological tests, the sets of a case, and the M14 facility settings.
const m14CssdReads=new RegExp("^M14/cssd/(?:sets|cycles|sterilisers|biological-tests|equipment-records)$|^M14/cssd/(?:sets|cycles)/"+uuid+"$|"+m14Case+"/sets$|^M14/facility-settings$");
const m14CssdWrites=new RegExp("^M14/cssd/(?:sets|cycles|sterilisers|biological-tests)$|^M14/cssd/sets/"+uuid+"/advance$|^M14/cssd/cycles/"+uuid+"/(?:values|release|recall)$|^M14/cssd/sterilisers/"+uuid+"/(?:daily-test|service|asset)$|"+m14Case+"/sets$|^M14/facility-settings/[a-z][a-z0-9_]{2,59}$");
extraGet.push(m14CssdReads);
extraPost.push(m14CssdWrites);
// M14 settings second person (V1070): decide a proposed change; the service refuses the proposer (second_person_required).
extraPost.push(new RegExp("^M14/facility-settings/proposals/"+uuid+"/decision$"));
// Drawing 17 settings: M25 two-person settings (register_single_person_allowed, vehicle_check_before_dispatch) are decided by another person.
extraPost.push(new RegExp("^M25/facility-settings/proposals/"+uuid+"/decision$"));
// Putting a device in service without a second person (M29 device_enrolment_needs_second_person) is itself decided by another person.
extraPost.push(new RegExp("^M29/facility-settings/proposals/"+uuid+"/decision$"));
// Changes of settings that wait for a second person, over every module the person may change (V1666); no filter.
extraGet.push(/^facility-settings\/proposals$/);
// Switching off a second-person rule waits for another person in every module; M15 and M19 are decided through their own proxies.
extraPost.push(new RegExp("^M(?:21|22|23|27|31)/facility-settings/proposals/"+uuid+"/decision$"));
extraLimited.push(/^M14\/cssd\/(?:sets|cycles)$/);
// M14 case incidents and implants and their registers (contracts/openapi/medicuria-m14-case-records-v1.json).
const m14CaseRecordReads=new RegExp(m14Case+"/(?:incidents|implants|times|preop-assessments|operative-notes|medications)$|^M14/registers/(?:incidents|implants)$");
const m14CaseRecordWrites=new RegExp(m14Case+"/(?:incidents|implants|times|preop-assessments|operative-notes|medications)$|"+m14Case+"/operative-notes/"+uuid+"/sign$");
extraGet.push(m14CaseRecordReads);
extraPost.push(m14CaseRecordWrites);
extraLimited.push(/^M14\/registers\/(?:incidents|implants)$/);
// The sterilisation register pages cycles with offset (M14CssdService.listCycles, 0..1 000 000), checked before the state.
extraQuery.push({test:p=>p==="M14/cssd/cycles",keys:["state","offset"],validate:(sp,url)=>{
 const offset=sp.get("offset");
 if(offset!==null){if(!/^\d{1,7}$/.test(offset)||Number(offset)>1_000_000)return "invalid_offset";url.searchParams.set("offset",offset);}
 const state=sp.get("state");
 if(state===null)return null;
 if(!/^[A-Z_]{2,20}$/.test(state))return "invalid_state";
 url.searchParams.set("state",state);
 return null;
}});
extraQuery.push({test:p=>p==="M14/cssd/sets",keys:["state"],validate:(sp,url)=>{
 const state=sp.get("state");
 if(state===null)return null;
 if(!/^[A-Z_]{2,20}$/.test(state))return "invalid_state";
 url.searchParams.set("state",state);
 return null;
}});
extraQuery.push({test:p=>p==="M14/config",keys:["kind"],validate:(sp,url)=>{
 const kind=sp.get("kind");
 if(kind===null)return null;
 if(!/^[A-Z_]{2,40}$/.test(kind))return "invalid_kind";
 url.searchParams.set("kind",kind);
 return null;
}});
extraQuery.push({test:p=>p==="M14/cases",keys:["state","from","to","offset"],validate:(sp,url)=>{
 const state=sp.get("state"),from=sp.get("from"),to=sp.get("to"),offset=sp.get("offset");
 // offset pages the operation register past the first page (M14Api, 0..1 000 000).
 if(offset!==null){if(!/^\d{1,7}$/.test(offset)||Number(offset)>1_000_000)return "invalid_offset";url.searchParams.set("offset",offset);}
 if(state!==null){if(!/^[A-Z_]{2,30}$/.test(state))return "invalid_state";url.searchParams.set("state",state);}
 for(const [key,value] of [["from",from],["to",to]] as const){
  if(value===null)continue;
  if(!isoInstant.test(value))return "invalid_range";
  url.searchParams.set(key,value);
 }
 return null;
}});
// ===== proxy slot M14 end =====
// ===== proxy slot governance begin =====
// Director governance (contracts/openapi/medicuria-director-governance-v1.yaml, V610): complaints, follow-up actions, budgets. The service checks gov:* permissions.
extraGet.push(/^governance\/(?:complaints|actions|budgets)$/);
// The open ones on their own, so that a long list of finished ones never hides them.
extraQuery.push({test:p=>p==="governance/actions"||p==="governance/complaints",keys:["state"],validate:(sp,url)=>{const v=sp.get("state");
 if(v!==null){if(!/^(?:OPEN|DONE|ASSIGNED|ANSWERED|CLOSED)$/.test(v))return "invalid_state";url.searchParams.set("state",v);}return null;}});
extraPost.push(new RegExp("^governance/(?:complaints|actions|budgets)$|^governance/complaints/"+uuid+"/(?:assign|answer|close)$|^governance/actions/"+uuid+"/done$"));
// Approvals policy (two-signature limit, read-only). The approvals inbox has its own route (/api/operations/approvals-inbox) because it also carries the HR token.
extraGet.push(/^governance\/approvals-policy$/);
// V1220: announcements, acting director, the director's own account (added to, never edited).
extraGet.push(/^governance\/(?:announcements|delegations|account-entries|reports)$/);
extraPost.push(new RegExp("^governance/(?:announcements|delegations|account-entries|reports)$|^governance/reports/"+uuid+"/(?:approve|refuse|sent)$|^governance/delegations/"+uuid+"/end$|^governance/account-entries/"+uuid+"/(?:confirm|refuse)$"));
// Director money summary (M19 through MoneyFigures) and the attachments of director record pages (V1240 store).
extraGet.push(/^governance\/money-(?:summary|by-method)$/);
// Register of decisions (from,to), follow-up actions of one item (subjectRef) and Ask for more (V1222).
extraGet.push(/^governance\/decisions$/,/^governance\/actions\/for$/);
extraPost.push(/^governance\/info-requests$/);
extraQuery.push({test:p=>p==="governance/decisions",keys:["from","to"],validate:(sp,url)=>{const f=sp.get("from"),t=sp.get("to");if(!f||!t||!isoInstant.test(f)||!isoInstant.test(t))return "invalid_range";url.searchParams.set("from",f);url.searchParams.set("to",t);return null;}});
extraQuery.push({test:p=>p==="governance/actions/for",keys:["subjectRef"],validate:(sp,url)=>{const v=sp.get("subjectRef");if(!v||!/^[A-Z0-9]{2,4}:[A-Z_]{2,30}:[A-Za-z0-9._-]{1,80}$/.test(v))return "invalid_filter";url.searchParams.set("subjectRef",v);return null;}});
// The director decides an M21 requisition above the two-signature limit with a first signature (ApprovalsInboxApi; m21:approve, never the requester).
extraPost.push(new RegExp("^M21/procurement/requisitions/"+uuid+"/first-signature$"));
extraQuery.push({test:p=>p==="governance/money-summary"||p==="governance/money-by-method",keys:["from","to"],validate:(sp,url)=>{const f=sp.get("from"),t=sp.get("to");if(!f||!t||!isoInstant.test(f)||!isoInstant.test(t))return "invalid_range";url.searchParams.set("from",f);url.searchParams.set("to",t);return null;}});
extraGet.push(new RegExp("^governance/records/director-(?:approvals|supplies|incidents|reports|account)/[A-Za-z0-9._:|-]{1,120}(?:/attachments/"+uuid+")?$"));
extraPost.push(new RegExp("^governance/records/director-(?:approvals|supplies|incidents|reports|account)/[A-Za-z0-9._:|-]{1,120}/attachments$"));
// The signed-in person's own actions, the groups an announcement reaches, and the director's account: one entry, pages, statement between two days.
const govPaged=/^governance\/(?:announcements|delegations|account-entries|reports|actions|actions\/mine)$/;
extraGet.push(/^governance\/(?:actions\/mine|announcement-audiences|account-statement)$/,new RegExp("^governance/account-entries/"+uuid+"$"));
extraLimited.push(govPaged);
extraQuery.push({test:p=>p==="governance/actions/mine",keys:["state"],validate:(sp,url)=>{const v=sp.get("state");if(v!==null){if(v!=="OPEN"&&v!=="DONE")return "invalid_state";url.searchParams.set("state",v);}return null;}});
extraQuery.push({test:p=>p==="governance/account-entries",keys:["offset"],validate:(sp,url)=>{const v=sp.get("offset");if(v!==null){if(!/^\d{1,7}$/.test(v))return "invalid_offset";url.searchParams.set("offset",v);}return null;}});
extraQuery.push({test:p=>p==="governance/account-statement",keys:["from","to"],validate:(sp,url)=>{for(const k of ["from","to"]){const v=sp.get(k);if(!v||!/^\d{4}-\d{2}-\d{2}$/.test(v))return "invalid_range";url.searchParams.set(k,v);}return null;}});
// ===== proxy slot governance end =====
// ===== proxy slot M14 register paging begin =====
// Implant and incident registers page with offset (M14CaseRecordsApi, 0..1 000 000) so a register is never cut at the first page.
extraQuery.push({test:p=>(/^M14\/registers\/(?:incidents|implants)$/).test(p),keys:["offset"],validate:(sp,url)=>{
 const offset=sp.get("offset");
 if(offset!==null){if(!/^\d{1,7}$/.test(offset)||Number(offset)>1_000_000)return "invalid_offset";url.searchParams.set("offset",offset);}
 return null;
}});
// Record consent on a theatre case (V781, M14Api POST cases/{id}/consent; commandId-idempotent, audited in the same transaction).
extraPost.push(new RegExp("^M14/cases/"+uuid+"/consent$"));
// Theatre summary counts (M14Api GET cases/summary, exact-theatre 19): from and to are required instants, checked here before the service.
extraGet.push(/^M14\/cases\/summary$/);
extraQuery.push({test:p=>p==="M14/cases/summary",keys:["from","to"],validate:(sp,url)=>{
 for(const key of ["from","to"] as const){
  const value=sp.get(key);
  if(value===null||!isoInstant.test(value))return "invalid_range";
  url.searchParams.set(key,value);
 }
 return null;
}});
// ===== proxy slot M14 register paging end =====
// ===== proxy slot M22 office record steps begin =====
// Drawn stock-office record steps (StockOfficeApi POST, commandId-idempotent; the service checks the permission, facility, second person,
// writes the audit record and the outbox): loan approve/return/cancel, complaint report/close, disposal decision/complete, transfer receive.
extraPost.push(new RegExp("^M22/stores/office/(?:loans/"+uuid+"/(?:approve|return|cancel)|complaints/"+uuid+"/(?:report|close)|disposals/"+uuid+"/(?:decision|complete)|transfers/"+uuid+"/receive)$"));
// ===== proxy slot M22 office record steps end =====
// ===== proxy slot M22 office forms begin =====
// Drawn stock-office forms register (StockOfficeFormsApi, V900): record a form, a second person signs or refuses it, the facility staff list
// for witnesses. Also the par-level set, cupboard count and count sign-off steps (StockOfficeApi). The service checks permission, facility
// (RLS), the second person, and writes the audit record and the outbox; commandId makes a retry the same command.
const m22Forms=/^M22\/stores\/office\/forms$/;
extraGet.push(m22Forms,/^M22\/stores\/office\/forms\/(?:staff-options|departments|my-store)$/);
// Drawn "Edit item" saves the existing item profile (StockOfficeApi POST items/{itemId}/profile; the service checks the permission).
extraPost.push(new RegExp("^M22/stores/office/items/"+uuid+"/profile$"));
// "Edit item" also corrects the name and the category (StockOfficeApi POST items/{itemId}/identity; the service checks the right, the version and the name).
extraPost.push(new RegExp("^M22/stores/office/items/"+uuid+"/identity$"));
// What the reader may do under the jobs the hospital picked (StockOfficeCommandsApi GET who-may): the answer is about the reader only.
extraGet.push(/^M22\/stores\/office\/who-may$/);
// The month of the Usage tab of the stock reports (StockOfficeReadsApi GET reports/usage?month=YYYY-MM).
extraQuery.push({test:p=>p==="M22/stores/office/reports/usage",keys:["month"],validate:(sp,url)=>{
 const m=sp.get("month");
 if(m!==null){if(!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(m))return "invalid_period";url.searchParams.set("month",m);}
 return null;
}});
// Bring items in, and take items, stores and bins out of use or bring them back (StockLifecycleApi).
const m22Subject="^M22/stores/office/lifecycle/(?:items/"+uuid+"|stores/"+uuid+"|bins/[A-Za-z0-9_.:-]{1,80})";
extraGet.push(/^M22\/stores\/office\/stores$/,new RegExp(m22Subject+"$"));
extraPost.push(/^M22\/stores\/office\/items$/,new RegExp(m22Subject+"/(?:retire|bring-back)$"));
extraLimited.push(m22Forms);
extraPost.push(m22Forms,new RegExp("^M22/stores/office/(?:forms/"+uuid+"/sign|par-levels|par-levels/"+uuid+"/cupboard|counts/"+uuid+"/sign)$"));
// for=short-dated: only the people who may accept a delivery that expires soon; for=release: those who may release received goods.
extraQuery.push({test:p=>p==="M22/stores/office/forms/staff-options",keys:["for"],validate:(sp,url)=>{const v=sp.get("for");if(v!==null){if(v!=="short-dated"&&v!=="release")return "invalid_filter";url.searchParams.set("for",v);}return null;}});
extraQuery.push({test:p=>m22Forms.test(p),keys:["kind","page","state"],validate:(sp,url)=>{
 for(const [k,re] of [["kind",/^[A-Z_]{1,32}$/],["page",/^[a-z0-9-]{1,40}$/],["state",/^(?:RECORDED|PENDING|SIGNED|REFUSED)$/]] as const){
  const v=sp.get(k);if(v!==null){if(!re.test(v))return "invalid_filter";url.searchParams.set(k,v);}
 }
 return null;
}});
// ===== proxy slot M22 office forms end =====
// ===== proxy slot M37 drawing 15 route decisions begin =====
// Drawing 15 message routing and delivery failures: refuse (second person) or stop a role route; record a dead letter told another way, and read those records.
extraPost.push(/^connectors\/M37\/role-routes\/(?:reject|retire)$/,new RegExp("^connectors/M37/"+uuid+"/told-another-way$"));
extraGet.push(/^connectors\/M37\/(?:told-another-way|delivery-state)$/);
// ===== proxy slot M37 drawing 15 route decisions end =====
// ===== proxy slot reception print record and M37 sent begin =====
// Reception: read the messages this user sent (M37 sent; limit, beforeAt, beforeId).
extraGet.push(/^connectors\/M37\/sent$/);
extraLimited.push(/^connectors\/M37\/sent$/);
// Paging of the sent list: beforeAt (an instant) and beforeId (a uuid), both checked before they are passed on.
extraQuery.push({test:p=>p==="connectors/M37/sent",keys:["beforeAt","beforeId"],validate:(sp,url)=>{
 for(const [k,re] of [["beforeAt",/^\d{4}-\d{2}-\d{2}T[0-9:.]{5,18}(?:Z|[+-]\d{2}:\d{2})$/],["beforeId",/^[0-9a-fA-F-]{36}$/]] as const){
  const v=sp.get(k);if(v!==null){if(!re.test(v))return "invalid_filter";url.searchParams.set(k,v);}
 }
 return null;
}});
// ===== proxy slot reception print record and M37 sent end =====
// ===== proxy slot M37 read state and history begin =====
// Notifications page and bell: mark own messages read (POST {itemIds}, never an acknowledgement) and read what happened to one own message.
extraPost.push(/^connectors\/M37\/inbox\/read$/);
extraGet.push(new RegExp("^connectors/M37/"+uuid+"/history$"));
// ===== proxy slot M37 read state and history end =====
// ===== proxy slot former records begin =====
// Former system records: the lists and the pages of one list. Read only; the service decides which groups the person may read.
const formerRows=/^former-records\/sets\/[a-z][a-z0-9-]{1,59}\/rows$/;
extraGet.push(/^former-records\/sets$/,formerRows);
extraQuery.push({test:p=>formerRows.test(p),keys:["q","from","to","sort","dir","page","size","purpose"],validate:(sp,url)=>{
 for(const [k,re] of [["q",/^[^\0]{1,80}$/],["from",/^\d{4}-\d{2}-\d{2}$/],["to",/^\d{4}-\d{2}-\d{2}$/],["sort",/^c\d{1,2}$/],["dir",/^(?:asc|desc)$/],["page",/^\d{1,6}$/],["size",/^(?:[1-9]\d{0,2}|1000)$/],["purpose",/^(?:VIEW|PRINT|EXPORT)$/]] as const){
  const v=sp.get(k);if(v){if(!re.test(v))return "invalid_filter";url.searchParams.set(k,v);}
 }
 return null;
}});
// ===== proxy slot former records end =====
function allow(path:string,method:"GET"|"POST"|"PUT"){
 if(method==="PUT")return m37Preferences.test(path)||m37TypePreferences.test(path)||m37Settings.test(path)||m29Profile.test(path);
 if(method==="GET")return path==="catalog"||m37Queue.test(path)||m37Inbox.test(path)||m37TypePreferences.test(path)||m37Settings.test(path)||m37Item.test(path)||listing.test(path)||record.test(path)||stockBalances.test(path)||domainDetails.test(path)||mortuaryList.test(path)||mortuaryCase.test(path)||mortuaryCustody.test(path)||mortuaryApprovals.test(path)||mortuaryHolds.test(path)||mortuaryAudit.test(path)||m23Reads.test(path)||extraGet.some(r=>r.test(path));
 return listing.test(path)||transitions.test(path)||m23PolicyWrites.test(path)||stockMovement.test(path)||mortuaryList.test(path)||mortuaryActions.test(path)||m37Ack.test(path)||m37Redrive.test(path)||m37Schedule.test(path)||m37Writes.test(path)||extraPost.some(r=>r.test(path));
}
// Upper bound only; allow() stays the exact gate. The longest allow-listed route is the M21 code-set activation: M21/procurement/code-sets/{set}/codes/{code}/versions/{n}/activate (9).
const MAX_PATH_SEGMENTS=9;
// Stock and buying lists that answer page by page (ListPage in operations-core): a hospital has about 850 items and one call gives at most 200.
const pagedLists=/^(?:M22\/stores\/(?:office\/(?:items-overview|stores-bins|ledger|batch-reconciliation|transfers|held-batches|counts|controlled|audit|par-levels|disposals)|reports\/(?:reorder|expiry)|adjustments|issued-lines)|M21\/procurement\/office\/(?:requisitions|orders|suppliers|invoices|receipts))$/;
// Read page after page, 200 at a time, but not searched by this rule: the department lists (StockRequestApi, MedicineRequestApi), what to buy
// (StockOfficeReadsApi reorder-suggestions) and the movements of a stock card.
const offsetLists=(path:string)=>path==="M22/items"||path==="M23/items"||path==="M31/items"||/^M22\/stores\/(?:request-catalogue|requests|short-deliveries|medicine-requests|office\/reorder-suggestions)$/.test(path)||m22StockCard.test(path)||m22DepartmentBook.test(path);
// Other reads whose service gives up to 200 rows and whose screens ask for 200 (mortuary registers, returns to review, trip timeline, vehicle use;
// the page of one supplier, one item, one batch and one order: ProcurementOfficeApi, ProcurementFormsApi, StockOfficeApi, StockOfficeReadsApi, StockControlApi).
const wideLists=new RegExp("^(?:M27/registers|M21/procurement/(?:forms|office/(?:contracts|supplier-(?:documents|payments|performance|returns-credit)))|M22/stores/(?:reports/returns-review|lots/"+storesCode+"/trace|office/(?:batches|complaints|supplier-scores))|M25/transport/(?:trips/"+uuid+"/timeline|reports/utilization))$");
function send(error:string,status:number){return NextResponse.json({error},{status,headers:{"Cache-Control":"no-store"}});}
async function proxy(request:NextRequest,context:RouteContext,method:"GET"|"POST"|"PUT"){
 if(!operationsSegmentAuthorized((await context.params).segments?.[0],process.env))return send("module_not_authorized",503);
 let config;
 try{config=opsConfig();}catch{return send("operations_not_configured",503);}
 const parts=(await context.params).segments;
 if(!Array.isArray(parts)||parts.length>MAX_PATH_SEGMENTS||parts.some(p=>!p||p.length>80||p.includes("%")))
  return send("invalid_path",404);
 const path=parts.join("/");
 if(!allow(path,method))return send("route_denied",404);
 const exchange=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"operations",memberRead(method,path));
 if(!exchange.ok)return send(exchange.error,exchange.status);
 const token=exchange.token;
 if(!token||token.length>16000||token.length<80)return send("sign_in_required",401);
 if(method!=="GET"&&(!opsCheckOrigin(request,config)||!opsCheckCsrf(request)))
  return send("csrf_denied",403);
 const url=new URL("/api/v1/operations/"+path,config.apiOrigin);
 if(method==="GET"){
  const limit=request.nextUrl.searchParams.get("limit");
  if(limit!==null){
   if((!listing.test(path)&&!mortuaryList.test(path)&&!m23Limited.test(path)&&!m37Queue.test(path)&&!m37Inbox.test(path)&&!m37Item.test(path)&&!extraLimited.some(r=>r.test(path)))||!/^\d{1,3}$/.test(limit)||Number(limit)>(pagedLists.test(path)||offsetLists(path)||wideLists.test(path)?200:100)||Number(limit)<1)
    return send("invalid_limit",400);
   url.searchParams.set("limit",limit);
  }
  const extra=path==="M23/maintenance/calendar"?["from","to"]:path==="M23/maintenance/planner/health"?["staleAfterMinutes"]:m37Queue.test(path)?["state","afterAt","afterId"]:m37Inbox.test(path)?["beforeAt","beforeId","itemId"]:(extraQuery.find(q=>q.test(path))?.keys??[]);
  const paged=pagedLists.test(path),stepped=offsetLists(path);
  if(stepped){
   const offset=request.nextUrl.searchParams.get("offset");
   if(offset!==null){if(!/^\d{1,6}$/.test(offset)||Number(offset)>100000)return send("invalid_range",400);url.searchParams.set("offset",offset);}
  }
  if(paged){
   const offset=request.nextUrl.searchParams.get("offset"),q=request.nextUrl.searchParams.get("q");
   if(offset!==null){if(!/^\d{1,6}$/.test(offset)||Number(offset)>100000)return send("invalid_range",400);url.searchParams.set("offset",offset);}
   if(q!==null){if(q.length>80)return send("invalid_filter",400);url.searchParams.set("q",q);}
  }
  if([...request.nextUrl.searchParams.keys()].some(k=>k!=="limit"&&!extra.includes(k)&&!(stepped&&k==="offset")&&!(paged&&(k==="offset"||k==="q"))))
   return send("unsupported_filter",400);
  if(path==="M23/maintenance/calendar"){
   const from=request.nextUrl.searchParams.get("from"),to=request.nextUrl.searchParams.get("to");
   if(!from||!to||!isoInstant.test(from)||!isoInstant.test(to))return send("invalid_range",400);
   url.searchParams.set("from",from);url.searchParams.set("to",to);
  }
  if(m37Inbox.test(path)){
   const itemId=request.nextUrl.searchParams.get("itemId");
   if(itemId!==null){
    if(!new RegExp("^"+uuid+"$").test(itemId))return send("invalid_item",400);
    url.searchParams.set("itemId",itemId);
   }
   const beforeAt=request.nextUrl.searchParams.get("beforeAt"),beforeId=request.nextUrl.searchParams.get("beforeId");
   if((beforeAt===null)!==(beforeId===null))return send("invalid_cursor",400);
   if(beforeAt!==null&&beforeId!==null){
    if(!isoInstant.test(beforeAt)||!new RegExp("^"+uuid+"$").test(beforeId))return send("invalid_cursor",400);
    url.searchParams.set("beforeAt",beforeAt);url.searchParams.set("beforeId",beforeId);
   }
  }
  if(m37Queue.test(path)){
   const state=request.nextUrl.searchParams.get("state"),afterAt=request.nextUrl.searchParams.get("afterAt"),afterId=request.nextUrl.searchParams.get("afterId");
   if(state!==null){if(!/^[A-Z_]{3,20}$/.test(state))return send("invalid_state",400);url.searchParams.set("state",state);}
   if((afterAt===null)!==(afterId===null))return send("invalid_cursor",400);
   if(afterAt!==null&&afterId!==null){
    if(!isoInstant.test(afterAt)||!new RegExp("^"+uuid+"$").test(afterId))return send("invalid_cursor",400);
    url.searchParams.set("afterAt",afterAt);url.searchParams.set("afterId",afterId);
   }
  }
  for(const q of extraQuery){if(q.test(path)&&q.validate){const bad=q.validate(request.nextUrl.searchParams,url);if(bad)return send(bad,400);}}
  const stale=request.nextUrl.searchParams.get("staleAfterMinutes");
  if(stale!==null){
   if(!/^\d{1,4}$/.test(stale)||Number(stale)<1||Number(stale)>1440)return send("invalid_threshold",400);
   url.searchParams.set("staleAfterMinutes",stale);
  }
 }
 let body:string|undefined;
 if(method!=="GET"){
  if(request.headers.get("content-type")?.split(";")[0].trim()!=="application/json")
   return send("json_required",415);
  // An attachment carries its file (base64); the service checks the hospital's size setting (at most 20 MiB).
  const bound=adminRecordAttach.test(path)?28*1048576:path==="documents"?20*1048576:
   // An opening stock file (base64): the service checks the hospital's size setting (at most 8 MiB of file).
   m22OpeningFile.test(path)?12*1048576:
   // The hospital profile carries the seal (64 KB) and the logo (18 KB) as base64: up to 112,000 characters, plus the text fields.
   m29Profile.test(path)||m29ProfileChanges.test(path)?131072:32768;
  const hinted=Number(request.headers.get("content-length")||"0");
  if(hinted>bound)return send("payload_too_large",413);
  const read=await readBoundedBody(request,bound);
  if(!read.ok)return send(read.status===413?"payload_too_large":"malformed_request",read.status);
  body=read.text;
  try{const parsed=JSON.parse(body);if(!parsed||Array.isArray(parsed)||typeof parsed!=="object")throw Error();}
  catch{return send("invalid_json",400);}
 }
 // M37 writes carry the browser's per-intent Idempotency-Key to the service (audit SY-12), so a retried acknowledgement or dispatch
 // is one command. The key is optional for compatibility, but a key that is present must be a UUID; it is forwarded unchanged.
 let idempotencyKey:string|null=null;
 if(method!=="GET"&&path.startsWith("connectors/M37/")){
  const key=request.headers.get("idempotency-key");
  if(key!==null){
   if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key))return send("invalid_idempotency_key",400);
   idempotencyKey=key;
  }
 }
 let hrToken:string|null=null;
 if(method==="GET"&&m22OwnUnits.test(path)){
  try{const hr=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"hr");if(hr.ok&&hr.token&&hr.token.length>=80&&hr.token.length<=16000)hrToken=hr.token;}
  catch{/* HR is not configured here: the units given by hand still answer */}
 }
 try{
  const upstream=await askWithArrivingRights(url,()=>({
   method,
   headers:{"Authorization":"Bearer "+token,"Accept":adminRecordFile.test(path)||documentStoreFile.test(path)?"application/octet-stream, application/json":"application/json",
    ...(method!=="GET"?{"Content-Type":"application/json"}:{}),...(idempotencyKey?{"Idempotency-Key":idempotencyKey}:{}),...(hrToken?{"X-Medicuria-Hr-Token":hrToken}:{})},
   ...(method!=="GET"?{body}:{}),
   cache:"no-store",redirect:"error",signal:AbortSignal.timeout(m22OpeningSlow(path)?60000:9000)
  }));
  if(method==="GET"&&(adminRecordFile.test(path)||documentStoreFile.test(path))&&upstream.status===200){
   const bytes=await upstream.arrayBuffer();
   return new NextResponse(bytes,{status:200,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Content-Type":"application/octet-stream",
    "Content-Disposition":upstream.headers.get("content-disposition")??"attachment"}});
  }
  if(upstream.status===204)return new NextResponse(null,{status:204,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
  if(![200,201,202,400,401,403,404,409,412,413,422,503].includes(upstream.status))
   return send("operations_upstream_unavailable",503);
  const raw=await upstream.text();
  if(raw.length>1048576)return send("response_too_large",503);
  let data;
  try{data=JSON.parse(raw);}catch{return send("operations_protocol_error",503);}
  return NextResponse.json(data,{status:upstream.status,headers:{
   "Cache-Control":"no-store","X-Content-Type-Options":"nosniff"
  }});
 }catch{return send("operations_unavailable",503);}
}
export async function GET(request:NextRequest,context:RouteContext){
 return proxy(request,context,"GET");
}
export async function PUT(request:NextRequest,context:RouteContext){
 return proxy(request,context,"PUT");
}
export async function POST(request:NextRequest,context:RouteContext){
 return proxy(request,context,"POST");
}
