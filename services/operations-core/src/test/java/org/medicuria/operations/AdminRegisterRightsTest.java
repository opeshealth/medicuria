package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/** Who may write in the administration registers. Every answer here comes before the database is asked, so none is needed; test values only. */
final class AdminRegisterRightsTest {
 private static final DriverManagerDataSource NONE=new DriverManagerDataSource("jdbc:postgresql://localhost:1/none");
 private static final String ROLE="medicuria_operations_runtime",OTHER=UUID.randomUUID().toString();
 private final AdminStepStore steps=new AdminStepStore(new JdbcTemplate(NONE),new DataSourceTransactionManager(NONE),JsonMapper.builder().build(),ROLE);
 private final AdminRecordStore records=new AdminRecordStore(new JdbcTemplate(NONE),new DataSourceTransactionManager(NONE),JsonMapper.builder().build(),ROLE);
 private static OperationWorkflow.Actor person(String... rights){return new OperationWorkflow.Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of(rights));}
 private static String refusal(Runnable r){return assertThrows(WorkflowViolation.class,r::run).getMessage();}
 private String keep(OperationWorkflow.Actor a,String ref,UUID subject,String reason){
  return refusal(()->steps.record(a,"reviews",ref,new AdminStepStore.NewStep(UUID.randomUUID(),"keep","OPEN",Map.of(),reason,subject)));
 }

 @Test void amendingADocumentIsNotKeepingTheRegisters(){
  var author=person("m31:read","m31:create","m31:amend","m31:sign","m31:print");
  assertEquals("capability_denied",keep(author,OTHER,UUID.fromString(OTHER),"Still needed"));
  assertEquals("capability_denied",refusal(()->records.correct(author,"reviews",OTHER,null)));
 }
 @Test void thoseWhoKeepTheRegistersAreLetThrough(){
  // The next check is the one that answers: the missing reason, the empty correction.
  for(var a:List.of(person("m31:amend","m31:retire"),person("m31:amend","m33:read"))){
   assertEquals("reason_required",keep(a,OTHER,UUID.fromString(OTHER),null));
   assertEquals("invalid_admin_record",refusal(()->records.correct(a,"reviews",OTHER,null)));
  }
  assertEquals("reason_required",keep(person("m33:access_review"),OTHER,UUID.fromString(OTHER),null));
  // Keeping the registers without the right to amend was never enough.
  assertEquals("capability_denied",keep(person("m31:retire","m33:read"),OTHER,UUID.fromString(OTHER),"Still needed"));
 }
 @Test void nobodyReviewsTheirOwnAccessWhateverTheySend(){
  var a=person("m33:access_review");
  assertEquals("self_review_denied",keep(a,OTHER,a.actor(),"Still needed"));
  assertEquals("self_review_denied",keep(a,a.actor().toString(),null,"Still needed"));
  assertEquals("self_review_denied",keep(a,a.actor().toString(),UUID.fromString(OTHER),"Still needed"));
 }
}
