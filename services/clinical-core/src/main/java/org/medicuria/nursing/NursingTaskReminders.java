package org.medicuria.nursing;

import java.sql.*;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.security.TrustedAccessContext;

/**
 * M10 task reminders (V613/R613). Facility setting {@code m10.tasks.reminderLeadMinutes}: how long before a task is due its assignee is reminded.
 * The sweep gives every ASSIGNED task that is not yet reminded and whose due time minus the lead has passed (DATABASE clock) ONE reminder: a set-once
 * reminded_at, a REMINDED ledger row, the hash-chained audit row and a PHI-free outbox event {@code nursing_task.reminder_due} (task, assignee, due
 * time) that {@link NursingTaskReminderRelay} hands to the M37 notifications inbox - all in one transaction. SKIP LOCKED keeps concurrent sweeps disjoint.
 */
public final class NursingTaskReminders {
 /** Install default: a quarter of an hour before the time (common ward practice). */
 public static final int DEFAULT_LEAD_MINUTES=15;
 public static final int MIN_LEAD=1,MAX_LEAD=240;
 /** Setting m10.tasks.overdueAlertHours (V1502), install default one day: a critical task whose alert moment passed longer ago is not announced any more.
  *  It stays on the lists as overdue. So old tasks nobody closed do not fill the urgent alerts all at once. */
 public static final int DEFAULT_ALERT_HOURS=24,MIN_ALERT_HOURS=1,MAX_ALERT_HOURS=720;
 public static final String READ="nursing_task:read",CHANGE="clinical:workflow_rules",SWEEP="nursing_task:remind";
 public static final String EVENT="nursing_task.reminder_due";
 /** The scoped connection of the caller (the handler's and the worker's, bound to tenant, facility and actor). */
 @FunctionalInterface public interface Connections { Connection open() throws SQLException; }
 private final Connections connections;private final String authRef;
 public NursingTaskReminders(Connections connections,String authorizationRef){this.connections=Objects.requireNonNull(connections);this.authRef=NursingDb.authRef(authorizationRef);}
 public record Outcome(boolean replayed,long version){}

 public Map<String,Object> settings(TrustedAccessContext a){
  if(!a.capabilities().contains(READ)&&!a.capabilities().contains(CHANGE)&&!a.capabilities().contains(SWEEP))throw new Refused("permission_denied");
  return NursingDb.tx(connections::open,c->view(c,a));
 }
 /** The setting in force, or the installation default with version 0. */
 static Map<String,Object> view(Connection c,TrustedAccessContext a)throws SQLException{
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("leadMinutes",DEFAULT_LEAD_MINUTES);m.put("defaultLeadMinutes",DEFAULT_LEAD_MINUTES);m.put("min",MIN_LEAD);m.put("max",MAX_LEAD);
  m.put("overdueAlertHours",DEFAULT_ALERT_HOURS);m.put("defaultOverdueAlertHours",DEFAULT_ALERT_HOURS);
  m.put("version",0L);m.put("changedAt",null);m.put("changedBy",null);m.put("reasonCode",null);
  try(PreparedStatement s=c.prepareStatement("SELECT lead_minutes,version,changed_at,changed_by,reason_code,overdue_alert_hours FROM nursing_task_reminder_settings WHERE tenant_id=? AND facility_id=? ORDER BY version DESC LIMIT 1")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
   try(ResultSet r=s.executeQuery()){if(r.next()){
    m.put("leadMinutes",r.getInt(1));m.put("version",r.getLong(2));
    m.put("changedAt",r.getObject(3,OffsetDateTime.class).toInstant().toString());m.put("changedBy",r.getObject(4,UUID.class).toString());m.put("reasonCode",r.getString(5));
    m.put("overdueAlertHours",r.getInt(6));
   }}
  }
  return m;
 }

 /** A new version. Same command and values = replay; other values = command_id_reused; a version changed meanwhile = stale_revision. */
 public Outcome change(TrustedAccessContext a,UUID command,Long seenVersion,int lead,String reasonCode,Instant now){return change(a,command,seenVersion,lead,null,reasonCode,now);}
 /** alertHours: m10.tasks.overdueAlertHours; null keeps the value in force. */
 public Outcome change(TrustedAccessContext a,UUID command,Long seenVersion,int lead,Integer alertHours,String reasonCode,Instant now){
  NursingDb.need(a,CHANGE);
  if(command==null||(seenVersion!=null&&seenVersion<0)||lead<MIN_LEAD||lead>MAX_LEAD||(alertHours!=null&&(alertHours<MIN_ALERT_HOURS||alertHours>MAX_ALERT_HOURS)))throw new Refused("invalid_settings");
  NursingDb.reason(reasonCode);
  return NursingDb.tx(connections::open,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")){s.setQueryTimeout(5);s.setString(1,"task-reminder-settings|"+a.tenantId()+"|"+a.facilityId());s.executeQuery().close();}
   try(PreparedStatement s=c.prepareStatement("SELECT version,lead_minutes,changed_by,reason_code,overdue_alert_hours FROM nursing_task_reminder_settings WHERE tenant_id=? AND facility_id=? AND command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if((seenVersion!=null&&r.getLong(1)!=seenVersion+1)||r.getInt(2)!=lead||!a.actorId().equals(r.getObject(3,UUID.class))||!reasonCode.equals(r.getString(4))||(alertHours!=null&&r.getInt(5)!=alertHours))throw new Refused("command_id_reused");
     return new Outcome(true,r.getLong(1));
    }}
   }
   long inForce;
   try(PreparedStatement s=c.prepareStatement("SELECT COALESCE(max(version),0) FROM nursing_task_reminder_settings WHERE tenant_id=? AND facility_id=?")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());try(ResultSet r=s.executeQuery()){r.next();inForce=r.getLong(1);}
   }
   if(seenVersion!=null&&inForce!=seenVersion)throw new Refused("version_conflict");
   long version=inForce+1;
   int hours=alertHours!=null?alertHours:(Integer)view(c,a).get("overdueAlertHours");
   NursingDb.exec(c,"INSERT INTO nursing_task_reminder_settings(tenant_id,facility_id,version,command_id,lead_minutes,overdue_alert_hours,reason_code,changed_by,changed_at) VALUES(?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),version,command,lead,hours,reasonCode,a.actorId(),now);
   // Audit row in this transaction; the values, the ones before them and the reason stay in the versions of the setting, found by the command id.
   NursingDb.audit(c,a,"nursing_task_reminder_settings",a.facilityId(),"nursing_task.reminder_settings_changed",command,authRef);
   return new Outcome(false,version);
  });
 }

 /** One sweep round for the connection's facility. Returns the reminded task ids. */
 public List<UUID> remindDue(TrustedAccessContext a,int limit,Instant now){
  NursingDb.need(a,SWEEP);
  if(limit<1||limit>200)throw new Refused("invalid_limit");
  return NursingDb.tx(connections::open,c->{
   int lead=(Integer)view(c,a).get("leadMinutes");
   List<Object[]> due=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT task_id,assigned_to,due_at,version FROM nursing_tasks WHERE tenant_id=? AND facility_id=? AND status='ASSIGNED' AND reminded_at IS NULL AND assigned_to IS NOT NULL "
     +"AND clock_timestamp() >= due_at - make_interval(mins => ?) ORDER BY due_at,task_id LIMIT ? FOR UPDATE SKIP LOCKED")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setInt(3,lead);s.setInt(4,limit);
    try(ResultSet r=s.executeQuery()){while(r.next())due.add(new Object[]{r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getTimestamp(3).toInstant(),r.getLong(4)});}
   }
   List<UUID> out=new ArrayList<>();
   for(Object[] d:due){
    UUID id=(UUID)d[0],to=(UUID)d[1];long v=(Long)d[3];UUID cmd=UUID.randomUUID();
    if(NursingDb.exec(c,"UPDATE nursing_tasks SET reminded_at=?,version=version+1 WHERE task_id=? AND version=?",now,id,v)!=1)throw new Refused("version_conflict");
    int seq;
    try(PreparedStatement s=c.prepareStatement("SELECT COALESCE(max(seq),0)+1 FROM nursing_task_events WHERE task_id=?")){s.setQueryTimeout(5);s.setObject(1,id);try(ResultSet r=s.executeQuery()){r.next();seq=r.getInt(1);}}
    NursingDb.exec(c,"INSERT INTO nursing_task_events (tenant_id,facility_id,task_id,seq,command_id,event_type,actor_id,occurred_at,target_actor_id,authorization_ref) VALUES (?,?,?,?,?,'REMINDED',?,?,?,?)",
     a.tenantId(),a.facilityId(),id,seq,cmd,a.actorId(),now,to,authRef);
    NursingDb.outbox(c,a,"nursing_task",id,v+1,EVENT,cmd,authRef,
     "\"taskId\":"+NursingJson.quote(id.toString())+",\"recipientId\":"+NursingJson.quote(to.toString())+",\"dueAt\":"+NursingJson.quote(((Instant)d[2]).toString())+",\"leadMinutes\":"+lead);
    out.add(id);
   }
   return out;
  });
 }
}
