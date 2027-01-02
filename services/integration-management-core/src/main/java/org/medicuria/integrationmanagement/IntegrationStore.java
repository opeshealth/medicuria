package org.medicuria.integrationmanagement;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.*;
import java.util.*;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.DoubleSupplier;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;
import static org.medicuria.integrationmanagement.IntegrationApplication.*;

/**
 * Database side of exchange with other organisations. Every query runs with the cell and facility of the signed-in person set for the row rules. A
 * change, its audit record and its outbox event are written in one transaction, and the same idempotency key returns the first answer instead of doing
 * the work twice. Whoever created a partner, an interface or a mapping cannot approve it.
 */
@Component
public class IntegrationStore{
 public record Reply(int status,Object body){}
 public record Partner(String partnerCode,String partnerType){}
 public record ApiProduct(String apiCode,String apiVersion,String contractSha256){}
 public record DeveloperApp(UUID partnerId,UUID apiProductId,String appCode){}
 public record Mapping(String mapCode,String mapVersion,String contractSha256,
                       String sourceSystem,String targetSystem){}
 public record Ingest(UUID partnerId,UUID externalEventId,String eventType,
                      String payloadSha256,UUID sourceProofId){}
 public record Replay(UUID messageId,String reasonCode){}
 /** Drawing 15 Renew secret (V403): the reference of the new secret in the hospital's secret store, never the secret. */
 public record CredentialRotation(String credentialRef,String reason){}
 public record Version(long expectedVersion,UUID proofId){}
 public record Decision(long expectedVersion,boolean approve){}
 public record EventType(String eventType,String direction,UUID mappingVersionId,String adapterCode){}
 public record Dispatch(UUID replayId){}
 public record DeadLetterDecision(long expectedVersion,String resolution){}
 public record ScheduleRequest(UUID replayId,Long deadlineSeconds){}
 public record RunRequest(Integer limit){}
 /** Tries of one delivery where the hospital chose nothing (setting delivery_max_attempts); the database takes no more than MOST_ATTEMPTS (V404). */
 public static final int MAX_ATTEMPTS=3,MOST_ATTEMPTS=12;
 private static final Set<String> TABLES=Set.of("partners","api_products","developer_apps",
  "mapping_versions","messages","replay_requests","event_types","delivery_attempts","dead_letters","delivery_schedules","developer_app_credentials");
 private final Map<String,OutboundAdapter> adapters=new HashMap<>();
 private final JdbcTemplate jdbc;private final JsonMapper json;private final TransactionTemplate tx;
 private final String role;
 public record Retry(long baseSeconds,long capSeconds,long leaseSeconds,long defaultDeadlineSeconds){
  public Retry{
   if(baseSeconds<1||capSeconds<baseSeconds||leaseSeconds<1||defaultDeadlineSeconds<1
     ||defaultDeadlineSeconds>MAX_DEADLINE_SECONDS)throw new IllegalArgumentException("m35_retry_config");
  }
  public static Retry defaults(){return new Retry(30,900,60,3600);}
 }
 public static final long MAX_DEADLINE_SECONDS=86400;
 private final Clock clock;private final Retry retry;private final DoubleSupplier jitter;
 public IntegrationStore(JdbcTemplate jdbc,JsonMapper json,PlatformTransactionManager manager,String role){
  this(jdbc,json,manager,role,List.of());
 }
 public IntegrationStore(JdbcTemplate jdbc,JsonMapper json,PlatformTransactionManager manager,
   String role,List<OutboundAdapter> registered){
  this(jdbc,json,manager,role,registered,Clock.systemUTC(),Retry.defaults(),
   ()->ThreadLocalRandom.current().nextDouble());
 }
 @Autowired public IntegrationStore(JdbcTemplate jdbc,JsonMapper json,PlatformTransactionManager manager,
   @Value("${medicuria.integrations.role}")String role,org.springframework.beans.factory.ObjectProvider<OutboundAdapter> registered,Clock clock,
   @Value("${medicuria.integrations.retry.base-seconds:30}")long base,
   @Value("${medicuria.integrations.retry.cap-seconds:900}")long cap,
   @Value("${medicuria.integrations.retry.lease-seconds:60}")long lease,
   @Value("${medicuria.integrations.retry.default-deadline-seconds:3600}")long deadline){
  this(jdbc,json,manager,role,registered.orderedStream().toList(),clock,new Retry(base,cap,lease,deadline),
   ()->ThreadLocalRandom.current().nextDouble());
 }
 public IntegrationStore(JdbcTemplate jdbc,JsonMapper json,PlatformTransactionManager manager,
   String role,List<OutboundAdapter> registered,Clock clock,Retry retry,DoubleSupplier jitter){
  if(!"medicuria_integration_runtime".equals(role))throw new IllegalStateException("m35_restricted_role_required");
  this.jdbc=jdbc;this.json=json;this.role=role;this.tx=new TransactionTemplate(manager);
  this.clock=clock;this.retry=retry;this.jitter=jitter;
  for(OutboundAdapter x:registered)if(adapters.put(code(x.code()),x)!=null)
   throw new IllegalStateException("m35_duplicate_adapter");
 }
 public static String sha(String x){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
   .digest(x.getBytes(StandardCharsets.UTF_8)));}
  catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }
 public static String code(String value){
  if(value==null||!value.matches("[A-Z][A-Z0-9_]{1,63}"))throw new Problem("invalid_code");
  return value;
 }
 public static String hex(String value){
  if(value==null||!value.matches("[0-9a-f]{64}"))throw new Problem("invalid_sha256");
  return value;
 }
 private String encode(Object o){return json.writeValueAsString(o);}
 private Object decode(String t){return json.readValue(t,Object.class);}
 /**
  * Runs work in one transaction limited to the caller's installation and facility by row-level security. The connected role is checked every time: a
  * role that could bypass row-level security is refused.
  */
 public <T>T scoped(Actor a,Supplier<T> work){
  return Objects.requireNonNull(tx.execute(t->{
   String current=jdbc.queryForObject("SELECT current_user",String.class);
   Boolean safe=jdbc.queryForObject("SELECT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls "+
    "AND NOT rolinherit AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication "+
    "FROM pg_roles WHERE rolname=current_user",Boolean.class);
   if(!role.equals(current)||!Boolean.TRUE.equals(safe))throw new Problem("db_role_denied");
   jdbc.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,a.cell().toString());
   jdbc.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,a.facility().toString());
   return work.get();
  }));
 }
 /** Runs a write once per idempotency key, in one transaction. A repeat gets the stored answer; the same key with other content is refused. */
 private Reply command(Actor a,UUID key,String op,Object request,Supplier<Reply> work){
  if(key==null)throw new Problem("idempotency_key_required");
  String digest=sha(op+"|"+encode(request));
  return scoped(a,()->{
   jdbc.update("INSERT INTO medicuria_integration.commands(cell_id,facility_id,actor_id,command_id,"+
    "request_hash) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING",
    a.cell(),a.facility(),a.id(),key,digest);
   var row=jdbc.queryForMap("SELECT request_hash,response::text AS response,http_status "+
    "FROM medicuria_integration.commands WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? FOR UPDATE",
    a.cell(),a.facility(),a.id(),key);
   if(!digest.equals(row.get("request_hash")))throw new Problem("idempotency_collision");
   if(row.get("http_status")!=null)return new Reply(((Number)row.get("http_status")).intValue(),
    decode((String)row.get("response")));
   Reply out=work.get();
   jdbc.update("UPDATE medicuria_integration.commands SET response=?::jsonb,http_status=? "+
    "WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",
    encode(out.body()),out.status(),a.cell(),a.facility(),a.id(),key);
   return out;
  });
 }
 /** Reads one record of this facility and locks it. The table name is checked against a fixed list. */
 private Map<String,Object> row(Actor a,String table,UUID id){
  if(!Set.of("partners","api_products","developer_apps","mapping_versions","messages",
   "replay_requests","event_types","dead_letters").contains(table))throw new Problem("invalid_collection");
  try{return jdbc.queryForMap("SELECT * FROM medicuria_integration."+table+
   " WHERE cell_id=? AND facility_id=? AND id=? FOR UPDATE",a.cell(),a.facility(),id);
  }catch(EmptyResultDataAccessException e){throw new Problem("not_found");}
 }
 private void version(Map<String,Object> row,long expected){
  if(expected<1||((Number)row.get("version")).longValue()!=expected)
   throw new Problem("stale_version");
 }
 private Reply reply(int status,UUID id,String state,long version){
  return new Reply(status,Map.of("id",id.toString(),"status",state,"version",version));
 }
 /** Writes the audit row and the outbox row of one step, in the transaction of that step. */
 private void audit(Actor a,UUID key,String type,UUID id,String op,long version){
  UUID event=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_integration.audit_events(id,cell_id,facility_id,type,"+
   "aggregate_id,action,version,actor_id,command_id) VALUES(?,?,?,?,?,?,?,?,?)",
   event,a.cell(),a.facility(),type,id,op,version,a.id(),key);
  jdbc.update("INSERT INTO medicuria_integration.outbox(id,cell_id,facility_id,aggregate_id,event_type,"+
   "payload) VALUES(?,?,?,?,?,?::jsonb)",event,a.cell(),a.facility(),id,"m35."+type+"."+op,
   encode(Map.of("id",id.toString(),"version",version,"action",op)));
 }
 /** The proof must be for exactly this partner and message, be valid now, not revoked, and not come from the caller. */
 private void proof(Actor a,UUID id,String kind,String code,UUID event,String payload,String eventType){
  if(id==null)throw new Problem("proof_unavailable");
  jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?::text,35))",id.toString());
  var matches=jdbc.queryForList("SELECT proof_id FROM medicuria_integration.partner_proofs "+
   "WHERE cell_id=? AND facility_id=? AND proof_id=? AND proof_type=? AND partner_code=? "+
   "AND source_event_id IS NOT DISTINCT FROM ?::uuid "+
   "AND source_payload_sha256 IS NOT DISTINCT FROM ?::char(64) "+
   "AND source_event_type IS NOT DISTINCT FROM ?::varchar "+
   "AND external_actor<>? AND revoked_at IS NULL "+
   "AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp()",
   a.cell(),a.facility(),id,kind,code,event,payload,eventType,a.id());
  if(matches.size()!=1)throw new Problem("proof_unavailable");
 }
 public List<Map<String,Object>> list(Actor a,String table,int limit){
  a.require("m35:read");
  if(!TABLES.contains(table)||limit<1||limit>100)throw new Problem("invalid_collection");
  return scoped(a,()->jdbc.queryForList("SELECT * FROM medicuria_integration."+table+
   " WHERE cell_id=? AND facility_id=? ORDER BY created_at DESC,id LIMIT ?",
    a.cell(),a.facility(),limit));
 }
 /** Per-facility settings (V008). No row means the deployment default. The database takes at most twelve tries of one delivery (V404). */
 public record SettingChange(Object value,Long expectedVersion,String reason){}
 /** The settings a hospital can change here, with their defaults and limits. */
 private List<SettingSpec> specs(){
  return List.of(
   SettingSpec.number("retry_base_seconds","Seconds before the first delivery retry","Secondes avant la première reprise de livraison",retry.baseSeconds(),1,3600),
   SettingSpec.number("retry_cap_seconds","Longest wait between delivery retries, in seconds","Attente maximale entre deux reprises, en secondes",retry.capSeconds(),1,21600),
   SettingSpec.number("default_deadline_seconds","Delivery deadline when none is given, in seconds","Délai de livraison par défaut, en secondes",retry.defaultDeadlineSeconds(),60,MAX_DEADLINE_SECONDS),
   SettingSpec.number("delivery_max_attempts","Tries before a message stops and waits for a person","Essais avant qu’un message s’arrête et attende une personne",MAX_ATTEMPTS,1,MOST_ATTEMPTS),
   SettingSpec.codes("partner_types","Partner types","Types de partenaire",24,Set.of(),"HOSPITAL","Hospital","Hôpital","LABORATORY","Laboratory","Laboratoire",
    "PAYER","Payer","Payeur","GOVERNMENT","Government","Administration","VENDOR","Vendor","Fournisseur"),
   // V405: the second person of each step. Access of an application and the reference of its key are no choice.
   SettingSpec.number("partner_needs_second_person","A partner is verified and enabled by other people than the one who registered it (if not, the same person may)",
    "Un partenaire est vérifié et activé par d’autres personnes que celle qui l’a enregistré (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("api_publish_needs_second_person","An interface is published by another person than its author (if not, the same person may)",
    "Une interface est publiée par une autre personne que son auteur (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("mapping_needs_second_person","A translation of fields is validated and approved by other people than its author (if not, the same person may)",
    "Une correspondance de champs est validée et approuvée par d’autres personnes que son auteur (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("message_review_needs_second_person","A message held aside is accepted by another person than the one who received it (if not, the same person may)",
    "Un message mis en attente est accepté par une autre personne que celle qui l’a reçu (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("replay_review_needs_second_person","Sending a message again is approved by another person than the one who asked (if not, the same person may)",
    "Le renvoi d’un message est approuvé par une autre personne que celle qui l’a demandé (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("event_type_needs_second_person","A kind of message is put in use or taken out of use by another person than its author (if not, the same person may)",
    "Un type de message est mis en service ou retiré par une autre personne que son auteur (sinon, la même personne peut le faire)",1,0,1),
   SettingSpec.number("dead_letter_needs_second_person","An undelivered message is settled by another person than the one who recorded it (if not, the same person may)",
    "Un message non remis est traité par une autre personne que celle qui l’a enregistré (sinon, la même personne peut le faire)",1,0,1));
 }
 private Map<String,Map<String,Object>> settingRows(){
  Map<String,Map<String,Object>> rows=new HashMap<>();
  for(var r:jdbc.queryForList("SELECT setting_key,value::text AS value,version FROM medicuria_integration.facility_settings"))rows.put((String)r.get("setting_key"),r);
  return rows;
 }
 /** Values in force for the facility of the current transaction (row level security). */
 private Map<String,Object> inForce(){
  Map<String,Object> out=new HashMap<>();var rows=settingRows();
  for(SettingSpec s:specs())out.put(s.key(),rows.containsKey(s.key())?s.check(decode((String)rows.get(s.key()).get("value"))):s.fallback());
  return out;
 }
 public Map<String,Object> settings(Actor a){if(!a.permissions().contains("m35:configure"))a.require("m35:read");return scoped(a,()->settingsView(a));}
 /** Every setting with its value, default and version. */
 private Map<String,Object> settingsView(Actor a){
  var rows=settingRows();List<Map<String,Object>> out=new ArrayList<>();
  for(SettingSpec s:specs()){
   var r=rows.get(s.key());
   Object value=r==null?s.fallback():decode((String)r.get("value"));long version=r==null?0:((Number)r.get("version")).longValue();
   Map<String,Object> one=new LinkedHashMap<>(s.view(value,s.fallback(),version));
   if(switchesOff(s.key(),value,0L)){
    var asked=jdbc.queryForList("SELECT requested_by,reason FROM medicuria_integration.second_person_off_requests WHERE setting_key=? AND base_version=?",s.key(),version);
    one.put("proposal",asked.isEmpty()?null:Map.of("proposed",0L,"reason",asked.getFirst().get("reason"),"mine",a.id().equals(asked.getFirst().get("requested_by")),"sendAgain",true));
   }
   out.add(one);
  }
  Map<String,Object> m=new LinkedHashMap<>();m.put("settings",out);m.put("canEdit",a.permissions().contains("m35:configure"));return m;
 }
 /** True when the hospital lets one person do both steps of this rule (V405). Call inside the transaction of the step. */
 private boolean oneMay(String setting){return ((Number)inForce().get(setting)).longValue()==0;}
 /** The activity log says when one person did both steps. */
 private static String how(String action,boolean alone){return alone?action+"_WITHOUT_SECOND_PERSON":action;}
 private static boolean switchesOff(String key,Object now,Object next){
  return key.endsWith("_needs_second_person")&&((Number)now).longValue()==1&&((Number)next).longValue()!=1;
 }
 private boolean anotherAsked(Actor a,String key,long version){
  return !jdbc.queryForList("SELECT 1 FROM medicuria_integration.second_person_off_requests WHERE setting_key=? AND base_version=? AND requested_by<>?",key,version,a.id()).isEmpty();
 }
 /**
  * Saves one setting, with a reason and its history. Needs m35:configure. The first wait may not be longer than the longest wait, and a screen that
  * shows an older version is refused. Switching a second person off is only asked by the first person (202); another person sends the same change.
  */
 public Reply changeSetting(Actor a,UUID key,String settingKey,SettingChange c){
  a.require("m35:configure");
  SettingSpec s=specs().stream().filter(x->x.key().equals(settingKey)).findFirst().orElseThrow(()->new Problem("not_found"));
  String reason=c==null||c.reason()==null?"":c.reason().strip();
  if(c==null||c.expectedVersion()==null||c.expectedVersion()<0||reason.length()<5||reason.length()>300||reason.chars().anyMatch(x->x<32))throw new Problem("invalid_setting_value");
  Object value;
  try{value=s.check(c.value());}catch(IllegalArgumentException e){throw new Problem("invalid_setting_value");}
  return command(a,key,"FACILITY_SETTING|"+settingKey,c,()->{
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,135))::text","facility-settings|"+a.cell()+"|"+a.facility());
   var now=settingRows().get(settingKey);
   long version=now==null?0:((Number)now.get("version")).longValue();
   if(version!=c.expectedVersion())throw new Problem("stale_version");
   Map<String,Object> next=inForce();next.put(settingKey,value);
   if(((Number)next.get("retry_base_seconds")).longValue()>((Number)next.get("retry_cap_seconds")).longValue())throw new Problem("setting_order_invalid");
   String encoded=encode(value);
   UUID settingId=UUID.nameUUIDFromBytes((a.cell()+"|"+a.facility()+"|"+settingKey).getBytes(StandardCharsets.UTF_8));
   if(switchesOff(settingKey,now==null?s.fallback():decode((String)now.get("value")),value)&&!anotherAsked(a,settingKey,version)){
    if(jdbc.update("INSERT INTO medicuria_integration.second_person_off_requests(cell_id,facility_id,setting_key,base_version,reason,requested_by) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING",
      a.cell(),a.facility(),settingKey,version,reason,a.id())!=1)throw new Problem("second_person_required");
    audit(a,key,"facility_setting",settingId,"ASK_OFF",version+1);
    return new Reply(202,settingsView(a));
   }
   if(now==null)jdbc.update("INSERT INTO medicuria_integration.facility_settings(cell_id,facility_id,setting_key,value,updated_by) VALUES(?,?,?,?::jsonb,?)",
     a.cell(),a.facility(),settingKey,encoded,a.id());
   else jdbc.update("UPDATE medicuria_integration.facility_settings SET value=?::jsonb,version=version+1,updated_by=?,updated_at=clock_timestamp() WHERE setting_key=?",
     encoded,a.id(),settingKey);
   jdbc.update("INSERT INTO medicuria_integration.facility_setting_history(change_id,cell_id,facility_id,setting_key,version,previous_value,value,reason,actor_id,command_id) "+
    "VALUES(?,?,?,?,?,?::jsonb,?::jsonb,?,?,?)",UUID.randomUUID(),a.cell(),a.facility(),settingKey,version+1,now==null?null:now.get("value"),encoded,reason,a.id(),key);
   audit(a,key,"facility_setting",settingId,"CHANGE",version+1);
   return new Reply(200,settingsView(a));
  });
 }
 /** Registers a partner (hospital, laboratory, payer and so on). Needs m35:partner_create. Nothing is exchanged with it until it is verified and enabled. */
 public Reply partner(Actor a,UUID key,Partner req){
  a.require("m35:partner_create");
  if(req==null)throw new Problem("invalid_partner");
  return command(a,key,"CREATE_PARTNER",req,()->{
   String code=code(req.partnerCode()),type=code(req.partnerType());
   if(!SettingSpec.codesOf(inForce().get("partner_types")).contains(type))
    throw new Problem("invalid_partner_type");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_integration.partners(id,cell_id,facility_id,partner_code,"+
    "partner_type,created_by) VALUES(?,?,?,?,?,?)",id,a.cell(),a.facility(),code,type,a.id());
   audit(a,key,"partner",id,"CREATE",1);
   return reply(201,id,"PENDING",1);
  });
 }
 /**
  * Moves a partner to verified, enabled, suspended or retired, in that order. Verifying needs a proof of who the partner is and another person than its
  * author; enabling needs a third person. A suspended partner is enabled again in the same way: same right, same persons, same proof (V404).
  */
 public Reply partnerAction(Actor a,UUID key,UUID id,String op,Version req){
  String grant=switch(op){
   case "verify"->"m35:partner_verify";case "enable"->"m35:partner_enable";
   case "suspend","retire"->"m35:partner_suspend";
   default->throw new Problem("invalid_action");
  };
  a.require(grant);
  if(req==null)throw new Problem("invalid_version");
  return command(a,key,"PARTNER_"+op,List.of(id,req),()->{
   var p=row(a,"partners",id);version(p,req.expectedVersion());
   String before=(String)p.get("status"),next=switch(op){
    case "verify"->"VERIFIED";case "enable"->"ENABLED";
    case "suspend"->"SUSPENDED";case "retire"->"RETIRED";
    default->throw new Problem("invalid_action");
   };
   if(!((before.equals("PENDING")&&next.equals("VERIFIED"))||
    (before.equals("VERIFIED")&&next.equals("ENABLED"))||
    (before.equals("SUSPENDED")&&next.equals("ENABLED"))||
    (before.equals("ENABLED")&&next.equals("SUSPENDED"))||
    (before.equals("SUSPENDED")&&next.equals("RETIRED"))))
    throw new Problem("invalid_transition");
   boolean alone=switch(next){
    case "VERIFIED"->a.id().equals(p.get("created_by"));
    case "ENABLED"->a.id().equals(p.get("created_by"))||a.id().equals(p.get("verified_by"));
    default->false;
   };
   if(alone&&!oneMay("partner_needs_second_person"))throw new Problem("independent_checker_required");
   if("VERIFIED".equals(next)){
    proof(a,req.proofId(),"PARTNER_KYB",(String)p.get("partner_code"),null,null,null);
   }
   if("ENABLED".equals(next)){
    proof(a,(UUID)p.get("proof_id"),"PARTNER_KYB",(String)p.get("partner_code"),null,null,null);
   }
   String actorField=switch(next){
    case "VERIFIED"->"verified_by";case "ENABLED"->"enabled_by";
    case "SUSPENDED"->"suspended_by";default->"retired_by";
   };
   jdbc.update("UPDATE medicuria_integration.partners SET status=?,version=version+1,"+
    actorField+"=?,"+("VERIFIED".equals(next)?"proof_id=?,":"")+"updated_at=clock_timestamp() "+
    "WHERE cell_id=? AND facility_id=? AND id=?",
    "VERIFIED".equals(next)?
     new Object[]{next,a.id(),req.proofId(),a.cell(),a.facility(),id}:
     new Object[]{next,a.id(),a.cell(),a.facility(),id});
   audit(a,key,"partner",id,how(next,alone),req.expectedVersion()+1);
   return reply(200,id,next,req.expectedVersion()+1);
  });
 }
 /** Registers a version of an interface with the fingerprint of its contract, as a draft. Needs m35:api_create. */
 public Reply product(Actor a,UUID key,ApiProduct req){
  a.require("m35:api_create");
  if(req==null)throw new Problem("invalid_api");
  return command(a,key,"CREATE_PRODUCT",req,()->{
   code(req.apiCode());hex(req.contractSha256());
   if(req.apiVersion()==null||!req.apiVersion().matches("[A-Z0-9][A-Z0-9_.-]{0,63}"))
    throw new Problem("invalid_api_version");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_integration.api_products(id,cell_id,facility_id,api_code,"+
    "api_version,contract_sha256,created_by) VALUES(?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),req.apiCode(),req.apiVersion(),req.contractSha256(),a.id());
   audit(a,key,"api_product",id,"CREATE",1);
   return reply(201,id,"DRAFT",1);
  });
 }
 /** Publishes a draft interface. Needs m35:api_publish; another person than its author, unless the hospital chose otherwise (V405). */
 public Reply publish(Actor a,UUID key,UUID id,Version req){
  a.require("m35:api_publish");
  if(req==null)throw new Problem("invalid_version");
  return command(a,key,"PUBLISH_API",List.of(id,req),()->{
   var item=row(a,"api_products",id);version(item,req.expectedVersion());
   if(!"DRAFT".equals(item.get("status")))throw new Problem("invalid_transition");
   boolean alone=a.id().equals(item.get("created_by"));
   if(alone&&!oneMay("api_publish_needs_second_person"))throw new Problem("independent_checker_required");
   jdbc.update("UPDATE medicuria_integration.api_products SET status='PUBLISHED',version=version+1,"+
    "published_by=?,updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND id=?",
    a.id(),a.cell(),a.facility(),id);
   audit(a,key,"api_product",id,how("PUBLISH",alone),req.expectedVersion()+1);
   return reply(200,id,"PUBLISHED",req.expectedVersion()+1);
  });
 }
 /** Asks for access of an enabled partner to a published interface. Needs m35:app_request. No password or key is made here. */
 public Reply application(Actor a,UUID key,DeveloperApp req){
  a.require("m35:app_request");
  if(req==null||req.partnerId()==null||req.apiProductId()==null)throw new Problem("invalid_app");
  return command(a,key,"REQUEST_APP",req,()->{
   code(req.appCode());
   var partner=row(a,"partners",req.partnerId());
   if(!"ENABLED".equals(partner.get("status")))throw new Problem("partner_not_enabled");
   var product=row(a,"api_products",req.apiProductId());
   if(!"PUBLISHED".equals(product.get("status")))throw new Problem("api_not_published");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_integration.developer_apps(id,cell_id,facility_id,"+
    "partner_id,api_product_id,app_code,requested_by) VALUES(?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),req.partnerId(),req.apiProductId(),req.appCode(),a.id());
   audit(a,key,"developer_app",id,"REQUEST",1);
   return reply(201,id,"REQUESTED",1);
  });
 }
 /** Approves or suspends that access. Needs m35:app_review and never the person who asked. */
 public Reply appAction(Actor a,UUID key,UUID id,String op,Version req){
  a.require("m35:app_review");
  if(req==null)throw new Problem("invalid_version");
  return command(a,key,"APP_"+op,List.of(id,req),()->{
   var app=row(a,"developer_apps",id);version(app,req.expectedVersion());
   String before=(String)app.get("status"),next=switch(op){
    case "approve"->"APPROVED";case "suspend"->"SUSPENDED";
    default->throw new Problem("invalid_action");
   };
   if(!((before.equals("REQUESTED")&&next.equals("APPROVED"))||
    (before.equals("APPROVED")&&next.equals("SUSPENDED"))))throw new Problem("invalid_transition");
   if(a.id().equals(app.get("requested_by")))throw new Problem("independent_checker_required");
   if(next.equals("APPROVED")){
    if(!"ENABLED".equals(row(a,"partners",(UUID)app.get("partner_id")).get("status")))
     throw new Problem("partner_not_enabled");
    if(!"PUBLISHED".equals(row(a,"api_products",(UUID)app.get("api_product_id")).get("status")))
     throw new Problem("api_not_published");
   }
   jdbc.update("UPDATE medicuria_integration.developer_apps SET status=?,version=version+1,"+
    "reviewed_by=?,reviewed_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND id=?",
    next,a.id(),a.cell(),a.facility(),id);
   audit(a,key,"developer_app",id,next,req.expectedVersion()+1);
   return reply(200,id,next,req.expectedVersion()+1);
  });
 }
 /**
  * Renew secret (V403): the next credential generation of an APPROVED application, by its reference in the secret store; the previous
  * generation is revoked by the same row. Audit and outbox in the same transaction; the same Idempotency-Key replays the answer.
  * Never by the person who requested the application.
  */
 public Reply rotateCredential(Actor a,UUID key,UUID id,CredentialRotation req){
  a.require("m35:app_review");
  if(req==null||req.credentialRef()==null||!req.credentialRef().matches("[A-Za-z0-9._:/-]{8,160}")||req.reason()==null
   ||req.reason().strip().length()<5||req.reason().length()>300)throw new Problem("invalid_credential_rotation");
  return command(a,key,"APP_CREDENTIAL",List.of(id,req),()->{
   var app=row(a,"developer_apps",id);
   if(!"APPROVED".equals(app.get("status")))throw new Problem("invalid_transition");
   if(a.id().equals(app.get("requested_by")))throw new Problem("independent_checker_required");
   Integer last=jdbc.queryForObject("SELECT max(generation) FROM medicuria_integration.developer_app_credentials WHERE cell_id=? AND facility_id=? AND app_id=?",
    Integer.class,a.cell(),a.facility(),id);
   int gen=(last==null?0:last)+1;
   UUID cred=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_integration.developer_app_credentials(id,cell_id,facility_id,app_id,generation,credential_ref,revokes_generation,reason,rotated_by) "+
    "VALUES(?,?,?,?,?,?,?,?,?)",cred,a.cell(),a.facility(),id,gen,req.credentialRef(),gen==1?null:gen-1,req.reason().strip(),a.id());
   audit(a,key,"developer_app",id,"CREDENTIAL_ROTATED",gen);
   return new Reply(200,Map.of("id",id.toString(),"generation",gen,"revokedGeneration",gen==1?0:gen-1));
  });
 }
 /** Registers how the codes of one system translate to another, as a draft. Needs m35:mapping_create. */
 public Reply mapping(Actor a,UUID key,Mapping req){
  a.require("m35:mapping_create");
  if(req==null)throw new Problem("invalid_mapping");
  return command(a,key,"CREATE_MAPPING",req,()->{
   code(req.mapCode());code(req.sourceSystem());code(req.targetSystem());hex(req.contractSha256());
   if(req.mapVersion()==null||!req.mapVersion().matches("[A-Z0-9][A-Z0-9_.-]{0,63}"))
    throw new Problem("invalid_mapping_version");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_integration.mapping_versions(id,cell_id,facility_id,"+
    "map_code,map_version,contract_sha256,source_system,target_system,created_by) "+
    "VALUES(?,?,?,?,?,?,?,?,?)",id,a.cell(),a.facility(),req.mapCode(),req.mapVersion(),
    req.contractSha256(),req.sourceSystem(),req.targetSystem(),a.id());
   audit(a,key,"mapping",id,"CREATE",1);
   return reply(201,id,"DRAFT",1);
  });
 }
 /** Validates, then approves, a translation. Three different people, author, validator and approver, unless the hospital chose otherwise (V405). */
 public Reply mappingAction(Actor a,UUID key,UUID id,String op,Version req){
  a.require("validate".equals(op)?"m35:mapping_validate":"m35:mapping_approve");
  if(req==null)throw new Problem("invalid_version");
  return command(a,key,"MAPPING_"+op,List.of(id,req),()->{
   var m=row(a,"mapping_versions",id);version(m,req.expectedVersion());
   String before=(String)m.get("status"),next=switch(op){
    case "validate"->"VALIDATED";case "approve"->"APPROVED";
    default->throw new Problem("invalid_action");
   };
   if(!((before.equals("DRAFT")&&next.equals("VALIDATED"))||
    (before.equals("VALIDATED")&&next.equals("APPROVED"))))throw new Problem("invalid_transition");
   boolean alone=a.id().equals(m.get("created_by"))||(next.equals("APPROVED")&&a.id().equals(m.get("validated_by")));
   if(alone&&!oneMay("mapping_needs_second_person"))throw new Problem("independent_checker_required");
   String col=next.equals("VALIDATED")?"validated_by":"approved_by";
   jdbc.update("UPDATE medicuria_integration.mapping_versions SET status=?,version=version+1,"+
    col+"=? WHERE cell_id=? AND facility_id=? AND id=?",next,a.id(),a.cell(),a.facility(),id);
   audit(a,key,"mapping",id,how(next,alone),req.expectedVersion()+1);
   return reply(200,id,next,req.expectedVersion()+1);
  });
 }
 /** Receives a message of an enabled partner. Needs m35:message_ingest and a proof for exactly this content. It is held aside until a person reviews it. */
 public Reply ingest(Actor a,UUID key,Ingest req){
  a.require("m35:message_ingest");
  if(req==null||req.partnerId()==null||req.externalEventId()==null||req.sourceProofId()==null)
   throw new Problem("invalid_message");
  return command(a,key,"INGEST_MESSAGE",req,()->{
   code(req.eventType());hex(req.payloadSha256());
   var partner=row(a,"partners",req.partnerId());
   if(!"ENABLED".equals(partner.get("status")))throw new Problem("partner_not_enabled");
   proof(a,req.sourceProofId(),"SOURCE_MESSAGE",(String)partner.get("partner_code"),
    req.externalEventId(),req.payloadSha256(),req.eventType());
   registered(a,req.eventType(),"INBOUND");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_integration.messages(id,cell_id,facility_id,partner_id,"+
    "external_event_id,event_type,payload_sha256,source_proof_id,received_by) "+
    "VALUES(?,?,?,?,?,?,?,?,?)",id,a.cell(),a.facility(),req.partnerId(),
    req.externalEventId(),req.eventType(),req.payloadSha256(),req.sourceProofId(),a.id());
   audit(a,key,"message",id,"QUARANTINE",1);
   return reply(201,id,"QUARANTINED",1);
  });
 }
 /** Accepts a message that is held aside. Needs m35:message_review; another person than the one who received it, unless the hospital chose otherwise (V405). The proof is checked again. */
 public Reply reviewMessage(Actor a,UUID key,UUID id,Version req){
  a.require("m35:message_review");
  if(req==null)throw new Problem("invalid_version");
  return command(a,key,"REVIEW_MESSAGE",List.of(id,req),()->{
   var m=row(a,"messages",id);version(m,req.expectedVersion());
   if(!"QUARANTINED".equals(m.get("status")))throw new Problem("message_not_quarantined");
   boolean alone=a.id().equals(m.get("received_by"));
   if(alone&&!oneMay("message_review_needs_second_person"))throw new Problem("independent_checker_required");
   var partner=row(a,"partners",(UUID)m.get("partner_id"));
   if(!"ENABLED".equals(partner.get("status")))throw new Problem("partner_not_enabled");
   proof(a,(UUID)m.get("source_proof_id"),"SOURCE_MESSAGE",(String)partner.get("partner_code"),
    (UUID)m.get("external_event_id"),(String)m.get("payload_sha256"),(String)m.get("event_type"));
   jdbc.update("UPDATE medicuria_integration.messages SET status='ACCEPTED',"+
    "version=version+1,reviewed_by=? WHERE cell_id=? AND facility_id=? AND id=?",
    a.id(),a.cell(),a.facility(),id);
   audit(a,key,"message",id,how("ACCEPT",alone),req.expectedVersion()+1);
   return reply(200,id,"ACCEPTED",req.expectedVersion()+1);
  });
 }
 /** A request (q) whose planned tries ran out of time before the first one: nothing was sent, and it cannot be planned again. */
 private static final String NEVER_TRIED="(EXISTS (SELECT 1 FROM medicuria_integration.delivery_schedules s WHERE s.cell_id=q.cell_id "+
  "AND s.facility_id=q.facility_id AND s.replay_id=q.id AND s.status='EXPIRED') AND NOT EXISTS (SELECT 1 FROM medicuria_integration.delivery_attempts t "+
  "WHERE t.cell_id=q.cell_id AND t.facility_id=q.facility_id AND t.replay_id=q.id))";
 private boolean neverTried(Actor a,UUID replayId){
  return !jdbc.queryForList("SELECT 1 FROM medicuria_integration.replay_requests q WHERE q.cell_id=? AND q.facility_id=? AND q.id=? AND "+NEVER_TRIED,
   a.cell(),a.facility(),replayId).isEmpty();
 }
 /**
  * Is there another request of this message in one of these states? The caller holds the lock on the message, so two requests cannot pass together.
  * A request whose delivery failed for good no longer counts once a person advised sending the message again. One that
  * ran out of time before its first try does not count either.
  */
 private boolean askedElsewhere(Actor a,UUID message,UUID except,String... states){
  for(String state:states)if(!jdbc.queryForList("SELECT 1 FROM medicuria_integration.replay_requests q WHERE q.cell_id=? AND q.facility_id=? AND q.message_id=? "+
    "AND q.status=? AND q.id IS DISTINCT FROM ?::uuid AND NOT EXISTS (SELECT 1 FROM medicuria_integration.dead_letters d WHERE d.cell_id=q.cell_id "+
    "AND d.facility_id=q.facility_id AND d.replay_id=q.id AND d.resolution='REPLAY_RECOMMENDED') AND NOT "+NEVER_TRIED,
    a.cell(),a.facility(),message,state,except==null?null:except.toString()).isEmpty())return true;
  return false;
 }
 /** Asks to deliver a held message again, with a reason. Needs m35:replay_request. */
 public Reply replay(Actor a,UUID key,Replay req){
  a.require("m35:replay_request");
  if(req==null||req.messageId()==null)throw new Problem("invalid_replay");
  return command(a,key,"REQUEST_REPLAY",req,()->{
   code(req.reasonCode());
   var m=row(a,"messages",req.messageId());
   if(!"QUARANTINED".equals(m.get("status")))throw new Problem("message_not_quarantined");
   if(askedElsewhere(a,req.messageId(),null,"REQUESTED","APPROVED_PENDING_DELIVERY"))throw new Problem("replay_already_asked");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_integration.replay_requests(id,cell_id,facility_id,"+
    "message_id,reason_code,requested_by) VALUES(?,?,?,?,?,?)",
    id,a.cell(),a.facility(),req.messageId(),req.reasonCode(),a.id());
   audit(a,key,"replay",id,"REQUEST",1);
   return reply(201,id,"REQUESTED",1);
  });
 }
 /** Approves or refuses that request. Needs m35:replay_review; another person than the one who asked, unless the hospital chose otherwise (V405). An approval sends nothing by itself. */
 public Reply reviewReplay(Actor a,UUID key,UUID id,Decision req){
  a.require("m35:replay_review");
  if(req==null)throw new Problem("invalid_decision");
  return command(a,key,"REVIEW_REPLAY",List.of(id,req),()->{
   var r=row(a,"replay_requests",id);version(r,req.expectedVersion());
   if(!"REQUESTED".equals(r.get("status")))throw new Problem("invalid_transition");
   boolean alone=a.id().equals(r.get("requested_by"));
   if(alone&&!oneMay("replay_review_needs_second_person"))throw new Problem("independent_checker_required");
   var m=row(a,"messages",(UUID)r.get("message_id"));
   if(!"QUARANTINED".equals(m.get("status")))throw new Problem("message_not_quarantined");
   if(req.approve()){
    if(askedElsewhere(a,(UUID)r.get("message_id"),id,"APPROVED_PENDING_DELIVERY"))throw new Problem("replay_already_asked");
    var partner=row(a,"partners",(UUID)m.get("partner_id"));
    if(!"ENABLED".equals(partner.get("status")))throw new Problem("partner_not_enabled");
    proof(a,(UUID)m.get("source_proof_id"),"SOURCE_MESSAGE",
     (String)partner.get("partner_code"),(UUID)m.get("external_event_id"),
     (String)m.get("payload_sha256"),(String)m.get("event_type"));
   }
   String next=req.approve()?"APPROVED_PENDING_DELIVERY":"DENIED";
   jdbc.update("UPDATE medicuria_integration.replay_requests SET status=?,version=version+1,"+
    "reviewed_by=?,reviewed_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND id=?",
    next,a.id(),a.cell(),a.facility(),id);
   audit(a,key,"replay",id,how(next,alone),req.expectedVersion()+1);
   // An approval does not transmit, retry, or acknowledge a network message.
   return new Reply(200,Map.of("id",id.toString(),"status",next,
    "version",req.expectedVersion()+1,"dispatched",false,"credentialsIssued",false));
  });
 }

 private Map<String,Object> registered(Actor a,String eventType,String direction){
  var rows=jdbc.queryForList("SELECT * FROM medicuria_integration.event_types WHERE cell_id=? "+
   "AND facility_id=? AND event_type=? AND direction=? AND status='ACTIVE'",
   a.cell(),a.facility(),eventType,direction);
  if(rows.size()!=1)throw new Problem("event_type_not_registered");
  return rows.get(0);
 }
 /** Registers a kind of message, its direction and how it is translated and sent, as a draft. Needs m35:event_type_create. */
 public Reply eventType(Actor a,UUID key,EventType req){
  a.require("m35:event_type_create");
  if(req==null)throw new Problem("invalid_event_type");
  return command(a,key,"CREATE_EVENT_TYPE",req,()->{
   code(req.eventType());
   if(!Set.of("INBOUND","OUTBOUND").contains(req.direction()))throw new Problem("invalid_direction");
   if(req.adapterCode()!=null)code(req.adapterCode());
   if(req.mappingVersionId()!=null)row(a,"mapping_versions",req.mappingVersionId());
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_integration.event_types(id,cell_id,facility_id,event_type,"+
    "direction,mapping_version_id,adapter_code,created_by) VALUES(?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),req.eventType(),req.direction(),req.mappingVersionId(),
    req.adapterCode(),a.id());
   audit(a,key,"event_type",id,"CREATE",1);
   return reply(201,id,"DRAFT",1);
  });
 }
 /** Puts a kind of message in use or retires it. Needs m35:event_type_activate and never its author. Its translation must be approved. */
 public Reply eventTypeAction(Actor a,UUID key,UUID id,String op,Version req){
  a.require("m35:event_type_activate");
  if(req==null)throw new Problem("invalid_version");
  return command(a,key,"EVENT_TYPE_"+op,List.of(id,req),()->{
   var e=row(a,"event_types",id);version(e,req.expectedVersion());
   String before=(String)e.get("status"),next=switch(op){
    case "activate"->"ACTIVE";case "retire"->"RETIRED";
    default->throw new Problem("invalid_action");
   };
   if(!((before.equals("DRAFT")&&next.equals("ACTIVE"))||(before.equals("ACTIVE")&&next.equals("RETIRED"))))
    throw new Problem("invalid_transition");
   boolean alone=a.id().equals(e.get("created_by"));
   if(alone&&!oneMay("event_type_needs_second_person"))throw new Problem("independent_checker_required");
   if("ACTIVE".equals(next)&&e.get("mapping_version_id")!=null&&
     !"APPROVED".equals(row(a,"mapping_versions",(UUID)e.get("mapping_version_id")).get("status")))
    throw new Problem("mapping_not_approved");
   jdbc.update("UPDATE medicuria_integration.event_types SET status=?,version=version+1,"+
    ("ACTIVE".equals(next)?"activated_by":"retired_by")+"=? WHERE cell_id=? AND facility_id=? AND id=?",
    next,a.id(),a.cell(),a.facility(),id);
   audit(a,key,"event_type",id,how(next,alone),req.expectedVersion()+1);
   return reply(200,id,next,req.expectedVersion()+1);
  });
 }
 private record Ctx(Map<String,Object> message,Map<String,Object> partner,String adapterCode,String mapSha){}
 private record Norm(String outcome,String ack,String err){}
 private record Rec(UUID attempt,String outcome,int n,boolean dead,UUID letter,String err){}
 private record Plan(boolean live,boolean expired,Ctx ctx,int n,String blocked){}
 /** Fail-closed delivery preconditions shared by manual dispatch and the retry worker. */
 private Ctx deliveryContext(Actor a,UUID replayId){
  var r=row(a,"replay_requests",replayId);
  if(!"APPROVED_PENDING_DELIVERY".equals(r.get("status")))throw new Problem("delivery_not_allowed");
  if(!jdbc.queryForList("SELECT 1 FROM medicuria_integration.delivery_attempts WHERE cell_id=? AND "+
    "facility_id=? AND replay_id=? AND outcome='DELIVERED'",a.cell(),a.facility(),replayId).isEmpty()
   ||!jdbc.queryForList("SELECT 1 FROM medicuria_integration.dead_letters WHERE cell_id=? AND "+
    "facility_id=? AND replay_id=?",a.cell(),a.facility(),replayId).isEmpty())
   throw new Problem("delivery_not_allowed");
  var m=row(a,"messages",(UUID)r.get("message_id"));
  var partner=row(a,"partners",(UUID)m.get("partner_id"));
  if(!"ENABLED".equals(partner.get("status")))throw new Problem("partner_not_enabled");
  proof(a,(UUID)m.get("source_proof_id"),"SOURCE_MESSAGE",(String)partner.get("partner_code"),
   (UUID)m.get("external_event_id"),(String)m.get("payload_sha256"),(String)m.get("event_type"));
  var reg=registered(a,(String)m.get("event_type"),"INBOUND");
  String mapSha=null;
  if(reg.get("mapping_version_id")!=null){
   var map=row(a,"mapping_versions",(UUID)reg.get("mapping_version_id"));
   if(!"APPROVED".equals(map.get("status")))throw new Problem("mapping_not_approved");
   mapSha=(String)map.get("contract_sha256");
  }
  return new Ctx(m,partner,reg.get("adapter_code")==null?"NONE":(String)reg.get("adapter_code"),mapSha);
 }
 /** Tries of one delivery in force for the hospital of the current transaction. */
 private long maxAttempts(){return ((Number)inForce().get("delivery_max_attempts")).longValue();}
 private int attemptCount(Actor a,UUID replayId){
  return jdbc.queryForObject("SELECT count(*) FROM medicuria_integration.delivery_attempts WHERE "+
   "cell_id=? AND facility_id=? AND replay_id=?",Integer.class,a.cell(),a.facility(),replayId);
 }
 /** Calls the registered adapter (if any) and normalises its result. Holds no database state. */
 private Norm invoke(Ctx c,int n){
  OutboundAdapter adapter=adapters.get(c.adapterCode());
  if(adapter==null)return new Norm("NOT_CONFIGURED",null,"ADAPTER_NOT_CONFIGURED");
  OutboundAdapter.Result res;
  try{
   res=adapter.send(new OutboundAdapter.Request((UUID)c.message().get("id"),
    (String)c.partner().get("partner_code"),(String)c.message().get("event_type"),
    (String)c.message().get("payload_sha256"),c.mapSha(),n));
  }catch(RuntimeException ex){
   res=new OutboundAdapter.Result(OutboundAdapter.Outcome.TRANSIENT_FAILURE,null,"ADAPTER_EXCEPTION");
  }
  if(res==null||res.outcome()==null)
   res=new OutboundAdapter.Result(OutboundAdapter.Outcome.PERMANENT_FAILURE,null,"ADAPTER_INVALID_RESULT");
  if(res.outcome()==OutboundAdapter.Outcome.DELIVERED&&
    (res.ackRef()==null||!res.ackRef().matches("[A-Za-z0-9._:-]{1,128}")))
   res=new OutboundAdapter.Result(OutboundAdapter.Outcome.PERMANENT_FAILURE,null,"ACK_MISSING");
  if(res.outcome()==OutboundAdapter.Outcome.DELIVERED)return new Norm("DELIVERED",res.ackRef(),null);
  return new Norm(res.outcome().name(),null,
   res.errorCode()!=null&&res.errorCode().matches("[A-Z][A-Z0-9_]{1,63}")?res.errorCode():"ADAPTER_FAILURE");
 }
 /**
  * Saves one delivery attempt. After the last attempt, a final failure or a passed deadline the message goes to the undelivered list, for a person to
  * decide.
  */
 private Rec record(Actor a,UUID key,UUID replayId,Ctx c,int n,Norm r,String forcedDeadReason){
  UUID attempt=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_integration.delivery_attempts(id,cell_id,facility_id,replay_id,"+
   "message_id,attempt_no,adapter_code,outcome,ack_ref,error_code,dispatched_by) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
   attempt,a.cell(),a.facility(),replayId,c.message().get("id"),n,c.adapterCode(),r.outcome(),r.ack(),r.err(),a.id());
  audit(a,key,"delivery",attempt,r.outcome(),n);
  long most=maxAttempts();
  boolean dead=!"DELIVERED".equals(r.outcome())&&
   (n>=most||"PERMANENT_FAILURE".equals(r.outcome())||forcedDeadReason!=null);
  UUID letter=null;
  if(dead){
   letter=UUID.randomUUID();
   String reason=forcedDeadReason!=null&&n<most&&!"PERMANENT_FAILURE".equals(r.outcome())
    ?forcedDeadReason:r.err();
   jdbc.update("INSERT INTO medicuria_integration.dead_letters(id,cell_id,facility_id,replay_id,"+
    "message_id,reason_code,attempt_count,created_by) VALUES(?,?,?,?,?,?,?,?)",
    letter,a.cell(),a.facility(),replayId,c.message().get("id"),reason,n,a.id());
   audit(a,key,"dead_letter",letter,"OPEN",1);
  }
  return new Rec(attempt,r.outcome(),n,dead,letter,r.err());
 }
 private boolean scheduled(Actor a,UUID replayId){
  return !jdbc.queryForList("SELECT 1 FROM medicuria_integration.delivery_schedules WHERE cell_id=? AND "+
   "facility_id=? AND replay_id=? AND status='PENDING'",a.cell(),a.facility(),replayId).isEmpty();
 }
 /** Records one delivery attempt for an approved replay. Never opens a connection itself. */
 public Reply dispatch(Actor a,UUID key,Dispatch req){
  a.require("m35:replay_dispatch");
  if(req==null||req.replayId()==null)throw new Problem("invalid_dispatch");
  return command(a,key,"DISPATCH_REPLAY",req,()->{
   var ctx=deliveryContext(a,req.replayId());
   if(scheduled(a,req.replayId()))throw new Problem("delivery_not_allowed");
   // A newer request may have taken the place of one that ran out of time: only one of them sends the message.
   if(neverTried(a,req.replayId())&&askedElsewhere(a,(UUID)ctx.message().get("id"),req.replayId(),"REQUESTED","APPROVED_PENDING_DELIVERY"))
    throw new Problem("replay_already_asked");
   int n=attemptCount(a,req.replayId())+1;
   Rec rec=record(a,key,req.replayId(),ctx,n,invoke(ctx,n),null);
   Map<String,Object> body=new LinkedHashMap<>();
   body.put("id",rec.attempt().toString());body.put("status",rec.outcome());body.put("version",(long)n);
   body.put("attemptNo",n);body.put("deadLettered",rec.dead());
   if(rec.letter()!=null)body.put("deadLetterId",rec.letter().toString());
   return new Reply(201,body);
  });
 }

 /** Delay before the next attempt: capped exponential backoff with jitter in [50%,100%] of the step. */
 long backoffSeconds(int attemptsMade){return backoffSeconds(attemptsMade,retry.baseSeconds(),retry.capSeconds());}
 private long facilityBackoff(int attemptsMade){
  Map<String,Object> s=inForce();
  return backoffSeconds(attemptsMade,((Number)s.get("retry_base_seconds")).longValue(),((Number)s.get("retry_cap_seconds")).longValue());
 }
 private long backoffSeconds(int attemptsMade,long base,long cap){
  long step=base;
  for(int i=1;i<attemptsMade&&step<cap;i++)step=Math.min(cap,step*2);
  step=Math.min(step,cap);
  double j=Math.min(1.0,Math.max(0.0,jitter.getAsDouble()));
  return Math.max(1,(long)Math.ceil(step*(0.5+0.5*j)));
 }
 private static java.sql.Timestamp ts(Instant i){return java.sql.Timestamp.from(i);}
 /** Opens a bounded retry schedule for an approved replay. Starts due immediately. */
 public Reply schedule(Actor a,UUID key,ScheduleRequest req){
  a.require("m35:replay_dispatch");
  if(req==null||req.replayId()==null)throw new Problem("invalid_schedule");
  if(req.deadlineSeconds()!=null&&(req.deadlineSeconds()<1||req.deadlineSeconds()>MAX_DEADLINE_SECONDS))throw new Problem("invalid_deadline");
  return command(a,key,"SCHEDULE_DELIVERY",req,()->{
   var ctx=deliveryContext(a,req.replayId());
   if(attemptCount(a,req.replayId())>0||!jdbc.queryForList("SELECT 1 FROM medicuria_integration.delivery_schedules"+
     " WHERE cell_id=? AND facility_id=? AND replay_id=?",a.cell(),a.facility(),req.replayId()).isEmpty())
    throw new Problem("delivery_not_allowed");
   long window=req.deadlineSeconds()==null?((Number)inForce().get("default_deadline_seconds")).longValue():req.deadlineSeconds();
   UUID id=UUID.randomUUID();
   Instant now=clock.instant();
   jdbc.update("INSERT INTO medicuria_integration.delivery_schedules(id,cell_id,facility_id,replay_id,message_id,"+
    "next_attempt_at,deadline_at,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),req.replayId(),ctx.message().get("id"),ts(now),ts(now.plusSeconds(window)),
    a.id(),ts(now),ts(now));
   audit(a,key,"delivery_schedule",id,"SCHEDULE",1);
   return reply(201,id,"PENDING",1);
  });
 }

 public record Claim(UUID scheduleId,UUID replayId,UUID workerId,long fence,long version){}
 /** Phase 1: lease due schedules. SKIP LOCKED plus the fence bump make a claim exclusive. */
 public List<Claim> claimDue(Actor a,int limit){
  a.require("m35:delivery_worker");
  if(limit<1||limit>50)throw new Problem("invalid_limit");
  Instant now=clock.instant();
  return scoped(a,()->{
   var rows=jdbc.queryForList("SELECT id,replay_id FROM medicuria_integration.delivery_schedules WHERE cell_id=? "+
    "AND facility_id=? AND status='PENDING' AND next_attempt_at<=? AND (lease_expires_at IS NULL OR lease_expires_at<=?) "+
    "ORDER BY next_attempt_at,id LIMIT ? FOR UPDATE SKIP LOCKED",a.cell(),a.facility(),ts(now),ts(now),limit);
   List<Claim> out=new ArrayList<>();
   for(var r:rows){
    UUID id=(UUID)r.get("id");
    var u=jdbc.queryForMap("UPDATE medicuria_integration.delivery_schedules SET fence=fence+1,version=version+1,"+
     "lease_owner=?,lease_expires_at=?,updated_at=? WHERE cell_id=? AND facility_id=? AND id=? RETURNING fence,version",
     a.id(),ts(now.plusSeconds(retry.leaseSeconds())),ts(now),a.cell(),a.facility(),id);
    out.add(new Claim(id,(UUID)r.get("replay_id"),a.id(),((Number)u.get("fence")).longValue(),
     ((Number)u.get("version")).longValue()));
   }
   return out;
  });
 }
 private Map<String,Object> lockClaim(Actor a,Claim c){
  var rows=jdbc.queryForList("SELECT * FROM medicuria_integration.delivery_schedules WHERE cell_id=? AND "+
   "facility_id=? AND id=? AND status='PENDING' AND fence=? AND lease_owner=? FOR UPDATE",
   a.cell(),a.facility(),c.scheduleId(),c.fence(),c.workerId());
  return rows.isEmpty()?null:rows.get(0);
 }
 private Map<String,Object> result(Claim c,String status,Object extra){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("scheduleId",c.scheduleId().toString());m.put("replayId",c.replayId().toString());
  m.put("result",status);if(extra!=null)m.put("detail",extra);
  return m;
 }
 private static Instant instant(Object o){return ((java.sql.Timestamp)o).toInstant();}
 /** Ends one turn of the retry worker: the new state, the next time, and the lease given back. */
 private void settle(Actor a,UUID key,Map<String,Object> s,String status,Instant next,int attempts,String err){
  jdbc.update("UPDATE medicuria_integration.delivery_schedules SET status=?,version=version+1,next_attempt_at=?,"+
   "attempts_made=?,last_error_code=?,lease_owner=NULL,lease_expires_at=NULL,updated_at=? "+
   "WHERE cell_id=? AND facility_id=? AND id=?",status,ts(next),attempts,err,ts(clock.instant()),
   a.cell(),a.facility(),s.get("id"));
  audit(a,key,"delivery_schedule",(UUID)s.get("id"),status,((Number)s.get("version")).longValue()+1);
 }
 /** Phases 2 and 3 for one claim: validate, call the adapter outside any transaction, record fenced. */
 public Map<String,Object> process(Actor a,Claim c,UUID runId){
  a.require("m35:delivery_worker");
  Instant now0=clock.instant();
  Plan plan=scoped(a,()->{
   var s=lockClaim(a,c);
   if(s==null)return new Plan(false,false,null,0,null);
   int made=attemptCount(a,c.replayId());
   if(!instant(s.get("deadline_at")).isAfter(now0))return new Plan(true,true,null,made,null);
   try{
    return new Plan(true,false,deliveryContext(a,c.replayId()),made+1,null);
   }catch(Problem p){return new Plan(true,false,null,made+1,p.code);}
  });
  if(!plan.live())return result(c,"LEASE_LOST",null);
  if(plan.expired())return expire(a,c,runId,"DEADLINE_EXCEEDED",false);
  if(plan.blocked()!=null)return expire(a,c,runId,plan.blocked(),true);
  Norm norm=invoke(plan.ctx(),plan.n());      // no database lock or transaction is held here
  return scoped(a,()->{
   var s=lockClaim(a,c);
   if(s==null)return result(c,"LEASE_LOST",null);   // a newer fence exists: discard this result
   Instant now=clock.instant();
   Instant next=now.plusSeconds(facilityBackoff(plan.n()));
   boolean noRoom=!"DELIVERED".equals(norm.outcome())&&plan.n()<maxAttempts()
    &&!next.isBefore(instant(s.get("deadline_at")));
   Rec rec=record(a,runId,c.replayId(),plan.ctx(),plan.n(),norm,noRoom?"DEADLINE_EXCEEDED":null);
   String state=rec.dead()?"DEAD_LETTERED":"DELIVERED".equals(rec.outcome())?"COMPLETED":"PENDING";
   settle(a,runId,s,state,"PENDING".equals(state)?next:now,plan.n(),rec.err());
   Map<String,Object> m=result(c,state,null);
   m.put("attemptNo",plan.n());m.put("outcome",rec.outcome());
   if("PENDING".equals(state))m.put("nextAttemptAt",next.toString());
   if(rec.letter()!=null)m.put("deadLetterId",rec.letter().toString());
   return m;
  });
 }
 /**
  * Deadline reached, or preconditions failed closed. A blocked tick consumes no delivery attempt and
  * is retried with backoff until the deadline; at the deadline the schedule is dead-lettered when at
  * least one attempt failed, otherwise expired (the dead-letter table requires one counted attempt).
  */
 private Map<String,Object> expire(Actor a,Claim c,UUID runId,String reason,boolean retryable){
  return scoped(a,()->{
   var s=lockClaim(a,c);
   if(s==null)return result(c,"LEASE_LOST",null);
   Instant now=clock.instant();
   int made=attemptCount(a,c.replayId());
   Instant next=now.plusSeconds(facilityBackoff(Math.max(1,made+1)));
   if(retryable&&next.isBefore(instant(s.get("deadline_at")))){
    settle(a,runId,s,"PENDING",next,made,reason);
    return result(c,"BLOCKED",reason);
   }
   if(made>0){
    UUID letter=UUID.randomUUID();
    jdbc.update("INSERT INTO medicuria_integration.dead_letters(id,cell_id,facility_id,replay_id,"+
     "message_id,reason_code,attempt_count,created_by) VALUES(?,?,?,?,?,?,?,?)",
     letter,a.cell(),a.facility(),c.replayId(),s.get("message_id"),
     retryable?"DEADLINE_EXCEEDED":reason,made,a.id());
    audit(a,runId,"dead_letter",letter,"OPEN",1);
    settle(a,runId,s,"DEAD_LETTERED",now,made,reason);
    return result(c,"DEAD_LETTERED",reason);
   }
   settle(a,runId,s,"EXPIRED",now,0,reason);
   return result(c,"EXPIRED",reason);
  });
 }
 /** Worker entry point: claim up to the requested number of due schedules and process each. */
 public Map<String,Object> runDue(Actor a,RunRequest req){
  int limit=req==null||req.limit()==null?10:req.limit();
  UUID runId=UUID.randomUUID();
  List<Map<String,Object>> results=new ArrayList<>();
  var claims=claimDue(a,limit);
  for(Claim c:claims){
   try{results.add(process(a,c,runId));}
   catch(RuntimeException ex){
    // the lease simply expires; the next run re-claims with a higher fence
    results.add(result(c,"ERROR",ex instanceof Problem p?p.code:"internal_error"));
   }
  }
  Map<String,Object> out=new LinkedHashMap<>();
  out.put("runId",runId.toString());out.put("claimed",claims.size());out.put("results",results);
  return out;
 }
 /**
  * Decides on an undelivered message: drop it or recommend a new request. Needs m35:dead_letter_resolve; another person than the one who created the entry, unless the hospital chose otherwise (V405).
  * Nothing is sent.
  */
 public Reply resolveDeadLetter(Actor a,UUID key,UUID id,DeadLetterDecision req){
  a.require("m35:dead_letter_resolve");
  if(req==null||req.resolution()==null||!Set.of("DISCARDED","REPLAY_RECOMMENDED").contains(req.resolution()))
   throw new Problem("invalid_resolution");
  return command(a,key,"RESOLVE_DEAD_LETTER",List.of(id,req),()->{
   var d=row(a,"dead_letters",id);version(d,req.expectedVersion());
   if(!"OPEN".equals(d.get("status")))throw new Problem("invalid_transition");
   boolean alone=a.id().equals(d.get("created_by"));
   if(alone&&!oneMay("dead_letter_needs_second_person"))throw new Problem("independent_checker_required");
   jdbc.update("UPDATE medicuria_integration.dead_letters SET status='RESOLVED',resolution=?,"+
    "version=version+1,resolved_by=?,resolved_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND id=?",
    req.resolution(),a.id(),a.cell(),a.facility(),id);
   audit(a,key,"dead_letter",id,how(req.resolution(),alone),req.expectedVersion()+1);
   return reply(200,id,"RESOLVED",req.expectedVersion()+1);
  });
 }
}
