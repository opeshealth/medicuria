package org.medicuria.facility;

import java.sql.*;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.junit.jupiter.api.*;
import org.medicuria.safety.SafetyPgFixture;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.wardlist.StayDetails;
import org.medicuria.wardlist.TransferDetails;
import static org.junit.jupiter.api.Assertions.*;

/** V801/R801 transfer request details on the restricted runtime role with FORCE ROW LEVEL SECURITY. Synthetic identities only. */
final class TransferDetailsPgIntegrationTest {
 private final SafetyPgFixture f=new SafetyPgFixture();
 private TrustedAccessContext doctor;
 private UUID patient;
 private final UUID encounter=UUID.randomUUID();
 private final Instant now=Instant.now().minusSeconds(60).truncatedTo(ChronoUnit.MILLIS);
 private interface SqlWork<T>{T run(Connection c) throws Exception;}

 @BeforeEach void setup() throws Exception {
  Assumptions.assumeTrue(SafetyPgFixture.enabled());
  f.base();
  patient=f.patient();
  doctor=SafetyPgFixture.seeing(f.who(Set.of("medication:prescribe","nursing_task:read")),patient);
 }
 private <T> T tx(TrustedAccessContext a,SqlWork<T> w) throws Exception {
  try(Connection c=f.scoped(a).open()){try{T out=w.run(c);c.commit();return out;}catch(Exception e){c.rollback();throw e;}}
 }

 @Test void detailsAreRecordedOnceAppendOnlyAndReadBack() throws Exception {
  var entry=new TransferDetails.Entry(UUID.randomUUID(),"Needs cardiac monitoring","Stable on 2 L oxygen",true,null);
  var first=tx(doctor,c->TransferDetails.record(c,doctor,encounter,patient,entry,now));
  assertFalse(first.replayed());assertEquals(1,first.revision());
  // A retry after a lost reply is answered from the stored row.
  var again=tx(doctor,c->TransferDetails.record(c,doctor,encounter,patient,entry,now.plusSeconds(2)));
  assertTrue(again.replayed());assertEquals(1,again.revision());
  var other=new TransferDetails.Entry(entry.command(),"Different reason","Stable on 2 L oxygen",true,null);
  var e=assertThrows(StayDetails.Refused.class,()->tx(doctor,c->TransferDetails.record(c,doctor,encounter,patient,other,now)));
  assertEquals("command_id_reused",e.code());
  var second=tx(doctor,c->TransferDetails.record(c,doctor,encounter,patient,new TransferDetails.Entry(UUID.randomUUID(),"Needs cardiac monitoring","Now on room air",false,null),now));
  assertEquals(2,second.revision());
  var read=tx(doctor,c->TransferDetails.read(c,doctor,encounter,patient));
  assertEquals(2,read.get("revision"));
  assertEquals(2,((List<?>)read.get("history")).size());
  assertEquals(2,SafetyPgFixture.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_type='transfer_details' AND event_type='transfer.details_recorded' AND aggregate_id=?",encounter));
  try(Connection c=SafetyPgFixture.admin()){
   assertThrows(SQLException.class,()->SafetyPgFixture.exec(c,"UPDATE ward_transfer_details SET reason='x' WHERE encounter_id=?",encounter));
  }
  // Another facility sees nothing.
  var outsider=f.who(f.tenant,f.fac2,Set.of("nursing_task:read"));
  var none=tx(outsider,c->TransferDetails.read(c,outsider,encounter,patient));
  assertEquals(0,none.get("revision"));
 }
}
