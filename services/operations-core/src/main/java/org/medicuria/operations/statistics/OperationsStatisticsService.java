package org.medicuria.operations.statistics;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.function.Predicate;
import java.util.function.Supplier;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.medicuria.operations.Issue71ModuleGateFilter;
import org.medicuria.operations.api.MoneyMovements;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.medicuria.operations.domain.WorkflowViolation;
import org.medicuria.operations.statistics.StatResult.Counts;
import org.medicuria.operations.statistics.StatResult.Reason;
import org.medicuria.operations.statistics.StatResult.Unit;

/**
 * Facility aggregates over this service's own tables (statistics contract v1): theatre cases (M14), blood bank (M15) and billing (M19).
 *
 * Read-only. Every figure is read in ONE scoped PostgreSQL transaction bound to the caller's cell and facility, exactly as the
 * module read paths bind it (restricted non-owner runtime role, FORCE row-level security), so a figure can only count the caller's
 * own facility. Nothing here selects a patient reference, an encounter or visit reference, an invoice or receipt number, a staff
 * id, a name or free text: breakdown values are configured codes (procedure, room, product, group, source kind, tender, currency)
 * or fixed states. An area whose module is switched off (Issue #71 gate) is answered without reading its tables.
 */
@Service
public class OperationsStatisticsService {
 public static final List<String> AREAS=List.of("surgery","blood","finance");
 private static final Map<String,String> MODULE=Map.of("surgery","M14","blood","M15","finance","M19");
 private static final String S="medicuria_operations.";
 private static final List<String> NONE=List.of();
 private final JdbcTemplate jdbc;
 private final TransactionTemplate tx;
 private final String expectedRole;
 private final Predicate<String> moduleEnabled;
 private final MoneyMovements money;

 @Autowired
 public OperationsStatisticsService(JdbcTemplate jdbc,PlatformTransactionManager manager,@Value("${medicuria.ops.db-runtime-role}") String expectedRole,MoneyMovements money){
  this(jdbc,manager,expectedRole,module->Issue71ModuleGateFilter.authorized(module,System::getenv),money);
 }
 public OperationsStatisticsService(JdbcTemplate jdbc,PlatformTransactionManager manager,String expectedRole,Predicate<String> moduleEnabled,MoneyMovements money){
  this.jdbc=jdbc;this.tx=new TransactionTemplate(manager);this.tx.setReadOnly(true);
  if(!"medicuria_operations_runtime".equals(expectedRole))
   throw new IllegalStateException("operations_db_role_must_be_least_privileged");
  this.expectedRole=expectedRole;this.moduleEnabled=Objects.requireNonNull(moduleEnabled);this.money=Objects.requireNonNull(money);
 }

 /** The same scope binding as OperationsStore.scoped and BillingCore.scoped. */
 private <T> T scoped(Actor actor,Supplier<T> operation){
  return Objects.requireNonNull(tx.execute(t->{
   // One round trip: the role check and the transaction-local scope together (they were 4 separate queries per transaction).
   java.util.Map<String,Object> gate=jdbc.queryForMap("SELECT (SELECT rolcanlogin AND NOT rolinherit AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication FROM pg_roles WHERE rolname=current_user) AS safe,current_user::text AS principal,"+
    "set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true)",actor.cell().toString(),actor.facility().toString());
   Boolean safe=(Boolean)gate.get("safe");String principal=(String)gate.get("principal");
   if(!expectedRole.equals(principal)||!Boolean.TRUE.equals(safe))throw new WorkflowViolation("database_role_denied");
   return operation.get();
  }));
 }

 /** The areas this service can report on. */
 public Map<String,Object> areas(Actor a){
  a.require(StatisticsAdmission.PERMISSION);
  return Map.of("areas",AREAS);
 }

 /**
  * The figures of one area for a period. Needs ops:statistics_read. Indicators are declared before the figures, so an area that is switched off
  * still says what it would report.
  */
 public Map<String,Object> report(Actor a,String area,String from,String to,String zone){
  a.require(StatisticsAdmission.PERMISSION);
  if(area==null||!AREAS.contains(area))throw StatisticsException.unknownArea();
  StatPeriod p=StatPeriod.parse(from,to,zone);
  Instant cutoff=Instant.now();
  StatResult r=new StatResult(area,p,cutoff);
  switch(area){
   case "surgery"->declareSurgery(r);
   case "blood"->declareBlood(r);
   default->declareFinance(r);
  }
  if(!moduleEnabled.test(MODULE.get(area)))return r.moduleDisabled().toMap();
  return scoped(a,()->{
   switch(area){
    case "surgery"->surgery(r,a,p,cutoff);
    case "blood"->blood(r,a,p,cutoff);
    default->finance(r,a,p,cutoff);
   }
   return r.toMap();
  });
 }

 // ------------------------------------------------------------------ shared query helper
 private record Cell(Map<String,String> breakdown,long n){}

 /**
  * {@code inner} selects one row per counted thing with a column {@code d_<key>} for each breakdown key (and any column {@code agg} needs).
  * Returns the figure for the {@code required} keys alone (the total when there are none) and once more for each {@code optional} key.
  */
 private List<Cell> grouped(String inner,String agg,List<String> required,List<String> optional,Object...args){
  List<String> dims=new ArrayList<>(required);dims.addAll(optional);
  StringBuilder sql=new StringBuilder("SELECT ");
  for(String d:dims)sql.append("d_").append(d).append(",GROUPING(d_").append(d).append(") AS g_").append(d).append(',');
  String base=required.stream().map(d->"d_"+d).collect(Collectors.joining(","));
  List<String> sets=new ArrayList<>();
  sets.add("("+base+")");
  for(String o:optional)sets.add("("+(base.isEmpty()?"":base+",")+"d_"+o+")");
  sql.append(agg).append(" AS n FROM (").append(inner).append(") s GROUP BY GROUPING SETS(").append(String.join(",",sets)).append(")");
  Map<Map<String,String>,Long> merged=new LinkedHashMap<>();
  for(Map<String,Object> row:jdbc.queryForList(sql.toString(),args)){
   Map<String,String> b=new TreeMap<>();
   for(String d:dims){
    if(((Number)row.get("g_"+d)).intValue()!=0)continue;
    Object v=row.get("d_"+d);
    b.put(d,v==null||v.toString().isBlank()?"unknown":v.toString().trim());
   }
   merged.merge(b,((Number)row.get("n")).longValue(),Long::sum);
  }
  List<Cell> out=new ArrayList<>();
  merged.forEach((b,n)->out.add(new Cell(b,n)));
  return out;
 }
 /** One kind of money movement as report cells: for a count the total and each currency, for an amount each currency and, when there is one, each way of payment. */
 private static List<Cell> moved(List<MoneyMovements.Sum> sums,MoneyMovements.Kind kind,boolean count){
  Map<Map<String,String>,Long> by=new LinkedHashMap<>();
  if(count)by.put(new TreeMap<>(),0L);
  for(MoneyMovements.Sum s:sums){
   if(s.kind()!=kind)continue;
   long n=count?s.receipts():s.amountMinor();
   if(count)by.merge(new TreeMap<>(),n,Long::sum);
   by.merge(new TreeMap<>(Map.of("currency",s.currency())),n,Long::sum);
   if(!count&&s.tender()!=null)by.merge(new TreeMap<>(Map.of("currency",s.currency(),"category",s.tender())),n,Long::sum);
  }
  List<Cell> out=new ArrayList<>();
  by.forEach((b,n)->out.add(new Cell(b,n)));
  return out;
 }
 private static void counts(StatResult r,String indicator,List<Cell> cells){
  for(Cell c:cells)r.count(indicator,c.breakdown(),c.n());
 }
 private long one(String sql,Object...args){
  Long n=jdbc.queryForObject(sql,Long.class,args);return n==null?0:n;
 }
 private static long pick(List<Cell> cells,Map<String,String> breakdown){
  for(Cell c:cells)if(c.breakdown().equals(breakdown))return c.n();
  return 0;
 }

 // ------------------------------------------------------------------ surgery (M14)
 private static void declareSurgery(StatResult r){
  r.indicator("surgery.cases_scheduled","Theatre cases scheduled to start in the period (one case carries one procedure code)",
    "Interventions programmées pour débuter pendant la période (un dossier porte un seul code d'acte)",Unit.COUNT,Counts.EVENTS)
   .indicator("surgery.cases_completed","Procedures completed in the period (procedure end time; one case carries one procedure code)",
    "Interventions terminées pendant la période (heure de fin de l'acte ; un dossier porte un seul code d'acte)",Unit.COUNT,Counts.EVENTS)
   .indicator("surgery.cases_cancelled","Theatre cases cancelled in the period (date of cancellation; status: the stage the case had reached when it was cancelled)",
    "Interventions annulées pendant la période (date de l'annulation ; statut : étape atteinte par le dossier au moment de l'annulation)",Unit.COUNT,Counts.EVENTS)
   .indicator("surgery.cases_rescheduled","Theatre cases rescheduled in the period (a booked case given a new slot)",
    "Interventions reprogrammées pendant la période (dossier déjà programmé ayant reçu un nouveau créneau)",Unit.COUNT,Counts.EVENTS)
   .indicator("surgery.emergency_share","Share of scheduled cases with emergency priority",
    "Part des interventions programmées en priorité urgence vitale",Unit.PERCENT,Counts.EVENTS)
   .indicator("surgery.elective_share","Share of scheduled cases with elective priority",
    "Part des interventions programmées en priorité élective",Unit.PERCENT,Counts.EVENTS)
   .indicator("surgery.cancelled_on_day_of_surgery","Theatre cases cancelled on the day they were planned for (the local date of the cancellation is the local date of the planned start)",
    "Interventions annulées le jour prévu (la date locale de l'annulation est la date locale du début prévu)",Unit.COUNT,Counts.EVENTS)
   .indicator("surgery.theatre_minutes_booked","Theatre time booked for cases planned to start in the period, cancelled cases excluded (minutes; category: room)",
    "Temps de bloc réservé pour les interventions prévues pendant la période, hors interventions annulées (minutes ; catégorie : salle)",Unit.MINUTES,Counts.EVENTS)
   .indicator("surgery.theatre_minutes_used","Operating time of the procedures completed in the period, from the recorded start of the procedure to its end (minutes; category: room)",
    "Temps opératoire des interventions terminées pendant la période, du début enregistré de l'acte à sa fin (minutes ; catégorie : salle)",Unit.MINUTES,Counts.EVENTS)
   .indicator("surgery.recovery_handovers","Patients handed over from recovery in the period (outcome: the destination code set up by the hospital)",
    "Patients transmis à la sortie de salle de réveil pendant la période (issue : code de destination défini par l'hôpital)",Unit.COUNT,Counts.EVENTS)
   .notCaptured("surgery.cases_by_specialty","Theatre cases by surgical specialty (a case carries a procedure code and a surgeon, no specialty; the procedure list has no specialty column)",
    "Interventions par spécialité chirurgicale (un dossier porte un code d'acte et un chirurgien, sans spécialité ; la liste des actes n'a pas de colonne spécialité)",Reason.NO_SOURCE_FIELD)
   .notCaptured("surgery.cases_by_anaesthesia_type","Theatre cases by type of anaesthesia (anaesthesia entries hold monitoring fields with free-text values; the technique is not a coded field)",
    "Interventions par type d'anesthésie (les saisies d'anesthésie contiennent des champs de surveillance en texte libre ; la technique n'est pas un champ codé)",Reason.NO_SOURCE_FIELD)
   .notCaptured("surgery.theatre_utilisation","Theatre utilisation rate (booked and used minutes are given; the staffed theatre hours of each room are not recorded and must be set by the hospital)",
    "Taux d'occupation du bloc (les minutes réservées et utilisées sont fournies ; les heures d'ouverture de chaque salle ne sont pas enregistrées et doivent être définies par l'hôpital)",Reason.NEEDS_HOSPITAL_DEFINITION)
   .notCaptured("surgery.complications","Coded surgical complications (intra-operative events and the operative summary are free text)",
    "Complications chirurgicales codées (les événements peropératoires et le compte rendu opératoire sont en texte libre)",Reason.NO_SOURCE_FIELD)
   .notCaptured("surgery.perioperative_outcomes","Coded perioperative outcomes such as death in theatre or return to theatre (only the handover destination is coded)",
    "Issues périopératoires codées, telles que décès au bloc ou reprise chirurgicale (seule la destination de sortie est codée)",Reason.NO_SOURCE_FIELD)
   .notCaptured("surgery.cases_postponed","Theatre cases postponed (no state distinct from rescheduled)",
    "Interventions reportées (aucun état distinct de la reprogrammation)",Reason.NO_SOURCE_FIELD)
   .notCaptured("surgery.cancellations_by_reason","Cancellations by reason (the reason is free text, not a coded value; cancellations are given by the stage the case had reached)",
    "Annulations par motif (le motif est un texte libre, non codé ; les annulations sont données selon l'étape atteinte par le dossier)",Reason.NO_SOURCE_FIELD);
 }
 /** Theatre figures: scheduled, done, cancelled and moved cases, theatre minutes and recovery handovers. Minutes are whole minutes, rounded down. */
 private void surgery(StatResult r,Actor a,StatPeriod p,Instant cutoff){
  Object[] in={a.cell(),a.facility(),Timestamp.from(p.start()),Timestamp.from(p.end())};
  List<String> by=List.of("priority","code","category");
  String dims="c.priority AS d_priority,c.procedure_code AS d_code,c.room_code AS d_category ";
  String join="JOIN "+S+"m14_cases c ON c.cell_id=x.cell_id AND c.facility_id=x.facility_id AND c.case_id=x.case_id ";
  List<Cell> scheduled=grouped("SELECT "+dims+"FROM "+S+"m14_cases c WHERE c.cell_id=? AND c.facility_id=? AND c.scheduled_start>=? AND c.scheduled_start<?","count(*)",NONE,by,in);
  counts(r,"surgery.cases_scheduled",scheduled);
  counts(r,"surgery.cases_completed",grouped("SELECT "+dims+"FROM "+S+"m14_operative_outcomes x "+join+
   "WHERE x.cell_id=? AND x.facility_id=? AND x.completed_at>=? AND x.completed_at<?","count(*)",NONE,by,in));
  String cancelled="FROM "+S+"m14_audit_events x "+join+"WHERE x.cell_id=? AND x.facility_id=? AND x.action='CASE_CANCELLED' AND x.occurred_at>=? AND x.occurred_at<?";
  // The reason of a cancellation is free text and is never read. The stage the case had reached (proposed, booked, pre-operative check done) is a fixed state.
  counts(r,"surgery.cases_cancelled",grouped("SELECT x.from_state AS d_status,"+dims+cancelled,"count(*)",NONE,List.of("priority","code","category","status"),in));
  String zone=p.zone().getId();
  counts(r,"surgery.cancelled_on_day_of_surgery",grouped("SELECT "+dims+cancelled+" AND c.scheduled_start IS NOT NULL "+
   "AND (x.occurred_at AT TIME ZONE ?)::date=(c.scheduled_start AT TIME ZONE ?)::date","count(*)",NONE,by,in[0],in[1],in[2],in[3],zone,zone));
  // A first booking moves PROPOSED to BOOKED; a booking audit row that starts from BOOKED is a new slot for a case that already had one.
  counts(r,"surgery.cases_rescheduled",grouped("SELECT DISTINCT c.case_id,"+dims+"FROM "+S+"m14_audit_events x "+join+
   "WHERE x.cell_id=? AND x.facility_id=? AND x.action IN('CASE_BOOKED','CASE_RESCHEDULED') AND x.from_state='BOOKED' AND x.occurred_at>=? AND x.occurred_at<?","count(*)",NONE,by,in));
  List<String> room=List.of("category","priority");
  counts(r,"surgery.theatre_minutes_booked",grouped("SELECT c.room_code AS d_category,c.priority AS d_priority,"+
   "floor(extract(epoch FROM (c.scheduled_end-c.scheduled_start))/60)::bigint AS mins FROM "+S+"m14_cases c "+
   "WHERE c.cell_id=? AND c.facility_id=? AND c.scheduled_start>=? AND c.scheduled_start<? AND c.state<>'CANCELLED'","COALESCE(sum(mins),0)",NONE,room,in));
  // A case enters IN_PROCEDURE once, so it has one PROCEDURE_STARTED row. The end is the time the theatre team entered; an end before the recorded start counts as zero and is listed under quality.
  String operated="FROM "+S+"m14_operative_outcomes x "+join+
   "JOIN "+S+"m14_audit_events e ON e.cell_id=x.cell_id AND e.facility_id=x.facility_id AND e.case_id=x.case_id AND e.action='PROCEDURE_STARTED' "+
   "WHERE x.cell_id=? AND x.facility_id=? AND x.completed_at>=? AND x.completed_at<?";
  counts(r,"surgery.theatre_minutes_used",grouped("SELECT c.room_code AS d_category,c.priority AS d_priority,"+
   "GREATEST(0,floor(extract(epoch FROM (x.completed_at-e.occurred_at))/60))::bigint AS mins "+operated,"COALESCE(sum(mins),0)",NONE,room,in));
  counts(r,"surgery.recovery_handovers",grouped("SELECT x.destination_code AS d_outcome FROM "+S+"m14_handovers x "+
   "WHERE x.cell_id=? AND x.facility_id=? AND x.completed_at>=? AND x.completed_at<?","count(*)",NONE,List.of("outcome"),in));
  r.quality("surgery.completed_before_recorded_start","Procedures completed in the period whose entered end time is earlier than the recorded start",
   "Interventions terminées pendant la période dont l'heure de fin saisie précède le début enregistré",
   one("SELECT count(*) "+operated+" AND x.completed_at<e.occurred_at",in));
  long all=pick(scheduled,Map.of());
  r.percent("surgery.emergency_share",Map.of(),pick(scheduled,Map.of("priority","EMERGENCY")),all);
  r.percent("surgery.elective_share",Map.of(),pick(scheduled,Map.of("priority","ELECTIVE")),all);
  r.quality("surgery.in_procedure_over_24h","Theatre cases still in procedure more than 24 hours after the start",
   "Interventions toujours en cours plus de 24 heures après leur début",
   one("SELECT count(*) FROM "+S+"m14_cases c WHERE c.cell_id=? AND c.facility_id=? AND c.state='IN_PROCEDURE' AND EXISTS(SELECT 1 FROM "+S+"m14_audit_events e "+
    "WHERE e.cell_id=c.cell_id AND e.facility_id=c.facility_id AND e.case_id=c.case_id AND e.action='PROCEDURE_STARTED' AND e.occurred_at<?)",
    a.cell(),a.facility(),Timestamp.from(cutoff.minus(Duration.ofHours(24)))));
 }

 // ------------------------------------------------------------------ blood (M15)
 private static void declareBlood(StatResult r){
  r.indicator("blood.units_received","Blood units received in the period (date of receipt)",
    "Poches de sang reçues pendant la période (date de réception)",Unit.COUNT,Counts.STOCK)
   .indicator("blood.units_screened","Blood units with a screening result recorded in the period",
    "Poches de sang ayant un résultat de qualification enregistré pendant la période",Unit.COUNT,Counts.STOCK)
   .indicator("blood.units_issued","Blood units issued in the period (each issue counted)",
    "Poches de sang délivrées pendant la période (chaque délivrance comptée)",Unit.COUNT,Counts.STOCK)
   .indicator("blood.units_transfused","Blood units transfused in the period (administration started)",
    "Poches de sang transfusées pendant la période (administration commencée)",Unit.COUNT,Counts.STOCK)
   .indicator("blood.units_returned","Blood units returned to the blood bank in the period",
    "Poches de sang retournées à la banque de sang pendant la période",Unit.COUNT,Counts.STOCK)
   .indicator("blood.units_discarded","Blood units discarded in the period (status: the stage the unit had reached, for example received, quarantined, available or returned)",
    "Poches de sang détruites pendant la période (statut : étape atteinte par la poche, par exemple reçue, en quarantaine, disponible ou retournée)",Unit.COUNT,Counts.STOCK)
   .indicator("blood.units_available_at_cutoff","Blood units available and in date at the time of reading",
    "Poches de sang disponibles et non périmées au moment de la lecture",Unit.COUNT,Counts.STOCK)
   .indicator("blood.units_expiring_7d","Available blood units expiring within 7 days of the time of reading",
    "Poches de sang disponibles arrivant à péremption dans les 7 jours suivant la lecture",Unit.COUNT,Counts.STOCK)
   .indicator("blood.transfusion_episodes","Transfusion episodes started in the period (one per issued reservation, not per patient)",
    "Épisodes transfusionnels commencés pendant la période (un par réservation délivrée, et non par patient)",Unit.COUNT,Counts.EVENTS)
   .indicator("blood.reactions_reported","Transfusion reactions reported in the period",
    "Réactions transfusionnelles signalées pendant la période",Unit.COUNT,Counts.EVENTS)
   .indicator("blood.units_discarded_expired","Blood units discarded in the period on or after their expiry date",
    "Poches de sang détruites pendant la période à leur date de péremption ou après",Unit.COUNT,Counts.STOCK)
   .indicator("blood.units_reserved","Blood units reserved for a patient in the period (each reservation counted)",
    "Poches de sang réservées pour un patient pendant la période (chaque réservation comptée)",Unit.COUNT,Counts.STOCK)
   .indicator("blood.requests_reserved","Blood requests for which at least one unit was reserved in the period (distinct request references)",
    "Demandes de sang pour lesquelles au moins une poche a été réservée pendant la période (références de demande distinctes)",Unit.COUNT,Counts.EVENTS)
   .notCaptured("blood.units_collected","Blood collected and donations (no donor module; a unit received from a supplier may carry its collection date, which is not a collection by this facility)",
    "Sang collecté et dons (aucun module donneurs ; une poche reçue d'un fournisseur peut porter sa date de prélèvement, qui n'est pas un prélèvement de cet établissement)",Reason.NO_SOURCE_FIELD)
   .notCaptured("blood.requests","Blood requests received (a request is recorded only when a unit is reserved for it; requests with a reservation are given)",
    "Demandes de sang reçues (une demande n'est enregistrée que lorsqu'une poche lui est réservée ; les demandes ayant une réservation sont fournies)",Reason.NO_SOURCE_FIELD)
   .notCaptured("blood.unmet_requests","Blood requests not met (a request that gets no unit leaves no record)",
    "Demandes de sang non satisfaites (une demande restée sans poche ne laisse aucune trace)",Reason.NO_SOURCE_FIELD)
   .notCaptured("blood.discards_by_reason","Discarded units by reason (the reason code is checked when the unit is discarded but not stored; discards are given by the stage the unit had reached, and expired discards separately)",
    "Poches détruites par motif (le code du motif est vérifié à la destruction mais n'est pas conservé ; les destructions sont données selon l'étape atteinte par la poche, et les destructions de poches périmées à part)",Reason.NO_SOURCE_FIELD);
 }
 /** Blood bank figures: units by step, discards, reservations, stock at the cut-off, transfusions and reactions. */
 private void blood(StatResult r,Actor a,StatPeriod p,Instant cutoff){
  Object[] in={a.cell(),a.facility(),Timestamp.from(p.start()),Timestamp.from(p.end())};
  Timestamp now=Timestamp.from(cutoff);
  List<String> by=List.of("product","category");
  String dims="u.product_code AS d_product,u.group_code AS d_category ";
  String units="FROM "+S+"blood_units u WHERE u.cell_id=? AND u.facility_id=? ";
  String join="JOIN "+S+"blood_units u ON u.cell_id=x.cell_id AND u.facility_id=x.facility_id AND u.unit_id=x.unit_id ";
  counts(r,"blood.units_received",grouped("SELECT "+dims+units+"AND u.received_at>=? AND u.received_at<?","count(*)",NONE,by,in));
  counts(r,"blood.units_screened",grouped("SELECT DISTINCT u.unit_id,"+dims+"FROM "+S+"blood_screening_results x "+join+
   "WHERE x.cell_id=? AND x.facility_id=? AND x.recorded_at>=? AND x.recorded_at<?","count(*)",NONE,by,in));
  String moved="SELECT "+dims+"FROM "+S+"blood_audit_events x "+join+
   "WHERE x.cell_id=? AND x.facility_id=? AND x.occurred_at>=? AND x.occurred_at<? AND x.to_state=? AND x.from_state IS DISTINCT FROM x.to_state";
  for(String[] t:new String[][]{{"blood.units_issued","ISSUED"},{"blood.units_transfused","ADMINISTERED"},{"blood.units_returned","RETURNED"}})
   counts(r,t[0],grouped(moved,"count(*)",NONE,by,in[0],in[1],in[2],in[3],t[1]));
  // The discard reason is not stored. The state the unit left is: RECEIVED or QUARANTINED (never released), AVAILABLE (taken out of stock), RETURNED (came back from a ward).
  String discarded="FROM "+S+"blood_audit_events x "+join+
   "WHERE x.cell_id=? AND x.facility_id=? AND x.occurred_at>=? AND x.occurred_at<? AND x.to_state='DISCARDED' AND x.from_state IS DISTINCT FROM x.to_state";
  counts(r,"blood.units_discarded",grouped("SELECT x.from_state AS d_status,"+dims+discarded,"count(*)",NONE,List.of("product","category","status"),in));
  counts(r,"blood.units_discarded_expired",grouped("SELECT "+dims+discarded+" AND x.occurred_at>=u.expires_at","count(*)",NONE,by,in));
  String reserved="SELECT x.request_ref AS request,"+dims+"FROM "+S+"blood_reservations x "+join+
   "WHERE x.cell_id=? AND x.facility_id=? AND x.reserved_at>=? AND x.reserved_at<?";
  counts(r,"blood.units_reserved",grouped(reserved,"count(*)",NONE,by,in));
  counts(r,"blood.requests_reserved",grouped(reserved,"count(DISTINCT request)",NONE,by,in));
  counts(r,"blood.units_available_at_cutoff",grouped("SELECT "+dims+units+"AND u.state='AVAILABLE' AND u.expires_at>?","count(*)",NONE,by,a.cell(),a.facility(),now));
  counts(r,"blood.units_expiring_7d",grouped("SELECT "+dims+units+"AND u.state='AVAILABLE' AND u.expires_at>? AND u.expires_at<=?","count(*)",NONE,by,
   a.cell(),a.facility(),now,Timestamp.from(cutoff.plus(Duration.ofDays(7)))));
  String events="FROM "+S+"blood_transfusion_events x "+join+"WHERE x.cell_id=? AND x.facility_id=? AND x.recorded_at>=? AND x.recorded_at<? ";
  counts(r,"blood.transfusion_episodes",grouped("SELECT DISTINCT x.reservation_id,"+dims+events+"AND x.kind='START'","count(*)",NONE,by,in));
  counts(r,"blood.reactions_reported",grouped("SELECT "+dims+events+"AND x.kind='REACTION'","count(*)",NONE,by,in));
  r.quality("blood.available_past_expiry","Blood units past their expiry date and still marked available",
   "Poches de sang périmées encore marquées disponibles",
   one("SELECT count(*) "+units+"AND u.state='AVAILABLE' AND u.expires_at<=?",a.cell(),a.facility(),now));
 }

 // ------------------------------------------------------------------ finance (M19)
 private static void declareFinance(StatResult r){
  r.indicator("finance.service_volume","Billable services delivered in the period (date of care)",
    "Prestations facturables réalisées pendant la période (date des soins)",Unit.COUNT,Counts.ITEMS)
   .indicator("finance.invoices_issued","Invoices issued in the period (date of issue; cancelled invoices excluded)",
    "Factures émises pendant la période (date d'émission ; factures annulées exclues)",Unit.COUNT,Counts.ITEMS)
   .indicator("finance.invoiced_amount","Amount invoiced in the period (date of issue; tax included; cancelled invoices excluded)",
    "Montant facturé pendant la période (date d'émission ; taxes comprises ; factures annulées exclues)",Unit.AMOUNT,Counts.MONEY)
   .indicator("finance.charges_posted_amount","Charges posted in the period (date of posting; after discount, tax included; reversed charges excluded; code: charge code; category: revenue account)",
    "Frais comptabilisés pendant la période (date de comptabilisation ; après remise, taxes comprises ; frais annulés exclus ; code : code de frais ; catégorie : compte de produits)",Unit.AMOUNT,Counts.MONEY)
   .indicator("finance.payments_confirmed","Payments on bills confirmed in the period (date of confirmation; a transfer marked as not received is left out)",
    "Paiements de factures confirmés pendant la période (date de confirmation ; un virement déclaré non reçu est exclu)",Unit.COUNT,Counts.EVENTS)
   .indicator("finance.collected_amount","Payments on bills received in the period (date the payment was confirmed; a transfer marked as not received is left out; deposits are given apart)",
    "Paiements de factures reçus pendant la période (date de confirmation du paiement ; un virement déclaré non reçu est exclu ; les acomptes sont donnés à part)",Unit.AMOUNT,Counts.MONEY)
   .indicator("finance.deposits_received_amount","Deposits received in the period (date of the receipt; not part of the payments on bills; category: way of payment)",
    "Acomptes reçus pendant la période (date du reçu ; non compris dans les paiements de factures ; catégorie : mode de paiement)",Unit.AMOUNT,Counts.MONEY)
   .indicator("finance.refunded_amount","Amount paid back in the period, from payments and from deposits (date the refund was settled)",
    "Montant remboursé pendant la période, sur les paiements et sur les acomptes (date de règlement du remboursement)",Unit.AMOUNT,Counts.MONEY)
   .indicator("finance.discount_amount","Discounts on charges posted in the period (date of posting)",
    "Remises sur les frais comptabilisés pendant la période (date de comptabilisation)",Unit.AMOUNT,Counts.MONEY)
   .indicator("finance.exemptions_approved","Payment exemptions approved in the period (date of decision)",
    "Exonérations de paiement approuvées pendant la période (date de la décision)",Unit.COUNT,Counts.EVENTS)
   .indicator("finance.payer_allocated_amount","Amount allocated to payers in the period (date of allocation)",
    "Montant affecté aux tiers payants pendant la période (date d'affectation)",Unit.AMOUNT,Counts.MONEY)
   .indicator("finance.visits_covered_by_payer","Visits with a share of the bill given to a payer in the period (date of allocation; a share taken back is left out; each visit once)",
    "Visites dont une part de la facture a été mise à la charge d'un tiers payant pendant la période (date d'affectation ; une part annulée est exclue ; chaque visite une fois)",Unit.COUNT,Counts.VISITS)
   .indicator("finance.credits_approved","Payment credits approved in the period (date of decision)",
    "Crédits de paiement approuvés pendant la période (date de la décision)",Unit.COUNT,Counts.EVENTS)
   .indicator("finance.amount_by_payer_category","Amount invoiced in the period by who bears it, as the invoices stand at the time of reading (payer: SELF_PAY paid by the patient; "+
    "the hospital's own category for each third-party payer share, THIRD_PARTY_UNMAPPED when the payer has no category; CREDITED taken off by a credit note; EXEMPTION, CREDIT or UNPAID for what is still owed, "+
    "according to the approved coverage of the account)",
    "Montant facturé pendant la période selon qui le supporte, d'après l'état des factures au moment de la lecture (payeur : SELF_PAY payé par le patient ; "+
    "la catégorie définie par l'hôpital pour chaque part de tiers payant, THIRD_PARTY_UNMAPPED lorsque le payeur n'a pas de catégorie ; CREDITED annulé par un avoir ; EXEMPTION, CREDIT ou UNPAID pour ce qui reste dû, "+
    "selon la prise en charge approuvée du compte)",Unit.AMOUNT,Counts.MONEY)
   .indicator("finance.exemption_amount","Amount invoiced in the period and still owed, at the time of reading, on accounts with an approved exemption (an exemption has no amount of its own and writes off no debt)",
    "Montant facturé pendant la période et restant dû, au moment de la lecture, sur les comptes ayant une exonération approuvée (une exonération n'a pas de montant propre et n'efface aucune dette)",Unit.AMOUNT,Counts.MONEY)
   .indicator("finance.outstanding_patient_amount","Amount owed by patients on issued invoices at the time of reading, whatever the date of issue (invoice total less payments, payer shares and credit notes; "+
    "category: age band of the invoice in whole days since issue, for example DAYS_0_30)",
    "Montant dû par les patients sur les factures émises au moment de la lecture, quelle que soit la date d'émission (total de la facture moins paiements, parts des tiers payants et avoirs ; "+
    "catégorie : ancienneté de la facture en jours entiers depuis l'émission, par exemple DAYS_0_30)",Unit.AMOUNT,Counts.MONEY)
   .indicator("finance.outstanding_payer_amount","Amount allocated to third-party payers and not yet settled, on issued invoices at the time of reading, whatever the date of issue "+
    "(category: age band of the invoice in whole days since issue)",
    "Montant affecté aux tiers payants et non encore réglé, sur les factures émises au moment de la lecture, quelle que soit la date d'émission "+
    "(catégorie : ancienneté de la facture en jours entiers depuis l'émission)",Unit.AMOUNT,Counts.MONEY)
   .notCaptured("finance.collected_amount_by_service","Amount collected by service (payments attach to invoices: an apportioning rule must be agreed)",
    "Montant encaissé par prestation (les paiements portent sur les factures : une règle de répartition doit être convenue)",Reason.NEEDS_HOSPITAL_DEFINITION)
   .notCaptured("finance.charges_by_department","Charges by department (a charge carries its service kind, charge code and revenue account, which are given; no department is recorded)",
    "Frais par service hospitalier (un frais porte son type de prestation, son code et son compte de produits, qui sont fournis ; aucun service hospitalier n'est enregistré)",Reason.NO_SOURCE_FIELD);
 }
 /** Billing figures, each amount in its own currency and never added across currencies. Amounts count on the day the money or bill became final. */
 private void finance(StatResult r,Actor a,StatPeriod p,Instant cutoff){
  Object[] in={a.cell(),a.facility(),Timestamp.from(p.start()),Timestamp.from(p.end())};
  List<String> cur=List.of("currency");
  // Minor-unit digits come from the facility's own approved currency list (XAF has 0), as the billing documents read them.
  Map<String,Integer> digits=new LinkedHashMap<>();List<String> active=new ArrayList<>();
  for(Map<String,Object> c:jdbc.queryForList("SELECT code,minor_digits,status FROM "+S+"m19_currencies WHERE cell_id=? AND facility_id=? ORDER BY code",a.cell(),a.facility())){
   String code=c.get("code").toString().trim();
   digits.put(code,((Number)c.get("minor_digits")).intValue());
   if("ACTIVE".equals(c.get("status")))active.add(code);
  }
  String scope="WHERE x.cell_id=? AND x.facility_id=? ";
  counts(r,"finance.service_volume",grouped("SELECT x.source_kind AS d_service FROM "+S+"m19_billable_items x "+scope+
   "AND x.occurred_at>=? AND x.occurred_at<?","count(*)",NONE,List.of("service"),in));
  String invoices="SELECT x.currency AS d_currency,x.total_minor AS amt FROM "+S+"m19_invoices x "+scope+
   "AND x.status IN('ISSUED','SETTLED') AND x.issued_at>=? AND x.issued_at<?";
  counts(r,"finance.invoices_issued",grouped(invoices,"count(*)",NONE,cur,in));
  amounts(r,"finance.invoiced_amount",grouped(invoices,"COALESCE(sum(amt),0)",cur,NONE,in),digits,active);
  String charges="SELECT x.currency AS d_currency,x.source_kind AS d_service,x.charge_code AS d_code,k.revenue_account_code AS d_category,"+
   "x.net_minor+x.tax_minor AS amt,x.discount_minor AS disc FROM "+S+"m19_charges x "+
   "JOIN "+S+"m19_charge_codes k ON k.cell_id=x.cell_id AND k.facility_id=x.facility_id AND k.code=x.charge_code "+scope+
   "AND x.status IN('POSTED','INVOICED') AND x.posted_at>=? AND x.posted_at<?";
  amounts(r,"finance.charges_posted_amount",grouped(charges,"COALESCE(sum(amt),0)",cur,List.of("service","code","category"),in),digits,active);
  amounts(r,"finance.discount_amount",grouped(charges,"COALESCE(sum(disc),0)",cur,List.of("service"),in),digits,active);
  // Billing itself says what was received and paid back, by the rule of its own pages. It joins this read-only transaction.
  List<MoneyMovements.Sum> sums=money.between(a,p.start(),p.end());
  counts(r,"finance.payments_confirmed",moved(sums,MoneyMovements.Kind.BILL_PAYMENT,true));
  amounts(r,"finance.collected_amount",moved(sums,MoneyMovements.Kind.BILL_PAYMENT,false),digits,active);
  amounts(r,"finance.deposits_received_amount",moved(sums,MoneyMovements.Kind.DEPOSIT,false),digits,active);
  amounts(r,"finance.refunded_amount",moved(sums,MoneyMovements.Kind.PAID_BACK,false),digits,active);
  // A revoked exemption was approved first (the only way to REVOKED is from APPROVED), so its approval still belongs to its decision date.
  counts(r,"finance.exemptions_approved",grouped("SELECT 1 AS one FROM "+S+"m19_coverages x "+scope+
   "AND x.kind='EXEMPTION' AND x.status IN('APPROVED','REVOKED') AND x.decided_at>=? AND x.decided_at<?","count(*)",NONE,NONE,in));
  counts(r,"finance.credits_approved",grouped("SELECT 1 AS one FROM "+S+"m19_coverages x "+scope+
   "AND x.kind='CREDIT' AND x.status IN('APPROVED','REVOKED') AND x.decided_at>=? AND x.decided_at<?","count(*)",NONE,NONE,in));
  byPayer(r,a,in,cutoff,digits,active);
  List<Integer> bands=ageing(a);
  if(bands==null)r.notCaptured("finance.outstanding_by_age","Outstanding amounts by age band (the hospital's age bands setting is not a list of 1 to 6 increasing whole numbers of days from 1 to 3650; "+
   "outstanding amounts are given without age bands, and invoices unsettled for more than 30 days are counted under quality)",
   "Montants restant dus par tranche d'ancienneté (le paramètre des tranches d'ancienneté de l'hôpital n'est pas une liste de 1 à 6 nombres entiers de jours croissants, de 1 à 3650 ; "+
   "les montants restant dus sont donnés sans tranche, et les factures non soldées depuis plus de 30 jours sont comptées dans la qualité)",Reason.NEEDS_HOSPITAL_DEFINITION);
  // Billing itself says what patients and their payers still owe (a pharmacy counter sale is no patient's debt).
  List<MoneyMovements.Owed> owed=money.owedByPatients(a,cutoff,p.zone());
  amounts(r,"finance.outstanding_patient_amount",owed(owed,bands,MoneyMovements.Owed::patientMinor),digits,active);
  amounts(r,"finance.outstanding_payer_amount",owed(owed,bands,MoneyMovements.Owed::payerMinor),digits,active);
  amounts(r,"finance.payer_allocated_amount",grouped("SELECT x.currency AS d_currency,x.status AS d_status,x.amount_minor AS amt FROM "+S+"m19_payer_allocations x "+scope+
   "AND x.allocated_at>=? AND x.allocated_at<?","COALESCE(sum(amt),0)",cur,List.of("status"),in),digits,active);
  // A bill opened without a visit number stands for one visit.
  counts(r,"finance.visits_covered_by_payer",grouped("SELECT COALESCE(c.encounter_ref,c.account_id) AS visit FROM "+S+"m19_payer_allocations x "+
   "JOIN "+S+"m19_invoices i ON i.cell_id=x.cell_id AND i.facility_id=x.facility_id AND i.invoice_id=x.invoice_id "+
   "JOIN "+S+"m19_accounts c ON c.cell_id=i.cell_id AND c.facility_id=i.facility_id AND c.account_id=i.account_id "+scope+
   "AND x.status IN('ALLOCATED','SETTLED') AND x.allocated_at>=? AND x.allocated_at<?","count(DISTINCT visit)",NONE,NONE,in));
  r.quality("finance.invoices_unsettled_over_30d","Patients' invoices issued more than 30 days ago and not settled",
   "Factures de patients émises depuis plus de 30 jours et non soldées",
   owed.stream().filter(x->x.ageDays()>30).mapToLong(MoneyMovements.Owed::invoices).sum());
  r.quality("finance.charges_posted_not_invoiced_over_7d","Charges posted more than 7 days ago and never invoiced",
   "Frais comptabilisés depuis plus de 7 jours et jamais facturés",
   one("SELECT count(*) FROM "+S+"m19_charges x "+scope+"AND x.status='POSTED' AND x.posted_at<?",a.cell(),a.facility(),Timestamp.from(cutoff.minus(Duration.ofDays(7)))));
  r.quality("finance.payments_pending_lookup","Payments whose outcome is still unknown (waiting for a provider lookup)",
   "Paiements dont l'issue reste inconnue (en attente de vérification auprès du prestataire)",
   one("SELECT count(*) FROM "+S+"m19_payments x "+scope+"AND x.status='UNKNOWN_PENDING_LOOKUP'",a.cell(),a.facility()));
 }
 /** Facility setting (module M19) that gives each third-party payer its category. A JSON array of {"payer":"<payer reference>","category":"<CODE>"}. Default: no row, nothing mapped. */
 public static final String PAYER_CATEGORIES_MODULE="M19",PAYER_CATEGORIES_KEY="statistics_payer_categories";
 private static final java.util.regex.Pattern CATEGORY=java.util.regex.Pattern.compile("[A-Z][A-Z0-9_]{1,39}");
 /** The names this service gives to the parts of an invoice that no third-party payer bears. A hospital category may not reuse one. */
 private static final List<String> OWN_PAYERS=List.of("SELF_PAY","EXEMPTION","CREDIT","UNPAID","CREDITED","THIRD_PARTY_UNMAPPED");

 /** Payer reference to hospital category. An entry that is not well formed, or that reuses a name of this service, is left out, so its payer stays unmapped and visible. */
 private Map<String,String> payerCategories(Actor a){
  Map<String,String> out=new HashMap<>();
  for(Map<String,Object> e:jdbc.queryForList("SELECT e->>'payer' AS payer,e->>'category' AS category FROM "+S+"facility_settings s "+
    "CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(s.value)='array' THEN s.value ELSE '[]'::jsonb END) e "+
    "WHERE s.cell_id=? AND s.facility_id=? AND s.module_id=? AND s.setting_key=?",a.cell(),a.facility(),PAYER_CATEGORIES_MODULE,PAYER_CATEGORIES_KEY)){
   Object payer=e.get("payer"),category=e.get("category");
   if(payer==null||payer.toString().isBlank()||category==null||!CATEGORY.matcher(category.toString()).matches()||OWN_PAYERS.contains(category.toString()))continue;
   out.putIfAbsent(payer.toString().trim(),category.toString());
  }
  return out;
 }

 /**
  * Splits the amount invoiced in the period by who bears it, as the invoices stand at the cutoff: what the patient paid, each third-party payer share
  * (allocated or settled, not released) under the hospital's category for that payer, and what is still owed under the approved coverage of the account.
  * The parts of one currency add up to the amount invoiced. A payer reference is used only to find its category and is never returned.
  */
 private void byPayer(StatResult r,Actor a,Object[] in,Instant cutoff,Map<String,Integer> digits,List<String> active){
  String key="finance.amount_by_payer_category",exempt="finance.exemption_amount";
  String issued="FROM "+S+"m19_invoices x ",period="WHERE x.cell_id=? AND x.facility_id=? AND x.status IN('ISSUED','SETTLED') AND x.issued_at>=? AND x.issued_at<?";
  Map<String,Map<String,Long>> parts=new TreeMap<>();
  for(String code:active)parts.put(code,new TreeMap<>());
  for(Cell c:grouped("SELECT x.currency AS d_currency,x.paid_minor AS amt "+issued+period,"COALESCE(sum(amt),0)",List.of("currency"),NONE,in))
   parts.computeIfAbsent(c.breakdown().get("currency"),k->new TreeMap<>()).merge("SELF_PAY",c.n(),Long::sum);
  // Taken off the bill by a credit note: nobody bears it any more, and the parts still add up to the amount invoiced.
  for(Cell c:grouped("SELECT x.currency AS d_currency,x.credited_minor AS amt "+issued+period,"COALESCE(sum(amt),0)",List.of("currency"),NONE,in))
   parts.computeIfAbsent(c.breakdown().get("currency"),k->new TreeMap<>()).merge("CREDITED",c.n(),Long::sum);
  // At most one coverage of an account is approved at a time (m19_coverage_one_live); one that has run out covers nothing, as in the clearance check.
  for(Cell c:grouped("SELECT x.currency AS d_currency,COALESCE(k.kind,'UNPAID') AS d_payer,x.total_minor-x.paid_minor-x.payer_allocated_minor-x.credited_minor AS amt "+issued+
    "LEFT JOIN "+S+"m19_coverages k ON k.cell_id=x.cell_id AND k.facility_id=x.facility_id AND k.account_id=x.account_id AND k.status='APPROVED' AND k.valid_until>? "+period,
    "COALESCE(sum(amt),0)",List.of("currency","payer"),NONE,Timestamp.from(cutoff),in[0],in[1],in[2],in[3]))
   parts.computeIfAbsent(c.breakdown().get("currency"),k->new TreeMap<>()).merge(c.breakdown().get("payer"),c.n(),Long::sum);
  Map<String,String> categories=payerCategories(a);
  Set<String> unmapped=new HashSet<>();
  for(Map<String,Object> row:jdbc.queryForList("SELECT x.currency,l.payer_ref,sum(l.amount_minor) AS amt "+issued+
    "JOIN "+S+"m19_payer_allocations l ON l.cell_id=x.cell_id AND l.facility_id=x.facility_id AND l.invoice_id=x.invoice_id AND l.status IN('ALLOCATED','SETTLED') "+
    period+" GROUP BY x.currency,l.payer_ref",in)){
   String payer=row.get("payer_ref").toString().trim(),category=categories.get(payer);
   if(category==null){category="THIRD_PARTY_UNMAPPED";unmapped.add(payer);}
   parts.computeIfAbsent(row.get("currency").toString().trim(),k->new TreeMap<>()).merge(category,((Number)row.get("amt")).longValue(),Long::sum);
  }
  if(parts.isEmpty()){r.notApplicable(key,Map.of());r.notApplicable(exempt,Map.of());}
  parts.forEach((currency,byPayer)->{
   for(String own:List.of("SELF_PAY","EXEMPTION","CREDIT","UNPAID","CREDITED"))byPayer.putIfAbsent(own,0L);
   Map<String,String> total=Map.of("currency",currency);
   Integer d=digits.get(currency);
   if(d==null){r.missing(key,total);r.missing(exempt,total);return;}
   r.amount(key,total,byPayer.values().stream().mapToLong(Long::longValue).sum(),d);
   byPayer.forEach((payer,minor)->r.amount(key,Map.of("currency",currency,"payer",payer),minor,d));
   r.amount(exempt,total,byPayer.get("EXEMPTION"),d);
  });
  if(categories.isEmpty())r.notCaptured("finance.third_party_amount_by_payer_category",
   "Third-party payer shares by payer category such as insurer, staff scheme or public scheme (the hospital has not yet given its payers a category; their shares are shown together as THIRD_PARTY_UNMAPPED)",
   "Parts des tiers payants par catégorie de payeur, par exemple assureur, régime du personnel ou régime public (l'hôpital n'a pas encore attribué de catégorie à ses payeurs ; leurs parts sont regroupées sous THIRD_PARTY_UNMAPPED)",
   Reason.NEEDS_HOSPITAL_DEFINITION);
  r.quality("finance.payers_without_category","Third-party payers with a share of an invoice issued in the period and no payer category",
   "Tiers payants ayant une part d'une facture émise pendant la période et aucune catégorie de payeur",unmapped.size());
 }

 /** Facility setting (module M19) with the upper limits, in whole days since issue, of the age bands of what is still owed. A JSON array of increasing whole numbers. */
 public static final String AGEING_KEY="statistics_ageing_days";
 /** The usual receivables ageing when the hospital has set nothing: 0-30, 31-60, 61-90 and over 90 days. */
 public static final List<Integer> DEFAULT_AGEING=List.of(30,60,90);
 private static final java.util.regex.Pattern WHOLE_NUMBERS=java.util.regex.Pattern.compile("\\[\\s*\\d{1,4}(\\s*,\\s*\\d{1,4}){0,5}\\s*\\]");

 /** The hospital's age bands, the usual ones when no value is stored, or null when the stored value is not well formed (never silently replaced by the default). */
 private List<Integer> ageing(Actor a){
  List<String> stored=jdbc.queryForList("SELECT value::text FROM "+S+"facility_settings WHERE cell_id=? AND facility_id=? AND module_id=? AND setting_key=?",String.class,
   a.cell(),a.facility(),PAYER_CATEGORIES_MODULE,AGEING_KEY);
  return stored.isEmpty()?DEFAULT_AGEING:ageingBands(stored.getFirst());
 }
 /** 1 to 6 increasing whole numbers of days from 1 to 3650, written as a JSON array; anything else is null. */
 static List<Integer> ageingBands(String json){
  if(json==null||!WHOLE_NUMBERS.matcher(json.strip()).matches())return null;
  List<Integer> out=new ArrayList<>();
  for(String part:json.strip().replaceAll("[\\[\\]\\s]","").split(",")){
   int days=Integer.parseInt(part);
   if(days<1||days>3650||(!out.isEmpty()&&days<=out.getLast()))return null;
   out.add(days);
  }
  return List.copyOf(out);
 }
 /** Band codes for limits 30, 60, 90: DAYS_0_30, DAYS_31_60, DAYS_61_90, DAYS_91_PLUS. */
 static List<String> ageBandCodes(List<Integer> limits){
  List<String> out=new ArrayList<>();int from=0;
  for(int to:limits){out.add("DAYS_"+from+"_"+to);from=to+1;}
  out.add("DAYS_"+from+"_PLUS");
  return out;
 }
 /** What is owed as report cells: each currency and, when the age bands are well formed, each band of it. */
 private static List<Cell> owed(List<MoneyMovements.Owed> rows,List<Integer> bands,java.util.function.ToLongFunction<MoneyMovements.Owed> amount){
  List<String> codes=bands==null?NONE:ageBandCodes(bands);
  Map<Map<String,String>,Long> by=new LinkedHashMap<>();
  for(MoneyMovements.Owed o:rows){
   long n=amount.applyAsLong(o);
   by.merge(new TreeMap<>(Map.of("currency",o.currency())),n,Long::sum);
   if(bands==null)continue;
   int i=0;while(i<bands.size()&&o.ageDays()>bands.get(i))i++;
   by.merge(new TreeMap<>(Map.of("currency",o.currency(),"category",codes.get(i))),n,Long::sum);
  }
  List<Cell> out=new ArrayList<>();
  by.forEach((b,n)->out.add(new Cell(b,n)));
  return out;
 }
 /** One row per currency, never a sum across currencies. A facility with no approved currency gets a NOT_APPLICABLE total. */
 private static void amounts(StatResult r,String indicator,List<Cell> cells,Map<String,Integer> digits,List<String> active){
  boolean any=false;
  for(Cell c:cells){
   Integer d=digits.get(c.breakdown().get("currency"));
   if(d==null)r.missing(indicator,c.breakdown());else r.amount(indicator,c.breakdown(),c.n(),d);
   any=true;
  }
  for(String code:active){
   Map<String,String> b=Map.of("currency",code);
   if(!r.has(indicator,b))r.amount(indicator,b,0,digits.get(code));
   any=true;
  }
  if(!any)r.notApplicable(indicator,Map.of());
 }
}
