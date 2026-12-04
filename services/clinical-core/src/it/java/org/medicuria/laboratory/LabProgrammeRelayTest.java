package org.medicuria.laboratory;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.events.ClinicalOutboxDispatcher.Event;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * The M11 to programmes relay with fake readers: nothing invented is sent, an unmappable result is held with its reason, an amendment travels as a
 * correction of the first result of its chain, and the outbox event id is the idempotency key. Synthetic content only.
 */
final class LabProgrammeRelayTest {
 private final UUID tenant=UUID.randomUUID(),facility=UUID.randomUUID(),order=UUID.randomUUID(),patient=UUID.randomUUID(),specimen=UUID.randomUUID(),
  first=UUID.randomUUID(),second=UUID.randomUUID(),third=UUID.randomUUID();
 private final List<Map<String,Object>> results=new ArrayList<>();
 private final List<Map<String,Object>> lists=new ArrayList<>();
 private final List<Object[]> sent=new ArrayList<>();
 private final List<String> reads=new ArrayList<>();
 private boolean labDown,codesDown,programmesDown;
 private ServiceReader.Reply answer=new ServiceReader.Reply(201,Map.of("id","x"));

 private final ServiceReader lab=(a,path)->{
  assertEquals(tenant,a.tenantId());assertEquals(facility,a.facilityId());
  reads.add(path);
  if(labDown)throw new SafetyRefused("unavailable");
  if(path.equals("/api/v1/clinical/lab/orders/"+order))return Optional.of(Map.of("orderId",order.toString(),"patientId",patient.toString(),
   "specimens",List.of(Map.of("specimenId",specimen.toString(),"specimenTypeCode","SYN-BLOOD"))));
  if(path.equals("/api/v1/clinical/lab/orders/"+order+"/results"))return Optional.of(Map.of("results",results));
  for(var r:results)if(path.equals("/api/v1/clinical/lab/results/"+r.get("resultId")))return Optional.of(Map.of("resultId",r.get("resultId"),"orderId",order.toString()));
  return Optional.empty();
 };
 private final ServiceReader codes=(a,path)->{
  assertEquals("/api/v1/programmes/code-lists?programme=MAL",path);
  if(codesDown)throw new SafetyRefused("unavailable");
  return Optional.of(Map.of("items",lists));
 };
 private final ServiceReader programmes=new ServiceReader(){
  @Override public Optional<Object> get(TrustedAccessContext a,String path){throw new AssertionError("the relay never reads programmes records");}
  @Override public Reply command(TrustedAccessContext a,String path,Map<String,Object> body,UUID key){
   assertEquals("/api/v1/programmes/mal/lab-evidence",path);
   if(programmesDown)throw new SafetyRefused("unavailable");
   sent.add(new Object[]{key,body});
   return answer;
  }
 };
 private final LabProgrammeRelay relay=new LabProgrammeRelay(programmes,lab,codes,true);

 private Map<String,Object> result(UUID id,UUID amends,String test,String analyte,String method,String status){
  Map<String,Object> r=new HashMap<>();
  r.put("resultId",id.toString());r.put("specimenId",specimen.toString());r.put("testCode",test);r.put("analyteCode",analyte);r.put("methodCode",method);
  r.put("status",status);r.put("amendsResultId",amends==null?null:amends.toString());r.put("interpretation","POSITIVE");r.put("observedAt","2026-12-01T08:00:00Z");
  results.add(r);return r;
 }
 private void list(String purpose,String status,String... entries){lists.add(Map.of("purpose",purpose,"status",status,"codes",List.of(entries)));}
 private void approved(){
  list("TEST","ACTIVE","SYN-RDT");list("TEST_SYSTEM","ACTIVE","SYN-RDT|SYN-SYSTEM|2");list("ORGANISM_MAP","ACTIVE","SYN-A-PF|SYN-PF");
  list("ORGANISM_MAP","RETIRED","SYN-A-PF|SYN-OLD");
 }
 private Event verified(UUID id){
  return new Event(tenant,facility,UUID.randomUUID(),"lab_result",id,2,"lab.result.verified",1,UUID.randomUUID(),"{\"orderId\":\""+order+"\",\"resultId\":\""+id+"\"}",1);
 }
 private Event amended(UUID target,UUID by){
  return new Event(tenant,facility,UUID.randomUUID(),"lab_result",target,2,"lab.result.amended",1,UUID.randomUUID(),"{\"amendedBy\":\""+by+"\",\"resultId\":\""+target+"\"}",1);
 }
 private String held(Event e){return assertThrows(ClinicalOutboxDispatcher.Unavailable.class,()->relay.publish(e)).getMessage();}
 @SuppressWarnings("unchecked") private Map<String,Object> body(int i){return (Map<String,Object>)sent.get(i)[1];}

 @Test void aVerifiedResultTravelsWithItsApprovedSystemAndOrganismUnderTheEventId()throws Exception{
  approved();result(first,null,"SYN-RDT","SYN-A-PF","SYN-METHOD","VERIFIED");
  Event e=verified(first);
  relay.publish(e);
  assertEquals(1,sent.size());assertEquals(e.eventId(),sent.getFirst()[0],"the outbox event id is the idempotency key");
  var b=body(0);
  assertEquals(first.toString(),b.get("resultRef"));assertEquals(1,b.get("resultVersion"));assertEquals("final",b.get("status"));
  assertEquals("SYN-SYSTEM",b.get("testSystem"));assertEquals("2",b.get("testVersion"));assertEquals("SYN-PF",b.get("organism"),"only the ACTIVE map counts");
  assertEquals("SYN-METHOD",b.get("method"));assertEquals("SYN-BLOOD",b.get("specimen"));assertEquals(patient.toString(),b.get("patientRef"));assertEquals(true,b.get("synthetic"));
  assertFalse(b.containsValue("SYN-A-PF"),"the analyte code is never sent as the organism");
  answer=new ServiceReader.Reply(200,Map.of("id","x"));relay.publish(e);
  assertEquals(e.eventId(),sent.get(1)[0],"a retry is the same command");assertEquals(b,body(1));
 }
 @Test void aTestOffTheApprovedListIsNotProgrammeEvidence()throws Exception{
  approved();result(first,null,"SYN-OTHER","SYN-A-PF","SYN-METHOD","VERIFIED");
  relay.publish(verified(first));
  assertTrue(sent.isEmpty());
 }
 @Test void anUnmappableResultIsHeldWithItsReasonAndNothingIsSent(){
  result(first,null,"SYN-RDT","SYN-A-PV","SYN-METHOD","VERIFIED");
  assertEquals("NOT_MAPPABLE_NO_TEST_LIST",held(verified(first)));
  list("TEST","ACTIVE","SYN-RDT");
  assertEquals("NOT_MAPPABLE_TEST_SYSTEM",held(verified(first)));
  list("TEST_SYSTEM","DRAFT","SYN-RDT|SYN-SYSTEM|2");
  assertEquals("NOT_MAPPABLE_TEST_SYSTEM",held(verified(first)),"a draft list is not approved");
  list("TEST_SYSTEM","ACTIVE","SYN-RDT|SYN-SYSTEM|2");
  assertEquals("NOT_MAPPABLE_ORGANISM",held(verified(first)));
  list("ORGANISM_MAP","ACTIVE","SYN-A-PF|SYN-PF");
  assertEquals("NOT_MAPPABLE_ORGANISM",held(verified(first)),"no mapping for this analyte");
  results.clear();result(first,null,"SYN-RDT","SYN-A-PF",null,"VERIFIED");
  assertEquals("NOT_MAPPABLE_METHOD",held(verified(first)));
  assertTrue(sent.isEmpty());
  for(String reason:List.of("NOT_MAPPABLE_NO_TEST_LIST","NOT_MAPPABLE_TEST_SYSTEM","NOT_MAPPABLE_ORGANISM","NOT_MAPPABLE_METHOD","NOT_MAPPABLE_SPECIMEN","NOT_MAPPABLE_REFUSED"))
   assertTrue(reason.matches("^[A-Z][A-Z0-9_]{2,63}$"),"recorded as the outbox error class: "+reason);
 }
 @Test void anAmendmentIsACorrectionOfTheFirstResultFoundThroughTheResultLookup()throws Exception{
  approved();
  result(first,null,"SYN-RDT","SYN-A-PF","SYN-METHOD","AMENDED");result(second,first,"SYN-RDT","SYN-A-PF","SYN-METHOD","AMENDED");result(third,second,"SYN-RDT","SYN-A-PF","SYN-METHOD","VERIFIED");
  relay.publish(verified(third));
  assertTrue(sent.isEmpty(),"the amending result's own verification is not a first result");
  reads.clear();
  Event e=amended(second,third);
  relay.publish(e);
  assertEquals("/api/v1/clinical/lab/results/"+third,reads.getFirst(),"the order comes from M11's result lookup");
  var b=body(0);
  assertEquals(first.toString(),b.get("resultRef"));assertEquals(3,b.get("resultVersion"));assertEquals("corrected",b.get("status"));assertEquals(e.eventId(),sent.getFirst()[0]);
  assertThrows(IllegalStateException.class,()->relay.publish(amended(first,third)),"an event that does not match the chain is refused");
 }
 @Test void outagesAreRetriedAndRefusalsAreNot()throws Exception{
  approved();result(first,null,"SYN-RDT","SYN-A-PF","SYN-METHOD","VERIFIED");
  labDown=true;assertEquals("M11_READ_UNAVAILABLE",held(verified(first)));labDown=false;
  codesDown=true;assertEquals("PROGRAMMES_CODES_UNAVAILABLE",held(verified(first)));codesDown=false;
  programmesDown=true;assertEquals("PROGRAMMES_UNAVAILABLE",held(verified(first)));programmesDown=false;
  answer=new ServiceReader.Reply(422,Map.of("error","code_not_approved"));assertEquals("NOT_MAPPABLE_REFUSED",held(verified(first)));
  answer=new ServiceReader.Reply(409,Map.of("error","newer_version_exists"));relay.publish(verified(first));
  answer=new ServiceReader.Reply(422,Map.of("error","invalid_field"));
  assertThrows(IllegalStateException.class,()->relay.publish(verified(first)),"a refusal fails the attempt and is dead-lettered after 10");
 }
 @Test void otherEventsAndUnverifiedResultsSendNothing()throws Exception{
  approved();result(first,null,"SYN-RDT","SYN-A-PF","SYN-METHOD","RETURNED");
  relay.publish(verified(first));
  relay.publish(new Event(tenant,facility,UUID.randomUUID(),"lab_result",first,1,"lab.result.entered",1,UUID.randomUUID(),"{}",1));
  assertTrue(sent.isEmpty());
 }
 @Test void theRelayIsOffUnlessConfigured(){
  var warnings=new ArrayList<String>();
  assertNull(LabProgrammeRelay.configured(Map.of(),()->{throw new AssertionError();},UUID.randomUUID(),UUID.randomUUID(),java.time.Clock.systemUTC(),warnings));
  assertTrue(warnings.getFirst().contains("not configured"));
  assertNull(LabProgrammeRelay.configured(Map.of(LabProgrammeRelay.PREFIX+"ORIGIN","https://programmes.invalid"),()->{throw new AssertionError();},UUID.randomUUID(),UUID.randomUUID(),java.time.Clock.systemUTC(),warnings));
  assertTrue(warnings.get(1).contains("invalid"));
 }
}
