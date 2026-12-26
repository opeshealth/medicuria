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

 /** V1399: assigning and closing work with the rights the service really has; two people closing at once leave one closure, and nobody closes their own report. */
 @Test void anIncidentIsAssignedAndClosedOnceByAnotherPerson()throws Exception{
  ready();var f=new NursingFixture();var reporter=f.who(CAPS);var director=f.who(CAPS);var second=f.who(CAPS);
  UUID id=UUID.fromString((String)incidents(f).report(reporter,UUID.randomUUID(),new IncidentJdbc.ReportInput("NEAR_MISS","NO_HARM","synthetic report to close",null,"Reception",
   null,null,null,null,null,null,false),f.now).body().get("incidentId"));
  incidents(f).followUp(director,UUID.randomUUID(),id,"ASSIGN",1,second.actorId(),null);
  refused("self_close_refused",()->incidents(f).followUp(reporter,UUID.randomUUID(),id,"CLOSE",2,null,"synthetic review"));
  // The database says the same without the service: the guard reads the reporter although it takes no lock on the report.
  var own=assertThrows(java.sql.SQLException.class,()->insertFollowUp(f,reporter,id,3));
  assertEquals("23514",own.getSQLState(),own.getMessage());
  int closed=0;
  try(var pool=java.util.concurrent.Executors.newFixedThreadPool(2)){
   var tries=new ArrayList<java.util.concurrent.Future<?>>();
   for(var who:List.of(director,second))tries.add(pool.submit(()->incidents(f).followUp(who,UUID.randomUUID(),id,"CLOSE",2,null,"synthetic review")));
   for(var t:tries)try{t.get(30,java.util.concurrent.TimeUnit.SECONDS);closed++;}
    catch(java.util.concurrent.ExecutionException e){assertInstanceOf(org.medicuria.nursing.NursingDb.Refused.class,e.getCause());}
  }
  assertEquals(1,closed);
  assertEquals(1L,f.count("SELECT count(*) FROM incident_follow_up_events WHERE incident_id=? AND kind='CLOSE'",id));
  var late=assertThrows(java.sql.SQLException.class,()->insertFollowUp(f,director,id,4));
  assertTrue(late.getMessage().contains("incident is closed"),late.getMessage());
 }
 /** The person named to follow an incident up finds and opens it without reading the whole hospital list, and cannot close it. */
 @Test void thePersonAssignedOpensTheIncidentAndNobodyElseDoes()throws Exception{
  ready();var f=new NursingFixture();var staff=Set.of("incident:report","incident:read");
  var reporter=f.who(CAPS);var director=f.who(CAPS);var assignee=f.who(staff);var next=f.who(staff);
  UUID id=UUID.fromString((String)incidents(f).report(reporter,UUID.randomUUID(),new IncidentJdbc.ReportInput("NEAR_MISS","NO_HARM","synthetic report to follow up",null,"Reception",
   null,null,null,null,null,null,true),f.now).body().get("incidentId"));
  assertFalse(lists(incidents(f).list(assignee,"assigned",100),id.toString()),"nothing before the assignment");
  incidents(f).followUp(director,UUID.randomUUID(),id,"ASSIGN",1,assignee.actorId(),"please look at the floor");
  var row=(Map<?,?>)((List<?>)incidents(f).list(assignee,"assigned",100).get("incidents")).getFirst();
  assertEquals(id.toString(),row.get("incidentId"));assertEquals(true,row.get("assignedToMe"));assertEquals("please look at the floor",row.get("assignmentNote"));
  assertNull(row.get("reportedById"),"a hidden reporter stays hidden");
  assertFalse(lists(incidents(f).list(assignee,"mine",100),id.toString()),"it is not their own report");
  refused("permission_denied",()->incidents(f).followUp(assignee,UUID.randomUUID(),id,"CLOSE",2,null,"synthetic"));
  var extras=new org.medicuria.incidents.IncidentDraftsAndAdditions(f::scoped,NursingFixture.AUTH);
  extras.add(assignee,UUID.randomUUID(),id,"the floor is repaired");
  assertEquals(1,((List<?>)extras.additions(assignee,id).get("additions")).size());
  refused("not_found",()->extras.additions(next,id));
  // Given to another person: the first one no longer sees it.
  incidents(f).followUp(director,UUID.randomUUID(),id,"ASSIGN",2,next.actorId(),null);
  assertTrue(lists(incidents(f).list(next,"assigned",100),id.toString()));
  assertFalse(lists(incidents(f).list(assignee,"assigned",100),id.toString()));
  refused("not_found",()->extras.additions(assignee,id));
 }
 /** A job without any incident right that was given an incident reads that one, and nothing else. */
 @Test void anAssigneeWithoutIncidentRightsReadsOnlyWhatWasGiven()throws Exception{
  ready();var f=new NursingFixture();var director=f.who(CAPS);var plain=f.who(Set.of("bed:read"));var other=f.who(Set.of("bed:read"));
  java.util.function.Supplier<UUID> report=()->UUID.fromString((String)incidents(f).report(f.who(CAPS),UUID.randomUUID(),new IncidentJdbc.ReportInput("NEAR_MISS","NO_HARM","synthetic report",null,"Reception",
   null,null,null,null,null,null,true),f.now).body().get("incidentId"));
  UUID given=report.get(),notGiven=report.get();
  incidents(f).followUp(director,UUID.randomUUID(),given,"ASSIGN",1,plain.actorId(),"please look");
  var rows=(List<?>)incidents(f).list(plain,"assigned",100).get("incidents");
  assertEquals(1,rows.size());assertEquals(given.toString(),((Map<?,?>)rows.getFirst()).get("incidentId"));
  assertEquals(List.of(),incidents(f).list(other,"assigned",100).get("incidents"),"nobody else sees it");
  refused("permission_denied",()->incidents(f).list(plain,"mine",100));refused("permission_denied",()->incidents(f).list(plain,"unit",100));
  var extras=new org.medicuria.incidents.IncidentDraftsAndAdditions(f::scoped,NursingFixture.AUTH);
  assertEquals(List.of(),extras.additions(plain,given).get("additions"));
  refused("permission_denied",()->extras.additions(plain,notGiven));refused("permission_denied",()->extras.additions(other,given));
 }
 private static void insertFollowUp(NursingFixture f,TrustedAccessContext a,UUID incident,long revision)throws java.sql.SQLException{
  try(var c=f.scoped(a).open();var s=c.prepareStatement("INSERT INTO incident_follow_up_events (tenant_id,facility_id,event_id,incident_id,command_id,kind,revision,note,recorded_by,authorization_ref) VALUES (?,?,?,?,?,'CLOSE',?,'synthetic',?,'SYNTH-AUTH-REF')")){
   int i=1;for(Object v:new Object[]{a.tenantId(),a.facilityId(),UUID.randomUUID(),incident,UUID.randomUUID(),revision,a.actorId()})s.setObject(i++,v);
   s.executeUpdate();c.rollback();
  }
 }
}
