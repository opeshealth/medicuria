package org.medicuria.analytics;

import static org.medicuria.analytics.Db.m;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.analytics.Db.Reply;
import org.medicuria.analytics.domain.Domain;
import org.medicuria.analytics.domain.Domain.*;

/** M28-B01/B02: source registry (independently verified), idempotent ordered ingestion, quarantine, retry and projection rebuild. */
@Service
public class IngestService {
 private final Db db;
 public IngestService(Db db){this.db=db;}

 public record SourceRequest(String sourceKey,String name,String domain,String ownerRef,int contractVersion,List<String> requiredFields,int maxLatenessMinutes,int maxStalenessMinutes){}
 public record Decision(long expectedVersion,boolean approve,String note){}
 public record Transition(long expectedVersion){}
 public record EventIn(String sourceEventId,String entityKey,long sourceVersion,Instant occurredAt,Map<String,Object> payload){}
 public record IngestRequest(List<EventIn> events){}
 public record DiscardRequest(String reason){}
 /** source is null to ask again with the same contract. The key and the domain of a source never change. */
 public record Resubmission(long expectedVersion,String note,SourceRequest source){}
 /** expectedVersion 0 stands for the defaults, which have no row yet. */
 public record FeedSettingsRequest(long expectedVersion,int runIntervalSeconds,int overlapMinutes,int batchSize,int maxPages){}
 static final long CREDENTIAL_SECONDS=3600;
 private static final java.security.SecureRandom RANDOM=new java.security.SecureRandom();

 /** Locks a source and refuses a version that has moved on since the screen was opened. */
 private Map<String,Object> lockSource(UUID id,long expected){
  List<Map<String,Object>> r=db.rows("SELECT * FROM medicuria_analytics.sources WHERE id=? FOR UPDATE",id);
  if(r.isEmpty())throw new Violation("not_found");
  if(((Number)r.getFirst().get("version")).longValue()!=expected)throw new Violation("stale_version");
  return r.getFirst();
 }
 private Map<String,Object> source(UUID id){return db.one("SELECT * FROM medicuria_analytics.sources WHERE id=?",id);}

 private static void validate(SourceRequest r){
  if(r==null||!Domain.validKey(r.sourceKey())||r.name()==null||r.name().isBlank()||r.name().length()>160||r.ownerRef()==null||r.ownerRef().isBlank()||r.ownerRef().length()>120||
     r.contractVersion()<1||r.maxLatenessMinutes()<1||r.maxLatenessMinutes()>43200||r.maxStalenessMinutes()<1||r.maxStalenessMinutes()>43200||
     r.requiredFields()==null||r.requiredFields().isEmpty()||r.requiredFields().size()>40||r.requiredFields().stream().anyMatch(f->!Domain.validField(f)))throw new Violation("invalid_source");
  Perm.readFor(r.domain());
 }
 /** The whole contract goes into the audit record, so every approved version can be read back. */
 private static Map<String,Object> contract(SourceRequest r){
  return m("key",r.sourceKey(),"domain",r.domain(),"name",r.name().strip(),"ownerRef",r.ownerRef().strip(),"contractVersion",r.contractVersion(),"requiredFields",r.requiredFields(),
   "maxLatenessMinutes",r.maxLatenessMinutes(),"maxStalenessMinutes",r.maxStalenessMinutes());
 }

 /** Registers a data source. No data is taken from it before another person verifies it. */
 public Reply register(Actor a,UUID cmd,SourceRequest r){
  a.require(Perm.SOURCE_MANAGE);
  return db.command(a,cmd,"SOURCE_REGISTER",r,()->{
   validate(r);
   if(!db.rows("SELECT 1 FROM medicuria_analytics.sources WHERE source_key=?",r.sourceKey()).isEmpty())throw new Violation("duplicate_record");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_analytics.sources(id,cell_id,facility_id,source_key,name,domain,owner_ref,contract_version,required_fields,max_lateness_minutes,max_staleness_minutes,status,registered_by,version) "+
    "VALUES (?,?,?,?,?,?,?,?,?,?,?,'PENDING',?,1)",id,a.cell(),a.facility(),r.sourceKey(),r.name().strip(),r.domain(),r.ownerRef().strip(),r.contractVersion(),r.requiredFields().toArray(new String[0]),r.maxLatenessMinutes(),r.maxStalenessMinutes(),a.id());
   db.audit(a,cmd,"SOURCE",id,"REGISTER",null,"PENDING",1,contract(r));
   return new Reply(201,source(id));
  });
 }
 /** Another person verifies or refuses the source, or the same one where the hospital allows it. A refusal needs a reason. */
 public Reply verify(Actor a,UUID cmd,UUID id,Decision d){
  a.require(Perm.SOURCE_VERIFY);
  return db.command(a,cmd,"SOURCE_VERIFY|"+id,d,()->{
   Map<String,Object> s=lockSource(id,d.expectedVersion());
   if(!"PENDING".equals(s.get("status")))throw new Violation("invalid_transition");
   boolean alone=a.id().equals(s.get("registeredBy"));
   if(alone&&!FacilitySettings.onePersonAllowed(db,"source_needs_second_person"))throw new Violation("verifier_must_be_independent");
   if(!d.approve()&&(d.note()==null||d.note().isBlank()))throw new Violation("reason_required");
   String to=d.approve()?"VERIFIED":"SUSPENDED";
   db.jdbc.update("UPDATE medicuria_analytics.sources SET status=?,verified_by=?,verified_at=clock_timestamp(),version=version+1 WHERE id=?",to,a.id(),id);
   db.audit(a,cmd,"SOURCE",id,d.approve()?"VERIFY":"REJECT","PENDING",to,d.expectedVersion()+1,m());
   if(alone)db.auditAlone(a,cmd,"SOURCE",id,"PENDING",to,d.expectedVersion()+1);
   return new Reply(200,source(id));
  });
 }
 /** Stops taking data from a source, with a reason. The facts already received stay. */
 public Reply suspend(Actor a,UUID cmd,UUID id,Decision d){
  a.require(Perm.SOURCE_MANAGE);
  return db.command(a,cmd,"SOURCE_SUSPEND|"+id,d,()->{
   Map<String,Object> s=lockSource(id,d.expectedVersion());
   if(!"VERIFIED".equals(s.get("status")))throw new Violation("invalid_transition");
   if(d.note()==null||d.note().isBlank())throw new Violation("reason_required");
   db.jdbc.update("UPDATE medicuria_analytics.sources SET status='SUSPENDED',version=version+1 WHERE id=?",id);
   db.audit(a,cmd,"SOURCE",id,"SUSPEND","VERIFIED","SUSPENDED",d.expectedVersion()+1,m("note",d.note()));
   return new Reply(200,source(id));
  });
 }
 /** Puts a suspended or rejected source back to PENDING. The person who asks becomes the maker, so it is approved again under the rule of the hospital. */
 public Reply resubmit(Actor a,UUID cmd,UUID id,Resubmission r){
  a.require(Perm.SOURCE_MANAGE);
  return db.command(a,cmd,"SOURCE_RESUBMIT|"+id,r,()->{
   Map<String,Object> s=lockSource(id,r.expectedVersion());
   if(!"SUSPENDED".equals(s.get("status")))throw new Violation("invalid_transition");
   if(r.note()==null||r.note().isBlank()||r.note().length()>300)throw new Violation("reason_required");
   @SuppressWarnings("unchecked") List<String> fields=(List<String>)s.get("requiredFields");
   SourceRequest n=r.source()!=null?r.source():new SourceRequest((String)s.get("sourceKey"),(String)s.get("name"),(String)s.get("domain"),(String)s.get("ownerRef"),
    ((Number)s.get("contractVersion")).intValue(),fields,((Number)s.get("maxLatenessMinutes")).intValue(),((Number)s.get("maxStalenessMinutes")).intValue());
   validate(n);
   if(!n.sourceKey().equals(s.get("sourceKey"))||!n.domain().equals(s.get("domain"))||n.contractVersion()<((Number)s.get("contractVersion")).intValue())throw new Violation("invalid_source");
   db.jdbc.update("UPDATE medicuria_analytics.sources SET status='PENDING',registered_by=?,verified_by=NULL,verified_at=NULL,name=?,owner_ref=?,contract_version=?,required_fields=?,max_lateness_minutes=?,max_staleness_minutes=?,version=version+1 WHERE id=?",
    a.id(),n.name().strip(),n.ownerRef().strip(),n.contractVersion(),n.requiredFields().toArray(new String[0]),n.maxLatenessMinutes(),n.maxStalenessMinutes(),id);
   Map<String,Object> details=contract(n);details.put("note",r.note().strip());
   db.audit(a,cmd,"SOURCE",id,"RESUBMIT","SUSPENDED","PENDING",r.expectedVersion()+1,details);
   return new Reply(200,source(id));
  });
 }
 /** The sources. The last fact and the end of the credential are shown only to those who manage or verify sources. */
 public List<Map<String,Object>> sources(Actor a){
  a.require(Perm.REPORT_READ);
  boolean steward=a.has(Perm.SOURCE_MANAGE)||a.has(Perm.SOURCE_VERIFY);
  return db.scoped(a,()->db.rows("SELECT id,source_key,name,domain,owner_ref,contract_version,required_fields,max_lateness_minutes,max_staleness_minutes,status,registered_by,verified_by,version"+
   (steward?",(SELECT max(f.occurred_at) FROM medicuria_analytics.facts f WHERE f.source_id=s.id) AS watermark,"+
    "(SELECT max(c.expires_at) FROM medicuria_analytics.source_credentials c WHERE c.source_id=s.id AND c.revoked_at IS NULL) AS credential_expires_at":"")+
   " FROM medicuria_analytics.sources s ORDER BY source_key"));
 }

 // ---------------------------------------------------------------- feed workers
 /** What the feed worker reads before every pass. Approval and suspension take effect without a configuration file or a restart. */
 public Map<String,Object> feedSources(Actor a){
  a.require(Perm.INGEST);
  return db.scoped(a,()->m("sources",db.rows("SELECT id,source_key,status,version FROM medicuria_analytics.sources ORDER BY source_key"),"settings",settings()));
 }
 /** The rhythm of the feed; the defaults while the hospital has set none. */
 private Map<String,Object> settings(){
  List<Map<String,Object>> r=db.rows("SELECT run_interval_seconds,overlap_minutes,batch_size,max_pages,version,updated_by,updated_at FROM medicuria_analytics.feed_settings");
  return r.isEmpty()?m("runIntervalSeconds",30,"overlapMinutes",5,"batchSize",200,"maxPages",100,"version",0L,"updatedBy",null,"updatedAt",null):r.getFirst();
 }
 public Map<String,Object> feedSettings(Actor a){
  a.require(Perm.REPORT_READ);
  return db.scoped(a,this::settings);
 }
 /** The worker reads the new values before its next pass. */
 public Reply saveFeedSettings(Actor a,UUID cmd,FeedSettingsRequest r){
  a.require(Perm.SOURCE_MANAGE);
  return db.command(a,cmd,"FEED_SETTINGS",r,()->{
   if(r.runIntervalSeconds()<10||r.runIntervalSeconds()>3600||r.overlapMinutes()<1||r.overlapMinutes()>1440||r.batchSize()<1||r.batchSize()>500||r.maxPages()<1||r.maxPages()>1000)throw new Violation("invalid_feed_settings");
   int changed=r.expectedVersion()==0
    ?db.jdbc.update("INSERT INTO medicuria_analytics.feed_settings(cell_id,facility_id,run_interval_seconds,overlap_minutes,batch_size,max_pages,version,updated_by) VALUES (?,?,?,?,?,?,1,?) ON CONFLICT DO NOTHING",
     a.cell(),a.facility(),r.runIntervalSeconds(),r.overlapMinutes(),r.batchSize(),r.maxPages(),a.id())
    :db.jdbc.update("UPDATE medicuria_analytics.feed_settings SET run_interval_seconds=?,overlap_minutes=?,batch_size=?,max_pages=?,version=version+1,updated_by=?,updated_at=clock_timestamp() WHERE version=?",
     r.runIntervalSeconds(),r.overlapMinutes(),r.batchSize(),r.maxPages(),a.id(),r.expectedVersion());
   if(changed!=1)throw new Violation("stale_version");
   db.audit(a,cmd,"FEED_SETTINGS",a.facility(),"CHANGE","ACTIVE","ACTIVE",r.expectedVersion()+1,
    m("runIntervalSeconds",r.runIntervalSeconds(),"overlapMinutes",r.overlapMinutes(),"batchSize",r.batchSize(),"maxPages",r.maxPages()));
   return new Reply(200,settings());
  });
 }
 /** The secret leaves in this one answer. The stored reply holds no secret, so a repeated key is refused instead of replayed. */
 public Reply issueCredential(Actor a,UUID cmd,UUID id){
  a.require(Perm.INGEST);
  byte[] raw=new byte[32];RANDOM.nextBytes(raw);
  String secret=Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
  boolean[] issued=new boolean[1];
  Reply stored=db.command(a,cmd,"SOURCE_CREDENTIAL|"+id,m("id",id.toString()),()->{
   List<Map<String,Object>> s=db.rows("SELECT status,version FROM medicuria_analytics.sources WHERE id=? FOR NO KEY UPDATE",id);
   if(s.isEmpty())throw new Violation("not_found");
   if(!"VERIFIED".equals(s.getFirst().get("status")))throw new Violation("source_not_verified");
   UUID credential=UUID.randomUUID();
   Instant now=db.clock.instant(),until=now.plusSeconds(CREDENTIAL_SECONDS);
   db.jdbc.update("INSERT INTO medicuria_analytics.source_credentials(id,cell_id,facility_id,source_id,secret_hash,issued_to,issued_at,expires_at) VALUES (?,?,?,?,?,?,?,?)",
    credential,a.cell(),a.facility(),id,Domain.sha256(secret),a.id(),Timestamp.from(now),Timestamp.from(until));
   db.audit(a,cmd,"SOURCE",id,"CREDENTIAL_ISSUE","VERIFIED","VERIFIED",((Number)s.getFirst().get("version")).longValue(),m("credentialId",credential.toString(),"expiresAt",until.toString()));
   issued[0]=true;
   return new Reply(201,m("credentialId",credential.toString(),"expiresAt",until.toString()));
  });
  if(!issued[0])throw new Violation("credential_already_issued");
  Map<String,Object> body=new LinkedHashMap<>();
  ((Map<?,?>)stored.body()).forEach((k,v)->body.put((String)k,v));body.put("credential",secret);
  return new Reply(201,body);
 }
 /** The credential must belong to this source and this caller, be in time and not revoked. Only its hash is stored. */
 private void requireCredential(Actor a,UUID sourceId,String credential){
  if(credential==null||credential.length()>100||!Boolean.TRUE.equals(db.jdbc.queryForObject(
    "SELECT EXISTS(SELECT 1 FROM medicuria_analytics.source_credentials WHERE source_id=? AND secret_hash=? AND issued_to=? AND revoked_at IS NULL AND expires_at>?)",
    Boolean.class,sourceId,Domain.sha256(credential),a.id(),Timestamp.from(db.clock.instant()))))throw new Violation("feed_credential_denied");
 }

 // ---------------------------------------------------------------- ingestion
 private static String hash(Map<String,Object> payload,Db db){
  return Domain.sha256(db.encode(new TreeMap<>(payload)));
 }
 /** Applies one validated event under the entity's ordering rules. Returns APPLIED, SUPERSEDED or QUARANTINED. */
 private String apply(UUID sourceId,Actor a,UUID eventId,String entity,long version,Instant occurred,Map<String,Object> payload){
  List<Map<String,Object>> cur=db.rows("SELECT source_version,event_id FROM medicuria_analytics.facts WHERE source_id=? AND entity_key=? FOR UPDATE",sourceId,entity);
  if(cur.isEmpty()){
   db.jdbc.update("INSERT INTO medicuria_analytics.facts(cell_id,facility_id,source_id,entity_key,source_version,occurred_at,data,event_id) VALUES (?,?,?,?,?,?,?::jsonb,?)",
    a.cell(),a.facility(),sourceId,entity,version,Timestamp.from(occurred),db.encode(payload),eventId);
   return "APPLIED";
  }
  long have=((Number)cur.getFirst().get("sourceVersion")).longValue();
  if(version>have){
   db.jdbc.update("UPDATE medicuria_analytics.ingest_events SET status='SUPERSEDED' WHERE id=? AND status='APPLIED'",cur.getFirst().get("eventId"));
   db.jdbc.update("UPDATE medicuria_analytics.facts SET source_version=?,occurred_at=?,data=?::jsonb,event_id=? WHERE source_id=? AND entity_key=?",
    version,Timestamp.from(occurred),db.encode(payload),eventId,sourceId,entity);
   return "APPLIED";
  }
  if(version==have){
   boolean same=Boolean.TRUE.equals(db.jdbc.queryForObject(
    "SELECT occurred_at=? AND payload=?::jsonb FROM medicuria_analytics.ingest_events WHERE id=?",
    Boolean.class,Timestamp.from(occurred),db.encode(payload),cur.getFirst().get("eventId")));
   return same?"SUPERSEDED":"CONFLICT";
  }
  return "SUPERSEDED";                                                  // older than the current state: kept as evidence, not applied
 }

 /**
  * Takes at most 500 events from a verified source. A repeated event changes nothing, an older version does not replace a newer one, and an event
  * that breaks the contract is kept in quarantine.
  */
 public Reply ingest(Actor a,UUID cmd,UUID sourceId,String credential,IngestRequest r){
  a.require(Perm.INGEST);
  return db.command(a,cmd,"INGEST|"+sourceId,r,()->{
   if(r==null||r.events()==null||r.events().isEmpty()||r.events().size()>500)throw new Violation("invalid_batch");
   List<Map<String,Object>> sr=db.rows("SELECT * FROM medicuria_analytics.sources WHERE id=? FOR NO KEY UPDATE",sourceId);
   if(sr.isEmpty())throw new Violation("not_found");
   Map<String,Object> src=sr.getFirst();
   if(!"VERIFIED".equals(src.get("status")))throw new Violation("source_not_verified");
   requireCredential(a,sourceId,credential);
   @SuppressWarnings("unchecked") List<String> required=(List<String>)src.get("requiredFields");
   long late=((Number)src.get("maxLatenessMinutes")).longValue();
   Instant now=db.clock.instant();
   int applied=0,superseded=0,quarantined=0,duplicates=0,conflicts=0,lateCount=0;
   List<Map<String,Object>> quarantineList=new ArrayList<>();
   for(EventIn e:r.events()){
    if(e==null||e.sourceEventId()==null||e.sourceEventId().isBlank()||e.sourceEventId().length()>120||e.entityKey()==null||e.entityKey().isBlank()||e.entityKey().length()>120||e.sourceVersion()<1||e.payload()==null)
     throw new Violation("invalid_batch",List.of("MALFORMED_EVENT"));
    String h=hash(e.payload(),db);
    Timestamp occurred=e.occurredAt()==null?null:Timestamp.from(e.occurredAt());
    List<Map<String,Object>> ex=db.rows("""
     SELECT entity_key=? AND source_version=? AND payload=?::jsonb
      AND (CASE WHEN 'MISSING_OCCURRED_AT'=ANY(problems) THEN NULL ELSE occurred_at END)
       IS NOT DISTINCT FROM ?::timestamptz AS same_event
     FROM medicuria_analytics.ingest_events WHERE source_id=? AND source_event_id=?
     """,e.entityKey(),e.sourceVersion(),db.encode(e.payload()),occurred,sourceId,e.sourceEventId());
    if(!ex.isEmpty()){
     if(Boolean.TRUE.equals(ex.getFirst().get("sameEvent")))duplicates++;
     else{conflicts++;quarantineList.add(m("sourceEventId",e.sourceEventId(),"problems",List.of("SAME_ID_DIFFERENT_CONTENT")));}
     continue;
    }
    List<String> problems=Domain.validateEvent(required,e.payload(),e.occurredAt(),now,late);
    UUID id=UUID.randomUUID();
    boolean isLate=e.occurredAt()!=null&&Domain.isLate(e.occurredAt(),now,late);
    if(isLate)lateCount++;
    String outcome=problems.isEmpty()?apply(sourceId,a,id,e.entityKey(),e.sourceVersion(),e.occurredAt(),e.payload()):"QUARANTINED";
    if(outcome.equals("CONFLICT")){outcome="QUARANTINED";problems=List.of("VERSION_CONFLICT");}
    db.jdbc.update("INSERT INTO medicuria_analytics.ingest_events(id,cell_id,facility_id,source_id,source_event_id,entity_key,source_version,occurred_at,payload,payload_hash,status,late,problems) VALUES (?,?,?,?,?,?,?,?,?::jsonb,?,?,?,?)",
     id,a.cell(),a.facility(),sourceId,e.sourceEventId(),e.entityKey(),e.sourceVersion(),Timestamp.from(e.occurredAt()==null?now:e.occurredAt()),db.encode(e.payload()),h,outcome,isLate,problems.toArray(new String[0]));
    switch(outcome){case "APPLIED"->applied++;case "SUPERSEDED"->superseded++;default->{quarantined++;quarantineList.add(m("sourceEventId",e.sourceEventId(),"problems",problems));}}
   }
   db.audit(a,cmd,"INGEST",sourceId,"BATCH","VERIFIED","VERIFIED",((Number)src.get("version")).longValue(),m("applied",applied,"superseded",superseded,"quarantined",quarantined,"duplicates",duplicates,"conflicts",conflicts,"late",lateCount));
   return new Reply(200,m("applied",applied,"superseded",superseded,"quarantined",quarantined,"duplicates",duplicates,"conflicts",conflicts,"late",lateCount,"quarantine",quarantineList.stream().limit(50).toList()));
  });
 }
 /** The events in quarantine, oldest first. */
 public Map<String,Object> quarantine(Actor a,int page,int size){
  a.require(Perm.QUARANTINE_MANAGE);
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  return db.scoped(a,()->{
   long total=db.jdbc.queryForObject("SELECT count(*) FROM medicuria_analytics.ingest_events WHERE status='QUARANTINED'",Long.class);
   return db.pageOf(db.rows("SELECT e.id,s.source_key,e.source_event_id,e.entity_key,e.source_version,e.occurred_at,e.received_at,e.problems,e.retry_count FROM medicuria_analytics.ingest_events e JOIN medicuria_analytics.sources s ON s.id=e.source_id "+
    "WHERE e.status='QUARANTINED' ORDER BY e.received_at,e.id LIMIT ? OFFSET ?",size,(long)page*size),page,size,total);
  });
 }
 /** Re-validates against the CURRENT contract; success applies the event, failure keeps it quarantined with the new reasons. */
 public Reply retry(Actor a,UUID cmd,UUID eventId){
  a.require(Perm.QUARANTINE_MANAGE);
  return db.command(a,cmd,"RETRY|"+eventId,m("id",eventId.toString()),()->{
   List<Map<String,Object>> er=db.rows("SELECT * FROM medicuria_analytics.ingest_events WHERE id=? FOR UPDATE",eventId);
   if(er.isEmpty())throw new Violation("not_found");
   Map<String,Object> e=er.getFirst();
   if(!"QUARANTINED".equals(e.get("status")))throw new Violation("invalid_transition");
   if(((Number)e.get("retryCount")).intValue()>=20)throw new Violation("retry_limit");
   Map<String,Object> src=db.one("SELECT * FROM medicuria_analytics.sources WHERE id=? FOR NO KEY UPDATE",e.get("sourceId"));
   if(!"VERIFIED".equals(src.get("status")))throw new Violation("source_not_verified");
   @SuppressWarnings("unchecked") List<String> required=(List<String>)src.get("requiredFields");
   @SuppressWarnings("unchecked") Map<String,Object> payload=(Map<String,Object>)e.get("payload");
   Instant occ=((List<?>)e.get("problems")).contains("MISSING_OCCURRED_AT")?null:Instant.parse((String)e.get("occurredAt"));
   List<String> problems=Domain.validateEvent(required,payload,occ,db.clock.instant(),((Number)src.get("maxLatenessMinutes")).longValue());
   int tries=((Number)e.get("retryCount")).intValue()+1;
   if(!problems.isEmpty()){
    db.jdbc.update("UPDATE medicuria_analytics.ingest_events SET problems=?,retry_count=? WHERE id=?",problems.toArray(new String[0]),tries,eventId);
    db.audit(a,cmd,"EVENT",eventId,"RETRY_FAILED","QUARANTINED","QUARANTINED",tries,m("problems",problems.size()));
    return new Reply(409,m("error","still_invalid","details",problems));
   }
   String outcome=apply((UUID)e.get("sourceId"),a,eventId,(String)e.get("entityKey"),((Number)e.get("sourceVersion")).longValue(),occ,payload);
   if(outcome.equals("CONFLICT")){
    db.jdbc.update("UPDATE medicuria_analytics.ingest_events SET problems=?,retry_count=? WHERE id=?",new String[]{"VERSION_CONFLICT"},tries,eventId);
    return new Reply(409,m("error","still_invalid","details",List.of("VERSION_CONFLICT")));
   }
   db.jdbc.update("UPDATE medicuria_analytics.ingest_events SET status=?,problems='{}',retry_count=? WHERE id=?",outcome,tries,eventId);
   db.audit(a,cmd,"EVENT",eventId,"RETRY_APPLIED","QUARANTINED",outcome,tries,m());
   return new Reply(200,m("status",outcome));
  });
 }
 /** Gives up an event in quarantine, with a reason. The event stays recorded as DISCARDED. */
 public Reply discard(Actor a,UUID cmd,UUID eventId,DiscardRequest d){
  a.require(Perm.QUARANTINE_MANAGE);
  return db.command(a,cmd,"DISCARD|"+eventId,d,()->{
   if(d==null||d.reason()==null||d.reason().isBlank()||d.reason().length()>300)throw new Violation("reason_required");
   List<Map<String,Object>> er=db.rows("SELECT status FROM medicuria_analytics.ingest_events WHERE id=? FOR UPDATE",eventId);
   if(er.isEmpty())throw new Violation("not_found");
   if(!"QUARANTINED".equals(er.getFirst().get("status")))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE medicuria_analytics.ingest_events SET status='DISCARDED' WHERE id=?",eventId);
   db.audit(a,cmd,"EVENT",eventId,"DISCARD","QUARANTINED","DISCARDED",1,m("reason",d.reason().strip()));
   return new Reply(200,m("status","DISCARDED"));
  });
 }

 /** Deterministic rebuild of the facts projection from stored events; the returned digest proves identical replay. */
 public Reply rebuild(Actor a,UUID cmd,UUID sourceId,Transition t){
  a.require(Perm.REBUILD);
  return db.command(a,cmd,"REBUILD|"+sourceId,t,()->{
   Map<String,Object> src=lockSource(sourceId,t.expectedVersion());
   String before=digest(sourceId);
   db.jdbc.update("DELETE FROM medicuria_analytics.facts WHERE source_id=?",sourceId);
   db.jdbc.update("INSERT INTO medicuria_analytics.facts(cell_id,facility_id,source_id,entity_key,source_version,occurred_at,data,event_id) "+
    "SELECT DISTINCT ON (entity_key) cell_id,facility_id,source_id,entity_key,source_version,occurred_at,payload,id FROM medicuria_analytics.ingest_events "+
    "WHERE source_id=? AND status IN ('APPLIED','SUPERSEDED') ORDER BY entity_key,source_version DESC,received_at DESC,id",sourceId);
   String after=digest(sourceId);
   long n=db.jdbc.queryForObject("SELECT count(*) FROM medicuria_analytics.facts WHERE source_id=?",Long.class,sourceId);
   db.audit(a,cmd,"SOURCE",sourceId,"REBUILD",(String)src.get("status"),(String)src.get("status"),t.expectedVersion(),m("facts",n,"identical",before.equals(after)));
   return new Reply(200,m("facts",n,"digestBefore",before,"digestAfter",after,"identical",before.equals(after)));
  });
 }
 /** A fingerprint of every fact of a source in a fixed order, to compare two states of it. */
 String digest(UUID sourceId){
  StringBuilder b=new StringBuilder();
  for(Map<String,Object> f:db.rows("SELECT entity_key,source_version,occurred_at,data FROM medicuria_analytics.facts WHERE source_id=? ORDER BY entity_key",sourceId))
   b.append(f.get("entityKey")).append('|').append(f.get("sourceVersion")).append('|').append(f.get("occurredAt")).append('|').append(new TreeMap<>((Map<String,Object>)f.get("data"))).append('\n');
  return Domain.sha256(b.toString());
 }

 /** Per-source freshness; a source with no facts or an old watermark is STALE and must be shown as such. */
 public List<Map<String,Object>> freshness(Actor a){
  a.require(Perm.REPORT_READ);
  return freshness(a,null);
 }

 /** How up to date each source is, for the areas the caller may read. A source without facts counts as stale. */
 List<Map<String,Object>> freshness(Actor a,String domain){
  if(domain!=null)a.require(Perm.readFor(domain));
  return db.scoped(a,()->{
   Instant now=db.clock.instant();
   List<Map<String,Object>> out=new ArrayList<>();
   for(Map<String,Object> s:db.rows("SELECT id,source_key,name,domain,status,max_staleness_minutes FROM medicuria_analytics.sources ORDER BY source_key")){
    String sourceDomain=(String)s.get("domain");
    if((domain!=null&&!domain.equals(sourceDomain))||!a.has(Perm.readFor(sourceDomain)))continue;
    boolean canInspect=a.has(Perm.QUARANTINE_MANAGE);
    Map<String,Object> agg=db.one("SELECT max(occurred_at) AS wm,count(*) AS n FROM medicuria_analytics.facts WHERE source_id=?",s.get("id"));
    Long q=canInspect?db.jdbc.queryForObject("SELECT count(*) FROM medicuria_analytics.ingest_events WHERE source_id=? AND status='QUARANTINED'",Long.class,s.get("id")):null;
    String wm=(String)agg.get("wm");
    boolean stale=wm==null||Instant.parse(wm).plusSeconds(((Number)s.get("maxStalenessMinutes")).longValue()*60).isBefore(now);
    out.add(m("sourceKey",s.get("sourceKey"),"name",s.get("name"),"domain",s.get("domain"),"status",s.get("status"),"watermark",canInspect?wm:null,"factCount",canInspect?agg.get("n"):null,"stale",stale,"quarantined",q,
     "maxStalenessMinutes",s.get("maxStalenessMinutes")));
   }
   return out;
  });
 }
}
