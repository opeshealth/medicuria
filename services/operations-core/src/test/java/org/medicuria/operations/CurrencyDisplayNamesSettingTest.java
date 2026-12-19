package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import java.util.*;
import org.junit.jupiter.api.Test;

/** M19 currency_display_names: the hospital's own EN/FR name per ISO currency code. Ships with XAF and XOF shown as FCFA (Cameroon default); other codes show the code until set. Pure. */
final class CurrencyDisplayNamesSettingTest {
 private static final SettingSpec NAMES=FacilitySettings.SPECS.get("M19").stream().filter(s->s.key().equals("currency_display_names")).findFirst().orElseThrow();
 @Test void registeredForM19AndShipsFcfa(){
  assertEquals(SettingSpec.Type.CODES,NAMES.type());
  assertEquals(List.of(Map.of("code","XAF","en","FCFA","fr","FCFA"),Map.of("code","XOF","en","FCFA","fr","FCFA")),NAMES.fallback());
  assertEquals("m19:config",FacilitySettings.editPermission("M19"));
 }
 @Test void acceptsCodeWithBothNamesRefusesLongCodes(){
  assertEquals(1,((List<?>)NAMES.check(List.of(Map.of("code","XAF","en","CFA francs","fr","francs CFA")))).size());
  assertThrows(IllegalArgumentException.class,()->NAMES.check(List.of(Map.of("code","XAFX","en","a","fr","b"))));
  assertThrows(IllegalArgumentException.class,()->NAMES.check(List.of(Map.of("code","XAF","en","a"))));
 }
}
