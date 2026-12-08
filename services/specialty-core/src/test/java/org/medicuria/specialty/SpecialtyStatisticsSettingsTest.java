package org.medicuria.specialty;

import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.specialty.SpecialtyApplication.*;
import java.util.*;
import org.junit.jupiter.api.Test;

/** The antenatal contact purpose list (V107) and the declaration it switches on. Pure, no database. */
class SpecialtyStatisticsSettingsTest{
 @Test void purposeCodesAreFollowUpCodesWithoutRepeats(){
  assertEquals(List.of("SYNTH_CONTACT","SYNTH_VISIT"),SpecialtyStatisticsSettings.checkPurposeCodes(List.of("SYNTH_CONTACT","SYNTH_VISIT")));
  assertEquals(List.of(),SpecialtyStatisticsSettings.checkPurposeCodes(List.of()),"an empty list is allowed and means not defined");
  List<Object> tooMany=new ArrayList<>();for(int i=0;i<=SpecialtyStatisticsSettings.MAX_CODES;i++)tooMany.add("C"+i);
  for(Object bad:Arrays.asList(null,"SYNTH_CONTACT",Map.of("a","b"),List.of("synth"),List.of("S"),List.of("A".repeat(65)),List.of(5),
    List.of("SYNTH_CONTACT","SYNTH_CONTACT"),Arrays.asList("SYNTH_CONTACT",null),tooMany))
   assertThrows(IllegalArgumentException.class,()->SpecialtyStatisticsSettings.checkPurposeCodes(bad),String.valueOf(bad));
 }
 @Test void onlyTheConfigurationPermissionChangesItAndTheStatisticianMayRead(){
  assertEquals("m17:configure",SpecialtyStatisticsSettings.EDIT);
  assertTrue(PERMISSIONS.contains(SpecialtyStatisticsSettings.EDIT));
  var s=new SpecialtyStatisticsSettings(null,null,null);
  var reader=new Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of("m17:read"));
  assertEquals("permission_denied",assertThrows(Problem.class,()->s.view(reader,SpecialtyStatisticsSettings.ANTENATAL_PURPOSES)).code);
  var statistician=new Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of(SpecialtyStatistics.PERMISSION));
  assertEquals("permission_denied",assertThrows(Problem.class,()->s.change(statistician,SpecialtyStatisticsSettings.ANTENATAL_PURPOSES,
   new SpecialtyStatisticsSettings.Change(List.of("SYNTH_CONTACT"),0L,"Synthetic decision",UUID.randomUUID()))).code);
  var configurer=new Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of(SpecialtyStatisticsSettings.EDIT));
  assertEquals("not_found",assertThrows(Problem.class,()->s.change(configurer,"other_setting",
   new SpecialtyStatisticsSettings.Change(List.of("SYNTH_CONTACT"),0L,"Synthetic decision",UUID.randomUUID()))).code);
 }
 @Test void onceDefinedTheContactNumberFigureIsDeclaredInsteadOfNotCaptured(){
  var r=SpecialtyStatistics.declare(SpecialtyStatisticsTest.report(),true);
  for(String k:List.of("specialty.episodes_started","specialty.episodes_closed","specialty.episodes_cancelled","specialty.episodes_open",
   "specialty.followups_scheduled","specialty.followups_completed","specialty.followups_missed","specialty.people_enrolled","specialty.episodes_assessed",
   "specialty.treatment_started","specialty.assessments_recorded","specialty.episodes_closed_with_transfer","specialty.followup_attendance_rate",
   "specialty.followups_completed_by_rank","specialty.antenatal_contacts_by_number"))r.count(k,Map.of(),0);
  r.count("specialty.antenatal_contacts_by_number",Map.of("rank","1"),0);
  @SuppressWarnings("unchecked") var notCaptured=(List<Map<String,Object>>)r.build().get("notCaptured");
  assertEquals(List.of("specialty.delivery_mode","specialty.birth_outcomes"),notCaptured.stream().map(x->x.get("key")).toList());
 }
}
