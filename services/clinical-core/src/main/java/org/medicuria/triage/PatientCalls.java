package org.medicuria.triage;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.safety.SafetySql;
import org.medicuria.security.TrustedAccessContext;

/**
 * Calls to patients (V800 + R800; 2-doctor.html result review "Call the patient back"). Each call attempt is one append-only row written with
 * its consultation_audit row and a references-only outbox event (patient.call.recorded) in one transaction. Idempotent by commandId: a
 * replay by the same person with the same content answers the stored call; the same id with other content is refused (command_id_reused).
 * Connections are scoped to the actor's tenant and facility; capability and patient coverage are checked by PatientCallHttpHandler.
 */
public final class PatientCalls {
 public static final String AGGREGATE="patient_contact_call",EVENT="patient.call.recorded";
 public static final Set<String> OUTCOMES=Set.of("REACHED","NO_ANSWER","MESSAGE_LEFT","WRONG_NUMBER");
 private static final Pattern NUMBER=Pattern.compile("^[+0-9][0-9 ().-]{4,39}$");
 public record Call(UUID callId,UUID patientId,String outcome,String message,String regarding,String numberDialled,UUID calledBy,Instant calledAt){}
 public record Result(Call call,boolean replayed){}

 private final org.medicuria.persistence.TenantScopedPatientJdbc.Connections connections;
 public PatientCalls(org.medicuria.persistence.TenantScopedPatientJdbc.Connections connections){this.connections=Objects.requireNonNull(connections);}
 private interface Work<T>{T run(Connection c) throws SQLException;}
 private <T> T tx(Work<T> work){
  try(Connection c=connections.open()){
   try{T out=work.run(c);c.commit();return out;}
   catch(SQLException|RuntimeException e){try{c.rollback();}catch(SQLException ignored){/* the first failure is the one to report */}throw e;}
  }catch(SQLException e){throw new ConsultationJdbc.Refused(SafetySql.map(e));}
 }

 /** Trimmed text, null when empty; refuses control characters and more than {@code max} characters. */
 static String text(String raw,int max){
  if(raw==null)return null;
  String v=raw.strip();
  if(v.isEmpty())return null;
  if(v.length()>max||v.chars().anyMatch(ch->ch<0x20||ch==0x7f))throw new IllegalArgumentException("text");
  return v;
 }
 static String number(String raw){
  String v=text(raw,40);
  if(v!=null&&!NUMBER.matcher(v).matches())throw new IllegalArgumentException("numberDialled");
  return v;
 }
 static String outcome(String raw){
  if(raw==null||!OUTCOMES.contains(raw))throw new IllegalArgumentException("outcome");
  return raw;
 }
 static String digest(UUID patient,String outcome,String message,String regarding,String number){
  return TriageAudit.hash("patient-call-v1|"+patient+"|"+outcome+"|"+len(message)+"|"+len(regarding)+"|"+len(number));
 }
 private static String len(String s){return s==null?"":s.length()+":"+s;}

 private static final String COLS="SELECT call_id,patient_id,outcome,message,regarding,number_dialled,called_by,called_at FROM consultation_patient_calls ";
 private static Call call(ResultSet r) throws SQLException {
  return new Call(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getString(3),r.getString(4),r.getString(5),r.getString(6),r.getObject(7,UUID.class),r.getTimestamp(8).toInstant());
 }

 /** Records one call. The patient was checked by the caller (covered); a REACHED call needs what was said. */
 public Result record(TrustedAccessContext a,UUID command,UUID patient,String rawOutcome,String rawMessage,String rawRegarding,String rawNumber,Instant now){
  if(command==null||patient==null||now==null)throw new IllegalArgumentException("record");
  String outcome=outcome(rawOutcome),message=text(rawMessage,1000),regarding=text(rawRegarding,200),number=number(rawNumber);
  if("REACHED".equals(outcome)&&message==null)throw new IllegalArgumentException("message");
  String digest=digest(patient,outcome,message,regarding,number);
  return tx(c->{
   var prior=SafetySql.one(c,"SELECT call_id,content_digest,called_by FROM consultation_patient_calls WHERE command_id=?",
    r->new Object[]{r.getObject(1,UUID.class),r.getString(2),r.getObject(3,UUID.class)},command);
   if(prior.isPresent()){
    Object[] p=prior.get();
    if(!digest.equals(p[1])||!a.actorId().equals(p[2]))throw new ConsultationJdbc.Refused("command_id_reused");
    return new Result(SafetySql.one(c,COLS+"WHERE call_id=?",PatientCalls::call,(UUID)p[0]).orElseThrow(),true);
   }
   UUID id=UUID.randomUUID();
   SafetySql.exec(c,"INSERT INTO consultation_patient_calls (tenant_id,facility_id,call_id,command_id,patient_id,outcome,message,regarding,number_dialled,content_digest,called_by,called_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,patient,outcome,message,regarding,number,digest,a.actorId(),Timestamp.from(now));
   ConsultationJdbc.audit(c,a,id,patient,"patient.call.recorded",outcome,now);
   // References only: no message, no number.
   SafetySql.exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,1,?,1,?,?::jsonb)",
    a.tenantId(),a.facilityId(),UUID.randomUUID(),AGGREGATE,id,EVENT,command,"{\"callId\":\""+id+"\",\"patientId\":\""+patient+"\",\"outcome\":\""+outcome+"\"}");
   return new Result(new Call(id,patient,outcome,message,regarding,number,a.actorId(),now),false);
  });
 }

 /** The calls recorded for one patient, newest first (at most 50). */
 public List<Call> history(UUID patient){
  return tx(c->SafetySql.query(c,COLS+"WHERE patient_id=? ORDER BY called_at DESC,call_id LIMIT 50",PatientCalls::call,patient));
 }
}
