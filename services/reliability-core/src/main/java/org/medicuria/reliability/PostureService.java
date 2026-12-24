package org.medicuria.reliability;

import static org.medicuria.reliability.Db.m;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.reliability.Db.Reply;
import org.medicuria.reliability.domain.Domain.*;

/**
 * Explicit (caller-scheduled) evaluation of the backup/restore-drill posture for the caller's cell. Nothing runs by itself.
 * Each failing condition is recorded once per (cell, facility, condition, window) and opens - or links to - a normal M40 incident,
 * with an audit event and an outbox event in the same transaction (the outbox is what M37 consumes). No threshold lives here:
 * conditions are derived from the ACTIVE, independently approved policy; with no active policy the condition is NO_ACTIVE_POLICY.
 */
@Service
public class PostureService {
 final Db db;
 final PolicyService policies;
 final IncidentService incidents;
 public PostureService(Db db,PolicyService policies,IncidentService incidents){this.db=db;this.policies=policies;this.incidents=incidents;}
 /** severity is an operational incident severity (SEV1..SEV4) chosen by the scheduler's owner; windowSeconds (>=60) is the idempotency window length. */
 public record EvaluationRequest(String severity,long windowSeconds){}

 static final Set<String> SEVERITIES=Set.of("SEV1","SEV2","SEV3","SEV4");
 static final String ALARM="SELECT id,policy_id,condition,window_key,window_seconds,outcome,incident_id,evaluated_by,evaluated_at FROM medicuria_reliability.posture_alarms";

 /** Pure: the failing conditions of a posture document, in a fixed order. */
 @SuppressWarnings("unchecked")
 public static List<String> conditions(Map<String,Object> posture){
  List<String> out=new ArrayList<>();
  if("UNKNOWN".equals(posture.get("overall"))){out.add("NO_ACTIVE_POLICY");return out;}
  String b=(String)((Map<String,Object>)posture.get("backup")).get("state");
  String d=(String)((Map<String,Object>)posture.get("restoreDrill")).get("state");
  Map<String,Object> ms=(Map<String,Object>)posture.get("latestMeasurement");
  if("NONE".equals(b))out.add("BACKUP_NONE");else if("STALE".equals(b))out.add("BACKUP_STALE");
  if("NONE".equals(d))out.add("DRILL_NONE");else if("STALE".equals(d))out.add("DRILL_STALE");
  if(Boolean.TRUE.equals(ms.get("rtoBreached")))out.add("RTO_BREACHED");
  if(Boolean.TRUE.equals(ms.get("rpoBreached")))out.add("RPO_BREACHED");
  if(Boolean.TRUE.equals(ms.get("present"))&&ms.get("rpoBreached")==null)out.add("RPO_UNKNOWN");
  return out;
 }
 /** Pure: start of the fixed window containing now, as an epoch-second string. */
 public static String windowKey(Instant now,long windowSeconds){
  return Long.toString(Math.floorDiv(now.getEpochSecond(),windowSeconds)*windowSeconds);
 }

 /**
  * Compares the backups with the rules in force and opens an incident for each thing that is wrong. A condition is recorded once in each time window,
  * and while its incident is open a new alarm joins it instead of opening another.
  */
 public Reply evaluate(Actor a,UUID cmd,EvaluationRequest r){
  a.require(Perm.POSTURE_EVALUATE);ObservabilityService.req(r);
  if(r.severity()==null||!SEVERITIES.contains(r.severity())||r.windowSeconds()<60||r.windowSeconds()>31_536_000L)throw new Violation("invalid_evaluation");
  return db.command(a,cmd,"POSTURE_EVALUATE",r,()->{
   Instant now=db.clock.instant();
   Map<String,Object> posture=policies.postureInternal(a);
   Object policyId=posture.get("policyId");
   String window=windowKey(now,r.windowSeconds());
   List<Map<String,Object>> results=new ArrayList<>();
   for(String cond:conditions(posture)){
    List<Map<String,Object>> seen=db.rows(ALARM+" WHERE condition=? AND window_key=?",cond,window);
    if(!seen.isEmpty()){results.add(m("condition",cond,"windowKey",window,"outcome","ALREADY_RECORDED","incidentId",seen.get(0).get("incidentId")));continue;}
    // an earlier alarm of the same condition whose incident is still unresolved: link instead of opening a second incident
    List<Map<String,Object>> open=db.rows("SELECT a.incident_id FROM medicuria_reliability.posture_alarms a JOIN medicuria_reliability.incidents i ON i.cell_id=a.cell_id AND i.facility_id=a.facility_id AND i.id=a.incident_id "+
     "WHERE a.condition=? AND i.status<>'RESOLVED' ORDER BY a.evaluated_at DESC,a.id LIMIT 1",cond);
    UUID alarm=UUID.randomUUID(),incident;String outcome;
    if(open.isEmpty()){
     incident=UUID.randomUUID();outcome="RAISED";
     long number=db.jdbc.queryForObject("SELECT nextval('medicuria_reliability.incident_number')",Long.class);
     db.jdbc.update("INSERT INTO medicuria_reliability.incidents(id,cell_id,facility_id,number,title,severity,status,service_id,impact,created_by,declared_at,version) VALUES (?,?,?,?,?,?,'OPEN',NULL,?,?,?,1)",
      incident,a.cell(),a.facility(),number,"Backup posture: "+cond,r.severity(),impactOf(cond),a.id(),Timestamp.from(now));
     incidents.line(a,incident,"DECLARED","Backup posture condition "+cond+" (window "+window+")");
     db.audit(a,cmd,"INCIDENT",incident,"DECLARE",null,"OPEN",1,m("severity",r.severity(),"source","posture_evaluator"));
    }else{incident=(UUID)open.get(0).get("incidentId");outcome="LINKED";}
    db.jdbc.update("INSERT INTO medicuria_reliability.posture_alarms(id,cell_id,facility_id,policy_id,condition,window_key,window_seconds,outcome,incident_id,evaluated_by,evaluated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
     alarm,a.cell(),a.facility(),policyId,cond,window,r.windowSeconds(),outcome,incident,a.id(),Timestamp.from(now));
    db.audit(a,cmd,"POSTURE_ALARM",alarm,"RAISED".equals(outcome)?"RAISE":"LINK",null,cond,1,m("windowKey",window,"incidentId",incident.toString(),"outcome",outcome));
    results.add(m("condition",cond,"windowKey",window,"outcome",outcome,"incidentId",incident,"alarmId",alarm));
   }
   return new Reply(200,m("evaluatedAt",now.toString(),"overall",posture.get("overall"),"windowKey",window,"conditions",results,"posture",posture));
  });
 }
 /** The sentence written in the incident for each condition. */
 static String impactOf(String c){
  return switch(c){
   case "NO_ACTIVE_POLICY"->"No approved backup/recovery policy is active for this cell, so backup posture cannot be assessed.";
   case "BACKUP_NONE"->"No verified full backup within retention exists for this cell.";
   case "BACKUP_STALE"->"The latest verified full backup is older than the approved maximum age.";
   case "DRILL_NONE"->"No reopened restore exercise exists for this cell.";
   case "DRILL_STALE"->"The latest reopened restore exercise is older than the approved drill interval.";
   case "RTO_BREACHED"->"The latest measured recovery time exceeds the approved objective.";
   case "RPO_UNKNOWN"->"The latest recovery has no usable evidence of the last recovered transaction, so its recovery point is unknown.";
   default->"The latest measured recovery point exceeds the approved objective.";
  };
 }
 public Map<String,Object> alarms(Actor a,int page,int size){
  a.require(Perm.BACKUP_READ);ObservabilityService.paging(page,size);
  return db.scoped(a,()->{
   long total=db.jdbc.queryForObject("SELECT count(*) FROM medicuria_reliability.posture_alarms",Long.class);
   return db.pageOf(db.rows(ALARM+" ORDER BY evaluated_at DESC,id LIMIT ? OFFSET ?",size,(long)page*size),page,size,total);
  });
 }
}
