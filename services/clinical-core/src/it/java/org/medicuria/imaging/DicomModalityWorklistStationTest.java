package org.medicuria.imaging;

import java.net.http.HttpClient;
import java.nio.file.Path;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** M12: the scheduled station AE title reaches the scanner worklist entry (DICOM PS3.4 Annex K, Scheduled Station AE Title 0040,0001). No database. */
final class DicomModalityWorklistStationTest {
 private static final UUID TENANT=UUID.randomUUID();
 private static DicomModalityWorklist worklist(String stations){
  Map<String,String> env=new HashMap<>(Map.of("MEDICURIA_M12_WORKLIST_URL","https://worklist.invalid","MEDICURIA_M12_WORKLIST_CREDENTIAL_DIR",Path.of("").toAbsolutePath().toString(),"MEDICURIA_M12_WORKLIST_ZONE","Africa/Douala"));
  if(stations!=null)env.put("MEDICURIA_M12_WORKLIST_STATION_AE_TITLES",stations);
  return new DicomModalityWorklist(env::get,TENANT,HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).build());
 }
 private static ImagingPorts.ModalityWorklistPort.WorklistEntry entry(String station){return entry(station,null);}
 private static ImagingPorts.ModalityWorklistPort.WorklistEntry entry(String station,org.medicuria.registration.RegistrationDraft.AdministrativeSex sex){
  return new ImagingPorts.ModalityWorklistPort.WorklistEntry(UUID.randomUUID(),"000000000001",UUID.randomUUID(),Map.of(),"Synthetic Patient",LocalDate.of(1990,5,17),sex,"CT","CT-HEAD","CT head",station,Instant.parse("2026-12-03T08:00:00Z"));
 }

 @Test void patientSexCarriesTheRegisteredAdministrativeSexAndStaysEmptyWhenUnknown(){
  var w=worklist(null);
  var S=org.medicuria.registration.RegistrationDraft.AdministrativeSex.class.getEnumConstants();
  Map<String,String> expected=Map.of("MALE","M","FEMALE","F","OTHER","O","UNKNOWN","");
  for(var sex:S)assertEquals(expected.get(sex.name()),w.tags(entry("CT-ROOM-1",sex)).get("PatientSex"),sex.name());
  // Type 2: the attribute is always present, empty when nothing was recorded.
  var tags=w.tags(entry("CT-ROOM-1",null));
  assertTrue(tags.containsKey("PatientSex"));assertEquals("",tags.get("PatientSex"));
 }
 @SuppressWarnings("unchecked")
 private static Map<String,Object> step(Map<String,Object> tags){return ((List<Map<String,Object>>)tags.get("ScheduledProcedureStepSequence")).get(0);}

 @Test void theBookedStationIsSentWithTheAeTitleOfItsScanner(){
  var w=worklist("CT-ROOM-1=CT_SCANNER_1, MR-ROOM-1=MRI 1");
  assertEquals("CT_SCANNER_1",step(w.tags(entry("CT-ROOM-1"))).get("ScheduledStationAETitle"));
  assertEquals("MRI 1",step(w.tags(entry("MR-ROOM-1"))).get("ScheduledStationAETitle"));
  assertFalse(step(w.tags(entry("XR-ROOM-9"))).containsKey("ScheduledStationAETitle"),"a station without an entry is sent without one");
  assertFalse(step(worklist(null).tags(entry("CT-ROOM-1"))).containsKey("ScheduledStationAETitle"),"without the setting nothing changes");
 }
 @Test void aBadAeTitleSettingIsRefused(){
  for(String bad:List.of("CT=","=AE","CT=ABCDEFGHIJKLMNOPQ","CT=AE\\TITLE","CT=AE1,CT=AE2","CT= AE","CT=AE^1"))
   assertThrows(IllegalArgumentException.class,()->worklist(bad),bad);
  assertTrue(ImagingFacilityConnections.valid(Map.of("worklistUrl","https://worklist.invalid","worklistZone","Africa/Douala","worklistStationAeTitles","CT-ROOM-1=CT_SCANNER_1")));
  assertFalse(ImagingFacilityConnections.valid(Map.of("worklistUrl","https://worklist.invalid","worklistZone","Africa/Douala","worklistStationAeTitles","CT-ROOM-1=BAD\\AE")));
  assertFalse(ImagingFacilityConnections.valid(Map.of("viewerUrl","https://pacs.invalid","dicomwebUrl","https://pacs.invalid/dicom-web","worklistStationAeTitles","CT=AE")),"titles only with a worklist server");
 }
}
