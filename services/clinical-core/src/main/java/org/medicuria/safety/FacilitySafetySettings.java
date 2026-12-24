package org.medicuria.safety;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.*;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.security.TrustedAccessContext;

/** Operational settings of one facility for the M06 alerts and the M09 bedside scan (V162 + R162). An administrator edits them on M06-S03; the newest version applies to the next use. */
public final class FacilitySafetySettings {
 public static final String MANAGE="observation:settings_manage";
 static final String AUTHORITY="medicuria:m06/facility-safety-settings";
 private static final String KEY="[A-Z][A-Z0-9_]{2,63}";
 /** scanMaxAgeSeconds null keeps the deployment value. */
 public record Values(String onDutyRole,String alertTemplate,int reminderMinutes,int retryMaxSeconds,Integer scanMaxAgeSeconds){
  public Values{
   if(onDutyRole==null||!onDutyRole.matches(KEY)||alertTemplate==null||!alertTemplate.matches(KEY)||reminderMinutes<1||reminderMinutes>240||retryMaxSeconds<10||retryMaxSeconds>900
    ||scanMaxAgeSeconds!=null&&(scanMaxAgeSeconds<10||scanMaxAgeSeconds>900))throw new SafetyRefused("invalid_settings");
  }
 }
 /** Version 0 stands for the defaults: nobody has saved a setting yet. */
 public record Current(long version,Values values,UUID changedBy,Instant changedAt){}
 public static final Values DEFAULTS=new Values("M06_ON_DUTY_TEAM","M06_CRITICAL_OBSERVATION",15,120,null);
 private static final String COLUMNS="version,on_duty_role,alert_template,reminder_minutes,retry_max_seconds,scan_max_age_seconds,changed_by,changed_at";
 private FacilitySafetySettings(){}
 private static Current row(java.sql.ResultSet r) throws SQLException {
  return new Current(r.getLong(1),new Values(r.getString(2),r.getString(3),r.getInt(4),r.getInt(5),r.getObject(6,Integer.class)),r.getObject(7,UUID.class),r.getTimestamp(8).toInstant());
 }
 /** For the services themselves; the scope of the connection decides the facility. */
 public static Current current(Connection c,TrustedAccessContext a) throws SQLException {
  return SafetySql.one(c,"SELECT "+COLUMNS+" FROM clinical_safety_settings WHERE tenant_id=? AND facility_id=? ORDER BY version DESC LIMIT 1",FacilitySafetySettings::row,a.tenantId(),a.facilityId()).orElse(new Current(0,DEFAULTS,null,null));
 }
 private interface Work<T>{T run(Connection c) throws SQLException;}
 private static <T> T tx(BedOccupancyJdbc.Connections connections,Work<T> work){
  try(Connection c=connections.open()){
   try{T out=work.run(c);c.commit();return out;}
   catch(SQLException|RuntimeException e){try{c.rollback();}catch(SQLException ignored){/* the first failure is the one to report */}throw e;}
  }catch(SQLException e){String code=SafetySql.map(e);throw new SafetyRefused("conflict".equals(code)?"stale_version":code);}
 }
 public static Current read(BedOccupancyJdbc.Connections connections,TrustedAccessContext a){return tx(connections,c->current(c,a));}
 public static void need(TrustedAccessContext a){if(!a.capabilities().contains(MANAGE))throw new SafetyRefused("permission_denied");}
 /** Writes the next version of the settings and its audit record in one transaction. Refuses a version the caller did not see; a refusal is audited too. */
 public static Current change(BedOccupancyJdbc.Connections connections,TrustedAccessContext a,UUID command,long expected,Values v,Instant now){
  Objects.requireNonNull(command);Objects.requireNonNull(v);
  try{
   need(a);
   return tx(connections,c->{
    SafetySql.one(c,"SELECT pg_advisory_xact_lock(hashtextextended(?::text,0))::text",r->1,"safety-settings|"+a.tenantId()+"|"+a.facilityId());
    var done=SafetySql.one(c,"SELECT "+COLUMNS+" FROM clinical_safety_settings WHERE tenant_id=? AND facility_id=? AND command_id=?",FacilitySafetySettings::row,a.tenantId(),a.facilityId(),command);
    if(done.isPresent()){
     if(done.get().values().equals(v)&&done.get().changedBy().equals(a.actorId())&&done.get().version()==expected+1)return done.get();
     throw new SafetyRefused("command_id_reused");
    }
    if(current(c,a).version()!=expected)throw new SafetyRefused("stale_version");
    SafetySql.exec(c,"INSERT INTO clinical_safety_settings (tenant_id,facility_id,version,command_id,on_duty_role,alert_template,reminder_minutes,retry_max_seconds,scan_max_age_seconds,changed_by,changed_at) VALUES (?,?,?,?,?,?,?,?,?::integer,?,?)",
     a.tenantId(),a.facilityId(),expected+1,command,v.onDutyRole(),v.alertTemplate(),v.reminderMinutes(),v.retryMaxSeconds(),v.scanMaxAgeSeconds()==null?null:v.scanMaxAgeSeconds().toString(),a.actorId(),now);
    SafetyAudit.record(c,a,null,"M06","settings.change",command,AUTHORITY,"OK",null);
    return current(c,a);
   });
  }catch(SafetyRefused r){SafetyAudit.recordRefusal(connections,a,null,"M06","settings.change",command,AUTHORITY,r.code());throw r;}
 }
}
