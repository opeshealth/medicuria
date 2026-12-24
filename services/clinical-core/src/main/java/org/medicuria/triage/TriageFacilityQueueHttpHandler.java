package org.medicuria.triage;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.longitudinal.LongitudinalHttpHandler;
import org.medicuria.security.TrustedAccessContext;

/**
 * GET /api/v1/triage/facility-queue?view=VIEW[&stationOrClinician=UUID][&after=INSTANT] for M03-S01. Lists the triage cases of the patients in the caller's care scope.
 * Each patient is read under the existing patient-scoped case policy and needs its own fresh evidence: a patient without evidence is left out, never disclosed.
 * Scope is bounded, and "truncated" says so when a bound was reached, so a partial queue is never presented as the whole queue.
 */
public final class TriageFacilityQueueHttpHandler implements HttpHandler {
 public static final String PATH="/api/v1/triage/facility-queue";
 private static final Set<String> VIEWS=Set.of("FACILITY_QUEUE","STATION_QUEUE","PENDING_HANDOVERS","MANUAL_ESCALATIONS","PENDING_REASSESSMENTS","SAFETY_HOLDS","CLINICIAN_WORKLIST","ARRIVALS_SINCE","AWAITING_PRIORITY","AWAITING_ASSIGNMENT","CONSULTATION_WAITING");
 private static final List<String> FORBIDDEN=List.of("Origin","Cookie","Expect","Transfer-Encoding","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Clinical-Evidence","X-Forwarded-User");
 private static final int MAX_PATIENTS=2000,MAX_CASES_PER_PATIENT=50,MAX_ITEMS=1000,PARALLEL=8;
 /**
  * Why the list was slow: for each patient it waits for the consent service (M32), then the database, then the payment service (M19), and only
  * eight patients at a time went through all three. The two services are waits on the network, so more of them may be open at once; the
  * database keeps its limit of {@value #PARALLEL}. Both limits are shared by all requests, so several boards together never take more
  * database connections than one did. What is read and checked for each patient is unchanged.
  */
 private static final int NETWORK_PARALLEL=32;
 private final java.util.concurrent.Semaphore network=new java.util.concurrent.Semaphore(NETWORK_PARALLEL),database=new java.util.concurrent.Semaphore(PARALLEL);
 /** Runs one wait under its limit and always gives the place back. */
 private static <T> T within(java.util.concurrent.Semaphore limit,java.util.function.Supplier<T> work){
  limit.acquireUninterruptibly();
  try{return work.get();}finally{limit.release();}
 }
 /** Case ids per patient for the given patients (only patients with a case), each read under its own patient scope. */
 @FunctionalInterface public interface CaseIds { Map<UUID,List<UUID>> of(UUID tenant,UUID facility,Collection<UUID> patients,int limit,boolean onlyOpen); }
 private final BearerAdmission bearer;private final LongitudinalHttpHandler.ClinicalEvidenceSource evidence;private final CaseIds cases;private final TriageAuthenticatedReadGateway reader;private final Clock clock;
 public TriageFacilityQueueHttpHandler(BearerAdmission bearer,LongitudinalHttpHandler.ClinicalEvidenceSource evidence,CaseIds cases,TriageAuthenticatedReadGateway reader,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.evidence=Objects.requireNonNull(evidence);this.cases=Objects.requireNonNull(cases);this.reader=Objects.requireNonNull(reader);this.clock=Objects.requireNonNull(clock);
 }
 public static boolean handles(String rawPath){return PATH.equals(rawPath);}
 /**
  * Owner patient-arrival flow (2026-12-09): the triage nurse sees who the cashier has released. For a routine patient still ARRIVED or WAITING in
  * the facility or station queue, the payment shown is the live M19 clearance under the facility policy, the very answer the routine call gate
  * uses (minimum necessary: state, cleared, reference; no amount). It is display only and never authorizes a call; an outage reads UNAVAILABLE.
  * Emergencies are never looked up: they are never held for payment. Without it (no M19 configured) the queue shows what the case recorded.
  */
 private volatile TriagePaymentClearance clearance;
 private static final int MAX_CLEARANCE_READS=200;
 public TriageFacilityQueueHttpHandler withPaymentClearance(TriagePaymentClearance paymentClearance){this.clearance=paymentClearance;return this;}
 /**
  * Whether this hospital asks for payment before triage (workflow rule triage.payment_before_consultation), the very rule the call reads. While it is
  * off the queue says NOT_REQUIRED and billing is not asked: a row never waits for a payment the call would not ask for. Unset: asked.
  */
 private volatile java.util.function.Predicate<TrustedAccessContext> paymentAsked=a->true;
 public TriageFacilityQueueHttpHandler askingPaymentWhen(java.util.function.Predicate<TrustedAccessContext> rule){this.paymentAsked=Objects.requireNonNull(rule);return this;}
 static final TriagePaymentClearance NOT_ASKED=(a,p,c)->new TriagePaymentClearance.Answer("NOT_REQUIRED",true,"rule-off:triage.payment_before_consultation");
 private static void fail(HttpExchange x,int code,String reason,UUID rid)throws IOException{ClinicalResponse.send(x,code,ClinicalResponse.problem(code,reason),rid);}
 /**
  * Where each signed patient stands for the doctor's queue, on the two lists of signed cases, so a screen does not ask one read for each case.
  * It is the answer of the single handoff read, under the same right (triage:read) and the same evidence for the patient. A standing that
  * could not be read, or beyond the limit of one request, is null and never left out silently. These lists are never answered from a kept
  * copy: a ticket moves without a write to the triage case, and an old place must not be shown as the present one.
  */
 private volatile TriageReadHttpHandler.HandoffSource standings;
 private static final int MAX_STANDING_READS=300;
 public TriageFacilityQueueHttpHandler reportingStandings(TriageReadHttpHandler.HandoffSource source){this.standings=source;return this;}
 private boolean withStandings(TriageAuthenticatedReadGateway.View kind){
  return standings!=null&&(kind==TriageAuthenticatedReadGateway.View.AWAITING_ASSIGNMENT||kind==TriageAuthenticatedReadGateway.View.AWAITING_PRIORITY);
 }
 private String standing(TrustedAccessContext actor,UUID patient,UUID caseId){
  try{return TriageReadHttpHandler.handoff(within(database,()->standings.of(actor,patient,caseId)));}catch(RuntimeException unavailable){return "null";}
 }
 /** {@code standing}: written JSON, or null on a list that does not carry it. */
 private record Item(UUID patient,TriageReadService.Summary summary,TriagePaymentClearance.Answer live,Instant liveAt,String standing){
  Item(UUID patient,TriageReadService.Summary summary,TriagePaymentClearance.Answer live,Instant liveAt){this(patient,summary,live,liveAt,null);}
  Item(UUID patient,TriageReadService.Summary summary){this(patient,summary,null,null,null);}
 }
 static boolean needsClearance(TriageReadService.Summary s){return needsClearance(s.stage(),s.emergency(),s.firstLook());}
 /** Also asked by reception's list ({@link ConsultationEligibility#heldAtTriage}). */
 static boolean needsClearance(TriageCase.Stage stage,boolean emergency,String firstLook){
  return !emergency&&!"EMERGENCY".equals(firstLook)&&(stage==TriageCase.Stage.ARRIVED||stage==TriageCase.Stage.WAITING);
 }
 private static String quote(String s){return TriageReadHttpHandler.quoteJson(s);}
 private static String text(String s){return s==null?"null":quote(s);}
 private static String nullable(UUID u){return u==null?"null":quote(u.toString());}
 /** One row as JSON. The live payment answer, when there is one, wins over the state saved on the case. */
 private static String render(Item i){
  var s=i.summary();
  return "{\"patientId\":"+quote(i.patient().toString())+",\"caseId\":"+quote(s.id().toString())+",\"stage\":"+quote(s.stage().name())+",\"revision\":"+s.revision()+",\"station\":"+nullable(s.station())+
   ",\"assignee\":"+nullable(s.assignee())+",\"arrivedAt\":"+quote(s.arrivedAt().toString())+",\"paused\":"+s.paused()+",\"safetyHold\":"+s.safetyHold()+",\"manualEscalation\":"+s.manuallyEscalated()+
   ",\"emergency\":"+s.emergency()+",\"firstLook\":"+text(s.firstLook())+",\"paymentState\":"+text(i.live()!=null?i.live().state():s.paymentState())+
   ",\"paymentCheckedAt\":"+text(i.live()!=null?i.liveAt().toString():s.paymentCheckedAt()==null?null:s.paymentCheckedAt().toString())+
   ",\"paymentCleared\":"+(i.live()==null?"null":Boolean.toString(i.live().cleared()))+",\"priorityCode\":"+text(s.priorityCode())+",\"consultationPoint\":"+text(s.consultationPoint())+",\"arrivalChannel\":"+text(s.arrivalChannel())+
   ",\"signedAt\":"+text(s.signedAt()==null?null:s.signedAt().toString())+",\"visitReason\":"+text(s.visitReason())+
   (i.standing()==null?"":",\"standing\":"+i.standing())+"}";
 }
 /** Builds the answer patient by patient, each under its own evidence. Reaching a bound sets "truncated". */
 private String build(TrustedAccessContext actor,TriageAuthenticatedReadGateway.View kind,UUID station,Instant after,Instant now){
   var patients=new TreeSet<>(actor.permittedPatientIds());
   boolean truncated=false;
   List<Item> items=new ArrayList<>();
   int visited=0;
   // A facility-wide scope can hold thousands of patients, most with no triage case. The case-id lookup (RLS-scoped to
   // this one patient, ids only, nothing disclosed) runs first; evidence is resolved only for patients who have a case,
   // and the patient cap counts those patients, so patients beyond the first MAX_PATIENTS ids are no longer hidden.
   // List views read only cases flagged open (V219); station, clinician and arrival views still read every case.
   boolean onlyOpen=kind==TriageAuthenticatedReadGateway.View.FACILITY_QUEUE||kind==TriageAuthenticatedReadGateway.View.PENDING_HANDOVERS||kind==TriageAuthenticatedReadGateway.View.MANUAL_ESCALATIONS||kind==TriageAuthenticatedReadGateway.View.PENDING_REASSESSMENTS||kind==TriageAuthenticatedReadGateway.View.SAFETY_HOLDS||kind==TriageAuthenticatedReadGateway.View.AWAITING_PRIORITY||kind==TriageAuthenticatedReadGateway.View.AWAITING_ASSIGNMENT||kind==TriageAuthenticatedReadGateway.View.CONSULTATION_WAITING;
   List<Map.Entry<UUID,List<UUID>>> work=new ArrayList<>();
   for(var entry:cases.of(actor.tenantId(),actor.facilityId(),patients,MAX_CASES_PER_PATIENT+1,onlyOpen).entrySet()){
    if(entry.getValue()==null||entry.getValue().isEmpty())continue;
    if(visited++==MAX_PATIENTS){truncated=true;break;}
    work.add(entry);
   }
   // Each patient is independent (own evidence, own RLS-scoped transaction), so they are read concurrently, within the two limits above.
   // Any failure other than a per-patient denial still fails the whole request closed, as before.
   final UUID fStation=station;final Instant fAfter=after;
   final TriagePaymentClearance payment=kind==TriageAuthenticatedReadGateway.View.FACILITY_QUEUE||kind==TriageAuthenticatedReadGateway.View.STATION_QUEUE?(clearance==null||paymentAsked.test(actor)?clearance:NOT_ASKED):null;
   final java.util.concurrent.atomic.AtomicInteger reads=new java.util.concurrent.atomic.AtomicInteger(MAX_CLEARANCE_READS);
   final boolean asksStandings=withStandings(kind);
   final java.util.concurrent.atomic.AtomicInteger standingReads=new java.util.concurrent.atomic.AtomicInteger(MAX_STANDING_READS);
   boolean[] cut={false};
   try(var pool=java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor()){
    List<java.util.concurrent.Future<List<Item>>> futures=new ArrayList<>();
    for(var entry:work){
     final UUID patient=entry.getKey();List<UUID> all=entry.getValue();
     if(all.size()>MAX_CASES_PER_PATIENT)cut[0]=true;
     final List<UUID> ids=all.size()>MAX_CASES_PER_PATIENT?all.subList(0,MAX_CASES_PER_PATIENT):all;
     futures.add(pool.submit(()->{
      var proof=within(network,()->evidence.resolve(actor,patient,"triage:read",now));
      if(proof==null||proof.isEmpty())return List.<Item>of();
      try{
       List<Item> out=new ArrayList<>();
       for(var s:within(database,()->reader.read(actor,proof.get(),patient,ids,kind,now,fStation,fAfter)).summaries()){
        if(payment!=null&&needsClearance(s)&&reads.getAndDecrement()>0){
         TriagePaymentClearance.Answer live;
         try{live=within(network,()->payment.current(actor,patient,s.id()));}catch(RuntimeException unavailable){live=TriagePaymentClearance.Answer.UNAVAILABLE;}
         out.add(new Item(patient,s,live==null?TriagePaymentClearance.Answer.UNAVAILABLE:live,now));
        }else if(asksStandings)out.add(new Item(patient,s,null,null,standingReads.getAndDecrement()>0?standing(actor,patient,s.id()):"null"));
        else out.add(new Item(patient,s));
       }
       return out;
      }
      catch(SecurityException denied){return List.<Item>of();/* this patient stays undisclosed; the others are unaffected */}
     }));
    }
    for(var f:futures){
     try{items.addAll(f.get(30,java.util.concurrent.TimeUnit.SECONDS));}
     catch(java.util.concurrent.ExecutionException e){if(e.getCause() instanceof RuntimeException r)throw r;throw new IllegalStateException("triage_unavailable",e);}
     catch(InterruptedException|java.util.concurrent.TimeoutException e){if(e instanceof InterruptedException)Thread.currentThread().interrupt();throw new IllegalStateException("triage_unavailable",e);}
    }
   }
   if(cut[0])truncated=true;
   items.sort(Comparator.comparing((Item i)->i.summary().arrivedAt()).thenComparing(i->i.summary().id()));
   if(items.size()>MAX_ITEMS){truncated=true;items=items.subList(0,MAX_ITEMS);}
  return "{\"items\":["+String.join(",",items.stream().map(TriageFacilityQueueHttpHandler::render).toList())+"],\"truncated\":"+truncated+"}";
 }

 /** A result is kept for a few seconds per user and query and dropped when a triage case is written (after a one-second settle, so a burst of writes cannot force a re-read per request).
  * The settle never applies to the user who wrote: a copy older than their own committed write is not shown back to them, so the step they have just recorded is on their board at once.
  * Identical concurrent requests share one read, and at most RECOMPUTE reads run at once. When all are busy a request that already has an earlier result for the same user and query
  * is answered with it (at most STALE_NANOS old) instead of queuing; one with none waits its turn. Each user keeps their own key, so nobody is ever shown another user's board. */
 private static final long KEEP_NANOS=5_000_000_000L,SETTLE_NANOS=1_000_000_000L,STALE_NANOS=30_000_000_000L,WAIT_NANOS=25_000_000_000L;
 private static final java.util.concurrent.Semaphore RECOMPUTE=new java.util.concurrent.Semaphore(3);
 private record Kept(String body,long gen,long at){}
 private final java.util.concurrent.ConcurrentHashMap<String,Kept> kept=new java.util.concurrent.ConcurrentHashMap<>();
 private final java.util.concurrent.ConcurrentHashMap<String,Object> locks=new java.util.concurrent.ConcurrentHashMap<>();
 /** {@code live}: read again for every request, never from a kept copy, still under the limit of reads at once. */
 private String cached(String key,TrustedAccessContext reader,boolean live,java.util.function.Supplier<String> compute){
  if(live){
   boolean held=false;
   try{
    held=RECOMPUTE.tryAcquire(WAIT_NANOS,java.util.concurrent.TimeUnit.NANOSECONDS);
    if(!held)throw new IllegalStateException("triage_busy");
    return compute.get();
   }catch(InterruptedException e){Thread.currentThread().interrupt();throw new IllegalStateException("triage_unavailable",e);}
   finally{if(held)RECOMPUTE.release();}
  }
  Kept k=kept.get(key);
  if(fresh(k,reader))return k.body();
  Object lock=locks.computeIfAbsent(key,z->new Object());
  synchronized(lock){
   k=kept.get(key);
   if(fresh(k,reader))return k.body();
   // A copy from before this user's own write is as good as none: they wait their turn for a new read rather than see it.
   boolean usable=k!=null&&!ownWriteSince(k,reader);
   boolean held=false;
   try{
    held=RECOMPUTE.tryAcquire(usable?2_000_000_000L:WAIT_NANOS,java.util.concurrent.TimeUnit.NANOSECONDS);
    if(!held){
     if(usable&&System.nanoTime()-k.at()<STALE_NANOS)return k.body();
     throw new IllegalStateException("triage_busy");
    }
    // The moment is taken before the read, so a write committed while it runs counts as later than this copy.
    long gen=TriageJdbcPersistence.writes(),at=System.nanoTime();
    String body=compute.get();
    if(kept.size()>2000){kept.clear();locks.clear();}
    kept.put(key,new Kept(body,gen,at));
    return body;
   }catch(InterruptedException e){Thread.currentThread().interrupt();throw new IllegalStateException("triage_unavailable",e);}
   finally{if(held)RECOMPUTE.release();}
  }
 }
 private static boolean ownWriteSince(Kept k,TrustedAccessContext reader){return TriageJdbcPersistence.wroteSince(reader.tenantId(),reader.facilityId(),reader.actorId(),k.at());}
 private static boolean fresh(Kept k,TrustedAccessContext reader){
  if(k==null)return false;
  long age=System.nanoTime()-k.at();
  if(age>=KEEP_NANOS)return false;
  if(k.gen()==TriageJdbcPersistence.writes())return true;
  return age<SETTLE_NANOS&&!ownWriteSince(k,reader);
 }
 /** One request: route, headers, bearer, view and filters, then the queue. */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   if(!PATH.equals(uri.getRawPath())||uri.getRawFragment()!=null){fail(x,404,"not_found",rid);return;}
   if(!"GET".equals(x.getRequestMethod())){fail(x,405,"method_not_allowed",rid);return;}
   var h=x.getRequestHeaders();
   for(String n:FORBIDDEN)if(h.containsKey(n)){fail(x,400,"invalid_request",rid);return;}
   String view=null;UUID station=null;Instant after=null;
   String q=uri.getRawQuery();
   if(q==null){fail(x,400,"invalid_request",rid);return;}
   Set<String> seen=new HashSet<>();
   for(String part:q.split("&",-1)){
    int e=part.indexOf('=');
    if(e<1||!seen.add(part.substring(0,e))){fail(x,400,"invalid_request",rid);return;}
    String k=part.substring(0,e),v=part.substring(e+1);
    switch(k){
     case "view"->view=v;
     case "stationOrClinician"->station=TriageCommandHttpHandler.uuid(v);
     case "after"->after=Instant.parse(v);
     default->throw new IllegalArgumentException("query");
    }
   }
   if(view==null||!VIEWS.contains(view)){fail(x,400,"invalid_request",rid);return;}
   var kind=TriageAuthenticatedReadGateway.View.valueOf(view);
   boolean needsStation=kind==TriageAuthenticatedReadGateway.View.STATION_QUEUE||kind==TriageAuthenticatedReadGateway.View.CLINICIAN_WORKLIST,needsAfter=kind==TriageAuthenticatedReadGateway.View.ARRIVALS_SINCE;
   if(needsStation!=(station!=null)||needsAfter!=(after!=null)){fail(x,400,"invalid_request",rid);return;}
   Instant now=clock.instant();
   var id=bearer.admit(h,now);
   if(id.isEmpty()){fail(x,401,"authentication_required",rid);return;}
   TrustedAccessContext actor=id.get();
   // Reading the waiting list needs triage:read; queue commands keep triage:queue.
   if(!actor.capabilities().contains("triage:read")){fail(x,404,"not_found",rid);return;}
   final UUID fStation0=station;final Instant fAfter0=after;
   String key=actor.tenantId()+"|"+actor.facilityId()+"|"+actor.actorId()+"|"+q;
   ClinicalResponse.send(x,200,cached(key,actor,withStandings(kind),()->build(actor,kind,fStation0,fAfter0,now)),rid);
  }catch(IllegalArgumentException|java.time.format.DateTimeParseException e){fail(x,400,"invalid_request",rid);}
   catch(RuntimeException e){fail(x,503,"service_unavailable",rid);}
 }
}
