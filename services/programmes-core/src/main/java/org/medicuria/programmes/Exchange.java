package org.medicuria.programmes;

import static org.medicuria.programmes.Db.m;
import static org.medicuria.programmes.Domain.*;

import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.medicuria.programmes.Db.Reply;

/**
 * Durable exchange: transactional outbox, receipts, inbox, quarantine with two-person redrive, and reconciliation. No HTTP call runs inside a database transaction.
 * An event is sent at least once with the same bytes and the same id. A transport answer alone never completes it. With no active connection, local work goes on
 * and the messages wait with the reason {@code not_configured}.
 */
@Service
public class Exchange {
 static final String S="medicuria_programmes.";
 static final int PASS=200,RUN_LIMIT=1000;
 /** Answer of M32 for a consent-based dataset. Anything but ALLOWED stops the message; statutory reporting does not ask. Answers from local data: it runs inside the send transaction. */
 public interface ConsentPort{enum Answer{ALLOWED,DENIED,UNAVAILABLE}Answer ask(Actor a,UUID subject,String dataset,String purpose);}
 private record Circuit(int failures,Instant openUntil){}
 private final Db db;private final OhnClient ohn;private final SecretStore secrets;private final Governance governance;private final ConsentPort consent;private final String realAuthorization;
 private final Map<UUID,Circuit> circuits=new ConcurrentHashMap<>();
 public Exchange(Db db,OhnClient ohn,SecretStore secrets,Governance governance,ConsentPort consent,@Value("${medicuria.programmes.real-data-authorization}")String realAuthorization){
  this.db=db;this.ohn=ohn;this.secrets=secrets;this.governance=governance;this.consent=consent;this.realAuthorization=realAuthorization;
 }
 private static long n(Map<String,Object> r,String k){return ((Number)r.get(k)).longValue();}
 private Timestamp in(long seconds){return Timestamp.from(db.clock.instant().plusSeconds(seconds));}

 // ================================================================== outbox
 public record Event(UUID eventId,String dataset,String schemaVersion,String sourceSystem,String sourceRecordRef,String aggregateType,String aggregateRef,Integer aggregateVersion,UUID supersedesEventId,
  String operation,Instant observedAt,Instant recordedAt,UUID correlationId,UUID causationId,Boolean synthetic,UUID consentSubjectRef,UUID routeId,Integer routeEpoch,Map<String,Object> payload){}

 /** For the relay of an owner module. The same event id with the same content is accepted once; other content under that id is refused. */
 public Reply submit(Actor a,UUID cmd,Event e){
  a.require(Perm.OUTBOX_COMMAND);
  return db.command(a,cmd,"EVENT_SUBMIT",e,()->{enqueue(a,cmd,e);return new Reply(202,messageView(e.eventId()));});
 }
 /** Call inside the scoped transaction of the source change, so the event exists exactly when the change is committed. It never needs the network. */
 public void enqueue(Actor a,UUID cmd,Event e){
  Dataset d=outbound(e.dataset());
  need(e.eventId(),"eventId");need(e.correlationId(),"correlationId");need(e.observedAt(),"observedAt");need(e.recordedAt(),"recordedAt");need(e.synthetic(),"synthetic");
  if(e.schemaVersion()==null||!e.schemaVersion().matches("\\d{1,4}\\.\\d{1,4}\\.\\d{1,4}"))throw new Violation("invalid_field",List.of("schemaVersion"));
  code(e.sourceSystem(),"sourceSystem");code(e.sourceRecordRef(),"sourceRecordRef");code(e.aggregateType(),"aggregateType");code(e.aggregateRef(),"aggregateRef");
  oneOf(e.operation(),"operation","upsert","correct","retract");
  if(e.aggregateVersion()==null||e.aggregateVersion()<1)throw new Violation("invalid_field",List.of("aggregateVersion"));
  if(!"upsert".equals(e.operation())&&e.supersedesEventId()==null)throw new Violation("invalid_field",List.of("supersedesEventId"));
  d.check(e.payload());
  String digest=sha256(canonical(e.payload()));
  db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,43))::text",a.facility()+e.sourceSystem()+"|"+e.aggregateType()+"|"+e.aggregateRef());
  var same=db.rows("SELECT * FROM "+S+"outbox_messages WHERE event_id=?",e.eventId());
  if(!same.isEmpty()){
   var r=same.getFirst();
   if(digest.equals(r.get("payloadDigest"))&&e.dataset().equals(r.get("dataset"))&&e.aggregateRef().equals(r.get("aggregateRef"))&&e.aggregateVersion()==n(r,"aggregateVersion")&&e.operation().equals(r.get("operation")))return;
   throw new Violation("event_digest_conflict");
  }
  Integer last=db.jdbc.queryForObject("SELECT coalesce(max(aggregate_version),0) FROM "+S+"outbox_messages WHERE source_system=? AND aggregate_type=? AND aggregate_ref=?",Integer.class,e.sourceSystem(),e.aggregateType(),e.aggregateRef());
  if(e.aggregateVersion()<=last)throw new Violation("version_conflict");
  if(last>0&&e.aggregateVersion()!=last+1)throw new Violation("sequence_gap");
  if(e.supersedesEventId()!=null)db.one("SELECT event_id FROM "+S+"outbox_messages WHERE event_id=? AND source_system=? AND aggregate_type=? AND aggregate_ref=?",e.supersedesEventId(),e.sourceSystem(),e.aggregateType(),e.aggregateRef());
  if(d.report()){
   if(e.routeId()==null||e.routeEpoch()==null)throw new Violation("report_route_required");
   String why=routeProblem(e.dataset(),e.routeId(),e.routeEpoch(),e.payload());
   if(why!=null)throw new Violation(why);
  }else if(e.routeId()!=null||e.routeEpoch()!=null)throw new Violation("invalid_field",List.of("routeId"));
  db.jdbc.update("INSERT INTO "+S+"outbox_messages(event_id,cell_id,facility_id,dataset,schema_version,source_system,source_record_ref,aggregate_type,aggregate_ref,aggregate_version,supersedes_event_id,operation,observed_at,recorded_at,"+
   "correlation_id,causation_id,synthetic,consent_subject_ref,route_id,route_epoch,payload,payload_digest,state,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?::jsonb,?,'committed_local',?)",
   e.eventId(),a.cell(),a.facility(),e.dataset(),e.schemaVersion(),e.sourceSystem(),e.sourceRecordRef(),e.aggregateType(),e.aggregateRef(),e.aggregateVersion(),e.supersedesEventId(),e.operation(),
   Timestamp.from(e.observedAt()),Timestamp.from(e.recordedAt()),e.correlationId(),e.causationId(),e.synthetic(),e.consentSubjectRef(),e.routeId(),e.routeEpoch(),canonical(e.payload()),digest,a.id());
  db.jdbc.update("INSERT INTO "+S+"worker_scopes VALUES(?,?) ON CONFLICT DO NOTHING",a.cell(),a.facility());
  db.audit(a,cmd,"MESSAGE",e.eventId(),"COMMITTED",null,"committed_local",1,m("dataset",e.dataset(),"aggregateVersion",e.aggregateVersion()));
 }
 /** One publisher for a dataset, recipient, unit and period. A report goes to OHN only while OHN holds that route with the same epoch. */
 private String routeProblem(String dataset,UUID route,int epoch,Map<String,Object> payload){
  var l=db.rows("SELECT * FROM "+S+"report_routes WHERE id=?",route);
  if(l.isEmpty())return "report_route_required";
  var r=l.getFirst();
  if(!"ACTIVE".equals(r.get("status"))||n(r,"epoch")!=epoch)return "authority_epoch_conflict";
  if(!"OHN_PROXY".equals(r.get("publisher")))return "route_not_ohn";
  return dataset.equals(r.get("dataset"))&&r.get("orgUnit").equals(payload.get("org_unit"))&&payload.get("period") instanceof String p&&p.matches("\\d{4}-\\d{2}-\\d{2}/\\d{4}-\\d{2}-\\d{2}")
   &&p.substring(0,10).compareTo((String)r.get("periodStart"))>=0&&p.substring(11).compareTo((String)r.get("periodEnd"))<=0?null:"report_route_required";
 }
 private static final String VIEW="SELECT event_id,dataset,schema_version,source_system,source_record_ref,aggregate_type,aggregate_version,supersedes_event_id,operation,observed_at,recorded_at,correlation_id,synthetic,"+
  "route_epoch,payload_digest,state,hold_reason,last_code,attempts,redrives,next_attempt_at,created_at,received_at,version FROM "+S+"outbox_messages ";
 private Map<String,Object> messageView(UUID id){return db.one(VIEW+"WHERE event_id=?",id);}
 /** Delivery data only. No payload leaves this list. */
 public Map<String,Object> outbox(Actor a,Instant from,Instant to,String dataset,String state,UUID correlation,int page,int size){
  a.require(Perm.OUTBOX_READ);
  if(page<0||page>10000||size<1||size>100)throw new Violation("invalid_field",List.of("page"));
  String where="WHERE (?::timestamptz IS NULL OR created_at>=?::timestamptz) AND (?::timestamptz IS NULL OR created_at<?::timestamptz) AND (?::text IS NULL OR dataset=?) AND (?::text IS NULL OR state=?) AND (?::uuid IS NULL OR correlation_id=?) ";
  String f=from==null?null:from.toString(),t=to==null?null:to.toString();
  Object[] x={f,f,t,t,dataset,dataset,state,state,correlation,correlation};
  return db.scoped(a,()->{
   long total=db.jdbc.queryForObject("SELECT count(*) FROM "+S+"outbox_messages "+where,Long.class,x);
   Object[] y=Arrays.copyOf(x,x.length+2);y[x.length]=size;y[x.length+1]=(long)page*size;
   var out=db.pageOf(db.rows(VIEW+where+"ORDER BY seq DESC LIMIT ? OFFSET ?",y),page,size,total);
   out.put("connection",Governance.active(db)==null?"NOT_CONFIGURED":"CONFIGURED");
   out.put("counts",db.rows("SELECT state,count(*) AS n FROM "+S+"outbox_messages GROUP BY state ORDER BY state"));
   var c=circuits.get(a.facility());out.put("pausedUntil",c==null||c.openUntil()==null||!c.openUntil().isAfter(db.clock.instant())?null:c.openUntil().toString());
   return out;
  });
 }
 public Map<String,Object> message(Actor a,UUID id){
  a.require(Perm.OUTBOX_READ);
  return db.scoped(a,()->{var r=messageView(id);r.put("receipts",db.rows("SELECT * FROM "+S+"receipts WHERE event_id=? ORDER BY recorded_at",id));return r;});
 }

 /** Why a dataset may not move now, or null. Checked again for each send, each resend and each received message. */
 private String gate(Actor a,Map<String,Object> c,Map<String,Object> policy,String dataset,Boolean synthetic,UUID subject){
  if(c==null)return "not_configured";
  boolean real="REAL".equals(c.get("mode"));
  if(real&&realAuthorization.isBlank())return "real_data_not_authorized";
  if(synthetic!=null&&synthetic==real)return "mode_mismatch";
  if(!((List<?>)c.get("datasetScope")).contains(dataset))return "dataset_out_of_scope";
  if(db.jdbc.queryForObject("SELECT count(*) FROM "+S+"dataset_switches WHERE dataset=? AND state='ON'",Integer.class,dataset)==0)return "dataset_off";
  if(policy==null)return "policy_not_configured";
  if("CONSENT".equals(policy.get("basis"))&&synthetic!=null){
   if(subject==null)return "consent_subject_missing";
   return switch(consent.ask(a,subject,dataset,(String)policy.get("purpose"))){case ALLOWED->null;case DENIED->"consent_denied";default->"consent_unavailable";};
  }
  return null;
 }
 private LocalDate today(){return LocalDate.ofInstant(db.clock.instant(),ZoneOffset.UTC);}
 /** The sharing policy in force today for a dataset, or null: then nothing may leave. */
 private Map<String,Object> policy(String dataset){
  var l=db.rows("SELECT * FROM "+S+"sharing_policies WHERE dataset=? AND status='ACTIVE' AND effective_from<=? AND (effective_to IS NULL OR effective_to>?)",dataset,today(),today());
  return l.isEmpty()?null:l.getFirst();
 }
 /** Builds the message for OHN. Only the fields the policy allows are kept, and codes are translated by the approved mapping. */
 private Map<String,Object> envelope(Map<String,Object> c,Map<String,Object> p,Map<String,Object> r){
  @SuppressWarnings("unchecked") Map<String,Object> source=new TreeMap<>((Map<String,Object>)r.get("payload"));
  source.keySet().retainAll((List<?>)p.get("fieldAllowlist"));
  Map<String,Object> payload=governance.translate((String)r.get("dataset"),source,today()),e=new TreeMap<>();
  e.put("schema_version",r.get("schemaVersion"));e.put("event_id",r.get("eventId").toString());e.put("event_type",r.get("dataset"));
  e.put("source_system",c.get("sourceSystemRef")+"/"+r.get("sourceSystem"));e.put("source_record_ref",r.get("sourceRecordRef"));
  e.put("aggregate_type",r.get("aggregateType"));e.put("aggregate_ref",r.get("aggregateRef"));e.put("aggregate_version",r.get("aggregateVersion"));
  if(r.get("supersedesEventId")!=null)e.put("supersedes_event_id",r.get("supersedesEventId").toString());
  e.put("operation",r.get("operation"));e.put("tenant_ref",c.get("organizationRef").toString());e.put("jurisdiction_ref",c.get("jurisdictionRef").toString());e.put("facility_ref",c.get("ohnFacilityRef").toString());
  // OHN keeps one authority epoch per sender, so the envelope carries the connection epoch. The route epoch stays a local fence checked before sending.
  e.put("authority_epoch",c.get("authorityEpoch"));
  e.put("purpose",p.get("purpose"));e.put("legal_basis_ref",p.get("legalBasis"));e.put("policy_version",p.get("dataset")+"@"+p.get("revision"));
  e.put("observed_at",r.get("observedAt"));e.put("recorded_at",r.get("recordedAt"));e.put("correlation_id",r.get("correlationId").toString());
  if(r.get("causationId")!=null)e.put("causation_id",r.get("causationId").toString());
  e.put("payload_digest",sha256(canonical(payload)));e.put("payload",payload);
  return e;
 }
 /** The specification envelope inside frozen bytes, or null when they were made for the other destination profile. */
 @SuppressWarnings("unchecked")
 private Map<String,Object> frozen(Map<String,Object> c,String wire){
  Map<String,Object> b=(Map<String,Object>)db.decode(wire);boolean nested=b.containsKey("source_event_id");
  return nested!="ohn_event".equals(c.get("profile"))?null:nested?(Map<String,Object>)b.get("payload"):b;
 }
 private void setState(Actor a,UUID id,long version,String from,String to,String codeText,String action){
  db.audit(a,UUID.randomUUID(),"MESSAGE",id,action,from,to,version+1,m("code",codeText));
 }
 /** Opens an exception. The same open one is not added twice. */
 private void raise(Actor a,String direction,UUID ref,String dataset,String failure,String digest){
  UUID id=UUID.randomUUID();
  if(db.jdbc.update("INSERT INTO "+S+"exchange_exceptions(id,cell_id,facility_id,direction,message_ref,dataset,failure_code,presented_digest,status) VALUES(?,?,?,?,?,?,?,?,'OPEN') "+
   "ON CONFLICT(cell_id,facility_id,direction,message_ref,failure_code) WHERE status<>'RESOLVED' DO NOTHING",id,a.cell(),a.facility(),direction,ref,dataset,failure,digest)==1)
   db.audit(a,UUID.randomUUID(),"EXCEPTION",id,"OPENED",null,"OPEN",1,m("failureCode",failure,"direction",direction));
 }
 /** Takes a message out of sending until a person has looked at it, and opens its exception. */
 private void quarantine(Actor a,Map<String,Object> r,String why){
  db.jdbc.update("UPDATE "+S+"outbox_messages SET state='quarantined',last_code=?,hold_reason=NULL,lease_id=NULL,lease_until=NULL,next_attempt_at=NULL,version=version+1 WHERE event_id=?",why,r.get("eventId"));
  setState(a,(UUID)r.get("eventId"),n(r,"version"),(String)r.get("state"),"quarantined",why,"QUARANTINED");
  raise(a,"OUTBOUND",(UUID)r.get("eventId"),(String)r.get("dataset"),why,null);
 }
 private record Job(Map<String,Object> connection,Map<String,Object> row,String wire,UUID lease,Map<String,Long> settings){}
 private enum Claimed{NONE,HELD,READY}
 private record Claim(Claimed kind,Job job){}

 /** Takes the next due message, checks the policy now, freezes its bytes and leases it. Versions of one record go in order. */
 private Claim claim(Actor a){
  return db.scoped(a,()->{
   var set=FacilitySettings.current(db);
   Timestamp now=Timestamp.from(db.clock.instant());
   var l=db.rows("SELECT * FROM "+S+"outbox_messages q WHERE (state IN('committed_local','queued','retry_scheduled','unknown') OR state='transmitting' AND lease_until<?) AND (next_attempt_at IS NULL OR next_attempt_at<=?) "+
    "AND NOT EXISTS(SELECT 1 FROM "+S+"outbox_messages p WHERE p.source_system=q.source_system AND p.aggregate_type=q.aggregate_type AND p.aggregate_ref=q.aggregate_ref AND p.aggregate_version<q.aggregate_version AND "+
    "(p.state IN('committed_local','queued','retry_scheduled','unknown','transmitting') OR p.state='quarantined' AND EXISTS(SELECT 1 FROM "+S+"exchange_exceptions x WHERE x.message_ref=p.event_id AND x.status<>'RESOLVED' AND x.failure_code<>'receipt_overdue'))) "+
    "ORDER BY seq LIMIT 1 FOR UPDATE OF q SKIP LOCKED",now,now);
   if(l.isEmpty())return new Claim(Claimed.NONE,null);
   var r=l.getFirst();UUID id=(UUID)r.get("eventId");String dataset=(String)r.get("dataset");
   var c=Governance.active(db);var p=policy(dataset);
   String hold=gate(a,c,p,dataset,(Boolean)r.get("synthetic"),(UUID)r.get("consentSubjectRef"));
   if(hold!=null){
    db.jdbc.update("UPDATE "+S+"outbox_messages SET hold_reason=?,next_attempt_at=?,version=version+1 WHERE event_id=?",hold,in(set.get("send_interval_seconds")),id);
    return new Claim(Claimed.HELD,null);
   }
   String wire=(String)r.get("wire");
   try{
    if(r.get("routeId")!=null){
     @SuppressWarnings("unchecked") String why=routeProblem(dataset,(UUID)r.get("routeId"),(int)n(r,"routeEpoch"),(Map<String,Object>)r.get("payload"));
     if(why!=null)throw new Violation(why);
    }
    if(wire==null){
     var e=envelope(c,p,r);
     e.put("signature_ref",secrets.sign(a.facility(),(String)c.get("signingKeyRef"),canonical(e)));
     wire=OhnClient.wire(c,e,(String)p.get("dataClassification"));
    }else{
     var e=frozen(c,wire);
     if(e==null)throw new Violation("profile_changed");
     if(!((List<?>)p.get("fieldAllowlist")).containsAll(((Map<?,?>)e.get("payload")).keySet()))throw new Violation("policy_changed");
    }
   }catch(Violation v){quarantine(a,r,v.code());return new Claim(Claimed.HELD,null);}
   UUID lease=UUID.randomUUID();
   db.jdbc.update("UPDATE "+S+"outbox_messages SET state='transmitting',hold_reason=NULL,wire=?,wire_digest=?,lease_id=?,lease_until=?,version=version+1 WHERE event_id=?",
    wire,sha256(wire),lease,in(set.get("request_timeout_ms")*4/1000+30),id);
   r.put("version",n(r,"version")+1);
   return new Claim(Claimed.READY,new Job(c,r,wire,lease,set));
  });
 }
 /** Sends what is due. Returns the number of transmissions. */
 public int send(Actor a){
  int sent=0;
  for(int i=0;i<PASS;i++){
   var open=circuits.get(a.facility());
   if(open!=null&&open.openUntil()!=null&&open.openUntil().isAfter(db.clock.instant()))break;
   Claim k=claim(a);
   if(k.kind()==Claimed.NONE)break;
   if(k.kind()==Claimed.HELD)continue;
   Job j=k.job();
   OhnClient.Result x;
   try{x=ohn.publish(a.facility(),j.connection(),j.wire(),j.settings().get("request_timeout_ms"));}
   catch(Violation v){x=new OhnClient.Result(OhnClient.Kind.TRANSIENT,0,v.code(),Map.of(),0);}
   finish(a,j,x);sent++;
   boolean failed=x.kind()==OhnClient.Kind.TRANSIENT||x.kind()==OhnClient.Kind.UNKNOWN;
   int f=failed?(open==null?0:open.failures())+1:0;
   boolean trip=f>=j.settings().get("circuit_failures");
   circuits.put(a.facility(),new Circuit(trip?0:f,trip?db.clock.instant().plusSeconds(j.settings().get("circuit_open_seconds")):null));
  }
  overdue(a);
  return sent;
 }
 /**
  * Records the answer to one message. Only the holder of the lease may do so, so a late answer of an earlier attempt changes nothing. A receipt that
  * does not fit the message counts as unknown.
  */
 private void finish(Actor a,Job j,OhnClient.Result x){
  db.scoped(a,()->{
   UUID id=(UUID)j.row().get("eventId");
   var l=db.rows("SELECT * FROM "+S+"outbox_messages WHERE event_id=? AND lease_id=? AND state='transmitting' FOR UPDATE",id,j.lease());
   if(l.isEmpty())return 0;
   var r=l.getFirst();
   Map<String,Object> body=x.body();String kind=x.kind().name(),code=x.code();
   boolean spec=!"ohn_event".equals(j.connection().get("profile"));
   if(x.kind()==OhnClient.Kind.OK&&spec&&!receiptMatches(j.wire(),id,body)){kind="UNKNOWN";code="receipt_mismatch";}
   switch(kind){
    case "OK"->{
     String status=spec?(String)body.get("status"):Boolean.TRUE.equals(body.get("duplicate"))?"duplicate":"received";
     receipt(a,r,spec?"RECEIVER":"TRANSPORT",status,x.status(),body,sha256(canonicalOrText(body)));
     accept(a,r,status,body);
    }
    case "REJECTED"->quarantine(a,r,code);
    default->{
     // Only a request that reached OHN, or may have reached it, uses an attempt. An outage or a missing token does not fill the quarantine.
     boolean used="UNKNOWN".equals(kind)||x.status()>0;
     long attempts=n(r,"attempts")+(used?1:0);
     if(used&&attempts>=j.settings().get("max_attempts")){db.jdbc.update("UPDATE "+S+"outbox_messages SET attempts=?,version=version+1 WHERE event_id=?",attempts,id);r.put("version",n(r,"version")+1);quarantine(a,r,"attempts_exhausted");return 0;}
     long wait=Math.max(x.retryAfter(),backoffSeconds((int)Math.max(1,attempts),j.settings().get("retry_base_seconds"),j.settings().get("retry_max_seconds"),ThreadLocalRandom.current().nextDouble()));
     db.jdbc.update("UPDATE "+S+"outbox_messages SET state=?,last_code=?,attempts=?,next_attempt_at=?,lease_id=NULL,lease_until=NULL,version=version+1 WHERE event_id=?",
      "UNKNOWN".equals(kind)?"unknown":"retry_scheduled",code,attempts,in(wait),id);
    }
   }
   return 0;
  });
 }
 private static String canonicalOrText(Object o){try{return canonical(o);}catch(Violation v){return String.valueOf(o);}}
 private static final Set<String> STATUSES=Set.of("received","applied","duplicate","rejected","quarantined","reconciled");
 private boolean receiptMatches(String wire,UUID id,Map<String,Object> b){
  return id.toString().equals(b.get("event_id"))&&b.get("status") instanceof String s&&STATUSES.contains(s)&&((Map<?,?>)db.decode(wire)).get("payload_digest").equals(b.get("digest"));
 }
 private static String clip(Object v,int max){if(v==null)return null;String s=v.toString();return s.length()>max?s.substring(0,max):s;}
 private void receipt(Actor a,Map<String,Object> r,String source,String status,Integer http,Map<String,Object> b,String digest){
  db.jdbc.update("INSERT INTO "+S+"receipts(id,cell_id,facility_id,event_id,source,status,http_status,remote_receipt_ref,digest,applied_version,reason_code,watermark) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
   UUID.randomUUID(),a.cell(),a.facility(),r.get("eventId"),source,status,http,clip(b.getOrDefault("receipt_id",b.get("event_id")),200),digest,b.get("applied_version") instanceof Integer v?v:null,clip(b.get("reason_code"),80),clip(b.get("receiver_watermark"),200));
 }
 /** A stored answer is not a business result: only an explicit applied status, with the version that was applied, moves the message to applied. */
 private void accept(Actor a,Map<String,Object> r,String status,Map<String,Object> b){
  boolean applied=("applied".equals(status)||"duplicate".equals(status)||"reconciled".equals(status))&&b.get("applied_version") instanceof Integer v&&v==n(r,"aggregateVersion");
  String to="rejected".equals(status)||"quarantined".equals(status)?status:applied?"applied":"received",from=(String)r.get("state");
  if(to.equals(from))return;
  if("quarantined".equals(to)){quarantine(a,r,"receiver_quarantined");return;}
  String why=clip(b.getOrDefault("reason_code",status),80);
  db.jdbc.update("UPDATE "+S+"outbox_messages SET state=?,last_code=?,received_at=coalesce(received_at,clock_timestamp()),lease_id=NULL,lease_until=NULL,next_attempt_at=NULL,version=version+1 WHERE event_id=?",to,why,r.get("eventId"));
  setState(a,(UUID)r.get("eventId"),n(r,"version"),from,to,why,to.toUpperCase(Locale.ROOT));
  if("rejected".equals(to))raise(a,"OUTBOUND",(UUID)r.get("eventId"),(String)r.get("dataset"),"receiver_rejected",null);
 }
 /** Opens an exception for each message without a receipt after the hospital's time. */
 private void overdue(Actor a){
  db.scoped(a,()->{
   long min=FacilitySettings.current(db).get("receipt_overdue_minutes");
   for(var r:db.rows("SELECT event_id,dataset FROM "+S+"outbox_messages q WHERE state IN('queued','transmitting','retry_scheduled','unknown') AND hold_reason IS NULL AND created_at<? AND NOT EXISTS(SELECT 1 FROM "+S+
    "exchange_exceptions x WHERE x.message_ref=q.event_id AND x.failure_code='receipt_overdue') ORDER BY seq LIMIT 200",in(-60*min)))raise(a,"OUTBOUND",(UUID)r.get("eventId"),(String)r.get("dataset"),"receipt_overdue",null);
   return 0;
  });
 }
 /** Asks for the business result of stored messages. OHN-24 has no such question, so there the message stays received. */
 public void pollReceipts(Actor a){
  record Work(Map<String,Object> c,List<Map<String,Object>> rows,long timeout){}
  Work w=db.scoped(a,()->new Work(Governance.active(db),db.rows("SELECT * FROM "+S+"outbox_messages WHERE state='received' ORDER BY coalesce(next_attempt_at,'-infinity'::timestamptz),seq LIMIT 50"),FacilitySettings.current(db).get("request_timeout_ms")));
  if(w.c()==null||!ohn.canReconcile(w.c()))return;
  for(var r:w.rows()){
   var x=ohn.receipt(a.facility(),w.c(),(UUID)r.get("eventId"),w.timeout());
   if(x.kind()!=OhnClient.Kind.OK){if(x.status()==0)return;continue;}
   if(!receiptMatches((String)r.get("wire"),(UUID)r.get("eventId"),x.body())||"received".equals(x.body().get("status")))continue;
   db.scoped(a,()->{
    var now=db.one("SELECT * FROM "+S+"outbox_messages WHERE event_id=? FOR UPDATE",r.get("eventId"));
    if("received".equals(now.get("state"))){receipt(a,now,"RECEIVER",(String)x.body().get("status"),x.status(),x.body(),sha256(canonicalOrText(x.body())));accept(a,now,(String)x.body().get("status"),x.body());}
    return 0;
   });
  }
 }

 // ================================================================== exceptions
 public record Resolution(Long expectedVersion,String action,String resolution,String correctedSourceRef,String reason){}
 /** The exchange problems that people must look at, page by page. */
 public Map<String,Object> exceptions(Actor a,String status,int page,int size){
  a.require(Perm.EXCEPTIONS_READ);
  if(page<0||page>10000||size<1||size>100)throw new Violation("invalid_field",List.of("page"));
  return db.scoped(a,()->db.pageOf(db.rows("SELECT x.*,o.state AS message_state,o.redrives FROM "+S+"exchange_exceptions x LEFT JOIN "+S+"outbox_messages o ON o.event_id=x.message_ref WHERE (?::text IS NULL OR x.status=?) ORDER BY x.created_at DESC LIMIT ? OFFSET ?",status,status,size,(long)page*size),
   page,size,db.jdbc.queryForObject("SELECT count(*) FROM "+S+"exchange_exceptions WHERE (?::text IS NULL OR status=?)",Long.class,status,status)));
 }
 /** PROPOSE by one person, then APPROVE or RETURN by another. No step can edit a payload: a wrong content needs a new revision from its source. */
 public Reply resolve(Actor a,UUID cmd,UUID id,Resolution q){
  oneOf(q.action(),"action","PROPOSE","APPROVE","RETURN");
  boolean propose="PROPOSE".equals(q.action());
  a.require(propose?Perm.EXCEPTIONS_COMMAND:Perm.EXCEPTIONS_APPROVE);
  String why=reason(q.reason());
  if(propose){oneOf(q.resolution(),"resolution","REDRIVE","REQUEST_REVISION","CLOSE");if(q.correctedSourceRef()!=null)code(q.correctedSourceRef(),"correctedSourceRef");}
  return db.command(a,cmd,"EXCEPTION|"+id,q,()->{
   var x=db.one("SELECT * FROM "+S+"exchange_exceptions WHERE id=? FOR UPDATE",id);
   if(q.expectedVersion()==null||q.expectedVersion()!=n(x,"version"))throw new Violation("stale_version");
   if(!(propose?"OPEN":"PROPOSED").equals(x.get("status")))throw new Violation("invalid_transition");
   String how=propose?q.resolution():(String)x.get("resolution");
   if(propose){
    if("REDRIVE".equals(how))redriveable(x);
    db.jdbc.update("UPDATE "+S+"exchange_exceptions SET status='PROPOSED',resolution=?,corrected_source_ref=?,reason=?,proposed_by=?,version=version+1 WHERE id=?",how,q.correctedSourceRef(),why,a.id(),id);
   }else{
    if(a.id().equals(x.get("proposedBy")))throw new Violation("second_person_required");
    if("RETURN".equals(q.action()))db.jdbc.update("UPDATE "+S+"exchange_exceptions SET status='OPEN',resolution=NULL,proposed_by=NULL,reason=?,version=version+1 WHERE id=?",why,id);
    else{
     db.jdbc.update("UPDATE "+S+"exchange_exceptions SET status='RESOLVED',approved_by=?,resolved_at=clock_timestamp(),version=version+1 WHERE id=?",a.id(),id);
     if("REDRIVE".equals(how)){redriveable(x);redrive(a,x);}
    }
   }
   String to=propose?"PROPOSED":"RETURN".equals(q.action())?"OPEN":"RESOLVED";
   db.audit(a,cmd,"EXCEPTION",id,"OPEN".equals(to)?"RETURNED":to,(String)x.get("status"),to,n(x,"version")+1,m("resolution",how,"reason",why));
   return new Reply(200,db.one("SELECT * FROM "+S+"exchange_exceptions WHERE id=?",id));
  });
 }
 /** May this message be sent again? Not when a newer version exists, the limit is reached, or it is a conflict of content. */
 void redriveable(Map<String,Object> x){
  if("INBOUND".equals(x.get("direction"))){
   if(db.rows("SELECT id FROM "+S+"inbox_messages WHERE id=? AND state='QUARANTINED'",x.get("messageRef")).isEmpty()||"event_digest_conflict".equals(x.get("failureCode")))throw new Violation("redrive_not_possible");
   return;
  }
  var r=db.one("SELECT * FROM "+S+"outbox_messages WHERE event_id=? FOR UPDATE",x.get("messageRef"));
  if(!"quarantined".equals(r.get("state")))throw new Violation("redrive_not_possible");
  if(n(r,"redrives")>=FacilitySettings.current(db).get("max_redrives"))throw new Violation("redrive_limit_reached");
  if(db.jdbc.queryForObject("SELECT count(*) FROM "+S+"outbox_messages WHERE source_system=? AND aggregate_type=? AND aggregate_ref=? AND aggregate_version>?",Integer.class,r.get("sourceSystem"),r.get("aggregateType"),r.get("aggregateRef"),r.get("aggregateVersion"))>0)
   throw new Violation("newer_version_exists");
 }
 /** Sends an outgoing message again, or checks an incoming one again. The reason for refusing it must be gone. */
 private void redrive(Actor a,Map<String,Object> x){
  UUID ref=(UUID)x.get("messageRef");
  if("OUTBOUND".equals(x.get("direction"))){
   var r=db.one("SELECT * FROM "+S+"outbox_messages WHERE event_id=?",ref);
   db.jdbc.update("UPDATE "+S+"outbox_messages SET state='queued',attempts=0,redrives=redrives+1,next_attempt_at=NULL,version=version+1 WHERE event_id=?",ref);
   setState(a,ref,n(r,"version"),"quarantined","queued","redrive","REDRIVEN");
   return;
  }
  var r=db.one("SELECT * FROM "+S+"inbox_messages WHERE id=? FOR UPDATE",ref);
  var c=Governance.active(db);
  @SuppressWarnings("unchecked") String why=c==null?"not_configured":problem(a,c,(Map<String,Object>)r.get("envelope"));
  if(why!=null)throw new Violation("redrive_not_possible",List.of(why));
  db.jdbc.update("UPDATE "+S+"inbox_messages SET state='ROUTED',failure_code=NULL,ack_state=?,version=version+1 WHERE id=?",ohn.canReconcile(c)?"NONE":"PENDING",ref);
  db.audit(a,UUID.randomUUID(),"FEEDBACK",ref,"ROUTED","QUARANTINED","ROUTED",n(r,"version")+1,m("owner",r.get("ownerModule")));
 }

 // ================================================================== inbox
 private static final Set<String> NEEDED=Set.of("schema_version","event_id","event_type","source_system","source_record_ref","aggregate_type","aggregate_ref","aggregate_version","operation","tenant_ref","jurisdiction_ref",
  "facility_ref","authority_epoch","purpose","legal_basis_ref","policy_version","observed_at","recorded_at","correlation_id","payload_digest","signature_ref","payload");
 private static final Set<String> KNOWN;
 static{var k=new HashSet<>(NEEDED);k.add("supersedes_event_id");k.add("causation_id");KNOWN=Set.copyOf(k);}
 /** Has the incoming envelope exactly the known fields with usable values? */
 private static boolean readable(Map<String,Object> e){
  if(!e.keySet().containsAll(NEEDED)||!KNOWN.containsAll(e.keySet())||!(e.get("payload") instanceof Map)||!(e.get("aggregate_version") instanceof Integer v)||v<1||!(e.get("authority_epoch") instanceof Integer))return false;
  for(String k:KNOWN)if(!Set.of("payload","aggregate_version","authority_epoch").contains(k)&&e.containsKey(k)&&!(e.get(k) instanceof String s&&!s.isBlank()&&s.length()<=600))return false;
  for(String k:List.of("source_system","event_type","aggregate_type","aggregate_ref"))if(!CODE.matcher((String)e.get(k)).matches())return false;
  try{UUID.fromString((String)e.get("event_id"));UUID.fromString((String)e.get("correlation_id"));canonical(e);return true;}catch(IllegalArgumentException|Violation x){return false;}
 }
 /** Sender, scope, epoch, digest, signature, dataset policy and order of one received envelope. Returns the refusal or null. */
 private String problem(Actor a,Map<String,Object> c,Map<String,Object> e){
  String issuer=(String)c.get("issuer"),from=(String)e.get("source_system");
  if(!from.equals(issuer)&&!from.startsWith(issuer+"/"))return "sender_not_registered";
  if(!c.get("organizationRef").toString().equals(e.get("tenant_ref"))||!c.get("jurisdictionRef").toString().equals(e.get("jurisdiction_ref"))||!c.get("ohnFacilityRef").toString().equals(e.get("facility_ref")))return "foreign_scope";
  if(!c.get("authorityEpoch").equals(e.get("authority_epoch")))return "authority_epoch_conflict";
  if(!sha256(canonical(e.get("payload"))).equals(e.get("payload_digest")))return "payload_digest_mismatch";
  Map<String,Object> unsigned=new TreeMap<>(e);unsigned.remove("signature_ref");
  String key=(String)c.get("peerKeyRef");
  try{if(key==null||!secrets.verify(a.facility(),key,canonical(unsigned),(String)e.get("signature_ref")))return "signature_not_verified";}catch(Violation v){return "signature_not_verified";}
  Dataset d=DATASETS.get(e.get("event_type"));
  if(d==null||d.outbound())return "unknown_dataset";
  @SuppressWarnings("unchecked") Map<String,Object> payload=(Map<String,Object>)e.get("payload");
  try{d.check(payload);}catch(Violation v){return v.code();}
  var p=policy(d.code());
  String hold=gate(a,c,p,d.code(),null,null);
  if(hold!=null)return hold;
  if(!((List<?>)p.get("fieldAllowlist")).containsAll(payload.keySet()))return "field_not_allowed";
  int last=db.jdbc.queryForObject("SELECT coalesce(max(source_version),0) FROM "+S+"inbox_messages WHERE sender=? AND aggregate_type=? AND aggregate_ref=? AND state<>'QUARANTINED'",Integer.class,from,e.get("aggregate_type"),e.get("aggregate_ref"));
  int v=(Integer)e.get("aggregate_version");
  return v<=last?"stale_version":v!=last+1?"sequence_gap":null;
 }
 /** Reads the feedback of OHN by outbound polling. Medicuria opens no port for it. */
 public int receive(Actor a){
  record Work(Map<String,Object> c,long timeout){}
  Work w=db.scoped(a,()->new Work(Governance.active(db),FacilitySettings.current(db).get("request_timeout_ms")));
  if(w.c()==null||!ohn.feedbackConfigured(w.c()))return 0;
  int n=0;String cursor=null;
  for(int page=0;page<10;page++){
   var x=ohn.pull(a.facility(),w.c(),cursor,w.timeout());
   if(x.kind()!=OhnClient.Kind.OK)return n;
   List<OhnClient.Delivery> all;
   try{all=ohn.deliveries(w.c(),x.body());cursor=OhnClient.nextCursor(w.c(),x.body());}
   catch(Violation v){db.scoped(a,()->{raise(a,"INBOUND",(UUID)w.c().get("id"),"-","unreadable_feedback",null);return 0;});return n;}
   for(var d:all)db.scoped(a,()->{store(a,w.c(),d);return 0;});
   n+=all.size();
   if(cursor==null)break;
  }
  return n;
 }
 /** Stores an incoming message once. The same id with other content opens an exception; the first one stays. */
 private void store(Actor a,Map<String,Object> c,OhnClient.Delivery d){
  var e=d.envelope();
  if(!readable(e)){raise(a,"INBOUND",UUID.nameUUIDFromBytes(d.ref().getBytes(java.nio.charset.StandardCharsets.UTF_8)),"-","invalid_envelope",null);return;}
  String sender=(String)e.get("source_system"),digest=sha256(canonical(e));UUID event=UUID.fromString((String)e.get("event_id"));
  db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,44))::text",a.facility()+sender+"|"+e.get("aggregate_type")+"|"+e.get("aggregate_ref"));
  var same=db.rows("SELECT * FROM "+S+"inbox_messages WHERE sender=? AND event_id=? FOR UPDATE",sender,event);
  if(!same.isEmpty()){
   var r=same.getFirst();
   if(!digest.equals(r.get("digest")))raise(a,"INBOUND",(UUID)r.get("id"),(String)r.get("dataset"),"event_digest_conflict",digest);
   else if("SENT".equals(r.get("ackState"))||!d.ref().equals(r.get("deliveryRef")))
    db.jdbc.update("UPDATE "+S+"inbox_messages SET delivery_ref=?,ack_state=CASE WHEN ack_state='SENT' THEN 'PENDING' ELSE ack_state END,next_ack_at=NULL,version=version+1 WHERE id=?",d.ref(),r.get("id"));
   return;
  }
  String why=problem(a,c,e);UUID id=UUID.randomUUID();
  Dataset set=DATASETS.get(e.get("event_type"));
  // OHN-24 acknowledgement means stored, so it follows at once. The specification path acknowledges the decision of the local owner.
  db.jdbc.update("INSERT INTO "+S+"inbox_messages(id,cell_id,facility_id,sender,event_id,digest,dataset,aggregate_type,aggregate_ref,source_version,delivery_ref,correlation_id,owner_module,envelope,state,failure_code,ack_state) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?::jsonb,?,?,?)",
   id,a.cell(),a.facility(),sender,event,digest,clip(e.get("event_type"),80),clip(e.get("aggregate_type"),80),e.get("aggregate_ref"),e.get("aggregate_version"),d.ref(),UUID.fromString((String)e.get("correlation_id")),
   set==null||set.outbound()?"-":set.owner(),canonical(e),why==null?"ROUTED":"QUARANTINED",why,why==null&&!ohn.canReconcile(c)?"PENDING":"NONE");
  db.audit(a,UUID.randomUUID(),"FEEDBACK",id,why==null?"ROUTED":"QUARANTINED",null,why==null?"ROUTED":"QUARANTINED",1,m("code",why));
  if(why!=null)raise(a,"INBOUND",id,clip(e.get("event_type"),80),why,null);
 }
 /** Tells OHN what was received or decided. Without an answer it is tried again later. */
 public void acknowledge(Actor a){
  record Work(Map<String,Object> c,List<Map<String,Object>> rows,Map<String,Long> set){}
  Work w=db.scoped(a,()->new Work(Governance.active(db),db.rows("SELECT * FROM "+S+"inbox_messages WHERE ack_state='PENDING' AND (next_ack_at IS NULL OR next_ack_at<=?) ORDER BY received_at LIMIT 100",in(0)),FacilitySettings.current(db)));
  if(w.c()==null)return;
  for(var r:w.rows()){
   @SuppressWarnings("unchecked") var env=(Map<String,Object>)r.get("envelope");
   String st=(String)r.get("state");
   Map<String,Object> receipt=new TreeMap<>();
   receipt.put("event_id",r.get("eventId").toString());receipt.put("source_namespace",r.get("sender"));receipt.put("digest",env.get("payload_digest"));receipt.put("receipt_id",r.get("id").toString());
   receipt.put("receiver",w.c().get("sourceSystemRef").toString());receipt.put("status","APPLIED".equals(st)?"applied":"REFUSED".equals(st)?"rejected":"received");receipt.put("applied_version","APPLIED".equals(st)?r.get("sourceVersion"):null);
   receipt.put("reason_code","REFUSED".equals(st)?"refused_by_owner":null);receipt.put("retryable",false);receipt.put("received_at",r.get("receivedAt"));receipt.put("applied_at","APPLIED".equals(st)?r.get("decidedAt"):null);
   receipt.put("correlation_id",r.get("correlationId").toString());
   var x=ohn.acknowledge(a.facility(),w.c(),(String)r.get("deliveryRef"),receipt,w.set().get("request_timeout_ms"));
   boolean ok=x.kind()==OhnClient.Kind.OK;int tries=(int)n(r,"ackAttempts")+1;
   db.scoped(a,()->db.jdbc.update("UPDATE "+S+"inbox_messages SET ack_state=?,ack_attempts=?,next_ack_at=?,version=version+1 WHERE id=? AND version=?",ok?"SENT":"PENDING",tries,
    ok?null:in(backoffSeconds(tries,w.set().get("retry_base_seconds"),w.set().get("retry_max_seconds"),ThreadLocalRandom.current().nextDouble())),r.get("id"),r.get("version")));
   if(!ok&&x.status()==0)return;
  }
 }
 private static final String INBOX="SELECT id,sender,event_id,digest,dataset,aggregate_type,source_version,correlation_id,owner_module,state,failure_code,owner_record_ref,reason,ack_state,received_at,decided_at,decided_by,version FROM "+S+"inbox_messages ";
 public Map<String,Object> inbox(Actor a,String state,int page,int size){return inbox(a,state,null,page,size);}
 /** Feedback by state and message type (for example coverage.eligibility.decided.v1). An unknown or outbound type is refused, never guessed. */
 public Map<String,Object> inbox(Actor a,String state,String dataset,int page,int size){
  a.require(Perm.INBOX_READ);
  if(page<0||page>10000||size<1||size>100)throw new Violation("invalid_field",List.of("page"));
  if(dataset!=null&&dataset(dataset).outbound())throw new Violation("unknown_dataset");
  String where="WHERE (?::text IS NULL OR state=?) AND (?::text IS NULL OR dataset=?) ";
  return db.scoped(a,()->db.pageOf(db.rows(INBOX+where+"ORDER BY received_at DESC LIMIT ? OFFSET ?",state,state,dataset,dataset,size,(long)page*size),page,size,
   db.jdbc.queryForObject("SELECT count(*) FROM "+S+"inbox_messages "+where,Long.class,state,state,dataset,dataset)));
 }
 /** The payload is returned only to a holder of the permission of its data class. */
 public Map<String,Object> feedback(Actor a,UUID id){
  a.require(Perm.INBOX_READ);
  return db.scoped(a,()->{
   var r=db.one(INBOX+"WHERE id=?",id);Dataset d=DATASETS.get(r.get("dataset"));
   boolean may=d!=null&&d.inboxPermission()!=null&&a.has(d.inboxPermission());
   r.put("canDecide",may&&"ROUTED".equals(r.get("state")));
   if(may)r.put("payload",((Map<?,?>)db.one("SELECT envelope FROM "+S+"inbox_messages WHERE id=?",id).get("envelope")).get("payload"));
   return r;
  });
 }
 /** Whether the connection's profile returns the local owner's decision to OHN (the specification path) or only that the message is stored (OHN-24). */
 boolean ohnCanReconcile(Map<String,Object> c){return ohn.canReconcile(c);}
 public record FeedbackDecision(Long expectedVersion,String decision,String ownerRecordRef,String reason){}
 /** Records what the local owner did. The owner module holds the record; this service writes no chart, claim, ledger or policy pack. */
 public Reply decideFeedback(Actor a,UUID cmd,UUID id,FeedbackDecision q){
  oneOf(q.decision(),"decision","APPLIED","REFUSED");String why=reason(q.reason());
  if("APPLIED".equals(q.decision()))code(q.ownerRecordRef(),"ownerRecordRef");
  return db.command(a,cmd,"FEEDBACK|"+id,q,()->{
   var r=db.one("SELECT * FROM "+S+"inbox_messages WHERE id=? FOR UPDATE",id);Dataset d=DATASETS.get(r.get("dataset"));
   if(d==null||d.inboxPermission()==null)throw new Violation("permission_denied");
   a.require(d.inboxPermission());
   if(q.expectedVersion()==null||q.expectedVersion()!=n(r,"version"))throw new Violation("stale_version");
   if(!"ROUTED".equals(r.get("state")))throw new Violation("invalid_transition");
   var c=Governance.active(db);
   db.jdbc.update("UPDATE "+S+"inbox_messages SET state=?,decided_by=?,owner_record_ref=?,reason=?,decided_at=clock_timestamp(),ack_state=CASE WHEN ? THEN 'PENDING' ELSE ack_state END,version=version+1 WHERE id=?",
    q.decision(),a.id(),"APPLIED".equals(q.decision())?q.ownerRecordRef():null,why,c==null||ohn.canReconcile(c),id);
   db.audit(a,cmd,"FEEDBACK",id,q.decision(),"ROUTED",q.decision(),n(r,"version")+1,m("owner",r.get("ownerModule")));
   return new Reply(200,db.one(INBOX+"WHERE id=?",id));
  });
 }

 // ================================================================== reconciliation
 public record RunRequest(String dataset,Instant periodStart,Instant periodEnd){}
 public Map<String,Object> runs(Actor a,String dataset){
  a.require(Perm.RECONCILIATION_READ);
  return db.scoped(a,()->m("items",db.rows("SELECT * FROM "+S+"reconciliation_runs WHERE (?::text IS NULL OR dataset=?) ORDER BY created_at DESC LIMIT 200",dataset,dataset)));
 }
 /** Compares what was sent in a period with what OHN has. The call to OHN is made outside the transaction. A repeated command does not compare again. */
 public Reply reconcile(Actor a,UUID cmd,RunRequest q){
  a.require(Perm.RECONCILIATION_COMMAND);
  outbound(q.dataset());
  if(!need(q.periodEnd(),"periodEnd").isAfter(need(q.periodStart(),"periodStart"))||q.periodEnd().isAfter(db.clock.instant()))throw new Violation("invalid_field",List.of("periodEnd"));
  boolean[] created={false};
  Reply r=db.command(a,cmd,"RECONCILE",q,()->{created[0]=true;return new Reply(202,db.one("SELECT * FROM "+S+"reconciliation_runs WHERE id=?",open(a,cmd,q,false)));});
  if(!created[0])return r;
  UUID id=UUID.fromString(String.valueOf(((Map<?,?>)r.body()).get("id")));
  compare(a,id);
  return new Reply(200,db.scoped(a,()->db.one("SELECT * FROM "+S+"reconciliation_runs WHERE id=?",id)));
 }
 private static final String PERIOD=" FROM "+S+"outbox_messages WHERE dataset=? AND recorded_at>=? AND recorded_at<? ";
 /** Starts a comparison and notes the local count at this moment. */
 private UUID open(Actor a,UUID cmd,RunRequest q,boolean automatic){
  Timestamp s=Timestamp.from(q.periodStart()),e=Timestamp.from(q.periodEnd());
  var t=db.one("SELECT count(*)::int AS n,coalesce(max(seq),0) AS top"+PERIOD,q.dataset(),s,e);
  if(n(t,"n")>RUN_LIMIT)throw new Violation("period_too_large");
  UUID id=UUID.randomUUID();
  db.jdbc.update("INSERT INTO "+S+"reconciliation_runs(id,cell_id,facility_id,dataset,period_start,period_end,automatic,status,local_count,local_watermark,created_by) VALUES(?,?,?,?,?,?,?,'PENDING',?,?,?)",
   id,a.cell(),a.facility(),q.dataset(),s,e,automatic,t.get("n"),"seq:"+t.get("top"),a.id());
  db.audit(a,cmd,"RECONCILIATION",id,"STARTED",null,"PENDING",1,m("dataset",q.dataset(),"count",t.get("n")));
  return id;
 }
 private static Map<String,Object> miss(Object event,String why){return m("eventId",String.valueOf(event),"code",why);}
 /** Compares the period with OHN. Unequal counts, ids, digests or versions, or a message that never left, prevent the final state. */
 private void compare(Actor a,UUID run){
  record Work(Map<String,Object> c,Map<String,Object> run,List<Map<String,Object>> rows,long timeout,String hold){}
  Work w=db.scoped(a,()->{
   var r=db.one("SELECT * FROM "+S+"reconciliation_runs WHERE id=?",run);var c=Governance.active(db);String ds=(String)r.get("dataset");
   Timestamp s=Timestamp.from(Instant.parse((String)r.get("periodStart"))),e=Timestamp.from(Instant.parse((String)r.get("periodEnd")));
   var rows=db.rows("SELECT *,(state='quarantined' AND NOT EXISTS(SELECT 1 FROM "+S+"exchange_exceptions x WHERE x.message_ref=event_id AND x.status<>'RESOLVED')) AS closed"+PERIOD+"ORDER BY seq",ds,s,e);
   var p=policy(ds);
   for(var m:rows)m.put("hold",gate(a,c,p,ds,(Boolean)m.get("synthetic"),(UUID)m.get("consentSubjectRef")));
   return new Work(c,r,rows,FacilitySettings.current(db).get("request_timeout_ms"),gate(a,c,p,ds,null,null));
  });
  List<Map<String,Object>> bad=new ArrayList<>(),sent=new ArrayList<>();int closed=0;
  for(var r:w.rows())switch((String)r.get("state")){
   case "received","applied","reconciled"->sent.add(r);
   case "rejected"->closed++;
   default->{if(Boolean.TRUE.equals(r.get("closed")))closed++;else bad.add(miss(r.get("eventId"),"not_delivered"));}
  }
  if(w.hold()!=null){done(a,w.run(),"UNAVAILABLE",null,null,List.of(),w.hold(),List.of());return;}
  if(!ohn.canReconcile(w.c())){
   // OHN-24 offers no comparison. Offering the same event again proves storage: duplicate means present, 201 means it was lost and is now restored.
   int present=0;boolean blocked=false;
   for(var r:sent){
    if(r.get("hold")!=null){blocked=true;continue;}   // consent or policy changed since the first send: nothing is offered again
    if(frozen(w.c(),(String)r.get("wire"))==null){bad.add(miss(r.get("eventId"),"profile_changed"));continue;}
    var x=ohn.publish(a.facility(),w.c(),(String)r.get("wire"),w.timeout());
    if(x.kind()!=OhnClient.Kind.OK){done(a,w.run(),"UNAVAILABLE",present,null,bad,x.code(),List.of());return;}
    if(Boolean.TRUE.equals(x.body().get("duplicate")))present++;else bad.add(miss(r.get("eventId"),"receiver_had_lost_event"));
   }
   done(a,w.run(),bad.isEmpty()?"STORED_ONLY":"MISMATCH",present,null,bad,!bad.isEmpty()?null:blocked?"policy_blocked_recheck":"business_result_not_offered",List.of());
   return;
  }
  Map<String,Map<String,Object>> mine=new LinkedHashMap<>();List<Map<String,Object>> items=new ArrayList<>();
  for(var r:sent){
   var e=frozen(w.c(),(String)r.get("wire"));
   if(e==null){bad.add(miss(r.get("eventId"),"profile_changed"));continue;}
   var i=m("event_id",r.get("eventId").toString(),"digest",e.get("payload_digest"),"version",r.get("aggregateVersion"));items.add(i);mine.put(r.get("eventId").toString(),i);
  }
  var x=ohn.reconcile(a.facility(),w.c(),m("dataset",w.run().get("dataset"),"period_start",w.run().get("periodStart"),"period_end",w.run().get("periodEnd"),"local_watermark",w.run().get("localWatermark"),"items",items),w.timeout());
  if(x.kind()!=OhnClient.Kind.OK||!(x.body().get("items") instanceof List<?> theirs)||!(x.body().get("watermark") instanceof String mark)||mark.isBlank()){done(a,w.run(),"UNAVAILABLE",null,null,bad,x.kind()==OhnClient.Kind.OK?"unreadable_response":x.code(),List.of());return;}
  Set<String> seen=new HashSet<>();
  for(Object o:theirs){
   Map<?,?> t=o instanceof Map<?,?> q?q:Map.of();String id=String.valueOf(t.get("event_id"));var i=mine.get(id);
   if(!seen.add(id))bad.add(miss(id,"duplicate_at_receiver"));
   else if(i==null)bad.add(miss(id,"unknown_locally"));
   else if(!i.get("digest").equals(t.get("digest")))bad.add(miss(id,"digest_differs"));
   else if(!i.get("version").equals(t.get("applied_version")))bad.add(miss(id,"not_applied"));
  }
  for(String id:mine.keySet())if(!seen.contains(id))bad.add(miss(id,"missing_at_receiver"));
  if(closed>0&&bad.isEmpty()){done(a,w.run(),"STORED_ONLY",seen.size(),mark,bad,"closed_exceptions_in_period",sent);return;}
  done(a,w.run(),bad.isEmpty()?"RECONCILED":"MISMATCH",seen.size(),mark,bad,null,bad.isEmpty()?sent:List.of());
 }
 /** Writes the result: an exception for every difference, and "reconciled" for every message OHN has shown to hold. */
 private void done(Actor a,Map<String,Object> run,String status,Integer count,String mark,List<Map<String,Object>> bad,String why,List<Map<String,Object>> proven){
  db.scoped(a,()->{
   UUID id=(UUID)run.get("id");
   db.jdbc.update("UPDATE "+S+"reconciliation_runs SET status=?,remote_count=?,remote_watermark=?,mismatches=?::jsonb,reason_code=?,finished_at=clock_timestamp(),version=version+1 WHERE id=?",status,count,clip(mark,200),db.encode(bad),why,id);
   db.audit(a,UUID.randomUUID(),"RECONCILIATION",id,status,"PENDING",status,n(run,"version")+1,m("mismatches",bad.size(),"code",why));
   for(var b:bad){try{raise(a,"OUTBOUND",UUID.fromString((String)b.get("eventId")),(String)run.get("dataset"),"reconciliation_"+b.get("code"),null);}catch(IllegalArgumentException x){raise(a,"OUTBOUND",id,(String)run.get("dataset"),"reconciliation_unreadable_id",null);}}
   for(var r:proven)if(!"reconciled".equals(r.get("state"))&&db.jdbc.update("UPDATE "+S+"outbox_messages SET state='reconciled',version=version+1 WHERE event_id=? AND state IN('received','applied')",r.get("eventId"))==1)
    receipt(a,r,"RECONCILIATION","reconciled",null,m("receiver_watermark",mark,"receipt_id",id.toString(),"applied_version",r.get("aggregateVersion")),(String)r.get("wireDigest"));
   return 0;
  });
 }
 /** One automatic run for each dataset with traffic. A window that did not close is compared again, so a gap cannot be skipped. */
 public void autoReconcile(Actor a){
  List<UUID> todo=db.scoped(a,()->{
   List<UUID> out=new ArrayList<>();
   if(Governance.active(db)==null)return out;
   var set=FacilitySettings.current(db);
   for(Dataset d:DATASETS.values()){
    if(!d.outbound())continue;
    db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,45))::text",a.facility()+d.code());
    if(db.jdbc.queryForObject("SELECT count(*) FROM "+S+"reconciliation_runs WHERE dataset=? AND automatic AND created_at>?",Integer.class,d.code(),in(-3600*set.get("reconcile_interval_hours")))>0)continue;
    var w=db.one("SELECT (SELECT max(period_end) FROM "+S+"reconciliation_runs WHERE dataset=? AND automatic AND status IN('RECONCILED','STORED_ONLY')) AS done,(SELECT min(recorded_at) FROM "+S+"outbox_messages WHERE dataset=?) AS first",d.code(),d.code());
    String start=w.get("done")!=null?(String)w.get("done"):(String)w.get("first");
    if(start==null)continue;
    Instant s=Instant.parse(start),e=db.clock.instant().minusSeconds(60*set.get("receipt_overdue_minutes"));
    var next=db.jdbc.queryForList("SELECT created_at"+PERIOD+"ORDER BY created_at OFFSET "+RUN_LIMIT+" LIMIT 1",java.time.OffsetDateTime.class,d.code(),Timestamp.from(s),Timestamp.from(e));
    if(!next.isEmpty())e=next.getFirst().toInstant();
    if(!e.isAfter(s)||db.jdbc.queryForObject("SELECT count(*)"+PERIOD,Integer.class,d.code(),Timestamp.from(s),Timestamp.from(e))==0)continue;
    out.add(open(a,UUID.randomUUID(),new RunRequest(d.code(),s,e),true));
   }
   return out;
  });
  todo.forEach(id->compare(a,id));
 }
}
