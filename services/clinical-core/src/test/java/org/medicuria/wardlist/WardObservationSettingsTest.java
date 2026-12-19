package org.medicuria.wardlist;

import java.nio.file.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/** V821 ward settings without a database: permissions, bounds equal V821 CHECKs, two-person route shape, forced RLS and guard. */
public final class WardObservationSettingsTest {
 static int n;static void ok(boolean b,String m){if(!b)throw new AssertionError(m);n++;}
 static String refused(Runnable r){try{r.run();return null;}catch(WardObservationSettings.Refused e){return e.code();}}
 static Path find(String rel){for(Path p:List.of(Paths.get(rel),Paths.get("../..",rel)))if(Files.isRegularFile(p))return p;throw new AssertionError("not found: "+rel);}
 static WardObservationSettings.Proposal prop(Map<String,Integer> over){
  Map<String,Integer> m=new LinkedHashMap<>();for(var b:WardObservationSettings.NUMBERS)m.put(b.name(),b.dflt());m.putAll(over);
  return new WardObservationSettings.Proposal(UUID.randomUUID(),m,Map.of("cleanBeforeReuse",true,"isolationWarning",true),"POLICY_UPDATE");
 }
 public static void main(String[] args)throws Exception{
  var t=UUID.randomUUID();var f=UUID.randomUUID();var u=UUID.randomUUID();
  var reader=new TrustedAccessContext(t,f,u,Set.of("bed:read"),Set.of());
  var admin=new TrustedAccessContext(t,f,u,Set.of("clinical:workflow_rules"),Set.of());
  var none=new TrustedAccessContext(t,f,u,Set.of(),Set.of());
  ok("permission_denied".equals(refused(()->WardObservationSettings.checkRead(none))),"read needs bed:read");
  ok(refused(()->WardObservationSettings.checkRead(reader))==null,"ward reader reads");
  ok("permission_denied".equals(refused(()->WardObservationSettings.checkPropose(reader,prop(Map.of())))),"reader cannot propose");
  ok(refused(()->WardObservationSettings.checkPropose(admin,prop(Map.of())))==null,"defaults are a valid proposal");
  for(var b:WardObservationSettings.NUMBERS){
   ok("invalid_settings".equals(refused(()->WardObservationSettings.checkPropose(admin,prop(Map.of(b.name(),b.max()+1))))),b.name()+" above max refused");
   ok("invalid_settings".equals(refused(()->WardObservationSettings.checkPropose(admin,prop(Map.of(b.name(),b.min()-1))))),b.name()+" below min refused");
  }
  ok("invalid_settings".equals(refused(()->WardObservationSettings.checkDecide(admin,UUID.randomUUID(),"MAYBE","POLICY_UPDATE"))),"unknown decision refused");
  ok(WardObservationSettingsHttpHandler.handles("/api/v1/clinical/adt/ward-observation-settings")&&WardObservationSettingsHttpHandler.handles("/api/v1/clinical/adt/ward-observation-settings/3/decision"),"routes");
  ok(!WardObservationSettingsHttpHandler.handles("/api/v1/clinical/adt/ward-observation-settings/0/decision"),"version 0 refused");
  ok(WardListSettingsHttpHandler.handles("/api/v1/clinical/adt/ward-observation-settings"),"mounted");
  ok(WardObservationSettingsHttpHandler.statusFor("self_approval")==403&&WardObservationSettingsHttpHandler.statusFor("proposal_open")==409,"status mapping");
  String sql=Files.readString(find("services/clinical-core/db/migration/V821__m04_ward_observation_settings.sql"));
  for(var b:WardObservationSettings.NUMBERS)ok(sql.contains(b.column()+" integer CHECK ("+b.column()+" BETWEEN "+b.min()+" AND "+b.max()+")"),"V821 bound for "+b.name());
  ok(sql.contains("FORCE ROW LEVEL SECURITY")&&sql.contains("changed_by <> proposed_by")&&sql.contains("append-only"),"V821 RLS, two people, append-only");
  System.out.println("WardObservationSettingsTest "+n+" checks passed");
 }
}
