package org.medicuria.facility;

import static org.junit.jupiter.api.Assertions.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.http.StrictJson;

/** The body that frees a bed without the cashier: one named field holds a basis and a reason, everything else stays flat. */
class DischargeWithoutPaymentBodyTest {
 private static Map<String,Object> read(String s){return StrictJson.parse(s.getBytes(StandardCharsets.UTF_8),16,400,Set.of("withoutPayment"));}
 private static final String GROUND="{\"basis\":\"URGENT_TRANSFER\",\"reason\":\"départ vers un autre hôpital\"}";

 @Test void theGroundAndItsReasonAreRead(){
  var body=read("{\"commandId\":\"c\", \"withoutPayment\": "+GROUND+" , \"reason\":\"DISCHARGED\"}");
  assertEquals("DISCHARGED",body.get("reason"));
  var w=DischargePaymentCheck.Without.of(body.get("withoutPayment"));
  assertEquals("URGENT_TRANSFER",w.basis());assertEquals("départ vers un autre hôpital",w.reason());
  var longest=read("{\"withoutPayment\":{\"basis\":\"BILLING_SILENT\",\"reason\":\""+"a".repeat(500)+"\"}}");
  assertEquals(500,DischargePaymentCheck.Without.of(longest.get("withoutPayment")).reason().length());
  assertNull(DischargePaymentCheck.Without.of(read("{\"commandId\":\"c\"}").get("withoutPayment")));
 }
 @Test void everythingElseIsStillRefused(){
  for(String bad:List.of("{\"other\":"+GROUND+"}","{\"withoutPayment\":{\"basis\":{\"a\":\"b\"}}}","{\"withoutPayment\":{\"withoutPayment\":{}}}","{\"withoutPayment\":[]}",
    "{\"withoutPayment\":{\"basis\":\"x\",\"basis\":\"y\"}}","{\"withoutPayment\":"+GROUND,"{\"withoutPayment\":"+GROUND+"}}"))
   assertThrows(RuntimeException.class,()->read(bad),bad);
  assertThrows(RuntimeException.class,()->StrictJson.parse(("{\"withoutPayment\":"+GROUND+"}").getBytes(StandardCharsets.UTF_8)),"a caller that names no such field stays flat");
  for(String bad:List.of("{}","{\"basis\":\"URGENT_TRANSFER\"}","{\"basis\":\"PAID\",\"reason\":\"long enough\"}","{\"basis\":\"URGENT_TRANSFER\",\"reason\":\"  \"}"))
   assertThrows(IllegalArgumentException.class,()->DischargePaymentCheck.Without.of(read("{\"withoutPayment\":"+bad+"}").get("withoutPayment")),bad);
 }
}
