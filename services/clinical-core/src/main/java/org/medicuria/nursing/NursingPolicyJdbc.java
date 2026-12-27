package org.medicuria.nursing;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.safety.SafetyAudit;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;

/**
 * M10 governed task-policy store (V080). EMPTY BY DEFAULT: no category, grace, criticality, escalation delay or verification mark is shipped.
 * A policy is PROPOSED with a cited source, activated or rejected by a DIFFERENT person, immutable once active, replaced only by a new version.
 * Until a category has an ACTIVE policy no task of that category can be created (never "no rule = allow").
 */
public final class NursingPolicyJdbc {
 public record Proposal(String categorySystem,String categoryCode,int graceSeconds,boolean critical,boolean requiresVerification,Integer escalateAfterSeconds,String sourceRef){}
 public record Result(UUID policyId,boolean replayed){}
 /** The ACTIVE policy snapshot a task is created under. */
 public record Active(UUID policyId,int version,int graceSeconds,boolean critical,boolean requiresVerification,Integer escalateAfterSeconds){}
 private final BedOccupancyJdbc.Connections connections;private final String authRef;
 public NursingPolicyJdbc(BedOccupancyJdbc.Connections connections,String authorizationRef){this.connections=Objects.requireNonNull(connections);this.authRef=NursingDb.authRef(authorizationRef);}

 private static void validate(Proposal p){
  if(p==null||p.categorySystem()==null||!NursingDb.SYSTEM.matcher(p.categorySystem()).matches()||p.categoryCode()==null||!NursingDb.CODE.matcher(p.categoryCode()).matches()||p.graceSeconds()<0||p.graceSeconds()>604800||p.sourceRef()==null||p.sourceRef().strip().length()<3||p.sourceRef().strip().length()>300)throw new Refused("invalid_policy");
  if(p.critical()!=(p.escalateAfterSeconds()!=null)||(p.escalateAfterSeconds()!=null&&(p.escalateAfterSeconds()<0||p.escalateAfterSeconds()>604800)))throw new Refused("invalid_policy");
 }

 /** Proposes the next version of a task category's policy. Needs nursing_policy:propose. It has no effect until it is activated. */
 public Result propose(TrustedAccessContext a,UUID command,Proposal p,Instant now){
  NursingDb.need(a,"nursing_policy:propose");validate(p);
  return NursingDb.tx(connections,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT policy_id,category_system,category_code,grace_seconds,is_critical,requires_verification,escalate_after_seconds,source_ref FROM nursing_task_policies WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(!p.categorySystem().equals(r.getString(2))||!p.categoryCode().equals(r.getString(3))||p.graceSeconds()!=r.getInt(4)||p.critical()!=r.getBoolean(5)||p.requiresVerification()!=r.getBoolean(6)
        ||!Objects.equals(p.escalateAfterSeconds(),r.getObject(7)==null?null:r.getInt(7))||!p.sourceRef().strip().equals(r.getString(8)))throw new Refused("command_id_reused");
     return new Result(r.getObject(1,UUID.class),true);
    }}
   }
   int version=1;
   try(PreparedStatement s=c.prepareStatement("SELECT COALESCE(max(version),0)+1 FROM nursing_task_policies WHERE category_system=? AND category_code=?")){
    s.setQueryTimeout(5);s.setString(1,p.categorySystem());s.setString(2,p.categoryCode());
    try(ResultSet r=s.executeQuery()){r.next();version=r.getInt(1);}
   }
   UUID id=UUID.randomUUID();
   NursingDb.exec(c,"INSERT INTO nursing_task_policies (tenant_id,facility_id,policy_id,command_id,category_system,category_code,version,grace_seconds,is_critical,requires_verification,escalate_after_seconds,source_ref,status,authorization_ref,proposed_by,proposed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'PROPOSED',?,?,?)",
    a.tenantId(),a.facilityId(),id,command,p.categorySystem(),p.categoryCode(),version,p.graceSeconds(),p.critical(),p.requiresVerification(),p.escalateAfterSeconds(),p.sourceRef().strip(),authRef,a.actorId(),now);
   NursingDb.outbox(c,a,"nursing_policy",id,1,"nursing_policy.proposed",command,authRef,null);
   return new Result(id,false);
  });
 }

 /** Maker-checker: activation or rejection by someone other than the proposer. Activating retires the previous ACTIVE version of the category in the same transaction. */
 public void review(TrustedAccessContext a,UUID policyId,boolean activate,String note,Instant now){
  NursingDb.need(a,"nursing_policy:review");
  if(note!=null&&(note.isBlank()||note.length()>300))throw new Refused("invalid_note");
  if(!activate&&note==null)throw new Refused("invalid_note");
  NursingDb.tx(connections,c->{
   String status,system,code;UUID proposer;
   try(PreparedStatement s=c.prepareStatement("SELECT status,proposed_by,category_system,category_code FROM nursing_task_policies WHERE policy_id=? FOR UPDATE")){
    s.setQueryTimeout(5);s.setObject(1,policyId);
    try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");status=r.getString(1);proposer=r.getObject(2,UUID.class);system=r.getString(3);code=r.getString(4);}
   }
   if(!"PROPOSED".equals(status))throw new Refused("policy_not_proposed");
   boolean alone=proposer.equals(a.actorId());
   if(alone&&WorkflowRules.on(c,a,WorkflowRule.NURSING_TASK_RULES_SECOND_PERSON))throw new Refused("maker_checker_violation");
   if(activate){
    NursingDb.exec(c,"UPDATE nursing_task_policies SET status='RETIRED',retired_by=?,retired_at=? WHERE category_system=? AND category_code=? AND status='ACTIVE'",a.actorId(),now,system,code);
   }
   if(NursingDb.exec(c,"UPDATE nursing_task_policies SET status=?,reviewed_by=?,reviewed_at=?,review_note=? WHERE policy_id=? AND status='PROPOSED'",activate?"ACTIVE":"REJECTED",a.actorId(),now,note==null?null:note.strip(),policyId)!=1)throw new Refused("policy_not_proposed");
   NursingDb.outbox(c,a,"nursing_policy",policyId,2,activate?"nursing_policy.activated":"nursing_policy.rejected",UUID.randomUUID(),authRef,null);
   if(alone)SafetyAudit.record(c,a,null,"M10","settings.task_rule_one_person",null,authRef,"OK",null);
   return null;
  });
 }

 /** Retires the policy in force. Needs nursing_policy:review. No new task of the category can be made until another one is active. */
 public void retire(TrustedAccessContext a,UUID policyId,Instant now){
  NursingDb.need(a,"nursing_policy:review");
  NursingDb.tx(connections,c->{
   String status;
   try(PreparedStatement s=c.prepareStatement("SELECT status FROM nursing_task_policies WHERE policy_id=? FOR UPDATE")){
    s.setQueryTimeout(5);s.setObject(1,policyId);try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");status=r.getString(1);}
   }
   if(!"ACTIVE".equals(status))throw new Refused("policy_not_active");
   if(NursingDb.exec(c,"UPDATE nursing_task_policies SET status='RETIRED',retired_by=?,retired_at=? WHERE policy_id=? AND status='ACTIVE'",a.actorId(),now,policyId)!=1)throw new Refused("policy_not_active");
   NursingDb.outbox(c,a,"nursing_policy",policyId,3,"nursing_policy.retired",UUID.randomUUID(),authRef,null);
   return null;
  });
 }

 /** The policies, every version. Needs nursing_policy:read; the reception desk may read them with its own right. */
 public List<Map<String,Object>> list(TrustedAccessContext a){
  // V1159: the reception desk picks the kind of a task it adds from this list (codes and rules only, no patient data)
  if(!a.capabilities().contains(NursingTaskJdbc.DESK))NursingDb.need(a,"nursing_policy:read");
  return NursingDb.tx(connections,c->{
   List<Map<String,Object>> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT policy_id,category_system,category_code,version,grace_seconds,is_critical,requires_verification,escalate_after_seconds,source_ref,status,proposed_by,proposed_at,reviewed_by,reviewed_at,review_note FROM nursing_task_policies ORDER BY category_system,category_code,version LIMIT 500")){
    s.setQueryTimeout(5);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     Map<String,Object> m=new LinkedHashMap<>();m.put("policyId",r.getString(1));m.put("categorySystem",r.getString(2));m.put("categoryCode",r.getString(3));m.put("version",r.getInt(4));m.put("graceSeconds",r.getInt(5));
     m.put("critical",r.getBoolean(6));m.put("requiresVerification",r.getBoolean(7));m.put("escalateAfterSeconds",r.getObject(8)==null?null:r.getInt(8));m.put("sourceRef",r.getString(9));m.put("status",r.getString(10));
     m.put("proposedBy",r.getString(11));m.put("proposedAt",NursingDb.iso(r,12));m.put("reviewedBy",r.getString(13));m.put("reviewedAt",NursingDb.iso(r,14));m.put("reviewNote",r.getString(15));out.add(m);
    }}
   }
   return out;
  });
 }

 /** The ACTIVE policy for a category inside an open transaction (task creation). Empty means: refuse. */
 static Optional<Active> active(Connection c,String system,String code) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT policy_id,version,grace_seconds,is_critical,requires_verification,escalate_after_seconds FROM nursing_task_policies WHERE category_system=? AND category_code=? AND status='ACTIVE'")){
   s.setQueryTimeout(5);s.setString(1,system);s.setString(2,code);
   try(ResultSet r=s.executeQuery()){
    if(!r.next())return Optional.empty();
    return Optional.of(new Active(r.getObject(1,UUID.class),r.getInt(2),r.getInt(3),r.getBoolean(4),r.getBoolean(5),r.getObject(6)==null?null:r.getInt(6)));
   }
  }
 }
}
