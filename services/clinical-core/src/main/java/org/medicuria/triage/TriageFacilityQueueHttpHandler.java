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
 * Patients left out because the consent check gave no answer are counted in "consentUnanswered" (a number only), so an outage never looks like an empty list.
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
 /** What one patient-scoped read gives for one patient; null: nothing. */
 @FunctionalInterface private interface PatientRead<T> { T of(UUID patient,List<UUID> caseIds,org.medicuria.security.TrustedClinicalAccessEvidence proof); }
 /** @param unanswered patients with a case whose consent check gave no answer; a refusal is not counted, so it is not revealed */
 private record Found<T>(Map<UUID,T> patients,boolean truncated,int unanswered){}
 /** Reads patient by patient, each under its own evidence. Reaching a bound sets "truncated". */
 private <T> Found<T> eachPatient(TrustedAccessContext actor,boolean onlyOpen,Instant now,PatientRead<T> read){
   var patients=new TreeSet<>(actor.permittedPatientIds());
   boolean truncated=false;
   int visited=0;
   // A facility-wide scope can hold thousands of patients, most with no triage case. The case-id lookup (RLS-scoped to
   // this one patient, ids only, nothing disclosed) runs first; evidence is resolved only for patients who have a case,
   // and the patient cap counts those patients, so patients beyond the first MAX_PATIENTS ids are no longer hidden.
   // List views read only cases flagged open (V219); station, clinician and arrival views still read every case.
   Map<UUID,List<UUID>> work=new LinkedHashMap<>();
   for(var entry:cases.of(actor.tenantId(),actor.facilityId(),patients,MAX_CASES_PER_PATIENT+1,onlyOpen).entrySet()){
    if(entry.getValue()==null||entry.getValue().isEmpty())continue;
    if(visited++==MAX_PATIENTS){truncated=true;break;}
    List<UUID> ids=entry.getValue();
    if(ids.size()>MAX_CASES_PER_PATIENT){truncated=true;ids=ids.subList(0,MAX_CASES_PER_PATIENT);}
    work.put(entry.getKey(),ids);
   }
   // Each patient is independent (own evidence, own RLS-scoped transaction), so they are read concurrently, within the two limits above.
   var unanswered=new java.util.concurrent.atomic.AtomicInteger();
   Map<UUID,T> shown=together(work.keySet(),patient->{
      var asked=within(network,()->evidence.ask(actor,patient,"triage:read",now));
      if(asked.unanswered())unanswered.incrementAndGet();
      if(!asked.granted())return null;
      try{return within(database,()->read.of(patient,work.get(patient),asked.proof().get()));}
      catch(SecurityException denied){return null;/* this patient stays undisclosed; the others are unaffected */}
   });
   return new Found<>(shown,truncated,unanswered.get());
 }
 /** Runs one piece of work for each patient at the same time. Any failure other than a per-patient denial fails the whole request closed. */
 private static <T> Map<UUID,T> together(Collection<UUID> patients,java.util.function.Function<UUID,T> work){
   Map<UUID,T> out=new LinkedHashMap<>();
   try(var pool=java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor()){
    Map<UUID,java.util.concurrent.Future<T>> futures=new LinkedHashMap<>();
    for(UUID patient:patients)futures.put(patient,pool.submit(()->work.apply(patient)));
    for(var f:futures.entrySet()){
     try{T value=f.getValue().get(30,java.util.concurrent.TimeUnit.SECONDS);if(value!=null)out.put(f.getKey(),value);}
     catch(java.util.concurrent.ExecutionException e){if(e.getCause() instanceof RuntimeException r)throw r;throw new IllegalStateException("triage_unavailable",e);}
     catch(InterruptedException|java.util.concurrent.TimeoutException e){if(e instanceof InterruptedException)Thread.currentThread().interrupt();throw new IllegalStateException("triage_unavailable",e);}
    }
   }
   return out;
 }
 /** The answer of one list: its rows with what is read live for them (the payment, or where a signed patient stands), oldest arrival first. */
 private String answer(TrustedAccessContext actor,TriageAuthenticatedReadGateway.View kind,Found<List<TriageReadService.Summary>> found,Instant now){
   final TriagePaymentClearance payment=kind==TriageAuthenticatedReadGateway.View.FACILITY_QUEUE||kind==TriageAuthenticatedReadGateway.View.STATION_QUEUE?(clearance==null||paymentAsked.test(actor)?clearance:NOT_ASKED):null;
   final java.util.concurrent.atomic.AtomicInteger reads=new java.util.concurrent.atomic.AtomicInteger(MAX_CLEARANCE_READS);
   final boolean asksStandings=withStandings(kind);
   final java.util.concurrent.atomic.AtomicInteger standingReads=new java.util.concurrent.atomic.AtomicInteger(MAX_STANDING_READS);
   List<Item> items=new ArrayList<>();
   together(found.patients().keySet(),patient->{
       List<Item> out=new ArrayList<>();
       for(var s:found.patients().get(patient)){
        if(payment!=null&&needsClearance(s)&&reads.getAndDecrement()>0){
         TriagePaymentClearance.Answer live;
         try{live=within(network,()->payment.current(actor,patient,s.id()));}catch(RuntimeException unavailable){live=TriagePaymentClearance.Answer.UNAVAILABLE;}
         out.add(new Item(patient,s,live==null?TriagePaymentClearance.Answer.UNAVAILABLE:live,now));
        }else if(asksStandings)out.add(new Item(patient,s,null,null,standingReads.getAndDecrement()>0?standing(actor,patient,s.id()):"null"));
        else out.add(new Item(patient,s));
       }
       return out;
   }).values().forEach(items::addAll);
   boolean truncated=found.truncated();
   items.sort(Comparator.comparing((Item i)->i.summary().arrivedAt()).thenComparing(i->i.summary().id()));
   if(items.size()>MAX_ITEMS){truncated=true;items=items.subList(0,MAX_ITEMS);}
  return "{\"items\":["+String.join(",",items.stream().map(TriageFacilityQueueHttpHandler::render).toList())+"],\"truncated\":"+truncated+(found.unanswered()==0?"":",\"consentUnanswered\":"+found.unanswered())+"}";
 }

 /**
  * Why a board was slow: it shows four or five of these lists at once, and each list read every open case of the hospital again, with the consent answer,
  * the database and the decryption for each patient. All of them are now chosen from one read of the open cases, kept for the same person only.
  */
 private Kept<Found<Map<TriageAuthenticatedReadGateway.View,List<TriageReadService.Summary>>>> openCases(String user,TrustedAccessContext actor,boolean live,Instant now){
  return shared(openKept,"open|"+user,actor,live,()->eachPatient(actor,true,now,(patient,ids,proof)->reader.readOpenLists(actor,proof,patient,ids,now)));
 }
 private String list(String user,String query,TrustedAccessContext actor,TriageAuthenticatedReadGateway.View kind,UUID station,Instant after,Instant now){
  if(!TriageAuthenticatedReadGateway.OPEN_LISTS.contains(kind))
   return shared(kept,user+"|"+query,actor,false,()->answer(actor,kind,eachPatient(actor,false,now,(patient,ids,proof)->reader.read(actor,proof,patient,ids,kind,now,station,after).summaries()),now)).value();
  // Where a signed patient stands is read for every request: a ticket moves without a write to the triage case.
  if(withStandings(kind))return answer(actor,kind,only(openCases(user,actor,true,now).value(),kind),now);
  // A list written from the open cases is as old as they are, never younger: it serves only as long as the very copy it was written from.
  String key=user+"|"+query;
  synchronized(locks.computeIfAbsent(key,z->new Object())){
   var open=openCases(user,actor,false,now);
   var had=kept.get(key);
   if(had!=null&&had.at()==open.at())return had.value();
   String body=answer(actor,kind,only(open.value(),kind),now);
   kept.put(key,new Kept<>(body,open.gen(),open.at(),open.done()));
   return body;
  }
 }
 private static Found<List<TriageReadService.Summary>> only(Found<Map<TriageAuthenticatedReadGateway.View,List<TriageReadService.Summary>>> all,TriageAuthenticatedReadGateway.View kind){
  Map<UUID,List<TriageReadService.Summary>> out=new LinkedHashMap<>();
  all.patients().forEach((patient,lists)->{var rows=lists.get(kind);if(rows!=null&&!rows.isEmpty())out.put(patient,rows);});
  return new Found<>(out,all.truncated(),all.unanswered());
 }

 /** A result is kept for a few seconds per user and query and dropped when a triage case is written (after a one-second settle, so a burst of writes cannot force a re-read per request).
  * The seconds count from the end of the read: counted from its start, a read slower than them was thrown away the moment it was ready, and every request that had waited for it read everything again.
  * The settle never applies to the user who wrote: a copy older than their own committed write is not shown back to them, so the step they have just recorded is on their board at once.
  * Identical concurrent requests share one read, and at most RECOMPUTE reads run at once. When all are busy a request that already has an earlier result for the same user and query
  * is answered with it (at most STALE_NANOS old) instead of queuing; one with none waits its turn. Each user keeps their own key, so nobody is ever shown another user's board. */
 private static final long KEEP_NANOS=5_000_000_000L,SETTLE_NANOS=1_000_000_000L,STALE_NANOS=30_000_000_000L,WAIT_NANOS=25_000_000_000L;
 private static final java.util.concurrent.Semaphore RECOMPUTE=new java.util.concurrent.Semaphore(3);
 /** @param at when the read began, for what was written since; @param done when it ended, for how long it is kept */
 private record Kept<T>(T value,long gen,long at,long done){}
 private final java.util.concurrent.ConcurrentHashMap<String,Kept<String>> kept=new java.util.concurrent.ConcurrentHashMap<>();
 private final java.util.concurrent.ConcurrentHashMap<String,Kept<Found<Map<TriageAuthenticatedReadGateway.View,List<TriageReadService.Summary>>>>> openKept=new java.util.concurrent.ConcurrentHashMap<>();
 private final java.util.concurrent.ConcurrentHashMap<String,Object> locks=new java.util.concurrent.ConcurrentHashMap<>();
 /**
  * @param live only a copy that was ready within the last second, with no case written since, serves (the lists of one page asked together); an older one never does, however busy
  */
 private <T> Kept<T> shared(java.util.concurrent.ConcurrentHashMap<String,Kept<T>> store,String key,TrustedAccessContext reader,boolean live,java.util.function.Supplier<T> compute){
  Kept<T> k=store.get(key);
  if(fresh(k,reader,live))return k;
  Object lock=locks.computeIfAbsent(key,z->new Object());
  synchronized(lock){
   k=store.get(key);
   if(fresh(k,reader,live))return k;
   // A copy from before this user's own write is as good as none: they wait their turn for a new read rather than see it.
   boolean usable=!live&&k!=null&&!ownWriteSince(k,reader);
   boolean held=false;
   try{
    held=RECOMPUTE.tryAcquire(usable?2_000_000_000L:WAIT_NANOS,java.util.concurrent.TimeUnit.NANOSECONDS);
    if(!held){
     if(usable&&System.nanoTime()-k.at()<STALE_NANOS)return k;
     throw new IllegalStateException("triage_busy");
    }
    // The moment is taken before the read, so a write committed while it runs counts as later than this copy.
    long gen=TriageJdbcPersistence.writes(),at=System.nanoTime();
    T value=compute.get();
    if(store.size()>2000){store.clear();locks.clear();}
    k=new Kept<>(value,gen,at,System.nanoTime());
    store.put(key,k);
    return k;
   }catch(InterruptedException e){Thread.currentThread().interrupt();throw new IllegalStateException("triage_unavailable",e);}
   finally{if(held)RECOMPUTE.release();}
  }
 }
 private static boolean ownWriteSince(Kept<?> k,TrustedAccessContext reader){return TriageJdbcPersistence.wroteSince(reader.tenantId(),reader.facilityId(),reader.actorId(),k.at());}
 private static boolean fresh(Kept<?> k,TrustedAccessContext reader,boolean live){
  if(k==null)return false;
  long age=System.nanoTime()-k.done();
  if(age>=(live?SETTLE_NANOS:KEEP_NANOS))return false;
  if(k.gen()==TriageJdbcPersistence.writes())return true;
  return !live&&age<SETTLE_NANOS&&!ownWriteSince(k,reader);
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
   String user=actor.tenantId()+"|"+actor.facilityId()+"|"+actor.actorId();
   ClinicalResponse.send(x,200,list(user,q,actor,kind,fStation0,fAfter0,now),rid);
  }catch(IllegalArgumentException|java.time.format.DateTimeParseException e){fail(x,400,"invalid_request",rid);}
   catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);fail(x,503,"service_unavailable",rid);}
 }
}
