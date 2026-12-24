package org.medicuria.operations.billing;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/** MONEY-14: the share typed on an invoice against the share the insurer agreed to pay. No database. */
final class AgreedShareTest {
 private static final UUID WHO=UUID.randomUUID();
 private static final String INSURER="0b6a4c1e-0000-4000-8000-000000000001";
 private static JsonNode payers(String status,String share){
  return JsonMapper.builder().build().readTree("[{\"id\":\""+INSURER+"\",\"status\":\""+status+"\",\"patient_share_percent\":"+share+"}]");
 }
 private static final AgreedShare.Answer EIGHTY=new AgreedShare.Answer(true,8000);

 @Test void theInsurerPaysWhatIsLeftAfterThePatientsPercentage(){
  assertEquals(8000,AgreedShare.agreed(payers("ACTIVE","20"),INSURER).agreedBp());
  assertEquals(8750,AgreedShare.agreed(payers("ACTIVE","\"12.50\""),INSURER.toUpperCase()).agreedBp());
  assertEquals(new AgreedShare.Answer(true,null),AgreedShare.agreed(payers("ACTIVE","null"),INSURER),"no share agreed is an answer");
  assertEquals(new AgreedShare.Answer(true,null),AgreedShare.agreed(payers("SUSPENDED","20"),INSURER));
  assertFalse(AgreedShare.agreed(null,INSURER).read());
 }
 @Test void theAgreedShareIsBilledAndAnotherOneIsRefused(){
  assertEquals("AGREED",AgreedShare.decide(EIGHTY,2200,0,1760,false,null,WHO).outcome());
  assertEquals("share_not_agreed",assertThrows(BillingException.class,()->AgreedShare.decide(EIGHTY,2200,0,2200,false,"I say so",WHO)).getMessage());
  assertEquals("share_not_agreed",assertThrows(BillingException.class,()->AgreedShare.decide(EIGHTY,2200,1760,440,false,null,WHO)).getMessage(),"the agreed share is not billed twice");
 }
 @Test void aPersonWithTheRightNeedsAReason(){
  assertEquals("share_reason_required",assertThrows(BillingException.class,()->AgreedShare.decide(EIGHTY,2200,0,1000,true,null,WHO)).getMessage());
  var k=AgreedShare.decide(EIGHTY,2200,0,1000,true,"Ceiling reached",WHO);
  assertEquals("DIFFERENT",k.outcome());assertEquals("Ceiling reached",k.reason());assertEquals(WHO,k.checkedBy());
  assertEquals(k,AgreedShare.Check.of(k.asMap()),"what is kept with a request reads back the same");
 }
 @Test void anInsuranceServiceThatDoesNotAnswerNeverStopsTheCashier(){
  assertEquals("NOT_CHECKED",AgreedShare.decide(AgreedShare.Answer.UNREAD,2200,0,2200,false,null,WHO).outcome());
  assertEquals("NO_AGREEMENT",AgreedShare.decide(AgreedShare.Answer.NONE,2200,0,2200,false,null,WHO).outcome());
 }
}
