package org.medicuria.wardlist;

import java.nio.file.*;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * V660 ward list settings without a database: permission and value refusals happen before any SQL, and the Java default and bounds equal the
 * facility-settings register (registers/facility-settings.d/ward-stays.json) and the V660 CHECK. Synthetic identities only.
 */
public final class WardListSettingsTest {
 static int n;static void ok(boolean b,String m){if(!b)throw new AssertionError(m);n++;}
 static String refused(Runnable r){try{r.run();return null;}catch(WardListSettings.Refused e){return e.code();}}
 static Path find(String rel){
  for(Path p:List.of(Paths.get(rel),Paths.get("../..",rel)))if(Files.isRegularFile(p))return p;
  throw new AssertionError("not found: "+rel);
 }
 public static void main(String[] args)throws Exception{
  var t=UUID.randomUUID();var f=UUID.randomUUID();var u=UUID.randomUUID();
  var none=new TrustedAccessContext(t,f,u,Set.of("workspace:clinical"),Set.of());
  var reader=new TrustedAccessContext(t,f,u,Set.of("bed:read"),Set.of());
  var admin=new TrustedAccessContext(t,f,u,Set.of("clinical:workflow_rules"),Set.of());
  ok("permission_denied".equals(refused(()->WardListSettings.checkRead(none))),"read without bed:read refused");
  ok(refused(()->WardListSettings.checkRead(reader))==null,"bed:read may read");
  var cmd=UUID.randomUUID();
  ok("permission_denied".equals(refused(()->WardListSettings.checkChange(reader,cmd,0L,30,"LOCAL_POLICY"))),"reader cannot change");
  ok("invalid_settings".equals(refused(()->WardListSettings.checkChange(admin,cmd,0L,0,"LOCAL_POLICY"))),"0 days refused");
  ok("invalid_settings".equals(refused(()->WardListSettings.checkChange(admin,cmd,0L,91,"LOCAL_POLICY"))),"91 days refused");
  ok("invalid_settings".equals(refused(()->WardListSettings.checkChange(admin,cmd,0L,30,"bad reason"))),"reason code shape");
  ok("invalid_settings".equals(refused(()->WardListSettings.checkChange(admin,null,0L,30,"LOCAL_POLICY"))),"command id required");
  ok(refused(()->WardListSettings.checkChange(admin,cmd,0L,14,"LOCAL_POLICY"))==null,"admin may set 14");
  ok(refused(()->WardListSettings.checkChange(admin,cmd,0L,null,31,"LOCAL_POLICY"))==null,"the planning days alone may change (V1544)");
  ok("invalid_settings".equals(refused(()->WardListSettings.checkChange(admin,cmd,0L,null,91,"LOCAL_POLICY"))),"91 planning days refused");
  ok("invalid_settings".equals(refused(()->WardListSettings.checkChange(admin,cmd,0L,null,null,"LOCAL_POLICY"))),"a change names a value");
  // The connection is never opened on a refused change.
  try{WardListSettings.change(null,reader,cmd,0L,30,"LOCAL_POLICY",java.time.Instant.EPOCH);throw new AssertionError("expected refusal");}
  catch(WardListSettings.Refused e){ok("permission_denied".equals(e.code()),"change refused before SQL");}
  String reg=Files.readString(find("registers/facility-settings.d/ward-stays.json"));
  ok(reg.contains("\"default\": "+WardListSettings.DEFAULT_LEFT_LIST_DAYS),"register default equals Java");
  ok(reg.contains("\"min\": "+WardListSettings.MIN_DAYS)&&reg.contains("\"max\": "+WardListSettings.MAX_DAYS),"register bounds equal Java");
  String sql=Files.readString(find("services/clinical-core/db/migration/V660__m04_ward_list_settings.sql"));
  ok(sql.contains("BETWEEN "+WardListSettings.MIN_DAYS+" AND "+WardListSettings.MAX_DAYS),"V660 CHECK equals Java bounds");
  System.out.println("WardListSettingsTest "+n+" checks passed");
 }
}
