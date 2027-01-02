package org.medicuria.wardlist;

import java.sql.*;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;
import org.medicuria.facility.api.VisitDoctor;
import org.medicuria.facility.api.VisitDoctorReads;
import org.medicuria.safety.SafetyAudit;
import org.medicuria.security.TrustedAccessContext;

/**
 * M04 stay details (V820/R820) behind the inpatient record's Summary card and History tab (14-wards-maternity.html).
 * Details: admission reason, responsible doctor, diet, allergies as told on the ward, resuscitation status. One row per change, append-only;
 * a change writes clinical_outbox 'stay.details_changed' in the same transaction. Only a prescriber (medication:prescribe) changes the
 * resuscitation status; V820's guard repeats the rule from the stamped author_is_prescriber column.
 * The read adds the stay's history (bed moves, rounds, detail changes,
 * outcome proposals and decisions), newest first. Reading needs nursing_task:read or nursing_task:perform; recording needs nursing_task:perform
 * or medication:prescribe. The stay must hold a bed (checked by the caller through the placement read).
 */
public final class StayDetails {
 private StayDetails(){}
 public static final String READ="nursing_task:read";
 public static final String NURSE="nursing_task:perform";
 public static final String PRESCRIBER="medication:prescribe";
 public static final Set<String> STATUSES=Set.of("FULL_TREATMENT","LIMITED_TREATMENT");
 public static final int MAX_REASON=500,MAX_DIET=200,MAX_ALLERGIES=300,MAX_HISTORY=200;

 public static final class Refused extends RuntimeException{
  private final String code;
  public Refused(String code){super(code);this.code=code;}
  public String code(){return code;}
 }
 /** {@code seenDoctor}: the doctor the page showed when the person began ({@code seenSent}: the page said so, null included). A doctor equal to it is not a change. */
 public record Change(UUID command,int expectedRevision,String admissionReason,UUID responsibleDoctor,String diet,String allergies,String resuscitationStatus,UUID seenDoctor,boolean seenSent){
  public Change(UUID command,int expectedRevision,String admissionReason,UUID responsibleDoctor,String diet,String allergies,String resuscitationStatus){
   this(command,expectedRevision,admissionReason,responsibleDoctor,diet,allergies,resuscitationStatus,null,false);
  }
 }
 public record Outcome(boolean replayed,int revision){}

 public static void checkRead(TrustedAccessContext a){
  if(!a.capabilities().contains(READ)&&!a.capabilities().contains(NURSE)&&!a.capabilities().contains(PRESCRIBER))throw new Refused("permission_denied");
 }
 private static boolean clean(String s,int max){return s!=null&&s.strip().length()<=max&&s.chars().noneMatch(ch->ch<0x20&&ch!='\n');}
 public static void checkRecord(TrustedAccessContext a,Change c){
  if(!a.capabilities().contains(NURSE)&&!a.capabilities().contains(PRESCRIBER))throw new Refused("permission_denied");
  if(c==null||c.command()==null||c.expectedRevision()<0||!STATUSES.contains(c.resuscitationStatus())
   ||!clean(c.admissionReason(),MAX_REASON)||!clean(c.diet(),MAX_DIET)||!clean(c.allergies(),MAX_ALLERGIES))throw new Refused("invalid_input");
 }

 private static String iso(ResultSet r,int i)throws SQLException{OffsetDateTime t=r.getObject(i,OffsetDateTime.class);return t==null?null:t.toInstant().toString();}
 private static PreparedStatement ps(Connection c,String sql,Object... b)throws SQLException{
  PreparedStatement s=c.prepareStatement(sql);s.setQueryTimeout(5);
  for(int i=0;i<b.length;i++){if(b[i] instanceof Instant t)s.setObject(i+1,OffsetDateTime.ofInstant(t,ZoneOffset.UTC));else s.setObject(i+1,b[i]);}
  return s;
 }

 /** The current details (or null) and the stay's history. The nurse on shift is read by the caller from the M10 nurse-assignments API. */
 public static Map<String,Object> read(Connection c,TrustedAccessContext a,UUID encounter,UUID patient,UUID bed,Instant now)throws SQLException{
  checkRead(a);
  UUID t=a.tenantId(),f=a.facilityId();
  Map<String,Object> res=new LinkedHashMap<>();
  res.put("encounterId",encounter.toString());res.put("patientId",patient.toString());
  Map<String,Object> cur=null;UUID visitDoctorThen=null;
  List<Map<String,Object>> hist=new ArrayList<>();
  try(PreparedStatement s=ps(c,"SELECT revision,admission_reason,responsible_doctor_id,diet,allergies,resuscitation_status,recorded_by,recorded_at,visit_doctor_then FROM adt_stay_details WHERE tenant_id=? AND facility_id=? AND encounter_id=? AND patient_id=? ORDER BY revision DESC LIMIT 50",t,f,encounter,patient);
      ResultSet r=s.executeQuery()){
   while(r.next()){
    if(cur==null){cur=new LinkedHashMap<>();
     cur.put("revision",r.getInt(1));cur.put("admissionReason",r.getString(2));cur.put("responsibleDoctorId",r.getString(3));cur.put("diet",r.getString(4));
     cur.put("allergies",r.getString(5));cur.put("resuscitationStatus",r.getString(6));cur.put("recordedBy",r.getString(7));cur.put("recordedAt",iso(r,8));visitDoctorThen=r.getObject(9,UUID.class);}
    hist.add(event(iso(r,8),"DETAILS_CHANGED",r.getString(7),r.getString(6)));
   }
  }
  // One doctor for the whole hospital: the one of the visit (results, lists and handovers use it). The ward's own entry only while the visit has none,
  // or while the visit still answers to the doctor the ward deliberately named another beside (V1630). visitDoctorId says so when the two differ.
  var visitDoctor=VisitDoctorReads.responsible(c,t,f,encounter);
  if(cur!=null&&visitDoctor.isPresent()){
   if(!visitDoctor.get().equals(visitDoctorThen))cur.put("responsibleDoctorId",visitDoctor.get().toString());
   if(!visitDoctor.get().toString().equals(cur.get("responsibleDoctorId")))cur.put("visitDoctorId",visitDoctor.get().toString());
  }
  // The ward wrote nothing yet: the doctor of the visit is still known, and the ward's pages name that person.
  if(cur==null&&visitDoctor.isPresent())res.put("visitDoctorId",visitDoctor.get().toString());
  res.put("revision",cur==null?0:cur.get("revision"));
  res.put("details",cur);
  // What the doctor wrote when asking for the admission (V1163), so the ward need not type it again; null when nobody asked.
  String requested=null;
  try(PreparedStatement s=ps(c,"SELECT reason FROM admission_request_details WHERE tenant_id=? AND facility_id=? AND encounter_id=? AND patient_id=? ORDER BY revision DESC LIMIT 1",t,f,encounter,patient);
      ResultSet r=s.executeQuery()){if(r.next())requested=r.getString(1);}
  res.put("requestedReason",requested);
  try(PreparedStatement s=ps(c,"SELECT x.assigned_at,x.assigned_by,b.bed_code,x.released_at,x.released_by,x.release_reason FROM bed_assignments x JOIN ward_beds b ON b.tenant_id=x.tenant_id AND b.facility_id=x.facility_id AND b.bed_id=x.bed_id WHERE x.tenant_id=? AND x.facility_id=? AND x.encounter_id=? AND x.patient_id=? LIMIT 50",t,f,encounter,patient);
      ResultSet r=s.executeQuery()){
   while(r.next()){hist.add(event(iso(r,1),"BED_ASSIGNED",r.getString(2),r.getString(3)));if(r.getString(4)!=null)hist.add(event(iso(r,4),"BED_RELEASED",r.getString(5),r.getString(3)+" · "+r.getString(6)));}
  }
  try(PreparedStatement s=ps(c,"SELECT recorded_at,recorded_by,round_type FROM ward_rounds WHERE tenant_id=? AND facility_id=? AND encounter_id=? ORDER BY recorded_at DESC LIMIT 100",t,f,encounter);
      ResultSet r=s.executeQuery()){while(r.next())hist.add(event(iso(r,1),"ROUND_RECORDED",r.getString(2),r.getString(3)));}
  try(PreparedStatement s=ps(c,"SELECT proposed_at,proposed_by,outcome,status,confirmed_at,confirmed_by,withdrawn_at,withdrawn_by FROM encounter_outcomes WHERE tenant_id=? AND facility_id=? AND encounter_id=? AND patient_id=? LIMIT 20",t,f,encounter,patient);
      ResultSet r=s.executeQuery()){
   while(r.next()){hist.add(event(iso(r,1),"OUTCOME_PROPOSED",r.getString(2),r.getString(3)));
    if(r.getString(5)!=null)hist.add(event(iso(r,5),"OUTCOME_CONFIRMED",r.getString(6),r.getString(3)));
    if(r.getString(7)!=null)hist.add(event(iso(r,7),"OUTCOME_WITHDRAWN",r.getString(8),r.getString(3)));}
  }
  hist.sort((x,y)->String.valueOf(y.get("at")).compareTo(String.valueOf(x.get("at"))));
  boolean more=hist.size()>MAX_HISTORY;
  res.put("history",more?hist.subList(0,MAX_HISTORY):hist);res.put("historyTruncated",more);
  return res;
 }
 /** The patient of an open encounter (planned, active or discharge planned) of this facility, for a stay that holds no bed yet. Refused when the
  *  encounter is unknown or closed (encounter_not_in_bed) or the patient is outside the caller's care scope (permission_denied). */
 public static UUID patientOfOpenEncounter(Connection c,TrustedAccessContext a,UUID encounter)throws SQLException{
  try(PreparedStatement s=ps(c,"SELECT patient_id FROM encounter_worklist_index WHERE tenant_id=? AND facility_id=? AND encounter_id=? AND stage IN ('PLANNED','ACTIVE','DISCHARGE_PLANNED')",a.tenantId(),a.facilityId(),encounter);
      ResultSet r=s.executeQuery()){
   if(!r.next())throw new Refused("encounter_not_in_bed");
   UUID p=r.getObject(1,UUID.class);
   if(!a.permittedPatientIds().contains(p))throw new Refused("permission_denied");
   return p;
  }
 }
 private static Map<String,Object> event(String at,String kind,String by,String detail){
  Map<String,Object> m=new LinkedHashMap<>();m.put("at",at);m.put("kind",kind);m.put("by",by);m.put("detail",detail);return m;
 }

 /** Records a new revision. Same command with the same values = replay; different values = command_id_reused; stale revision = stale. */
 public static Outcome record(Connection c,TrustedAccessContext a,UUID encounter,UUID patient,Change ch,Instant now)throws SQLException{return record(c,a,encounter,patient,ch,now,null);}
 /**
  * The same; {@code visit} makes the visit answer to a newly chosen doctor before the details are committed. Whoever may record the details may name
  * another doctor, as before: when the visit cannot be changed by this person (no right to assign) or has not started, the ward's entry stands beside it.
  */
 public static Outcome record(Connection c,TrustedAccessContext a,UUID encounter,UUID patient,Change ch,Instant now,VisitDoctor visit)throws SQLException{
  checkRecord(a,ch);
  UUID t=a.tenantId(),f=a.facilityId();
  try(PreparedStatement s=ps(c,"SELECT pg_advisory_xact_lock(hashtextextended(?,0))","stay-details|"+t+"|"+f+"|"+encounter)){s.executeQuery().close();}
  String reason=ch.admissionReason().strip(),diet=ch.diet().strip(),allergies=ch.allergies().strip();
  try(PreparedStatement s=ps(c,"SELECT revision,encounter_id,admission_reason,responsible_doctor_id,diet,allergies,resuscitation_status,recorded_by FROM adt_stay_details WHERE tenant_id=? AND facility_id=? AND command_id=?",t,f,ch.command());
      ResultSet r=s.executeQuery()){
   if(r.next()){
    // Saved without a doctor, then repeated after a lost answer: the page now shows the doctor of the visit and sends that one back unchanged.
    UUID kept=r.getObject(4,UUID.class);
    boolean doctor=Objects.equals(ch.responsibleDoctor(),kept)||kept==null&&ch.seenSent()&&ch.responsibleDoctor().equals(ch.seenDoctor());
    boolean same=encounter.equals(r.getObject(2,UUID.class))&&reason.equals(r.getString(3))&&doctor
     &&diet.equals(r.getString(5))&&allergies.equals(r.getString(6))&&ch.resuscitationStatus().equals(r.getString(7))&&a.actorId().equals(r.getObject(8,UUID.class));
    if(!same)throw new Refused("command_id_reused");
    return new Outcome(true,r.getInt(1));
   }
  }
  int latest=0;String prev="FULL_TREATMENT";UUID stored=null,storedVisit=null;
  try(PreparedStatement s=ps(c,"SELECT revision,resuscitation_status,responsible_doctor_id,visit_doctor_then FROM adt_stay_details WHERE tenant_id=? AND facility_id=? AND encounter_id=? ORDER BY revision DESC LIMIT 1",t,f,encounter);
      ResultSet r=s.executeQuery()){if(r.next()){latest=r.getInt(1);prev=r.getString(2);stored=r.getObject(3,UUID.class);storedVisit=r.getObject(4,UUID.class);}}
  if(latest!=ch.expectedRevision())throw new Refused("stale_revision");
  boolean prescriber=a.capabilities().contains(PRESCRIBER);
  if(!prev.equals(ch.resuscitationStatus())&&!prescriber)throw new Refused("prescriber_required");
  int rev=latest+1;
  UUID chosen=ch.responsibleDoctor(),beside=null;
  if(visit!=null&&chosen!=null){
   UUID answers=VisitDoctorReads.responsible(c,t,f,encounter).orElse(null),shown=ch.seenSent()?ch.seenDoctor():stored;
   // The ward's own entry that still stands beside the visit. Saving something else keeps it there and never moves the visit;
   // the visit moves only when the person names a doctor (the page then says it saw the doctor of the visit).
   boolean standing=chosen.equals(stored)&&answers!=null&&answers.equals(storedVisit);
   if(!chosen.equals(answers)&&(answers==null||!chosen.equals(shown))){
    boolean changed;
    try{changed=visit.change(a,encounter,patient,chosen,now);}catch(VisitDoctor.NotChanged meanwhile){throw new Refused("visit_doctor_not_changed");}
    if(!changed)beside=answers;
   }else if(standing&&!chosen.equals(answers))beside=answers;
  }
  try(PreparedStatement s=ps(c,"INSERT INTO adt_stay_details(tenant_id,facility_id,encounter_id,revision,command_id,patient_id,admission_reason,responsible_doctor_id,diet,allergies,resuscitation_status,author_is_prescriber,recorded_by,recorded_at,visit_doctor_then) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?::uuid)",
    t,f,encounter,rev,ch.command(),patient,reason,ch.responsibleDoctor(),diet,allergies,ch.resuscitationStatus(),prescriber,a.actorId(),now,beside)){s.executeUpdate();}
  try(PreparedStatement s=ps(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,'stay_details',?,?,'stay.details_changed',1,?,'{}'::jsonb)",
    t,f,UUID.randomUUID(),encounter,(long)rev,ch.command())){s.executeUpdate();}
  // The command audit, in the transaction of the change: without its record the change is not saved.
  SafetyAudit.record(c,a,patient,"M04","stay.details_changed",ch.command(),"STAFF-JOB-RIGHT","OK",null);
  return new Outcome(false,rev);
 }
}
