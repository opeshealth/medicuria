package org.medicuria.nursing;

import java.sql.*;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.*;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.security.TrustedAccessContext;

/**
 * M10 facility settings {@code m10.doctorReport.receiver}, {@code m10.doctorReport.doseNotGiven} and {@code m10.doctorReport.lateLimit}
 * (V1166/R1166): who receives what a nurse reports to the doctor, and which doses not given are reported. Same pattern as
 * {@link NursingTaskReopenSettings}: append-only versions with author, time and reason; without a row the drawn defaults apply.
 * Which role is "the doctor on duty" is the existing M37 setting m37.doctorOnDutyRole.
 * V1202 adds three display settings of the nurse's screens to the same versions: m10.nurseScreens.homeExtras, .dayChooser and
 * .rowExtras. All three default to off, as in the drawing; they only show or hide extra buttons, never a safety check.
 */
public final class NurseDoctorReportSettings {
 public static final List<String> RECEIVERS=List.of("ON_DUTY","PRESCRIBER_FOR_MEDICINES"),DOSES=List.of("ALL","HELD_ONLY","OFF");
 public static final String CHANGE="clinical:workflow_rules",AGGREGATE="nurse_doctor_report_settings",EVENT="nursing_report.settings_changed";
 /** Install defaults, as drawn: the doctor on duty is called, and told of every dose not given. lateLimit is in hours. */
 static final Values DEFAULTS=new Values("ON_DUTY","ALL",24,0L,false,false,false);
 static final int LATE_MIN=1,LATE_MAX=168;
 /** homeExtras, dayChooser and rowExtras: the V1202 screen extras (false = as drawn). */
 public record Values(String receiver,String doseNotGiven,int lateLimit,long version,boolean homeExtras,boolean dayChooser,boolean rowExtras){}
 /** The three screen extras of one change; null on the change = keep the values in force (older callers send none). */
 public record Extras(Boolean homeExtras,Boolean dayChooser,Boolean rowExtras){}
 public record Outcome(boolean replayed,long version){}
 private final NursingDb.Open connections;private final String authRef;
 public NurseDoctorReportSettings(NursingDb.Open connections,String authorizationRef){this.connections=Objects.requireNonNull(connections);this.authRef=NursingDb.authRef(authorizationRef);}

 /** The values in force, inside the caller's transaction. */
 static Values inForce(Connection c,TrustedAccessContext a)throws SQLException{
  try(PreparedStatement s=c.prepareStatement("SELECT receiver,dose_not_given,late_limit,version,home_extras,day_chooser,row_extras FROM nurse_doctor_report_settings WHERE tenant_id=? AND facility_id=? ORDER BY version DESC LIMIT 1")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
   try(ResultSet r=s.executeQuery()){return r.next()?new Values(r.getString(1),r.getString(2),r.getInt(3),r.getLong(4),r.getBoolean(5),r.getBoolean(6),r.getBoolean(7)):DEFAULTS;}
  }
 }
 /** Readable by anyone who works with nursing tasks or doses, or administers the rules. */
 public Map<String,Object> settings(TrustedAccessContext a){
  var caps=a.capabilities();
  if(!caps.contains("nursing_task:read")&&!caps.contains("nursing_task:perform")&&!caps.contains("medication:administer")&&!caps.contains(CHANGE))throw new Refused("permission_denied");
  return NursingDb.inTx(connections,c->{
   Values v=inForce(c,a);
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("receiver",v.receiver());m.put("doseNotGiven",v.doseNotGiven());m.put("lateLimit",(long)v.lateLimit());m.put("version",v.version());
   m.put("homeExtras",v.homeExtras());m.put("dayChooser",v.dayChooser());m.put("rowExtras",v.rowExtras());
   m.put("changedAt",null);m.put("changedBy",null);m.put("reasonCode",null);
   try(PreparedStatement s=c.prepareStatement("SELECT changed_at,changed_by,reason_code FROM nurse_doctor_report_settings WHERE tenant_id=? AND facility_id=? AND version=?")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setLong(3,v.version());
    try(ResultSet r=s.executeQuery()){if(r.next()){
     m.put("changedAt",r.getObject(1,OffsetDateTime.class).toInstant().toString());m.put("changedBy",r.getObject(2,UUID.class).toString());m.put("reasonCode",r.getString(3));
    }}
   }
   return m;
  });
 }
 /** A new version. Same command and values = replay; other values = command_id_reused; a version changed meanwhile = version_conflict. */
 public Outcome change(TrustedAccessContext a,UUID command,long seenVersion,String receiver,String doseNotGiven,long lateLimit,String reasonCode,Instant now){
  return change(a,command,seenVersion,receiver,doseNotGiven,lateLimit,new Extras(null,null,null),reasonCode,now);
 }
 /** The same, with the screen extras; an extra left null keeps the value in force. */
 public Outcome change(TrustedAccessContext a,UUID command,long seenVersion,String receiver,String doseNotGiven,long lateLimit,Extras extras,String reasonCode,Instant now){
  NursingDb.need(a,CHANGE);
  if(extras==null)throw new Refused("invalid_settings");
  if(command==null||receiver==null||!RECEIVERS.contains(receiver)||doseNotGiven==null||!DOSES.contains(doseNotGiven)||lateLimit<LATE_MIN||lateLimit>LATE_MAX)throw new Refused("invalid_settings");
  NursingDb.reason(reasonCode);
  return NursingDb.inTx(connections,c->{
   // one writer per facility at a time, so versions stay gap-free
   try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")){s.setQueryTimeout(5);s.setString(1,"doctor-report-settings|"+a.tenantId()+"|"+a.facilityId());s.executeQuery().close();}
   try(PreparedStatement s=c.prepareStatement("SELECT version,receiver,dose_not_given,late_limit,changed_by,reason_code,home_extras,day_chooser,row_extras FROM nurse_doctor_report_settings WHERE tenant_id=? AND facility_id=? AND command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(r.getLong(1)!=seenVersion+1||!receiver.equals(r.getString(2))||!doseNotGiven.equals(r.getString(3))||r.getInt(4)!=lateLimit||!a.actorId().equals(r.getObject(5,UUID.class))||!reasonCode.equals(r.getString(6))
      ||(extras.homeExtras()!=null&&extras.homeExtras()!=r.getBoolean(7))||(extras.dayChooser()!=null&&extras.dayChooser()!=r.getBoolean(8))||(extras.rowExtras()!=null&&extras.rowExtras()!=r.getBoolean(9)))throw new Refused("command_id_reused");
     return new Outcome(true,r.getLong(1));
    }}
   }
   Values current=inForce(c,a);
   if(current.version()!=seenVersion)throw new Refused("version_conflict");
   long version=seenVersion+1;
   // an extra the caller did not send keeps the value in force
   boolean home=extras.homeExtras()!=null?extras.homeExtras():current.homeExtras(),day=extras.dayChooser()!=null?extras.dayChooser():current.dayChooser(),
    row=extras.rowExtras()!=null?extras.rowExtras():current.rowExtras();
   NursingDb.exec(c,"INSERT INTO nurse_doctor_report_settings(tenant_id,facility_id,version,command_id,receiver,dose_not_given,late_limit,reason_code,changed_by,changed_at,home_extras,day_chooser,row_extras) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),version,command,receiver,doseNotGiven,(int)lateLimit,reasonCode,a.actorId(),now,home,day,row);
   // audit row and PHI-free outbox event in this transaction (aggregate = the facility)
   NursingDb.outbox(c,a,AGGREGATE,a.facilityId(),version,EVENT,command,authRef,
    "\"receiver\":"+NursingJson.quote(receiver)+",\"doseNotGiven\":"+NursingJson.quote(doseNotGiven)+",\"homeExtras\":"+home+",\"dayChooser\":"+day+",\"rowExtras\":"+row
    +",\"reasonCode\":"+NursingJson.quote(reasonCode));
   return new Outcome(false,version);
  });
 }
}
