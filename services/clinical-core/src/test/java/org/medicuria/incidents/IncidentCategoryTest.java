package org.medicuria.incidents;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;
import org.medicuria.nursing.NursingDb.Refused;

/** V1147: the Reception drawing's "Privacy" incident kind is the PRIVACY_BREACH category (code and labels accepted). */
class IncidentCategoryTest {
 @Test void privacyBreachIsAClosedVocabularyCategory(){
  assertTrue(IncidentJdbc.CATEGORIES.contains("PRIVACY_BREACH"));
  assertEquals("PRIVACY_BREACH",IncidentJdbc.category("PRIVACY_BREACH"));
  assertEquals("PRIVACY_BREACH",IncidentJdbc.category(" privacy breach "));
  assertEquals("PRIVACY_BREACH",IncidentJdbc.category("Privacy"));
 }
 @Test void unknownCategoriesStillRefused(){
  assertThrows(Refused.class,()->IncidentJdbc.category("GOSSIP"));
 }
}
