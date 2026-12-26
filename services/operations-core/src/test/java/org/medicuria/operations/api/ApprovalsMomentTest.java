package org.medicuria.operations.api;

import java.sql.Timestamp;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** The times of the approvals inbox say their zone, so no browser reads them as its own local time. */
final class ApprovalsMomentTest {
 @Test void aMomentCarriesItsZoneAndAMissingOneStaysMissing(){
  Instant at=Instant.parse("2026-12-24T10:11:12.100Z");
  assertEquals(at.toString(),ApprovalsSource.moment(Timestamp.from(at)));
  assertNull(ApprovalsSource.moment(null));
 }
}
