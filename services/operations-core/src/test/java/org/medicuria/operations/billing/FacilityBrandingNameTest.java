package org.medicuria.operations.billing;

import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.api.FacilityBranding;

class FacilityBrandingNameTest {
 private static FacilityBranding.Values named(String fr){return new FacilityBranding.Values("Test Hospital",fr,null,null,null,null,null,null);}
 @Test void aFrenchCopyHasTheFrenchNameWhenThereIsOne(){
  assertEquals("Hôpital de test",named("Hôpital de test").nameIn("fr"));
  assertEquals("Test Hospital",named("Hôpital de test").nameIn("en"));
  assertEquals("Test Hospital",named("Hôpital de test").nameIn("bi"));
  assertEquals("Test Hospital",named(null).nameIn("fr"));
 }
}
