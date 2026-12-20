package org.medicuria.operations;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** The M19 consultation fee charge point (V1277): one of TRIAGE or RECEPTION, TRIAGE shipped (the behaviour before the setting). */
final class ConsultationFeeChargePointSettingTest {
 private static final SettingSpec POINT=FacilitySettings.SPECS.get("M19").stream().filter(s->s.key().equals("consultation_fee_charge_point")).findFirst().orElseThrow();
 @Test void shipsTriageAndAcceptsOnlyTheTwoPoints(){
  assertEquals(SettingSpec.Type.CHOICE,POINT.type());
  assertEquals("TRIAGE",POINT.fallback());
  assertEquals("RECEPTION",POINT.check("RECEPTION"));
  assertEquals("TRIAGE",POINT.check("TRIAGE"));
  assertThrows(IllegalArgumentException.class,()->POINT.check("CASHIER"));
  assertThrows(IllegalArgumentException.class,()->POINT.check(1L));
  assertThrows(IllegalArgumentException.class,()->POINT.check(null));
  assertEquals(java.util.List.of("TRIAGE","RECEPTION"),POINT.view("TRIAGE","TRIAGE",0).get("allowed"));
 }
}
