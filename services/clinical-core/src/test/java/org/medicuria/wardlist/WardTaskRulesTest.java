package org.medicuria.wardlist;

import java.nio.file.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/** V661 ward task rules without a database: permission and shape refusals before any SQL; Java bounds equal the V661 CHECKs. Synthetic ids. */
public final class WardTaskRulesTest {
 static int n;static void ok(boolean b,String m){if(!b)throw new AssertionError(m);n++;}
 static String refused(Runnable r){try{r.run();return null;}catch(WardListSettings.Refused e){return e.code();}}
 public static void main(String[] args)throws Exception{
  var t=UUID.randomUUID();var f=UUID.randomUUID();var u=UUID.randomUUID();
  var reader=new TrustedAccessContext(t,f,u,Set.of("bed:read"),Set.of());
  var admin=new TrustedAccessContext(t,f,u,Set.of("clinical:workflow_rules"),Set.of());
  var cmd=UUID.randomUUID();var good=new WardTaskRules.Proposal("WOUND_CARE",60,true,30,true,"Policy NUR-12");
  ok("permission_denied".equals(refused(()->WardTaskRules.checkProposal(reader,cmd,good))),"reader cannot propose");
  ok(refused(()->WardTaskRules.checkProposal(admin,cmd,good))==null,"admin may propose");
  ok("invalid_settings".equals(refused(()->WardTaskRules.checkProposal(admin,cmd,new WardTaskRules.Proposal("wound",60,false,null,false,"P")))),"category shape");
  ok("invalid_settings".equals(refused(()->WardTaskRules.checkProposal(admin,cmd,new WardTaskRules.Proposal("WOUND",0,false,null,false,"P")))),"minutes >= 1");
  ok("invalid_settings".equals(refused(()->WardTaskRules.checkProposal(admin,cmd,new WardTaskRules.Proposal("WOUND",10081,false,null,false,"P")))),"minutes <= one week");
  ok("invalid_settings".equals(refused(()->WardTaskRules.checkProposal(admin,cmd,new WardTaskRules.Proposal("WOUND",60,true,null,false,"P")))),"critical needs escalation minutes");
  ok("invalid_settings".equals(refused(()->WardTaskRules.checkProposal(admin,cmd,new WardTaskRules.Proposal("WOUND",60,false,null,false," ")))),"policy required");
  ok("invalid_settings".equals(refused(()->WardTaskRules.checkDecision(admin,cmd,UUID.randomUUID(),1,"MAYBE"))),"decision closed list");
  ok("permission_denied".equals(refused(()->WardTaskRules.checkDecision(reader,cmd,UUID.randomUUID(),1,"APPROVE"))),"reader cannot approve");
  ok("invalid_settings".equals(refused(()->WardTaskRules.checkRetire(admin,cmd,UUID.randomUUID(),1," "))),"retire needs a reason");
  try{WardTaskRules.propose(null,reader,cmd,good,Instant.EPOCH);throw new AssertionError("expected refusal");}catch(WardListSettings.Refused e){ok(true,"no SQL on refusal");}
  ok(WardTaskRulesHttpHandler.handles("/api/v1/clinical/adt/ward-task-rules")&&WardTaskRulesHttpHandler.handles("/api/v1/clinical/adt/ward-task-rules/"+UUID.randomUUID()+"/retire")
    &&!WardTaskRulesHttpHandler.handles("/api/v1/clinical/adt/ward-task-rules/x/retire"),"routes");
  ok(WardListSettingsHttpHandler.handles("/api/v1/clinical/adt/ward-task-rules"),"shared mount dispatches task rules");
  Path sql=null;for(Path p:List.of(Paths.get("db/migration/V661__m04_ward_task_rules.sql"),Paths.get("services/clinical-core/db/migration/V661__m04_ward_task_rules.sql")))if(Files.isRegularFile(p))sql=p;
  String s=Files.readString(Objects.requireNonNull(sql));
  ok(s.contains("BETWEEN 1 AND "+WardTaskRules.MAX_MINUTES)&&s.contains("decided_by <> proposed_by"),"V661 bounds and no self-approval");
  System.out.println("WardTaskRulesTest "+n+" checks passed");
 }
}
