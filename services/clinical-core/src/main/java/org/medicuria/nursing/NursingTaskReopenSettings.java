package org.medicuria.nursing;

import java.sql.*;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.*;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.security.TrustedAccessContext;

/**
 * M10 facility setting {@code m10.taskReopen.allowedBy} (V1153/R1153): who may reopen a PERFORMED nursing task.
 * Same pattern as {@link NursingTaskReminders}: append-only versions per facility with author, time and reason; without a row the
 * install default applies. A change also writes the hash-chained audit row and a PHI-free outbox event
 * {@code nursing_task.reopen_settings_changed} in the same transaction. The database guard (V1153) re-checks the same rule on the task row.
 */
public final class NursingTaskReopenSettings {
 /** The four allowed values; the database CHECK holds the same list. */
 public static final List<String> VALUES=List.of("OUTCOME_AUTHOR_OR_SUPERVISOR","OUTCOME_AUTHOR_ONLY","SUPERVISOR_ONLY","DISABLED");
 /** Install default: the V1147 behaviour (the nurse who recorded it can correct a mis-tick; a supervisor can too). */
 public static final String DEFAULT="OUTCOME_AUTHOR_OR_SUPERVISOR";
 public static final String CHANGE="clinical:workflow_rules";
 public static final String EVENT="nursing_task.reopen_settings_changed";
 private final NursingTaskReminders.Connections connections;private final String authRef;
 public NursingTaskReopenSettings(NursingTaskReminders.Connections connections,String authorizationRef){this.connections=Objects.requireNonNull(connections);this.authRef=NursingDb.authRef(authorizationRef);}
 public record Outcome(boolean replayed,long version){}

 /** Whether this person may reopen a task they marked done themselves: the rule of NursingTaskJdbc.reopen, so a list offers only what is accepted. */
 static boolean ownAllowed(TrustedAccessContext a,String rule){
  var caps=a.capabilities();boolean supervisor=caps.contains("nursing_task:cancel");
  return !"DISABLED".equals(rule)&&(supervisor||!"SUPERVISOR_ONLY".equals(rule)&&(caps.contains("nursing_task:perform")||caps.contains(NursingTaskJdbc.DESK)));
 }
 /** Readable by anyone who works with tasks, reception's own tasks included, or administers the rules. */
 public Map<String,Object> settings(TrustedAccessContext a){
  var caps=a.capabilities();
  if(!caps.contains("nursing_task:read")&&!caps.contains("nursing_task:perform")&&!caps.contains("nursing_task:cancel")&&!caps.contains(NursingTaskJdbc.DESK)&&!caps.contains(CHANGE))throw new Refused("permission_denied");
  return NursingDb.tx(connections::open,c->{var m=view(c,a);m.put("mayReopenOwn",ownAllowed(a,(String)m.get("allowedBy")));return m;});
 }

 /** The rule in force for the caller's facility (used inside the reopen transaction too). */
 static String rule(Connection c,TrustedAccessContext a)throws SQLException{return (String)view(c,a).get("allowedBy");}

 /** The setting in force, or the installation default with version 0. */
 static Map<String,Object> view(Connection c,TrustedAccessContext a)throws SQLException{
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("allowedBy",DEFAULT);m.put("defaultAllowedBy",DEFAULT);m.put("allowedValues",VALUES);
  m.put("version",0L);m.put("changedAt",null);m.put("changedBy",null);m.put("reasonCode",null);
  try(PreparedStatement s=c.prepareStatement("SELECT allowed_by,version,changed_at,changed_by,reason_code FROM nursing_task_reopen_settings WHERE tenant_id=? AND facility_id=? ORDER BY version DESC LIMIT 1")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
   try(ResultSet r=s.executeQuery()){if(r.next()){
    m.put("allowedBy",r.getString(1));m.put("version",r.getLong(2));
    m.put("changedAt",r.getObject(3,OffsetDateTime.class).toInstant().toString());m.put("changedBy",r.getObject(4,UUID.class).toString());m.put("reasonCode",r.getString(5));
   }}
  }
  return m;
 }

 /** A new version. Same command and values = replay; other values = command_id_reused; a version changed meanwhile = version_conflict. */
 public Outcome change(TrustedAccessContext a,UUID command,Long seenVersion,String allowedBy,String reasonCode,Instant now){
  NursingDb.need(a,CHANGE);
  if(command==null||(seenVersion!=null&&seenVersion<0)||allowedBy==null||!VALUES.contains(allowedBy))throw new Refused("invalid_settings");
  NursingDb.reason(reasonCode);
  return NursingDb.tx(connections::open,c->{
   // one writer per facility at a time, so versions stay gap-free
   try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")){s.setQueryTimeout(5);s.setString(1,"task-reopen-settings|"+a.tenantId()+"|"+a.facilityId());s.executeQuery().close();}
   try(PreparedStatement s=c.prepareStatement("SELECT version,allowed_by,changed_by,reason_code FROM nursing_task_reopen_settings WHERE tenant_id=? AND facility_id=? AND command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if((seenVersion!=null&&r.getLong(1)!=seenVersion+1)||!allowedBy.equals(r.getString(2))||!a.actorId().equals(r.getObject(3,UUID.class))||!reasonCode.equals(r.getString(4)))throw new Refused("command_id_reused");
     return new Outcome(true,r.getLong(1));
    }}
   }
   long inForce;
   try(PreparedStatement s=c.prepareStatement("SELECT COALESCE(max(version),0) FROM nursing_task_reopen_settings WHERE tenant_id=? AND facility_id=?")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());try(ResultSet r=s.executeQuery()){r.next();inForce=r.getLong(1);}
   }
   if(seenVersion!=null&&inForce!=seenVersion)throw new Refused("version_conflict");
   long version=inForce+1;
   NursingDb.exec(c,"INSERT INTO nursing_task_reopen_settings(tenant_id,facility_id,version,command_id,allowed_by,reason_code,changed_by,changed_at) VALUES(?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),version,command,allowedBy,reasonCode,a.actorId(),now);
   // audit row + PHI-free outbox event in this transaction (aggregate = the facility)
   NursingDb.outbox(c,a,"nursing_task_reopen_settings",a.facilityId(),version,EVENT,command,authRef,
    "\"allowedBy\":"+NursingJson.quote(allowedBy)+",\"reasonCode\":"+NursingJson.quote(reasonCode));
   return new Outcome(false,version);
  });
 }
}
