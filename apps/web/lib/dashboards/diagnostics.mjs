// Diagnostics role homes (G-S04) for the pharmacist (M13), laboratory (M11), imaging (M12) and blood bank (M15).
// Every figure and row comes from an existing authorised BFF list route; each read is re-authorised by its service.
// A failed or unrecognisable read is never shown as zero or "nothing waiting". No hospital value is hardcoded here:
// the near-expiry window and reorder points are facility settings applied by the M22 service.

import {facilityDay} from "../facility-format.ts";
import {medicineRows} from "../pharmacy/medicine-list.ts";
import {expiresSoon,isExpired} from "../pharmacy/expired-stock.mjs";
import {medicineKey} from "../pharmacy/medicine-codes.mjs";

/**
 * Work area (the ?area= of the role home, set by the role's sign-in) to diagnostics home. Any other area keeps the generic
 * role dashboard. The module must also be one the server lets this session open (available, or "check": the service decides).
 */
export const DIAGNOSTICS_AREAS=Object.freeze({M13:"pharmacy",M11:"laboratory",M12:"imaging",M15:"bloodbank"});
export function diagnosticsRole(workArea,statuses){
 if(!Object.hasOwn(DIAGNOSTICS_AREAS,workArea??""))return null;
 const status=statuses?.[workArea];
 return status==="available"||status==="check"?DIAGNOSTICS_AREAS[workArea]:null;
}

export const LAB_ORDER_STATUSES=Object.freeze(["REQUESTED","ACCEPTED","COLLECTED","RECEIVED","PROCESSED","RECOLLECT_REQUIRED"]);
export const BLOOD_STATES=Object.freeze(["AVAILABLE","RESERVED","QUARANTINED","RECEIVED","ISSUED"]);
const BLOOD_LIMIT=200;

/**
 * Read sources per home. list: key holding the rows (absent: the body is the array). cap: the service's page ceiling,
 * so a full page reads as "at least". module: the screen family the read belongs to.
 */
export const SOURCES=Object.freeze({
 pharmacy:[
  {id:"queue",module:"M13",api:"/api/pharmacy/proxy/queue",cap:200},
  {id:"exceptions",module:"M13",api:"/api/pharmacy/proxy/exceptions",cap:200},
  {id:"movements",module:"M13",api:"/api/pharmacy/proxy/movements",cap:200},
  {id:"stock",module:"M13",api:"/api/pharmacy/proxy/stock"},// the whole list or a refusal, never a part
  {id:"references",module:"M13",api:"/api/pharmacy/proxy/medicine-reference/active",list:"references"},
  // The pharmacy's recent dispenses (open ones first, then the latest): the drawn figures Dispensed Today and Patients Served, the
  // Common Medicines tiles and the Patient History tab of the home read them. The service returns at most 200.
  {id:"dispenses",module:"M13",api:"/api/pharmacy/proxy/dispenses",cap:200},
  // The store's own supplies (gloves, paper): shown as such, never counted with the medicines.
  {id:"reorder",module:"M22",api:"/api/operations/proxy/M22/stores/reports/reorder?limit=100",cap:100},
  {id:"expiry",module:"M22",api:"/api/operations/proxy/M22/stores/reports/expiry?limit=100",cap:100},
 ],
 laboratory:[
  {id:"critical",module:"M11",api:"/api/lab/proxy/critical/open",list:"notifications",cap:200},
  {id:"bench",module:"M11",api:"/api/lab/proxy/worklist",list:"specimens",cap:200},
  ...LAB_ORDER_STATUSES.map(s=>({id:"orders-"+s,module:"M11",api:"/api/lab/proxy/orders/status/"+s,list:"orders",cap:100})),
  {id:"orders-VERIFIED",module:"M11",api:"/api/lab/proxy/orders/status/VERIFIED",list:"orders",cap:100},
 ],
 imaging:[
  {id:"requests",module:"M12",api:"/api/imaging/proxy/worklists/requests",list:"items",cap:200},
  {id:"acquisition",module:"M12",api:"/api/imaging/proxy/worklists/acquisition",list:"items",cap:200},
  {id:"verification",module:"M12",api:"/api/imaging/proxy/worklists/verification",list:"items",cap:200},
 ],
 bloodbank:BLOOD_STATES.map(s=>({id:"units-"+s,module:"M15",api:"/api/blood-bank/proxy/units?state="+s+"&limit="+BLOOD_LIMIT,cap:BLOOD_LIMIT})),
});

/** One compact row: never more than this many quick actions (the order of each home's `actions` text is the row order). */
export const ACTION_LIMIT=5;
/** Screens each panel opens. All are canonical /workforce/clinical/<SCREEN_ID> routes in the catalog. */
export const TARGETS=Object.freeze({
 pharmacy:{queue:"M13-S01",workbench:"M13-S02",release:"M13-S03",handover:"M13-S04",exceptions:"M13-S05",register:"M13-S07",stock:"M13-S06",stores:"M22-S01"},
 laboratory:{orders:"M11-S01",specimen:"M11-S04",bench:"M11-S05",results:"M11-S06",critical:"M11-S08",verify:"M11-S07"},
 imaging:{requests:"M12-S01",screening:"M12-S02",acquisition:"M12-S04",study:"M12-S05",report:"M12-S06",verify:"M12-S07"},
 bloodbank:{bedside:"M15-S05",inventory:"M15-S01",intake:"M15-S02",reservation:"M15-S03",issue:"M15-S04",monitoring:"M15-S06"},
});

/**
 * One read result: ready | empty | denied | login | off | unavailable. Only a successful, recognisable list may be "empty".
 * off: the module is switched off for this deployment (Issue #71 gate), said plainly rather than as a fault.
 */
export function readPhase(status,body,source){
 if(status===401)return {phase:"login"};
 if(status===403||status===404)return {phase:"denied"};
 if(status===503&&body&&typeof body==="object"&&body.error==="module_not_authorized")return {phase:"off"};
 if(status<200||status>=300)return {phase:"unavailable"};
 const rows=Array.isArray(body)?body:body&&typeof body==="object"&&source?.list&&Array.isArray(body[source.list])?body[source.list]:null;
 if(!rows||!rows.every(r=>r&&typeof r==="object"&&!Array.isArray(r)))return {phase:"unavailable"};
 const capped=!!source?.cap&&rows.length>=source.cap;
 return rows.length===0?{phase:"empty",rows:[],capped:false}:{phase:"ready",rows,capped};
}
const ok=r=>r&&(r.phase==="ready"||r.phase==="empty");
const rowsOf=r=>ok(r)?r.rows:[];

/** FHIR request priority order: stat, asap, urgent, routine; unknown codes last. */
const PRIORITY=["STAT","ASAP","URGENT","ROUTINE"];
export function priorityRank(p){const i=PRIORITY.indexOf(String(p??"").toUpperCase());return i<0?PRIORITY.length:i;}
export const isStat=p=>priorityRank(p)===0;
export const isPriority=p=>priorityRank(p)<=1;
/** Stable sort: priority first, then the service's own order (oldest first where the service orders that way). */
export function byPriority(rows,key="priority"){
 return rows.map((row,i)=>({row,i})).sort((a,b)=>priorityRank(a.row[key])-priorityRank(b.row[key])||a.i-b.i).map(x=>x.row);
}
function countBy(rows,key){
 const out=new Map();for(const r of rows){const k=r[key]==null||r[key]===""?"—":String(r[key]);out.set(k,(out.get(k)??0)+1);}
 return [...out.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(([value,count])=>({value,count}));
}
const time=v=>{if(typeof v==="number")return v<1e11?v*1000:v;const t=Date.parse(String(v??""));return Number.isFinite(t)?t:null;};
/** Calendar date (YYYY-MM-DD) of `now` in local time, used to compare with date-only expiry fields. */
export function localDay(now){const d=new Date(now);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");}

// ---------------- pharmacist (M13, with M22 stock reports) ----------------
/** Where a prescription stands, from the latest dispense of the order. */
export function dispenseStage(latest){
 switch(latest){
  case null:case undefined:case "RESERVATION_RELEASED":return "verify";
  case "RELEASE_REQUESTED":case "PREPARED":case "CONSUME_PENDING":return "release";
  case "AUTHORIZED":return "handover";
  case "DENIED":return "denied";
  default:return "other";
 }
}
/** Sorts the pharmacy's lists into the groups of its home page: to release, to verify, to hand over, exceptions and stock warnings.
 * today: the hospital's day; entries: the hospital's medicines (id, code, name), which join a batch to its reorder level. Low stock and near expiry are
 * medicines, worked out as on the medicines list and its papers (medicineRows). zone: the hospital's time zone; soonDays: its days of warning before the
 * expiry (null: not read, nothing is called near its expiry). */
export function pharmacyView(reads,now=Date.now(),{zone=null,today=zone?facilityDay(now,zone):localDay(now),entries=[],soonDays=null}={}){
 const queue=byPriority(rowsOf(reads.queue)).map(r=>({...r,stage:r.waiting===false?"other":r.waiting===true&&(r.latestDispenseStatus==="HANDED_OVER"||r.latestDispenseStatus==="RECONCILED")?"verify":dispenseStage(r.latestDispenseStatus)}))
  // Supplied or not supplied: they follow the waiting ones in the service's list and are no work any more.
  .filter(r=>r.waiting!==false);
 const openExceptions=rowsOf(reads.exceptions).filter(e=>e.status!=="RESOLVED"||e.stopConfirmationStatus==="PENDING");
 const registerChecks=rowsOf(reads.movements).filter(m=>m.status==="PROPOSED");
 const stock=rowsOf(reads.stock);
 const expired=stock.filter(b=>isExpired(b,today)&&Number(b.onHand??0)>0&&b.status!=="RECALLED");
 const blocked=stock.filter(b=>b.status==="QUARANTINED"||b.status==="RECALLED");
 // By medicine: an empty batch is no shortage while another batch of the same medicine can be given.
 const byMedicine=new Map();for(const b of stock){const k=medicineKey(b);byMedicine.set(k,[...(byMedicine.get(k)??[]),b]);}
 const outOfStock=[...byMedicine.values()].filter(l=>!l.some(b=>b.status==="ACTIVE"&&!isExpired(b,today)&&(b.available==null||Number(b.available)>0))).map(l=>l[0]);
 const medicines=medicineRows({entries:entries.map(e=>({form:"",...e})),batches:stock,references:rowsOf(reads.references),prices:null,today,expiresSoon:d=>expiresSoon(d,today,soonDays),nameOf:c=>c});
 const lowStock=medicines.filter(m=>m.low),nearExpiry=medicines.filter(m=>m.expiring);
 // Low without a single batch: outOfStock is read from the batches and cannot name these.
 const neverHeld=lowStock.filter(m=>m.units.length===0);
 const storeLow=rowsOf(reads.reorder).filter(r=>Number(r.usableAvailable)<=Number(r.reorderPoint)),storeNear=rowsOf(reads.expiry);
 // Handed over (or reconciled) dispenses by the hospital day they were handed over, not the day they were set aside; a row without that time counts by its reservation.
 const dispenses=rowsOf(reads.dispenses);
 const given=dispenses.filter(d=>d.status==="HANDED_OVER"||d.status==="RECONCILED");
 const dayOf=d=>{const t=time(d.handedOverAt)??time(d.reservedAt);return t===null?null:zone?facilityDay(t,zone):localDay(t);};
 const yesterday=new Date(Date.parse(today+"T00:00:00Z")-864e5).toISOString().slice(0,10);
 const givenToday=given.filter(d=>dayOf(d)===today),givenYesterday=given.filter(d=>dayOf(d)===yesterday);
 const patients=list=>new Set(list.map(d=>String(d.patientRef??"")).filter(Boolean)).size;
 const servedToday=patients(givenToday),servedYesterday=patients(givenYesterday);
 // Medicines handed over most often in the dispenses read, most first (ties: the code), at most five.
 const common=countBy(given.filter(d=>d.productCode),"productCode").slice(0,5);
 return {queue,stat:queue.filter(r=>isPriority(r.priority)),toVerify:queue.filter(r=>r.stage==="verify"),inRelease:queue.filter(r=>r.stage==="release"),
  toHandOver:queue.filter(r=>r.stage==="handover"),denied:queue.filter(r=>r.stage==="denied"),
  exceptions:openExceptions,stops:openExceptions.filter(e=>e.kind==="STOP_REQUESTED"),registerChecks,expired,blocked,outOfStock,neverHeld,lowStock,nearExpiry,storeLow,storeNear,
  dispenses,givenToday,givenYesterday,servedToday,servedYesterday,common};
}

// ---------------- laboratory scientist (M11) ----------------
export function labView(reads,now=Date.now()){
 const critical=rowsOf(reads.critical).map(n=>({...n,overdue:time(n.dueAt)!==null&&time(n.dueAt)<now}));
 const bench=byPriority(rowsOf(reads.bench));
 const statuses=LAB_ORDER_STATUSES.map(status=>{const r=reads["orders-"+status];return {status,phase:r?.phase??"loading",count:ok(r)?r.rows.length:null,capped:!!r?.capped,
  stat:ok(r)?r.rows.filter(o=>isStat(o.priority)).length:null};});
 // Patients waiting for a sample (owner request 2026-12-09): the accepted and recollection orders already read for the status counts, most urgent first.
 const toCollect=byPriority([...rowsOf(reads["orders-ACCEPTED"]),...rowsOf(reads["orders-RECOLLECT_REQUIRED"])].sort((a,b)=>String(a.requestedAt??"").localeCompare(String(b.requestedAt??""))));
 // Drawing, "Today's sample queue": every order that is not released yet, each at its next step. Orders with a sample on the bench come from the
 // bench read; an order there twice (one sample received, another still to collect) keeps both rows, because both steps are still to do.
 const onBench=new Set(bench.map(s=>String(s.orderId??"")));
 const open=byPriority([...["REQUESTED","ACCEPTED","RECOLLECT_REQUIRED","COLLECTED"].flatMap(s=>rowsOf(reads["orders-"+s])),
  ...["RECEIVED","PROCESSED"].flatMap(s=>rowsOf(reads["orders-"+s])).filter(o=>!onBench.has(String(o.orderId??""))),
  ...rowsOf(reads["orders-VERIFIED"]).filter(o=>!o.releasedAt)].sort((a,b)=>String(a.requestedAt??"").localeCompare(String(b.requestedAt??""))));
 return {open,critical,overdue:critical.filter(n=>n.overdue),escalated:critical.filter(n=>n.escalatedAt),bench,statBench:bench.filter(s=>isPriority(s.priority)),statuses,
  recollect:rowsOf(reads["orders-RECOLLECT_REQUIRED"]),toCollect};
}

// ---------------- radiologist and radiographer (M12) ----------------
export function imagingView(reads){
 const all=rowsOf(reads.requests);
 const open=byPriority(all.filter(r=>!r.cancelledAt&&r.lifecycleState!=="VERIFIED"));
 const toReport=byPriority(open.filter(r=>r.lifecycleState==="ACQUIRED"));
 const verification=rowsOf(reads.verification).map((v,i)=>({v,i})).sort((a,b)=>Number(!!b.v.criticalFinding)-Number(!!a.v.criticalFinding)||a.i-b.i).map(x=>x.v);
 const acquisition=byPriority(rowsOf(reads.acquisition));
 return {open,byModality:countBy(open,"modalityCode"),byPriority:countBy(open,"priority").sort((a,b)=>priorityRank(a.value)-priorityRank(b.value)),
  statOpen:open.filter(r=>isPriority(r.priority)),toReport,verification,critical:verification.filter(v=>v.criticalFinding===true),acquisition,
  requestsCapped:!!reads.requests?.capped};
}

// ---------------- blood bank (M15) ----------------
export function bloodView(reads){
 const units=s=>rowsOf(reads["units-"+s]);
 const counts=BLOOD_STATES.map(state=>{const r=reads["units-"+state];return {state,phase:r?.phase??"loading",count:ok(r)?r.rows.length:null,capped:!!r?.capped};});
 const held=["AVAILABLE","RESERVED","QUARANTINED","RECEIVED"].flatMap(units);
 const available=units("AVAILABLE");
 return {counts,expiredHeld:held.filter(u=>u.expired===true),available,byGroup:countBy(available.filter(u=>u.expired!==true),"groupCode"),
  reserved:units("RESERVED"),quarantine:[...units("QUARANTINED"),...units("RECEIVED")],
  reactions:units("ISSUED").filter(u=>u.reservation?.reactionOpen===true),issued:units("ISSUED")};
}

/** Phase of a panel built from several reads: the worst of them, so one failed list is never hidden behind another's data. */
export function combinedPhase(reads,ids){
 const order=["login","denied","off","unavailable","loading"];
 const phases=ids.map(id=>reads[id]?.phase??"loading");
 for(const p of order)if(phases.includes(p))return p;
 return phases.every(p=>p==="empty")?"empty":"ready";
}
/** Reads that failed for a reason other than the role (shown once as a service status, never as zero). */
export function failedReads(role,reads){return SOURCES[role].filter(s=>["unavailable","off"].includes(reads[s.id]?.phase)).length;}

/**
 * Urgent strip: actionable exceptions only, each from a successful read. tone urgent = act now, warning = act soon.
 * Each item: {id,tone,count,capped,target}. Text keys live in DIAGNOSTICS_TEXT[lang].urgent[id].
 */
export function urgentItems(role,reads,now=Date.now(),today=localDay(now)){
 const items=[];
 const add=(id,tone,list,target,source)=>{if(list.length&&(!source||ok(reads[source])))items.push({id,tone,count:list.length,capped:!!reads[source]?.capped,target});};
 if(role==="pharmacy"){const v=pharmacyView(reads,now,{today}),t=TARGETS.pharmacy;
  add("stopRequests","urgent",v.stops,t.exceptions,"exceptions");add("statQueue","urgent",v.stat,t.queue,"queue");
  add("expiredStock","urgent",v.expired,t.stock,"stock");add("releaseDenied","warning",v.denied,t.release,"queue");}
 if(role==="laboratory"){const v=labView(reads,now),t=TARGETS.laboratory;
  add("criticalOverdue","urgent",v.overdue,t.critical,"critical");add("criticalOpen","urgent",v.critical.filter(n=>!n.overdue),t.critical,"critical");
  add("statBench","urgent",v.statBench,t.bench,"bench");add("recollect","warning",v.recollect,t.orders,"orders-RECOLLECT_REQUIRED");}
 if(role==="imaging"){const v=imagingView(reads),t=TARGETS.imaging;
  add("criticalFindings","urgent",v.critical,t.verify,"verification");add("statImaging","urgent",v.statOpen,t.requests,"requests");}
 if(role==="bloodbank"){const v=bloodView(reads),t=TARGETS.bloodbank;
  add("transfusionReactions","urgent",v.reactions,t.monitoring,"units-ISSUED");
  if(v.expiredHeld.length&&["AVAILABLE","RESERVED","QUARANTINED","RECEIVED"].every(s=>ok(reads["units-"+s])))items.push({id:"expiredUnits",tone:"urgent",count:v.expiredHeld.length,capped:false,target:t.inventory});}
 return items;
}

const EN={
 lists:"Work lists",open:"Open",loading:"Loading…",updated:"Read at {t}",showing:"Showing {n} of {m}",atLeast:"at least {n}",
 empty:"Nothing waiting.",denied:"Your role cannot view this list.",login:"Sign in again to see this list.",
 off:"This module is not switched on for this hospital yet.",unavailable:"Unavailable. This list could not be read, so this does not mean there is nothing waiting.",
 urgentTitle:"Needs attention now",noUrgent:"No urgent exceptions in the lists that could be read.",
 notConnected:"Not connected",attention:"Needs attention",check:"To check",
 priority:{STAT:"STAT",ASAP:"ASAP",URGENT:"Urgent",ROUTINE:"Routine"},
 pharmacy:{actions:{queue:"Open the dispensing queue",workbench:"Prepare dispensing",release:"Review a clinical release",exceptions:"Review dispensing exceptions",stock:"Check medicine stock"},title:"Pharmacy",subtitle:"Prescriptions, interventions, register checks and stock alerts",
  queue:"Prescriptions to verify and dispense",queueDesc:"Active orders, STAT first. Stage comes from the latest dispense.",
  kpis:"Dispensing at a glance",inQueue:"In queue",
  stage:{verify:"To verify and reserve",release:"Awaiting clinical release",handover:"Ready to hand over",denied:"Release denied",other:"In progress"},
  stageCounts:"Queue by stage",
  cols:{priority:"Priority",patient:"Patient",product:"Product",qty:"Quantity",stage:"Stage",kind:"Type",opened:"Opened",status:"Status",type:"Movement",batch:"Batch",
   expiry:"Expiry",location:"Location",onHand:"On hand",available:"Available",item:"Item",reorderPoint:"Reorder point",usable:"Usable stock",lot:"Lot",days:"Days left",proposed:"Proposed",reason:"Reason"},
  interventions:"Interventions",interventionsDesc:"Open dispensing exceptions: stop requests, unconfirmed handovers, unknown outcomes and discrepancies.",
  kind:{STOP_REQUESTED:"Stop requested",UNCONFIRMED_HANDOVER:"Handover not confirmed",OUTCOME_UNKNOWN:"Outcome unknown",STOCK_DISCREPANCY:"Stock discrepancy"},
  register:"Controlled-drug register checks",registerDesc:"Stock movements waiting for a second-person decision.",
  registerGap:"A controlled-drug register view is not connected: these lists do not say which products are controlled. Use the movement screen for the full record.",
  stockAlerts:"Stock alerts",stockDesc:"The pharmacy's own medicines; supplies of the stores are marked as such.",
  expired:"Expired batches still in stock",blocked:"Quarantined or recalled batches",outOfStock:"Medicines with nothing usable",low:"Medicines at or below their reorder level",near:"Lots expiring within the hospital's warning window",
  lowTable:"Low stock (stores)",nearTable:"Near expiry (stores)",expiredTable:"Expired pharmacy batches"},
 laboratory:{actions:{bench:"Open the bench worklist",results:"Enter results",specimen:"Review specimen",critical:"Acknowledge critical results",orders:"See laboratory orders"},title:"Laboratory",subtitle:"Specimens, critical results, turnaround and quality control",
  statusTitle:"Specimen worklist by status",statusDesc:"Laboratory orders by stage. Each figure is one read of up to 100 orders.",
  status:{REQUESTED:"Requested",ACCEPTED:"Accepted, to collect",COLLECTED:"Collected, in transit",RECEIVED:"Received in the laboratory",PROCESSED:"Results entered",RECOLLECT_REQUIRED:"Recollection needed"},
  statCount:"{n} STAT",
  toCollect:"Patients to collect",toCollectDesc:"Accepted orders waiting for a sample, most urgent first. Open the patient to call them and collect.",collect:"Collect",patient:"Patient",tests:"Tests",waiting:"Waiting",
  bench:"Bench worklist",benchDesc:"Received specimens of unfinished orders, STAT first.",
  cols:{priority:"Priority",accession:"Accession",specimen:"Specimen",received:"Received",entered:"Entered",verified:"Verified",interpretation:"Interpretation",raised:"Raised",due:"Acknowledge by",attempts:"Attempts",state:"State"},
  critical:"Critical results awaiting acknowledgement",criticalDesc:"Open critical notifications, oldest first.",overdue:"Overdue",escalated:"Escalated",
  tat:"Turnaround time breaches",tatGap:"Turnaround targets are not configured in the laboratory service, so breaches cannot be measured. Nothing is shown rather than a guess.",
  qc:"Quality control due",qcGap:"Quality control is not connected: the laboratory service reports QC as not configured. No QC schedule can be shown."},
 imaging:{actions:{acquisition:"Open the acquisition worklist",screening:"Review screening",study:"Open study",report:"Write a report",verify:"Verify reports",requests:"See imaging requests"},title:"Imaging",subtitle:"Requests, reporting, verification and critical findings",
  worklist:"Imaging request worklist",worklistDesc:"Open requests from the latest {n} requests, STAT first.",
  byModality:"By modality",byPriority:"By priority",
  cols:{priority:"Priority",accession:"Accession",procedure:"Procedure",modality:"Modality",state:"State",requested:"Requested",version:"Version",submitted:"Submitted",critical:"Critical finding"},
  state:{REQUESTED:"Requested",SCHEDULED:"Scheduled",ACQUIRED:"Acquired",REPORTED:"Reported",VERIFIED:"Verified"},
  acquisition:"Scheduled for acquisition",acquisitionDesc:"Booked examinations waiting to be performed.",
  toReport:"Reports to write",toReportDesc:"Acquired studies without a report, from the latest requests.",
  toVerify:"Reports to verify",toVerifyDesc:"Submitted reports waiting for a second radiologist, critical findings first.",
  critical:"Critical findings",criticalDesc:"Submitted reports marked as a critical finding and not yet verified.",yes:"Critical",amendment:"Amendment",original:"Original"},
 bloodbank:{actions:{bedside:"Bedside check before transfusion",reservation:"Check compatibility and reserve",intake:"Receive and screen units",issue:"Issue or return a unit",monitoring:"Transfusion monitoring",inventory:"Open the blood unit inventory"},title:"Blood bank",subtitle:"Units by state and expiry, reservations and quarantine",
  states:"Units by state",statesDesc:"One read of up to {n} units per state.",
  state:{AVAILABLE:"Available",RESERVED:"Reserved",QUARANTINED:"Quarantined",RECEIVED:"Received, awaiting screening",ISSUED:"Issued"},
  expiry:"Available units by expiry",expiryDesc:"Soonest expiry first.",byGroup:"Available by group",
  cols:{unit:"Unit",product:"Product",group:"Group",storage:"Storage",expires:"Expires",request:"Request",reservation:"Reservation",bedside:"Bedside checks",state:"State",received:"Received"},
  expired:"Expired",
  reserved:"Pending crossmatch and requests",reservedDesc:"Units reserved against a request and not yet issued.",
  crossmatchGap:"Crossmatch results are not listed on this home: they count only once a second person has verified them, under Laboratory results on the reservation screen.",
  quarantine:"Quarantine",quarantineDesc:"Units held in quarantine or awaiting screening review."},
 urgent:{stopRequests:"Stop requests to act on",statQueue:"STAT or ASAP prescriptions",expiredStock:"Expired batches still in stock",releaseDenied:"Clinical releases denied",
  criticalOverdue:"Critical results past their acknowledgement time",criticalOpen:"Critical results awaiting acknowledgement",statBench:"STAT or ASAP specimens on the bench",recollect:"Orders needing a new specimen",
  criticalFindings:"Critical findings awaiting verification",statImaging:"STAT or ASAP imaging requests",
  transfusionReactions:"Transfusion reactions open",expiredUnits:"Expired units still held"},
};
const FR={
 lists:"Listes de travail",open:"Ouvrir",loading:"Chargement…",updated:"Lu à {t}",showing:"{n} affichés sur {m}",atLeast:"au moins {n}",
 empty:"Rien en attente.",denied:"Votre rôle ne permet pas de consulter cette liste.",login:"Reconnectez-vous pour voir cette liste.",
 off:"Ce module n’est pas encore activé pour cet hôpital.",unavailable:"Indisponible. Cette liste n’a pas pu être lue ; cela ne signifie pas qu’il n’y a rien en attente.",
 urgentTitle:"À traiter maintenant",noUrgent:"Aucune urgence dans les listes qui ont pu être lues.",
 notConnected:"Non connecté",attention:"À traiter",check:"À vérifier",
 priority:{STAT:"STAT",ASAP:"Dès que possible",URGENT:"Urgent",ROUTINE:"Routine"},
 pharmacy:{actions:{queue:"Ouvrir la file de dispensation",workbench:"Préparer la dispensation",release:"Examiner une libération clinique",exceptions:"Examiner les exceptions de dispensation",stock:"Vérifier le stock de médicaments"},title:"Pharmacie",subtitle:"Prescriptions, interventions, contrôles du registre et alertes de stock",
  queue:"Prescriptions à valider et à dispenser",queueDesc:"Ordonnances actives, STAT en premier. L’étape vient de la dernière dispensation.",
  kpis:"Dispensation en bref",inQueue:"En file d’attente",
  stage:{verify:"À valider et réserver",release:"En attente de libération clinique",handover:"Prête à remettre",denied:"Libération refusée",other:"En cours"},
  stageCounts:"File par étape",
  cols:{priority:"Priorité",patient:"Patient",product:"Produit",qty:"Quantité",stage:"Étape",kind:"Type",opened:"Ouverte",status:"Statut",type:"Mouvement",batch:"Lot",
   expiry:"Péremption",location:"Emplacement",onHand:"En stock",available:"Disponible",item:"Article",reorderPoint:"Seuil de réapprovisionnement",usable:"Stock utilisable",lot:"Lot",days:"Jours restants",proposed:"Proposé",reason:"Motif"},
  interventions:"Interventions",interventionsDesc:"Exceptions de dispensation ouvertes : demandes d’arrêt, remises non confirmées, issues inconnues et écarts.",
  kind:{STOP_REQUESTED:"Arrêt demandé",UNCONFIRMED_HANDOVER:"Remise non confirmée",OUTCOME_UNKNOWN:"Issue inconnue",STOCK_DISCREPANCY:"Écart de stock"},
  register:"Contrôles du registre des stupéfiants",registerDesc:"Mouvements de stock en attente de la décision d’une deuxième personne.",
  registerGap:"Aucune vue du registre des stupéfiants n’est connectée : ces listes n’indiquent pas quels produits sont contrôlés. Utilisez l’écran des mouvements pour le dossier complet.",
  stockAlerts:"Alertes de stock",stockDesc:"Lots de la pharmacie ; stock bas et péremption proche selon les rapports du magasin et les réglages de l’hôpital.",
  expired:"Lots périmés encore en stock",blocked:"Lots en quarantaine ou rappelés",outOfStock:"Médicaments sans rien d’utilisable",low:"Médicaments au seuil de réapprovisionnement ou en dessous",near:"Lots qui périment dans la période d’alerte de l’hôpital",
  lowTable:"Stock bas (magasin)",nearTable:"Péremption proche (magasin)",expiredTable:"Lots de pharmacie périmés"},
 laboratory:{actions:{bench:"Ouvrir la liste de paillasse",results:"Saisir les résultats",specimen:"Examiner l’échantillon",critical:"Acquitter les résultats critiques",orders:"Voir les demandes de laboratoire"},title:"Laboratoire",subtitle:"Échantillons, résultats critiques, délais et contrôle qualité",
  statusTitle:"Échantillons par statut",statusDesc:"Demandes de laboratoire par étape. Chaque chiffre provient d’une lecture de 100 demandes au plus.",
  status:{REQUESTED:"Demandées",ACCEPTED:"Acceptées, à prélever",COLLECTED:"Prélevées, en transit",RECEIVED:"Reçues au laboratoire",PROCESSED:"Résultats saisis",RECOLLECT_REQUIRED:"Nouveau prélèvement requis"},
  statCount:"{n} STAT",
  toCollect:"Patients à prélever",toCollectDesc:"Demandes acceptées en attente d’échantillon, les plus urgentes en premier. Ouvrez le patient pour l’appeler et prélever.",collect:"Prélever",patient:"Patient",tests:"Examens",waiting:"Attente",
  bench:"Liste de paillasse",benchDesc:"Échantillons reçus des demandes non terminées, STAT en premier.",
  cols:{priority:"Priorité",accession:"N° d’enregistrement",specimen:"Échantillon",received:"Reçu",entered:"Saisis",verified:"Validés",interpretation:"Interprétation",raised:"Émis",due:"À acquitter avant",attempts:"Tentatives",state:"État"},
  critical:"Résultats critiques à acquitter",criticalDesc:"Notifications critiques ouvertes, les plus anciennes en premier.",overdue:"En retard",escalated:"Escaladé",
  tat:"Dépassements de délai de rendu",tatGap:"Aucun délai cible n’est configuré dans le service de laboratoire : les dépassements ne peuvent pas être mesurés. Rien n’est affiché plutôt qu’une estimation.",
  qc:"Contrôles qualité à réaliser",qcGap:"Le contrôle qualité n’est pas connecté : le service de laboratoire indique qu’il n’est pas configuré. Aucun calendrier ne peut être affiché."},
 imaging:{actions:{acquisition:"Ouvrir la liste d’acquisition",screening:"Examiner le dépistage",study:"Ouvrir l’étude",report:"Rédiger un compte rendu",verify:"Valider les comptes rendus",requests:"Voir les demandes d’imagerie"},title:"Imagerie",subtitle:"Demandes, comptes rendus, validation et résultats critiques",
  worklist:"Liste des demandes d’imagerie",worklistDesc:"Demandes ouvertes parmi les {n} dernières, STAT en premier.",
  byModality:"Par modalité",byPriority:"Par priorité",
  cols:{priority:"Priorité",accession:"N° d’examen",procedure:"Examen",modality:"Modalité",state:"État",requested:"Demandé",version:"Version",submitted:"Soumis",critical:"Résultat critique"},
  state:{REQUESTED:"Demandé",SCHEDULED:"Programmé",ACQUIRED:"Réalisé",REPORTED:"Interprété",VERIFIED:"Validé"},
  acquisition:"Programmés pour acquisition",acquisitionDesc:"Examens réservés en attente de réalisation.",
  toReport:"Comptes rendus à rédiger",toReportDesc:"Examens réalisés sans compte rendu, parmi les dernières demandes.",
  toVerify:"Comptes rendus à valider",toVerifyDesc:"Comptes rendus soumis en attente d’un second radiologue, résultats critiques en premier.",
  critical:"Résultats critiques",criticalDesc:"Comptes rendus soumis signalant un résultat critique, pas encore validés.",yes:"Critique",amendment:"Avenant",original:"Original"},
 bloodbank:{actions:{bedside:"Contrôle au chevet avant transfusion",reservation:"Vérifier la compatibilité et réserver",intake:"Réceptionner et dépister les unités",issue:"Délivrer ou reprendre une unité",monitoring:"Surveillance transfusionnelle",inventory:"Ouvrir l’inventaire des unités de sang"},title:"Banque du sang",subtitle:"Unités par état et péremption, réservations et quarantaine",
  states:"Unités par état",statesDesc:"Une lecture de {n} unités au plus par état.",
  state:{AVAILABLE:"Disponibles",RESERVED:"Réservées",QUARANTINED:"En quarantaine",RECEIVED:"Reçues, dépistage à revoir",ISSUED:"Délivrées"},
  expiry:"Unités disponibles par péremption",expiryDesc:"Péremption la plus proche en premier.",byGroup:"Disponibles par groupe",
  cols:{unit:"Unité",product:"Produit",group:"Groupe",storage:"Stockage",expires:"Péremption",request:"Demande",reservation:"Réservation",bedside:"Contrôles au lit",state:"État",received:"Reçue"},
  expired:"Périmée",
  reserved:"Compatibilités et demandes en attente",reservedDesc:"Unités réservées pour une demande et pas encore délivrées.",
  crossmatchGap:"Les résultats de compatibilité ne sont pas listés sur cet accueil : ils ne comptent qu’après validation par une seconde personne, dans Résultats du laboratoire sur l’écran de réservation.",
  quarantine:"Quarantaine",quarantineDesc:"Unités en quarantaine ou en attente de revue du dépistage."},
 urgent:{stopRequests:"Demandes d’arrêt à traiter",statQueue:"Prescriptions STAT ou dès que possible",expiredStock:"Lots périmés encore en stock",releaseDenied:"Libérations cliniques refusées",
  criticalOverdue:"Résultats critiques au-delà du délai d’acquittement",criticalOpen:"Résultats critiques à acquitter",statBench:"Échantillons STAT ou dès que possible à la paillasse",recollect:"Demandes nécessitant un nouveau prélèvement",
  criticalFindings:"Résultats critiques à valider",statImaging:"Demandes d’imagerie STAT ou dès que possible",
  transfusionReactions:"Réactions transfusionnelles ouvertes",expiredUnits:"Unités périmées encore détenues"},
};
export const DIAGNOSTICS_TEXT=Object.freeze({en:EN,fr:FR});
export const ROW_LIMIT=8;
