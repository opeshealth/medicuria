package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;

import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** Which permissions go when a module is switched off. No database. */
class ModuleCatalogTest {
  @Test void every_module_of_the_hospital_is_known() {
    assertEquals(41, ModuleCatalog.all().size(), "M01 to M40 and the health programmes");
    assertNull(ModuleCatalog.find("M99"));
    assertNull(ModuleCatalog.find(null));
    assertTrue(ModuleCatalog.find("M33").alwaysOn(), "signing in and access");
    assertFalse(ModuleCatalog.find("M11").alwaysOn());
  }
  @Test void nothing_off_takes_nothing() {
    var r = ModuleCatalog.rules(Set.of());
    assertEquals(Map.of(), r.off());
    assertEquals(Map.of(), r.kept());
  }
  @Test void the_longer_beginning_of_a_module_that_is_on_is_kept() {
    var r = ModuleCatalog.rules(Set.of("M08"));
    assertTrue(r.off().get("clinical").contains("medication:"));
    assertTrue(r.kept().get("clinical").contains("medication:administer"), "giving a dose is M09");
    assertNull(r.off().get("pharmacy"), "medication: in the pharmacy is M13");
  }
  /** The permissions a person keeps in a service, decided as the issuer and clinical-core do: the longest beginning. */
  private static List<String> left(Set<String> off, String service, String... held) {
    var r = ModuleCatalog.rules(off);
    return java.util.Arrays.stream(held).filter(p -> longest(r.off().get(service), p) <= longest(r.kept().get(service), p)).toList();
  }
  private static int longest(List<String> beginnings, String p) {
    return beginnings == null ? 0 : beginnings.stream().filter(p::startsWith).mapToInt(String::length).max().orElse(0);
  }
  @Test void switching_notes_off_leaves_the_registration_of_the_professions() {
    assertEquals(List.of("authority:verify", "medication:administer"), left(Set.of("M05"), "clinical", "note.write", "diagnosis:record", "authority:verify", "medication:administer"));
  }
  @Test void switching_doses_off_leaves_the_safety_rules() {
    assertEquals(List.of("safety:config:approve", "allergy:read", "medication:prescribe"),
        left(Set.of("M09"), "clinical", "medication:administer", "safety:config:approve", "allergy:read", "medication:prescribe"));
    assertEquals(List.of("observation:settings_manage"), left(Set.of("M06"), "clinical", "observation.write", "observation:settings_manage", "observation:alert_read"));
  }
  @Test void switching_documents_off_leaves_what_the_administration_registers_need() {
    assertEquals(List.of("m31:read", "m31:create", "m31:amend", "m31:configure", "m33:read"),
        left(Set.of("M31"), "operations", "m31:read", "m31:create", "m31:amend", "m31:configure", "m31:publish", "m31:sign", "m31:print", "m31:approve", "m31:retire", "m33:read"));
  }
  @Test void the_counts_before_two_patient_records_are_merged_stay() {
    assertEquals(List.of("m19:merge_check"), left(Set.of("M19"), "operations", "m19:read", "m19:merge_check"));
    assertEquals(List.of("m02:merge_check"), left(Set.of("M02"), "scheduling", "m02:book", "m02:merge_check"));
    assertEquals(List.of("m20:merge_check"), left(Set.of("M20"), "insurance", "m20:read", "m20:merge_check"));
    assertEquals(List.of("pharmacy.merge_check.read"), left(Set.of("M13"), "pharmacy", "pharmacy.read", "medication:release", "pharmacy.merge_check.read"));
  }
  @Test void maternity_goes_with_nursing() {
    assertEquals(List.of("bed:read"), left(Set.of("M10"), "clinical", "maternity:write", "nursing_task:read", "bed:read"));
  }
  @Test void with_both_off_nothing_of_it_is_kept() {
    var r = ModuleCatalog.rules(Set.of("M08", "M09"));
    assertTrue(r.off().get("clinical").containsAll(List.of("medication:", "medication:administer")));
    assertFalse(r.kept().getOrDefault("clinical", List.of()).contains("medication:administer"));
  }
}
