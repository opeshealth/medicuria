package org.medicuria.nursing;

import java.sql.*;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.*;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.security.TrustedAccessContext;

/**
 * M10 facility settings of the doctor's own report (V1177/R1177, "My reports" of 2-doctor.html):
 * {@code m10.doctorOwnReport.reviewTargetMinutes} (a released result acknowledged within this time counts as reviewed on time) and the five
 * "By when" words of "Matters needing action". Same pattern as {@link NursingTaskReopenSettings}: append-only versions with author, time and
 * reason; without a row the drawn defaults apply. They are the words and the target of a report: no clinical check reads them.
 */
public final class DoctorReportSettings {
 /** The four "By when" values; the database CHECK holds the same list. */
 public static final List<String> BY_WHEN=List.of("AT_ONCE","TODAY","END_OF_SHIFT","HOSPITAL_POLICY");
 public static final int MIN_MINUTES=5,MAX_MINUTES=10080;
 public static final String CHANGE="clinical:workflow_rules",EVENT="nursing.doctor_report_settings_changed";
 /** The values of one version. */
 public record Values(int reviewTargetMinutes,String criticalResultBy,String overdueTaskBy,String unsignedDocumentBy,String openConsultationBy,String incidentBy){
  boolean valid(){return reviewTargetMinutes>=MIN_MINUTES&&reviewTargetMinutes<=MAX_MINUTES&&BY_WHEN.containsAll(Arrays.asList(criticalResultBy,overdueTaskBy,unsignedDocumentBy,openConsultationBy,incidentBy));}
 }
 /** As drawn: a critical result at once, a late task today, papers before the end of the shift, incidents by hospital policy. */
 public static final Values DEFAULTS=new Values(60,"AT_ONCE","TODAY","END_OF_SHIFT","END_OF_SHIFT","HOSPITAL_POLICY");
 public record Outcome(boolean replayed,long version){}
 private static final String COLUMNS="review_target_minutes,critical_result_by,overdue_task_by,unsigned_document_by,open_consultation_by,incident_by";

 private final NursingTaskReminders.Connections connections;private final String authRef;
 public DoctorReportSettings(NursingTaskReminders.Connections connections,String authorizationRef){this.connections=Objects.requireNonNull(connections);this.authRef=NursingDb.authRef(authorizationRef);}

 /** For the hospital settings screen; the doctor's report gets the same values inside my-work-totals. */
 public Map<String,Object> settings(TrustedAccessContext a){
  NursingDb.need(a,CHANGE);
  return NursingDb.tx(connections::open,c->view(c,a));
 }

 private static Values values(ResultSet r,int i)throws SQLException{return new Values(r.getInt(i),r.getString(i+1),r.getString(i+2),r.getString(i+3),r.getString(i+4),r.getString(i+5));}
 private static void put(Map<String,Object> m,Values v){
  m.put("reviewTargetMinutes",(long)v.reviewTargetMinutes());m.put("criticalResultBy",v.criticalResultBy());m.put("overdueTaskBy",v.overdueTaskBy());
  m.put("unsignedDocumentBy",v.unsignedDocumentBy());m.put("openConsultationBy",v.openConsultationBy());m.put("incidentBy",v.incidentBy());
 }

 /** The values in force for the caller's facility, with the last change. */
 static Map<String,Object> view(Connection c,TrustedAccessContext a)throws SQLException{
  Map<String,Object> m=new LinkedHashMap<>();
  put(m,DEFAULTS);m.put("version",0L);m.put("changedAt",null);m.put("changedBy",null);m.put("reasonCode",null);
  try(PreparedStatement s=c.prepareStatement("SELECT "+COLUMNS+",version,changed_at,changed_by,reason_code FROM nursing_doctor_report_settings WHERE tenant_id=? AND facility_id=? ORDER BY version DESC LIMIT 1")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
   try(ResultSet r=s.executeQuery()){if(r.next()){
    put(m,values(r,1));m.put("version",r.getLong(7));m.put("changedAt",r.getObject(8,OffsetDateTime.class).toInstant().toString());
    m.put("changedBy",r.getObject(9,UUID.class).toString());m.put("reasonCode",r.getString(10));
   }}
  }
  return m;
 }

 /** A new version. Same command and values = replay; other values = command_id_reused; a version changed meanwhile = version_conflict. */
 public Outcome change(TrustedAccessContext a,UUID command,long seenVersion,Values v,String reasonCode,Instant now){
  NursingDb.need(a,CHANGE);
  if(command==null||seenVersion<0||v==null||!v.valid())throw new Refused("invalid_settings");
  NursingDb.reason(reasonCode);
  return NursingDb.tx(connections::open,c->{
   // one writer per facility at a time, so versions stay gap-free
   try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")){s.setQueryTimeout(5);s.setString(1,"doctor-report-settings|"+a.tenantId()+"|"+a.facilityId());s.executeQuery().close();}
   try(PreparedStatement s=c.prepareStatement("SELECT "+COLUMNS+",version,changed_by,reason_code FROM nursing_doctor_report_settings WHERE tenant_id=? AND facility_id=? AND command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(r.getLong(7)!=seenVersion+1||!v.equals(values(r,1))||!a.actorId().equals(r.getObject(8,UUID.class))||!reasonCode.equals(r.getString(9)))throw new Refused("command_id_reused");
     return new Outcome(true,r.getLong(7));
    }}
   }
   long inForce;
   try(PreparedStatement s=c.prepareStatement("SELECT COALESCE(max(version),0) FROM nursing_doctor_report_settings WHERE tenant_id=? AND facility_id=?")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());try(ResultSet r=s.executeQuery()){r.next();inForce=r.getLong(1);}
   }
   if(inForce!=seenVersion)throw new Refused("version_conflict");
   long version=inForce+1;
   NursingDb.exec(c,"INSERT INTO nursing_doctor_report_settings(tenant_id,facility_id,version,command_id,"+COLUMNS+",reason_code,changed_by,changed_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),version,command,v.reviewTargetMinutes(),v.criticalResultBy(),v.overdueTaskBy(),v.unsignedDocumentBy(),v.openConsultationBy(),v.incidentBy(),reasonCode,a.actorId(),now);
   // audit row + PHI-free outbox event in this transaction (aggregate = the facility)
   NursingDb.outbox(c,a,"nursing_doctor_report_settings",a.facilityId(),version,EVENT,command,authRef,
    "\"reviewTargetMinutes\":"+v.reviewTargetMinutes()+",\"reasonCode\":"+NursingJson.quote(reasonCode));
   return new Outcome(false,version);
  });
 }
}
