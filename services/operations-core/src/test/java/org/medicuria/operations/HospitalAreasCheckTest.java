package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import java.util.*;
import org.junit.jupiter.api.Test;

/** The M29 hospital areas list: administrator data with a fixed vocabulary of kinds. Pure, no database. */
final class HospitalAreasCheckTest {
 private static final String WARD="0b8f0c1e-58f4-4b8c-9d2e-6a1f3c5d7e90",POINT="1c9a1d2f-69a5-4c9d-8e3f-7b2a4d6e8fa1";
 private static Map<String,Object> area(String code,String kind){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("code",code);m.put("kind",kind);m.put("nameEn","Outpatients");m.put("nameFr","Consultations externes");
  return m;
 }
 private static boolean refused(Object raw){
  try{HospitalAreas.check(raw);return false;}catch(IllegalArgumentException e){return true;}
 }
 @Test void anEmptyListIsValidAndNothingIsShipped(){
  assertEquals(List.of(),HospitalAreas.check(List.of()));
 }
 @Test void storesTrimmedNamesActiveByDefaultAndLowerCaseLinks(){
  Map<String,Object> a=area("OPD_MAIN","OPD");
  a.put("nameEn","  Outpatients ");a.put("pointIds",List.of(POINT.toUpperCase(Locale.ROOT)));a.put("wardIds",List.of(WARD));
  var out=HospitalAreas.check(List.of(a)).getFirst();
  assertEquals("Outpatients",out.get("nameEn"));
  assertEquals(true,out.get("active"));
  assertEquals(List.of(POINT),out.get("pointIds"));
  assertEquals(List.of(WARD),out.get("wardIds"));
  assertEquals(List.of(),out.get("departmentIds"));
 }
 @Test void refusesBadEntries(){
  Map<String,Object> unknownKind=area("X1","CAFETERIA"),badCode=area("opd","OPD"),noFr=area("OPD","OPD"),extra=area("OPD","OPD"),
   badLink=area("OPD","OPD"),dupLink=area("OPD","OPD"),markup=area("OPD","OPD"),badActive=area("OPD","OPD");
  noFr.remove("nameFr");extra.put("patients",List.of());badLink.put("wardIds",List.of("ward-1"));dupLink.put("wardIds",List.of(WARD,WARD));
  markup.put("nameEn","<b>OPD</b>");badActive.put("active","yes");
  for(Object bad:Arrays.asList(null,"OPD",Map.of(),List.of(unknownKind),List.of(badCode),List.of(noFr),List.of(extra),List.of(badLink),List.of(dupLink),
    List.of(markup),List.of(badActive),List.of(area("OPD","OPD"),area("OPD","IPD"))))
   assertTrue(refused(bad),String.valueOf(bad));
 }
 @Test void boundsTheNumberOfAreasAndLinks(){
  List<Object> many=new ArrayList<>();for(int i=0;i<31;i++)many.add(area("A"+i,"OTHER"));
  assertTrue(refused(many));
  Map<String,Object> nine=area("IPD","IPD");List<String> ids=new ArrayList<>();
  for(int i=0;i<9;i++)ids.add(String.format("%08x-0000-4000-8000-000000000000",i));
  nine.put("wardIds",ids);
  assertTrue(refused(List.of(nine)));
 }
 @Test void kindsAreAFixedVocabulary(){
  assertTrue(HospitalAreas.KINDS.containsAll(List.of("DUTY_ROOM","OPD","IPD","EMERGENCY","THEATRE","MATERNITY","OTHER")));
 }
}
