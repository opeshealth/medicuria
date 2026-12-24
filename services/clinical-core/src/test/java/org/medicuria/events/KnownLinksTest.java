package org.medicuria.events;

import static org.junit.jupiter.api.Assertions.*;

import java.sql.SQLException;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;

/** A link without a loop is named as not connected. Needs no database: the runners are never started. */
class KnownLinksTest{
 private static ClinicalOutboxRunner runner(Set<String> aggregates,Set<String> events){
  var d=new ClinicalOutboxDispatcher(()->{throw new SQLException("not used");},1,Duration.ofSeconds(1),Duration.ofSeconds(2));
  return new ClinicalOutboxRunner(d,aggregates,null,e->{},Clock.systemUTC(),null,()->{},events);
 }
 private static List<String> missing(ClinicalOutboxRunner...running){return KnownLinks.notConnected(List.of(running)).stream().map(l->l.event()==null?l.aggregate():l.event()).toList();}
 @Test void everyLinkWithoutALoopIsNamed(){
  assertEquals(KnownLinks.ALL.size(),missing().size());
  assertFalse(missing(runner(Set.of("lab_result"),null)).contains("lab_result"));
 }
 @Test void twoLinksOfTheSameRecordAreToldApartByTheirEvents(){
  var revocations=runner(Set.of("patient","patient_death"),Set.of("patient.identity_proof_revoked"));
  assertFalse(missing(revocations).contains("patient_death"));assertTrue(missing(revocations).contains("patient.merged"));
  assertFalse(missing(revocations,runner(Set.of("patient"),Set.of("patient.merged","patient.unmerged"))).contains("patient.merged"));
 }
}
