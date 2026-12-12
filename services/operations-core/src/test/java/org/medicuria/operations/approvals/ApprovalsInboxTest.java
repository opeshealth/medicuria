package org.medicuria.operations.approvals;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/** Pure rules of the pending-approvals inbox: which sources a caller sees, the limit, self-exclusion, ordering and admission union. */
final class ApprovalsInboxTest {
 private static final Map<String,String> OPEN=Map.of("MEDICURIA_M19_ENABLED","true","MEDICURIA_M19_AUTHORIZATION_REF","ISSUE-71/test-only-ref",
  "MEDICURIA_M15_ENABLED","true","MEDICURIA_M15_AUTHORIZATION_REF","ISSUE-71/test-only-ref");
 private static final UUID ME=UUID.randomUUID(),OTHER=UUID.randomUUID(),CELL=UUID.randomUUID(),FAC=UUID.randomUUID();

 private static Set<String> kinds(List<ApprovalsInbox.Source> s){Set<String> k=new HashSet<>();s.forEach(x->k.add(x.kind()));return k;}

 @Test void noPermissionSeesNothing(){
  assertTrue(ApprovalsInbox.sourcesFor(Set.of("m19:read","m22:read"),OPEN::get).isEmpty());
 }
 @Test void eachSourceNeedsItsOwnDecidePermission(){
  assertEquals(Set.of("M22_STOCK_ADJUSTMENT"),kinds(ApprovalsInbox.sourcesFor(Set.of("m22:adjust"),OPEN::get)));
  assertEquals(Set.of("M19_REFUND","M19_EXPENSE"),kinds(ApprovalsInbox.sourcesFor(Set.of("m19:refund_approve"),OPEN::get)));
  assertEquals(Set.of("M19_CONFIG_DRAFT"),kinds(ApprovalsInbox.sourcesFor(Set.of("m19:config_approve"),OPEN::get)));
  assertEquals(Set.of("M15_POLICY"),kinds(ApprovalsInbox.sourcesFor(Set.of("m15:policy_approve"),OPEN::get)));
 }
 @Test void darkModulesAreHidden(){
  Set<String> all=Set.of("m19:refund_approve","m15:policy_approve","m22:adjust");
  assertEquals(Set.of("M22_STOCK_ADJUSTMENT"),kinds(ApprovalsInbox.sourcesFor(all,k->null)));
  assertEquals(Set.of("M22_STOCK_ADJUSTMENT"),kinds(ApprovalsInbox.sourcesFor(all,Map.of("MEDICURIA_M19_ENABLED","true")::get)));
 }
 @Test void everySourceExcludesTheCallerInSql(){
  for(var s:ApprovalsInbox.SOURCES){
   assertTrue(s.sql().contains("IS DISTINCT FROM ?"),s.kind());
   assertTrue(s.sql().contains("cell_id=? AND facility_id=?"),s.kind());
   assertTrue(s.sql().endsWith("LIMIT ?"),s.kind());
   long params=s.sql().chars().filter(c->c=='?').count();
   assertEquals(s.extraCaller()?5:4,params,s.kind());
  }
 }
 @Test void limitBounds(){
  assertEquals(ApprovalsInbox.DEFAULT_LIMIT,ApprovalsInbox.limit(null));
  assertEquals(1,ApprovalsInbox.limit(1));
  assertEquals(ApprovalsInbox.MAX_LIMIT,ApprovalsInbox.limit(ApprovalsInbox.MAX_LIMIT));
  assertEquals("invalid_limit",assertThrows(WorkflowViolation.class,()->ApprovalsInbox.limit(0)).getMessage());
  assertEquals("invalid_limit",assertThrows(WorkflowViolation.class,()->ApprovalsInbox.limit(ApprovalsInbox.MAX_LIMIT+1)).getMessage());
 }
 private static ApprovalsInbox.Item item(String id,UUID by,String at){
  return new ApprovalsInbox.Item("M19","M19_REFUND",id,"t","d",by,Instant.parse(at),"m19.refund");
 }
 @Test void mergeDropsSelfOrdersOldestFirstAndCaps(){
  var r=ApprovalsInbox.merge(ME,List.of(item("b",OTHER,"2026-12-02T00:00:00Z"),item("mine",ME,"2026-12-01T00:00:00Z"),
   item("a",OTHER,"2026-12-01T00:00:00Z"),item("c",OTHER,"2026-12-03T00:00:00Z")),2);
  @SuppressWarnings("unchecked") var items=(List<Map<String,Object>>)r.get("items");
  assertEquals(List.of("a","b"),items.stream().map(m->m.get("id")).toList());
  assertEquals(3,r.get("total"));
  assertEquals(true,r.get("truncated"));
 }
 @Test void admissionUnitesOnlyTheSamePerson(){
  var a=new OperationWorkflow.Actor(ME,CELL,FAC,Set.of("m22:adjust"));
  var b=new OperationWorkflow.Actor(ME,CELL,FAC,Set.of("m19:refund_approve"));
  assertEquals(Set.of("m22:adjust","m19:refund_approve"),ApprovalsInboxApi.admit(()->a,()->b).permissions());
  var stranger=new OperationWorkflow.Actor(ME,CELL,UUID.randomUUID(),Set.of("m19:refund_approve"));
  assertEquals(Set.of("m22:adjust"),ApprovalsInboxApi.admit(()->a,()->stranger).permissions());
  assertEquals(b,ApprovalsInboxApi.admit(()->{throw new WorkflowViolation("workforce_grant_not_current");},()->b));
  assertEquals("workforce_grant_not_current",assertThrows(WorkflowViolation.class,()->ApprovalsInboxApi.admit(
   ()->{throw new WorkflowViolation("workforce_grant_not_current");},()->{throw new WorkflowViolation("identity_denied");})).getMessage());
 }
}
