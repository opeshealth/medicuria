package org.medicuria.scheduling;
import java.util.Map;import java.util.Set;import java.util.UUID;
/**
 * Validates mandatory metadata and rejects unexpected fields that might leak PHI.
 * Reference code: nothing in the running service calls it. Appointments are served by the scheduling service (M02).
 */
public final class AppointmentOutboxEventValidator{
 private AppointmentOutboxEventValidator(){}
 private static final Set<String> KEYS=Set.of("event_id","tenant_id","facility_id","revision","schema_version");
 /** Refuses any header set that is not exactly the five allowed ones, in their canonical spelling. */
 public static void require(Map<String,String> headers){
  if(headers==null||!headers.keySet().equals(KEYS))throw new IllegalArgumentException("unsafe or incomplete headers");
  for(String key:new String[]{"event_id","tenant_id","facility_id"}){
   try{UUID u=UUID.fromString(headers.get(key));if(!u.toString().equals(headers.get(key)))throw new IllegalArgumentException("noncanonical uuid");}
   catch(RuntimeException e){throw new IllegalArgumentException("invalid "+key,e);}
  }
  try{long r=Long.parseLong(headers.get("revision"));if(r<=0||!Long.toString(r).equals(headers.get("revision")))throw new IllegalArgumentException();}
  catch(RuntimeException e){throw new IllegalArgumentException("invalid revision",e);}
  if(!"1".equals(headers.get("schema_version")))throw new IllegalArgumentException("unsupported schema");
 }
}
