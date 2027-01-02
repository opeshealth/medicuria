package org.medicuria.observation;

import static org.junit.jupiter.api.Assertions.*;

import java.math.BigDecimal;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.observation.ObservationGovernanceJdbc.PolicyProposal;
import org.medicuria.observation.ObservationPorts.PolicyKind;
import org.medicuria.observation.StandardVitalLimits.Had;

class StandardVitalLimitsTest {
 private static List<String> codes(Had... had){return StandardVitalLimits.open(List.of(had)).stream().map(StandardVitalLimits.Standard::code).distinct().sorted().toList();}
 @Test void everyAgeHasOneLimitForEachSign(){
  for(String code:List.of("HEART_RATE","RESPIRATORY_RATE"))for(int month=0;month<1800;month++){
   int at=month;
   assertEquals(1,StandardVitalLimits.LIST.stream().filter(l->l.code().equals(code)&&at>=l.fromMonths()&&at<l.toMonths()).count(),code+" at month "+month);
  }
 }
 @Test void aMeasurementTheHospitalHasALimitForIsNeverOffered(){
  assertEquals(List.of("BODY_TEMPERATURE","HEART_RATE","RESPIRATORY_RATE","SPO2"),codes());
  assertEquals(List.of("BODY_TEMPERATURE","RESPIRATORY_RATE","SPO2"),codes(new Had("HEART_RATE","/min",null,null,"The hospital's own list")));
  assertEquals(List.of("BODY_TEMPERATURE","HEART_RATE","RESPIRATORY_RATE"),codes(new Had("SPO2_ROOM_AIR","%",null,null,"The hospital's own list")));
 }
 @Test void aLineSentBeforeIsNotOfferedAgainAndTheOthersStay(){
  var first=StandardVitalLimits.LIST.get(0);
  var left=StandardVitalLimits.open(List.of(new Had(first.code(),first.unit(),first.fromMonths(),first.toMonths(),first.sourceRef())));
  assertEquals(StandardVitalLimits.LIST.size()-1,left.size());assertFalse(left.contains(first));
 }
 @Test void aChangedValueMayNotCarryTheNameOfTheSheet(){
  var l=StandardVitalLimits.LIST.get(0);
  assertTrue(StandardVitalLimits.holds(new PolicyProposal(PolicyKind.CRITICAL,l.code(),l.unit(),l.lower(),l.upper(),null,null,l.sourceRef(),null,l.fromMonths(),l.toMonths())));
  assertFalse(StandardVitalLimits.holds(new PolicyProposal(PolicyKind.CRITICAL,l.code(),l.unit(),l.lower(),l.upper().add(BigDecimal.TEN),null,null,l.sourceRef(),null,l.fromMonths(),l.toMonths())));
 }
}
