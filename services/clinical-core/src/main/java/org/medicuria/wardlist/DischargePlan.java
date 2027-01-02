package org.medicuria.wardlist;

import java.sql.*;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;
import org.medicuria.safety.SafetyAudit;
import org.medicuria.security.TrustedAccessContext;

/**
 * M04 discharge plan lines (V822/R822): planned date, destination, medicines to take home, follow-up, results still awaited. The discharge
 * outcome itself (proposal, then another person confirms) stays in the encounter outcome commands. Append-only revisions; each one writes
 * clinical_outbox 'discharge.plan_recorded' in the same transaction. Idempotent by commandId. Recording needs nursing_task:perform or
 * medication:prescribe; reading also accepts nursing_task:read. The stay must hold a bed (checked by the caller).
 */
public final class DischargePlan {
 private DischargePlan(){}
 public static final int MAX_GOING_TO=120,MAX_MEDICINES=2000,MAX_FOLLOW_UP=1000,MAX_AWAITED=1000;
 public record Plan(UUID command,int expectedRevision,LocalDate plannedDate,String goingTo,String medicines,String followUp,String awaitedResults){}
 public record Outcome(boolean replayed,int revision){}

 private static boolean clean(String s,int max){return s!=null&&s.strip().length()<=max&&s.chars().noneMatch(ch->(ch<0x20&&ch!='\n')||ch==0x7f);}
 public static void checkRecord(TrustedAccessContext a,Plan p){
  if(!a.capabilities().contains(StayDetails.NURSE)&&!a.capabilities().contains(StayDetails.PRESCRIBER))throw new StayDetails.Refused("permission_denied");
  if(p==null||p.command()==null||p.expectedRevision()<0||!clean(p.goingTo(),MAX_GOING_TO)||!clean(p.medicines(),MAX_MEDICINES)
   ||!clean(p.followUp(),MAX_FOLLOW_UP)||!clean(p.awaitedResults(),MAX_AWAITED))throw new StayDetails.Refused("invalid_input");
 }
 private static PreparedStatement ps(Connection c,String sql,Object... b)throws SQLException{
  PreparedStatement s=c.prepareStatement(sql);s.setQueryTimeout(5);
  for(int i=0;i<b.length;i++){if(b[i] instanceof Instant t)s.setObject(i+1,OffsetDateTime.ofInstant(t,ZoneOffset.UTC));else s.setObject(i+1,b[i]);}
  return s;
 }

 /** The latest plan (or null) and its revision. */
 public static Map<String,Object> read(Connection c,TrustedAccessContext a,UUID encounter,UUID patient)throws SQLException{
  StayDetails.checkRead(a);
  Map<String,Object> res=new LinkedHashMap<>();res.put("encounterId",encounter.toString());res.put("patientId",patient.toString());res.put("revision",0);res.put("plan",null);
  try(PreparedStatement s=ps(c,"SELECT revision,planned_date,going_to,medicines,follow_up,awaited_results,recorded_by,recorded_at FROM adt_discharge_plan_lines WHERE tenant_id=? AND facility_id=? AND encounter_id=? AND patient_id=? ORDER BY revision DESC LIMIT 1",
    a.tenantId(),a.facilityId(),encounter,patient);ResultSet r=s.executeQuery()){
   if(r.next()){
    Map<String,Object> m=new LinkedHashMap<>();
    LocalDate d=r.getObject(2,LocalDate.class);
    m.put("plannedDate",d==null?null:d.toString());m.put("goingTo",r.getString(3));m.put("medicines",r.getString(4));m.put("followUp",r.getString(5));
    m.put("awaitedResults",r.getString(6));m.put("recordedBy",r.getString(7));m.put("recordedAt",r.getObject(8,OffsetDateTime.class).toInstant().toString());
    res.put("revision",r.getInt(1));res.put("plan",m);
   }
  }
  return res;
 }

 public static Outcome record(Connection c,TrustedAccessContext a,UUID encounter,UUID patient,Plan p,Instant now)throws SQLException{
  checkRecord(a,p);
  UUID t=a.tenantId(),f=a.facilityId();
  try(PreparedStatement s=ps(c,"SELECT pg_advisory_xact_lock(hashtextextended(?,0))","discharge-plan|"+t+"|"+f+"|"+encounter)){s.executeQuery().close();}
  String go=p.goingTo().strip(),med=p.medicines().strip(),fu=p.followUp().strip(),aw=p.awaitedResults().strip();
  try(PreparedStatement s=ps(c,"SELECT revision,encounter_id,planned_date,going_to,medicines,follow_up,awaited_results,recorded_by FROM adt_discharge_plan_lines WHERE tenant_id=? AND facility_id=? AND command_id=?",t,f,p.command());
      ResultSet r=s.executeQuery()){
   if(r.next()){
    boolean same=encounter.equals(r.getObject(2,UUID.class))&&Objects.equals(p.plannedDate(),r.getObject(3,LocalDate.class))&&go.equals(r.getString(4))&&med.equals(r.getString(5))
     &&fu.equals(r.getString(6))&&aw.equals(r.getString(7))&&a.actorId().equals(r.getObject(8,UUID.class));
    if(!same)throw new StayDetails.Refused("command_id_reused");
    return new Outcome(true,r.getInt(1));
   }
  }
  int latest=0;
  try(PreparedStatement s=ps(c,"SELECT COALESCE(max(revision),0) FROM adt_discharge_plan_lines WHERE tenant_id=? AND facility_id=? AND encounter_id=?",t,f,encounter);ResultSet r=s.executeQuery()){r.next();latest=r.getInt(1);}
  if(latest!=p.expectedRevision())throw new StayDetails.Refused("stale_revision");
  int rev=latest+1;
  try(PreparedStatement s=ps(c,"INSERT INTO adt_discharge_plan_lines(tenant_id,facility_id,encounter_id,revision,command_id,patient_id,planned_date,going_to,medicines,follow_up,awaited_results,recorded_by,recorded_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
    t,f,encounter,rev,p.command(),patient,p.plannedDate(),go,med,fu,aw,a.actorId(),now)){s.executeUpdate();}
  try(PreparedStatement s=ps(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,'discharge_plan',?,?,'discharge.plan_recorded',1,?,'{}'::jsonb)",
    t,f,UUID.randomUUID(),encounter,(long)rev,p.command())){s.executeUpdate();}
  // The command audit, in the transaction of the change: without its record the change is not saved.
  SafetyAudit.record(c,a,patient,"M04","discharge.plan_recorded",p.command(),"STAFF-JOB-RIGHT","OK",null);
  return new Outcome(false,rev);
 }
}
