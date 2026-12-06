package org.medicuria.registration;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.sql.SQLException;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.security.TrustedAccessContext;

/** Scheduling only: the pass itself is covered by PatientLookupIndexPgIntegrationTest. */
class PatientLookupAutoIndexTest {
 @Test void coalescesRetriesAfterFailureAndNeverThrows(){
  var opened=new int[]{0};var tasks=new ArrayDeque<Runnable>();
  var index=new PatientLookupAutoIndex(system->new PatientLookupIndexRunner(()->{opened[0]++;throw new SQLException("down");},new byte[32]),tasks::add);
  var caller=new TrustedAccessContext(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of("patient:read"),Set.of());
  index.request(caller,true);index.request(caller,true);
  assertEquals(1,tasks.size());
  tasks.poll().run();
  assertEquals(1,opened[0]);
  index.request(caller,false); // the failed pass is retried by the next read
  assertEquals(1,tasks.size());
 }
}
