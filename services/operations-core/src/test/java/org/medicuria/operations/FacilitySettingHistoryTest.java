package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;

/** The history opens with the right that opens the settings, module by module, and with no other right. */
class FacilitySettingHistoryTest {
 @Test void aPersonReadsTheHistoryOfTheModulesWhoseSettingsTheyMayRead(){
  assertEquals(Set.of("M19","M22"),Set.copyOf(FacilitySettingHistory.readable(Set.of("m22:read","m19:read"))));
 }
 @Test void whoeverChangesTheSettingsReadsTheirHistoryAndAnotherRightDoesNotOpenIt(){
  assertEquals(Set.of("M19","M22"),Set.copyOf(FacilitySettingHistory.readable(Set.of("m22:configure","m19:config"))));
  assertEquals(List.of("M22"),List.copyOf(FacilitySettingHistory.readable(Set.of("m22:settings_manage"))));
  assertEquals(List.of(),FacilitySettingHistory.readable(Set.of("m22:issue","m19:collect","documents:read")));
 }
}
