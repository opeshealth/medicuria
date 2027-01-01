package org.medicuria.pharmacy;

import static org.junit.jupiter.api.Assertions.*;

import java.math.BigDecimal;
import java.nio.file.*;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.medicuria.pharmacy.FeedRelay.*;

/** Delivery classification and the startup refusals, without a database. */
class FeedRelayUnitTest {
 private static Result stop(int status,String error){return FeedRelay.classifyStop(new Response(status,error)).result();}
 private static Result order(int status,String error){return FeedRelay.classifyOrder(new Response(status,error)).result();}
 private static Map<String,Object> body(String status,String quantity){
  return FeedRelay.feedOf(UUID.randomUUID(),2,status,UUID.randomUUID(),"routine",new BigDecimal(quantity),"urn:synthetic:units","SYN",UUID.randomUUID()).body();
 }

 @Test void aStopIsNeverGivenUpOn(){
  assertEquals(Result.DELIVERED,stop(200,null));
  for(int s:new int[]{400,401,403,404,409,422,500,503})assertEquals(Result.RETRY,stop(s,"anything"),"HTTP "+s);
  assertEquals(Result.RETRY,stop(-1,"M13_UNREACHABLE"));
 }
 @Test void orderOutcomes(){
  assertEquals(Result.DELIVERED,order(200,null));
  assertEquals(Result.DELIVERED,order(409,"stale_order_version"));
  assertEquals(Result.BLOCKED,order(409,"unit_mismatch"));
  assertEquals(Result.BLOCKED,order(422,"invalid_quantity"));
  for(int s:new int[]{401,403,429,500,503})assertEquals(Result.RETRY,order(s,"x"),"HTTP "+s);
  assertEquals(Result.RETRY,order(-1,"M13_UNREACHABLE"));
 }
 @Test void aRefusedCancellationIsSentAgainAndThenWaitsForAPerson(){
  Outcome refused=FeedRelay.classifyOrder(new Response(409,"unit_mismatch"));
  for(String s:new String[]{"HELD","COMPLETED","DISCONTINUED","CANCELLED"})assertEquals(new Outcome(Result.RETRY,"UNIT_MISMATCH"),FeedRelay.closingAgain(refused,body(s,"5"),1),s);
  assertEquals(Result.RETRY,FeedRelay.closingAgain(refused,body("CANCELLED","5"),FeedRelay.CLOSING_TRIES-1).result());
  assertEquals(refused,FeedRelay.closingAgain(refused,body("CANCELLED","5"),FeedRelay.CLOSING_TRIES),"the last try leaves it to a person, with the reason");
  assertEquals(refused,FeedRelay.closingAgain(refused,body("AUTHORIZED","5"),1),"a new prescription is not repeated");
  Outcome taken=new Outcome(Result.DELIVERED,null);assertEquals(taken,FeedRelay.closingAgain(taken,body("CANCELLED","5"),1));
  long waits=0;for(int n=1;n<FeedRelay.CLOSING_TRIES;n++)waits+=Math.min(300,2L<<(n-1));
  assertTrue(waits<900,"the last try comes before the relay counts as late");
 }
 @Test void orderStatusesAndExactQuantities(){
  assertEquals("ACTIVE",body("AUTHORIZED","5").get("status"));
  for(String s:new String[]{"HELD","COMPLETED","DISCONTINUED","CANCELLED"})assertEquals("CANCELLED",body(s,"5").get("status"),s);
  assertEquals("12.5",body("AUTHORIZED","12.500000").get("quantity"));
  assertEquals("100",body("AUTHORIZED","100.000000").get("quantity"));
  assertEquals(12,body("AUTHORIZED","1.25").size(),"exactly the fields of the closed feed body");
 }
 @Test void aQuantityThatDoesNotFitIsRefusedNotRounded(){
  Feed f=FeedRelay.feedOf(UUID.randomUUID(),1,"AUTHORIZED",UUID.randomUUID(),"routine",new BigDecimal("1.00005"),"urn:s","S",UUID.randomUUID());
  assertEquals("QUANTITY_NOT_REPRESENTABLE",f.refusal());assertNull(f.body());
 }

 /** Owner, 28 December 2026: the medicines of an admitted patient come from the stock of the department; the pharmacy sees only patients who are not admitted. */
 @Test void anOrderSuppliedFromDepartmentStockIsLeftOutOfThePharmacyFeed(){
  var json=tools.jackson.databind.json.JsonMapper.builder().build();
  assertTrue(FeedRelay.fromDepartmentStock(json.readTree("{\"orderId\":\"o\",\"version\":1,\"supplySource\":\"DEPARTMENT_STOCK\"}")));
  assertFalse(FeedRelay.fromDepartmentStock(json.readTree("{\"orderId\":\"o\",\"version\":1,\"supplySource\":\"PHARMACY\"}")),"an outpatient's or a take-home order");
  assertFalse(FeedRelay.fromDepartmentStock(json.readTree("{\"orderId\":\"o\",\"version\":1}")),"an event written before the rule existed stays with the pharmacy");
  assertFalse(FeedRelay.fromDepartmentStock(json.readTree("{\"orderId\":\"o\",\"supplySource\":null}")));
  assertTrue(FeedRelay.DEPARTMENT_STOCK_ORDER.length()<=64,"fits feed_deliveries.last_error");
 }
 private static final PharmacyModuleGate DARK=new PharmacyModuleGate(Map.<String,String>of()::get),OPEN=new PharmacyModuleGate(Map.of(PharmacyModuleGate.ENABLED_ENV,"true",PharmacyModuleGate.AUTHORIZATION_REF_ENV,"SYNTHETIC-AUTH-0001")::get);

 @Test void darkByDefault(){
  IllegalStateException e=assertThrows(IllegalStateException.class,()->FeedRelayMain.execute(new String[]{"run-once"},Map.<String,String>of()::get,DARK));
  assertEquals("module_not_authorized",e.getMessage());
  e=assertThrows(IllegalStateException.class,()->FeedRelayMain.execute(new String[]{"status"},Map.<String,String>of()::get,DARK));
  assertEquals("module_not_authorized",e.getMessage());
 }
 @Test void aMissingConfigurationIsACodedRefusal(){
  IllegalStateException e=assertThrows(IllegalStateException.class,()->FeedRelayMain.execute(new String[]{"run-once"},Map.<String,String>of()::get,OPEN));
  assertEquals("relay_config_not_configured",e.getMessage());
  assertEquals("relay_unknown_mode",assertThrows(IllegalStateException.class,()->FeedRelayMain.execute(new String[]{"nope"},Map.<String,String>of()::get,OPEN)).getMessage());
 }
 @Test void theDeliveryEndpointMustBeHttps(@TempDir Path dir)throws Exception{
  Path secret=dir.resolve("s");Files.writeString(secret,"synthetic-secret-value");
  String p=secret.toString().replace("\\","\\\\");
  Path cfg=dir.resolve("c.json");
  Files.writeString(cfg,"{\"scopes\":[{\"cell\":\""+UUID.randomUUID()+"\",\"tenant\":\""+UUID.randomUUID()+"\",\"facility\":\""+UUID.randomUUID()+"\"}],\"pharmacyBaseUrl\":\"http://pharmacy.synthetic.test\","+
   "\"pharmacyDatabase\":{\"jdbcUrl\":\"jdbc:postgresql://x/y\",\"username\":\"u\",\"passwordFile\":\""+p+"\"},\"sourceDatabase\":{\"jdbcUrl\":\"jdbc:postgresql://x/y\",\"username\":\"u\",\"passwordFile\":\""+p+"\"},"+
   "\"token\":{\"endpoint\":\"https://issuer.synthetic.test/t\",\"clientId\":\"c\",\"clientSecretFile\":\""+p+"\",\"audience\":\"a\"}}");
  assertEquals("relay_pharmacy_endpoint_https_required",assertThrows(IllegalStateException.class,()->FeedRelayMain.execute(new String[]{"status"},Map.of(FeedRelayMain.CONFIG_ENV,cfg.toString())::get,OPEN)).getMessage());
 }
 @Test void theSourceAuthorityGrantsOnlyWhatIsRead(){
  String sql=FeedRelay.sourceAuthoritySql();
  assertTrue(sql.contains("medication.release.stop_requested")&&sql.contains("medication.order.changed"));
  for(String denied:new String[]{"GRANT UPDATE","GRANT INSERT","DELETE","medication_display","dose_value","medicuria_clinical_runtime"})assertFalse(sql.contains(denied),denied);
 }
 @org.junit.jupiter.api.Test void theQueueLabelIsTheRecordedNameAndStaysTheReferenceWithoutOne(){
  Feed f=FeedRelay.feedOf(UUID.randomUUID(),1,"AUTHORIZED",UUID.randomUUID(),"routine",BigDecimal.ONE,"urn:s","S",UUID.randomUUID());
  Object reference=f.body().get("patientLabel");
  FeedRelay.named(f,"  ");
  org.junit.jupiter.api.Assertions.assertEquals(reference,f.body().get("patientLabel"));
  FeedRelay.named(f," SYNTHETIC Name ");
  org.junit.jupiter.api.Assertions.assertEquals("SYNTHETIC Name",f.body().get("patientLabel"));
 }
}
