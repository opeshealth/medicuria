package org.medicuria.pharmacy;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.Array;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.medicuria.pharmacy.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * Cell/facility-scoped transaction boundary. One transaction carries scope settings, the idempotency record, state change, hash-chained audit and outbox event.
 * The runtime principal is verified on every transaction, and the module gate is re-checked there so a service call can never bypass the HTTP filter.
 */
@Component
public class Db {
 public record Reply(int status,Object body){}

 static final String S="medicuria_pharmacy.";
 final JdbcTemplate jdbc;
 final JsonMapper json;
 final TransactionTemplate tx;
 final Clock clock;
 /** The facility time zone belongs to M02 (M02-S05); MEDICURIA_PHARMACY_FACILITY_ZONE is only the fallback. */
 final FacilityZones zones;
 private final ThreadLocal<Optional<ZoneId>> current=new ThreadLocal<>();
 final PharmacyModuleGate gate;
 private final String expectedRole;

 @org.springframework.beans.factory.annotation.Autowired
 public Db(JdbcTemplate jdbc,JsonMapper json,PlatformTransactionManager manager,Clock clock,PharmacyModuleGate gate,
   @Value("${medicuria.pharmacy.db-runtime-role}")String role,@Value("${medicuria.pharmacy.facility-zone:}")String zone){
  this(jdbc,json,manager,clock,gate,role,FacilityZones.from(System.getenv(),"MEDICURIA_PHARMACY_",zone,clock));
 }
 public Db(JdbcTemplate jdbc,JsonMapper json,PlatformTransactionManager manager,Clock clock,PharmacyModuleGate gate,String role,FacilityZones zones){
  if(!"medicuria_pharmacy_runtime".equals(role))throw new IllegalStateException("pharmacy_db_role_must_be_least_privileged");
  this.jdbc=jdbc;this.json=json;this.tx=new TransactionTemplate(manager);this.clock=clock;this.gate=gate;this.expectedRole=role;this.zones=zones;
 }

 public Instant now(){return clock.instant();}
 public OffsetDateTime ts(Instant i){return i==null?null:OffsetDateTime.ofInstant(i,ZoneOffset.UTC);}
 /** Inside {@link #scoped}: today in the facility zone resolved before the transaction opened. Without a zone the work stops; none is guessed. */
 public LocalDate today(){
  Optional<ZoneId> z=current.get();
  if(z==null)throw new IllegalStateException("facility_zone_outside_scope");
  return LocalDate.ofInstant(clock.instant(),z.orElseThrow(()->new Violation("facility_zone_not_configured")));
 }

 /**
  * Runs op in one transaction limited to the actor's hospital. Refused while the module is off. The time zone is read before the transaction opens,
  * because that may be a network call.
  */
 public <T> T scoped(Actor actor,Supplier<T> op){
  gate.require();
  Optional<ZoneId> outer=current.get();
  current.set(outer!=null?outer:zones.read(actor.cell(),actor.facility()));
  try{return inScope(actor,op);}finally{if(outer==null)current.remove();}
 }
 /** Checks the database login and sets the scope and the person's jobs (read by the job picks, V1585) for this transaction only, then runs op. A login that could bypass the row rules is refused. */
 private <T> T inScope(Actor actor,Supplier<T> op){
  return Objects.requireNonNull(tx.execute(t->{
   // One round trip: the role check and the transaction-local scope together (they were 4 separate queries per transaction).
   java.util.Map<String,Object> gate=jdbc.queryForMap("SELECT (SELECT rolcanlogin AND NOT rolinherit AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication FROM pg_roles WHERE rolname=current_user) AS safe,current_user::text AS principal,"+
    "set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true),set_config('medicuria.jobs',?,true)",actor.cell().toString(),actor.facility().toString(),String.join(",",actor.jobCodes()));
   Boolean safe=(Boolean)gate.get("safe");String principal=(String)gate.get("principal");
   if(!expectedRole.equals(principal)||!Boolean.TRUE.equals(safe))throw new Violation("database_role_denied");
   return op.get();
  }));
 }

 String encode(Object o){return json.writeValueAsString(o);}
 Object decode(String s){return json.readValue(s,Object.class);}
 @SuppressWarnings("unchecked") Map<String,Object> map(Object o){return (Map<String,Object>)o;}
 static String sha(String text){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));}
  catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }

 /** Same key + same request replays the stored reply; same key + different request is an idempotency_collision. */
 public Reply command(Actor actor,UUID commandId,String kind,Object request,Supplier<Reply> body){
  if(commandId==null)throw new Violation("idempotency_key_required");
  String hash=sha(kind+"|"+encode(request));
  return scoped(actor,()->{
   jdbc.update("INSERT INTO "+S+"command_idempotency(cell_id,facility_id,actor_id,command_id,request_hash) VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING",
    actor.cell(),actor.facility(),actor.id(),commandId,hash);
   Map<String,Object> row=jdbc.queryForMap("SELECT request_hash,response::text AS response,http_status FROM "+S+
    "command_idempotency WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? FOR UPDATE",actor.cell(),actor.facility(),actor.id(),commandId);
   if(!hash.equals(row.get("request_hash").toString().trim()))throw new Violation("idempotency_collision");
   if(row.get("response")!=null)return new Reply(((Number)row.get("http_status")).intValue(),decode((String)row.get("response")));
   Reply reply=body.get();
   jdbc.update("UPDATE "+S+"command_idempotency SET response=?::jsonb,http_status=? WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",
    encode(reply.body()),reply.status(),actor.cell(),actor.facility(),actor.id(),commandId);
   return reply;
  });
 }

 /** Hash-chained audit row (carrying the authorization reference) plus privacy-minimal outbox event. Call last in a transaction: it serializes on the facility head. */
 public void audit(Actor actor,UUID command,String aggregateType,UUID aggregateId,String action,String from,String to,Map<String,Object> details){
  String ref=gate.require();
  UUID id=UUID.randomUUID();
  String d=encode(new TreeMap<>(details));
  jdbc.update("INSERT INTO "+S+"audit_chain_heads(cell_id,facility_id) VALUES (?,?) ON CONFLICT DO NOTHING",actor.cell(),actor.facility());
  Map<String,Object> head=jdbc.queryForMap("SELECT seq,head_hash FROM "+S+"audit_chain_heads WHERE cell_id=? AND facility_id=? FOR UPDATE",actor.cell(),actor.facility());
  long seq=((Number)head.get("seq")).longValue()+1;
  String prev=head.get("head_hash").toString().trim();
  String hash=sha(prev+"|"+seq+"|"+aggregateType+"|"+aggregateId+"|"+action+"|"+from+"|"+to+"|"+actor.id()+"|"+ref+"|"+d);
  jdbc.update("INSERT INTO "+S+"audit_events(event_id,cell_id,facility_id,seq,aggregate_type,aggregate_id,action,from_status,to_status,actor_id,command_id,authorization_ref,details,prev_hash,event_hash) "+
   "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?::jsonb,?,?)",id,actor.cell(),actor.facility(),seq,aggregateType,aggregateId,action,from,to,actor.id(),command,ref,d,prev,hash);
  jdbc.update("UPDATE "+S+"audit_chain_heads SET seq=?,head_hash=? WHERE cell_id=? AND facility_id=?",seq,hash,actor.cell(),actor.facility());
  jdbc.update("INSERT INTO "+S+"outbox(event_id,cell_id,facility_id,event_type,aggregate_id,payload) VALUES (?,?,?,?,?,?::jsonb)",id,actor.cell(),actor.facility(),
   "m13."+aggregateType.toLowerCase(Locale.ROOT)+"."+action.toLowerCase(Locale.ROOT),aggregateId,
   encode(Map.of("aggregateId",aggregateId.toString(),"type",aggregateType,"action",action,"status",to==null?"":to)));
 }

 public Map<String,Object> row(ResultSet rs)throws SQLException{
  ResultSetMetaData md=rs.getMetaData();
  Map<String,Object> out=new LinkedHashMap<>();
  for(int i=1;i<=md.getColumnCount();i++){
   String col=md.getColumnLabel(i);
   if(col.equals("cell_id")||col.equals("facility_id"))continue;
   Object v;
   switch(md.getColumnTypeName(i)){
    case "_text"->{Array a=rs.getArray(i);v=a==null?null:Arrays.asList((String[])a.getArray());}
    case "jsonb"->{String s=rs.getString(i);v=s==null?null:decode(s);}
    case "timestamptz"->{var t=rs.getObject(i,OffsetDateTime.class);v=t==null?null:t.toInstant().toString();}
    case "date"->{var t=rs.getDate(i);v=t==null?null:t.toLocalDate().toString();}
    case "bpchar"->{String s=rs.getString(i);v=s==null?null:s.trim();}
    case "numeric"->{var n=rs.getBigDecimal(i);v=n==null?null:n.toPlainString();}
    default->v=rs.getObject(i);
   }
   out.put(camel(col),v);
  }
  return out;
 }
 static String camel(String s){
  StringBuilder b=new StringBuilder();boolean up=false;
  for(char c:s.toCharArray()){if(c=='_')up=true;else{b.append(up?Character.toUpperCase(c):c);up=false;}}
  return b.toString();
 }
 public List<Map<String,Object>> rows(String sql,Object...args){return jdbc.query(sql,(rs,n)->row(rs),args);}
 /** A list the reader takes for complete (stock, a control per medicine: a hospital has about 850): every row, or a refusal. Never a list cut in silence. */
 public List<Map<String,Object>> whole(String sql,Object...args){
  List<Map<String,Object>> r=rows(sql+" LIMIT 10001",args);
  if(r.size()>10_000)throw new Violation("list_too_long");
  return r;
 }
 /** Exactly one row, or not_found. A row that the row rules hide counts as not found. */
 public Map<String,Object> one(String sql,Object...args){
  List<Map<String,Object>> r=rows(sql,args);
  if(r.size()!=1)throw new Violation("not_found");
  return r.getFirst();
 }
 public static Map<String,Object> m(Object...kv){
  Map<String,Object> out=new LinkedHashMap<>();
  for(int i=0;i<kv.length;i+=2)out.put((String)kv[i],kv[i+1]);
  return out;
 }
 public static UUID uuid(Object value){return value instanceof UUID u?u:UUID.fromString(value.toString());}
 public static String str(Object value){return value==null?null:value.toString();}

 /** Governed configuration lookup: the one active version, or a refusal. Absence never means "allowed". */
 public Map<String,Object> activeConfig(String kind,String key,String refusal){
  List<Map<String,Object>> r=rows("SELECT config_id,body FROM "+S+"governed_config_versions WHERE kind=? AND config_key=? AND status='ACTIVE'",kind,key);
  if(r.size()!=1)throw new Violation(refusal,List.of(kind,key));
  return r.getFirst();
 }
 /** The codes of an active list configuration; empty or malformed refuses. */
 @SuppressWarnings("unchecked") public List<String> activeCodes(String kind,String key,String refusal){
  Object codes=map(activeConfig(kind,key,refusal).get("body")).get("codes");
  if(!(codes instanceof List<?> l)||l.isEmpty())throw new Violation(refusal,List.of(kind,key));
  return (List<String>)l;
 }
}
