package org.medicuria.doseadministration;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.http.BearerAdmission;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedSessionAdmission;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.doseadministration.DoseAdministrationPgFixture.*;
import static org.medicuria.safety.SafetyPgFixture.*;

/** M09 staff worklist (doses due or overdue in my care scope) over loopback HTTP -> bearer admission -> restricted PostgreSQL 18.6 role. Synthetic data only. */
final class MedicationWorklistHttpPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private final DoseAdministrationPgFixture m=new DoseAdministrationPgFixture();private final SafetyPgFixture fx=m.fx;
 private final UUID ward=UUID.randomUUID(),facility=UUID.randomUUID(),noRead=UUID.randomUUID(),empty=UUID.randomUUID(),elsewhere=UUID.randomUUID();
 private final Map<String,String> env=new HashMap<>();
 private final Set<UUID> cared=java.util.concurrent.ConcurrentHashMap.newKeySet();
 private HttpServer server;private final HttpClient client=HttpClient.newHttpClient();private URI base;
 private static final String PATH=DoseAdministrationHttpHandler.WORKLIST;
 private static String tok(String n){return "MEDICURIA_M09_WORKLIST_TOKEN_"+n+"_0123456789";}
 private void start(boolean enabled)throws Exception{
  m.setup(false);
  if(enabled){env.put("MEDICURIA_M09_ENABLED","true");env.put("MEDICURIA_M09_AUTHORIZATION_REF",AUTH);}
  Map<String,UUID> actors=Map.of(tok("WARD"),ward,tok("FACILITY"),facility,tok("NOREAD"),noRead,tok("EMPTY"),empty,tok("ELSE"),elsewhere);Instant now=Instant.now();
  var session=new TrustedSessionAdmission(t->{UUID a=actors.get(t);return a==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",a,fx.tenant,a.equals(elsewhere)?fx.fac2:fx.fac,now.minusSeconds(60),now.plusSeconds(600),true,false));},
   id->{UUID a=id.actor();
    Set<String> caps=a.equals(facility)||a.equals(elsewhere)?Set.of("medication:read","medication:facility"):a.equals(noRead)?Set.of("medication:check"):Set.of("medication:read");
    return Optional.of(new TrustedSessionAdmission.Privileges(caps,a.equals(empty)?Set.of():cared,true,true));},"synthetic-issuer","medicuria-tests");
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  server.createContext("/",new DoseAdministrationHttpHandler(new BearerAdmission(session),a->fx.scoped(a),Clock.systemUTC(),new ModuleGate("M09",env::get),m.ports));server.start();
  base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
 }
 private HttpResponse<String> get(String query,String token)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(PATH+query));if(token!=null)b.header("Authorization","Bearer "+token);
  return client.send(b.GET().build(),HttpResponse.BodyHandlers.ofString());
 }
 private static int items(String body){return body.split("\"doseId\"").length-1;}

 @Test void darkUntilBothFlagsAreConfigured()throws Exception{
  ready();start(false);try{
   for(String t:new String[]{null,tok("WARD")}){var r=get("",t);assertEquals(503,r.statusCode());assertTrue(r.body().contains("module_not_authorized"));}
  }finally{server.stop(0);}
 }
 @Test void listsUnrecordedDueAndOverdueDosesInCareScopeWithATotal()throws Exception{
  ready();start(true);try{
   UUID mine=fx.patient(),other=fx.patient();cared.add(mine);
   var due=m.put(UUID.randomUUID(),mine,1,"ACTIVE",Set.of(),Instant.now().minusSeconds(60));
   var overdue=m.put(UUID.randomUUID(),mine,1,"ACTIVE",Set.of(),Instant.now().minusSeconds(3*3600));
   var later=m.put(UUID.randomUUID(),mine,1,"ACTIVE",Set.of(),Instant.now().plusSeconds(5*3600));
   var held=m.put(UUID.randomUUID(),mine,1,"HELD",Set.of(),Instant.now().minusSeconds(60));
   var notMine=m.put(UUID.randomUUID(),other,1,"ACTIVE",Set.of(),Instant.now().minusSeconds(60));
   var r=get("",tok("WARD"));assertEquals(200,r.statusCode(),r.body());String b=r.body();
   assertTrue(b.contains(due.doseId().toString())&&b.contains(overdue.doseId().toString()),b);
   assertFalse(b.contains(later.doseId().toString()),"not yet due (beyond the policy's early tolerance)");
   assertFalse(b.contains(held.doseId().toString()),"held orders are not due");
   assertFalse(b.contains(notMine.doseId().toString()),"outside the caller's care scope");
   assertTrue(b.contains("\"total\":2")&&b.contains("\"overdue\":1")&&b.contains("\"page\":0")&&b.contains("\"size\":25"),b);
   var fac=get("",tok("FACILITY")).body();assertTrue(fac.contains(notMine.doseId().toString())&&fac.contains("\"total\":3"),"medication:facility sees the facility: "+fac);
   var p1=get("?page=0&size=1",tok("WARD")).body();assertEquals(1,items(p1));assertTrue(p1.contains("\"total\":2"));assertTrue(p1.indexOf(overdue.doseId().toString())>0,"earliest first");
   assertEquals(1,items(get("?page=1&size=1",tok("WARD")).body()));
   assertEquals(0,items(get("?page=5&size=1",tok("WARD")).body()));
   assertEquals(4L,count("SELECT count(*) FROM safety_command_audit WHERE tenant_id=? AND operation='medication.read.worklist' AND outcome='OK' AND actor_id=?",fx.tenant,ward));
  }finally{server.stop(0);}
 }
 @Test void recordedDosesLeaveTheWorklist()throws Exception{
  ready();start(true);try{
   UUID p=fx.patient();cared.add(p);m.assess(p);
   var o=m.put(UUID.randomUUID(),p,1,"ACTIVE",Set.of(),fx.now);
   assertTrue(get("",tok("WARD")).body().contains(o.doseId().toString()));
   var a=m.nurse();
   var ck=m.svc(a).check(a,UUID.randomUUID(),check(o),fx.now);
   assertEquals("ADMINISTERED",m.svc(a).administer(a,UUID.randomUUID(),give(o,ck.checkId(),ck.safetyRevision(),null,fx.now),fx.now).outcome());
   var after=get("",tok("WARD")).body();assertFalse(after.contains(o.doseId().toString()),after);assertTrue(after.contains("\"total\":0"));
  }finally{server.stop(0);}
 }
 @Test void permissionScopeFacilityAndQueryAreEnforced()throws Exception{
  ready();start(true);try{
   UUID p=fx.patient();cared.add(p);m.put(UUID.randomUUID(),p,1,"ACTIVE",Set.of(),Instant.now().minusSeconds(60));
   assertEquals(401,get("",null).statusCode());
   assertEquals(403,get("",tok("NOREAD")).statusCode(),"medication:read is required");
   assertTrue(get("",tok("EMPTY")).body().contains("\"total\":0"),"no care scope, no rows");
   assertTrue(get("",tok("ELSE")).body().contains("\"total\":0"),"another facility sees nothing");
   for(String q:List.of("?size=0","?size=101","?page=-1","?page=1&page=2","?patient="+p,"?size=2&page=1"))assertEquals(400,get(q,tok("WARD")).statusCode(),q);
   assertEquals(404,call("/api/v1/clinical/patients/"+p+"/medication-administration-record?page=0").statusCode(),"other M09 routes still take no query");
   var post=HttpRequest.newBuilder(base.resolve(PATH)).header("Authorization","Bearer "+tok("WARD")).header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofString("{}"));
   assertEquals(405,client.send(post.build(),HttpResponse.BodyHandlers.ofString()).statusCode());
   var forged=HttpRequest.newBuilder(base.resolve(PATH)).header("Authorization","Bearer "+tok("WARD")).header("X-Facility-Id",fx.fac2.toString());
   assertEquals(400,client.send(forged.GET().build(),HttpResponse.BodyHandlers.ofString()).statusCode());
  }finally{server.stop(0);}
 }
 private HttpResponse<String> call(String path)throws Exception{
  return client.send(HttpRequest.newBuilder(base.resolve(path)).header("Authorization","Bearer "+tok("WARD")).GET().build(),HttpResponse.BodyHandlers.ofString());
 }
}
