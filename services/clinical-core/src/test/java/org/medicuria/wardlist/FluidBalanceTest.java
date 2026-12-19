package org.medicuria.wardlist;

import java.nio.file.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * V700 ward fluid balance without a database: permission and value refusals happen before any SQL, the route matcher is exact, and the
 * Java volume bound equals the V700 CHECK. Synthetic identities only.
 */
public final class FluidBalanceTest {
 static int n;static void ok(boolean b,String m){if(!b)throw new AssertionError(m);n++;}
 static String refused(Runnable r){try{r.run();return null;}catch(FluidBalance.Refused e){return e.code();}}
 static Path find(String rel){
  for(Path p:List.of(Paths.get(rel),Paths.get("../..",rel)))if(Files.isRegularFile(p))return p;
  throw new AssertionError("not found: "+rel);
 }
 public static void main(String[] args)throws Exception{
  var t=UUID.randomUUID();var f=UUID.randomUUID();var u=UUID.randomUUID();Instant now=Instant.parse("2026-12-19T10:00:00Z");
  var none=new TrustedAccessContext(t,f,u,Set.of("bed:read"),Set.of());
  var reader=new TrustedAccessContext(t,f,u,Set.of("nursing_task:read"),Set.of());
  var nurse=new TrustedAccessContext(t,f,u,Set.of("nursing_task:perform","bed:read"),Set.of());
  var cmd=UUID.randomUUID();
  ok("permission_denied".equals(refused(()->FluidBalance.checkRead(none))),"read needs nursing_task:read");
  ok(refused(()->FluidBalance.checkRead(reader))==null,"reader may read");
  var in=new FluidBalance.Entry(cmd,"IN","Oral water",250,now,null);
  ok("permission_denied".equals(refused(()->FluidBalance.checkRecord(reader,in,now))),"reader cannot record");
  ok(refused(()->FluidBalance.checkRecord(nurse,in,now))==null,"nurse records an intake");
  ok("invalid_entry".equals(refused(()->FluidBalance.checkRecord(nurse,new FluidBalance.Entry(cmd,"IN","x",0,now,null),now))),"0 mL refused");
  ok("invalid_entry".equals(refused(()->FluidBalance.checkRecord(nurse,new FluidBalance.Entry(cmd,"OUT","Urine",FluidBalance.MAX_ML+1,now,null),now))),"over max refused");
  ok("invalid_entry".equals(refused(()->FluidBalance.checkRecord(nurse,new FluidBalance.Entry(cmd,"SIDEWAYS","x",10,now,null),now))),"unknown direction refused");
  ok("invalid_entry".equals(refused(()->FluidBalance.checkRecord(nurse,new FluidBalance.Entry(cmd,"IN"," ",10,now,null),now))),"blank description refused");
  ok("invalid_entry".equals(refused(()->FluidBalance.checkRecord(nurse,new FluidBalance.Entry(cmd,"IN","x",10,now.plusSeconds(3600),null),now))),"future time refused");
  ok("invalid_entry".equals(refused(()->FluidBalance.checkRecord(nurse,new FluidBalance.Entry(cmd,"ERROR","wrong bag",10,now,UUID.randomUUID()),now))),"error mark carries no volume");
  ok("invalid_entry".equals(refused(()->FluidBalance.checkRecord(nurse,new FluidBalance.Entry(cmd,"ERROR","wrong bag",null,now,null),now))),"error mark names its entry");
  ok(refused(()->FluidBalance.checkRecord(nurse,new FluidBalance.Entry(cmd,"ERROR","wrong bag",null,now,UUID.randomUUID()),now))==null,"error mark accepted");
  ok("invalid_entry".equals(refused(()->FluidBalance.checkRecord(nurse,new FluidBalance.Entry(null,"IN","x",10,now,null),now))),"command id required");
  try{FluidBalance.record(null,reader,UUID.randomUUID(),UUID.randomUUID(),in,now);throw new AssertionError("expected refusal");}
  catch(FluidBalance.Refused e){ok("permission_denied".equals(e.code()),"record refused before SQL");}
  String e=UUID.randomUUID().toString();
  ok(FluidBalanceHttpHandler.handles("/api/v1/clinical/adt/encounters/"+e+"/fluid-balance"),"route matches");
  ok(!FluidBalanceHttpHandler.handles("/api/v1/clinical/adt/encounters/"+e+"/fluid-balance/x"),"no extra segment");
  ok(WardListSettingsHttpHandler.handles("/api/v1/clinical/adt/encounters/"+e+"/fluid-balance"),"mounted through the ward-list-settings route");
  ok(FluidBalanceHttpHandler.handles("/api/v1/clinical/adt/fluid-balance/totals")&&WardListSettingsHttpHandler.handles("/api/v1/clinical/adt/fluid-balance/totals"),"totals route mounted");
  ok("permission_denied".equals(refused(()->{try{FluidBalance.totals(null,none,now.minusSeconds(3600),now);}catch(java.sql.SQLException x){throw new RuntimeException(x);}})),"totals need nursing read");
  ok("invalid_period".equals(refused(()->{try{FluidBalance.totals(null,reader,now,now);}catch(java.sql.SQLException x){throw new RuntimeException(x);}})),"empty period refused");
  ok("invalid_period".equals(refused(()->{try{FluidBalance.totals(null,reader,now.minusSeconds(49*3600),now);}catch(java.sql.SQLException x){throw new RuntimeException(x);}})),"over 48 h refused");
  ok(FluidBalanceHttpHandler.statusFor("encounter_not_in_bed")==404&&FluidBalanceHttpHandler.statusFor("invalid_state")==409,"status mapping");
  String sql=Files.readString(find("services/clinical-core/db/migration/V700__m04_ward_fluid_balance.sql"));
  ok(sql.contains("BETWEEN 1 AND "+FluidBalance.MAX_ML),"V700 CHECK equals Java bound");
  ok(sql.contains("FORCE ROW LEVEL SECURITY")&&sql.contains("append-only"),"V700 forced RLS and append-only");
  System.out.println("FluidBalanceTest "+n+" checks passed");
 }
}
