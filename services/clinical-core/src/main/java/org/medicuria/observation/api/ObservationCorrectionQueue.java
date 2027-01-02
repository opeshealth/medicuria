package org.medicuria.observation.api;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.*;
import org.medicuria.observation.ObservationPorts.SourceUnavailableException;
import org.medicuria.safety.SafetyJson;
import org.medicuria.safety.SafetySql;
import org.medicuria.security.TrustedAccessContext;

/**
 * M06 facility-wide worklist of observation corrections waiting for a second person (drawing 21, Observation correction; V962).
 * The correction lives in the patient's longitudinal record: observation.capture_correction adds a PENDING observation that replaces the
 * prior one (the original is never edited); observation.verify_correction or observation.reject by a different person decides it. The
 * gateway calls {@link #project} inside the transaction that records the command (never on a replay), so the worklist and the record commit
 * together, with an outbox event. The list is read-only and limited to the caller's facility and care scope.
 */
public final class ObservationCorrectionQueue {
 private ObservationCorrectionQueue(){}
 public record Row(UUID correctionId,UUID priorId,UUID patientId,UUID encounterId,String code,String unit,String correctedValue,Instant measuredAt,
  String status,UUID recordedBy,Instant recordedAt){}

 /** Writes the worklist row for a correction command; other operations are ignored. Runs in the command's own transaction. */
 public static void project(Connection c,UUID tenant,UUID facility,UUID patient,UUID encounter,UUID actor,UUID command,String operation,
   Map<String,String> in,Instant now){
  if(c==null||in==null)return;
  try{
   switch(operation){
    case "observation.capture_correction" -> {
     SafetySql.one(c,"SELECT set_config('app.actor_id',?,true)",r->1,actor.toString());
     UUID id=UUID.fromString(in.get("observationId")),prior=UUID.fromString(in.get("priorId"));
     Instant measured=null;try{measured=in.get("measuredAt")==null?null:Instant.parse(in.get("measuredAt"));}catch(RuntimeException e){measured=null;}
     SafetySql.exec(c,"INSERT INTO observation_correction_queue(tenant_id,facility_id,correction_id,prior_id,patient_id,encounter_id,command_id,observation_code,unit,"+
      "corrected_value,measured_at,status,recorded_by,recorded_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,'PENDING',?,?) ON CONFLICT (tenant_id,facility_id,command_id) DO NOTHING",
      tenant,facility,id,prior,patient,encounter,command,in.get("code"),blankToNull(in.get("unit")),in.get("value"),measured==null?null:java.sql.Timestamp.from(measured),
      actor,java.sql.Timestamp.from(now));
     outbox(c,tenant,facility,id,1,"observation.correction.recorded",command,patient);
    }
    case "observation.verify_correction","observation.reject" -> {
     UUID id=UUID.fromString(in.get("observationId"));
     SafetySql.one(c,"SELECT set_config('app.actor_id',?,true)",r->1,actor.toString());
     boolean verify=operation.equals("observation.verify_correction");
     int n=SafetySql.exec(c,"UPDATE observation_correction_queue SET status=?,decided_by=?,decided_at=?,decision_reason=? WHERE tenant_id=? AND facility_id=? "+
      "AND correction_id=? AND status='PENDING'",verify?"VERIFIED":"REJECTED",actor,java.sql.Timestamp.from(now),verify?null:in.get("reason"),tenant,facility,id);
     if(n==1)outbox(c,tenant,facility,id,2,"observation.correction.decided",command,patient);
    }
    default -> {}
   }
  }catch(SQLException e){throw new SourceUnavailableException("observation correction queue");}
 }
 private static String blankToNull(String s){return s==null||s.isBlank()?null:s;}
 private static void outbox(Connection c,UUID tenant,UUID facility,UUID id,long revision,String type,UUID command,UUID patient)throws SQLException{
  // Opaque ids only: no code, value or reason.
  SafetySql.exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,?,?,1,?,?::jsonb)",
   tenant,facility,UUID.randomUUID(),"observation_correction",id,revision,type,command,
   SafetyJson.render(Map.of("correctionId",id.toString(),"patientId",patient.toString())));
 }

 /** Corrections waiting for a second person in the caller's facility (observation.read; the caller's care scope unless observation.facility). */
 public static List<Row> pending(Connection c,TrustedAccessContext a,int limit)throws SQLException{
  if(!a.capabilities().contains("observation.read"))throw new SecurityException("permission_denied");
  if(limit<1||limit>200)throw new IllegalArgumentException("limit");
  boolean facilityWide=a.capabilities().contains("observation.facility");
  return SafetySql.query(c,"SELECT correction_id,prior_id,patient_id,encounter_id,observation_code,unit,corrected_value,measured_at,status,recorded_by,recorded_at "+
   "FROM observation_correction_queue WHERE tenant_id=? AND facility_id=? AND status='PENDING' AND (? OR "+org.medicuria.registration.api.PatientScopeSql.permitted("observation_correction_queue.patient_id",a.permittedPatientIds())+") ORDER BY recorded_at,correction_id LIMIT ?",
   r->new Row(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getObject(4,UUID.class),r.getString(5),r.getString(6),r.getString(7),
    r.getTimestamp(8)==null?null:r.getTimestamp(8).toInstant(),r.getString(9),r.getObject(10,UUID.class),r.getTimestamp(11).toInstant()),
   a.tenantId(),a.facilityId(),facilityWide,org.medicuria.registration.api.PatientScopeSql.listed(c,a.permittedPatientIds()),limit);
 }
}
