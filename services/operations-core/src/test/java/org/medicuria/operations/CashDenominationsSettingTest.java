package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import java.util.*;
import org.junit.jupiter.api.Test;

/** The M19 cash denominations: positive whole amounts in minor units, up to twelve, with no shipped default. Pure, no database. */
final class CashDenominationsSettingTest {
 private static final SettingSpec CASH=FacilitySettings.SPECS.get("M19").stream().filter(s->s.key().equals("cash_denominations")).findFirst().orElseThrow();
 private static boolean refused(Object raw){
  try{CASH.check(raw);return false;}catch(IllegalArgumentException e){return true;}
 }

 @Test void isRegisteredForM19WithNoShippedDefault(){
  assertEquals(SettingSpec.Type.AMOUNTS,CASH.type());
  assertNull(CASH.fallback(),"no currency is assumed until the hospital sets its own notes and coins");
  assertEquals(1,CASH.min());
  assertEquals("m19:config",FacilitySettings.editPermission("M19"));
 }
 @Test void acceptsUpToTwelveDifferentAmountsInAnyOrderAndStoresThemLargestFirst(){
  assertEquals(List.of(1000000L,500000L,100000L,2500L,100L),CASH.check(List.of(100,2500,1000000L,100000,500000)));
  assertEquals(List.of(1L),CASH.check(List.of(1)));
  List<Object> twelve=new ArrayList<>();for(int i=1;i<=12;i++)twelve.add(i*100);
  assertEquals(12,((List<?>)CASH.check(twelve)).size());
 }
 @Test void refusesAnythingElse(){
  List<Object> thirteen=new ArrayList<>();for(int i=1;i<=13;i++)thirteen.add(i*100);
  for(Object bad:Arrays.asList(null,100,"100",List.of(),thirteen,List.of(0),List.of(-500),List.of(100,100),List.of(1.5),List.of("100"),
    Arrays.asList(100,null),List.of(1_000_000_000_001L),Map.of("value",100)))
   assertTrue(refused(bad),String.valueOf(bad));
 }
 @Test void theViewTellsTheEditorTheRulesAndShowsNoValueWhenNotSet(){
  Map<String,Object> v=CASH.view(null,CASH.fallback(),0);
  assertEquals("AMOUNTS",v.get("type"));assertEquals(12,v.get("maxEntries"));
  assertTrue(v.containsKey("value"));assertNull(v.get("value"));assertNull(v.get("default"));
 }
}
