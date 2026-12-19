package org.medicuria.laboratory;

import java.math.BigDecimal;

/** Input checks of the send-out service (V620) that run before any database work: price, date, telephone and text limits. */
public class LabSendoutValidationTest {
 static int n;
 static void yes(boolean b, String label) { n++; if (!b) throw new AssertionError("send-out check " + n + ": " + label); }
 static boolean refused(Runnable r) {
  try { r.run(); return false; } catch (LabKernel.Refused e) { return "invalid_sendout".equals(e.code()); }
 }
 public static void main(String[] args) {
  yes(LabSendoutService.optPrice(null) == null, "no price");
  yes(new BigDecimal("15000").equals(LabSendoutService.optPrice("15000")), "whole price");
  yes(new BigDecimal("12.50").equals(LabSendoutService.optPrice(" 12.50 ")), "price with cents");
  yes(refused(() -> LabSendoutService.optPrice("-1")), "negative price refused");
  yes(refused(() -> LabSendoutService.optPrice("1.234")), "three decimals refused");
  yes(refused(() -> LabSendoutService.optPrice("abc")), "not a number refused");
  yes(LabSendoutService.optDate("2026-12-24") != null, "date read");
  yes(refused(() -> LabSendoutService.optDate("24/12/2026")), "other date shape refused");
  yes("+237 6 99 00 00 00".equals(LabSendoutService.telephone("+237 6 99 00 00 00")), "telephone kept");
  yes(refused(() -> LabSendoutService.telephone("call me")), "letters in telephone refused");
  yes(refused(() -> LabSendoutService.text("  ", 10)), "blank refused");
  yes(refused(() -> LabSendoutService.text("x".repeat(11), 10)), "too long refused");
  yes(LabSendoutService.REASONS.contains("NOT_DONE_ON_SITE") && LabSendoutService.REASONS.size() == 4, "four drawn reasons");
  yes(LabSendoutService.TEMPERATURES.size() == 3, "three drawn temperatures");
  System.out.println("LabSendoutValidationTest: " + n + " checks passed");
 }
}
