package org.medicuria.wardlist;

import java.nio.file.*;
import java.time.LocalDate;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/** V822 discharge plan lines and the ward register counts read without a database: rights, bounds, routes, V822 CHECKs equal Java. */
public final class DischargePlanTest {
 static int n;static void ok(boolean b,String m){if(!b)throw new AssertionError(m);n++;}
 static String refused(Runnable r){try{r.run();return null;}catch(StayDetails.Refused e){return e.code();}}
 static Path find(String rel){for(Path p:List.of(Paths.get(rel),Paths.get("../..",rel)))if(Files.isRegularFile(p))return p;throw new AssertionError("not found: "+rel);}
 public static void main(String[] args)throws Exception{
  var t=UUID.randomUUID();var f=UUID.randomUUID();var u=UUID.randomUUID();
  var reader=new TrustedAccessContext(t,f,u,Set.of("nursing_task:read","bed:read"),Set.of());
  var nurse=new TrustedAccessContext(t,f,u,Set.of("nursing_task:perform"),Set.of());
  var p=new DischargePlan.Plan(UUID.randomUUID(),0,LocalDate.of(2026,12,20),"Home","Amoxicillin","Clinic in 7 days","");
  ok("permission_denied".equals(refused(()->DischargePlan.checkRecord(reader,p))),"reader cannot record");
  ok(refused(()->DischargePlan.checkRecord(nurse,p))==null,"nurse records");
  ok("invalid_input".equals(refused(()->DischargePlan.checkRecord(nurse,new DischargePlan.Plan(UUID.randomUUID(),0,null,"x".repeat(121),"","","")))),"going-to bound");
  ok("invalid_input".equals(refused(()->DischargePlan.checkRecord(nurse,new DischargePlan.Plan(UUID.randomUUID(),0,null,"","x".repeat(2001),"","")))),"medicines bound");
  ok("invalid_input".equals(refused(()->DischargePlan.checkRecord(nurse,new DischargePlan.Plan(null,0,null,"","","","")))),"command id required");
  String e=UUID.randomUUID().toString();
  ok(DischargePlanHttpHandler.handles("/api/v1/clinical/adt/encounters/"+e+"/discharge-plan"),"route");
  ok(WardListSettingsHttpHandler.handles("/api/v1/clinical/adt/encounters/"+e+"/discharge-plan"),"mounted");
  ok(WardListSettingsHttpHandler.handles("/api/v1/clinical/adt/ward-register-counts"),"counts mounted");
  ok(WardRegisterCountsHttpHandler.days(null)==30&&WardRegisterCountsHttpHandler.days("days=7")==7,"days");
  for(String bad:List.of("days=0","days=","x=1","days=7&x=1"))try{WardRegisterCountsHttpHandler.days(bad);throw new AssertionError(bad);}catch(IllegalArgumentException ex){n++;}
  ok("invalid_input".equals(refused(()->WardRegisterCounts.checkRead(reader,91))),"91 days refused");
  ok("permission_denied".equals(refused(()->WardRegisterCounts.checkRead(nurse,30))),"counts need bed:read");
  String sql=Files.readString(find("services/clinical-core/db/migration/V822__m04_discharge_plan_lines.sql"));
  ok(sql.contains("<= "+DischargePlan.MAX_GOING_TO)&&sql.contains("<= "+DischargePlan.MAX_MEDICINES)&&sql.contains("<= "+DischargePlan.MAX_FOLLOW_UP),"V822 bounds equal Java");
  ok(sql.contains("FORCE ROW LEVEL SECURITY")&&sql.contains("append-only"),"V822 RLS and append-only");
  for(String file:List.of("DischargePlan","StayDetails","TransferDetails","FluidBalance")){
   String src=Files.readString(find("services/clinical-core/src/main/java/org/medicuria/wardlist/"+file+".java"));
   int insert=src.lastIndexOf("s.executeUpdate()"),audit=src.indexOf("SafetyAudit.record(c,a,patient,"),saved=src.indexOf("return new Outcome(false,");
   ok(insert>0&&audit>insert&&saved>audit,file+" writes its audit record in the transaction of the change");
  }
  System.out.println("DischargePlanTest "+n+" checks passed");
 }
}
