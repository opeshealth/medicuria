package org.medicuria.medication;

import java.math.BigDecimal;
import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * Order-owned dose issuance and the read side M09 needs. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off] Contract: docs/architecture/contracts/M08_DOSE_ISSUANCE_CONTRACT_2026-11-09.md.
 * dose_id is minted here, when the times are issued, never at administration. The times come from the hospital's round times (DoseTimes) when a ward order is signed, or from a person.
 */
public final class MedicationDoses extends MedicationSupport {
 public static final String HIGH_ALERT_FLAG="HIGH_ALERT";
 /** The medicine is controlled: marked so in the formulary, or named in the reference list of the database (V1390). M09 then always asks for a witness. */
 public static final String CONTROLLED_FLAG="CONTROLLED";
 /** The hospital put the medicine on its own witness list (V1507). M09 asks for a witness as for a controlled one. */
 public static final String WITNESS_LIST_FLAG="HOSPITAL_WITNESS_LIST";
 /** Status of a dose that was closed because the doctor gave a new time for it. */
 public static final String REPLACED="REPLACED";
 /** Status of a dose whose active order stopped because the patient died: nothing is given on it, but a dose given before the death is still a fact to record. */
 public static final String STOPPED_BY_DEATH="STOPPED_BY_DEATH";
 public MedicationDoses(BedOccupancyJdbc.Connections connections,ModuleGate gate){super(connections,gate);}

 /** status is the M08 lifecycle state of the order now, and orderVersion its current version. alertFlags is never null: an empty set says that the drug is neither high-alert nor controlled nor on the hospital's witness list. A closed dose has the status REPLACED. assessedPost is the safety revision the order was last assessed at; null when never assessed. prescribedAt is the first signature. */
 public record DoseView(UUID doseId,UUID patientId,UUID orderId,long orderVersion,String status,UUID formularyEntryId,long formularyVersion,String display,BigDecimal doseValue,String unitSystem,String unitCode,String routeSystem,String routeCode,Instant scheduledAt,Set<String> alertFlags,UUID encounterId,Long assessedPost,Instant prescribedAt){}

 /**
  * Issues doses of a signed order: at the times given, or at the hospital's round times when scheduledTimes is null. Needs medication:dose:issue.
  * Refuses an order that is not AUTHORIZED, that changed since it was read, or whose patient's safety data changed since it was assessed. A time that already has its dose is skipped.
  */
 public Map<String,Object> issue(TrustedAccessContext a,UUID command,UUID order,int ifVersion,List<Instant> scheduledTimes,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);need(a,"medication:dose:issue");
  if(scheduledTimes==null)return issueRounds(a,command,order,ifVersion,auth,now);
  if(scheduledTimes.isEmpty()||scheduledTimes.size()>100||new HashSet<>(scheduledTimes).size()!=scheduledTimes.size())throw new SafetyRefused("invalid_order");
  List<Instant> times=scheduledTimes.stream().sorted().toList();
  String hash=MedicationModel.fingerprint(order,ifVersion,times);UUID patient=patientOf(a,order);
  return guarded(a,patient,"medication.dose.issue",command,auth,"medication:dose:issue",c->{
   PatientSafetyState.Locked l=PatientSafetyState.lock(c,a,patient);
   var prior=replay(c,a,command,"medication.dose.issue",hash);if(prior.isPresent())return prior.get();
   OrderHead h=lockOrder(c,a,order);
   if(!"AUTHORIZED".equals(h.status()))throw new SafetyRefused("order_not_active");
   if(h.version()!=ifVersion)throw new SafetyRefused("stale_version");
   if(PatientSafetyState.orderReviewRequired(h.assessedPost(),l.revision()))throw new SafetyRefused("order_review_required");
   List<Object> ids=new ArrayList<>();
   for(Instant t:times){
    UUID dose=UUID.randomUUID();
    if(insert(c,a,dose,order,h.version(),patient,t,command,now,auth))ids.add(map("doseId",dose.toString(),"scheduledAt",t.toString()));
   }
   if(ids.isEmpty())throw new SafetyRefused("conflict");   // every time given has its dose already
   return finish(c,a,command,"medication.dose.issue",hash,auth,patient,map("orderId",order.toString(),"orderVersion",(long)h.version(),"doses",ids));
  });
 }

 /** The first dose of an urgent or once-only order whose time limit passed before it was given: it may get one new time, before the next dose (nextDoseAt, or null). */
 record Missed(UUID doseId,Instant scheduledAt,Instant nextDoseAt){
  Map<String,Object> json(){return map("doseId",doseId.toString(),"scheduledAt",scheduledAt.toString(),"nextDoseAt",nextDoseAt==null?null:nextDoseAt.toString());}
 }
 /** The doses of this order that were given after their time limit, the last first, with the real time and the next dose that has no record: the prescriber sees how short the gap became. */
 static List<Object> givenLate(Connection c,TrustedAccessContext a,UUID order) throws SQLException {
  return new ArrayList<>(SafetySql.query(c,"SELECT d.dose_id,d.scheduled_at,medication_dose_given_at(d.tenant_id,d.dose_id) AS given_at,r.late_reason_code,r.actor_id,(SELECT min(n.scheduled_at) FROM medication_order_doses n WHERE n.tenant_id=d.tenant_id AND n.order_id=d.order_id AND n.scheduled_at>d.scheduled_at"
    +" AND NOT EXISTS (SELECT 1 FROM medication_dose_records q WHERE q.tenant_id=n.tenant_id AND q.dose_id=n.dose_id)) FROM medication_order_doses d JOIN medication_dose_records r ON r.tenant_id=d.tenant_id AND r.facility_id=d.facility_id AND r.dose_id=d.dose_id"
    +" WHERE d.tenant_id=? AND d.facility_id=? AND d.order_id=? AND medication_dose_given_late(d.tenant_id,d.dose_id) ORDER BY 3 DESC LIMIT 20",
   r->{Timestamp next=r.getTimestamp(6);return map("doseId",r.getObject(1,UUID.class).toString(),"scheduledAt",r.getTimestamp(2).toInstant().toString(),"givenAt",r.getTimestamp(3).toInstant().toString(),"reasonCode",r.getString(4),"recordedBy",r.getObject(5,UUID.class).toString(),"nextDoseAt",next==null?null:next.toInstant().toString());},
   a.tenantId(),a.facilityId(),order));
 }
 /** Empty when no dose of this order may get a new time: it is not too late yet, it is recorded, the next dose is already due, or a new time was given before. */
 static Optional<Missed> missed(Connection c,TrustedAccessContext a,UUID order,MedicationModel.OrderContent x,Instant now) throws SQLException {
  if(x.in().asNeeded()||"routine".equals(x.in().priority())&&!DoseTimes.single(x.in().frequency().code()))return Optional.empty();
  var first=SafetySql.one(c,"SELECT d.dose_id,d.scheduled_at,(SELECT min(n.scheduled_at) FROM medication_order_doses n WHERE n.tenant_id=d.tenant_id AND n.order_id=d.order_id AND n.scheduled_at>d.scheduled_at) FROM medication_order_doses d"
    +" WHERE d.tenant_id=? AND d.facility_id=? AND d.order_id=? AND medication_dose_is_late(d.tenant_id,d.scheduled_at,?)"
    +" AND NOT EXISTS (SELECT 1 FROM medication_order_doses e WHERE e.tenant_id=d.tenant_id AND e.order_id=d.order_id AND e.scheduled_at<d.scheduled_at)"
    +" AND NOT EXISTS (SELECT 1 FROM medication_order_dose_replacements r WHERE r.tenant_id=d.tenant_id AND r.order_id=d.order_id)"
    +" AND NOT EXISTS (SELECT 1 FROM medication_dose_records r WHERE r.tenant_id=d.tenant_id AND r.facility_id=d.facility_id AND r.dose_id=d.dose_id)",
   r->{Timestamp next=r.getTimestamp(3);return new Missed(r.getObject(1,UUID.class),r.getTimestamp(2).toInstant(),next==null?null:next.toInstant());},a.tenantId(),a.facilityId(),order,now);
  return first.filter(m->m.nextDoseAt()==null||m.nextDoseAt().isAfter(now));
 }
 /**
  * "Give a new time for the missed dose": the first dose of an urgent or once-only order has no record and its time limit has passed. That says nothing about whether it
  * was given, so the prescriber first confirms that it was not (notGivenConfirmed); one who does not confirm changes nothing. The new time comes nearer to the next dose than
  * planned: the prescriber decides, with one reason (gapReason), asked only when there is a next dose. The new dose, the closing of the missed one and both answers are
  * written together. No limit is changed: the new dose has the same ones.
  */
 public Map<String,Object> replace(TrustedAccessContext a,UUID command,UUID order,int ifVersion,UUID missedDose,Instant at,boolean notGivenConfirmed,String gapReason,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);need(a,"medication:dose:issue");
  if(missedDose==null||at==null)throw new SafetyRefused("invalid_order");
  String why=gapReason==null||gapReason.isBlank()?null:gapReason.strip();
  if(why!=null&&(why.length()<2||why.length()>300))throw new SafetyRefused("invalid_order");
  String hash=MedicationModel.fingerprint(order,ifVersion,"REPLACES",missedDose,at,notGivenConfirmed,String.valueOf(why));UUID patient=patientOf(a,order);
  return guarded(a,patient,"medication.dose.replace",command,auth,"medication:dose:issue",c->{
   PatientSafetyState.Locked l=PatientSafetyState.lock(c,a,patient);
   var prior=replay(c,a,command,"medication.dose.replace",hash);if(prior.isPresent())return prior.get();
   OrderHead h=lockOrder(c,a,order);
   if(!"AUTHORIZED".equals(h.status()))throw new SafetyRefused("order_not_active");
   if(h.version()!=ifVersion)throw new SafetyRefused("stale_version");
   if(PatientSafetyState.orderReviewRequired(h.assessedPost(),l.revision()))throw new SafetyRefused("order_review_required");
   Missed missed=missed(c,a,order,MedicationJdbc.load(c,a,h),now).filter(m->m.doseId().equals(missedDose)).orElseThrow(()->new SafetyRefused("dose_not_replaceable"));
   // The person chooses a time in whole minutes, so the minute that is running counts as now.
   if(at.isBefore(now.truncatedTo(java.time.temporal.ChronoUnit.MINUTES))||missed.nextDoseAt()!=null&&!at.isBefore(missed.nextDoseAt()))throw new SafetyRefused("new_time_not_allowed");
   if(!notGivenConfirmed)throw new SafetyRefused("not_given_unconfirmed");
   if(missed.nextDoseAt()!=null&&why==null)throw new SafetyRefused("gap_reason_required");
   UUID dose=UUID.randomUUID();
   if(!insert(c,a,dose,order,h.version(),patient,at,command,now,auth))throw new SafetyRefused("conflict");
   SafetySql.exec(c,"INSERT INTO medication_order_dose_replacements (tenant_id,facility_id,missed_dose_id,new_dose_id,order_id,command_id,replaced_by,replaced_at,authorization_ref,not_given_confirmed,next_due_at,gap_reason) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),missedDose,dose,order,command,a.actorId(),now,auth,true,missed.nextDoseAt(),missed.nextDoseAt()==null?null:why);
   return finish(c,a,command,"medication.dose.replace",hash,auth,patient,map("orderId",order.toString(),"orderVersion",(long)h.version(),"replacedDoseId",missedDose.toString(),"doses",List.of(map("doseId",dose.toString(),"scheduledAt",at.toString()))));
  });
 }

 /** One dose row with its event. A dose of this order at this moment that exists already stays as it is: false. */
 private static boolean insert(Connection c,TrustedAccessContext a,UUID dose,UUID order,int version,UUID patient,Instant at,UUID command,Instant now,String auth) throws SQLException {
  return insert(c,a,dose,order,version,patient,at,command,now,auth,null);
 }
 /** early: why an as-needed dose is given again before its interval, or null. */
 private static boolean insert(Connection c,TrustedAccessContext a,UUID dose,UUID order,int version,UUID patient,Instant at,UUID command,Instant now,String auth,String early) throws SQLException {
  if(SafetySql.one(c,"SELECT 1 FROM medication_order_doses WHERE tenant_id=? AND order_id=? AND scheduled_at=?",r->1,a.tenantId(),order,at).isPresent())return false;   // the order row is locked
  SafetySql.exec(c,"INSERT INTO medication_order_doses (tenant_id,facility_id,dose_id,order_id,order_version,patient_id,scheduled_at,command_id,issued_by,issued_at,authorization_ref,early_reason) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",a.tenantId(),a.facilityId(),dose,order,version,patient,at,command,a.actorId(),now,auth,early);
  event(c,a,"medication_order_dose",dose,1,"medication.dose.issued",command,map("doseId",dose.toString(),"orderId",order.toString(),"orderVersion",(long)version,"patientId",patient.toString(),"scheduledAt",at.toString()));
  return true;
 }
 private static Instant courseStart(Connection c,TrustedAccessContext a,UUID order,Instant now) throws SQLException {
  return SafetySql.one(c,"SELECT min(recorded_at) FROM medication_order_versions WHERE tenant_id=? AND order_id=? AND status='AUTHORIZED'",r->r.getTimestamp(1),a.tenantId(),order).map(Timestamp::toInstant).orElse(now);
 }
 /**
  * The moment the next interval is counted from, or null when the order never had a dose: the latest due time, or the time a dose was really given when that is
  * later. A dose due 08:00 and given 12:00 is followed eight hours after 12:00, never four.
  */
 private static Instant lastDose(Connection c,TrustedAccessContext a,UUID order) throws SQLException {
  return SafetySql.query(c,"SELECT GREATEST(max(scheduled_at),max(medication_dose_given_at(tenant_id,dose_id))) FROM medication_order_doses WHERE tenant_id=? AND order_id=? HAVING max(scheduled_at) IS NOT NULL",r->r.getTimestamp(1).toInstant(),a.tenantId(),order).stream().findFirst().orElse(null);
 }
 /** The doses of a signed order at the hospital's round times; the caller holds the order row. 0 when it still has doses to come, or when no times can be worked out. */
 static int generate(Connection c,TrustedAccessContext a,UUID order,MedicationModel.OrderContent x,UUID command,Instant now) throws SQLException {
  if(SafetySql.one(c,"SELECT 1 FROM medication_order_doses WHERE tenant_id=? AND order_id=? AND scheduled_at>=?",r->1,a.tenantId(),order,now).isPresent())return 0;
  var in=x.in();
  if(DoseTimes.single(in.frequency().code())&&SafetySql.one(c,"SELECT 1 FROM medication_order_doses WHERE tenant_id=? AND order_id=? LIMIT 1",r->1,a.tenantId(),order).isPresent())return 0;
  Instant at=now.truncatedTo(java.time.temporal.ChronoUnit.MINUTES);
  var times=DoseTimes.from(in.frequency().code(),in.priority(),in.duration()==null?null:in.duration().value(),in.duration()==null?null:in.duration().unitCode(),
   courseStart(c,a,order,at),lastDose(c,a,order),at,MedicationRoundTimes.inForce(c,a),HospitalDay.zone(a));
  int version=SafetySql.one(c,"SELECT current_version FROM medication_orders WHERE tenant_id=? AND order_id=?",r->r.getInt(1),a.tenantId(),order).orElseThrow(()->new SafetyRefused("not_found"));
  String auth=SafetySql.one(c,"SELECT authorization_ref FROM medication_order_versions WHERE tenant_id=? AND order_id=? AND version=?",r->r.getString(1),a.tenantId(),order,version).orElseThrow(()->new SafetyRefused("unavailable"));
  int n=0;
  for(Instant t:times)if(insert(c,a,UUID.randomUUID(),order,version,in.patientId(),t,command,now,auth))n++;
  return n;
 }
 /** "Use the hospital's round times" for an order that has none to come, for example after its first days. */
 private Map<String,Object> issueRounds(TrustedAccessContext a,UUID command,UUID order,int ifVersion,String auth,Instant now){
  String hash=MedicationModel.fingerprint(order,ifVersion,"ROUND_TIMES");UUID patient=patientOf(a,order);
  return guarded(a,patient,"medication.dose.issue",command,auth,"medication:dose:issue",c->{
   PatientSafetyState.Locked l=PatientSafetyState.lock(c,a,patient);
   var prior=replay(c,a,command,"medication.dose.issue",hash);if(prior.isPresent())return prior.get();
   OrderHead h=lockOrder(c,a,order);
   if(!"AUTHORIZED".equals(h.status()))throw new SafetyRefused("order_not_active");
   if(h.version()!=ifVersion)throw new SafetyRefused("stale_version");
   if(PatientSafetyState.orderReviewRequired(h.assessedPost(),l.revision()))throw new SafetyRefused("order_review_required");
   int n=generate(c,a,order,MedicationJdbc.load(c,a,h),command,now);
   if(n==0)throw new SafetyRefused("no_round_times");
   return finish(c,a,command,"medication.dose.issue",hash,auth,patient,map("orderId",order.toString(),"orderVersion",(long)h.version(),"dosesScheduled",(long)n));
  });
 }
 /**
  * "Give an as-needed dose now": one dose of a signed as-needed order, due at this moment, for the nurse who then checks and records it like any other. A dose of this
  * order that is still open is given back instead of a second one, so asking twice never makes two.
  * When the last dose was given more recently than the prescribed interval, the nurse is warned (as_needed_too_soon) and may go on with a reason (earlyReason), which is
  * kept on the dose (V1520) and shown to the prescriber. It is a warning: with a reason the dose is never refused for this.
  */
 public Map<String,Object> issueNow(TrustedAccessContext a,UUID command,UUID order,String earlyReason,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);need(a,"medication:administer");
  String why=earlyReason==null||earlyReason.isBlank()?null:earlyReason.strip();
  if(why!=null&&(why.length()<2||why.length()>300||why.chars().anyMatch(Character::isISOControl)))throw new SafetyRefused("invalid_order");
  String hash=why==null?MedicationModel.fingerprint(order,"AS_NEEDED"):MedicationModel.fingerprint(order,"AS_NEEDED",why);UUID patient=patientOf(a,order);
  return guarded(a,patient,"medication.dose.as_needed",command,auth,"medication:administer",c->{
   PatientSafetyState.Locked l=PatientSafetyState.lock(c,a,patient);
   var prior=replay(c,a,command,"medication.dose.as_needed",hash);if(prior.isPresent())return prior.get();
   OrderHead h=lockOrder(c,a,order);
   if(org.medicuria.registration.api.DeathMarks.deceased(c,a.tenantId(),patient))throw new SafetyRefused(org.medicuria.registration.api.DeathMarks.REFUSAL);
   if(!"AUTHORIZED".equals(h.status()))throw new SafetyRefused("order_not_active");
   var in=MedicationJdbc.load(c,a,h).in();
   if(!in.asNeeded())throw new SafetyRefused("order_not_as_needed");
   if(!org.medicuria.facility.api.StayReads.now(c,a.tenantId(),a.facilityId(),h.encounterId()).inBed())throw new SafetyRefused("patient_not_in_bed");
   if(PatientSafetyState.orderReviewRequired(h.assessedPost(),l.revision()))throw new SafetyRefused("order_review_required");
   var open=SafetySql.one(c,"SELECT d.dose_id FROM medication_order_doses d WHERE d.tenant_id=? AND d.facility_id=? AND d.order_id=? AND NOT EXISTS (SELECT 1 FROM medication_dose_records r WHERE r.tenant_id=d.tenant_id AND r.facility_id=d.facility_id AND r.dose_id=d.dose_id) AND NOT "+CLOSED+" ORDER BY d.scheduled_at LIMIT 1",
    r->r.getObject(1,UUID.class),a.tenantId(),a.facilityId(),order);
   UUID dose=open.orElseGet(UUID::randomUUID);
   if(open.isEmpty()){
    boolean early=tooSoon(in.frequency().code(),lastGiven(c,a,order),now);
    if(early&&why==null)throw new SafetyRefused("as_needed_too_soon");
    // The reason is kept only when it was needed: one sent without need would read like a dose that came too early.
    insert(c,a,dose,order,h.version(),patient,now.truncatedTo(java.time.temporal.ChronoUnit.MICROS),command,now,auth,early?why:null);
   }
   return finish(c,a,command,"medication.dose.as_needed",hash,auth,patient,map("orderId",order.toString(),"doseId",dose.toString()));
  });
 }
 /** When the last dose of this order was really given, corrections applied; null when none was. */
 private static Instant lastGiven(Connection c,TrustedAccessContext a,UUID order) throws SQLException {
  return SafetySql.query(c,"SELECT max(medication_dose_given_at(r.tenant_id,r.dose_id)) FROM medication_dose_records r JOIN medication_order_doses d ON d.tenant_id=r.tenant_id AND d.facility_id=r.facility_id AND d.dose_id=r.dose_id WHERE d.tenant_id=? AND d.facility_id=? AND d.order_id=? AND r.outcome='ADMINISTERED'",
   r->Optional.ofNullable(r.getTimestamp(1)).map(Timestamp::toInstant),a.tenantId(),a.facilityId(),order).getFirst().orElse(null);
 }
 /** The end of the prescribed interval after the last dose given; null when none was given or the frequency names no interval. */
 private static Instant againFrom(String frequency,Instant last){var gap=DoseTimes.interval(frequency);return last==null||gap==null?null:last.plus(gap);}
 /** Given again before its interval ended, or given again although it was ordered once. */
 static boolean tooSoon(String frequency,Instant last,Instant now){
  if(last==null)return false;
  Instant from=againFrom(frequency,last);
  return from==null?DoseTimes.single(frequency):now.isBefore(from);
 }
 /** The doses of this order that a nurse gave out before the end of the interval, the last first, with the reason: the prescriber reads them on the order. */
 static List<Object> repeatedEarly(Connection c,TrustedAccessContext a,UUID order) throws SQLException {
  return new ArrayList<>(SafetySql.query(c,"SELECT dose_id,scheduled_at,early_reason,issued_by FROM medication_order_doses WHERE tenant_id=? AND facility_id=? AND order_id=? AND early_reason IS NOT NULL ORDER BY scheduled_at DESC LIMIT 20",
   r->map("doseId",r.getObject(1,UUID.class).toString(),"askedAt",r.getTimestamp(2).toInstant().toString(),"reason",r.getString(3),"askedBy",r.getObject(4,UUID.class).toString()),a.tenantId(),a.facilityId(),order));
 }
 /**
  * The pharmacy may have given another medicine than the prescribed one (V1515): the ward then reads that medicine, with the prescribed one behind it, and its
  * own dose. 200 letters are what a dose record holds.
  */
 private static final String GIVEN=" LEFT JOIN LATERAL medication_given_product(o.tenant_id,o.order_id) g ON true";
 private static final String NAME="CASE WHEN g.display IS NULL THEN v.medication_display ELSE left(g.display||' (prescrit / prescribed: '||v.medication_display||')',200) END";
 private static final String DOSE="COALESCE(g.dose_value,v.dose_value),COALESCE(g.dose_unit_code,v.dose_unit_code)";
 /** need: NO_TIMES (signed, no times yet), TIMES_ENDED (the last entered time is past and the order goes on) or AS_NEEDED. */
 public record RoundOrder(UUID orderId,long orderVersion,UUID patientId,UUID encounterId,UUID prescriberId,String display,BigDecimal doseValue,String unitCode,String routeCode,String frequencyCode,String need,Instant lastGivenAt,Instant againFrom){}
 /** For the medicine round, display only: signed ward orders of patients in a bed that have no dose to come, and the as-needed ones. patients null: the whole facility. */
 public List<RoundOrder> withoutTimes(Connection c,TrustedAccessContext a,Set<UUID> patients,Instant now,int limit) throws SQLException {
  gate.authorizationRef();inTransaction(c);
  if(patients!=null&&patients.isEmpty())return List.of();
  record Row(RoundOrder order,boolean asNeeded,Instant last,Instant start,BigDecimal duration,String unit){}
  var rows=SafetySql.query(c,"SELECT o.order_id,o.current_version,o.patient_id,o.encounter_id,o.prescriber_id,"+NAME+","+DOSE+",v.route_code,v.frequency_code,v.as_needed,"
    +"(SELECT max(d.scheduled_at) FROM medication_order_doses d WHERE d.tenant_id=o.tenant_id AND d.order_id=o.order_id),"
    +"(SELECT max(medication_dose_given_at(r.tenant_id,r.dose_id)) FROM medication_dose_records r JOIN medication_order_doses d ON d.tenant_id=r.tenant_id AND d.facility_id=r.facility_id AND d.dose_id=r.dose_id WHERE d.tenant_id=o.tenant_id AND d.order_id=o.order_id AND r.outcome='ADMINISTERED'),"
    +"(SELECT min(x.recorded_at) FROM medication_order_versions x WHERE x.tenant_id=o.tenant_id AND x.order_id=o.order_id AND x.status='AUTHORIZED'),v.duration_value,v.duration_unit_code"
    +" FROM medication_orders o JOIN medication_order_versions v ON v.tenant_id=o.tenant_id AND v.order_id=o.order_id AND v.version=o.current_version"+GIVEN
    +" WHERE o.tenant_id=? AND o.facility_id=? AND o.status='AUTHORIZED' AND COALESCE(o.category,'INPATIENT')='INPATIENT' AND (? OR "+org.medicuria.registration.api.PatientScopeSql.permitted("o.patient_id",patients==null?Set.of():patients)+") AND "+org.medicuria.facility.api.StayReads.inBed("o")+LIVING
    +" AND (v.as_needed OR NOT EXISTS (SELECT 1 FROM medication_order_doses d WHERE d.tenant_id=o.tenant_id AND d.order_id=o.order_id AND d.scheduled_at>=?)) ORDER BY o.updated_at,o.order_id LIMIT ?",
   r->{
    Timestamp last=r.getTimestamp(12),given=r.getTimestamp(13),start=r.getTimestamp(14);boolean prn=r.getBoolean(11);
    var order=new RoundOrder(r.getObject(1,UUID.class),r.getInt(2),r.getObject(3,UUID.class),r.getObject(4,UUID.class),r.getObject(5,UUID.class),r.getString(6),r.getBigDecimal(7),r.getString(8),r.getString(9),r.getString(10),
     prn?"AS_NEEDED":last==null?"NO_TIMES":"TIMES_ENDED",given==null?null:given.toInstant(),prn&&given!=null?againFrom(r.getString(10),given.toInstant()):null);
    return new Row(order,prn,last==null?null:last.toInstant(),start==null?now:start.toInstant(),r.getBigDecimal(15),r.getString(16));
   },a.tenantId(),a.facilityId(),patients==null,org.medicuria.registration.api.PatientScopeSql.listed(c,patients==null?Set.of():patients),Timestamp.from(now),limit);
  List<RoundOrder> out=new ArrayList<>();
  for(Row x:rows){
   if(!x.asNeeded()&&x.last()!=null){
    if(DoseTimes.single(x.order().frequencyCode()))continue;   // one dose was ordered and one was made
    var end=DoseTimes.courseEnd(x.start(),x.duration(),x.unit(),HospitalDay.zone(a));
    if(end!=null&&end.isPresent()&&!end.get().isAfter(now))continue;   // the course is over
   }
   out.add(x.order());
  }
  return out;
 }

 /** The dose d was closed: the doctor gave a new time for it. */
 private static final String CLOSED="EXISTS (SELECT 1 FROM medication_order_dose_replacements x WHERE x.tenant_id=d.tenant_id AND x.missed_dose_id=d.dose_id)";
 /** The death stopped the order while it was active; a held order gave no dose, so it stays plainly discontinued. */
 private static final String DIED="(o.status='DISCONTINUED' AND v.reason_code='"+MedicationJdbc.STOP_DEATH+"' AND EXISTS (SELECT 1 FROM medication_order_versions b WHERE b.tenant_id=o.tenant_id AND b.order_id=o.order_id AND b.version=o.current_version-1 AND b.status='AUTHORIZED'))";
 /** The moment after which nothing can have been given: the recorded death, or the stop when that is earlier or the mark was taken back. */
 private static final String DIED_AT="LEAST(v.recorded_at,"+org.medicuria.registration.api.DeathMarks.diedAt("o")+")";
 private static final String COLS="d.dose_id,d.patient_id,d.order_id,o.current_version,CASE WHEN "+CLOSED+" THEN '"+REPLACED+"' WHEN "+DIED+" THEN '"+STOPPED_BY_DEATH+"' ELSE o.status END,v.formulary_entry_id,v.formulary_version,"+NAME+",COALESCE(g.dose_value,v.dose_value),v.dose_unit_system,COALESCE(g.dose_unit_code,v.dose_unit_code),v.route_system,v.route_code,d.scheduled_at,v.high_alert,o.encounter_id,o.assessed_post_revision,COALESCE(v.controlled,false) OR medication_name_is_controlled(v.medication_display) OR medication_name_is_controlled(g.display),(SELECT min(s.recorded_at) FROM medication_order_versions s WHERE s.tenant_id=o.tenant_id AND s.order_id=o.order_id AND s.status='AUTHORIZED'),medication_name_on_witness_list(o.tenant_id,o.facility_id,v.medication_display) OR medication_name_on_witness_list(o.tenant_id,o.facility_id,g.display)";
 private static final String FROM=" FROM medication_order_doses d JOIN medication_orders o ON o.tenant_id=d.tenant_id AND o.order_id=d.order_id JOIN medication_order_versions v ON v.tenant_id=o.tenant_id AND v.order_id=o.order_id AND v.version=o.current_version"+GIVEN;
 /** Nothing is due for a patient marked as deceased, also when the death was recorded before deaths stopped the orders. */
 private static final String LIVING=" AND NOT patient_is_deceased(o.tenant_id,o.patient_id)";
 private static Set<String> flags(boolean highAlert,boolean controlled,boolean listed){
  Set<String> out=new TreeSet<>();
  if(highAlert)out.add(HIGH_ALERT_FLAG);
  if(controlled)out.add(CONTROLLED_FLAG);
  if(listed)out.add(WITNESS_LIST_FLAG);
  return Collections.unmodifiableSet(out);
 }
 private static DoseView view(ResultSet r) throws SQLException {
  return new DoseView(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getInt(4),r.getString(5),r.getObject(6,UUID.class),r.getLong(7),r.getString(8),r.getBigDecimal(9),r.getString(10),r.getString(11),r.getString(12),r.getString(13),r.getTimestamp(14).toInstant(),flags(r.getBoolean(15),r.getBoolean(18),r.getBoolean(20)),r.getObject(16,UUID.class),r.getObject(17,Long.class),r.getTimestamp(19)==null?null:r.getTimestamp(19).toInstant());
 }
 private static void inTransaction(Connection c) throws SQLException {if(c.getAutoCommit()||c.isReadOnly())throw new SafetyRefused("unavailable");}

 /** For M09, on the caller's transaction and after the caller locked the safety row: locks the order row, then reads. Empty means not in scope. */
 public Optional<DoseView> lockDose(Connection c,TrustedAccessContext a,UUID doseId) throws SQLException {
  gate.authorizationRef();inTransaction(c);
  var order=SafetySql.one(c,"SELECT order_id FROM medication_order_doses WHERE tenant_id=? AND facility_id=? AND dose_id=?",r->r.getObject(1,UUID.class),a.tenantId(),a.facilityId(),doseId);
  if(order.isEmpty())return Optional.empty();
  lockOrder(c,a,order.get());
  return SafetySql.one(c,"SELECT "+COLS+FROM+" WHERE d.tenant_id=? AND d.facility_id=? AND d.dose_id=?",MedicationDoses::view,a.tenantId(),a.facilityId(),doseId);
 }
 /** For M09, before the safety lock: no lock. It tells which content to read early. The decision compares it with lockDose. */
 public Optional<DoseView> readDose(Connection c,TrustedAccessContext a,UUID doseId) throws SQLException {
  gate.authorizationRef();inTransaction(c);
  return SafetySql.one(c,"SELECT "+COLS+FROM+" WHERE d.tenant_id=? AND d.facility_id=? AND d.dose_id=?",MedicationDoses::view,a.tenantId(),a.facilityId(),doseId);
 }
 /** Staff worklist, display only: AUTHORIZED orders' doses due by dueBy, in the facility (patients null) or for the listed patients. No lock. */
 public List<DoseView> dueInScope(Connection c,TrustedAccessContext a,Set<UUID> patients,Instant dueBy,int limit) throws SQLException {
  gate.authorizationRef();inTransaction(c);
  if(limit<1||limit>1001)throw new SafetyRefused("unavailable");
  // Recorded doses are excluded here, before LIMIT: otherwise a facility's oldest already-recorded doses fill the cap and hide every dose now due.
  String where=" WHERE d.tenant_id=? AND d.facility_id=? AND o.status='AUTHORIZED' AND d.scheduled_at<=?"
   +" AND NOT "+org.medicuria.facility.api.StayReads.ended("o")+LIVING   // nothing is due after the patient left or died
   +" AND NOT EXISTS (SELECT 1 FROM medication_dose_records r WHERE r.tenant_id=d.tenant_id AND r.facility_id=d.facility_id AND r.dose_id=d.dose_id) AND NOT "+CLOSED;
  if(patients==null)return SafetySql.query(c,"SELECT "+COLS+FROM+where+" ORDER BY d.scheduled_at,d.dose_id LIMIT ?",MedicationDoses::view,a.tenantId(),a.facilityId(),Timestamp.from(dueBy),limit);
  if(patients.isEmpty())return List.of();
  return SafetySql.query(c,"SELECT "+COLS+FROM+where+" AND "+org.medicuria.registration.api.PatientScopeSql.permitted("d.patient_id",patients)+" ORDER BY d.scheduled_at,d.dose_id LIMIT ?",MedicationDoses::view,a.tenantId(),a.facilityId(),Timestamp.from(dueBy),org.medicuria.registration.api.PatientScopeSql.listed(c,patients),limit);
 }
 /** For a dose with the status STOPPED_BY_DEATH, on the caller's transaction after lockDose: the last moment at which it can have been given. Empty for every other dose. */
 public Optional<Instant> stoppedByDeathAt(Connection c,TrustedAccessContext a,UUID doseId) throws SQLException {
  gate.authorizationRef();inTransaction(c);
  return SafetySql.one(c,"SELECT "+DIED_AT+FROM+" WHERE d.tenant_id=? AND d.facility_id=? AND d.dose_id=? AND "+DIED,r->r.getTimestamp(1).toInstant(),a.tenantId(),a.facilityId(),doseId);
 }
 /** Display only: no lock, and it must not feed a decision. After a death the doses due before it stay, and the next one, which may have been given a little early: what was given can still be written down. */
 public List<DoseView> dueDoses(Connection c,TrustedAccessContext a,UUID patient) throws SQLException {
  gate.authorizationRef();inTransaction(c);
  return SafetySql.query(c,"SELECT "+COLS+FROM+" WHERE d.tenant_id=? AND d.facility_id=? AND d.patient_id=? AND (o.status IN ('AUTHORIZED','HELD')"+LIVING+" OR "+DIED+" AND NOT EXISTS (SELECT 1 FROM medication_order_doses n WHERE n.tenant_id=d.tenant_id AND n.order_id=d.order_id AND n.scheduled_at<d.scheduled_at AND n.scheduled_at>"+DIED_AT+")) ORDER BY d.scheduled_at,d.dose_id LIMIT 500",MedicationDoses::view,a.tenantId(),a.facilityId(),patient);
 }
}
