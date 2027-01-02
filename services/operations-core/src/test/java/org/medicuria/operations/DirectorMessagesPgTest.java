package org.medicuria.operations;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/**
 * What the director sends really reaches the people concerned: announcements, actions, questions, decisions and the acting director, with the real M37
 * inbox on PostgreSQL through the restricted runtime role. Test values only.
 */
final class DirectorMessagesPgTest {
 private final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),director=UUID.randomUUID(),nurse=UUID.randomUUID(),pharmacist=UUID.randomUUID(),second=UUID.randomUUID();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private final JsonMapper json=JsonMapper.builder().build();
 private final DataSource ds=new DriverManagerDataSource(String.valueOf(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL")),
  System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private final JdbcTemplate jdbc=new JdbcTemplate(ds);
 private final OperationsStore store=new OperationsStore(jdbc,json,new DataSourceTransactionManager(ds),"medicuria_operations_runtime");
 private final NotificationDeliveryService m37=new NotificationDeliveryService(store,jdbc,new OperationsConnectorService(store,jdbc),new NotificationDispatcher(){
   public String provider(){return "none";}
   public DispatchResult dispatch(DispatchRequest r){throw new AssertionError("an internal message never leaves the hospital");}
  },new NotificationRetryPolicy(Duration.ofSeconds(30),Duration.ofMinutes(30),()->0.5),new NotificationRateLimiter(store,jdbc,20),json,Clock.systemUTC(),1000,1000,1000,(a,b,c)->{throw new AssertionError("no outside address is looked up");});
 private final DirectorGovernance gov=new DirectorGovernance(store,jdbc,json,m37,m37,"Africa/Douala");
 private OperationWorkflow.Actor as(UUID who,String...p){return new OperationWorkflow.Actor(who,cell,fac,Set.of(p));}
 private OperationWorkflow.Actor dir(){return as(director,"gov:director","gov:read","gov:actions_manage","gov:budget_manage","m21:approve","m22:disposal_approve","m37:inbox");}
 private static Map<String,Object> m(Object...kv){Map<String,Object> x=new HashMap<>();for(int i=0;i<kv.length;i+=2)x.put((String)kv[i],kv[i+1]);return x;}
 private static void denied(String code,Runnable r){assertEquals(code,assertThrows(WorkflowViolation.class,r::run).getMessage());}
 private JdbcTemplate admin(){
  var j=new JdbcTemplate(new SingleConnectionDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD"),true));
  j.queryForObject("SELECT set_config('medicuria.cell',?,false)||set_config('medicuria.facility',?,false)",String.class,cell.toString(),fac.toString());return j;
 }
 private void staff(UUID who,String job){
  admin().update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
   "VALUES(?,?,?,1,ARRAY['m37:inbox'],true,now()-interval '1 hour',now()+interval '1 day',now()+interval '1 day',?,'test')",cell,fac,who,UUID.randomUUID());
  if(job!=null)admin().update("INSERT INTO medicuria_operations.staff_job_holders(cell_id,facility_id,actor_id,profile_code,source_ref,ends_at) VALUES(?,?,?,?,'job-assignment',now()+interval '1 day')",cell,fac,who,job);
 }
 @SuppressWarnings("unchecked")
 private static List<Map<String,Object>> items(Map<String,Object> page){return (List<Map<String,Object>>)page.get("items");}
 private List<String> titles(UUID who){
  return admin().queryForList("SELECT i.fields->>'title' FROM medicuria_operations.items i JOIN medicuria_operations.notification_jobs j ON j.item_id=i.id WHERE i.cell_id=? AND i.facility_id=? AND "+
   "(j.recipient_ref=? OR EXISTS(SELECT 1 FROM medicuria_operations.notification_role_deliveries d WHERE d.item_id=i.id AND d.staff_ref=?)) ORDER BY i.created_at",String.class,cell,fac,"staff:"+who,who);
 }
 private String today(int plus){return LocalDate.now(java.time.ZoneId.of("Africa/Douala")).plusDays(plus).toString();}

 @Test void anAnnouncementReachesEverybodyOnceAndCountsItsReaders(){
  ready();staff(director,"JOB_HOSPITAL_DIRECTOR");staff(nurse,"JOB_NURSE");staff(pharmacist,"JOB_PHARMACIST");
  UUID cmd=UUID.randomUUID();var body=m("commandId",cmd,"title","Water cut","body","No water tomorrow morning.","audience","ALL_STAFF");
  assertEquals(2,gov.announce(dir(),body).get("recipients"),"everybody but the sender");
  gov.announce(dir(),body);
  assertEquals(List.of("Water cut"),titles(nurse),"a retry sends nothing twice");
  assertEquals(List.of(),titles(director));
  var row=items(gov.announcements(dir(),10)).getFirst();
  assertEquals(2,row.get("recipients"));assertEquals(0,row.get("readBy"));
  UUID message=admin().queryForObject("SELECT message_id FROM medicuria_operations.gov_announcements WHERE facility_id=?",UUID.class,fac);
  var inbox=m37.inbox(as(nurse,"m37:inbox"),null,null,50);
  assertTrue(String.valueOf(inbox).contains("No water tomorrow morning."),"the inbox shows the text");
  m37.markRead(as(nurse,"m37:inbox"),List.of(message));
  assertEquals(1,items(gov.announcements(dir(),10)).getFirst().get("readBy"));
  assertNull(admin().queryForObject("SELECT ack_deadline_at FROM medicuria_operations.notification_jobs WHERE item_id=?",java.sql.Timestamp.class,message),"never raised as an unanswered alert");
 }
 @Test void anAnnouncementIsNotForwardedAndAMessageOnlyToSomebodyWithAnInbox(){
  ready();staff(nurse,"JOB_NURSE");staff(pharmacist,"JOB_PHARMACIST");
  gov.announce(dir(),m("commandId",UUID.randomUUID(),"title","Notice","body","Text","audience","ALL_STAFF"));
  UUID notice=admin().queryForObject("SELECT message_id FROM medicuria_operations.gov_announcements WHERE facility_id=?",UUID.class,fac);
  denied("announcement_not_forwarded",()->m37.forward(as(nurse,"m37:inbox"),notice,UUID.randomUUID(),pharmacist,"synthetic reason"));
  UUID own=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) VALUES(?,?,?,'M37','MESSAGE','DELIVERED',1,?,?,'{\"title\":\"Synthetic\",\"severity\":\"HIGH\"}'::jsonb)",own,cell,fac,director,director);
  admin().update("INSERT INTO medicuria_operations.notification_jobs(cell_id,facility_id,item_id,recipient_ref,template_ref,channel,state,created_at) VALUES(?,?,?,?,'staff-message','internal','DELIVERED',now())",cell,fac,own,"staff:"+nurse);
  denied("recipient_unresolved",()->m37.forward(as(nurse,"m37:inbox"),own,UUID.randomUUID(),UUID.randomUUID(),"synthetic reason"));
  assertEquals("staff:"+pharmacist,m37.forward(as(nurse,"m37:inbox"),own,UUID.randomUUID(),pharmacist,"synthetic reason").get("to"));
 }
 @Test void oneAcknowledgementDoesNotCloseAnAnnouncementForTheOthers(){
  ready();staff(nurse,"JOB_NURSE");staff(pharmacist,"JOB_PHARMACIST");
  gov.announce(dir(),m("commandId",UUID.randomUUID(),"title","Notice","body","Text","audience","ALL_STAFF"));
  UUID message=admin().queryForObject("SELECT message_id FROM medicuria_operations.gov_announcements WHERE facility_id=?",UUID.class,fac);
  m37.acknowledge(as(nurse,"m37:inbox","m37:acknowledge"),message);
  assertEquals("DELIVERED",admin().queryForObject("SELECT state FROM medicuria_operations.notification_jobs WHERE item_id=?",String.class,message));
  assertEquals(1,items(gov.announcements(dir(),10)).getFirst().get("readBy"));
 }
 @Test void aGroupIsTheHoldersOfItsJobsAndAnEmptyOneIsRefused(){
  ready();staff(nurse,"JOB_NURSE");staff(pharmacist,"JOB_PHARMACIST");
  gov.announce(dir(),m("commandId",UUID.randomUUID(),"title","Pharmacy only","body","Text","audience","PHA"));
  assertEquals(List.of("Pharmacy only"),titles(pharmacist));assertEquals(List.of(),titles(nurse));
  denied("audience_has_nobody",()->gov.announce(dir(),m("commandId",UUID.randomUUID(),"title","To nobody","body","Text","audience","IMG")));
  assertEquals(1,items(gov.announcements(dir(),10)).size(),"nothing is stored when nobody is reached");
  var groups=items(gov.audiences(dir()));
  assertEquals(1,groups.stream().filter(g->"PHA".equals(g.get("code"))).findFirst().orElseThrow().get("people"));
  denied("capability_denied",()->gov.audiences(as(nurse,"gov:read")));
  // The hospital chooses other jobs for the group, in the setting that says who answers.
  m37.putAlertCover(as(second,"m37:approve"),Map.of("STAFF_PHA",List.of("JOB_NURSE")),List.of("JOB_DOCTOR"),0);
  var cover=m37.getAlertCover(as(second,"m37:deliver")).otherRoles();
  assertEquals(List.of("JOB_NURSE"),cover.stream().filter(r->"STAFF_PHA".equals(r.role())).findFirst().orElseThrow().jobs());
  assertTrue(cover.stream().anyMatch(r->"PATIENT_PORTAL_DESK".equals(r.role())&&List.of("JOB_RECORDS_OFFICER").equals(r.jobs())));
  gov.announce(dir(),m("commandId",UUID.randomUUID(),"title","New group","body","Text","audience","PHA"));
  assertEquals(List.of("New group"),titles(nurse));
 }
 @Test void textTypedOnSeveralLinesIsAcceptedAndOtherControlCharactersAreNot(){
  ready();staff(nurse,"JOB_NURSE");
  gov.announce(dir(),m("commandId",UUID.randomUUID(),"title","Lines","body","First line\r\n\nSecond line","audience","ALL_STAFF"));
  assertTrue(String.valueOf(m37.inbox(as(nurse,"m37:inbox"),null,null,50)).contains("First line Second line"));
 }
 @Test void aLongAnnouncementArrivesWhole(){
  ready();staff(nurse,"JOB_NURSE");
  String body="word ".repeat(700).strip();
  gov.announce(dir(),m("commandId",UUID.randomUUID(),"title","Long","body",body,"audience","ALL_STAFF"));
  assertEquals(2,titles(nurse).size());
  assertEquals(body,String.join(" ",NotificationDeliveryService.parts(body)));
 }
 @Test void aPersonIsToldOfTheirActionReadsItAndTheGiverHearsTheResult(){
  ready();
  denied("due_in_past",()->gov.giveAction(dir(),m("commandId",UUID.randomUUID(),"title","Count beds","ownerId",nurse.toString(),"dueOn",today(-1))));
  UUID cmd=UUID.randomUUID();var give=m("commandId",cmd,"title","Count beds","ownerId",nurse.toString(),"dueOn",today(3));
  UUID id=UUID.fromString((String)gov.giveAction(dir(),give).get("id"));gov.giveAction(dir(),give);
  assertEquals(1,titles(nurse).size(),"told once");
  var mine=items(gov.myActions(as(nurse),null,10));
  assertEquals("Count beds",mine.getFirst().get("title"));assertEquals(false,mine.getFirst().get("needsAnswer"));
  assertTrue(items(gov.myActions(as(pharmacist),null,10)).isEmpty(),"only your own");
  gov.markDone(as(nurse),id,m("commandId",UUID.randomUUID(),"expectedVersion",1));
  assertEquals(1,titles(director).size());
  assertEquals("DONE",items(gov.myActions(as(nurse),"DONE",10)).getFirst().get("state"));
 }
 @Test void aQuestionIsAnsweredByThePersonAskedAndShownOnTheItem(){
  ready();String ref="M21:REQUISITION:"+UUID.randomUUID(),question="Why "+"so many ".repeat(40)+"beds?";
  UUID id=UUID.fromString((String)gov.requestInfo(dir(),m("commandId",UUID.randomUUID(),"requesterId",nurse.toString(),"subjectRef",ref,"question",question)).get("id"));
  assertEquals(1,titles(nurse).size());
  var mine=items(gov.myActions(as(nurse),"OPEN",10)).getFirst();
  assertEquals(question,mine.get("question"),"the whole question");assertEquals(true,mine.get("needsAnswer"));
  denied("answer_required",()->gov.markDone(as(nurse),id,m("commandId",UUID.randomUUID(),"expectedVersion",1)));
  gov.markDone(as(nurse),id,m("commandId",UUID.randomUUID(),"expectedVersion",1,"note","Two wards share them."));
  assertEquals("Two wards share them.",items(gov.actionsFor(dir(),ref)).getFirst().get("doneNote"));
  assertEquals(1,titles(director).size());
 }
 @Test void oneActingDirectorAtATimeAndTheyAreTold(){
  ready();
  denied("period_in_past",()->gov.delegate(dir(),m("commandId",UUID.randomUUID(),"delegateId",second.toString(),"startsOn",today(-5),"endsOn",today(-1))));
  UUID id=UUID.fromString((String)gov.delegate(dir(),m("commandId",UUID.randomUUID(),"delegateId",second.toString(),"startsOn",today(2),"endsOn",today(6))).get("id"));
  assertEquals("UPCOMING",items(gov.delegations(dir(),10)).getFirst().get("state"));
  denied("delegation_overlaps",()->gov.delegate(dir(),m("commandId",UUID.randomUUID(),"delegateId",nurse.toString(),"startsOn",today(6),"endsOn",today(9))));
  assertTrue(assertThrows(RuntimeException.class,()->store.scoped(dir(),()->jdbc.update("INSERT INTO medicuria_operations.gov_delegations(cell_id,facility_id,delegation_id,delegate_id,starts_on,ends_on,created_by) "+
   "VALUES(?,?,?,?,?::date,?::date,?)",cell,fac,UUID.randomUUID(),nurse,today(3),today(4),director))).getMessage().contains("gov_delegation_overlaps"),"the database refuses it too");
  gov.endDelegation(dir(),id,m("commandId",UUID.randomUUID(),"expectedVersion",1));
  assertEquals(2,titles(second).size(),"named and ended");
  assertNotNull(gov.delegate(dir(),m("commandId",UUID.randomUUID(),"delegateId",nurse.toString(),"startsOn",today(0),"endsOn",today(9))).get("id"),"an ended one no longer counts");
 }
 /** The administrators are told of the earlier naming and of its early end, on the page of that person. */
 @Test void theAdministratorsAreToldOfTheEarlierNaming(){
  ready();UUID it=UUID.randomUUID();staff(it,"JOB_IT_ADMINISTRATOR");staff(second,"JOB_DOCTOR");
  UUID cmd=UUID.randomUUID();var named=m("commandId",cmd,"delegateId",second.toString(),"startsOn",today(0),"endsOn",today(3));
  UUID id=UUID.fromString((String)gov.delegate(dir(),named).get("id"));gov.delegate(dir(),named);
  // A message to a job is given to its holders by the delivery run, as on the server.
  m37.dispatchBatch(as(UUID.randomUUID(),"m37:deliver"),10);
  var inbox=m37.inbox(as(it,"m37:inbox"),null,null,50);
  assertEquals(1,inbox.size(),"once, also after a retry");
  assertEquals("/workforce/access/workforce-accounts?record="+second,inbox.getFirst().get("deep_link"));
  assertTrue(String.valueOf(inbox.getFirst().get("title")).startsWith("An acting director is named until "));
  gov.endDelegation(dir(),id,m("commandId",UUID.randomUUID(),"expectedVersion",1));
  m37.dispatchBatch(as(UUID.randomUUID(),"m37:deliver"),10);
  assertEquals(2,m37.inbox(as(it,"m37:inbox"),null,null,50).size());
 }
 /** Whoever stands in is told of the decisions they were given, with the director, and of nothing else that is for the director. */
 @Test void whoStandsInReceivesOnlyWhatTheyDecide(){
  ready();UUID leave=UUID.randomUUID(),rules=UUID.randomUUID(),other=UUID.randomUUID();
  staff(director,"JOB_HOSPITAL_DIRECTOR");staff(leave,"JOB_STAND_IN_LEAVE");staff(rules,"JOB_STAND_IN_HOSPITAL_RULES");staff(other,"JOB_DOCTOR");
  java.util.function.ToIntFunction<UUID> got=who->{m37.dispatchBatch(as(UUID.randomUUID(),"m37:deliver"),20);return m37.inbox(as(who,"m37:inbox"),null,null,50).size();};
  m37.tellManagement(as(second,"m37:inbox"),"GOV",UUID.randomUUID(),"Synthetic fault","Synthetic");
  m37.compose(as(second,"m37:create"),UUID.randomUUID(),"role:JOB_HOSPITAL_DIRECTOR","For the director alone","Synthetic","MEDIUM","en");
  assertEquals(2,got.applyAsInt(director));assertEquals(0,got.applyAsInt(leave));assertEquals(0,got.applyAsInt(rules));
  m37.compose(as(second,"m37:create"),UUID.randomUUID(),"role:JOB_STAND_IN_LEAVE","Leave waits","Synthetic","MEDIUM","en");
  assertEquals(3,got.applyAsInt(director));assertEquals(1,got.applyAsInt(leave));assertEquals(0,got.applyAsInt(rules));
  UUID command=UUID.randomUUID();
  for(int i=0;i<2;i++)m37.tellManagement(as(second,"m37:inbox"),"M29",command,"A change of the settings waits","Synthetic");
  assertEquals(4,got.applyAsInt(director));assertEquals(1,got.applyAsInt(leave));assertEquals(1,got.applyAsInt(rules));
  assertEquals(0,got.applyAsInt(other));
 }
 /** Nobody stands in for it: the message is the director's, and never waits for a stand-in who does not exist. Nobody is the director: the stand-in is told. */
 @Test void aDecisionReachesTheDirectorWithoutAStandInAndTheStandInWithoutADirector(){
  ready();UUID standIn=UUID.randomUUID();staff(director,"JOB_HOSPITAL_DIRECTOR");
  m37.compose(as(second,"m37:create"),UUID.randomUUID(),"role:JOB_STAND_IN_PAYROLL","Payroll waits","Synthetic","MEDIUM","en");
  m37.dispatchBatch(as(UUID.randomUUID(),"m37:deliver"),10);
  assertEquals(1,m37.inbox(as(director,"m37:inbox"),null,null,50).size());
  staff(standIn,"JOB_STAND_IN_PURCHASES");
  admin().update("UPDATE medicuria_operations.staff_job_holders SET ends_at=now()-interval '1 minute' WHERE actor_id=?",director);
  m37.compose(as(second,"m37:create"),UUID.randomUUID(),"role:JOB_STAND_IN_PURCHASES","Purchase waits","Synthetic","MEDIUM","en");
  m37.dispatchBatch(as(UUID.randomUUID(),"m37:deliver"),10);
  assertEquals(1,m37.inbox(as(standIn,"m37:inbox"),null,null,50).size());
 }
 @Test void theAccountIsReadByItsOwnRightAndAddedUpPerCurrency(){
  ready();
  denied("date_in_future",()->entry("ADVANCE",1,"XAF",today(1)));
  entry("ADVANCE",5_000,"XAF",today(-40));
  String wrong=entry("ADVANCE",10_000,"XAF",today(-3));
  gov.recordEntry(dir(),m("commandId",UUID.randomUUID(),"kind","ADVANCE","correctsEntryId",wrong,"amountMinor",8_000,"currency","XAF","entryOn",today(-3),"note","Right amount"));
  entry("REPAYMENT",2_000,"XAF",today(-2));entry("EXPENSE",3_000,"XAF",today(-1));entry("REIMBURSEMENT",1_000,"XAF",today(0));entry("EXPENSE",70,"EUR",today(-1));
  denied("capability_denied",()->gov.accountEntries(as(nurse,"gov:read"),10));
  assertEquals(7L,gov.accountEntries(as(nurse,"gov:account_read"),2,0).get("total"));
  assertEquals(false,items(gov.accountEntries(dir(),1)).getFirst().get("secondPersonRequired"));
  assertNotNull(gov.accountEntry(dir(),UUID.fromString(wrong)).get("replacedByEntryId"));
  var s=gov.accountStatement(dir(),LocalDate.parse(today(-10)),LocalDate.parse(today(0)));
  @SuppressWarnings("unchecked") var rows=(List<Map<String,Object>>)s.get("currencies");
  var xaf=rows.stream().filter(r->"XAF".equals(String.valueOf(r.get("currency")).trim())).findFirst().orElseThrow();
  assertEquals(5_000L,xaf.get("openingMinor"));assertEquals(8_000L,xaf.get("advanceMinor"),"the replaced entry does not count");
  assertEquals(5_000L+8_000-2_000-3_000+1_000,xaf.get("closingMinor"));
  assertEquals(2,rows.size());assertEquals(5,((List<?>)s.get("entries")).size());
 }
 private String entry(String kind,long amount,String currency,String on){
  return (String)gov.recordEntry(dir(),m("commandId",UUID.randomUUID(),"kind",kind,"amountMinor",amount,"currency",currency,"entryOn",on,"note","Test entry")).get("id");
 }

 // ---------------------------------------------------------------- decisions on purchases and stock
 private UUID requisition(long amount){
  UUID id=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) VALUES(?,?,?,'M21','REQUISITION','SUBMITTED',2,?,?,?::jsonb)",
   id,cell,fac,nurse,nurse,"{\"title\":\"Ten beds\",\"amountMinor\":"+amount+",\"currency\":\"XAF\",\"costCentre\":\"WARDS\"}");
  return id;
 }
 private ApprovalsInbox inbox(){return new ApprovalsInbox(store,jdbc,List.of(),new HrPendingDecisions("",json,4000));}
 private ProcurementDecisions purchases(){return new ProcurementDecisions(store,jdbc,m37);}
 private List<Map<String,Object>> decided(){return items(inbox().decisions(dir(),Instant.now().minusSeconds(3600),Instant.now().plusSeconds(60)));}

 @Test void aRefusedPurchaseKeepsItsReasonAndThePersonWhoAskedIsToldOnce(){
  ready();UUID id=requisition(900);UUID cmd=UUID.randomUUID();
  var step=new OperationsApi.TransitionItem("REJECT",2L,Map.of("decisionNote","Buy five first."),cmd);
  var done=purchases().decide(dir(),id,step);
  assertEquals("REJECTED",done.status());assertEquals("Buy five first.",done.fields().get("decisionNote"));
  purchases().decide(dir(),id,step);
  assertEquals(1,titles(nurse).size(),"told once");
  var row=decided().stream().filter(r->id.toString().equals(r.get("id"))).findFirst().orElseThrow();
  assertEquals("REJECTED",row.get("decision"));assertEquals("Buy five first.",row.get("note"));assertEquals(900L,row.get("amountMinor"));assertEquals(nurse.toString(),row.get("requestedBy"));
 }
 @Test void aDecisionWithoutAReasonStillWorksAndTheReasonBelongsToTheDecisionOnly(){
  ready();
  assertEquals("REJECTED",purchases().decide(dir(),requisition(900),new OperationsApi.TransitionItem("REJECT",2L,Map.of(),UUID.randomUUID())).status());
  denied("invalid_decision_note",()->OperationWorkflow.create("M21","REQUISITION",UUID.randomUUID(),as(nurse,"m21:create"),Map.of("title","Beds","decisionNote","Approved!")));
 }
 @Test void theSecondSignatureRightNeverDecidesAlone(){
  ready();var deputy=as(second,"m21:second_signature");UUID id=requisition(900);
  denied("second_signature_only",()->purchases().decide(deputy,id,new OperationsApi.TransitionItem("APPROVE",2L,Map.of(),UUID.randomUUID())));
  assertTrue(items(inbox().inbox(deputy,null)).isEmpty(),"nothing to sign before the first signature");
 }
 @Test void theInboxShowsTheOpenQuestionThenItsAnswerAndTheBudgetLeft(){
  ready();UUID id=requisition(900);
  admin().update("INSERT INTO medicuria_operations.procurement_budgets(cell_id,facility_id,cost_centre,currency,limit_minor,committed_minor,released_minor) VALUES(?,?,'WARDS','XAF',5000,1000,200)",cell,fac);
  UUID action=UUID.fromString((String)gov.requestInfo(dir(),m("commandId",UUID.randomUUID(),"requesterId",nurse.toString(),"subjectRef","M21:REQUISITION:"+id,"question","Why ten?")).get("id"));
  var item=items(inbox().inbox(dir(),null)).getFirst();
  assertEquals(4200L,item.get("budgetLeftMinor"));
  assertEquals("Why ten?",((Map<?,?>)item.get("openQuestion")).get("question"));
  gov.markDone(as(nurse),action,m("commandId",UUID.randomUUID(),"expectedVersion",1,"note","Two wards."));
  item=items(inbox().inbox(dir(),null)).getFirst();
  assertFalse(item.containsKey("openQuestion"));assertEquals("Two wards.",((Map<?,?>)item.get("lastAnswer")).get("answer"));
 }
 @Test void stockToDestroyWaitsInTheInboxAndIsDecidedWithAReason(){
  ready();var office=new StockOfficeService(store,jdbc,m37);UUID item=UUID.randomUUID(),id=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) VALUES(?,?,?,'M22','STOCK_ITEM','AVAILABLE',2,?,?,'{\"title\":\"Gloves\",\"sku\":\"GL1\",\"stockClass\":\"GENERAL_SUPPLIES\"}'::jsonb)",item,cell,fac,nurse,nurse);
  admin().update("INSERT INTO medicuria_operations.stock_balances(cell_id,facility_id,item_id,lot_code,bin_code,on_hand,reserved,version) VALUES(?,?,?,'L1','B1',9,0,1)",cell,fac,item);
  admin().update("INSERT INTO medicuria_operations.stock_disposals(disposal_id,cell_id,facility_id,item_id,lot_code,bin_code,quantity,reason,method,requested_by,command_id) VALUES(?,?,?,?,'L1','B1',4,'Torn gloves','INCINERATION',?,?)",
   id,cell,fac,item,nurse,UUID.randomUUID());
  var waiting=items(inbox().inbox(dir(),null)).getFirst();
  assertEquals("STOCK_DISPOSAL",waiting.get("kind"));assertEquals("m22:disposal_approve",waiting.get("decidePermission"));
  denied("maker_checker_denied",()->office.decideDisposal(as(nurse,"m22:disposal_approve"),id,true,UUID.randomUUID()));
  denied("capability_denied",()->office.decideDisposal(as(second,"m22:read"),id,true,UUID.randomUUID()));
  assertEquals("Count again",office.decideDisposal(dir(),id,false,"Count again",UUID.randomUUID()).get("decisionNote"));
  denied("capability_denied",()->office.completeDisposal(dir(),id,"CERT-1",UUID.randomUUID()));
  assertTrue(items(inbox().inbox(dir(),null)).isEmpty());
  assertEquals("Count again",decided().stream().filter(r->"STOCK_DISPOSAL".equals(r.get("kind"))).findFirst().orElseThrow().get("note"));
  assertEquals(1,titles(nurse).size());
 }
 @Test void aReportWaitsForAnotherPersonInTheInbox(){
  ready();
  gov.recordReport(as(second,"gov:actions_manage"),m("commandId",UUID.randomUUID(),"title","Monthly report","destination","District","periodFrom","2026-11-01","periodTo","2026-11-30"));
  assertEquals("OUTGOING_REPORT",items(inbox().inbox(dir(),null)).getFirst().get("kind"));
  assertTrue(items(inbox().inbox(as(second,"gov:actions_manage"),null)).isEmpty(),"never your own");
 }
 @Test void theSupplierDebtShowsPurchasingAndFinanceApartAndSaysWhenAPartIsMissing(){
  ready();UUID supplier=UUID.randomUUID(),order=requisition(900);
  admin().update("INSERT INTO medicuria_operations.procurement_orders(cell_id,facility_id,item_id,supplier_ref,purchase_ref,amount_minor,currency,state) VALUES(?,?,?,?,'PO-1',900,'XAF','ORDERED')",cell,fac,order,supplier.toString());
  admin().update("INSERT INTO medicuria_operations.procurement_invoices(invoice_id,cell_id,facility_id,item_id,invoice_ref,amount_minor,currency,recorded_by) VALUES(?,?,?,?,'INV-1',900,'XAF',?)",UUID.randomUUID(),cell,fac,order,nurse);
  var office=new ProcurementOfficeService(store,jdbc);
  assertEquals(List.of("M19"),office.supplierDebts(dir()).get("unavailable"),"a missing part is named, never shown as nothing owed");
  office.setMoneyFigures(new org.medicuria.operations.billing.M19MoneyFigures(new org.medicuria.operations.billing.BillingCore(jdbc,json,new DataSourceTransactionManager(ds),"medicuria_operations_runtime")));
  var debts=office.supplierDebts(dir());
  assertEquals(List.of(Map.of("currency","XAF","owedMinor",900L)),debts.get("purchasing"));
  assertEquals(List.of(),debts.get("finance"),"no currency is set up here, and finance could be read");
  assertEquals(List.of(),debts.get("unavailable"));
  assertNull(office.supplierDebts(as(nurse,"m21:read")).get("finance"),"a buyer does not read finance's figures");
  denied("capability_denied",()->office.supplierDebts(as(nurse,"m22:read")));
 }
 @Test void anActionAndAQuestionOpenThePageWhereThePersonAnswers(){
  ready();staff(nurse,"JOB_NURSE");
  gov.giveAction(dir(),m("commandId",UUID.randomUUID(),"title","Check the pump","ownerId",nurse,"dueOn",today(2)));
  gov.requestInfo(dir(),m("commandId",UUID.randomUUID(),"requesterId",nurse,"subjectRef","M21:PURCHASE:1","question","Why two pumps?"));
  assertEquals(List.of("page:/workforce/given-to-me","page:/workforce/given-to-me"),admin().queryForList(
   "SELECT fields->>'routingRef' FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND fields->>'recipientRef'=?",String.class,cell,fac,"staff:"+nurse));
  assertTrue(String.valueOf(m37.inbox(as(nurse,"m37:inbox"),null,null,50)).contains("/workforce/given-to-me"));
 }
}
