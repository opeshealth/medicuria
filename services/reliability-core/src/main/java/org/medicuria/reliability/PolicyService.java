package org.medicuria.reliability;

import static org.medicuria.reliability.Db.m;

import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.reliability.Db.Reply;
import org.medicuria.reliability.domain.Domain.*;

/**
 * Backup/recovery objectives as facility-supplied, independently approved records, and a read-only posture
 * (backup freshness, restore-drill freshness, measured RPO/RTO against objectives). Nothing here performs, or
 * claims to have performed, a backup or restore; with no ACTIVE policy or no evidence the posture is UNKNOWN or STALE.
 */
@Service
public class PolicyService {
 final Db db;
 public PolicyService(Db db){this.db=db;}
 public record PolicyRequest(String basisRef,long rpoObjectiveSeconds,long rtoObjectiveSeconds,long maxVerifiedBackupAgeSeconds,long drillIntervalSeconds){}
 public record Transition(long expectedVersion){}

 static final String SEL="SELECT id,basis_ref,rpo_objective_seconds,rto_objective_seconds,max_verified_backup_age_seconds,drill_interval_seconds,status,created_by,approved_by,retired_by,version,created_at,updated_at FROM medicuria_reliability.backup_policies";

 /**
  * Drafts the hospital's backup rules: how much data and time may be lost, how old a backup may be and how often a restore is practised. Needs the
  * policy right.
  */
 public Reply create(Actor a,UUID cmd,PolicyRequest p){
  a.require(Perm.POLICY_MANAGE);ObservabilityService.req(p);
  if(p.basisRef()==null||p.basisRef().isBlank()||p.basisRef().length()>160||p.basisRef().strip().length()<3||p.rpoObjectiveSeconds()<=0||p.rtoObjectiveSeconds()<=0
     ||p.maxVerifiedBackupAgeSeconds()<=0||p.drillIntervalSeconds()<=0)throw new Violation("invalid_policy");
  return db.command(a,cmd,"POLICY_CREATE",p,()->{
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_reliability.backup_policies(id,cell_id,facility_id,basis_ref,rpo_objective_seconds,rto_objective_seconds,max_verified_backup_age_seconds,drill_interval_seconds,created_by) VALUES (?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),p.basisRef().trim(),p.rpoObjectiveSeconds(),p.rtoObjectiveSeconds(),p.maxVerifiedBackupAgeSeconds(),p.drillIntervalSeconds(),a.id());
   db.audit(a,cmd,"BACKUP_POLICY",id,"CREATE",null,"DRAFT",1,m());
   return new Reply(201,db.one(SEL+" WHERE id=?",id));
  });
 }
 /** Puts a draft in force. Needs the approve right, and another person than its author unless the hospital allows one (setting backup_policy_needs_second_person). */
 public Reply approve(Actor a,UUID cmd,UUID id,Transition t){
  a.require(Perm.POLICY_APPROVE);ObservabilityService.req(t);
  return db.command(a,cmd,"POLICY_APPROVE|"+id,t,()->{
   Map<String,Object> p=lock(id,t.expectedVersion());
   if(!"DRAFT".equals(p.get("status")))throw new Violation("invalid_transition");
   boolean alone=a.id().equals(p.get("createdBy"));
   if(alone&&!FacilitySettings.onePersonAllowed(db,"backup_policy_needs_second_person"))throw new Violation("approver_must_be_independent");
   db.jdbc.update("UPDATE medicuria_reliability.backup_policies SET status='ACTIVE',approved_by=?,version=version+1,updated_at=clock_timestamp() WHERE id=?",a.id(),id);
   db.audit(a,cmd,"BACKUP_POLICY",id,alone?"APPROVE_WITHOUT_SECOND_PERSON":"APPROVE","DRAFT","ACTIVE",t.expectedVersion()+1,m());
   return new Reply(200,db.one(SEL+" WHERE id=?",id));
  });
 }
 /** Takes backup rules out of force; the row is kept. */
 public Reply retire(Actor a,UUID cmd,UUID id,Transition t){
  a.require(Perm.POLICY_APPROVE);ObservabilityService.req(t);
  return db.command(a,cmd,"POLICY_RETIRE|"+id,t,()->{
   Map<String,Object> p=lock(id,t.expectedVersion());
   if(!"ACTIVE".equals(p.get("status")))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE medicuria_reliability.backup_policies SET status='RETIRED',retired_by=?,version=version+1,updated_at=clock_timestamp() WHERE id=?",a.id(),id);
   db.audit(a,cmd,"BACKUP_POLICY",id,"RETIRE","ACTIVE","RETIRED",t.expectedVersion()+1,m());
   return new Reply(200,db.one(SEL+" WHERE id=?",id));
  });
 }
 Map<String,Object> lock(UUID id,long expected){
  Map<String,Object> p=db.rows(SEL+" WHERE id=? FOR UPDATE",id).stream().findFirst().orElseThrow(()->new Violation("not_found"));
  if(((Number)p.get("version")).longValue()!=expected)throw new Violation("stale_version");
  return p;
 }
 public Map<String,Object> list(Actor a,int page,int size){
  a.require(Perm.BACKUP_READ);ObservabilityService.paging(page,size);
  return db.scoped(a,()->{
   long total=db.jdbc.queryForObject("SELECT count(*) FROM medicuria_reliability.backup_policies",Long.class);
   return db.pageOf(db.rows(SEL+" ORDER BY created_at DESC,id LIMIT ? OFFSET ?",size,(long)page*size),page,size,total);
  });
 }

 /** Pure: FRESH only when evidence exists and is within the limit; otherwise NONE (no evidence) or STALE. */
 public static String freshness(Instant evidenceAt,Duration limit,Instant now){
  if(evidenceAt==null)return "NONE";
  return evidenceAt.plus(limit).isBefore(now)?"STALE":"FRESH";
 }
 /** Read-only posture for this cell. OK requires an active policy, fresh verified backup, fresh drill, no objective breach and an evidenced recovery point. */
 public Map<String,Object> posture(Actor a){
  a.require(Perm.BACKUP_READ);
  return postureInternal(a);
 }
 /** Same posture without the read check; callers (the evaluator) enforce their own permission. */
 Map<String,Object> postureInternal(Actor a){
  return db.scoped(a,()->{
   Instant now=db.clock.instant();
   Optional<Map<String,Object>> pol=db.rows(SEL+" WHERE status='ACTIVE'").stream().findFirst();
   Map<String,Object> out=new LinkedHashMap<>();
   if(pol.isEmpty()){out.put("overall","UNKNOWN");out.put("reason","no_active_policy");return out;}
   Map<String,Object> p=pol.get();
   Instant lastBackup=latest("SELECT max(finished_at) AS t FROM medicuria_reliability.backups WHERE kind='FULL' AND status='VERIFIED' AND retention_until>?",java.sql.Timestamp.from(now));
   Instant lastDrill=latest("SELECT max(reopened_at) AS t FROM medicuria_reliability.recoveries WHERE exercise=true AND state='REOPENED'");
   String backup=freshness(lastBackup,Duration.ofSeconds(((Number)p.get("maxVerifiedBackupAgeSeconds")).longValue()),now);
   String drill=freshness(lastDrill,Duration.ofSeconds(((Number)p.get("drillIntervalSeconds")).longValue()),now);
   List<Map<String,Object>> ms=db.rows("SELECT "+RecoveryService.MEASURED+" ORDER BY m.measured_at DESC LIMIT 1");
   boolean rtoBreach=false;Boolean rpoBreach=null;                                        // null: the achieved recovery point is unknown, which is not a pass
   if(!ms.isEmpty()){
    Map<String,Object> x=ms.get(0);
    rtoBreach=((Number)x.get("rtoSeconds")).longValue()>((Number)p.get("rtoObjectiveSeconds")).longValue();
    if(x.get("rpoSeconds")!=null)rpoBreach=((Number)x.get("rpoSeconds")).longValue()>((Number)p.get("rpoObjectiveSeconds")).longValue();
   }
   out.put("policyId",p.get("id"));out.put("evaluatedAt",now.toString());
   out.put("backup",m("state",backup,"lastVerifiedFullAt",lastBackup==null?null:lastBackup.toString()));
   out.put("restoreDrill",m("state",drill,"lastReopenedExerciseAt",lastDrill==null?null:lastDrill.toString()));
   out.put("latestMeasurement",m("present",!ms.isEmpty(),"rtoBreached",rtoBreach,"rpoBreached",rpoBreach));
   out.put("overall","FRESH".equals(backup)&&"FRESH".equals(drill)&&!rtoBreach&&Boolean.FALSE.equals(rpoBreach)?"OK":"ATTENTION");
   return out;
  });
 }
 private Instant latest(String sql,Object... args){
  Map<String,Object> r=db.rows(sql,args).get(0);
  Object t=r.get("t");
  return t==null?null:Instant.parse((String)t);
 }
}
