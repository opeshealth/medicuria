package org.medicuria.observation;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.observation.ObservationGovernanceJdbc.Refused;
import org.medicuria.observation.ObservationPorts.*;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;

/**
 * M06 local alerts on PostgreSQL (V160 + R160, decision 22). record() runs on the connection that writes the measurement. After that the alert is a facility work item:
 *  - it stays open until somebody acknowledges it AND somebody documents an action; the two steps can come in either order. The recorder may not acknowledge it when the hospital asks for a second person (rule OBSERVATION_ALERT_SECOND_PERSON);
 *  - an alert with no responsible clinician belongs to the on-duty team from the start, and any open critical alert can be sent to that team again;
 *  - handoff ACCEPTED means the message is in somebody's inbox at M37. It says nothing about a person having read it.
 */
public final class ObservationAlertJdbc {
 public static final String READ="observation:alert_read",ACK="observation:alert_acknowledge",ACT="observation:alert_act",ESCALATE="observation:alert_escalate";
 public static final String AGGREGATE="observation_alert",REMINDER="observation_alert_reminder";
 static final String AUTHORITY="medicuria:m06/observation-alerts";
 private static final Set<String> ACTIONS=Set.of("PATIENT_ASSESSED","MEASUREMENT_REPEATED","CARE_CHANGED","SENIOR_REVIEW_REQUESTED","MEASUREMENT_ENTERED_IN_ERROR");
 public record Alert(UUID alertId,UUID patient,UUID encounter,UUID observation,String kind,String reasonCode,String direction,UUID recipient,String route,UUID raisedBy,Instant raisedAt,
                     String handoff,Instant handoffAt,Instant escalatedAt,UUID acknowledgedBy,Instant acknowledgedAt,UUID actionBy,Instant actionAt,String actionCode,UUID actionNote,long version){
  public boolean resolved(){return acknowledgedBy!=null&&actionBy!=null;}
 }
 public record Page(List<Alert> rows,UUID nextCursor){}
 private static final String COLUMNS="alert_id,patient_id,encounter_id,observation_id,kind,reason_code,direction,recipient_id,route,raised_by,raised_at,handoff_status,handoff_at,escalated_at,acknowledged_by,acknowledged_at,action_by,action_at,action_code,action_note_id,version";
 private final BedOccupancyJdbc.Connections connections;
 public ObservationAlertJdbc(BedOccupancyJdbc.Connections connections){this.connections=Objects.requireNonNull(connections);}

 /** AlertSink: the alert, its audit row and, for a critical value, the outbox event, in the caller's transaction. Any failure aborts that transaction. */
 public static void record(Connection c,TrustedAccessContext actor,ObservationAlert n){
  if(c==null)throw new SourceUnavailableException("observation alert store");
  try{
   SafetySql.one(c,"SELECT set_config('app.actor_id',?,true)",r->1,actor.actorId().toString());
   boolean critical=n.kind()==AlertKind.CRITICAL;UUID event=critical?UUID.randomUUID():null;
   String route=n.recipient()==null?"ON_DUTY_TEAM":"RESPONSIBLE_CLINICIAN";
   SafetySql.exec(c,"INSERT INTO observation_alerts (tenant_id,facility_id,alert_id,command_id,patient_id,encounter_id,observation_id,kind,reason_code,direction,policy_id,policy_version,recipient_id,route,raised_by,raised_at,handoff_event,handoff_status,version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)",
    actor.tenantId(),actor.facilityId(),n.alertId(),n.commandId(),n.patient(),n.encounter(),n.observation(),n.kind().name(),n.reasonCode(),n.direction(),n.policyId(),n.policyVersion(),n.recipient(),route,actor.actorId(),n.raisedAt(),event,critical?"PENDING":"NOT_SENT");
   if(critical)event(c,actor,event,n.alertId(),1,"observation.alert.raised",n.commandId(),n.patient(),n.encounter(),n.observation(),n.recipient());
   // One durable reminder per critical alert. It stays in the outbox until the alert is resolved (see CriticalAlertRelay).
   if(critical)event(c,actor,REMINDER,UUID.randomUUID(),n.alertId(),1,"observation.alert.reminder",n.commandId(),n.patient(),n.encounter(),n.observation(),n.recipient());
   SafetyAudit.record(c,actor,n.patient(),"M06","observation.alert.raise",n.commandId(),AUTHORITY,"OK",critical?"critical":"interpretation_unavailable");
  }catch(SQLException e){throw new SourceUnavailableException("observation alert store");}
 }
 private static void event(Connection c,TrustedAccessContext a,UUID event,UUID alert,long version,String type,UUID correlation,UUID patient,UUID encounter,UUID observation,UUID recipient) throws SQLException {
  event(c,a,AGGREGATE,event,alert,version,type,correlation,patient,encounter,observation,recipient);
 }
 private static void event(Connection c,TrustedAccessContext a,String aggregate,UUID event,UUID alert,long version,String type,UUID correlation,UUID patient,UUID encounter,UUID observation,UUID recipient) throws SQLException {
  var p=new LinkedHashMap<String,Object>();
  p.put("alertId",alert.toString());p.put("patientId",patient.toString());p.put("encounterId",encounter.toString());p.put("observationId",observation.toString());
  p.put("recipientId",recipient==null?null:recipient.toString());
  SafetySql.exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,?,?,1,?,?::jsonb)",
   a.tenantId(),a.facilityId(),event,aggregate,alert,version,type,correlation,SafetyJson.render(p));
 }

 private interface Work<T> { T run(Connection c) throws SQLException; }
 private <T> T tx(Work<T> work){
  try(Connection c=connections.open()){
   if(c.getAutoCommit()||c.isReadOnly())throw new Refused("unavailable");
   try{T out=work.run(c);c.commit();return out;}
   catch(RuntimeException r){try{c.rollback();}catch(SQLException ignored){/* the refusal is the one to report */}throw r;}
   catch(SQLException e){try{c.rollback();}catch(SQLException ignored){/* the original failure is the one to report */}throw new Refused(SafetySql.map(e));}
  }catch(SQLException e){throw new Refused("unavailable");}
 }
 private static void need(TrustedAccessContext a,String capability){if(!a.capabilities().contains(capability))throw new Refused("permission_denied");}
 private static Instant at(Timestamp t){return t==null?null:t.toInstant();}
 private static Alert row(ResultSet r) throws SQLException {
  return new Alert(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getObject(4,UUID.class),r.getString(5),r.getString(6),r.getString(7),r.getObject(8,UUID.class),r.getString(9),
   r.getObject(10,UUID.class),at(r.getTimestamp(11)),r.getString(12),at(r.getTimestamp(13)),at(r.getTimestamp(14)),r.getObject(15,UUID.class),at(r.getTimestamp(16)),r.getObject(17,UUID.class),at(r.getTimestamp(18)),r.getString(19),r.getObject(20,UUID.class),r.getLong(21));
 }
 /** Unresolved alerts of the facility, oldest first. The worklist is facility-wide on purpose: an alert without a named clinician must be visible to whoever is on duty. */
 public Page open(TrustedAccessContext a,UUID afterId,int limit){
  need(a,READ);
  if(limit<1||limit>100)throw new Refused("invalid_page");
  return tx(c->{
   String sql="SELECT "+COLUMNS+" FROM observation_alerts WHERE tenant_id=? AND facility_id=? AND (acknowledged_by IS NULL OR action_by IS NULL)";
   String order=" ORDER BY raised_at,alert_id LIMIT ?";
   var rows=afterId==null?SafetySql.query(c,sql+order,ObservationAlertJdbc::row,a.tenantId(),a.facilityId(),limit+1)
    :SafetySql.query(c,sql+" AND (raised_at,alert_id)>(SELECT raised_at,alert_id FROM observation_alerts WHERE tenant_id=? AND facility_id=? AND alert_id=?)"+order,ObservationAlertJdbc::row,
      a.tenantId(),a.facilityId(),a.tenantId(),a.facilityId(),afterId,limit+1);
   boolean more=rows.size()>limit;var shown=more?rows.subList(0,limit):rows;
   return new Page(List.copyOf(shown),more?shown.getLast().alertId():null);
  });
 }
 /** The alert of one measurement, for whoever may read that patient's observations. Empty when none was raised or the patient is outside the session. */
 public Page forObservation(TrustedAccessContext a,UUID observation){
  if(!a.capabilities().contains(READ))need(a,"observation.read");
  return tx(c->new Page(SafetySql.query(c,"SELECT "+COLUMNS+" FROM observation_alerts WHERE tenant_id=? AND facility_id=? AND observation_id=?",ObservationAlertJdbc::row,a.tenantId(),a.facilityId(),observation).stream()
   .filter(x->a.capabilities().contains(READ)||a.permittedPatientIds().contains(x.patient())).toList(),null));
 }
 /** Whether this facility has any critical limit in force. False means no measurement can raise a critical alert by itself, and the vitals page says so. No limit is shown. */
 public boolean criticalLimitsSet(TrustedAccessContext a){
  if(!a.capabilities().contains(READ))need(a,"observation.read");
  return tx(c->SafetySql.one(c,"SELECT 1 FROM observation_policy_versions WHERE tenant_id=? AND facility_id=? AND policy_kind='CRITICAL' AND status='ACTIVE' LIMIT 1",r->1,a.tenantId(),a.facilityId()).isPresent());
 }
 /** Marks an alert as seen. Refuses the recorder when the hospital asks for a second person, and an alert that was acknowledged before. */
 public Alert acknowledge(TrustedAccessContext a,UUID alert,UUID command,long expected,Instant now){
  return change(a,ACK,"observation.alert.acknowledge",alert,command,expected,(c,x)->{
   if(x.raisedBy().equals(a.actorId())&&WorkflowRules.on(c,a,WorkflowRule.OBSERVATION_ALERT_SECOND_PERSON))throw new Refused("acknowledger_is_recorder");
   if(x.acknowledgedBy()!=null)throw new Refused("already_acknowledged");
   SafetySql.exec(c,"UPDATE observation_alerts SET acknowledged_by=?,acknowledged_at=?,ack_command=?,version=version+1 WHERE tenant_id=? AND facility_id=? AND alert_id=?",a.actorId(),now,command,a.tenantId(),a.facilityId(),alert);
   event(c,a,UUID.randomUUID(),alert,expected+1,"observation.alert.acknowledged",command,x.patient(),x.encounter(),x.observation(),x.recipient());
  });
 }
 /** @param note the M05 note that holds the clinical detail, or null */
 public Alert act(TrustedAccessContext a,UUID alert,UUID command,long expected,String action,UUID note,Instant now){
  if(action==null||!HospitalWords.CODE.matcher(action).matches())throw new Refused("invalid_action");
  return change(a,ACT,"observation.alert.act",alert,command,expected,(c,x)->{
   if(x.actionBy()!=null)throw new Refused("action_already_recorded");
   if(!ACTIONS.contains(action)&&!HospitalWords.known(c,a,"observationAnswers",action))throw new Refused("invalid_action");   // the hospital's own answers (V1621)
   SafetySql.exec(c,"UPDATE observation_alerts SET action_by=?,action_at=?,action_code=?,action_note_id=?,action_command=?,version=version+1 WHERE tenant_id=? AND facility_id=? AND alert_id=?",a.actorId(),now,action,note,command,a.tenantId(),a.facilityId(),alert);
   event(c,a,UUID.randomUUID(),alert,expected+1,"observation.alert.action_recorded",command,x.patient(),x.encounter(),x.observation(),x.recipient());
  });
 }
 /** Sends an unresolved critical alert to the on-duty team, or again when it is already theirs. */
 public Alert escalate(TrustedAccessContext a,UUID alert,UUID command,long expected,Instant now){
  return change(a,ESCALATE,"observation.alert.escalate",alert,command,expected,(c,x)->{
   if(x.resolved())throw new Refused("alert_resolved");
   if(!x.kind().equals("CRITICAL"))throw new Refused("alert_not_critical");
   escalate(c,a,x,command,now);
  });
 }
 /**
  * The relay's reminder: true when the alert is resolved, so that nothing is left to remind of. A message still on its way is retried by itself and is not
  * doubled; one that did not reach the responsible doctor in the time of a reminder goes to the on-duty team, once.
  */
 boolean remind(TrustedAccessContext relay,UUID alert,Instant now){
  return tx(c->{
   var x=SafetySql.one(c,"SELECT "+COLUMNS+" FROM observation_alerts WHERE tenant_id=? AND facility_id=? AND alert_id=? FOR UPDATE",ObservationAlertJdbc::row,relay.tenantId(),relay.facilityId(),alert).orElseThrow(()->new Refused("not_found"));
   if(x.resolved())return true;
   boolean arrived="ACCEPTED".equals(x.handoff());
   if(!arrived&&"ON_DUTY_TEAM".equals(x.route())||(arrived?x.handoffAt():x.raisedAt()).plusSeconds(60L*FacilitySafetySettings.current(c,relay).values().reminderMinutes()).isAfter(now))return false;
   UUID command=UUID.randomUUID();
   escalate(c,relay,x,command,now);
   SafetyAudit.record(c,relay,x.patient(),"M06","observation.alert.remind",command,AUTHORITY,"OK",null);
   return false;
  });
 }
 FacilitySafetySettings.Current readSettings(TrustedAccessContext a){FacilitySafetySettings.need(a);return FacilitySafetySettings.read(connections,a);}
 FacilitySafetySettings.Current changeSettings(TrustedAccessContext a,UUID command,long expected,FacilitySafetySettings.Values v,Instant now){return FacilitySafetySettings.change(connections,a,command,expected,v,now);}
 FacilitySafetySettings.Values settings(TrustedAccessContext a){return tx(c->FacilitySafetySettings.current(c,a)).values();}
 private static void escalate(Connection c,TrustedAccessContext a,Alert x,UUID command,Instant now) throws SQLException {
   SafetySql.exec(c,"UPDATE observation_alerts SET route='ON_DUTY_TEAM',escalated_by=?,escalated_at=?,handoff_event=?,handoff_status='PENDING',handoff_ref=NULL,handoff_at=NULL,version=version+1 WHERE tenant_id=? AND facility_id=? AND alert_id=?",a.actorId(),now,command,a.tenantId(),a.facilityId(),x.alertId());
  event(c,a,command,x.alertId(),x.version()+1,"observation.alert.escalated",command,x.patient(),x.encounter(),x.observation(),null);
 }
 private interface Change { void apply(Connection c,Alert current) throws SQLException; }
 /** Shared path of the three commands on an alert: row lock, replay, version check, change, audit. A refusal is audited too. */
 private Alert change(TrustedAccessContext a,String capability,String operation,UUID alert,UUID command,long expected,Change change){
  Objects.requireNonNull(command);
  need(a,capability);
  try{
   return tx(c->{
    var current=SafetySql.one(c,"SELECT "+COLUMNS+",ack_command,action_command,handoff_event FROM observation_alerts WHERE tenant_id=? AND facility_id=? AND alert_id=? FOR UPDATE",r->Map.entry(row(r),
      // The command that already made this very change is answered again, and only to the person who sent it.
      switch(capability){case ACK->command.equals(r.getObject(22,UUID.class))&&a.actorId().equals(r.getObject(15,UUID.class));
       case ACT->command.equals(r.getObject(23,UUID.class))&&a.actorId().equals(r.getObject(17,UUID.class));default->command.equals(r.getObject(24,UUID.class));}),
     a.tenantId(),a.facilityId(),alert).orElseThrow(()->new Refused("not_found"));
    if(current.getValue())return current.getKey();
    if(current.getKey().version()!=expected)throw new Refused("stale_version");
    change.apply(c,current.getKey());
    SafetyAudit.record(c,a,current.getKey().patient(),"M06",operation,command,AUTHORITY,"OK",null);
    return SafetySql.one(c,"SELECT "+COLUMNS+" FROM observation_alerts WHERE tenant_id=? AND facility_id=? AND alert_id=?",ObservationAlertJdbc::row,a.tenantId(),a.facilityId(),alert).orElseThrow();
   });
  }catch(Refused r){SafetyAudit.recordRefusal(connections,a,null,"M06",operation,command,AUTHORITY,r.code());throw r;}
 }
 /** Whether the alert still waits for the message of this event: it is open and no later escalation took its place. */
 boolean waitsFor(TrustedAccessContext relay,UUID alert,UUID event){
  return tx(c->SafetySql.one(c,"SELECT 1 FROM observation_alerts WHERE tenant_id=? AND facility_id=? AND alert_id=? AND handoff_event=? AND NOT(acknowledged_by IS NOT NULL AND action_by IS NOT NULL)",r->1,relay.tenantId(),relay.facilityId(),alert,event)).isPresent();
 }
 /** Notes that the message of this event is in somebody's inbox. A message that a later escalation replaced changes nothing. */
 void accepted(TrustedAccessContext relay,UUID alert,UUID event,String reference,Instant now){
  tx(c->SafetySql.exec(c,"UPDATE observation_alerts SET handoff_status='ACCEPTED',handoff_ref=?,handoff_at=? WHERE tenant_id=? AND facility_id=? AND alert_id=? AND handoff_event=? AND handoff_status='PENDING'",
   reference,now,relay.tenantId(),relay.facilityId(),alert,event));
 }
}
