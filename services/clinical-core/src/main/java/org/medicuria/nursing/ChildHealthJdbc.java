package org.medicuria.nursing;

import static org.medicuria.nursing.MaternityJdbc.one;
import static org.medicuria.nursing.MaternityJdbc.ps;
import static org.medicuria.nursing.MaternityJdbc.read;
import static org.medicuria.nursing.MaternityJdbc.rows;

import java.math.BigDecimal;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.medicuria.nursing.MaternityJdbc.Result;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.safety.HospitalDay;
import org.medicuria.security.TrustedAccessContext;

/**
 * Vaccines and growth of a child (V1300/R1300), part of the maternity service and behind the same gate and the same rights (maternity:read, maternity:write;
 * the calendar: clinical:workflow_rules). Append-only and idempotent on commandId, audited and outboxed in the same transaction. The service holds no
 * schedule and no reference curve: the calendar is the hospital's own data, and a measurement is shown as it was taken.
 */
final class ChildHealthJdbc {
 private final NursingHttpHandler.ScopedConnections connections;
 private final String authRef;
 ChildHealthJdbc(NursingHttpHandler.ScopedConnections connections,String authorizationRef){
  this.connections=Objects.requireNonNull(connections);this.authRef=NursingDb.authRef(authorizationRef);
 }
 private void event(Connection c,TrustedAccessContext a,String aggregate,UUID id,long revision,String event,UUID command) throws SQLException {
  NursingDb.outbox(c,a,aggregate,id,revision,"nursing_maternity."+event,command,authRef,null);
 }

 // ---------------------------------------------------------------- the hospital's calendar
 private static final String CALENDAR="SELECT * FROM (SELECT DISTINCT ON (vaccine,dose_number) vaccine,dose_number AS \"doseNumber\",due_age_days AS \"dueAgeDays\",in_use AS \"inUse\",version,changed_at AS \"changedAt\" "
  +"FROM maternity_vaccine_calendar ORDER BY vaccine,dose_number,version DESC) q ";
 private static final String IN_USE="WHERE q.\"inUse\" ORDER BY q.\"dueAgeDays\",q.vaccine,q.\"doseNumber\"";
 private static Map<String,Object> calendarBody(Connection c) throws SQLException {
  var items=rows(c,CALENDAR+IN_USE);
  Map<String,Object> m=new LinkedHashMap<>();m.put("items",items);m.put("doses",items.size());return m;
 }
 Map<String,Object> calendar(TrustedAccessContext a){MaternityJdbc.readRules(a);return NursingDb.tx(connections.forActor(a),ChildHealthJdbc::calendarBody);}
 /** Adds one dose to the calendar, changes its age, or takes it out of use. */
 Result changeCalendar(TrustedAccessContext a,UUID command,String vaccine,long dose,long dueAgeDays,boolean inUse,String reasonCode,Instant now){
  NursingDb.need(a,"clinical:workflow_rules");NursingDb.reason(reasonCode);
  String v=vaccine(vaccine);int d=MaternityRules.range(dose,0,20,"invalid_vaccine"),age=MaternityRules.range(dueAgeDays,0,7300,"invalid_vaccine");
  return NursingDb.tx(connections.forActor(a),c->{
   if(known(c,"maternity_vaccine_calendar","version",command)!=null)return new Result(calendarBody(c),true);
   lock(c,"maternity_vaccine_calendar:"+a.tenantId()+":"+a.facilityId());
   long next;
   try(PreparedStatement s=ps(c,"SELECT COALESCE(max(version),0)+1 FROM maternity_vaccine_calendar WHERE vaccine=? AND dose_number=?",v,d);ResultSet r=s.executeQuery()){r.next();next=r.getLong(1);}
   if(next==1&&!inUse)throw new Refused("not_found");
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_vaccine_calendar (tenant_id,facility_id,vaccine,dose_number,version,command_id,due_age_days,in_use,reason_code,authorization_ref,changed_by,changed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),v,d,next,command,age,inUse,reasonCode,authRef,a.actorId(),now)){s.executeUpdate();}
   // Each change is its own aggregate: two doses can be changed at the same version.
   event(c,a,"maternity_vaccine_calendar",command,1,"vaccine_calendar_changed",command);
   return new Result(calendarBody(c),false);
  });
 }

 // ---------------------------------------------------------------- doses given
 private static final String ERROR="(SELECT k.words FROM maternity_child_record_marks k WHERE k.tenant_id=x.tenant_id AND k.facility_id=x.facility_id AND k.record_id=x.record_id AND k.kind='ENTERED_IN_ERROR')";
 private static final String VACCINE="SELECT x.record_id AS \"recordId\",x.patient_id AS \"patientId\",x.vaccine,x.dose_number AS \"doseNumber\",x.lot,x.given_on AS \"givenOn\",x.next_due_on AS \"nextDueOn\",x.given_elsewhere AS \"givenElsewhere\",x.note,"
  +"x.recorded_by AS \"recordedBy\",x.recorded_at AS \"recordedAt\","+ERROR+" AS \"errorReason\","
  +"(SELECT string_agg(k.words,'; ' ORDER BY k.recorded_at) FROM maternity_child_record_marks k WHERE k.tenant_id=x.tenant_id AND k.facility_id=x.facility_id AND k.record_id=x.record_id AND k.kind='REACTION') AS reaction "
  +"FROM maternity_child_vaccines x ";
 private static final String OF_CHART="WHERE x.patient_id IN (SELECT patient_chart_records(?::uuid)) ";
 /** The doses of one child, the vaccines noted at birth, and the calendar. A merged record's doses belong to the record that is kept. */
 Map<String,Object> vaccines(TrustedAccessContext a,UUID patient){
  read(a);NursingDb.ownPatient(a,patient);
  return NursingDb.tx(connections.forActor(a),c->{
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("items",rows(c,VACCINE+OF_CHART+"ORDER BY x.given_on DESC,x.recorded_at DESC LIMIT 200",patient));
   m.put("atBirth",rows(c,"SELECT w.care,w.done_at AS \"doneAt\" FROM maternity_newborn_care w JOIN maternity_newborns n ON n.tenant_id=w.tenant_id AND n.facility_id=w.facility_id AND n.birth_id=w.birth_id "
    +"WHERE n.patient_id IN (SELECT patient_chart_records(?::uuid)) AND w.care IN ('BCG','POLIO_0','HEPATITIS_B') ORDER BY w.done_at",patient));
   m.put("calendar",rows(c,CALENDAR+IN_USE));
   return m;
  });
 }
 record Dose(String vaccine,long doseNumber,String lot,LocalDate givenOn,LocalDate nextDueOn,boolean givenElsewhere,String note){}
 /** Records one vaccine dose. Needs maternity:write. Refuses the same dose twice, a date in the future, and a dose given here without its lot number. */
 Result recordVaccine(TrustedAccessContext a,UUID command,UUID patient,Dose in,Instant now){
  NursingDb.need(a,"maternity:write");
  String v=vaccine(in.vaccine()),lot=MaternityRules.note(in.lot(),60),note=MaternityRules.note(in.note(),1000);
  int d=MaternityRules.range(in.doseNumber(),0,20,"invalid_vaccine");
  if(lot==null&&!in.givenElsewhere())throw new Refused("lot_required");
  notLater(a,in.givenOn(),now);
  if(in.nextDueOn()!=null&&!in.nextDueOn().isAfter(in.givenOn()))throw new Refused("invalid_date");
  return NursingDb.tx(connections.forActor(a),c->{
   UUID prior=known(c,"maternity_child_vaccines","record_id",command);
   if(prior!=null)return new Result(one(c,VACCINE+"WHERE x.record_id=?",prior),true);
   NursingDb.checkPatient(c,a,patient);
   // Two people at once: the second one is told that the dose is already on file.
   lock(c,"maternity_child_vaccines:"+a.tenantId()+":"+patient);
   if(!rows(c,"SELECT 1 AS one FROM maternity_child_vaccines x "+OF_CHART+"AND x.vaccine=? AND x.dose_number=? AND "+ERROR+" IS NULL",patient,v,d).isEmpty())throw new Refused("already_recorded");
   UUID id=UUID.randomUUID();
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_child_vaccines (tenant_id,facility_id,record_id,command_id,patient_id,vaccine,dose_number,lot,given_on,next_due_on,given_elsewhere,note,recorded_by,recorded_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?::date,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),id,command,patient,v,d,lot,in.givenOn(),in.nextDueOn()==null?null:in.nextDueOn().toString(),in.givenElsewhere(),note,a.actorId(),now,authRef)){s.executeUpdate();}
   event(c,a,"maternity_child_vaccine",id,1,"child_vaccine_recorded",command);
   return new Result(one(c,VACCINE+"WHERE x.record_id=?",id),false);
  });
 }
 /** Children whose next dose was due by today and is not on file: the same vaccine has no later dose. Oldest first. */
 Map<String,Object> vaccinesDue(TrustedAccessContext a,Instant now){
  read(a);
  return NursingDb.tx(connections.forActor(a),c->{
   var found=rows(c,VACCINE+"WHERE x.next_due_on<=? AND "+ERROR+" IS NULL AND NOT EXISTS (SELECT 1 FROM maternity_child_vaccines y WHERE y.tenant_id=x.tenant_id AND y.facility_id=x.facility_id "
     +"AND y.patient_id=x.patient_id AND y.vaccine=x.vaccine AND y.dose_number>x.dose_number AND NOT EXISTS (SELECT 1 FROM maternity_child_record_marks k WHERE k.tenant_id=y.tenant_id AND k.facility_id=y.facility_id "
     +"AND k.record_id=y.record_id AND k.kind='ENTERED_IN_ERROR')) ORDER BY x.next_due_on LIMIT 1000",HospitalDay.of(a,now));
   var mine=found.stream().filter(x->!org.medicuria.security.PatientScopePolicy.outsideOwnPatients(a,UUID.fromString((String)x.get("patientId")))).toList();
   Map<String,Object> m=new LinkedHashMap<>();m.put("items",mine.size()>200?mine.subList(0,200):mine);m.put("truncated",mine.size()>200||found.size()==1000);return m;
  });
 }

 // ---------------------------------------------------------------- weight, height, head
 private static final String MEASURE="SELECT x.record_id AS \"recordId\",x.patient_id AS \"patientId\",x.measured_on AS \"measuredOn\",x.weight_kg AS \"weightKg\",x.height_cm AS \"heightCm\",x.head_cm AS \"headCm\",x.note,x.recorded_by AS \"recordedBy\",x.recorded_at AS \"recordedAt\","
  +ERROR+" AS \"errorReason\" FROM maternity_child_measurements x ";
 Map<String,Object> measurements(TrustedAccessContext a,UUID patient){
  read(a);NursingDb.ownPatient(a,patient);
  return NursingDb.tx(connections.forActor(a),c->{
   var found=rows(c,MEASURE+OF_CHART+"ORDER BY x.measured_on DESC,x.recorded_at DESC LIMIT 201",patient);
   Map<String,Object> m=new LinkedHashMap<>();m.put("items",found.size()>200?found.subList(0,200):found);m.put("truncated",found.size()>200);return m;
  });
 }
 /** Records weight, height or head size: at least one. Needs maternity:write. A value outside the possible range is refused, never corrected. */
 Result measure(TrustedAccessContext a,UUID command,UUID patient,LocalDate on,BigDecimal weight,BigDecimal height,BigDecimal head,String note,Instant now){
  NursingDb.need(a,"maternity:write");
  BigDecimal w=measured(weight,"0.2","300",3),h=measured(height,"15","250",1),k=measured(head,"10","80",1);
  if(w==null&&h==null&&k==null)throw new Refused("nothing_measured");
  String n=MaternityRules.note(note,1000);notLater(a,on,now);
  return NursingDb.tx(connections.forActor(a),c->{
   UUID prior=known(c,"maternity_child_measurements","record_id",command);
   if(prior!=null)return new Result(one(c,MEASURE+"WHERE x.record_id=?",prior),true);
   NursingDb.checkPatient(c,a,patient);
   UUID id=UUID.randomUUID();
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_child_measurements (tenant_id,facility_id,record_id,command_id,patient_id,measured_on,weight_kg,height_cm,head_cm,note,recorded_by,recorded_at,authorization_ref) VALUES (?,?,?,?,?,?,?::numeric,?::numeric,?::numeric,?,?,?,?)",
     a.tenantId(),a.facilityId(),id,command,patient,on,w,h,k,n,a.actorId(),now,authRef)){s.executeUpdate();}
   event(c,a,"maternity_child_measurement",id,1,"child_measured",command);
   return new Result(one(c,MEASURE+"WHERE x.record_id=?",id),false);
  });
 }

 // ---------------------------------------------------------------- added later
 Result mark(TrustedAccessContext a,UUID command,UUID record,String kind,String words,Instant now){
  NursingDb.need(a,"maternity:write");
  String k=MaternityRules.oneOf(kind,List.of("REACTION","ENTERED_IN_ERROR"),"invalid_mark"),w=MaternityRules.requiredNote(words,1000);
  if(w.length()<3)throw new Refused("invalid_mark");
  return NursingDb.tx(connections.forActor(a),c->{
   boolean replay=known(c,"maternity_child_record_marks","mark_id",command)!=null;
   List<Map<String,Object>> dose=rows(c,VACCINE+"WHERE x.record_id=?",record);
   Map<String,Object> row=dose.isEmpty()?one(c,MEASURE+"WHERE x.record_id=?",record):dose.get(0);
   if(replay)return new Result(row,true);
   NursingDb.ownPatient(a,UUID.fromString((String)row.get("patientId")));
   if(row.get("errorReason")!=null)throw new Refused("already_recorded");
   if(dose.isEmpty()&&k.equals("REACTION"))throw new Refused("invalid_mark");
   UUID id=UUID.randomUUID();
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_child_record_marks (tenant_id,facility_id,mark_id,command_id,record_id,kind,words,recorded_by,recorded_at) VALUES (?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),id,command,record,k,w,a.actorId(),now)){s.executeUpdate();}
   event(c,a,"maternity_child_mark",id,1,"child_record_marked",command);
   return new Result(one(c,(dose.isEmpty()?MEASURE:VACCINE)+"WHERE x.record_id=?",record),false);
  });
 }

 // ---------------------------------------------------------------- checks
 /** The row a repeated command already made: its number, or null. */
 private static UUID known(Connection c,String table,String column,UUID command) throws SQLException {
  try(PreparedStatement s=ps(c,"SELECT "+column+" FROM "+table+" WHERE command_id=?",command);ResultSet r=s.executeQuery()){
   return !r.next()?null:r.getObject(1) instanceof UUID u?u:command;
  }
 }
 private static void lock(Connection c,String key) throws SQLException {
  try(PreparedStatement s=ps(c,"SELECT pg_advisory_xact_lock(hashtextextended(?,0))",key)){s.execute();}
 }
 /** One spelling per vaccine: capitals, single spaces. */
 static String vaccine(String raw){
  String v=raw==null?"":raw.strip().replaceAll("\\s+"," ").toUpperCase(Locale.ROOT);
  if(v.length()<2||v.length()>60||v.chars().anyMatch(Character::isISOControl))throw new Refused("invalid_vaccine");
  return v;
 }
 private static void notLater(TrustedAccessContext a,LocalDate day,Instant now){
  if(day==null||day.isAfter(HospitalDay.of(a,now))||day.isBefore(LocalDate.of(1900,1,1)))throw new Refused("invalid_date");
 }
 /** Refuses a slip of the keyboard, never a finding. */
 static BigDecimal measured(BigDecimal v,String low,String high,int decimals){
  if(v==null)return null;
  if(v.stripTrailingZeros().scale()>decimals||v.compareTo(new BigDecimal(low))<0||v.compareTo(new BigDecimal(high))>0)throw new Refused("invalid_measure");
  return v;
 }
}
