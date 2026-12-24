package org.medicuria.laboratory;

import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.laboratory.LabExpectedResultService.Action.*;
import static org.medicuria.laboratory.LabFixture.*;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.security.TrustedAccessContext;

/**
 * Follow-up of an expected laboratory result: who may read, accept, redirect and chase a missing report, also after a
 * transfer. Needs a PostgreSQL 18 admin login and MEDICURIA_CC_PG_TEST (see LabFixture); skipped without it.
 */
final class LabExpectedResultPgIntegrationTest {
 private final LabFixture fx = new LabFixture();
 private final Instant ordered = Instant.now().minusSeconds(3600), now = Instant.now();
 private final UUID maker = id(), checker = id(), encounter = id();
 private UUID patient;
 private TrustedAccessContext sender, receiver, peer;
 private static UUID id() { return UUID.randomUUID(); }
 private TrustedAccessContext clinician(UUID actor, UUID p) {
  return new TrustedAccessContext(fx.tenant,fx.fac,actor,Set.of("lab:order","lab:read"),Set.of(p));
 }
 @BeforeEach void setup() throws Exception {
  Assumptions.assumeTrue(LabFixture.enabled(), "MEDICURIA_CC_PG_TEST");
  fx.seed();
  patient=fx.patient();
  sender=clinician(id(),patient); receiver=clinician(id(),patient); peer=clinician(id(),patient);
  fx.registerPractitioner(receiver.actorId()); fx.registerPractitioner(peer.actorId());
  fx.configure(maker,checker,"TEST",LabFixture.test("SYN-A","SYN-SAMPLE"));
  fx.configure(maker,checker,"TEST",LabFixture.test("SYN-B","SYN-SAMPLE"));
 }
 private UUID order(String... codes) {
  var req = new LabOrderService.NewOrder(patient,encounter,"ROUTINE",List.of(codes),null,null);
  return new LabOrderService(fx.kernel(sender)).createOrder(sender,id(),req,ordered).id();
 }
 private LabExpectedResultService svc(TrustedAccessContext actor) {return new LabExpectedResultService(fx.kernel(actor));}
 private List<Map<String,Object>> work(TrustedAccessContext actor,boolean overdue) {return svc(actor).worklist(actor,now,overdue,null);}
 private LabExpectedResultService.Change req(LabExpectedResultService.Action action,int rev,UUID recipient) {
  return new LabExpectedResultService.Change(action,rev,recipient,null,null,null);
 }
 private void act(TrustedAccessContext actor,UUID item,LabExpectedResultService.Change change) {
  svc(actor).change(actor,id(),item,change,now);
 }
 private UUID item(UUID order,String test) throws Exception {
  return UUID.fromString(scalar("SELECT item_id FROM lab_order_items WHERE order_id=? AND test_code=?",order,test));
 }
 private void release(UUID order, String code) throws Exception {
  var tech=fx.ctx(id());
  var service=new LabOrderService(fx.kernel(tech));
  service.accept(tech,id(),order,now);
  String[] sp=specimenOf(order);
  UUID sample=UUID.fromString(sp[0]);
  service.collect(tech,id(),sample,new LabOrderService.Collection(List.of("NAME","BIRTH_DATE"),sp[1],"SYN-CONTAINER",now),now);
  var bench=fx.ctx(id());
  new LabOrderService(fx.kernel(bench)).receive(bench,id(),sample,sp[1],true,now);
  UUID result=new LabResultService(fx.kernel(tech)).enter(tech,id(),sample,new LabResultService.Entry(code,"SYN-A1","QUANTITY","4","SYN-U",null,now),now).id();
  var verifier=fx.ctx(id()); fx.qualifyVerifier(fx.fac,verifier.actorId());
  new LabResultService(fx.kernel(verifier)).verify(verifier,id(),result,"VERIFIED",null,now);
  assertTrue(work(sender,false).stream().anyMatch(r -> r.get("orderId").equals(order.toString())),"verification is not release");
  new LabReportService(fx.kernel(verifier)).release(verifier,id(),order,null,now);
 }
 @Test void transferDoesNotAssignTheNewBedAsOwnerAndReceivingClinicianCanChaseTheMissingReport() throws Exception {
  var ward=new TrustedAccessContext(fx.tenant,fx.fac,id(),Set.of("bed:manage","bed:read","bed:assign"),Set.of(patient));
  var beds=new BedOccupancyJdbc(fx.scoped(ward));
  UUID first=beds.addBed(ward,beds.createWard(ward,"FROM","Synthetic sender",ordered),"F1",ordered);
  UUID second=beds.addBed(ward,beds.createWard(ward,"DEST","Synthetic receiver",ordered),"D1",ordered);
  beds.assign(ward,id(),first,encounter,patient,ordered);
  UUID control=order("SYN-A"), missing=order("SYN-A"), i=item(missing,"SYN-A");
  release(control,"SYN-A");
  assertEquals(1,work(sender,false).size());
  assertEquals("POLICY_REQUIRED",work(sender,false).getFirst().get("timing"));
  assertTrue(work(sender,true).isEmpty());
  var plan=new LabExpectedResultService.Change(PLAN,0,null,now,"SYN-APPROVAL-V7",null);
  UUID key=id(); assertFalse(svc(sender).change(sender,key,i,plan,now).replayed());
  assertTrue(svc(sender).change(sender,key,i,plan,now).replayed());
  assertEquals("OVERDUE",work(sender,true).getFirst().get("timing"));
  assertTrue(svc(sender).worklist(sender,now.minusNanos(1000000),true,null).isEmpty());
  assertEquals(second,beds.transfer(ward,id(),encounter,second,"BED_CHANGE",now).bedId());
  assertTrue(work(receiver,false).isEmpty());
  act(sender,i,req(OFFER,1,receiver.actorId()));
  assertEquals(sender.actorId().toString(),work(receiver,true).getFirst().get("ownerId"));
  act(receiver,i,req(DECLINE,2,null));
  assertTrue(work(receiver,true).isEmpty());
  act(sender,i,req(OFFER,3,receiver.actorId()));
  act(receiver,i,req(ACCEPT,4,null));
  assertTrue(work(sender,false).isEmpty());
  var chase=new LabExpectedResultService.Change(CHASE,5,null,null,null,"NO_RESPONSE");
  act(receiver,i,chase);
  var row=work(receiver,true).getFirst();
  assertEquals(receiver.actorId().toString(),row.get("ownerId"));
  assertEquals("NO_RESPONSE",row.get("lastChaseOutcome"));
  assertEquals(sender.actorId().toString(),row.get("orderingClinicianId"));
  assertEquals(6L,count("SELECT count(*) FROM lab_expected_result_actions WHERE item_id=?",i));
  assertEquals(6L,count("SELECT count(*) FROM lab_command_audit WHERE aggregate_type='lab_expected_result' AND aggregate_id=?",i));
  assertEquals("conflict",refusal(() -> act(receiver,i,chase)));
 }
 @Test void patientFacilityCapabilityAndActorChecksApplyToReadsWritesAndReplays() throws Exception {
  assertEquals(1L,count("SELECT count(*) FROM pg_trigger WHERE tgrelid='lab_expected_result_actions'::regclass "
   +"AND tgname='m39_cell_write_fence' AND tgfoid='m39_require_cell_write_placement()'::regprocedure AND tgenabled='O'"));
  UUID i=item(order("SYN-A"),"SYN-A"), cmd=id();
  assertEquals("invalid_recipient",refusal(() -> act(sender,i,req(OFFER,0,id()))));
  var offer=req(OFFER,0,receiver.actorId());
  svc(sender).change(sender,cmd,i,offer,now);
  var outside=clinician(receiver.actorId(),fx.patient());
  var differentFacility=fx.ctx(fx.fac2,receiver.actorId(),"lab:order");
  var foreign=new TrustedAccessContext(id(),fx.fac,receiver.actorId(),Set.of("lab:order"),Set.of(patient));
  var reader=new TrustedAccessContext(fx.tenant,fx.fac,receiver.actorId(),Set.of("lab:read"),Set.of(patient));
  for(var wrong:List.of(outside,differentFacility,foreign,peer)) {
   assertTrue(work(wrong,false).isEmpty());
   assertEquals("not_found",refusal(() -> act(wrong,i,req(ACCEPT,1,null))));
  }
  assertEquals("permission_denied",refusal(() -> work(reader,false)));
  assertEquals("permission_denied",refusal(() -> act(reader,i,req(ACCEPT,1,null))));
  var revokedSender=clinician(sender.actorId(),fx.patient());
  assertEquals("not_found",refusal(() -> svc(revokedSender).change(revokedSender,cmd,i,offer,now)));
  assertEquals("command_id_reused",refusal(() -> svc(sender).change(sender,cmd,i,req(OFFER,0,peer.actorId()),now)));
  assertEquals("forbidden",refusal(() -> act(sender,i,req(ACCEPT,1,null))));
  assertEquals("forbidden",refusal(() -> act(receiver,i,req(OFFER,1,peer.actorId()))));
  assertEquals("constraint_violation",refusal(() -> act(sender,i,new LabExpectedResultService.Change(PLAN,1,null,ordered.minusSeconds(1),"SYN-PLAN-V1",null))));
 }
 @Test void siblingItemsStayIndependentAndCancellationOrLateReportEndsTheMissingReportOnly() throws Exception {
  UUID multi=order("SYN-A","SYN-B"), a=item(multi,"SYN-A"), b=item(multi,"SYN-B");
  act(sender,a,new LabExpectedResultService.Change(PLAN,0,null,ordered,"SYN-PLAN-V2",null));
  act(sender,b,new LabExpectedResultService.Change(PLAN,0,null,now.plusSeconds(60),"SYN-PLAN-V3",null));
  assertEquals(List.of(a.toString()),work(sender,true).stream().map(row->row.get("itemId")).toList());
  var first=work(sender,false).getFirst();
  assertEquals(1,svc(sender).worklist(sender,now,false,UUID.fromString((String)first.get("itemId"))).size());
  new LabOrderService(fx.kernel(sender)).cancel(sender,id(),multi,"SYN_CANCEL",now);
  assertTrue(work(sender,false).isEmpty());
  assertEquals("conflict",refusal(() -> act(sender,a,req(OFFER,1,receiver.actorId()))));
  UUID late=order("SYN-B"), i=item(late,"SYN-B");
  act(sender,i,new LabExpectedResultService.Change(PLAN,0,null,ordered,"SYN-PLAN-V3",null));
  assertEquals(1,work(sender,true).size());
  release(late,"SYN-B");
  assertTrue(work(sender,false).isEmpty());
  assertEquals("conflict",refusal(() -> act(sender,i,req(OFFER,1,receiver.actorId()))));
 }
 @Test void competingAcceptanceAndRedirectionHaveOneCommittedWinner() throws Exception {
  UUID i=item(order("SYN-A"),"SYN-A");
  act(sender,i,req(OFFER,0,receiver.actorId()));
  var start=new CountDownLatch(1);
  try(var pool=Executors.newFixedThreadPool(2)) {
   var accept=pool.submit(()->{start.await();return refusal(()->act(receiver,i,req(ACCEPT,1,null)));});
   var redirect=pool.submit(()->{start.await();return refusal(()->act(sender,i,req(OFFER,1,peer.actorId())));});
   start.countDown();
   List<String> outcomes=List.of(accept.get(15,TimeUnit.SECONDS),redirect.get(15,TimeUnit.SECONDS));
   assertEquals(1,outcomes.stream().filter("NO_REFUSAL"::equals).count());
   assertTrue(outcomes.stream().allMatch(Set.of("NO_REFUSAL","not_found","conflict")::contains));
   assertEquals(2L,count("SELECT count(*) FROM lab_expected_result_actions WHERE item_id=?",i));
  }
 }
}
