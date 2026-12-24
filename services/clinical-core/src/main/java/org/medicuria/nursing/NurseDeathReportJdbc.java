package org.medicuria.nursing;

import java.sql.*;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.security.TrustedAccessContext;

/**
 * V602: a nurse reports a death to the doctor (drawn Inpatients "Report a death to the doctor"). Only a doctor confirms a
 * death (V518); this keeps the nurse's observations, append-only, and in the same transaction writes the hash-chained
 * audit row and the outbox event nursing_death.reported (PHI-free: report and patient ids). V1165: the same transaction
 * adds the report to the doctor ({@link NurseDoctorReportJdbc}, kind DEATH), which the relay hands to M37: that is the
 * call to the doctor on duty. Idempotent by command id.
 */
public final class NurseDeathReportJdbc {
 public record Report(UUID patient,Instant foundAt,String observations,String colleaguePresent){}
 public record Result(UUID reportId,boolean replayed){}
 private final org.medicuria.persistence.TenantScopedPatientJdbc.Connections connections;private final String authRef;
 public NurseDeathReportJdbc(org.medicuria.persistence.TenantScopedPatientJdbc.Connections connections,String authorizationRef){
  this.connections=Objects.requireNonNull(connections);this.authRef=NursingDb.authRef(authorizationRef);
 }
 static void validate(Report in,Instant now){
  if(in==null||in.patient()==null||in.foundAt()==null)throw new Refused("invalid_report");
  if(in.foundAt().isAfter(now.plus(Duration.ofMinutes(5))))throw new Refused("invalid_report");
  if(in.observations()==null||in.observations().isBlank()||in.observations().length()>2000)throw new Refused("invalid_report");
  if(in.colleaguePresent()==null||in.colleaguePresent().strip().length()<2||in.colleaguePresent().length()>160)throw new Refused("invalid_report");
 }
 /** Saves what the nurse found and calls the doctor on duty, in one transaction. Needs nursing_task:perform. It does not record the death: a doctor does that. */
 public Result report(TrustedAccessContext a,UUID command,Report in,Instant now){
  NursingDb.need(a,"nursing_task:perform");
  validate(in,now);
  String obs=in.observations().strip(),col=in.colleaguePresent().strip();
  Instant found=in.foundAt().truncatedTo(java.time.temporal.ChronoUnit.MICROS);
  return NursingDb.tx(connections::open,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT report_id,patient_id,found_at,observations,colleague_present FROM nurse_death_reports WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(!in.patient().equals(r.getObject(2,UUID.class))||!found.equals(NursingDb.ts(r,3))||!obs.equals(r.getString(4))||!col.equals(r.getString(5)))throw new Refused("command_id_reused");
     return new Result(r.getObject(1,UUID.class),true);
    }}
   }
   NursingDb.checkPatient(c,a,in.patient());
   UUID id=UUID.randomUUID();
   NursingDb.exec(c,"INSERT INTO nurse_death_reports (tenant_id,facility_id,report_id,command_id,patient_id,found_at,observations,colleague_present,reported_by,reported_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,in.patient(),found,obs,col,a.actorId(),now,authRef);
   NursingDb.outbox(c,a,"nurse_death_report",id,1,"nursing_death.reported",command,authRef,
    "\"reportId\":"+NursingJson.quote(id.toString())+",\"patientId\":"+NursingJson.quote(in.patient().toString()));
   // the call to the doctor on duty; the doctor reads what was seen and who was there, and only the doctor confirms the death
   NurseDoctorReportJdbc.raise(c,a,authRef,command,new NurseDoctorReportJdbc.New("DEATH",in.patient(),null,id,null,null,null,col,obs,a.actorId(),found),now);
   return new Result(id,false);
  });
 }
}
