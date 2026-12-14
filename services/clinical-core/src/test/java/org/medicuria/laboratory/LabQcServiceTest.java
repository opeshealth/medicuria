package org.medicuria.laboratory;

import java.math.BigDecimal;

/** The derived QC outcome (V512): inside the tolerance PASSED, at the boundary PASSED, outside FAILED. */
public class LabQcServiceTest {
 static int n;
 static void yes(boolean b, String label) { n++; if (!b) throw new AssertionError("qc outcome check " + n + ": " + label); }
 static void outcome(String expected, String measured, String target, String tolerance) {
  String got = LabQcService.outcomeOf(new BigDecimal(measured), new BigDecimal(target), new BigDecimal(tolerance));
  yes(expected.equals(got), measured + " vs " + target + " ± " + tolerance + " = " + got);
 }
 public static void main(String[] args) {
  outcome("PASSED", "5.5", "5.5", "0.3");
  outcome("PASSED", "5.8", "5.5", "0.3");
  outcome("PASSED", "5.2", "5.5", "0.3");
  outcome("FAILED", "5.9", "5.5", "0.3");
  outcome("FAILED", "5.1", "5.5", "0.3");
  outcome("PASSED", "100", "100", "0");
  outcome("FAILED", "100.01", "100", "0");
  outcome("PASSED", "-3", "-3.2", "0.5");
  System.out.println("LabQcServiceTest: " + n + " checks passed");
 }
}
