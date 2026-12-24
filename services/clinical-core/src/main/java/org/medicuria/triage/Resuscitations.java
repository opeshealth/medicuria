package org.medicuria.triage;

import java.sql.*;
import java.time.Instant;
import java.time.ZoneId;
import java.util.*;
import org.medicuria.safety.SafetySql;
import org.medicuria.security.TrustedAccessContext;

/**
 * The emergency resuscitation record (V531 + R531; drawing 10-emergency.html). Start (team leader), timed entries, end (result); each a new
 * append-only row of emergency_resuscitation_events, written with its consultation_audit row and its references-only outbox event in one
 * transaction. Idempotent by commandId: a replay answers the stored record, the same id with other content is refused (command_id_reused).
 * The connections are scoped to the actor's tenant and facility; capability and patient coverage are checked by ResuscitationHttpHandler.
 */
public final class Resuscitations {
 public static final String AGGREGATE="emergency_resuscitation";
 public static final String STARTED="emergency.resuscitation.started",ENTRY="emergency.resuscitation.entry_added",ENDED="emergency.resuscitation.ended";
 public record Result(Map<String,Object> record,boolean replayed){}
 /** One row of the department list: the case, its patient and the episode. */
 public record Listed(UUID caseId,UUID patientId,Map<String,Object> record){}

 private final org.medicuria.persistence.TenantScopedPatientJdbc.Connections connections;
 public Resuscitations(org.medicuria.persistence.TenantScopedPatientJdbc.Connections connections){this.connections=Objects.requireNonNull(connections);}
 private interface Work<T>{T run(Connection c) throws SQLException;}
 private <T> T tx(Work<T> work){
  try(Connection c=connections.open()){
   try{T out=work.run(c);c.commit();return out;}
   catch(SQLException|RuntimeException e){try{c.rollback();}catch(SQLException ignored){/* the first failure is the one to report */}throw e;}
  }catch(SQLException e){throw new ConsultationJdbc.Refused(SafetySql.map(e));}
 }

 private static final String EVENT="SELECT event_id,episode_id,seq,kind,leader_staff_id,note,result,recorded_by,recorded_at FROM emergency_resuscitation_events ";
 private static ResuscitationRecord.Event event(ResultSet r) throws SQLException {
  return new ResuscitationRecord.Event(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getLong(3),r.getString(4),r.getObject(5,UUID.class),r.getString(6),r.getString(7),
   r.getObject(8,UUID.class),r.getTimestamp(9).toInstant());
 }
 private static List<ResuscitationRecord.Event> events(Connection c,UUID caseId) throws SQLException {
  return SafetySql.query(c,EVENT+"WHERE case_id=? ORDER BY seq",Resuscitations::event,caseId);
 }
 private static Optional<UUID> patientOf(Connection c,UUID caseId) throws SQLException {
  return SafetySql.one(c,"SELECT patient_id FROM emergency_resuscitation_events WHERE case_id=? ORDER BY seq LIMIT 1",r->r.getObject(1,UUID.class),caseId);
 }

 /** The patient a case's record belongs to, or empty when the case has no record. */
 public Optional<UUID> patient(UUID caseId){return tx(c->patientOf(c,caseId));}
 /** The record of a case (running or last episode), or null when the case never had one. */
 public Map<String,Object> read(UUID caseId){
  return tx(c->{var p=patientOf(c,caseId);return p.isEmpty()?null:ResuscitationRecord.view(caseId,p.get(),events(c,caseId));});
 }

 /** Running episodes and those that started or ended since {@code since} (the hospital's midnight), most recent first. */
 public List<Listed> list(Instant since){
  return tx(c->{
   var cases=SafetySql.query(c,"SELECT case_id,patient_id FROM emergency_resuscitation_events e WHERE kind='START' AND (recorded_at>=? OR NOT EXISTS "
     +"(SELECT 1 FROM emergency_resuscitation_events x WHERE x.tenant_id=e.tenant_id AND x.facility_id=e.facility_id AND x.case_id=e.case_id AND x.episode_id=e.episode_id AND x.kind='END') "
     +"OR EXISTS (SELECT 1 FROM emergency_resuscitation_events x WHERE x.tenant_id=e.tenant_id AND x.facility_id=e.facility_id AND x.case_id=e.case_id AND x.episode_id=e.episode_id AND x.kind='END' AND x.recorded_at>=?)) "
     +"GROUP BY case_id,patient_id ORDER BY max(recorded_at) DESC LIMIT 200",
    r->new UUID[]{r.getObject(1,UUID.class),r.getObject(2,UUID.class)},since,since);
   List<Listed> out=new ArrayList<>();
   for(UUID[] k:cases)out.add(new Listed(k[0],k[1],ResuscitationRecord.view(k[0],k[1],events(c,k[0]))));
   return out;
  });
 }

 private static void lock(Connection c,TrustedAccessContext a,UUID caseId) throws SQLException {
  SafetySql.one(c,"SELECT pg_advisory_xact_lock(hashtextextended(?::text,0))::text",r->1,"resuscitation|"+a.tenantId()+"|"+a.facilityId()+"|"+caseId);
 }
 /** A replayed command: the stored record when the content matches, refused when the id was used for something else. */
 private static Optional<Result> replay(Connection c,UUID command,UUID caseId,String digest) throws SQLException {
  var prior=SafetySql.one(c,"SELECT case_id,content_digest,patient_id FROM emergency_resuscitation_events WHERE command_id=?",
   r->new Object[]{r.getObject(1,UUID.class),r.getString(2),r.getObject(3,UUID.class)},command);
  if(prior.isEmpty())return Optional.empty();
  Object[] p=prior.get();
  if(!caseId.equals(p[0])||!digest.equals(p[1]))throw new ConsultationJdbc.Refused("command_id_reused");
  return Optional.of(new Result(ResuscitationRecord.view(caseId,(UUID)p[2],events(c,caseId)),true));
 }
 private static void outbox(Connection c,TrustedAccessContext a,UUID aggregate,long seq,String type,UUID correlation,String extra) throws SQLException {
  // References and machine codes only: no name, no note text.
  String payload="{\"caseId\":\""+correlation+"\",\"seq\":"+seq+(extra==null?"":","+extra)+"}";
  SafetySql.exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,?,?,1,?,?::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),AGGREGATE,aggregate,seq,type,correlation,payload);
 }
 private static void insert(Connection c,TrustedAccessContext a,UUID id,UUID command,UUID caseId,UUID patient,UUID episode,long seq,String kind,UUID leader,String note,String result,String digest,Instant now) throws SQLException {
  SafetySql.exec(c,"INSERT INTO emergency_resuscitation_events (tenant_id,facility_id,event_id,command_id,case_id,patient_id,episode_id,seq,kind,leader_staff_id,note,result,content_digest,recorded_by,recorded_at) "
    +"VALUES (?,?,?,?,?,?,?,?,?,?::uuid,?,?,?,?,?)",
   a.tenantId(),a.facilityId(),id,command,caseId,patient,episode,seq,kind,leader==null?null:leader.toString(),note,result,digest,a.actorId(),now);
 }

 /** Start: the case must be an open triage case of this patient (checked by the caller) and have no running episode. */
 public Result start(TrustedAccessContext a,UUID command,UUID caseId,UUID patient,UUID leader,Instant now){
  if(command==null||caseId==null||patient==null||leader==null)throw new IllegalArgumentException("start");
  String digest=ResuscitationRecord.digest(caseId,"START",patient+"|"+leader);
  return tx(c->{
   var again=replay(c,command,caseId,digest);if(again.isPresent())return again.get();
   lock(c,a,caseId);
   var events=events(c,caseId);
   if(ResuscitationRecord.running(events)!=null)throw new ConsultationJdbc.Refused("already_running");
   if(!events.isEmpty()&&!patient.equals(patientOf(c,caseId).orElse(patient)))throw new ConsultationJdbc.Refused("not_found");
   UUID id=UUID.randomUUID();long seq=events.size()+1L;
   insert(c,a,id,command,caseId,patient,id,seq,"START",leader,null,null,digest,now);
   ConsultationJdbc.audit(c,a,caseId,patient,"emergency.resuscitation.started",null,now);
   outbox(c,a,id,seq,STARTED,caseId,null);
   return new Result(ResuscitationRecord.view(caseId,patient,events(c,caseId)),false);
  });
 }

 /** A timed entry, or the end, of the running episode. */
 public Result add(TrustedAccessContext a,UUID command,UUID caseId,String kind,String note,Instant now){
  if(command==null||caseId==null)throw new IllegalArgumentException("entry");
  String k=ResuscitationRecord.entryKind(kind),text=ResuscitationRecord.note(note);
  return append(a,command,caseId,k,text,null,now);
 }
 public Result end(TrustedAccessContext a,UUID command,UUID caseId,String result,Instant now){
  if(command==null||caseId==null)throw new IllegalArgumentException("end");
  return append(a,command,caseId,"END",null,ResuscitationRecord.result(result),now);
 }
 /**
  * Adds an entry or the end to the running record, with its audit and outbox rows.
  * Refused when nothing is running. The case is locked, so numbers run without a gap.
  */
 private Result append(TrustedAccessContext a,UUID command,UUID caseId,String kind,String note,String result,Instant now){
  String digest=ResuscitationRecord.digest(caseId,kind,note!=null?note:result);
  return tx(c->{
   var again=replay(c,command,caseId,digest);if(again.isPresent())return again.get();
   lock(c,a,caseId);
   var events=events(c,caseId);
   var open=ResuscitationRecord.running(events);
   if(open==null)throw new ConsultationJdbc.Refused("not_running");
   UUID patient=patientOf(c,caseId).orElseThrow(()->new ConsultationJdbc.Refused("not_found"));
   UUID id=UUID.randomUUID();long seq=events.size()+1L;
   insert(c,a,id,command,caseId,patient,open.episodeId(),seq,kind,null,note,result,digest,now);
   boolean end="END".equals(kind);
   ConsultationJdbc.audit(c,a,caseId,patient,end?"emergency.resuscitation.ended":"emergency.resuscitation.entry_added",end?result:kind,now);
   outbox(c,a,open.episodeId(),seq,end?ENDED:ENTRY,caseId,"\"kind\":\""+kind+"\""+(end?",\"result\":\""+result+"\"":""));
   return new Result(ResuscitationRecord.view(caseId,patient,events(c,caseId)),false);
  });
 }

 /** The hospital's midnight today, in its own time zone. */
 public static Instant midnight(Instant now,ZoneId zone){return now.atZone(zone).toLocalDate().atStartOfDay(zone).toInstant();}
}
