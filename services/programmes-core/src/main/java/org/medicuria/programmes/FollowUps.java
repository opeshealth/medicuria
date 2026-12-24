package org.medicuria.programmes;

import static org.medicuria.programmes.Db.m;
import static org.medicuria.programmes.Domain.*;

import java.sql.Date;
import java.time.LocalDate;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.medicuria.programmes.Db.Reply;

/**
 * Long-term follow-up (V107): patients treated for HIV or tuberculosis and the baby of a mother living with HIV, each with the day of the next visit, and the
 * list of those who did not come. The day is entered by the care team; no interval is proposed. Entries are only added. Audit and outbox hold identifiers
 * only: the programme of a patient is never written outside these two tables.
 */
@Service
public class FollowUps {
 private static final String E="medicuria_programmes.followup_enrolments",V="medicuria_programmes.followup_entries",AGGREGATE="LONG_FOLLOWUP";
 public record Enrol(UUID patientRef,String programme,LocalDate startedOn,LocalDate nextDueOn,String programmeNumber,String note){}
 public record Entry(Long expectedVersion,String kind,LocalDate entryOn,LocalDate nextDueOn,String note){}
 public record End(Long expectedVersion,String outcome,String reason){}
 private final Db db;private final FacilityZones zones;
 public FollowUps(Db db,@Value("${medicuria.programmes.facility-zone:}") String facilityZone){this.db=db;this.zones=FacilityZones.programmes(facilityZone);}

 /** Today in the hospital. Read before the transaction: it may ask M02 over the network. */
 private LocalDate today(Actor a){
  return LocalDate.now(db.clock.withZone(zones.read(a.cell(),a.facility()).orElseThrow(()->new Violation("invalid_field",List.of("zone")))));
 }
 private static String optional(String v,String field,int max){return v==null||v.isBlank()?null:text(v,field,1,max);}
 private static LocalDate past(LocalDate day,String field,LocalDate today){if(need(day,field).isAfter(today))throw new Violation("invalid_field",List.of(field));return day;}

 /** state: ACTIVE, ENDED, or MISSED (running, and the day of the next visit has passed). The longest missed comes first. */
 public Map<String,Object> list(Actor a,String programme,String state,UUID patient,int page,int size){
  a.require(Perm.FOLLOWUP_READ);
  if(page<0||page>10000||size<1||size>100)throw new Violation("invalid_field",List.of("page"));
  if(programme!=null)oneOf(programme,"programme","HIV","TB","HIV_EXPOSED_INFANT");
  if(state!=null)oneOf(state,"state","ACTIVE","ENDED","MISSED");
  Date today=Date.valueOf(today(a));
  String where=" WHERE (?::text IS NULL OR programme=?) AND (?::uuid IS NULL OR patient_ref=?) AND (?::text IS NULL OR (?='MISSED' AND status='ACTIVE' AND next_due_on<?) OR status=?)";
  Object[] args={programme,programme,patient,patient,state,state,today,state};
  return db.scoped(a,()->{
   var all=new ArrayList<Object>(List.of(today));all.addAll(Arrays.asList(args));all.add(size);all.add((long)page*size);
   return db.pageOf(db.rows("SELECT *,(status='ACTIVE' AND next_due_on<?) AS missed FROM "+E+where+" ORDER BY status,next_due_on,id LIMIT ? OFFSET ?",all.toArray()),page,size,
    db.jdbc.queryForObject("SELECT count(*) FROM "+E+where,Long.class,args));
  });
 }
 /** One programme enrolment with its last 200 entries. */
 public Map<String,Object> detail(Actor a,UUID id){
  a.require(Perm.FOLLOWUP_READ);
  return db.scoped(a,()->{
   var row=db.one("SELECT * FROM "+E+" WHERE id=?",id);
   row.put("entries",db.rows("SELECT id,kind,entry_on,next_due_on,note,recorded_by,recorded_at FROM "+V+" WHERE enrolment_id=? ORDER BY recorded_at DESC,id LIMIT 200",id));
   return row;
  });
 }
 /** Enrols a patient in HIV, TB or exposed-infant follow-up. One active enrolment per patient and programme. */
 public Reply enrol(Actor a,UUID cmd,Enrol q){
  a.require(Perm.FOLLOWUP_COMMAND);
  LocalDate today=today(a);
  need(q.patientRef(),"patientRef");oneOf(q.programme(),"programme","HIV","TB","HIV_EXPOSED_INFANT");past(q.startedOn(),"startedOn",today);
  if(need(q.nextDueOn(),"nextDueOn").isBefore(q.startedOn()))throw new Violation("invalid_field",List.of("nextDueOn"));
  String number=optional(q.programmeNumber(),"programmeNumber",80),note=optional(q.note(),"note",1000);
  return db.command(a,cmd,"FOLLOWUP_ENROL",q,()->{
   if(!db.rows("SELECT id FROM "+E+" WHERE patient_ref=? AND programme=? AND status='ACTIVE'",q.patientRef(),q.programme()).isEmpty())throw new Violation("duplicate_record");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+E+"(id,cell_id,facility_id,patient_ref,programme,started_on,programme_number,note,next_due_on,created_by,command_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),q.patientRef(),q.programme(),Date.valueOf(q.startedOn()),number,note,Date.valueOf(q.nextDueOn()),a.id(),cmd);
   db.audit(a,cmd,AGGREGATE,id,"CREATED",null,"ACTIVE",1,m());
   return new Reply(201,db.one("SELECT * FROM "+E+" WHERE id=?",id));
  });
 }
 /** A visit, or an attempt to reach a patient who did not come. Both give the day of the next visit. */
 public Reply entry(Actor a,UUID cmd,UUID id,Entry q){
  a.require(Perm.FOLLOWUP_COMMAND);
  oneOf(q.kind(),"kind","SEEN","CONTACT");past(q.entryOn(),"entryOn",today(a));
  if(!need(q.nextDueOn(),"nextDueOn").isAfter(q.entryOn()))throw new Violation("invalid_field",List.of("nextDueOn"));
  String note=optional(q.note(),"note",1000);
  if(note==null&&q.kind().equals("CONTACT"))throw new Violation("invalid_field",List.of("note"));
  return db.command(a,cmd,"FOLLOWUP_ENTRY|"+id,q,()->{
   var row=open(id,q.expectedVersion());long version=((Number)row.get("version")).longValue();
   if(q.entryOn().isBefore(LocalDate.parse((String)row.get("startedOn"))))throw new Violation("invalid_field",List.of("entryOn"));
   db.jdbc.update("INSERT INTO "+V+"(id,cell_id,facility_id,enrolment_id,kind,entry_on,next_due_on,note,recorded_by,command_id) VALUES(?,?,?,?,?,?,?,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),id,q.kind(),Date.valueOf(q.entryOn()),Date.valueOf(q.nextDueOn()),note,a.id(),cmd);
   db.jdbc.update("UPDATE "+E+" SET next_due_on=?,last_seen_on=CASE WHEN ?='SEEN' THEN GREATEST(last_seen_on,?::date) ELSE last_seen_on END,version=version+1 WHERE id=?",
    Date.valueOf(q.nextDueOn()),q.kind(),Date.valueOf(q.entryOn()),id);
   db.audit(a,cmd,AGGREGATE,id,"ENTRY_"+q.kind(),"ACTIVE","ACTIVE",version+1,m());
   return new Reply(200,db.one("SELECT * FROM "+E+" WHERE id=?",id));
  });
 }
 /** Ends a follow-up with its outcome and a reason. NOT_INFECTED is for exposed infants only. */
 public Reply end(Actor a,UUID cmd,UUID id,End q){
  a.require(Perm.FOLLOWUP_COMMAND);
  oneOf(q.outcome(),"outcome","COMPLETED","TRANSFERRED","LOST","DIED","NOT_INFECTED","ENTERED_IN_ERROR");String why=reason(q.reason());
  return db.command(a,cmd,"FOLLOWUP_END|"+id,q,()->{
   var row=open(id,q.expectedVersion());
   if(q.outcome().equals("NOT_INFECTED")&&!"HIV_EXPOSED_INFANT".equals(row.get("programme")))throw new Violation("invalid_field",List.of("outcome"));
   db.jdbc.update("UPDATE "+E+" SET status='ENDED',outcome=?,end_reason=?,ended_by=?,ended_at=clock_timestamp(),version=version+1 WHERE id=?",q.outcome(),why,a.id(),id);
   db.audit(a,cmd,AGGREGATE,id,"ENDED","ACTIVE","ENDED",((Number)row.get("version")).longValue()+1,m());
   return new Reply(200,db.one("SELECT * FROM "+E+" WHERE id=?",id));
  });
 }
 /** Locks an active enrolment and refuses a version that has moved on since the screen was opened. */
 private Map<String,Object> open(UUID id,Long expected){
  var row=db.one("SELECT * FROM "+E+" WHERE id=? FOR UPDATE",id);
  if(expected==null||expected!=((Number)row.get("version")).longValue())throw new Violation("stale_version");
  if(!"ACTIVE".equals(row.get("status")))throw new Violation("invalid_transition");
  return row;
 }
}
