package org.medicuria.laboratory;

import java.util.List;

/** The drawn catalogue details of a TEST revision (V523): the recorded wire fingerprint of earlier requests does not change, and a request that carries details has its own. */
public class LabConfigCatalogueDetailsTest {
 static int n;
 static void yes(boolean b, String label) { n++; if (!b) throw new AssertionError("catalogue details check " + n + ": " + label); }
 public static void main(String[] args) {
  var plain = new LabConfigService.Proposal("T1", null, null, null, "Test one", "urn:x", "C1", "SPEC", null, null, null, null, "SRC-1", List.of("A1"));
  yes(!plain.hasCatalogueDetails(), "a proposal without details has none");
  yes(plain.commandPayload().equals("Proposal[testCode=T1, analyteCode=null, unit=null, reasonCode=null, display=Test one, terminologySystem=urn:x, terminologyCode=C1, specimenTypeCode=SPEC, lowerBound=null, upperBound=null, timerSeconds=null, escalateToRoleCode=null, sourceRef=SRC-1, requiredAnalytes=[A1]]"), "the earlier fingerprint is unchanged");
  var panelless = new LabConfigService.Proposal(null, null, null, "REASON_ONE", "Reason", null, null, null, null, null, null, null, "SRC-2", null);
  yes(panelless.commandPayload().endsWith("sourceRef=SRC-2]"), "a panel-less request keeps its fingerprint");
  var detailed = new LabConfigService.Proposal("T1", null, null, null, "Test one", "urn:x", "C1", "SPEC", null, null, null, null, "SRC-1", List.of("A1"), "HEMA", 120, "Purple tube", "3", "Label at the bedside");
  yes(detailed.hasCatalogueDetails(), "a proposal with details has them");
  yes(!detailed.commandPayload().equals(plain.commandPayload()), "details change the fingerprint of the request");
  yes(detailed.commandPayload().endsWith("sectionCode=HEMA, readyInMinutes=120, containerText=Purple tube, volumeMl=3, collectionNote=Label at the bedside]"), "details are appended last");
  System.out.println("LabConfigCatalogueDetailsTest: " + n + " checks passed");
 }
}
