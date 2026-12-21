package org.medicuria.nursing;

import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.incidents.IncidentJdbc;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.nursing.NursingFixture.refused;

/**
 * Patient-safety incidents (the Reception "Incidents" page) on a REAL PostgreSQL 18.6 as the restricted runtime role: a report made in
 * one facility is not listed, opened or followed up from another facility or another tenant, even by the same person. Synthetic data only.
 */
final class IncidentFacilityPgIntegrationTest {
 private static void ready(){org.junit.jupiter.api.Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static final Set<String> CAPS=Set.of("incident:report","incident:read","incident:read_unit","incident:manage");
 private static IncidentJdbc incidents(NursingFixture f){return new IncidentJdbc(f::scoped,NursingFixture.AUTH);}
 private static boolean lists(Map<String,Object> page,String id){
  return ((List<?>)page.get("incidents")).stream().anyMatch(r->id.equals(((Map<?,?>)r).get("incidentId")));
 }

 /** V1158: the drawn IN- number counts per hospital; two hospitals of one tenant both start at 1 and a retry takes no second number. */
 @Test void reportsAreNumberedPerFacilityByTheDatabase()throws Exception{
  ready();var f=new NursingFixture();var here=f.who(CAPS);var there=new TrustedAccessContext(f.tenant,f.fac2,here.actorId(),CAPS,Set.of());
  var in=new IncidentJdbc.ReportInput("NEAR_MISS","NO_HARM","synthetic numbered report",null,"Reception",null,null,null,null,null,null,false);
  UUID command=UUID.randomUUID();
  assertEquals(1L,incidents(f).report(here,command,in,f.now).body().get("number"));
  incidents(f).report(here,command,in,f.now);
  assertEquals(2L,incidents(f).report(here,UUID.randomUUID(),in,f.now).body().get("number"));
  assertEquals(1L,incidents(f).report(there,UUID.randomUUID(),in,f.now).body().get("number"),"the other hospital counts for itself");
 }

 @Test void anIncidentIsInvisibleAndUnchangeableFromAnotherFacilityOrTenant()throws Exception{
  ready();var f=new NursingFixture();
  var reporter=f.who(CAPS);
  var made=incidents(f).report(reporter,UUID.randomUUID(),new IncidentJdbc.ReportInput("NEAR_MISS","NO_HARM","synthetic desk near miss",null,"Reception",
   null,null,null,null,null,null,false),f.now);
  String id=(String)made.body().get("incidentId");
  assertTrue(lists(incidents(f).list(reporter,"mine",100),id),"the reporter sees it at home");
  // The same person signed in at another facility, and a manager of another tenant.
  var sameUserElsewhere=new TrustedAccessContext(f.tenant,f.fac2,reporter.actorId(),CAPS,Set.of());
  for(var other:List.of(sameUserElsewhere,f.who(f.tenant2,f.fac3,CAPS))){
   assertFalse(lists(incidents(f).list(other,"mine",100),id),"another facility's own list does not show it");
   assertFalse(lists(incidents(f).list(other,"unit",100),id),"another facility's unit list does not show it");
   refused("not_found",()->incidents(f).followUp(other,UUID.randomUUID(),UUID.fromString(id),"ASSIGN",1,UUID.randomUUID(),null));
  }
  assertEquals(0L,f.count("SELECT count(*) FROM incident_follow_up_events WHERE incident_id=?",UUID.fromString(id)),"nothing written");
 }
}
