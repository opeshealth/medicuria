package org.medicuria.analytics;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.Array;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.time.Clock;
import java.time.ZoneId;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.medicuria.analytics.domain.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * Cell/facility-scoped transaction boundary. One physical JDBC transaction carries scope settings,
 * the idempotency record, state change, audit event and outbox event. The runtime principal must be
 * the restricted non-owner, non-BYPASSRLS role, verified on every transaction.
 */
@Component
public class Db {
 /** HTTP-shaped result so that committed rejections replay exactly like successes. */
 public record Reply(int status,Object body){}

 final JdbcTemplate jdbc;
 final JsonMapper json;
 final TransactionTemplate tx;
 final Clock clock;
 private final FacilityZones zones;
 private static final ThreadLocal<Optional<ZoneId>> ZONE=ThreadLocal.withInitial(Optional::empty);
 private final String expectedRole;

 @org.springframework.beans.factory.annotation.Autowired public Db(JdbcTemplate jdbc,JsonMapper json,PlatformTransactionManager manager,Clock clock,
   @Value("${medicuria.analytics.db-runtime-role}")String role,
   @Value("${medicuria.analytics.facility-zone}")String zone){
  this(jdbc,json,manager,clock,role,FacilityZones.from(System.getenv(),"MEDICURIA_ANALYTICS_",zone,clock));
 }
 public Db(JdbcTemplate jdbc,JsonMapper json,PlatformTransactionManager manager,Clock clock, String role, FacilityZones zones){
  if(!"medicuria_analytics_runtime".equals(role))throw new IllegalStateException("hr_db_role_must_be_least_privileged");
  this.jdbc=jdbc;this.json=json;this.tx=new TransactionTemplate(manager);this.clock=clock;this.expectedRole=role;
  this.zones=zones;
 }

 public <T> T scoped(Actor actor,Supplier<T> op){
  return scoped(actor,false,op);
 }

 /** Same as scoped, but may read the published totals of every facility of the cell. Needs CELL_AGGREGATE_READ. */
 <T> T aggregateScope(Actor actor,Supplier<T> op){
  actor.require(Perm.CELL_AGGREGATE_READ);
  return scoped(actor,true,op);
 }

 /** Checks the database login and sets the scope for this transaction only, then runs op. A login that could bypass the row rules is refused. */
 private <T> T scoped(Actor actor,boolean aggregate,Supplier<T> op){
  // The zone is read before the transaction, so no database lock waits for M02.
  Optional<ZoneId> outer=ZONE.get();
  if(!org.springframework.transaction.support.TransactionSynchronizationManager.isActualTransactionActive())ZONE.set(zones.read(actor.cell(),actor.facility()));
  try{
  return Objects.requireNonNull(tx.execute(t->{
   // One round trip: the role check and the transaction-local scope together (they were 5 separate queries per transaction).
   java.util.Map<String,Object> gate=jdbc.queryForMap("SELECT (SELECT session_user=current_user AND rolcanlogin AND NOT rolinherit AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication AND NOT EXISTS (SELECT 1 FROM pg_auth_members WHERE member=pg_roles.oid) AND NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_analytics' AND c.relowner=pg_roles.oid) FROM pg_roles WHERE rolname=current_user) AS safe,current_user::text AS principal,"+
    "set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true),set_config('medicuria.analytics_cell',?,true)",actor.cell().toString(),actor.facility().toString(),aggregate?"on":"off");
   Boolean safe=(Boolean)gate.get("safe");String principal=(String)gate.get("principal");
   if(!expectedRole.equals(principal)||!Boolean.TRUE.equals(safe))throw new Violation("database_role_denied");
   return op.get();
  }));
  }finally{ZONE.set(outer);}
 }
 /** The facility time zone of the current scoped call. Work that needs it stops while it is unknown. */
 ZoneId zone(){return ZONE.get().orElseThrow(()->new Violation("facility_time_zone_unavailable"));}

 String encode(Object o){return json.writeValueAsString(o);}
 Object decode(String s){return json.readValue(s,Object.class);}
 static String sha(String text){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));}
  catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }

 /**
  * Idempotent command. Same key + same request replays the stored reply (including committed
  * rejections); same key + different request is an idempotency_collision.
  */
 public Reply command(Actor actor,UUID commandId,String kind,Object request,Supplier<Reply> body){
  if(commandId==null)throw new Violation("idempotency_key_required");
  String hash=sha(kind+"|"+encode(request));
  return scoped(actor,()->{
   jdbc.update("INSERT INTO medicuria_analytics.command_idempotency(cell_id,facility_id,actor_id,command_id,request_hash) "+
    "VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING",actor.cell(),actor.facility(),actor.id(),commandId,hash);
   Map<String,Object> row=jdbc.queryForMap("SELECT request_hash,response::text AS response,http_status FROM "+
    "medicuria_analytics.command_idempotency WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? FOR UPDATE",
    actor.cell(),actor.facility(),actor.id(),commandId);
   if(!hash.equals(row.get("request_hash").toString().trim()))throw new Violation("idempotency_collision");
   if(row.get("response")!=null)return new Reply(((Number)row.get("http_status")).intValue(),decode((String)row.get("response")));
   Reply reply=body.get();
   jdbc.update("UPDATE medicuria_analytics.command_idempotency SET response=?::jsonb,http_status=? "+
    "WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",encode(reply.body()),reply.status(),
    actor.cell(),actor.facility(),actor.id(),commandId);
   return reply;
  });
 }

 /** Immutable audit event plus privacy-minimal outbox event (ids, status and version only). */
 public void audit(Actor actor,UUID command,String aggregateType,UUID aggregateId,String action,
   String from,String to,long version,Map<String,Object> details){
  UUID id=UUID.randomUUID();
  String d=encode(new TreeMap<>(details));
  jdbc.update("INSERT INTO medicuria_analytics.audit_events(event_id,cell_id,facility_id,aggregate_type,aggregate_id,"+
   "action,from_status,to_status,aggregate_version,actor_id,command_id,details,digest) VALUES (?,?,?,?,?,?,?,?,?,?,?,?::jsonb,?)",
   id,actor.cell(),actor.facility(),aggregateType,aggregateId,action,from,to,version,actor.id(),command,d,
   sha(aggregateType+aggregateId+action+version+d));
  jdbc.update("INSERT INTO medicuria_analytics.outbox(event_id,cell_id,facility_id,event_type,aggregate_id,payload) "+
   "VALUES (?,?,?,?,?,?::jsonb)",id,actor.cell(),actor.facility(),"m28."+aggregateType.toLowerCase(Locale.ROOT)+"."+action.toLowerCase(Locale.ROOT),
   aggregateId,encode(Map.of("aggregateId",aggregateId.toString(),"type",aggregateType,"action",action,
   "status",to,"version",version)));
 }

 /** A line of its own when one person did both steps, as the hospital allowed (V016). For the audit only: no other service is told. */
 public void auditAlone(Actor actor,UUID command,String aggregateType,UUID aggregateId,String from,String to,long version){
  String action=aggregateType+"_DECIDED_WITHOUT_SECOND_PERSON";
  jdbc.update("INSERT INTO medicuria_analytics.audit_events(event_id,cell_id,facility_id,aggregate_type,aggregate_id,"+
   "action,from_status,to_status,aggregate_version,actor_id,command_id,details,digest) VALUES (?,?,?,?,?,?,?,?,?,?,?,'{}'::jsonb,?)",
   UUID.randomUUID(),actor.cell(),actor.facility(),aggregateType,aggregateId,action,from,to,version,actor.id(),command,
   sha(aggregateType+aggregateId+action+version+"{}"));
 }

 /** Generic row mapper: snake_case to camelCase, arrays to lists, jsonb parsed, scope columns hidden. */
 public Map<String,Object> row(ResultSet rs)throws SQLException{
  ResultSetMetaData md=rs.getMetaData();
  Map<String,Object> out=new LinkedHashMap<>();
  for(int i=1;i<=md.getColumnCount();i++){
   String col=md.getColumnLabel(i);
   if(col.equals("cell_id")||col.equals("facility_id")||col.equals("total_count"))continue;
   Object v;String type=md.getColumnTypeName(i);
   switch(type){
    case "_text"->{Array a=rs.getArray(i);v=a==null?null:Arrays.asList((String[])a.getArray());}
    case "jsonb"->{String s=rs.getString(i);v=s==null?null:decode(s);}
    case "timestamptz"->{var t=rs.getObject(i,java.time.OffsetDateTime.class);v=t==null?null:t.toInstant().toString();}
    case "date"->{var t=rs.getDate(i);v=t==null?null:t.toLocalDate().toString();}
    case "bpchar"->{String s=rs.getString(i);v=s==null?null:s.trim();}
    default->v=rs.getObject(i);
   }
   out.put(camel(col),v);
  }
  if("FINANCIAL".equals(out.get("domain"))&&out.containsKey("metricVersion"))
   for(String field:List.of("numerator","denominator","value"))
    if(out.get(field) instanceof java.math.BigDecimal amount)out.put(field,amount.toPlainString());
  redactSuppressed(out);
  return out;
 }
 /** Removes what could reveal the size of a group that is too small to show. */
 static void redactSuppressed(Map<String,Object> row){
  if("SUPPRESSED".equals(row.get("state"))&&row.containsKey("cohortSize")){
   row.put("cohortSize",null);
   row.put("unknownCount",null);
   row.put("sourceWatermark",null);
  }
 }
 static String camel(String s){
  StringBuilder b=new StringBuilder();boolean up=false;
  for(char c:s.toCharArray()){if(c=='_')up=true;else{b.append(up?Character.toUpperCase(c):c);up=false;}}
  return b.toString();
 }
 public List<Map<String,Object>> rows(String sql,Object...args){return jdbc.query(sql,(rs,n)->row(rs),args);}
 /** Exactly one row, or not_found. A row that the row rules hide counts as not found. */
 public Map<String,Object> one(String sql,Object...args){
  List<Map<String,Object>> r=rows(sql,args);
  if(r.size()!=1)throw new Violation("not_found");
  return r.getFirst();
 }
 public Map<String,Object> pageOf(List<Map<String,Object>> items,int page,int size,long total){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("items",items);m.put("page",page);m.put("size",size);m.put("total",total);
  return m;
 }
 public static Map<String,Object> m(Object...kv){
  Map<String,Object> out=new LinkedHashMap<>();
  for(int i=0;i<kv.length;i+=2)out.put((String)kv[i],kv[i+1]);
  return out;
 }
 public static java.sql.Array arr(java.sql.Connection c,Collection<String> v)throws SQLException{
  return c.createArrayOf("text",v.toArray());
 }
}
