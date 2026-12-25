package org.medicuria.triage;

import java.sql.*;
import java.time.Instant;
import java.time.ZoneId;
import java.util.*;
import org.medicuria.safety.SafetySql;
import org.medicuria.security.TrustedAccessContext;

/**
 * The emergency shift handover (V640 + R640; drawing 10-emergency.html "Shift handover"). Write (the outgoing person) and accept (somebody
 * else); each a new append-only row written with its consultation_audit row and its references-only outbox event in one transaction.
 * Idempotent by commandId: a replay answers the stored record, the same id with other content is refused (command_id_reused).
 * Connections are scoped to the actor's tenant and facility; capability and patient coverage are checked by ShiftHandoverHttpHandler.
 */
public final class ShiftHandovers {
 public static final String AGGREGATE="emergency_shift_handover";
 public static final String WRITTEN="emergency.handover.written",ACCEPTED="emergency.handover.accepted";
 public record Result(ShiftHandoverRecord.Stored stored,boolean replayed){}

 private final org.medicuria.persistence.TenantScopedPatientJdbc.Connections connections;
 public ShiftHandovers(org.medicuria.persistence.TenantScopedPatientJdbc.Connections connections){this.connections=Objects.requireNonNull(connections);}
 private interface Work<T>{T run(Connection c) throws SQLException;}
 private <T> T tx(Work<T> work){
  try(Connection c=connections.open()){
   try{T out=work.run(c);c.commit();return out;}
   catch(SQLException|RuntimeException e){try{c.rollback();}catch(SQLException ignored){/* the first failure is the one to report */}throw e;}
  }catch(SQLException e){throw new ConsultationJdbc.Refused(SafetySql.map(e));}
 }

 private static final String HEAD="SELECT h.handover_id,h.reference,h.message,h.written_by,h.written_at,a.accepted_by,a.accepted_at FROM emergency_shift_handovers h "
   +"LEFT JOIN emergency_shift_handover_accepts a ON a.tenant_id=h.tenant_id AND a.facility_id=h.facility_id AND a.handover_id=h.handover_id ";
 private static ShiftHandoverRecord.Stored stored(Connection c,ResultSet r) throws SQLException {
  UUID id=r.getObject(1,UUID.class);Timestamp acc=r.getTimestamp(7);
  return new ShiftHandoverRecord.Stored(id,r.getString(2),r.getString(3),r.getObject(4,UUID.class),r.getTimestamp(5).toInstant(),
   r.getObject(6,UUID.class),acc==null?null:acc.toInstant(),List.of());
 }
 private static ShiftHandoverRecord.Stored withPatients(Connection c,ShiftHandoverRecord.Stored s) throws SQLException {
  var p=SafetySql.query(c,"SELECT case_id,patient_id FROM emergency_shift_handover_patients WHERE handover_id=? ORDER BY position",
   r->new ShiftHandoverRecord.HandedPatient(r.getObject(1,UUID.class),r.getObject(2,UUID.class)),s.handoverId());
  return new ShiftHandoverRecord.Stored(s.handoverId(),s.reference(),s.message(),s.writtenBy(),s.writtenAt(),s.acceptedBy(),s.acceptedAt(),List.copyOf(p));
 }
 private static Optional<ShiftHandoverRecord.Stored> one(Connection c,UUID id) throws SQLException {
  var h=SafetySql.query(c,HEAD+"WHERE h.handover_id=?",r->stored(c,r),id);
  return h.isEmpty()?Optional.empty():Optional.of(withPatients(c,h.get(0)));
 }

 public Optional<ShiftHandoverRecord.Stored> read(UUID id){return tx(c->one(c,id));}

 /** Handovers waiting for acceptance, and those written since {@code since} (the hospital's midnight), newest first. */
 public List<ShiftHandoverRecord.Stored> list(Instant since){
  return tx(c->{
   var heads=SafetySql.query(c,HEAD+"WHERE a.handover_id IS NULL OR h.written_at>=? ORDER BY h.written_at DESC LIMIT 200",r->stored(c,r),since);
   var out=new ArrayList<ShiftHandoverRecord.Stored>();
   for(var s:heads)out.add(withPatients(c,s));
   return out;
  });
 }

 private static void outbox(Connection c,TrustedAccessContext a,UUID id,long revision,String type) throws SQLException {
  // References only: no message text, no patient.
  SafetySql.exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,?,?,1,?,?::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),AGGREGATE,id,revision,type,id,"{\"handoverId\":\""+id+"\"}");
 }

 /** Whether emergency steps are recorded for this case of this patient: in treatment, in observation or leaving (the rule of EmergencyCaseEvents). */
 public boolean known(UUID caseId,UUID patientId){
  return tx(c->SafetySql.one(c,"SELECT 1 FROM emergency_case_events WHERE case_id=? AND patient_id=? LIMIT 1",r->1,caseId,patientId).isPresent());
 }

 /** Write: the patients were checked by the caller (covered, emergency case of that patient). */
 public Result write(TrustedAccessContext a,UUID command,String rawMessage,List<ShiftHandoverRecord.HandedPatient> patients,ZoneId zone,Instant now){
  if(command==null||patients==null)throw new IllegalArgumentException("write");
  String message=ShiftHandoverRecord.message(rawMessage);
  String digest=ShiftHandoverRecord.digest(message,patients);
  return tx(c->{
   var prior=SafetySql.one(c,"SELECT handover_id,content_digest,written_by FROM emergency_shift_handovers WHERE command_id=?",
    r->new Object[]{r.getObject(1,UUID.class),r.getString(2),r.getObject(3,UUID.class)},command);
   if(prior.isPresent()){
    Object[] p=prior.get();
    if(!digest.equals(p[1])||!a.actorId().equals(p[2]))throw new ConsultationJdbc.Refused("command_id_reused");
    return new Result(one(c,(UUID)p[0]).orElseThrow(),true);
   }
   UUID id=UUID.randomUUID();
   SafetySql.exec(c,"INSERT INTO emergency_shift_handovers (tenant_id,facility_id,handover_id,command_id,reference,message,content_digest,written_by,written_at) VALUES (?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,ShiftHandoverRecord.reference(id,now,zone),message,digest,a.actorId(),Timestamp.from(now));
   int pos=0;
   for(var p:patients)SafetySql.exec(c,"INSERT INTO emergency_shift_handover_patients (tenant_id,facility_id,handover_id,case_id,patient_id,position) VALUES (?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,p.caseId(),p.patientId(),++pos);
   ConsultationJdbc.audit(c,a,id,null,"emergency.handover.written",null,now);
   outbox(c,a,id,1,WRITTEN);
   return new Result(one(c,id).orElseThrow(),false);
  });
 }

 /** Accept: by somebody other than the writer (the V640 CHECK enforces it too), once. */
 public Result accept(TrustedAccessContext a,UUID command,UUID handoverId,Instant now){
  if(command==null||handoverId==null)throw new IllegalArgumentException("accept");
  return tx(c->{
   var prior=SafetySql.one(c,"SELECT handover_id,accepted_by FROM emergency_shift_handover_accepts WHERE command_id=?",
    r->new UUID[]{r.getObject(1,UUID.class),r.getObject(2,UUID.class)},command);
   if(prior.isPresent()){
    if(!handoverId.equals(prior.get()[0])||!a.actorId().equals(prior.get()[1]))throw new ConsultationJdbc.Refused("command_id_reused");
    return new Result(one(c,handoverId).orElseThrow(),true);
   }
   SafetySql.one(c,"SELECT pg_advisory_xact_lock(hashtextextended(?::text,0))::text",r->1,"handover|"+a.tenantId()+"|"+a.facilityId()+"|"+handoverId);
   var h=one(c,handoverId).orElseThrow(()->new ConsultationJdbc.Refused("not_found"));
   if(h.acceptedBy()!=null)throw new ConsultationJdbc.Refused("already_accepted");
   if(h.writtenBy().equals(a.actorId()))throw new ConsultationJdbc.Refused("own_handover");
   SafetySql.exec(c,"INSERT INTO emergency_shift_handover_accepts (tenant_id,facility_id,handover_id,command_id,written_by,accepted_by,accepted_at) VALUES (?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),handoverId,command,h.writtenBy(),a.actorId(),Timestamp.from(now.isBefore(h.writtenAt())?h.writtenAt():now));
   ConsultationJdbc.audit(c,a,handoverId,null,"emergency.handover.accepted",null,now);
   outbox(c,a,handoverId,2,ACCEPTED);
   return new Result(one(c,handoverId).orElseThrow(),false);
  });
 }
}
