package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import java.util.List;
import org.junit.jupiter.api.Test;

/** The hospital's own page size, staff app address, privacy notice and paused-form hours (module M29): what may be saved and what is refused. */
final class HospitalDisplaySettingSpecTest {
 private static SettingSpec spec(String key){return FacilitySettings.SPECS.get("M29").stream().filter(s->s.key().equals(key)).findFirst().orElseThrow();}
 @Test void onlyAnHttpsAddressOffOrNothingIsTaken(){
  var app=spec("staff_app_download");
  for(String good:List.of("","off","https://hospital.test/app.apk","https://10.0.0.5:8443/a/Medicuria.apk?v=2"))assertEquals(good,app.check(good));
  for(String bad:List.of("http://hospital.test/a.apk","javascript:alert(1)","https://u:p@hospital.test/a.apk","app.apk","https://a b/c","ftp://x"))
   assertThrows(IllegalArgumentException.class,()->app.check(bad),bad);
 }
 @Test void aNoticeIsOneLineInsideItsLengthAndFitsTheColumn(){
  var fr=spec("privacy_notice_fr");
  assertEquals("Un. || Deux.",fr.check(" Un. || Deux. "));
  for(Object bad:List.of("a\nb","x".repeat(7501),"\u20ac".repeat(7000),5))assertThrows(IllegalArgumentException.class,()->fr.check(bad));
 }
 @Test void thePanelIsToldTheChoicesAndTheForm(){
  assertEquals(List.of("DRAWN","LARGE"),spec("display_page_size").view("DRAWN","DRAWN",0).get("options"));
  var app=spec("staff_app_download").view("","",0);
  assertTrue(((String)app.get("pattern")).startsWith("off|https://"));assertEquals(List.of(),app.get("locked"));
 }
 @Test void pausedFormsAreAlwaysErasedWithinThreeDays(){
  var h=spec("paused_form_hours");assertEquals(12L,h.fallback());
  for(int bad:new int[]{0,73})assertThrows(IllegalArgumentException.class,()->h.check(bad));
 }
}
