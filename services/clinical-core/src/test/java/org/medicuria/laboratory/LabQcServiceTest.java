package org.medicuria.laboratory;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Set;

/** The derived QC outcome (V512), which failed controls are still open, and when a typed result must say how it was measured. */
public class LabQcServiceTest {
 static int n;
 static void yes(boolean b, String label) { n++; if (!b) throw new AssertionError("qc outcome check " + n + ": " + label); }
 static void outcome(String expected, String measured, String target, String tolerance) {
  String got = LabQcService.outcomeOf(new BigDecimal(measured), new BigDecimal(target), new BigDecimal(tolerance));
  yes(expected.equals(got), measured + " vs " + target + " ± " + tolerance + " = " + got);
 }
 /** One control; the times are minutes after a fixed moment. */
 static LabQcService.Control run(String level, String outcome, int measured, int recorded) {
  Instant t = Instant.parse("2026-12-28T08:00:00Z");
  return new LabQcService.Control(level, outcome, t.plusSeconds(60L * measured), t.plusSeconds(60L * recorded));
 }
 static void open(Set<String> expected, String label, LabQcService.Control... runs) {
  var got = LabQcService.openLevels(List.of(runs));
  yes(expected.equals(Set.copyOf(got)), label + " = " + got);
 }
 static LabResultService.Entry typed(String kind, String method, String analyser) {
  return new LabResultService.Entry("T", "A", kind, "5", null, method, Instant.EPOCH, analyser);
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
  open(Set.of(), "no control");
  open(Set.of("L1"), "a failure alone", run("L1", "FAILED", 0, 0));
  open(Set.of(), "a later pass of the same level", run("L1", "FAILED", 0, 0), run("L1", "PASSED", 5, 5));
  open(Set.of("L1"), "a pass of another level", run("L1", "FAILED", 0, 0), run("L2", "PASSED", 5, 5));
  open(Set.of("L1"), "a pass measured before the failure and recorded after it", run("L1", "FAILED", 10, 10), run("L1", "PASSED", 5, 20));
  open(Set.of(), "a failure recorded late, measured before the pass", run("L1", "PASSED", 10, 10), run("L1", "FAILED", 5, 20));
  open(Set.of(), "measured in the same minute, the pass recorded last", run("L1", "FAILED", 5, 5), run("L1", "PASSED", 5, 6));
  open(Set.of("L1"), "measured in the same minute, the failure recorded last", run("L1", "PASSED", 5, 5), run("L1", "FAILED", 5, 6));
  open(Set.of("L1"), "the same moment twice keeps the failure", run("L1", "PASSED", 5, 5), run("L1", "FAILED", 5, 5));
  open(Set.of("L1"), "a warning is no pass", run("L1", "FAILED", 0, 0), run("L1", "WARNING", 5, 5));
  open(Set.of("L2"), "two failures, one repaired", run("L1", "FAILED", 0, 0), run("L2", "FAILED", 0, 0), run("L1", "PASSED", 5, 5));
  yes(LabResultService.sourceMissing(typed("QUANTITY", null, null)), "a number with neither analyser nor method");
  yes(LabResultService.sourceMissing(typed("TEXT", null, null)), "words with neither analyser nor method");
  yes(!LabResultService.sourceMissing(typed("QUANTITY", "MANUAL", null)), "a manual method is enough");
  yes(!LabResultService.sourceMissing(typed("QUANTITY", null, "M1")), "a named analyser has its own check");
  yes(!LabResultService.sourceMissing(typed("NOT_PERFORMED", null, null)), "a test not done, or a withdrawal, was measured on nothing");
  System.out.println("LabQcServiceTest: " + n + " checks passed");
 }
}
