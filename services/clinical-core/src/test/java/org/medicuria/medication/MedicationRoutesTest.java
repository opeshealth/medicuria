package org.medicuria.medication;

import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.medication.MedicationModel.Coding;
import org.medicuria.safety.SafetyRefused;
import static org.junit.jupiter.api.Assertions.*;

/** The routes an order may carry come from the reviewed package. The hospital's list says PARENTERAL: the prescriber then says IV, IM or SC. */
class MedicationRoutesTest {
 private static final String SYSTEM="urn:synthetic:routes";
 private static Map<String,Object> ref(String kind,String code){return Map.of("kind",kind,"system",SYSTEM,"code",code);}
 private static Map<String,Object> definition(Object groups){
  Map<String,Object> d=new HashMap<>();
  d.put("codeRefs",List.of(ref("ROUTE","ORAL"),ref("ROUTE","IV"),ref("ROUTE","IM"),ref("DOSE_UNIT","SC"),ref("ROUTE","SC"),ref("ROUTE","RECTAL")));
  if(groups!=null)d.put("routeGroups",groups);
  return d;
 }
 private static List<String> choices(Object groups,String entryRoute){return MedicationRoutes.choices(definition(groups),entryRoute).stream().map(Coding::code).toList();}

 /** Something the hospital must set up is never said as something out of reach: the first needs a person, the second another try. */
 @Test void noRulesInForceIsNotAnOutage(){
  var empty=new M30MedicationContent(new M30Content((a,path)->Optional.of(Map.of("items",List.of())),"SYNTH-RULES",java.time.Clock.systemUTC()));
  assertEquals("rule_package_unconfigured",assertThrows(SafetyRefused.class,()->empty.routes(null,UUID.randomUUID(),1)).getMessage());
  var down=new M30MedicationContent(new M30Content((a,path)->{throw new SafetyRefused("unavailable");},"SYNTH-RULES",java.time.Clock.systemUTC()));
  assertEquals("formulary_unavailable",assertThrows(SafetyRefused.class,()->down.routes(null,UUID.randomUUID(),1)).getMessage());
 }
 @Test void anEntryWithOneRouteTakesOnlyThatRoute(){
  assertEquals(List.of("RECTAL"),choices(null,"RECTAL"));
  assertEquals(Set.of("RECTAL"),MedicationRoutes.codes(definition(null),"RECTAL"));
 }
 @Test void parenteralOffersEveryInjectionRouteAndNeverItself(){
  var groups=Map.of("PARENTERAL",List.of("IV","IM","SC"));
  assertEquals(List.of("IV","IM","SC"),choices(groups,"PARENTERAL"));
  assertFalse(MedicationRoutes.codes(definition(groups),"PARENTERAL").contains("PARENTERAL"));
 }
 @Test void withoutAGroupListParenteralCannotBePrescribed(){assertEquals(List.of(),choices(null,"PARENTERAL"));}
 @Test void aRouteThePackageDoesNotListIsNotOffered(){assertEquals(List.of("IV"),choices(Map.of("PARENTERAL",List.of("IV","INTRATHECAL")),"PARENTERAL"));assertEquals(List.of(),choices(null,"TO_CONFIRM"));}
 @Test void aBrokenGroupListIsRefusedAndNeverReadAsEverything(){
  for(Object bad:List.of("PARENTERAL",List.of("IV"),Map.of("PARENTERAL",List.of()),Map.of("PARENTERAL","IV"),Map.of("PARENTERAL",List.of("iv")),Map.of("PARENTERAL",List.of("IV","IV")),Map.of("A",List.of("B"),"B",List.of("IV"))))
   assertThrows(IllegalArgumentException.class,()->choices(bad,"ORAL"),String.valueOf(bad));
 }
}
