package org.medicuria.operations.api;

import java.util.UUID;
import org.medicuria.operations.FacilitySettings;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * OPS-ROOT-owned read of one facility setting, so feature modules read hospital settings through the
 * api surface instead of the root FacilitySettings class (module boundaries).
 */
public final class FacilitySettingValues {
 private FacilitySettingValues(){}
 /** The stored whole number, or the shipped default. Call inside the scoped transaction that uses it. */
 public static long number(JdbcTemplate jdbc,UUID cell,UUID facility,String module,String key){
  return FacilitySettings.number(jdbc,cell,facility,module,key);
 }
 /** The codes of a pick-list setting (stored, or the shipped default). Call inside the scoped transaction that uses it. */
 public static java.util.Set<String> codes(JdbcTemplate jdbc,UUID cell,UUID facility,String module,String key){
  return FacilitySettings.codes(jdbc,cell,facility,module,key);
 }
 /** The whole numbers of a list setting in their stored order (stored, or the shipped default). Call inside the scoped transaction that uses it. */
 public static java.util.List<Integer> numbers(JdbcTemplate jdbc,UUID cell,UUID facility,String module,String key){
  return ((java.util.List<?>)FacilitySettings.storedOrDefault(jdbc,cell,facility,module,key)).stream().map(x->((Number)x).intValue()).toList();
 }
 /** The stored value of a setting, or the shipped default. Call inside the scoped transaction that uses it. */
 public static Object storedOrDefault(JdbcTemplate jdbc,UUID cell,UUID facility,String module,String key){
  return FacilitySettings.storedOrDefault(jdbc,cell,facility,module,key);
 }
 /** The stored value of a setting, or null when the hospital has not stored one. Call inside the scoped transaction that uses it. */
 public static Object stored(JdbcTemplate jdbc,UUID cell,UUID facility,String module,String key){
  return FacilitySettings.stored(jdbc,cell,facility,module,key);
 }
}
