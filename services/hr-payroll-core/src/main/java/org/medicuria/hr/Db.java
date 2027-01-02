package org.medicuria.hr;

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
import java.util.function.UnaryOperator;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.medicuria.hr.domain.Domain.*;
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
 /** The facility time zone belongs to M02 (M02-S05); the deployment value MEDICURIA_HR_FACILITY_ZONE is only the fallback. */
 final FacilityZones zones;
 private final ThreadLocal<Optional<ZoneId>> current=new ThreadLocal<>();
 private final String expectedRole;
 /** Deployment values that stand in for a governed facility setting until a second person approves one (backward compatibility). */
 private final Map<String,Long> seeds=new java.util.concurrent.ConcurrentHashMap<>();
 void seed(String key,Long value){if(value!=null)seeds.put(key,value);}
 Long settingSeed(String key){return seeds.get(key);}

 @org.springframework.beans.factory.annotation.Autowired
 public Db(JdbcTemplate jdbc,JsonMapper json,PlatformTransactionManager manager,Clock clock,
   @Value("${medicuria.hr.db-runtime-role}")String role,
   @Value("${medicuria.hr.facility-zone:}")String zone){
  this(jdbc,json,manager,clock,role,FacilityZones.from(System.getenv(),"MEDICURIA_HR_",zone,clock));
 }
 public Db(JdbcTemplate jdbc,JsonMapper json,PlatformTransactionManager manager,Clock clock,String role,FacilityZones zones){
  if(!"medicuria_hr_runtime".equals(role))throw new IllegalStateException("hr_db_role_must_be_least_privileged");
  this.jdbc=jdbc;this.json=json;this.tx=new TransactionTemplate(manager);this.clock=clock;this.expectedRole=role;
  this.zones=zones;
 }
 /** The zone of the actor's facility, read before any transaction. Without one the work that needs a zone stops; none is guessed. */
 public ZoneId zone(Actor a){return zones.read(a.cell(),a.facility()).orElseThrow(()->new Violation("facility_zone_not_configured"));}
 /** Inside {@link #scoped}: the zone resolved for that actor before the transaction opened. */
 ZoneId zone(){
  Optional<ZoneId> z=current.get();
  if(z==null)throw new IllegalStateException("facility_zone_outside_scope");
  return z.orElseThrow(()->new Violation("facility_zone_not_configured"));
 }

 /** Inside {@link #scoped}: the id of the hospital's zone for a figure that is shown even while no zone is set (UTC then). */
 String zoneIdOrUtc(){
  Optional<ZoneId> z=current.get();
  return z==null?"UTC":z.map(ZoneId::getId).orElse("UTC");
 }

 /** Runs op in one transaction limited to the actor's hospital. The time zone is read before the transaction opens, because that may be a network call. */
 public <T> T scoped(Actor actor,Supplier<T> op){
  Optional<ZoneId> outer=current.get();
  current.set(outer!=null?outer:zones.read(actor.cell(),actor.facility()));
  try{return inScope(actor,op);}finally{if(outer==null)current.remove();}
 }
 /** Checks the database login and sets the scope for this transaction only, then runs op. A login that could bypass the row rules is refused. */
 private <T> T inScope(Actor actor,Supplier<T> op){
  return Objects.requireNonNull(tx.execute(t->{
   // One round trip: the role check and the transaction-local scope together (they were 6 separate queries per transaction).
   // authenticated actor for the database-level maker-checker triggers (V002); transaction-local like the scope
   // The director reads every staff file; Human Resources follows the hospital's setting, occupational health its own right (V1554).
   String files=actor.grants().contains("m24:staff_private_read")&&!actor.humanResources()?"on":"off";
   java.util.Map<String,Object> gate=jdbc.queryForMap("SELECT (SELECT rolcanlogin AND NOT rolinherit AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication FROM pg_roles WHERE rolname=current_user) AS safe,current_user::text AS principal,"+
    "set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true),set_config('medicuria.actor',?,true),set_config('medicuria.hr_conf','off',true),set_config('medicuria.hr_exposure_job',?,true),set_config('medicuria.hr_private_files',?,true),"+
    "set_config('medicuria.hr_leader_jobs',?,true),set_config('medicuria.hr_leave_side',?,true),set_config('medicuria.hr_stand_in',?,true)",actor.cell().toString(),actor.facility().toString(),actor.id().toString(),exposureJob(actor),files,
    String.join(",",actor.leaderJobs()),leaveSide(actor),String.join(",",actor.standsInFor()));
   Boolean safe=(Boolean)gate.get("safe");String principal=(String)gate.get("principal");
   if(!expectedRole.equals(principal)||!Boolean.TRUE.equals(safe))throw new Violation("database_role_denied");
   // Confidential files stay hidden until the scope above is set: the hospital's own setting is only readable inside it. Asked in the
   // same statement as the scope, the setting was never found and "hide from HR" had no effect.
   if(confidentialAllowed(actor))jdbc.queryForObject("SELECT set_config('medicuria.hr_conf','on',true)",String.class);
   return op.get();
  }));
 }

 /** The job a person holds for blood exposure reports. The database opens them only when the hospital's setting names that job (V1555). */
 private static String exposureJob(Actor a){
  boolean medical=a.grants().contains("m24:exposure_treat"),hr=a.approvesAsHr();
  return medical&&hr?"BOTH":medical?"MEDICAL_DIRECTOR":hr?"HR":"none";
 }
 /** For which side this person decides leave by their own rights. The database asks for one of them, a department they lead, or a stand-in (V1571). */
 private static String leaveSide(Actor a){
  boolean hr=a.grants().contains("m24:leave_decide"),director=a.grants().contains("m24:department_head_manage");
  return hr&&director?"HR,DIRECTOR":hr?"HR":director?"DIRECTOR":"";
 }
 /** Facility setting hr_occupational_health_visible_to_hr (default 1, owner decision 2026-12-19): when on, Human Resources (staff_manage or
  *  staff_approve; a colleague's plain staff_read is not HR, 22 December 2026)
  *  opens confidential staff records and occupational-health entries. Read inside the scoped transaction (facility RLS applies). */
 boolean hrSeesConfidential(){
  List<String> v=jdbc.queryForList("SELECT value::text FROM medicuria_hr.facility_settings WHERE setting_key='hr_occupational_health_visible_to_hr'",String.class);
  return v.isEmpty()||!"0".equals(v.getFirst().replace("\"","").trim());
 }
 boolean confidentialAllowed(Actor actor){
  return actor.grants().contains("m24:confidential_read")||(actor.humanResources()&&hrSeesConfidential());
 }

 String encode(Object o){return json.writeValueAsString(o);}
 /** Serializes badge lifecycle and gate crossings, including the first visit before a row exists. */
 void lockAttendance(UUID employee){
  jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?::text,0))",employee.toString());
 }
 /** Inside the scope: this transaction also reads staff records that were removed (V1570). Only the removal itself and the closing of its sign-in ask for it. */
 void seeRemoved(){jdbc.queryForObject("SELECT set_config('medicuria.hr_removed','on',true)",String.class);}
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
  return command(actor,commandId,kind,request,body,UnaryOperator.identity());
 }
 /** {@code receipt} maps the reply to what is stored for replays, so a one-time secret reaches only the first caller. */
 Reply command(Actor actor,UUID commandId,String kind,Object request,Supplier<Reply> body,UnaryOperator<Reply> receipt){
  if(commandId==null)throw new Violation("idempotency_key_required");
  String hash=sha(kind+"|"+encode(request));
  return scoped(actor,()->{
   jdbc.update("INSERT INTO medicuria_hr.command_idempotency(cell_id,facility_id,actor_id,command_id,request_hash) "+
    "VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING",actor.cell(),actor.facility(),actor.id(),commandId,hash);
   Map<String,Object> row=jdbc.queryForMap("SELECT request_hash,response::text AS response,http_status FROM "+
    "medicuria_hr.command_idempotency WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? FOR UPDATE",
    actor.cell(),actor.facility(),actor.id(),commandId);
   if(!hash.equals(row.get("request_hash").toString().trim()))throw new Violation("idempotency_collision");
   if(row.get("response")!=null)return new Reply(((Number)row.get("http_status")).intValue(),decode((String)row.get("response")));
   Reply reply=body.get();
   jdbc.update("UPDATE medicuria_hr.command_idempotency SET response=?::jsonb,http_status=? "+
    "WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",encode(receipt.apply(reply).body()),reply.status(),
    actor.cell(),actor.facility(),actor.id(),commandId);
   return reply;
  });
 }

 /** Immutable audit event plus privacy-minimal outbox event (ids, status and version only). */
 public void audit(Actor actor,UUID command,String aggregateType,UUID aggregateId,String action,
   String from,String to,long version,Map<String,Object> details){
  UUID id=UUID.randomUUID();
  String d=encode(new TreeMap<>(details));
  jdbc.update("INSERT INTO medicuria_hr.audit_events(event_id,cell_id,facility_id,aggregate_type,aggregate_id,"+
   "action,from_status,to_status,aggregate_version,actor_id,command_id,details,digest) VALUES (?,?,?,?,?,?,?,?,?,?,?,?::jsonb,?)",
   id,actor.cell(),actor.facility(),aggregateType,aggregateId,action,from,to,version,actor.id(),command,d,
   sha(aggregateType+aggregateId+action+version+d));
  jdbc.update("INSERT INTO medicuria_hr.outbox(event_id,cell_id,facility_id,event_type,aggregate_id,payload) "+
   "VALUES (?,?,?,?,?,?::jsonb)",id,actor.cell(),actor.facility(),"m24."+aggregateType.toLowerCase()+"."+action.toLowerCase(),
   aggregateId,encode(Map.of("aggregateId",aggregateId.toString(),"type",aggregateType,"action",action,
   "status",to,"version",version)));
 }

 /** Somebody read the private part of another person's staff file: who, whose and which parts, never the values. */
 void auditPrivateRead(Actor a,UUID staff,String parts){
  audit(a,UUID.randomUUID(),"STAFFPRIVATE",staff!=null?staff:a.id(),"READ_PRIVATE",null,"READ",1,Map.of("parts",parts,"scope",staff!=null?"PERSON":"LIST"));
 }
 /** The staff record is the caller's own. */
 boolean ownRecord(UUID staff){return !rows("SELECT 1 AS own FROM medicuria_hr.self_staff() WHERE id=?",staff).isEmpty();}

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
