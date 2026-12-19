package org.medicuria.wardlist;

import java.nio.file.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/** V820 stay details without a database: permission and value refusals before any SQL, exact route, V820 guard and forced RLS present. */
public final class StayDetailsTest {
 static int n;static void ok(boolean b,String m){if(!b)throw new AssertionError(m);n++;}
 static String refused(Runnable r){try{r.run();return null;}catch(StayDetails.Refused e){return e.code();}}
 static Path find(String rel){for(Path p:List.of(Paths.get(rel),Paths.get("../..",rel)))if(Files.isRegularFile(p))return p;throw new AssertionError("not found: "+rel);}
 public static void main(String[] args)throws Exception{
  var t=UUID.randomUUID();var f=UUID.randomUUID();var u=UUID.randomUUID();Instant now=Instant.parse("2026-12-19T10:00:00Z");
  var none=new TrustedAccessContext(t,f,u,Set.of("bed:read"),Set.of());
  var reader=new TrustedAccessContext(t,f,u,Set.of("nursing_task:read"),Set.of());
  var nurse=new TrustedAccessContext(t,f,u,Set.of("nursing_task:perform","bed:read"),Set.of());
  var doctor=new TrustedAccessContext(t,f,u,Set.of("medication:prescribe","bed:read"),Set.of());
  var ok=new StayDetails.Change(UUID.randomUUID(),0,"Pneumonia",null,"Soft","Penicillin","FULL_TREATMENT");
  ok("permission_denied".equals(refused(()->StayDetails.checkRead(none))),"read needs a ward capability");
  ok(refused(()->StayDetails.checkRead(reader))==null,"reader may read");
  ok("permission_denied".equals(refused(()->StayDetails.checkRecord(reader,ok))),"reader cannot record");
  ok(refused(()->StayDetails.checkRecord(nurse,ok))==null,"nurse records");
  ok(refused(()->StayDetails.checkRecord(doctor,ok))==null,"doctor records");
  ok("invalid_input".equals(refused(()->StayDetails.checkRecord(nurse,new StayDetails.Change(UUID.randomUUID(),0,"x",null,"","","DNR")))),"unknown status refused");
  ok("invalid_input".equals(refused(()->StayDetails.checkRecord(nurse,new StayDetails.Change(UUID.randomUUID(),0,"x".repeat(501),null,"","","FULL_TREATMENT")))),"long reason refused");
  ok("invalid_input".equals(refused(()->StayDetails.checkRecord(nurse,new StayDetails.Change(null,0,"x",null,"","","FULL_TREATMENT")))),"command id required");
  ok("invalid_input".equals(refused(()->StayDetails.checkRecord(nurse,new StayDetails.Change(UUID.randomUUID(),-1,"x",null,"","","FULL_TREATMENT")))),"negative revision refused");
  try{StayDetails.record(null,reader,UUID.randomUUID(),UUID.randomUUID(),ok,now);throw new AssertionError("expected refusal");}
  catch(StayDetails.Refused e){ok("permission_denied".equals(e.code()),"record refused before SQL");}
  String e=UUID.randomUUID().toString();
  ok(StayDetailsHttpHandler.handles("/api/v1/clinical/adt/encounters/"+e+"/stay-details"),"route matches");
  ok(!StayDetailsHttpHandler.handles("/api/v1/clinical/adt/encounters/"+e+"/stay-details/x"),"no extra segment");
  ok(WardListSettingsHttpHandler.handles("/api/v1/clinical/adt/encounters/"+e+"/stay-details"),"mounted");
  ok(StayDetailsHttpHandler.statusFor("prescriber_required")==403&&StayDetailsHttpHandler.statusFor("stale_revision")==409,"status mapping");
  String sql=Files.readString(find("services/clinical-core/db/migration/V820__m04_stay_details.sql"));
  ok(sql.contains("FORCE ROW LEVEL SECURITY")&&sql.contains("append-only")&&sql.contains("only a prescriber changes the resuscitation status"),"V820 RLS, append-only, prescriber guard");
  ok(sql.contains("BETWEEN 0 AND "+StayDetails.MAX_REASON)&&sql.contains("<= "+StayDetails.MAX_DIET)&&sql.contains("<= "+StayDetails.MAX_ALLERGIES),"V820 bounds equal Java");
  String r=Files.readString(find("services/clinical-core/db/runtime-authority/R820__m04_stay_details_runtime_scope.sql"));
  ok(r.contains("stay.details_changed")&&r.contains("app.actor_id"),"R820 outbox and author policy");
  System.out.println("StayDetailsTest "+n+" checks passed");
 }
}
