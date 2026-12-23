package org.medicuria.safety;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.medicuria.security.TrustedAccessContext;

/** The first hour after midnight in Douala is already the new day (HND-11). */
class HospitalDayTest {
 private static final TrustedAccessContext NURSE=new TrustedAccessContext(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of(),Set.of());
 private static final Instant HALF_PAST_MIDNIGHT=Instant.parse("2026-12-22T23:30:00Z");
 @AfterEach void reset(){HospitalDay.in(a->ZoneOffset.UTC);}
 @Test void theDayIsTheHospitals(){
  assertEquals(LocalDate.of(2026,12,22),HospitalDay.of(NURSE,HALF_PAST_MIDNIGHT),"no zone given yet: the UTC day");
  HospitalDay.in(a->ZoneId.of("Africa/Douala"));
  assertEquals(LocalDate.of(2026,12,23),HospitalDay.of(NURSE,HALF_PAST_MIDNIGHT));
 }
}
