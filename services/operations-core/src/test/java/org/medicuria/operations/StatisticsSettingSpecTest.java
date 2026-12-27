package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import java.util.*;
import org.junit.jupiter.api.Test;

/** The two value types of the M19 statistics settings: increasing whole numbers and a payer to category mapping. Pure, no database. */
final class StatisticsSettingSpecTest {
 private static SettingSpec spec(String key){
  return FacilitySettings.SPECS.get("M19").stream().filter(s->s.key().equals(key)).findFirst().orElseThrow();
 }
 private static final SettingSpec DAYS=spec("statistics_ageing_days"),PAYERS=spec("statistics_payer_categories");
 private static Map<String,Object> pc(Object payer,Object category){
  Map<String,Object> m=new LinkedHashMap<>();m.put("payer",payer);m.put("category",category);return m;
 }
 private static boolean refused(SettingSpec s,Object raw){
  try{s.check(raw);return false;}catch(IllegalArgumentException e){return true;}
 }

 @Test void ageingShipsTheBandsThatWereFixedInCode(){
  assertEquals(SettingSpec.Type.WHOLE_NUMBERS,DAYS.type());
  assertEquals(List.of(30,60,90),DAYS.fallback());
  assertEquals(1,DAYS.min());assertEquals(3650,DAYS.max());
 }
 @Test void ageingAcceptsOneToSixIncreasingWholeNumbersOfDays(){
  assertEquals(List.of(30L,60L,90L),DAYS.check(List.of(30,60,90)));
  assertEquals(List.of(7L),DAYS.check(List.of(7L)));
  assertEquals(List.of(1L,2L,3L,4L,5L,3650L),DAYS.check(List.of(1,2,3,4,5,3650)));
 }
 @Test void ageingRefusesAnythingElse(){
  for(Object bad:Arrays.asList(null,30,"30",List.of(),List.of(60,30),List.of(30,30),List.of(0,30),List.of(30,3651),List.of(-1),
    List.of(1,2,3,4,5,6,7),List.of(30.5),List.of("30"),Arrays.asList(30,null),Map.of("days",30)))
   assertTrue(refused(DAYS,bad),String.valueOf(bad));
 }
 @Test void payerMappingShipsEmptySoNothingIsInvented(){
  assertEquals(SettingSpec.Type.PAYER_CATEGORIES,PAYERS.type());
  assertEquals(List.of(),PAYERS.fallback());
 }
 @Test void payerMappingKeepsWellFormedEntriesAndTrimsThePayer(){
  assertEquals(List.of(Map.of("payer","SYN-PAYER-A","category","INSURANCE"),Map.of("payer","SYN-PAYER-B","category","STAFF_SCHEME")),
   PAYERS.check(List.of(pc(" SYN-PAYER-A ","INSURANCE"),pc("SYN-PAYER-B","STAFF_SCHEME"))));
  assertEquals(List.of(),PAYERS.check(List.of()),"an empty mapping returns every payer to unmapped");
 }
 @Test void payerMappingRefusesBadCodesReservedNamesDuplicatesAndOddShapes(){
  List<Object> bad=new ArrayList<>(Arrays.asList(null,"x",Map.of(),List.of("SYN"),
   List.of(pc("SYN-A","not a code")),List.of(pc("SYN-A","I")),List.of(pc("SYN-A","A"+"B".repeat(40))),List.of(pc("SYN-A","1ABC")),
   List.of(pc("","INSURANCE")),List.of(pc("   ","INSURANCE")),List.of(pc("x".repeat(121),"INSURANCE")),List.of(pc("SYN\nA","INSURANCE")),
   List.of(pc(5,"INSURANCE")),List.of(pc("SYN-A",null)),
   List.of(pc("SYN-A","INSURANCE"),pc(" SYN-A","PUBLIC")),
   List.of(Map.of("payer","SYN-A","category","INSURANCE","extra","x"))));
  for(String reserved:List.of("SELF_PAY","EXEMPTION","CREDIT","UNPAID","THIRD_PARTY_UNMAPPED"))bad.add(List.of(pc("SYN-A",reserved)));
  List<Object> tooMany=new ArrayList<>();for(int i=0;i<=SettingSpec.MAX_PAYERS;i++)tooMany.add(pc("SYN-"+i,"INSURANCE"));
  bad.add(tooMany);
  for(Object b:bad)assertTrue(refused(PAYERS,b),String.valueOf(b));
 }
 @Test void m19UsesItsOwnBillingConfigurationPermission(){
  assertEquals("m19:config",FacilitySettings.editPermission("M19"));
  assertEquals("m19:read",FacilitySettings.readPermission("M19"));
  assertEquals("m22:configure",FacilitySettings.editPermission("M22"),"other modules are unchanged");
 }
 @Test void theViewTellsTheEditorTheRulesOfTheNewTypes(){
  Map<String,Object> days=DAYS.view(List.of(30L,60L,90L),DAYS.fallback(),0);
  assertEquals("WHOLE_NUMBERS",days.get("type"));assertEquals(6,days.get("maxEntries"));assertEquals(3650L,days.get("max"));
  Map<String,Object> payers=PAYERS.view(List.of(),PAYERS.fallback(),0);
  assertEquals("PAYER_CATEGORIES",payers.get("type"));
  assertEquals(new TreeSet<>(List.of("CREDIT","EXEMPTION","SELF_PAY","THIRD_PARTY_UNMAPPED","UNPAID")),payers.get("reserved"));
  assertEquals((long)SettingSpec.MAX_PAYERS,payers.get("max"));
 }
 /** A list saved before a code became compulsory keeps working after an update; saving it again without the code is refused. */
 @Test void anOlderSavedListGetsItsCompulsoryCodeBack(){
  var kit=FacilitySettings.SPECS.get("M21").stream().filter(s->s.key().equals("return_reasons")).findFirst().orElseThrow();
  var old=java.util.List.of(java.util.Map.of("code","DAMAGED","en","Damaged","fr","Endommage"));
  assertThrows(IllegalArgumentException.class,()->kit.check(old));
  assertTrue(kit.read(old).toString().contains("OTHER"));assertTrue(kit.read(old).toString().contains("DAMAGED"));
 }
}
