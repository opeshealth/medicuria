package org.medicuria.operations.billing;

import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** A specialty session handed over by the specialty service is on the bill once (V1337), on real PostgreSQL. Synthetic fixtures only. */
final class SpecialtySessionPgTest {
 private final BillingPgTest host=new BillingPgTest();
 private static void code(String expected,org.junit.jupiter.api.function.Executable e){assertEquals(expected,assertThrows(RuntimeException.class,e).getMessage());}

 @Test void aSessionIsStoredOnceWhateverIsSentAgain(){
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  var f=host.new Fx(false).configured();var capture=new ChargeCaptureService(f.core,f.billing);
  var specialty=f.actor("m19:session_capture");UUID session=UUID.randomUUID();
  Map<String,Object> body=f.m("sessionId",session.toString(),"patientRef",UUID.randomUUID().toString(),"specialtyCode","CARDIOLOGY","recordedAt","2026-12-23T08:00:00Z");
  var first=f.c(specialty);
  assertEquals(true,capture.specialtySession(first,body).get("added"));
  assertEquals(true,capture.specialtySession(first,body).get("added"),"the same command answers as the first time");
  assertEquals(false,capture.specialtySession(f.c(specialty),body).get("added"),"the same session under another key adds nothing");
  assertEquals(1,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_billable_items WHERE cell_id=? AND facility_id=? AND source_kind='SPECIALTY' AND source_ref=? AND source_code='CARDIOLOGY' AND status='UNPRICED'",Integer.class,f.cell,f.fac,session));
  assertEquals(1,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_audit_events WHERE cell_id=? AND facility_id=? AND entity_type='BILLABLE_SERVICE' AND entity_id=?",Integer.class,f.cell,f.fac,session));
  code("capability_denied",()->capture.specialtySession(f.c(f.actor("m19:read")),body));
 }
 /** A booked session that does not take place leaves the bill, and saying it again changes nothing. */
 @Test void aBookedSessionThatDoesNotTakePlaceIsNotCharged(){
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  var f=host.new Fx(false).configured();var capture=new ChargeCaptureService(f.core,f.billing);var cancelled=new CancelledServices(f.core,f.billing);
  var specialty=f.actor("m19:session_capture");UUID session=UUID.randomUUID();
  Map<String,Object> end=f.m("sessionId",session.toString(),"cancelledAt","2026-12-23T09:00:00Z");
  assertEquals(false,cancelled.specialtySession(f.c(specialty),end).get("cancelled"),"billing does not hold it yet");
  capture.specialtySession(f.c(specialty),f.m("sessionId",session.toString(),"patientRef",UUID.randomUUID().toString(),"specialtyCode","CARDIOLOGY","recordedAt","2026-12-23T08:00:00Z"));
  for(int i=0;i<2;i++)assertEquals(true,cancelled.specialtySession(f.c(specialty),end).get("cancelled"));
  assertEquals("VOID",host.admin().queryForObject("SELECT status FROM medicuria_operations.m19_billable_items WHERE facility_id=? AND source_ref=?",String.class,f.fac,session));
  code("capability_denied",()->cancelled.specialtySession(f.c(f.actor("m19:read")),end));
 }
}
