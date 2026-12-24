package org.medicuria.nutrition;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.Array;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.time.ZoneId;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.medicuria.nutrition.domain.Domain.*;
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
 /**
  * Deployment values that stand in for the governed facility settings allergy_max_age_hours and meal_window_minutes until a second person approves
  * one (backward compatibility). Both are optional; without a seed or an approved value the safety check refuses with setting_not_approved.
  */
 private final Map<String,Long> seeds=new HashMap<>();
 private final FacilityZones zones;
 private static final ThreadLocal<Optional<ZoneId>> ZONE=ThreadLocal.withInitial(Optional::empty);
 private final String expectedRole;

 @org.springframework.beans.factory.annotation.Autowired public Db(JdbcTemplate jdbc,JsonMapper json,PlatformTransactionManager manager,Clock clock,
   @Value("${medicuria.nutrition.db-runtime-role}")String role,
   @Value("${medicuria.nutrition.allergy-max-age-hours:#{null}}")Long allergyHours,
   @Value("${medicuria.nutrition.meal-window-minutes:#{null}}")Long mealWindowMinutes,
   @Value("${medicuria.nutrition.facility-zone}")String zone){
  this(jdbc,json,manager,clock,role,allergyHours,mealWindowMinutes,FacilityZones.from(System.getenv(),"MEDICURIA_NUTRITION_",zone,clock));
 }
 public Db(JdbcTemplate jdbc,JsonMapper json,PlatformTransactionManager manager,Clock clock,String role,long allergyHours,long mealWindowMinutes,String zone){
  this(jdbc,json,manager,clock,role,Long.valueOf(allergyHours),Long.valueOf(mealWindowMinutes),FacilityZones.from(System.getenv(),"MEDICURIA_NUTRITION_",zone,clock));
 }
 /** Refuses to start with any database role other than the restricted runtime role, or with a time limit outside its range. */
 public Db(JdbcTemplate jdbc,JsonMapper json,PlatformTransactionManager manager,Clock clock, String role, Long allergyHours, Long mealWindowMinutes, FacilityZones zones){
  if(!"medicuria_nutrition_runtime".equals(role))throw new IllegalStateException("nutrition_db_role_must_be_least_privileged");
  this.jdbc=jdbc;this.json=json;this.tx=new TransactionTemplate(manager);this.clock=clock;this.expectedRole=role;
  if(allergyHours!=null&&(allergyHours<1||allergyHours>72))throw new IllegalStateException("allergy_max_age_out_of_range");
  if(mealWindowMinutes!=null&&(mealWindowMinutes<15||mealWindowMinutes>720))throw new IllegalStateException("meal_window_out_of_range");
  if(allergyHours!=null)seeds.put("allergy_max_age_hours",allergyHours);
  if(mealWindowMinutes!=null)seeds.put("meal_window_minutes",mealWindowMinutes);
  this.zones=zones;
 }
 Long settingSeed(String key){return seeds.get(key);}

 /**
  * Runs work in one transaction limited to the caller's installation and facility by row-level security. A database role that could bypass row-level
  * security is refused.
  */
 public <T> T scoped(Actor actor,Supplier<T> op){
  // The zone is read before the transaction, so no database lock waits for M02.
  Optional<ZoneId> outer=ZONE.get();
  if(!org.springframework.transaction.support.TransactionSynchronizationManager.isActualTransactionActive())ZONE.set(zones.read(actor.cell(),actor.facility()));
  try{
  return Objects.requireNonNull(tx.execute(t->{
   // One round trip: the role check and the transaction-local scope together (they were 4 separate queries per transaction).
   java.util.Map<String,Object> gate=jdbc.queryForMap("SELECT (SELECT rolcanlogin AND NOT rolinherit AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication FROM pg_roles WHERE rolname=current_user) AS safe,current_user::text AS principal,"+
    "set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true)",actor.cell().toString(),actor.facility().toString());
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
   jdbc.update("INSERT INTO medicuria_nutrition.command_idempotency(cell_id,facility_id,actor_id,command_id,request_hash) "+
    "VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING",actor.cell(),actor.facility(),actor.id(),commandId,hash);
   Map<String,Object> row=jdbc.queryForMap("SELECT request_hash,response::text AS response,http_status FROM "+
    "medicuria_nutrition.command_idempotency WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? FOR UPDATE",
    actor.cell(),actor.facility(),actor.id(),commandId);
   if(!hash.equals(row.get("request_hash").toString().trim()))throw new Violation("idempotency_collision");
   if(row.get("response")!=null)return new Reply(((Number)row.get("http_status")).intValue(),decode((String)row.get("response")));
   Reply reply;
   try{reply=body.get();}
   catch(CommittedRejection r){
    Map<String,Object> err=new LinkedHashMap<>();err.put("error",r.code());err.put("details",r.details());
    reply=new Reply(409,err);
   }
   jdbc.update("UPDATE medicuria_nutrition.command_idempotency SET response=?::jsonb,http_status=? "+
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
  jdbc.update("INSERT INTO medicuria_nutrition.audit_events(event_id,cell_id,facility_id,aggregate_type,aggregate_id,"+
   "action,from_status,to_status,aggregate_version,actor_id,command_id,details,digest) VALUES (?,?,?,?,?,?,?,?,?,?,?,?::jsonb,?)",
   id,actor.cell(),actor.facility(),aggregateType,aggregateId,action,from,to,version,actor.id(),command,d,
   sha(aggregateType+aggregateId+action+version+d));
  jdbc.update("INSERT INTO medicuria_nutrition.outbox(event_id,cell_id,facility_id,event_type,aggregate_id,payload) "+
   "VALUES (?,?,?,?,?,?::jsonb)",id,actor.cell(),actor.facility(),"m26."+aggregateType.toLowerCase()+"."+action.toLowerCase(),
   aggregateId,encode(Map.of("aggregateId",aggregateId.toString(),"type",aggregateType,"action",action,
   "status",to,"version",version)));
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
  return out;
 }
 static String camel(String s){
  StringBuilder b=new StringBuilder();boolean up=false;
  for(char c:s.toCharArray()){if(c=='_')up=true;else{b.append(up?Character.toUpperCase(c):c);up=false;}}
  return b.toString();
 }
 public List<Map<String,Object>> rows(String sql,Object...args){return jdbc.query(sql,(rs,n)->row(rs),args);}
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
