package org.medicuria.auditcore;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;
import static org.medicuria.auditcore.Rules.*;

/** Hospital-cell independent append-only evidence store; metadata/digests only. */
@Component
public class AuditStore{
 public record Reply(int status,Object body){}
 private final JdbcTemplate jdbc;private final JsonMapper json;private final Clock clock;
 private final TransactionTemplate tx;private final String role;
 public AuditStore(JdbcTemplate jdbc,JsonMapper json,PlatformTransactionManager manager,
                   Clock clock,@Value("${medicuria.audit.db-runtime-role}")String role){
  if(!"medicuria_audit_runtime".equals(role))throw new IllegalStateException("audit_runtime_must_be_nonowner");
  this.jdbc=jdbc;this.json=json;this.clock=clock;this.role=role;this.tx=new TransactionTemplate(manager);
 }
 public static String sha(String text){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
   .digest(text.getBytes(StandardCharsets.UTF_8)));}
  catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }
 public static String envelope(Ingest in){
  return sha("M34|"+in.streamId()+"|"+in.sourceId()+"|"+in.sourceEventId()+"|"+
   in.sourceActor()+"|"+(in.subjectRef()==null?"-":in.subjectRef().toString())+"|"+
   in.sequence()+"|"+in.action()+"|"+in.outcome()+"|"+in.payloadSha256()+"|"+
   in.occurredAt().truncatedTo(ChronoUnit.MICROS));
 }
 public static String eventHash(UUID cell,UUID facility,Ingest in,String previous){
  return sha("M34-EVENT|"+cell+"|"+facility+"|"+in.streamId()+"|"+in.sequence()+"|"+
   previous+"|"+envelope(in));
 }
 /**
  * Runs work in one transaction limited to the caller's installation and facility by row-level security. The connected role is checked every time: a
  * role that could bypass row-level security is refused.
  */
 public <T>T scoped(Actor actor,Supplier<T> body){
  return Objects.requireNonNull(tx.execute(t->{
   String user=jdbc.queryForObject("SELECT current_user",String.class);
   Boolean restricted=jdbc.queryForObject("SELECT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls "+
    "AND NOT rolinherit AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication "+
    "FROM pg_roles WHERE rolname=current_user",Boolean.class);
   if(!role.equals(user)||!Boolean.TRUE.equals(restricted))throw new Problem("db_role_denied");
   jdbc.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,actor.cell().toString());
   jdbc.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,actor.facility().toString());
   return body.get();
  }));
 }
 private String encode(Object o){return json.writeValueAsString(o);}
 private Object decode(String s){return json.readValue(s,Object.class);}
 /** Runs a write once per idempotency key, in one transaction. A repeat gets the stored answer; the same key with other content is refused. */
 Reply command(Actor actor,UUID key,String operation,Object request,Supplier<Reply> op){
  if(key==null)throw new Problem("idempotency_key_required");
  String digest=sha(operation+"|"+encode(request));
  return scoped(actor,()->{
   jdbc.update("INSERT INTO medicuria_audit.commands(cell_id,facility_id,actor_id,command_id,request_hash) "+
    "VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING",
    actor.cell(),actor.facility(),actor.id(),key,digest);
   var row=jdbc.queryForMap("SELECT request_hash,response::text AS response,http_status "+
    "FROM medicuria_audit.commands WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? FOR UPDATE",
    actor.cell(),actor.facility(),actor.id(),key);
   if(!digest.equals(row.get("request_hash")))throw new Problem("idempotency_collision");
   if(row.get("http_status")!=null)
    return new Reply(((Number)row.get("http_status")).intValue(),decode((String)row.get("response")));
   Reply response=op.get();
   jdbc.update("UPDATE medicuria_audit.commands SET response=?::jsonb,http_status=? WHERE "+
    "cell_id=? AND facility_id=? AND actor_id=? AND command_id=? AND http_status IS NULL",
    encode(response.body()),response.status(),actor.cell(),actor.facility(),actor.id(),key);
   return response;
  });
 }
 /** Reads one record of this facility, locked when it is one that can change. The table name is checked against a fixed list. */
 private Map<String,Object> row(String table,Actor actor,UUID id){
  if(!Set.of("evidence_events","export_requests","retention_reviews").contains(table))
   throw new Problem("invalid_collection");
  try{return jdbc.queryForMap("SELECT * FROM medicuria_audit."+table+
   " WHERE cell_id=? AND facility_id=? AND id=?"+(table.equals("evidence_events")?"":" FOR UPDATE"),
   actor.cell(),actor.facility(),id);}
  catch(EmptyResultDataAccessException e){throw new Problem("not_found");}
 }
 /** Also used by ActivityStore, inside its own scoped transaction. */
 void log(Actor actor,UUID key,String type,UUID id,String action,long version){
  UUID event=UUID.randomUUID();
  String digest=sha("M34-ACTION|"+type+"|"+id+"|"+action+"|"+version+"|"+actor.id()+"|"+key);
  jdbc.update("INSERT INTO medicuria_audit.audit_actions(event_id,cell_id,facility_id,"+
   "aggregate_type,aggregate_id,action,version,actor_id,command_id,digest_sha256) "+
   "VALUES(?,?,?,?,?,?,?,?,?,?)",
   event,actor.cell(),actor.facility(),type,id,action,version,actor.id(),key,digest);
  String payload=encode(Map.of("id",id.toString(),"version",version,"action",action));
  jdbc.update("INSERT INTO medicuria_audit.outbox(event_id,cell_id,facility_id,"+
   "event_type,aggregate_id,payload) VALUES(?,?,?,?,?,?::jsonb)",
   event,actor.cell(),actor.facility(),"m34."+type+"."+action,id,payload);
 }
 /** The fixed identity the hospital's own store seals under (V008). Never a member of staff, so it is never the maker of a record. */
 static final UUID LOCAL_SEALER=UUID.fromString("4d333400-0000-4000-8000-5ea1ed000001");
 /**
  * Hospital setting "local sealing" (V008, on by default): the store writes the proof of the record it is about to admit, in the same transaction.
  * An outside proof that is already there is kept and used. With the setting off, the record waits for the outside publisher.
  */
 private void sealLocally(Actor actor,Ingest event){
  if(!Boolean.TRUE.equals(jdbc.queryForObject("SELECT medicuria_audit.local_sealing_on(?,?)",Boolean.class,actor.cell(),actor.facility())))return;
  jdbc.update("INSERT INTO medicuria_audit.ingest_attestations(proof_id,cell_id,facility_id,source_id,source_event_id,stream_id,sequence,"+
   "payload_sha256,issuer,approved_by,valid_from,valid_until,source_actor,subject_ref,event_action,event_outcome,occurred_at,envelope_sha256) "+
   "VALUES(?,?,?,?,?,?,?,?,'LOCAL_SEAL',?,clock_timestamp(),clock_timestamp()+interval '1 hour',?,?::uuid,?,?,?,?) ON CONFLICT DO NOTHING",
   event.proofId(),actor.cell(),actor.facility(),event.sourceId(),event.sourceEventId(),event.streamId(),event.sequence(),event.payloadSha256(),
   LOCAL_SEALER,event.sourceActor(),event.subjectRef(),event.action(),event.outcome(),
   Timestamp.from(event.occurredAt().truncatedTo(ChronoUnit.MICROS)),envelope(event));
 }
 /** The event must carry a valid attestation of exactly this content, not revoked and not approved by the caller. Without it the event is refused. */
 private void attested(Actor actor,Ingest event){
  jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?::text,34))",
   event.proofId().toString());
  sealLocally(actor,event);
  var n=jdbc.queryForList("SELECT proof_id FROM medicuria_audit.ingest_attestations "+
   "WHERE cell_id=? AND facility_id=? AND proof_id=? AND source_id=? "+
   "AND source_event_id=? AND stream_id=? AND source_actor=? "+
   "AND subject_ref IS NOT DISTINCT FROM ?::uuid AND sequence=? "+
   "AND payload_sha256=? AND event_action=? AND event_outcome=? AND occurred_at=? "+
   "AND envelope_sha256=? AND approved_by<>? "+
   "AND revoked_at IS NULL AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp()",
   actor.cell(),actor.facility(),event.proofId(),event.sourceId(),event.sourceEventId(),
   event.streamId(),event.sourceActor(),event.subjectRef(),event.sequence(),event.payloadSha256(),
   event.action(),event.outcome(),Timestamp.from(event.occurredAt().truncatedTo(ChronoUnit.MICROS)),
   envelope(event),actor.id());
  if(n.size()!=1)throw new Problem("audit_attestation_required");
 }
 private static String asString(Object x){return String.valueOf(x);}
 private static long asLong(Object x){return ((Number)x).longValue();}
 private void version(Map<String,Object> r,long v){
  if(asLong(r.get("version"))!=v)throw new Problem("stale_version");
 }
 /**
  * Adds one event to the evidence chain of its source. Needs m34:ingest. The sequence must be the next one, and each event carries the hash of the event
  * before it, so a removed or changed event is found.
  */
 public Reply ingest(Actor actor,UUID key,Ingest in){
  actor.require("m34:ingest");
  if(in==null)throw new Problem("invalid_ingest");
  return command(actor,key,"INGEST",in,()->{
   attested(actor,in);
   jdbc.update("INSERT INTO medicuria_audit.stream_heads(cell_id,facility_id,stream_id) "+
    "VALUES(?,?,?) ON CONFLICT DO NOTHING",actor.cell(),actor.facility(),in.streamId());
   var head=jdbc.queryForMap("SELECT last_sequence,last_hash FROM medicuria_audit.stream_heads "+
    "WHERE cell_id=? AND facility_id=? AND stream_id=? FOR UPDATE",
    actor.cell(),actor.facility(),in.streamId());
   long next=asLong(head.get("last_sequence"))+1;
   if(next!=in.sequence())throw new Problem("stale_source_sequence");
   String previous=asString(head.get("last_hash"));
   String hash=eventHash(actor.cell(),actor.facility(),in,previous);
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_audit.evidence_events(id,cell_id,facility_id,stream_id,"+
    "source_id,source_event_id,source_actor,subject_ref,sequence,action,outcome,payload_sha256,"+
    "previous_sha256,event_sha256,proof_id,occurred_at) "+
    "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    id,actor.cell(),actor.facility(),in.streamId(),in.sourceId(),in.sourceEventId(),
    in.sourceActor(),in.subjectRef(),in.sequence(),in.action(),in.outcome(),
    in.payloadSha256(),previous,hash,in.proofId(),
    Timestamp.from(in.occurredAt().truncatedTo(ChronoUnit.MICROS)));
   jdbc.update("UPDATE medicuria_audit.stream_heads SET last_sequence=?,last_hash=?,"+
    "updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND stream_id=?",
    next,hash,actor.cell(),actor.facility(),in.streamId());
   log(actor,key,"evidence",id,"INGEST",next);
   return new Reply(201,Map.of("id",id.toString(),"streamId",in.streamId().toString(),
    "sequence",next,"hash",hash,"previousHash",previous));
  });
 }
 /** Full scan is bounded. On >10k events, explicitly return incomplete rather than a false pass. */
 private Map<String,Object> verifyChain(Actor actor,UUID streamId){
  Long count=jdbc.queryForObject("SELECT count(*) FROM medicuria_audit.evidence_events "+
   "WHERE cell_id=? AND facility_id=? AND stream_id=?",
   Long.class,actor.cell(),actor.facility(),streamId);
  if(count==null||count>10000)return Map.of("verified",false,"reason","CHAIN_TOO_LARGE","count",count==null?0:count);
  var rows=jdbc.queryForList("SELECT * FROM medicuria_audit.evidence_events "+
   "WHERE cell_id=? AND facility_id=? AND stream_id=? ORDER BY sequence",
   actor.cell(),actor.facility(),streamId);
  String prior="0".repeat(64);
  long seq=0;
  for(var e:rows){
   seq++;
   var in=storedEvent(e);
   String actual=eventHash(actor.cell(),actor.facility(),in,prior);
   if(in.sequence()!=seq||!actual.equals(e.get("event_sha256"))||
     !prior.equals(e.get("previous_sha256")))
    return Map.of("verified",false,"reason","CHAIN_MISMATCH","count",seq);
   prior=actual;
  }
  var h=jdbc.queryForList("SELECT last_sequence,last_hash FROM medicuria_audit.stream_heads "+
   "WHERE cell_id=? AND facility_id=? AND stream_id=?",
   actor.cell(),actor.facility(),streamId);
  if(h.size()!=1||seq!=asLong(h.getFirst().get("last_sequence"))||
    !prior.equals(h.getFirst().get("last_hash")))
   return Map.of("verified",false,"reason","HEAD_MISMATCH","count",seq);
  return Map.of("verified",true,"count",seq,"headHash",prior);
 }
 private Ingest storedEvent(Map<String,Object> e){
  return new Ingest((UUID)e.get("stream_id"),(UUID)e.get("source_id"),
    (UUID)e.get("source_event_id"),(UUID)e.get("source_actor"),(UUID)e.get("subject_ref"),
    asLong(e.get("sequence")),(String)e.get("action"),(String)e.get("outcome"),
    (String)e.get("payload_sha256"),(UUID)e.get("proof_id"),
    ((Timestamp)e.get("occurred_at")).toInstant());
 }

 /** Verify the approved interval against its stored chain links without loading an unbounded stream. */
 private String exportEndHash(Actor actor,Map<String,Object> request){
  UUID stream=(UUID)request.get("stream_id");
  long first=asLong(request.get("from_sequence")),last=asLong(request.get("to_sequence"));
  // Hold ingest at the head until both adjacent links and the interval have been read.
  var heads=jdbc.queryForList("SELECT last_sequence,last_hash FROM medicuria_audit.stream_heads "+
   "WHERE cell_id=? AND facility_id=? AND stream_id=? FOR SHARE",actor.cell(),actor.facility(),stream);
  if(heads.size()!=1||asLong(heads.getFirst().get("last_sequence"))<last)throw new Problem("audit_chain_invalid");
  var rows=jdbc.queryForList("SELECT * FROM medicuria_audit.evidence_events WHERE cell_id=? AND facility_id=? "+
   "AND stream_id=? AND sequence BETWEEN ? AND ? ORDER BY sequence",actor.cell(),actor.facility(),stream,first-1,last);
  int index=0;
  String prior="0".repeat(64);
  if(first>1){
   if(rows.isEmpty()||asLong(rows.getFirst().get("sequence"))!=first-1)throw new Problem("audit_chain_invalid");
   prior=(String)rows.getFirst().get("event_sha256");index++;
  }
  if(rows.size()-index!=last-first+1)throw new Problem("audit_chain_invalid");
  for(long sequence=first;index<rows.size();index++,sequence++){
   var row=rows.get(index);
   var event=storedEvent(row);
   String hash=eventHash(actor.cell(),actor.facility(),event,prior);
   if(event.sequence()!=sequence||!prior.equals(row.get("previous_sha256"))||!hash.equals(row.get("event_sha256")))
    throw new Problem("audit_chain_invalid");
   prior=hash;
  }
  if(last==asLong(heads.getFirst().get("last_sequence"))){
   if(!prior.equals(heads.getFirst().get("last_hash")))throw new Problem("audit_chain_invalid");
  }else{
   var next=jdbc.queryForList("SELECT previous_sha256 FROM medicuria_audit.evidence_events WHERE cell_id=? "+
    "AND facility_id=? AND stream_id=? AND sequence=?",String.class,actor.cell(),actor.facility(),stream,last+1);
   if(next.size()!=1||!prior.equals(next.getFirst()))throw new Problem("audit_chain_invalid");
  }
  return prior;
 }
 private String manifestDigest(Map<String,Object> request,String anchor){
  return sha("M34-MANIFEST|"+request.get("stream_id")+"|"+request.get("from_sequence")+"|"+
   request.get("to_sequence")+"|"+request.get("purpose")+"|"+request.get("recipient")+"|"+anchor);
 }
 /** Releases before bounded manifests approved a stream head of at most 10,000 events.
  * Match that immutable approval only after recomputing every intervening hash. */
 private boolean matchesEarlierApproval(Actor actor,Map<String,Object> request,String anchor,String approved){
  long last=asLong(request.get("to_sequence"));
  if(last>=10000)return false;
  var tail=jdbc.queryForList("SELECT * FROM medicuria_audit.evidence_events WHERE cell_id=? AND facility_id=? "+
   "AND stream_id=? AND sequence>? AND sequence<=10000 ORDER BY sequence",actor.cell(),actor.facility(),request.get("stream_id"),last);
  for(var row:tail){
   var event=storedEvent(row);
   String next=eventHash(actor.cell(),actor.facility(),event,anchor);
   if(event.sequence()!=++last||!anchor.equals(row.get("previous_sha256"))||!next.equals(row.get("event_sha256")))return false;
   if(manifestDigest(request,next).equals(approved))return true;
   anchor=next;
  }
  return false;
 }
 public Map<String,Object> verify(Actor actor,UUID streamId){
  actor.require("m34:timeline");
  return scoped(actor,()->verifyChain(actor,streamId));
 }
 public List<Map<String,Object>> list(Actor actor,String table,int limit){return list(actor,table,limit,0);}
 /** One page of a collection, newest first. Each collection has its own right. */
 public List<Map<String,Object>> list(Actor actor,String table,int limit,int offset){
  if(limit<1||limit>100)throw new Problem("invalid_limit");
  if(offset<0||offset>100000)throw new Problem("invalid_offset");
  if(!Set.of("evidence_events","export_requests","retention_reviews","retention_holds").contains(table))
   throw new Problem("invalid_collection");
  actor.require(switch(table){
   case "evidence_events"->"m34:search";
   case "export_requests"->"m34:manifest_read";
   case "retention_reviews","retention_holds"->"m34:hold_read";
   default->"m34:read";
  });
  return scoped(actor,()->jdbc.queryForList("SELECT * FROM medicuria_audit."+table+
   " WHERE cell_id=? AND facility_id=? ORDER BY "+
   (table.equals("evidence_events")?"recorded_at":
     table.equals("retention_holds")?"issued_at":"created_at")+" DESC,1 LIMIT ? OFFSET ?",
   actor.cell(),actor.facility(),limit,offset));
 }
 public Map<String,Object> detail(Actor actor,UUID id){
  actor.require("m34:read");
  return scoped(actor,()->row("evidence_events",actor,id));
 }
 public List<Map<String,Object>> timeline(Actor actor,UUID streamId,int limit){
  actor.require("m34:timeline");
  if(limit<1||limit>100)throw new Problem("invalid_limit");
  return scoped(actor,()->jdbc.queryForList("SELECT * FROM medicuria_audit.evidence_events "+
   "WHERE cell_id=? AND facility_id=? AND stream_id=? ORDER BY sequence DESC LIMIT ?",
   actor.cell(),actor.facility(),streamId,limit));
 }
 /**
  * Asks for an export of a run of events, for a named purpose and recipient, valid for at most one day. Needs m34:export_request. The run must be
  * complete.
  */
 public Reply requestExport(Actor actor,UUID key,ExportRequest request){
  actor.require("m34:export_request");
  if(request==null)throw new Problem("invalid_export");
  return command(actor,key,"EXPORT_REQUEST",request,()->{
   if(!request.expiresAt().isAfter(clock.instant())||
      request.expiresAt().isAfter(clock.instant().plusSeconds(86400)))
    throw new Problem("invalid_export_expiry");
   Long count=jdbc.queryForObject("SELECT count(*) FROM medicuria_audit.evidence_events "+
    "WHERE cell_id=? AND facility_id=? AND stream_id=? AND sequence BETWEEN ? AND ?",
    Long.class,actor.cell(),actor.facility(),request.streamId(),
    request.fromSequence(),request.toSequence());
   if(count==null||count!=request.toSequence()-request.fromSequence()+1)
    throw new Problem("export_range_incomplete");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_audit.export_requests(id,cell_id,facility_id,stream_id,"+
    "purpose,recipient,from_sequence,to_sequence,expires_at,requested_by) "+
    "VALUES(?,?,?,?,?,?,?,?,?,?)",
    id,actor.cell(),actor.facility(),request.streamId(),request.purpose(),
    request.recipient(),request.fromSequence(),request.toSequence(),
    Timestamp.from(request.expiresAt()),actor.id());
   log(actor,key,"export",id,"REQUEST",1);
   return new Reply(201,Map.of("id",id.toString(),"status","PROPOSED","version",1));
  });
 }
 /**
  * Approves or refuses an export. Needs m34:export_review and never the person who asked. An approval fixes the hash of the manifest; no record leaves
  * the service here.
  */
 public Reply reviewExport(Actor actor,UUID key,UUID id,Decision decision){
  actor.require("m34:export_review");
  if(decision==null)throw new Problem("invalid_decision");
  return command(actor,key,"EXPORT_REVIEW",List.of(id,decision),()->{
   var row=row("export_requests",actor,id);
   version(row,decision.expectedVersion());
   step((String)row.get("status"),decision.approve()?"APPROVED":"DENIED");
   if(actor.id().equals(row.get("requested_by")))throw new Problem("independent_checker_required");
   String as=ReviewJobs.actingAs(actor,(String)row.get("review_jobs"));
   if(!((Timestamp)row.get("expires_at")).toInstant().isAfter(clock.instant()))
    throw new Problem("export_expired");
   String manifest=null;
   if(decision.approve()){
    manifest=manifestDigest(row,exportEndHash(actor,row));
   }
   String result=decision.approve()?"APPROVED":"DENIED";
   jdbc.update("UPDATE medicuria_audit.export_requests SET status=?,version=version+1,"+
    "reviewed_as=?,reviewed_by=?,reviewed_at=clock_timestamp(),decision_reason=?,manifest_sha256=? "+
    "WHERE cell_id=? AND facility_id=? AND id=?",result,as,actor.id(),decision.reason(),manifest,
    actor.cell(),actor.facility(),id);
   log(actor,key,"export",id,result,decision.expectedVersion()+1);
   return new Reply(200,Map.of("id",id.toString(),"status",result,"version",decision.expectedVersion()+1,
    "clinicalDataExported",false));
  });
 }
 /** Reads the manifest of an approved export. Needs m34:manifest_read. The chain is computed again and must still give the approved hash. */
 public Map<String,Object> manifest(Actor actor,UUID id){
  actor.require("m34:manifest_read");
  return scoped(actor,()->{
   var x=row("export_requests",actor,id);
   if(!"APPROVED".equals(x.get("status")))throw new Problem("invalid_transition");
   if(!((Timestamp)x.get("expires_at")).toInstant().isAfter(clock.instant()))
    throw new Problem("export_expired");
   String end=exportEndHash(actor,x);
   String approved=(String)x.get("manifest_sha256");
   if(!manifestDigest(x,end).equals(approved)&&!matchesEarlierApproval(actor,x,end,approved))throw new Problem("audit_chain_invalid");
   // Every successful manifest read is itself evidence: audit + outbox in this same transaction.
   log(actor,UUID.randomUUID(),"export",id,"MANIFEST_READ",((Number)x.get("version")).longValue());
   return Map.of("manifestSha256",approved,"streamId",x.get("stream_id").toString(),
    "clinicalDataExported",false,"signedObjectStatus","NOT_CONNECTED",
    "validUntil",((Timestamp)x.get("expires_at")).toInstant().toString());
  });
 }
 /** Every audited record of the facility, one row per subject, newest change first (cross-record history list). */
 public List<Map<String,Object>> provenanceSubjects(Actor actor,int limit,int offset){
  actor.require("m34:search");
  if(offset<0||offset>100000)throw new Problem("invalid_offset");
  if(limit<1||limit>100)throw new Problem("invalid_limit");
  return scoped(actor,()->jdbc.queryForList("SELECT s.subject_ref,s.events,s.first_at,s.last_at,l.action AS last_action,"+
   "l.outcome AS last_outcome,l.source_actor AS last_actor,l.source_id AS last_source_id FROM ("+
   "SELECT subject_ref,count(*) AS events,min(occurred_at) AS first_at,max(occurred_at) AS last_at FROM medicuria_audit.evidence_events "+
   "WHERE cell_id=? AND facility_id=? AND subject_ref IS NOT NULL GROUP BY subject_ref) s "+
   "CROSS JOIN LATERAL (SELECT action,outcome,source_actor,source_id FROM medicuria_audit.evidence_events e "+
   "WHERE e.cell_id=? AND e.facility_id=? AND e.subject_ref=s.subject_ref ORDER BY occurred_at DESC,id DESC LIMIT 1) l "+
   "ORDER BY s.last_at DESC,s.subject_ref LIMIT ? OFFSET ?",
   actor.cell(),actor.facility(),actor.cell(),actor.facility(),limit,offset));
 }
 public List<Map<String,Object>> provenance(Actor actor,UUID subjectRef,int limit){return provenance(actor,subjectRef,limit,0);}
 /** The events about one subject, newest first. Needs m34:search. */
 public List<Map<String,Object>> provenance(Actor actor,UUID subjectRef,int limit,int offset){
  actor.require("m34:search");
  if(offset<0||offset>100000)throw new Problem("invalid_offset");
  if(subjectRef==null)throw new Problem("invalid_subject");
  if(limit<1||limit>100)throw new Problem("invalid_limit");
  return scoped(actor,()->jdbc.queryForList("SELECT id,stream_id,sequence,source_id,source_actor,"+
   "action,outcome,payload_sha256,event_sha256,occurred_at FROM medicuria_audit.evidence_events "+
   "WHERE cell_id=? AND facility_id=? AND subject_ref=? ORDER BY occurred_at DESC,id LIMIT ? OFFSET ?",
   actor.cell(),actor.facility(),subjectRef,limit,offset));
 }
 /** Who opened which patient's record: the read events only, of one patient, of one member of staff, or both; newest first. */
 public List<Map<String,Object>> openings(Actor actor,UUID patient,UUID staff,int limit,int offset){
  actor.require("m34:search");
  if(patient==null&&staff==null)throw new Problem("invalid_subject");
  if(offset<0||offset>100000)throw new Problem("invalid_offset");
  if(limit<1||limit>100)throw new Problem("invalid_limit");
  return scoped(actor,()->jdbc.queryForList("SELECT id,subject_ref,source_actor,action,outcome,occurred_at FROM medicuria_audit.evidence_events "+
   "WHERE cell_id=? AND facility_id=? AND subject_ref IS NOT NULL AND (?::uuid IS NULL OR subject_ref=?::uuid) AND (?::uuid IS NULL OR source_actor=?::uuid) "+
   "AND action ~ '_READ(_|$)' ORDER BY occurred_at DESC,id LIMIT ? OFFSET ?",
   actor.cell(),actor.facility(),patient,patient,staff,staff,limit,offset));
 }
 /** Places a hold on a stream, with a reason and its legal basis, so its records are kept. Needs m34:hold_place. */
 public Reply placeHold(Actor actor,UUID key,PlaceHold request){
  actor.require("m34:hold_place");
  if(request==null)throw new Problem("invalid_hold");
  return command(actor,key,"HOLD_PLACE",request,()->{
   Long known=jdbc.queryForObject("SELECT count(*) FROM medicuria_audit.stream_heads "+
    "WHERE cell_id=? AND facility_id=? AND stream_id=?",Long.class,
    actor.cell(),actor.facility(),request.streamId());
   if(known==null||known==0)throw new Problem("not_found");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_audit.retention_holds(hold_id,cell_id,facility_id,stream_id,"+
    "reason,authority_ref,ordered_by) VALUES(?,?,?,?,?,?,?)",
    id,actor.cell(),actor.facility(),request.streamId(),request.reason(),
    request.authorityRef(),actor.id());
   log(actor,key,"hold",id,"PLACE",1);
   return new Reply(201,Map.of("id",id.toString(),"status","ACTIVE"));
  });
 }
 /** Ends a hold, once. Needs m34:hold_rescind and never the person who placed it. No record is removed. */
 public Reply rescindHold(Actor actor,UUID key,UUID holdId,String reason){
  actor.require("m34:hold_rescind");
  code(reason);
  return command(actor,key,"HOLD_RESCIND",List.of(holdId,reason),()->{
   List<Map<String,Object>> rows=jdbc.queryForList("SELECT ordered_by,rescinded_at,review_jobs FROM "+
    "medicuria_audit.retention_holds WHERE cell_id=? AND facility_id=? AND hold_id=? FOR UPDATE",
    actor.cell(),actor.facility(),holdId);
   if(rows.isEmpty())throw new Problem("not_found");
   if(rows.getFirst().get("rescinded_at")!=null)throw new Problem("invalid_transition");
   if(actor.id().equals(rows.getFirst().get("ordered_by")))
    throw new Problem("independent_checker_required");
   String as=ReviewJobs.actingAs(actor,(String)rows.getFirst().get("review_jobs"));
   jdbc.update("UPDATE medicuria_audit.retention_holds SET rescinded_at=clock_timestamp(),reviewed_as=? "+
    "WHERE cell_id=? AND facility_id=? AND hold_id=? AND rescinded_at IS NULL",
    as,actor.cell(),actor.facility(),holdId);
   log(actor,key,"hold",holdId,"RESCIND",2);
   return new Reply(200,Map.of("id",holdId.toString(),"status","RESCINDED","recordsDisposed",false));
  });
 }
 /** Asks for a decision on the records of a stream under a retention policy. Needs m34:retention_request. */
 public Reply requestRetention(Actor actor,UUID key,RetentionReview request){
  actor.require("m34:retention_request");
  if(request==null)throw new Problem("invalid_retention");
  return command(actor,key,"RETENTION_REQUEST",request,()->{
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_audit.retention_reviews(id,cell_id,facility_id,"+
    "stream_id,policy,reason,requested_by) VALUES(?,?,?,?,?,?,?)",
    id,actor.cell(),actor.facility(),request.streamId(),request.policy(),request.reason(),actor.id());
   log(actor,key,"retention",id,"REQUEST",1);
   return new Reply(201,Map.of("id",id.toString(),"status","PROPOSED","version",1));
  });
 }
 /** Approves or refuses that request. Needs m34:retention_review and never the person who asked. An approval is refused while a hold is active. */
 public Reply reviewRetention(Actor actor,UUID key,UUID id,Decision decision){
  actor.require("m34:retention_review");
  if(decision==null)throw new Problem("invalid_decision");
  return command(actor,key,"RETENTION_REVIEW",List.of(id,decision),()->{
   var item=row("retention_reviews",actor,id);
   version(item,decision.expectedVersion());
   step((String)item.get("status"),decision.approve()?"APPROVED":"DENIED");
   if(actor.id().equals(item.get("requested_by")))throw new Problem("independent_checker_required");
   String as=ReviewJobs.actingAs(actor,(String)item.get("review_jobs"));
   if(decision.approve()){
    Long holds=jdbc.queryForObject("SELECT count(*) FROM medicuria_audit.retention_holds "+
     "WHERE cell_id=? AND facility_id=? AND stream_id=? AND rescinded_at IS NULL",
     Long.class,actor.cell(),actor.facility(),item.get("stream_id"));
    if(holds==null||holds>0)throw new Problem("active_legal_hold");
   }
   String result=decision.approve()?"APPROVED":"DENIED";
   jdbc.update("UPDATE medicuria_audit.retention_reviews SET status=?,version=version+1,"+
    "reviewed_as=?,reviewed_by=?,reviewed_at=clock_timestamp() "+
    "WHERE cell_id=? AND facility_id=? AND id=?",
    result,as,actor.id(),actor.cell(),actor.facility(),id);
   log(actor,key,"retention",id,result,decision.expectedVersion()+1);
   // A review never invokes data deletion or storage purging.
   return new Reply(200,Map.of("id",id.toString(),"status",result,"version",decision.expectedVersion()+1,
    "recordsDisposed",false));
  });
 }
}
