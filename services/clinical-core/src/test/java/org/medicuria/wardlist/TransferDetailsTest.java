package org.medicuria.wardlist;

import java.nio.file.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/** V801 transfer request details without a database: permission and value refusals before any SQL, exact route, guard and forced RLS present. */
public final class TransferDetailsTest {
 static int n;static void ok(boolean b,String m){if(!b)throw new AssertionError(m);n++;}
 static String refused(Runnable r){try{r.run();return null;}catch(StayDetails.Refused e){return e.code();}}
 static Path find(String rel){for(Path p:List.of(Paths.get(rel),Paths.get("../..",rel)))if(Files.isRegularFile(p))return p;throw new AssertionError("not found: "+rel);}
 public static void main(String[] args)throws Exception{
  var t=UUID.randomUUID();var f=UUID.randomUUID();var u=UUID.randomUUID();Instant now=Instant.parse("2026-12-19T10:00:00Z");
  var reader=new TrustedAccessContext(t,f,u,Set.of("nursing_task:read"),Set.of());
  var doctor=new TrustedAccessContext(t,f,u,Set.of("medication:prescribe","bed:read"),Set.of());
  var good=new TransferDetails.Entry(UUID.randomUUID(),"Needs cardiac monitoring","Stable, on 2 L oxygen; monitor saturation",true,null);
  ok("permission_denied".equals(refused(()->TransferDetails.checkRecord(reader,good))),"reader cannot record");
  ok(refused(()->TransferDetails.checkRecord(doctor,good))==null,"doctor records");
  ok("invalid_input".equals(refused(()->TransferDetails.checkRecord(doctor,new TransferDetails.Entry(UUID.randomUUID()," ","care",false,null)))),"empty reason refused");
  ok("invalid_input".equals(refused(()->TransferDetails.checkRecord(doctor,new TransferDetails.Entry(UUID.randomUUID(),"x".repeat(501),"care",false,null)))),"long reason refused");
  ok("invalid_input".equals(refused(()->TransferDetails.checkRecord(doctor,new TransferDetails.Entry(UUID.randomUUID(),"x","",false,null)))),"care required");
  ok("invalid_input".equals(refused(()->TransferDetails.checkRecord(doctor,new TransferDetails.Entry(null,"x","y",false,null)))),"command id required");
  ok(TransferDetails.digest(good).equals(TransferDetails.digest(new TransferDetails.Entry(UUID.randomUUID()," Needs cardiac monitoring ","Stable, on 2 L oxygen; monitor saturation",true,null))),"digest ignores command id and outer spaces");
  ok(!TransferDetails.digest(good).equals(TransferDetails.digest(new TransferDetails.Entry(UUID.randomUUID(),"Needs cardiac monitoring","Stable, on 2 L oxygen; monitor saturation",false,null))),"escort changes the digest");
  try{TransferDetails.record(null,reader,UUID.randomUUID(),UUID.randomUUID(),good,now);throw new AssertionError("expected refusal");}
  catch(StayDetails.Refused e){ok("permission_denied".equals(e.code()),"record refused before SQL");}
  String e=UUID.randomUUID().toString();
  ok(TransferDetailsHttpHandler.handles("/api/v1/clinical/adt/encounters/"+e+"/transfer-details"),"route matches");
  ok(!TransferDetailsHttpHandler.handles("/api/v1/clinical/adt/encounters/"+e+"/transfer-details/x"),"no extra segment");
  ok(WardListSettingsHttpHandler.handles("/api/v1/clinical/adt/encounters/"+e+"/transfer-details"),"mounted");
  String sql=Files.readString(find("services/clinical-core/db/migration/V801__m04_ward_transfer_details.sql"));
  ok(sql.contains("FORCE ROW LEVEL SECURITY")&&sql.contains("append-only")&&sql.contains("BETWEEN 1 AND 500")&&sql.contains("BETWEEN 1 AND 1000"),"V801 RLS, append-only, bounds equal Java");
  String r=Files.readString(find("services/clinical-core/db/runtime-authority/R801__m04_ward_transfer_details_runtime_scope.sql"));
  ok(r.contains("transfer.details_recorded")&&r.contains("app.actor_id"),"R801 outbox and author policy");
  System.out.println("TransferDetailsTest "+n+" checks passed");
 }
}
