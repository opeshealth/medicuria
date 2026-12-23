package org.medicuria.nursing;

import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.workflowrules.ServicePayment;
import static org.junit.jupiter.api.Assertions.*;

/** With the switches on: who is never held for an antenatal visit or a planned birth, and who is. */
class MaternityNeverHeldTest {
 private static final UUID PATIENT=UUID.randomUUID(),PLAN=UUID.randomUUID();
 private static ServicePayment.Ground ask(String kind,boolean later,String state,Set<UUID> billingSaysLater){
  return ServicePayment.decide((a,k,refs,patients)->state==null?null:new ServicePayment.Answer(Map.of(PLAN,state),billingSaysLater),null,kind,true,later,PATIENT,List.of(PLAN),null);
 }
 @Test void emergencyAdmittedAndCoveredPatientsAreNeverHeld(){
  for(String kind:List.of(MaternityPlannedCare.ANTENATAL,MaternityPlannedCare.BIRTH)){
   assertEquals("PAYS_LATER",ask(kind,true,"NOT_PAID",Set.of()).basis(),"the clinical database says admitted, emergency or in labour");
   assertEquals("PAYS_LATER",ask(kind,false,"NOT_PAID",Set.of(PATIENT)).basis(),"billing says so");
   for(String covered:List.of("INSURED","EXEMPT","PAID")){var g=ask(kind,false,covered,Set.of());assertEquals("SETTLED",g.basis(),covered);assertNull(g.refusal());}
   assertEquals("BILLING_SILENT",ask(kind,false,null,Set.of()).basis());
   assertEquals("payment_required",ask(kind,false,"NOT_PAID",Set.of()).refusal(),"anybody else pays first");
  }
 }
}
