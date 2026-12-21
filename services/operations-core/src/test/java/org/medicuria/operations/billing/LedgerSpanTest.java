package org.medicuria.operations.billing;

import static org.junit.jupiter.api.Assertions.*;
import java.time.Instant;
import java.time.ZoneId;
import org.junit.jupiter.api.Test;

/** From and To days of a ledger read: whole days of the facility, both included. */
class LedgerSpanTest{
 private static final ZoneId DOUALA=ZoneId.of("Africa/Douala");
 @Test void bothDaysAreIncludedInTheFacilitysDay(){
  LedgerSpan s=LedgerSpan.of("2026-12-01","2026-12-01",DOUALA);
  assertEquals(Instant.parse("2026-11-30T23:00:00Z"),s.from().toInstant());
  assertEquals(Instant.parse("2026-12-01T23:00:00Z"),s.until().toInstant());
 }
 @Test void eachDayIsOptional(){
  assertEquals(LedgerSpan.ALL,LedgerSpan.of(null," ",DOUALA));
  assertNull(LedgerSpan.of("2026-12-01",null,DOUALA).until());
 }
 @Test void aWrongDayIsRefused(){
  assertThrows(BillingException.class,()->LedgerSpan.of("01/12/2026",null,DOUALA));
  assertThrows(BillingException.class,()->LedgerSpan.of("2026-12-02","2026-12-01",DOUALA));
 }
}
