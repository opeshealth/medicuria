// SYNTHETIC BFF response bodies for the office role homes (tests and mocked browser renders only).
// Shapes follow the owning services' list routes; no real patient, staff, hospital or tariff value.
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const at=(base,minutes)=>new Date(base.getTime()+minutes*60000).toISOString();
const day=(base,days)=>{const d=new Date(base.getTime()+days*86400000);return d.toISOString().slice(0,10);};
const opsItem=(n,module,recordType,status,fields)=>({id:id(n),cell:id(9001),facility:id(9002),module,recordType,status,version:1,createdBy:id(9100),lastActor:id(9100),fields});

/** Bodies keyed by BFF path prefix (the query string is ignored by the mock). now anchors "today". */
export function officeBodies(now=new Date()){
 return {
  "/api/scheduling/proxy/appointments/day":{from:at(now,-600),to:at(now,800),hasMore:false,total:7,statusCounts:{ARRIVED:2,CONFIRMED:2,REQUESTED:1,FULFILLED:1,NO_SHOW:1},items:[
   {appointmentId:id(1),status:"CONFIRMED",version:2,startsAt:at(now,-50),endsAt:at(now,-30),resourceCode:"SYN-CLINIC-A",resourceType:"CLINIC"},
   {appointmentId:id(2),status:"ARRIVED",version:3,startsAt:at(now,-40),endsAt:at(now,-20),resourceCode:"SYN-CLINIC-A",resourceType:"CLINIC"},
   {appointmentId:id(3),status:"FULFILLED",version:4,startsAt:at(now,-90),endsAt:at(now,-70),resourceCode:"SYN-CLINIC-B",resourceType:"CLINIC"},
   {appointmentId:id(4),status:"ARRIVED",version:3,startsAt:at(now,-10),endsAt:at(now,10),resourceCode:"SYN-ROOM-2",resourceType:"ROOM"},
   {appointmentId:id(5),status:"CONFIRMED",version:2,startsAt:at(now,30),endsAt:at(now,50),resourceCode:"SYN-CLINIC-B",resourceType:"CLINIC"},
   {appointmentId:id(6),status:"REQUESTED",version:1,startsAt:at(now,75),endsAt:at(now,95),resourceCode:"SYN-CLINIC-A",resourceType:"CLINIC"},
   {appointmentId:id(7),status:"NO_SHOW",version:2,startsAt:at(now,-120),endsAt:at(now,-100),resourceCode:"SYN-CLINIC-B",resourceType:"CLINIC"}]},
  "/api/scheduling/proxy/waitlist/page":{items:[
   {id:id(11),status:"WAITING",version:1,resource_id:id(901),created_at:at(now,-4000)},
   {id:id(12),status:"OFFERED",version:2,resource_id:id(901),created_at:at(now,-9000),offer_expires_at:at(now,240)},
   {id:id(13),status:"BOOKED",version:3,resource_id:id(902),created_at:at(now,-12000)}]},
  "/api/registry/proxy/provisional-worklist":{items:[
   {patientId:id(21),reason:"UNCONSCIOUS_ARRIVAL",motherPatientId:null,recordedAt:at(now,-180),revision:1},
   {patientId:id(22),reason:"NEWBORN",motherPatientId:id(23),recordedAt:at(now,-60),revision:1}]},
  "/api/billing-and-cashier/proxy/config/currencies":[{code:"XAF",minor_digits:0,status:"ACTIVE"}],
  "/api/billing-and-cashier/proxy/invoices":[
   {invoiceId:id(31),invoiceNumber:"SYN-INV-0031",status:"ISSUED",currency:"XAF",totalMinor:45000,patientDueMinor:15000,disputeOpen:false,issuedAt:at(now,-2000)},
   {invoiceId:id(32),invoiceNumber:"SYN-INV-0032",status:"ISSUED",currency:"XAF",totalMinor:120000,patientDueMinor:120000,disputeOpen:true,issuedAt:at(now,-5000)}],
  "/api/billing-and-cashier/proxy/payments/totals":{today:day(now,0),days:1,timeZone:"Africa/Douala",currencies:[{currency:"XAF",todayMinor:42500,todayReceipts:2,byDay:[{day:day(now,0),amountMinor:42500,receipts:2}],byHour:[],byTender:[],byCategory:[]}]},
  "/api/billing-and-cashier/proxy/payments":[
   {paymentId:id(41),invoiceId:id(31),status:"CONFIRMED",amountMinor:30000,currency:"XAF",createdAt:at(now,-5)},
   {paymentId:id(42),invoiceId:id(33),status:"CONFIRMED",amountMinor:12500,currency:"XAF",createdAt:at(now,-1)},
   {paymentId:id(43),invoiceId:id(32),status:"UNKNOWN_PENDING_LOOKUP",amountMinor:5000,currency:"XAF",createdAt:at(now,-2)},
   {paymentId:id(44),invoiceId:id(34),status:"CONFIRMED",amountMinor:9999,currency:"XAF",createdAt:at(now,-60*30)}],
  "/api/billing-and-cashier/proxy/disputes":[{disputeId:id(51),invoiceId:id(32),reason:"SYN_AMOUNT_QUERY",status:"OPEN",raisedAt:at(now,-300)},{disputeId:id(52),invoiceId:id(35),reason:"SYN_OLD",status:"UPHELD",raisedAt:at(now,-9000)}],
  "/api/billing-and-cashier/proxy/refunds":[{refundId:id(61),paymentId:id(41),invoiceId:id(31),amountMinor:2500,currency:"XAF",reason:"SYN_OVERPAYMENT",status:"REQUESTED",requestedAt:at(now,-30)}],
  "/api/insurance/proxy/claims":[
   {id:id(71),status:"SUBMITTED",total_minor:80000,currency:"XAF",created_at:at(now,-3000)},{id:id(72),status:"SUBMITTED",total_minor:20000,currency:"XAF",created_at:at(now,-2000)},
   {id:id(73),status:"DRAFT",total_minor:5000,currency:"XAF",created_at:at(now,-100)},{id:id(74),status:"SETTLED",total_minor:64000,currency:"XAF",created_at:at(now,-20000)}],
  "/api/insurance/proxy/authorizations":[
   {id:id(81),status:"SUBMITTED",requested_from:day(now,0),requested_to:day(now,3),estimate_minor:150000,currency:"XAF",response_due_at:at(now,-90),overdue:true},
   {id:id(82),status:"SUBMITTED",requested_from:day(now,1),requested_to:day(now,2),estimate_minor:30000,currency:"XAF",response_due_at:at(now,600),overdue:false}],
  "/api/hr/proxy/leave-requests":{items:[{id:id(101),staff_number:"SYN-0101",family_name:"Synthetic-A",leave_type:"ANNUAL",from_date:day(now,7),to_date:day(now,11),days:5,status:"SUBMITTED"}],page:0,size:25,total:1},
  "/api/hr/proxy/changes":{items:[{id:id(102),staff_number:"SYN-0102",family_name:"Synthetic-B",kind:"TRANSFER",effective_date:day(now,14),status:"REQUESTED"}],page:0,size:25,total:1},
  "/api/hr/proxy/payment-account-changes":{items:[{id:id(103),staff_number:"SYN-0103",family_name:"Synthetic-C",account_mask:"****4321",status:"REQUESTED",created_at:at(now,-240)}],page:0,size:25,total:1},
  "/api/hr/proxy/rosters":{items:[
   {id:id(104),department_code:"SYN-WARD-1",period_start:day(now,-3),period_end:day(now,4),revision:1,status:"PUBLISHED"},
   {id:id(105),department_code:"SYN-WARD-2",period_start:day(now,5),period_end:day(now,12),revision:1,status:"SUBMITTED"},
   {id:id(106),department_code:"SYN-WARD-3",period_start:day(now,-20),period_end:day(now,-13),revision:2,status:"PUBLISHED"}],page:0,size:25,total:3},
  ["/api/hr/proxy/rosters/"+id(104)+"/check"]:{rosterId:id(104),ok:false,problems:["coverage_gap"],vacancies:2},
  ["/api/hr/proxy/rosters/"+id(105)+"/check"]:{rosterId:id(105),ok:true,problems:[],vacancies:0},
  "/api/hr/proxy/attendance/overlaps":{items:[],page:0,size:100,total:0},
  "/api/operations/proxy/M22/stores/reports/reorder":[
   {itemId:id(201),title:"Synthetic gloves",sku:"SYN-GLV",reorderPoint:50,reorderQuantity:200,maxLevel:400,usableAvailable:12,belowReorderPoint:true},
   {itemId:id(202),title:"Synthetic gauze",sku:"SYN-GZE",reorderPoint:30,reorderQuantity:100,maxLevel:200,usableAvailable:0,belowReorderPoint:true},
   {itemId:id(203),title:"Synthetic tape",sku:"SYN-TPE",reorderPoint:10,reorderQuantity:40,maxLevel:80,usableAvailable:35,belowReorderPoint:false}],
  "/api/operations/proxy/M22/items":[opsItem(211,"M22","STOCK_REQUEST","STOCK_REQUESTED",{title:"Synthetic ward request"}),opsItem(212,"M22","STOCK_ITEM","AVAILABLE",{title:"Synthetic gloves",sku:"SYN-GLV"})],
  "/api/operations/proxy/M21/items":[
   opsItem(221,"M21","REQUISITION","SUBMITTED",{title:"Synthetic dressing packs",supplierRef:"SYN-SUP-1",amountMinor:250000,currency:"XAF"}),
   opsItem(222,"M21","REQUISITION","ORDERED",{title:"Synthetic printer toner",supplierRef:"SYN-SUP-2",amountMinor:90000,currency:"XAF"}),
   opsItem(223,"M21","REQUISITION","RECEIVED",{title:"Synthetic linen",supplierRef:"SYN-SUP-1",amountMinor:40000,currency:"XAF"}),
   opsItem(224,"M21","SUPPLIER","SUPPLIER_QUALIFIED",{title:"Synthetic supplier"})],
  "/api/operations/proxy/M23/maintenance/inspections/pending":[{work_order_id:id(231),version:3,asset_ref:"SYN-ASSET-INFUSION-04",due_at:at(now,-30),evidence_ready:false}],
  "/api/operations/proxy/M23/items":[
   opsItem(232,"M23","WORK_ORDER","WORK_OPEN",{title:"Synthetic suction unit fault",assetRef:"SYN-ASSET-SUCTION-01",severity:"HIGH"}),
   opsItem(233,"M23","WORK_ORDER","WORK_ASSIGNED",{title:"Synthetic bed motor service",assetRef:"SYN-ASSET-BED-12",severity:"LOW"}),
   opsItem(234,"M23","ASSET","MAINTENANCE",{title:"Synthetic monitor",serial:"SYN-SER-9"})],
  "/api/beds/proxy/census":{asOf:now.toISOString(),wards:[
   {wardId:id(301),ward:"SYN-MED",name:"Synthetic medical ward",bedsInService:20,bedsOutOfService:1,occupied:17,free:3,occupancyPercent:85.0},
   {wardId:id(302),ward:"SYN-SURG",name:"Synthetic surgical ward",bedsInService:12,bedsOutOfService:0,occupied:12,free:0,occupancyPercent:100.0},
   {wardId:id(303),ward:"SYN-PAED",name:"Synthetic paediatric ward",bedsInService:10,bedsOutOfService:2,occupied:4,free:6,occupancyPercent:40.0}],
   facility:{bedsInService:42,bedsOutOfService:3,occupied:33,free:9,occupancyPercent:78.6}},
  "/api/beds/proxy/throughput/1":{days:1,wards:[{ward:"SYN-MED",admissions:4,discharged:3,deceased:0,transfersOut:1,releasedInError:0},{ward:"SYN-SURG",admissions:2,discharged:1,deceased:1,transfersOut:0,releasedInError:0}],
   facility:{admissions:6,discharged:4,deceased:1,transfersOut:1,releasedInError:0}},
  "/api/analytics/proxy/dashboard":{tiles:[
   {metricKey:"syn_alos",nameEn:"Average length of stay",nameFr:"Durée moyenne de séjour",unit:"days",periodStart:day(now,-7),periodEnd:day(now,-1),state:"OK",value:4.2,stale:false},
   {metricKey:"syn_bor",nameEn:"Bed occupancy rate",nameFr:"Taux d’occupation des lits",unit:"%",periodStart:day(now,-7),periodEnd:day(now,-1),state:"OK",value:81.5,stale:true}],freshness:[]},
  "/api/reliability/proxy/incidents":{items:[
   {id:id(401),number:"SYN-INC-7",title:"Synthetic lab interface delay",severity:"SEV2",status:"OPEN",serviceKey:"lab",declaredAt:at(now,-45),ackOverdue:true},
   {id:id(402),number:"SYN-INC-6",title:"Synthetic printer queue",severity:"SEV4",status:"MITIGATED",serviceKey:"print",declaredAt:at(now,-600),ackOverdue:false},
   {id:id(403),number:"SYN-INC-5",title:"Synthetic resolved",severity:"SEV3",status:"RESOLVED",serviceKey:"web",declaredAt:at(now,-3000),ackOverdue:false}],page:0,size:25,total:3},
  "/api/operations/proxy/M29/items":[
   opsItem(501,"M29","CONFIGURATION","DRAFT",{title:"Synthetic outpatient hours change"}),
   opsItem(502,"M29","SERVICE","SERVICE_REVIEWED",{title:"Synthetic physiotherapy service",serviceCode:"SYN-PHYSIO"}),
   opsItem(503,"M29","CONFIGURATION","PUBLISHED",{title:"Synthetic published"})],
  "/api/reliability/proxy/backup-posture":{policyId:id(601),evaluatedAt:now.toISOString(),overall:"ATTENTION",backup:{state:"FRESH",lastVerifiedFullAt:at(now,-600)},restoreDrill:{state:"STALE",lastReopenedExerciseAt:at(now,-60*24*40)}},
  "/api/reliability/proxy/posture-alarms":{items:[{id:id(602),condition:"RESTORE_DRILL_STALE",outcome:"RAISED",evaluatedAt:at(now,-20)}],page:0,size:25,total:1},
  "/api/identity-and-access/grant-admin/requests":{items:[{request_id:id(701),actor_id:id(702),permissions:["m19:read","m19:cashier"],status:"PENDING",created_at:at(now,-120),valid_until:at(now,60*24*30)}]},
  "/api/identity-and-access/screens/break-glass":{items:[{grant_id:id(703),actor_id:id(704),permissions:["clinical:read"],granted_at:at(now,-60*30),review_deadline:at(now,-60),reviewed_at:null,overdue:true}]},
 };
}
/** The body for an exact request path (the query string is not part of it), or undefined. */
export function bodyFor(bodies,pathname){return Object.hasOwn(bodies,pathname)?bodies[pathname]:undefined;}
