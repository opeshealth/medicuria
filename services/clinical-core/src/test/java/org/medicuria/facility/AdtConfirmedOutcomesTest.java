package org.medicuria.facility;
import org.medicuria.security.TrustedAccessContext;
import java.lang.reflect.Proxy;import java.time.Instant;import java.util.*;
/** GET /adt/outcomes-confirmed/{days}: refuses without bed:read and outside 1-90 days before any database work. */
public class AdtConfirmedOutcomesTest {
 static int n;static void ok(boolean b,String m){if(!b)throw new AssertionError(m);n++;}
 static String refused(Runnable r){try{r.run();return null;}catch(BedOccupancyJdbc.Refused e){return e.getMessage();}}
 public static void main(String[] args){
  boolean[] opened={false};
  BedOccupancyJdbc.Connections conns=()->{opened[0]=true;throw new java.sql.SQLException("no database in unit test");};
  var gateway=(EncounterAdmissionGateway)Proxy.newProxyInstance(AdtConfirmedOutcomesTest.class.getClassLoader(),new Class<?>[]{EncounterAdmissionGateway.class},(p,m,a)->{throw new UnsupportedOperationException();});
  var svc=new AdtWorkflowJdbc(conns,gateway,GatedPlacementGuard.PatientGate.NONE);
  var t=UUID.randomUUID();var f=UUID.randomUUID();var u=UUID.randomUUID();
  var noRead=new TrustedAccessContext(t,f,u,Set.of("workspace:clinical"),Set.of());
  var reader=new TrustedAccessContext(t,f,u,Set.of("bed:read"),Set.of());
  var now=Instant.parse("2026-12-19T08:00:00Z");
  ok(refused(()->svc.confirmedOutcomes(noRead,now,30))!=null,"no bed:read refused");
  ok(refused(()->svc.confirmedOutcomes(reader,now,0))!=null,"0 days refused");
  ok(refused(()->svc.confirmedOutcomes(reader,now,91))!=null,"91 days refused");
  ok(!opened[0],"no database touched when refused");
  System.out.println("AdtConfirmedOutcomesTest "+n+" checks passed");
 }
}
