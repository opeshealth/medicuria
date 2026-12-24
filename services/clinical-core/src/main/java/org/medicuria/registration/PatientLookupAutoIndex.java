package org.medicuria.registration;

import java.util.*;
import java.util.concurrent.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * Keeps the M01 keyed lookup index current without a person running it. After a registry write, a background pass indexes every
 * patient of the caller's facility that has no token at its current revision (new, corrected, verified, merged back); the first
 * request a facility makes after start also runs one pass, which backfills patients registered earlier. The pass runs as the separate
 * indexing role (R030) under a system context holding only {@link PatientLookupIndexer#CAPABILITY}. It never fails or delays the
 * request that triggered it; a failed pass is logged without patient data and retried on the facility's next request.
 */
public final class PatientLookupAutoIndex {
 private static final UUID SYSTEM_ACTOR=UUID.nameUUIDFromBytes("medicuria.m01.lookup-auto-index".getBytes(java.nio.charset.StandardCharsets.US_ASCII));
 private final PatientAttributeHttpHandler.IndexRunners runners;private final Executor executor;
 private final Set<String> queued=ConcurrentHashMap.newKeySet(),complete=ConcurrentHashMap.newKeySet(),current=ConcurrentHashMap.newKeySet();

 public PatientLookupAutoIndex(PatientAttributeHttpHandler.IndexRunners runners){
  this(runners,Executors.newSingleThreadExecutor(r->{Thread t=new Thread(r,"m01-lookup-index");t.setDaemon(true);return t;}));
 }
 PatientLookupAutoIndex(PatientAttributeHttpHandler.IndexRunners runners,Executor executor){this.runners=Objects.requireNonNull(runners);this.executor=Objects.requireNonNull(executor);}

 /** After an admitted request: always schedules after a write, and after a read only until the facility has had one complete pass. */
 public void request(TrustedAccessContext caller,boolean write){
  String scope=caller.tenantId()+"|"+caller.facilityId();
  if(!write&&current.contains(scope))return;
  if(!queued.add(scope))return; // a pass that has not started yet will see this write too
  var system=new TrustedAccessContext(caller.tenantId(),caller.facilityId(),SYSTEM_ACTOR,Set.of(PatientLookupIndexer.CAPABILITY),Set.of());
  try{executor.execute(()->{queued.remove(scope);pass(scope,system);});}
  catch(RejectedExecutionException e){queued.remove(scope);}
 }
 /** One full pass over a facility, 500 patients at a time. A failure only takes the facility off the "current" list, so its next request tries again. */
 private void pass(String scope,TrustedAccessContext system){
  try{
   var runner=runners.forActor(system);UUID after=null;
   // Once after each start every record is read again: what was indexed under earlier rules is corrected, an unchanged one costs a read.
   boolean all=!complete.contains(scope);
   do{after=runner.run(system,after,500,all).nextAfter();}while(after!=null);
   complete.add(scope);
   current.add(scope);
  }catch(RuntimeException e){
   current.remove(scope);
   System.getLogger(PatientLookupAutoIndex.class.getName()).log(System.Logger.Level.WARNING,"patient lookup indexing failed: "+(e instanceof PatientLookupIndexer.Refused r?r.code():e.getClass().getSimpleName()));
  }
 }
}
