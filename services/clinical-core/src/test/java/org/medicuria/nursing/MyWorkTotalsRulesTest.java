package org.medicuria.nursing;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Instant;
import org.junit.jupiter.api.Test;

/**
 * The totals of a nurse's own work: valid period and time zone, and every figure limited to the caller. Needs no
 * database.
 */
class MyWorkTotalsRulesTest {
 private static final Instant T0=Instant.parse("2026-12-01T00:00:00Z");

 @Test void acceptsAMonthInTheHospitalZone(){
  assertEquals("Africa/Douala",MyWorkTotalsJdbc.check(T0,Instant.parse("2026-12-31T23:00:00Z"),"Africa/Douala").getId());
 }
 @Test void refusesAnEmptyReversedOrTooLongPeriod(){
  assertEquals("invalid_period",assertThrows(NursingDb.Refused.class,()->MyWorkTotalsJdbc.check(T0,T0,"UTC")).code());
  assertThrows(NursingDb.Refused.class,()->MyWorkTotalsJdbc.check(T0,T0.minusSeconds(1),"UTC"));
  assertThrows(NursingDb.Refused.class,()->MyWorkTotalsJdbc.check(T0,T0.plus(MyWorkTotalsJdbc.MAX_PERIOD).plusSeconds(1),"UTC"));
  assertThrows(NursingDb.Refused.class,()->MyWorkTotalsJdbc.check(null,T0,"UTC"));
 }
 @Test void refusesAnUnknownZone(){
  assertThrows(NursingDb.Refused.class,()->MyWorkTotalsJdbc.check(T0,T0.plusSeconds(60),"Mars/Base"));
  assertThrows(NursingDb.Refused.class,()->MyWorkTotalsJdbc.check(T0,T0.plusSeconds(60),"'; drop"));
 }
 /** Every figure is the caller's own: tenant, facility and actor are the first three binds, and no figure reads a table without the actor column. */
 @Test void everyFigureIsBoundToTheCallersOwnWork(){
  for(String sql:MyWorkTotalsJdbc.FIGURES.values()){
   assertTrue(sql.matches("(?s).*WHERE tenant_id=\\? AND facility_id=\\? AND [a-z_]+=\\? AND .*"),sql);
   assertFalse(sql.toLowerCase().contains("insert")||sql.toLowerCase().contains("update ")||sql.toLowerCase().contains("delete"),sql);
  }
  assertTrue(MyWorkTotalsJdbc.AVERAGE_WAIT.contains("started_by=?"));
  assertTrue(MyWorkTotalsJdbc.SEEN_BY_DAY.contains("started_by=?"));
  assertTrue(MyWorkTotalsJdbc.TOP_DIAGNOSES.contains("recorded_by=?"));
  assertEquals(java.util.List.of("patientsSeen","consultationsSigned","prescriptions","labRequests","imagingRequests","admissions","resultsReviewed"),
   java.util.List.copyOf(MyWorkTotalsJdbc.FIGURES.keySet()));
 }
}
