package org.medicuria.pharmacy;

import static org.medicuria.pharmacy.Db.S;
import static org.medicuria.pharmacy.Db.m;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.pharmacy.Domain.*;

/**
 * The pharmacist's reports figures (drawn page "Reports"): aggregates over handovers, order feeds, movements and
 * controlled stock in a period of 1, 7 or 30 days ending today in the facility zone. Read-only under pharmacy.read
 * (the hospital-statistician STATISTICS_READ permission is a separate, aggregate-only right and is not needed here).
 * Quantities of different units are never added together. No query invents a medicine group: the group is the medicine
 * class of the hospital's approved reference (medicine_reference), empty when the hospital has not given one.
 */
@Service
public class ReportsService {
 private final Db db;
 private final MedicineList medicines;
 public ReportsService(Db db,org.springframework.beans.factory.ObjectProvider<MedicineList> medicines){this.db=db;this.medicines=medicines.getIfAvailable(()->MedicineList.NONE);}

 /** last: the last day of the period (today, or the one chosen day). */
 private record Window(Instant from,Instant to,Instant previousFrom,LocalDate today,LocalDate last,ZoneId zone,int days){
  OffsetDateTime fromTs(Db d){return d.ts(from);}
  OffsetDateTime toTs(Db d){return d.ts(to);}
 }

 /** Setting MEDICINE_EXPIRY_WARNING_DAYS, or the default. Call inside a scope. */
 private int expiryWarningDays(){
  var found=db.rows("SELECT body FROM "+S+"governed_config_versions WHERE kind=? AND config_key=? AND status='ACTIVE'",DispenseService.DISPENSING_KIND,DispenseService.MEDICINE_EXPIRY_WARNING_DAYS);
  return found.size()==1&&db.map(found.getFirst().get("body")).get("days") instanceof Number n?n.intValue():DispenseService.DEFAULT_EXPIRY_WARNING_DAYS;
 }
 /** The period in whole days of the hospital's time zone, with the period of the same length before it. Refused while no zone is known. */
 private Window window(Actor a,int days){
  if(days!=1&&days!=7&&days!=30)throw new Violation("invalid_period");
  ZoneId zone=db.zones.read(a.cell(),a.facility()).orElseThrow(()->new Violation("facility_zone_not_configured"));
  LocalDate today=LocalDate.ofInstant(db.now(),zone);
  LocalDate start=today.minusDays(days-1L);
  return span(start,today,today,zone,days);
 }
 /** The whole days from start to last, both included, and the same number of days just before. */
 private static Window span(LocalDate start,LocalDate last,LocalDate today,ZoneId zone,int days){
  return new Window(start.atStartOfDay(zone).toInstant(),last.plusDays(1).atStartOfDay(zone).toInstant(),start.minusDays(days).atStartOfDay(zone).toInstant(),today,last,zone,days);
 }

 /** One chosen day of the hospital's calendar (today or earlier), with the day before it for comparison. Refused for a day that is not a date or lies ahead. */
 private Window dayWindow(Actor a,String day){
  ZoneId zone=db.zones.read(a.cell(),a.facility()).orElseThrow(()->new Violation("facility_zone_not_configured"));
  LocalDate today=LocalDate.ofInstant(db.now(),zone),d;
  try{d=LocalDate.parse(day);}catch(RuntimeException e){throw new Violation("invalid_period");}
  if(d.isAfter(today))throw new Violation("invalid_period");
  return span(d,d,today,zone,1);
 }

 /** The pharmacy figures of 1, 7 or 30 days, with the figures of the period before for comparison. */
 public Map<String,Object> summary(Actor a,int days){
  a.require(Perm.READ);
  return summary(a,window(a,days));
 }
 /** The same figures for one chosen day (the daily dispensing report of an earlier day), with the day before it for comparison. */
 public Map<String,Object> summaryOfDay(Actor a,String day){
  a.require(Perm.READ);
  return summary(a,dayWindow(a,day));
 }
 private Map<String,Object> summary(Actor a,Window w){
  List<MedicineCodes.Entry> list=medicines.entries(a); // read with no transaction open
  Set<String> controlledNames=MedicineCodes.controlledByName(list);
  return db.scoped(a,()->{
   String groups=MedicineReferenceService.classesByCode(db,list);
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("days",w.days());out.put("from",w.from().toString());out.put("to",w.to().toString());out.put("zone",w.zone().getId());
   var handed=db.one("SELECT count(*) AS events,coalesce(count(DISTINCT d.order_ref),0) AS prescriptions,count(DISTINCT d.patient_ref) AS patients FROM "+S+"handovers h JOIN "+S+"dispenses d ON d.cell_id=h.cell_id AND d.facility_id=h.facility_id AND d.dispense_id=h.dispense_id WHERE h.occurred_at>=? AND h.occurred_at<?",w.fromTs(db),w.toTs(db));
   out.put("handedEvents",((Number)handed.get("events")).longValue());
   out.put("handedPrescriptions",((Number)handed.get("prescriptions")).longValue());
   out.put("handedPatients",((Number)handed.get("patients")).longValue());
   // The same figures for the period just before (yesterday when days=1), for the drawn comparison.
   var before=db.one("SELECT count(*) AS events,count(DISTINCT d.order_ref) AS prescriptions,count(DISTINCT d.patient_ref) AS patients FROM "+S+"handovers h JOIN "+S+"dispenses d ON d.cell_id=h.cell_id AND d.facility_id=h.facility_id AND d.dispense_id=h.dispense_id WHERE h.occurred_at>=? AND h.occurred_at<?",db.ts(w.previousFrom()),w.fromTs(db));
   out.put("previous",m("from",w.previousFrom().toString(),"to",w.from().toString(),"handedEvents",before.get("events"),"handedPrescriptions",before.get("prescriptions"),"handedPatients",before.get("patients")));
   out.put("byProduct",db.rows("SELECT d.product_code,max(r.medicine_class) AS medicine_class,d.unit,count(*) AS events,count(DISTINCT d.order_ref) AS prescriptions,sum(h.quantity) AS units FROM "+S+"handovers h JOIN "+S+"dispenses d ON d.cell_id=h.cell_id AND d.facility_id=h.facility_id AND d.dispense_id=h.dispense_id LEFT JOIN jsonb_each_text(?::jsonb) AS r(product_code,medicine_class) ON r.product_code=d.product_code WHERE h.occurred_at>=? AND h.occurred_at<? GROUP BY d.product_code,d.unit ORDER BY d.product_code,d.unit",groups,w.fromTs(db),w.toTs(db)));
   // Medicine groups (drawn "Given by medicine group"): one line for each group and unit; medicineClass is null for medicines without a group.
   out.put("byClass",db.rows("SELECT r.medicine_class,d.unit,count(DISTINCT d.order_ref) AS prescriptions,sum(h.quantity) AS units FROM "+S+"handovers h JOIN "+S+"dispenses d ON d.cell_id=h.cell_id AND d.facility_id=h.facility_id AND d.dispense_id=h.dispense_id LEFT JOIN jsonb_each_text(?::jsonb) AS r(product_code,medicine_class) ON r.product_code=d.product_code WHERE h.occurred_at>=? AND h.occurred_at<? GROUP BY r.medicine_class,d.unit ORDER BY r.medicine_class NULLS LAST,d.unit",groups,w.fromTs(db),w.toTs(db)));
   out.put("handedRows",db.rows("SELECT d.patient_ref,d.product_code,h.quantity,d.unit,h.actor_id AS handed_over_by,h.occurred_at FROM "+S+"handovers h JOIN "+S+"dispenses d ON d.cell_id=h.cell_id AND d.facility_id=h.facility_id AND d.dispense_id=h.dispense_id WHERE h.occurred_at>=? AND h.occurred_at<? ORDER BY h.occurred_at LIMIT 500",w.fromTs(db),w.toTs(db)));
   out.put("byDay",db.rows("SELECT ((h.occurred_at AT TIME ZONE ?) + INTERVAL '0' SECOND)::date AS day,count(*) AS count FROM "+S+"handovers h WHERE h.occurred_at>=? AND h.occurred_at<? GROUP BY 1 ORDER BY 1",w.zone().getId(),w.fromTs(db),w.toTs(db)));
   // Fill result over prescription items first received in the period (feed audit), state read now.
   var fill=db.one("WITH rx AS (SELECT e.aggregate_id AS order_ref,min(e.recorded_at) AS received_at FROM "+S+"audit_events e WHERE e.aggregate_type='ORDER_FEED' AND e.action='RECEIVED' GROUP BY e.aggregate_id), "+
    "given AS (SELECT d.order_ref,sum(coalesce(d.covers_quantity,h.quantity)) AS quantity FROM "+S+"handovers h JOIN "+S+"dispenses d ON d.cell_id=h.cell_id AND d.facility_id=h.facility_id AND d.dispense_id=h.dispense_id WHERE d.given_in_error_at IS NULL GROUP BY d.order_ref) "+
    "SELECT count(*) AS received,count(*) FILTER (WHERE COALESCE(g.quantity,0)>=o.quantity) AS full_n,"+
    "count(*) FILTER (WHERE COALESCE(g.quantity,0)>0 AND g.quantity<o.quantity) AS partial_n,"+
    "count(*) FILTER (WHERE COALESCE(g.quantity,0)=0) AS none_n "+
    "FROM "+S+"order_feed o JOIN rx ON rx.order_ref=o.order_ref LEFT JOIN given g ON g.order_ref=o.order_ref WHERE rx.received_at>=? AND rx.received_at<?",w.fromTs(db),w.toTs(db));
   out.put("received",((Number)fill.get("received")).longValue());
   out.put("fillFull",((Number)fill.get("fullN")).longValue());
   out.put("fillPartial",((Number)fill.get("partialN")).longValue());
   out.put("fillNone",((Number)fill.get("noneN")).longValue());
   out.put("partials",db.rows("WITH given AS (SELECT d.order_ref,sum(coalesce(d.covers_quantity,h.quantity)) AS quantity FROM "+S+"handovers h JOIN "+S+"dispenses d ON d.cell_id=h.cell_id AND d.facility_id=h.facility_id AND d.dispense_id=h.dispense_id WHERE d.given_in_error_at IS NULL GROUP BY d.order_ref) "+
    "SELECT o.order_ref,o.patient_ref,o.patient_label,o.product_code,o.quantity AS ordered,o.unit,COALESCE(g.quantity,0) AS given,"+
    // Why it was not fully given: the reason of the last part supply that carries one.
    "(SELECT p.partial_reason_code FROM "+S+"dispenses p WHERE p.cell_id=o.cell_id AND p.facility_id=o.facility_id AND p.order_ref=o.order_ref AND p.partial_reason_code IS NOT NULL AND p.status<>'RESERVATION_RELEASED' ORDER BY p.reserved_at DESC LIMIT 1) AS partial_reason_code FROM "+S+"order_feed o LEFT JOIN given g ON g.order_ref=o.order_ref "+
    "WHERE o.status='ACTIVE' AND COALESCE(g.quantity,0)>0 AND COALESCE(g.quantity,0)<o.quantity ORDER BY o.updated_at LIMIT 200"));
   // The seven days of handovers up to the last day of the period (today, or the chosen day), regardless of its length (the drawn 7-day chart).
   LocalDate s7=w.last().minusDays(6);
   Instant f7=s7.atStartOfDay(w.zone()).toInstant();
   out.put("last7",db.rows("SELECT ((h.occurred_at AT TIME ZONE ?) + INTERVAL '0' SECOND)::date AS day,count(*) AS count FROM "+S+"handovers h WHERE h.occurred_at>=? AND h.occurred_at<? GROUP BY 1 ORDER BY 1",w.zone().getId(),db.ts(f7),w.toTs(db)));
   // Approved movements in the period, as event counts (quantities of different units are never summed).
   var moves=db.one("SELECT count(*) FILTER (WHERE movement_type='RECEIPT') AS received,count(*) FILTER (WHERE movement_type='RETURN') AS returned,count(*) FILTER (WHERE movement_type='ADJUST_OUT') AS waste FROM "+S+"movement_requests WHERE status='APPROVED' AND decided_at>=? AND decided_at<?",w.fromTs(db),w.toTs(db));
   out.put("receivedEvents",((Number)moves.get("received")).longValue());
   out.put("returnedEvents",((Number)moves.get("returned")).longValue());
   out.put("wasteEvents",((Number)moves.get("waste")).longValue());
   // The same movements in quantities, one line for each kind and unit, and what was handed over for each unit.
   out.put("movedUnits",db.rows("SELECT mr.movement_type,b.unit,sum(mr.quantity) AS quantity,count(*) AS events FROM "+S+"movement_requests mr JOIN "+S+"batches b ON b.cell_id=mr.cell_id AND b.facility_id=mr.facility_id AND b.batch_id=mr.batch_id WHERE mr.status='APPROVED' AND mr.decided_at>=? AND mr.decided_at<? GROUP BY mr.movement_type,b.unit ORDER BY mr.movement_type,b.unit",w.fromTs(db),w.toTs(db)));
   out.put("givenUnits",db.rows("SELECT d.unit,sum(h.quantity) AS quantity,count(*) AS events FROM "+S+"handovers h JOIN "+S+"dispenses d ON d.cell_id=h.cell_id AND d.facility_id=h.facility_id AND d.dispense_id=h.dispense_id WHERE h.occurred_at>=? AND h.occurred_at<? GROUP BY d.unit ORDER BY d.unit",w.fromTs(db),w.toTs(db)));
   // Controlled medicines: the hospital's own PRODUCT_CONTROL configuration, and always the names of the fixed list that have stock here.
   Set<String> controlledCodes=new TreeSet<>(controlledNames);
   for(Map<String,Object> cfg:db.rows("SELECT config_key,body FROM "+S+"governed_config_versions WHERE kind='PRODUCT_CONTROL' AND status='ACTIVE'"))
    if(cfg.get("body") instanceof Map<?,?> b&&Boolean.TRUE.equals(b.get("controlled")))controlledCodes.add((String)cfg.get("configKey"));
   List<Map<String,Object>> controlled=new ArrayList<>();
   for(String product:controlledCodes)
    for(Map<String,Object> bal:db.rows("SELECT b.unit,coalesce(sum(s.on_hand),0) AS on_hand,coalesce(sum(s.on_hand-s.reserved),0) AS available FROM "+S+"batches b LEFT JOIN "+S+"stock_balances s ON s.cell_id=b.cell_id AND s.facility_id=b.facility_id AND s.batch_id=b.batch_id WHERE b.product_code=? GROUP BY b.unit",product))
     controlled.add(m("productCode",product,"unit",bal.get("unit"),"onHand",bal.get("onHand"),"available",bal.get("available")));
   out.put("controlled",controlled);
   if(!controlled.isEmpty()){
    List<String> products=controlled.stream().map(c->(String)c.get("productCode")).toList();
    String in=String.join(",",Collections.nCopies(products.size(),"?"));
    List<Object> args=new ArrayList<>(products);args.add(w.fromTs(db));args.add(w.toTs(db));
    out.put("controlledOuts",db.rows("SELECT d.product_code,b.batch_no,d.patient_ref,h.recipient_ref,h.quantity,d.unit,h.actor_id AS handed_over_by,h.witness_id,h.occurred_at FROM "+S+"handovers h JOIN "+S+"dispenses d ON d.cell_id=h.cell_id AND d.facility_id=h.facility_id AND d.dispense_id=h.dispense_id JOIN "+S+"batches b ON b.cell_id=d.cell_id AND b.facility_id=d.facility_id AND b.batch_id=d.batch_id WHERE d.product_code IN ("+in+") AND h.occurred_at>=? AND h.occurred_at<? ORDER BY h.occurred_at DESC LIMIT 200",args.toArray()));
    // Controlled register, stock side: every approved movement of a controlled medicine in the period, with who wrote it, who approved it, and the
    // witness of a destruction. The approver is never given as the witness: without a recorded one witness_id is empty.
    out.put("controlledMoves",db.rows("SELECT b.product_code,b.batch_no,mr.movement_type,mr.quantity,b.unit,mr.location_code,mr.reason_code,mr.source_ref,mr.proposed_by,mr.decided_by,mr.witness_id,mr.witnessed_at,mr.decided_at FROM "+S+"movement_requests mr JOIN "+S+"batches b ON b.cell_id=mr.cell_id AND b.facility_id=mr.facility_id AND b.batch_id=mr.batch_id "+
     "WHERE mr.status='APPROVED' AND b.product_code IN ("+in+") AND mr.decided_at>=? AND mr.decided_at<? ORDER BY mr.decided_at LIMIT 500",args.toArray()));
   }else{out.put("controlledOuts",List.of());out.put("controlledMoves",List.of());}
   // Out-of-stock count now (products with batches but nothing usable), for the reports card.
   long outNow=db.jdbc.queryForObject("SELECT count(DISTINCT b.product_code) FROM "+S+"batches b WHERE NOT EXISTS (SELECT 1 FROM "+S+"stock_balances s WHERE s.cell_id=b.cell_id AND s.facility_id=b.facility_id AND s.batch_id=b.batch_id AND s.on_hand>s.reserved) AND EXISTS (SELECT 1 FROM "+S+"stock_balances s WHERE s.cell_id=b.cell_id AND s.facility_id=b.facility_id AND s.batch_id=b.batch_id)",Long.class);
   out.put("outOfStockProducts",outNow);
   int warn=expiryWarningDays();
   long expiring=db.jdbc.queryForObject("SELECT count(*) FROM "+S+"batches b WHERE b.expiry_date>? AND b.expiry_date<=? AND EXISTS (SELECT 1 FROM "+S+"stock_balances s WHERE s.cell_id=b.cell_id AND s.facility_id=b.facility_id AND s.batch_id=b.batch_id AND s.on_hand>0)",Long.class,w.today(),w.today().plusDays(warn));
   out.put("batchesExpiringSoon",expiring);out.put("expiryWarningDays",warn);
   // Kept for one release for screens of the version before; the name is older than the setting.
   out.put("batchesExpiring90",expiring);
   return out;
  });
 }
}
