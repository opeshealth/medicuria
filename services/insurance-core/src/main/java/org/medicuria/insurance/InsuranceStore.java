package org.medicuria.insurance;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.Array;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;
import static org.medicuria.insurance.InsuranceApplication.*;

/**
 * M20 insurance eligibility, payer authorization and claims. Every write: verified-scope RLS transaction + idempotent command +
 * audit + outbox in the SAME transaction, optimistic version check, forward-only lifecycle (also enforced by DB triggers).
 * No payer rule, code set, tariff, deadline or appeal ground is built in; they are read from payer_rules (ships empty) and
 * anything unconfigured fails closed. Charges and settlement posting go only through {@link BillingLedgerPort}; payer exchange
 * only through {@link PayerGateway}.
 */
@Component
public class InsuranceStore{
 public record Reply(int status,Object body){}
 public record ServiceLine(String codeSystem,String serviceCode,int quantity,long estimatedMinor){}
 public record Evidence(String ref,String sha256){}
 private final JdbcTemplate jdbc;private final JsonMapper json;private final Clock clock;
 private final TransactionTemplate transaction;private final String expectedRole;
 private final BillingLedgerPort ledger;private final PayerGateway gateway;
 /** Refuses to start with any database role other than the restricted runtime role. */
 public InsuranceStore(JdbcTemplate jdbc,JsonMapper json,PlatformTransactionManager manager,Clock clock,
   @Value("${medicuria.insurance.role}")String role,BillingLedgerPort ledger,PayerGateway gateway){
  if(!"medicuria_insurance_runtime".equals(role))throw new IllegalStateException("m20_restricted_role_required");
  this.jdbc=jdbc;this.json=json;this.clock=clock;this.expectedRole=role;this.ledger=ledger;this.gateway=gateway;
  this.transaction=new TransactionTemplate(manager);
 }
 /** The hospital's time zone; the register store, which reads it from the scheduling service, hands it over at the start. UTC until then. */
 private volatile FacilityZones zones=FacilityZones.fixed("");
 void zones(FacilityZones z){zones=z;}
 /** Ask it before a transaction: the answer may come from another service. */
 private ZoneId zone(Actor a){return zones.read(a.cell(),a.facility()).orElse(ZoneId.of("UTC"));}
 // ---------------------------------------------------------------- infrastructure
 public static String sha(String text){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));}
  catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }
 /**
  * Runs work in one transaction limited to the caller's installation and facility by row-level security. The connected role is checked every time: a
  * role that could bypass row-level security is refused.
  */
 <T>T scoped(Actor actor,Supplier<T> supplier){
  return Objects.requireNonNull(transaction.execute(t->{
   String current=jdbc.queryForObject("SELECT current_user",String.class);
   Boolean restricted=jdbc.queryForObject("SELECT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolinherit "+
    "AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication FROM pg_roles WHERE rolname=current_user",Boolean.class);
   if(!expectedRole.equals(current)||!Boolean.TRUE.equals(restricted))throw new Problem("db_role_denied");
   jdbc.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,actor.cell().toString());
   jdbc.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,actor.facility().toString());
   return supplier.get();
  }));
 }
 private String encode(Object x){return json.writeValueAsString(x);}
 private Object decode(String x){return json.readValue(x,Object.class);}
 /**
  * Runs a write once per idempotency key, in one transaction. The command row is locked first, so two copies of the same request cannot both do the
  * work; a repeat gets the stored answer and the same key with other content is refused.
  */
 private Reply command(Actor actor,UUID key,String name,Object payload,Supplier<Reply> work){
  if(key==null)throw new Problem("idempotency_key_required");
  String digest=sha(name+"|"+encode(payload));
  return scoped(actor,()->{
   jdbc.update("INSERT INTO medicuria_insurance.commands(cell_id,facility_id,actor_id,command_id,request_hash) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING",
    actor.cell(),actor.facility(),actor.id(),key,digest);
   var prior=jdbc.queryForMap("SELECT request_hash,response::text AS response,http_status FROM medicuria_insurance.commands "+
    "WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? FOR UPDATE",actor.cell(),actor.facility(),actor.id(),key);
   if(!digest.equals(prior.get("request_hash")))throw new Problem("idempotency_collision");
   if(prior.get("http_status")!=null)return new Reply(((Number)prior.get("http_status")).intValue(),decode((String)prior.get("response")));
   Reply response=work.get();
   jdbc.update("UPDATE medicuria_insurance.commands SET response=?::jsonb,http_status=? WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",
    encode(response.body()),response.status(),actor.cell(),actor.facility(),actor.id(),key);
   return response;
  });
 }
 /** Writes the status history, the audit row and the outbox row of one change. Always called inside the transaction of that change. */
 private UUID event(Actor a,UUID key,String kind,UUID id,String from,String to,long version,String action){
  UUID event=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_insurance.transition_events(id,cell_id,facility_id,aggregate_kind,aggregate_id,from_status,to_status,actor_id,version) VALUES(?,?,?,?,?,?,?,?,?)",
   UUID.randomUUID(),a.cell(),a.facility(),kind,id,from,to,a.id(),version);
  jdbc.update("INSERT INTO medicuria_insurance.audit_events(id,cell_id,facility_id,aggregate_id,action,version,actor_id,command_id) VALUES(?,?,?,?,?,?,?,?)",
   event,a.cell(),a.facility(),id,kind.toLowerCase()+"."+action,version,a.id(),key);
  Map<String,Object> p=new LinkedHashMap<>();p.put("id",id.toString());p.put("kind",kind);p.put("status",to);p.put("version",version);
  jdbc.update("INSERT INTO medicuria_insurance.outbox(id,cell_id,facility_id,aggregate_id,event_type,payload) VALUES(?,?,?,?,?,?::jsonb)",
   event,a.cell(),a.facility(),id,"m20."+kind.toLowerCase()+"."+action,encode(p));
  return event;
 }
 private static Reply ok(int status,UUID id,String state,long version){
  Map<String,Object> m=new LinkedHashMap<>();m.put("id",id.toString());m.put("status",state);m.put("version",version);return new Reply(status,m);
 }
 /** The reason given for a transition, append-only and tied to its audit event (V138). */
 private void reason(Actor a,UUID aggregate,UUID auditEvent,String why){
  if(why==null||why.isBlank())return;
  jdbc.update("INSERT INTO medicuria_insurance.transition_reasons(id,cell_id,facility_id,aggregate_id,audit_event_id,reason,actor_id) VALUES(?,?,?,?,?,?,?)",
   UUID.randomUUID(),a.cell(),a.facility(),aggregate,auditEvent,why.trim(),a.id());
 }
 private static String why(String v){if(v!=null&&v.length()>500)throw new Problem("invalid_request");return v==null||v.isBlank()?null:v.trim();}
 // ---------------------------------------------------------------- validation helpers
 private static String req(String v,int max,String code){
  if(v==null||v.isBlank()||v.length()>max)throw new Problem(code);return v;
 }
 private static String hash(String v){if(v==null||!v.matches("[0-9a-f]{64}"))throw new Problem("invalid_sha256");return v;}
 private static String currency(String v){if(v==null||!v.matches("[A-Z]{3}"))throw new Problem("invalid_currency");return v;}
 private static UUID id(UUID v){if(v==null)throw new Problem("invalid_request");return v;}
 private static long money(Long v){if(v==null||v<0)throw new Problem("invalid_amount");return v;}
 private static int limit(int l){return Math.max(1,Math.min(l,100));}
 private static void expect(Map<String,Object> row,long expected){
  if(((Number)row.get("version")).longValue()!=expected)throw new Problem("stale_version");
 }
 private Map<String,Object> lock(Actor a,String table,UUID id){
  try{return jdbc.queryForMap("SELECT * FROM medicuria_insurance."+table+" WHERE cell_id=? AND facility_id=? AND id=? FOR UPDATE",a.cell(),a.facility(),id);}
  catch(EmptyResultDataAccessException e){throw new Problem("not_found");}
 }
 private Map<String,Object> payerActive(Actor a,UUID payer){
  var p=lock(a,"payers",payer);
  if(!"ACTIVE".equals(p.get("status")))throw new Problem("payer_not_active");
  return p;
 }
 private long countRules(Actor a,UUID payer,String kind){
  Long n=jdbc.queryForObject("SELECT count(*) FROM medicuria_insurance.payer_rules WHERE cell_id=? AND facility_id=? AND payer_id=? AND rule_kind=? AND retired_at IS NULL AND review_status<>'REFUSED'",
   Long.class,a.cell(),a.facility(),payer,kind);
  return n==null?0:n;
 }
 private boolean rule(Actor a,UUID payer,String kind,String system,String code){
  Long n=jdbc.queryForObject("SELECT count(*) FROM medicuria_insurance.payer_rules WHERE cell_id=? AND facility_id=? AND payer_id=? AND rule_kind=? "+
   "AND code_system=? AND code=? AND retired_at IS NULL AND review_status<>'REFUSED'",Long.class,a.cell(),a.facility(),payer,kind,system,code);
  return n!=null&&n>0;
 }
 private boolean authRequired(Actor a,UUID payer,String system,String code){
  var r=jdbc.queryForList("SELECT requires_authorization FROM medicuria_insurance.payer_rules WHERE cell_id=? AND facility_id=? AND payer_id=? "+
   "AND rule_kind='AUTH_REQUIRED' AND code_system=? AND code=? AND retired_at IS NULL AND review_status<>'REFUSED'",Boolean.class,a.cell(),a.facility(),payer,system,code);
  return !r.isEmpty()&&Boolean.TRUE.equals(r.get(0));
 }
 // ---------------------------------------------------------------- reading
 private Object norm(Object v){
  if(v==null)return null;
  if(v.getClass().getName().equals("org.postgresql.util.PGobject")){String text=v.toString();return text==null||text.isEmpty()?null:decode(text);}
  if(v instanceof Array arr){try{Object[] items=(Object[])arr.getArray();List<Object> out=new ArrayList<>();for(Object x:items)out.add(String.valueOf(x));return out;}
   catch(java.sql.SQLException e){throw new IllegalStateException(e);}}
  if(v instanceof Timestamp t)return t.toInstant().toString();
  if(v instanceof java.sql.Date d)return d.toString();
  if(v instanceof UUID u)return u.toString();
  if(v instanceof String s)return s.trim();
  return v;
 }
 private List<Map<String,Object>> rows(String sql,Object...args){
  List<Map<String,Object>> out=new ArrayList<>();
  for(var row:jdbc.queryForList(sql,args)){Map<String,Object> m=new LinkedHashMap<>();row.forEach((k,v)->m.put(k,norm(v)));out.add(m);}
  return out;
 }
 private Map<String,Object> one(String sql,Object...args){
  var r=rows(sql,args);if(r.size()!=1)throw new Problem("not_found");return r.get(0);
 }
 /** Common list query. The table, status column and order are fixed text from this class and never come from a request. */
 private List<Map<String,Object>> list(Actor a,String table,String statusColumn,String status,int lim,String orderBy){return list(a,table,statusColumn,status,lim,0,orderBy);}
 /** The same list from row {@code off} on (0 = the first rows), for a reader that takes it in parts; the order must name every row once. */
 private List<Map<String,Object>> list(Actor a,String table,String statusColumn,String status,int lim,int off,String orderBy){
  a.require("m20:read");
  int from=Math.max(0,Math.min(off,MAX_OFFSET));
  return scoped(a,()->status==null
   ?rows("SELECT * FROM medicuria_insurance."+table+" WHERE cell_id=? AND facility_id=? ORDER BY "+orderBy+" LIMIT ? OFFSET ?",a.cell(),a.facility(),limit(lim),from)
   :rows("SELECT * FROM medicuria_insurance."+table+" WHERE cell_id=? AND facility_id=? AND "+statusColumn+"=? ORDER BY "+orderBy+" LIMIT ? OFFSET ?",a.cell(),a.facility(),status,limit(lim),from));
 }
 /** The furthest row a list is read from in parts. */
 private static final int MAX_OFFSET=100_000;
 public List<Map<String,Object>> payers(Actor a,int lim){return list(a,"payers","status",null,lim,"created_at DESC");}
 public List<Map<String,Object>> rules(Actor a,UUID payer){
  a.require("m20:read");
  return scoped(a,()->rows("SELECT * FROM medicuria_insurance.payer_rules WHERE cell_id=? AND facility_id=? AND payer_id=? ORDER BY rule_kind,code_system,code",a.cell(),a.facility(),payer));
 }
 /** The covers, or those of one patient with the insurer's name. The narrow right m20:cover_read (reception) reads one named patient, card facts only. */
 public List<Map<String,Object>> coverages(Actor a,UUID patient,int lim){
  boolean desk=!a.permissions().contains("m20:read");
  if(!a.permissions().contains("m20:read"))a.require("m20:cover_read");
  if(desk&&patient==null)throw new Problem("permission_denied");
  return scoped(a,()->patient==null
   ?rows("SELECT * FROM medicuria_insurance.coverages WHERE cell_id=? AND facility_id=? ORDER BY created_at DESC LIMIT ?",a.cell(),a.facility(),limit(lim))
   :rows("SELECT "+(desk?"c.id,c.patient_ref,c.payer_id,c.policy_ref,c.member_ref,c.coverage_from,c.coverage_to,c.status":"c.*")+",p.name AS payer_name FROM medicuria_insurance.coverages c "+
     "JOIN medicuria_insurance.payers p ON p.cell_id=c.cell_id AND p.facility_id=c.facility_id AND p.id=c.payer_id "+
     "WHERE c.cell_id=? AND c.facility_id=? AND c.patient_ref=? ORDER BY c.created_at DESC LIMIT ?",a.cell(),a.facility(),patient,limit(lim)));
 }
 public List<Map<String,Object>> eligibility(Actor a,UUID coverage,int lim){
  a.require("m20:read");
  return scoped(a,()->rows("SELECT * FROM medicuria_insurance.eligibility_checks WHERE cell_id=? AND facility_id=? AND coverage_id=? ORDER BY decided_at DESC LIMIT ?",
   a.cell(),a.facility(),id(coverage),limit(lim)));
 }
 /** The facility's eligibility answers of every cover, newest first (drawn "Eligibility history"). */
 public List<Map<String,Object>> eligibilityAll(Actor a,int lim){
  a.require("m20:read");
  return scoped(a,()->rows("SELECT * FROM medicuria_insurance.eligibility_checks WHERE cell_id=? AND facility_id=? ORDER BY decided_at DESC LIMIT ?",a.cell(),a.facility(),limit(lim)));
 }
 public List<Map<String,Object>> authorizations(Actor a,String status,int lim){
  a.require("m20:read");
  var items=list(a,"authorizations","status",status,lim,"COALESCE(response_due_at,'infinity'::timestamptz),created_at DESC");
  Instant now=clock.instant();
  for(var m:items){
   Object due=m.get("response_due_at");
   m.put("overdue","SUBMITTED".equals(m.get("status"))&&due!=null&&Instant.parse((String)due).isBefore(now));
  }
  return items;
 }
 /** One request for the insurer's agreement, with its services. Needs m20:read. */
 public Map<String,Object> authorization(Actor a,UUID id){
  a.require("m20:read");
  return scoped(a,()->{
   var m=one("SELECT * FROM medicuria_insurance.authorizations WHERE cell_id=? AND facility_id=? AND id=?",a.cell(),a.facility(),id);
   m.put("services",rows("SELECT code_system,service_code,quantity,estimated_minor FROM medicuria_insurance.authorization_services WHERE cell_id=? AND facility_id=? AND authorization_id=? ORDER BY service_code",a.cell(),a.facility(),id));
   // Whether the caller took part in the request: the screen then does not offer to record the payer's decision (the service refuses it).
   m.put("requestedByMe",String.valueOf(a.id()).equals(String.valueOf(m.get("created_by")))||String.valueOf(a.id()).equals(String.valueOf(m.get("submitted_by"))));
   return m;
  });
 }
 /** Claims, newest first. share_waiting: the insurer's part could not be put on the bill yet and is tried again. insurer_part_minor: that part of the claimed
  * amount; null when the hospital recorded no percentage for the insurer. */
 public List<Map<String,Object>> claims(Actor a,String status,int lim){return claims(a,status,lim,0);}
 /** Claims, newest first, {@code lim} rows (at most 100) from row {@code off}: a reader takes every claim in parts. Two claims of one moment keep one order (id). */
 public List<Map<String,Object>> claims(Actor a,String status,int lim,int off){return claims(a,null,status,lim,off);}
 /** The same, for one patient only when {@code patient} is given: whoever works on a bill finds the claims of that patient, however many the hospital has. */
 public List<Map<String,Object>> claims(Actor a,UUID patient,String status,int lim,int off){
  a.require("m20:read");
  var out=patient==null?list(a,"claims","status",status,lim,off,"created_at DESC,id")
   :scoped(a,()->rows("SELECT * FROM medicuria_insurance.claims WHERE cell_id=? AND facility_id=? AND patient_ref=? AND (?::text IS NULL OR status=?) ORDER BY created_at DESC,id LIMIT ? OFFSET ?",
     a.cell(),a.facility(),patient,status,status,limit(lim),Math.max(0,Math.min(off,MAX_OFFSET))));
  Set<String> waiting=scoped(a,()->new HashSet<>(jdbc.queryForList("SELECT claim_id::text FROM medicuria_insurance.claim_shares WHERE cell_id=? AND facility_id=? AND state='WAITING'",String.class,a.cell(),a.facility())));
  Map<String,java.math.BigDecimal> percents=new HashMap<>();
  scoped(a,()->jdbc.queryForList("SELECT id::text AS id,patient_share_percent AS percent FROM medicuria_insurance.payers WHERE cell_id=? AND facility_id=? AND patient_share_percent IS NOT NULL",a.cell(),a.facility()))
   .forEach(p->percents.put((String)p.get("id"),(java.math.BigDecimal)p.get("percent")));
  for(var c:out){
   c.put("share_waiting",waiting.contains(String.valueOf(c.get("id"))));
   var percent=percents.get(String.valueOf(c.get("payer_id")));
   c.put("insurer_part_minor",percent==null?null:insurerPart(((Number)c.get("total_minor")).longValue(),percent));
  }
  return out;
 }
 /** One claim with every version, check, insurer's answer, appeal and its payment. Needs m20:read. */
 public Map<String,Object> claim(Actor a,UUID id){
  a.require("m20:read");
  return scoped(a,()->{
   var m=one("SELECT * FROM medicuria_insurance.claims WHERE cell_id=? AND facility_id=? AND id=?",a.cell(),a.facility(),id);
   m.put("versions",rows("SELECT claim_version,lines,total_minor,currency,authorization_ids,ledger_snapshot_ref,evidence,content_sha256,created_by,created_at FROM medicuria_insurance.claim_versions WHERE cell_id=? AND facility_id=? AND claim_id=? ORDER BY claim_version",a.cell(),a.facility(),id));
   m.put("validations",rows("SELECT id,claim_version,outcome,findings,validator_id,validated_at FROM medicuria_insurance.claim_validations WHERE cell_id=? AND facility_id=? AND claim_id=? ORDER BY validated_at",a.cell(),a.facility(),id));
   m.put("adjudications",rows("SELECT * FROM medicuria_insurance.adjudications WHERE cell_id=? AND facility_id=? AND claim_id=? ORDER BY recorded_at",a.cell(),a.facility(),id));
   m.put("appeals",rows("SELECT * FROM medicuria_insurance.appeals WHERE cell_id=? AND facility_id=? AND claim_id=? ORDER BY created_at",a.cell(),a.facility(),id));
   m.put("settlement",rows("SELECT * FROM medicuria_insurance.settlements WHERE cell_id=? AND facility_id=? AND claim_id=?",a.cell(),a.facility(),id).stream().findFirst().orElse(null));
   return m;
  });
 }
 /** The status changes of one record, oldest first, each with the reason that was given for it. */
 public List<Map<String,Object>> history(Actor a,String kind,UUID id,int lim){
  a.require("m20:read");
  return scoped(a,()->rows("SELECT t.from_status,t.to_status,t.actor_id,t.version,t.occurred_at,(SELECT r.reason FROM medicuria_insurance.transition_reasons r JOIN medicuria_insurance.audit_events e ON e.id=r.audit_event_id "+
   "WHERE r.cell_id=t.cell_id AND r.facility_id=t.facility_id AND r.aggregate_id=t.aggregate_id AND e.version=t.version AND e.actor_id=t.actor_id LIMIT 1) AS reason "+
   "FROM medicuria_insurance.transition_events t WHERE t.cell_id=? AND t.facility_id=? AND t.aggregate_kind=? AND t.aggregate_id=? ORDER BY t.occurred_at,t.version LIMIT ?",
   a.cell(),a.facility(),kind,id,limit(lim)));
 }
 // ---------------------------------------------------------------- configuration (ships empty)
 public Reply createPayer(Actor a,UUID key,String name){return createPayer(a,key,name,PayerTerms.NONE);}
 /** The drawn payer terms (code, plan, covers, patient share, days to claim, exclusions): optional, written once with the proposal and
  *  reviewed by the independent person who activates or refuses it (V137 freezes them afterwards). */
 public record PayerTerms(String code,String plan,String covers,java.math.BigDecimal patientSharePercent,Integer claimDays,String exclusions){
  public static final PayerTerms NONE=new PayerTerms(null,null,null,null,null,null);
 }
 private static String optText(String v,int max){if(v==null||v.isBlank())return null;if(v.length()>max)throw new Problem("invalid_request");return v.trim();}
 /** Proposes an insurer (status DRAFT). Needs m20:configure. It cannot be used for covers or claims until another person puts it in use. */
 public Reply createPayer(Actor a,UUID key,String name,PayerTerms t){
  a.require("m20:configure");String n=req(name,160,"invalid_name");
  PayerTerms x=t==null?PayerTerms.NONE:t;
  String code=optText(x.code(),40);
  if(code!=null&&!code.matches("[A-Za-z0-9_.-]{1,40}"))throw new Problem("invalid_code");
  java.math.BigDecimal share=x.patientSharePercent();
  if(share!=null&&(share.signum()<0||share.compareTo(java.math.BigDecimal.valueOf(100))>0||share.scale()>2))throw new Problem("invalid_percent");
  Integer days=x.claimDays();
  if(days!=null&&(days<1||days>730))throw new Problem("invalid_days");
  String plan=optText(x.plan(),160),covers=optText(x.covers(),500),excl=optText(x.exclusions(),500);
  Map<String,Object> fp=new LinkedHashMap<>();fp.put("name",n);fp.put("code",String.valueOf(code));fp.put("plan",String.valueOf(plan));fp.put("covers",String.valueOf(covers));
  fp.put("share",String.valueOf(share));fp.put("days",String.valueOf(days));fp.put("excl",String.valueOf(excl));
  return command(a,key,"payer.create",fp,()->{
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_insurance.payers(id,cell_id,facility_id,name,created_by,payer_code,plan_name,covers,patient_share_percent,claim_days,exclusions) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),n.trim(),a.id(),code,plan,covers,share,days,excl);
   event(a,key,"PAYER",id,null,"DRAFT",1,"create");return ok(201,id,"DRAFT",1);
  });
 }
 /** The steps of the insurer and claim pages that need a second person unless the hospital decided otherwise (V1301). All shipped on. */
 static final String SETUP="insurer_setup_second_person",AGREEMENT="insurer_agreement_second_person",CHECK="claim_check_second_person",
  PAYMENT_ANSWER="claim_payment_answer_second_person",WRITE_OFF="claim_write_off_second_person";
 static final List<String> SECOND_PERSON=List.of(SETUP,AGREEMENT,CHECK,PAYMENT_ANSWER,WRITE_OFF);
 /** May one person take both steps? Asked in the database, so this service and the checks of the tables always agree. Call inside the scoped transaction. */
 boolean onePerson(Actor a,String setting){return Boolean.TRUE.equals(jdbc.queryForObject("SELECT medicuria_insurance.one_person_allowed(?,?,?)",Boolean.class,a.cell(),a.facility(),setting));}
 /** Refuses the person who took the first step, unless the hospital lets one person do both. True when one person now does both: the audit says so. */
 private boolean alone(Actor a,String setting,Object...first){
  if(!Arrays.asList(first).contains(a.id()))return false;
  if(!onePerson(a,setting))throw new Problem("independent_checker_required");
  return true;
 }
 /** The line of its own in the audit when one person did both steps, in the transaction of the decision. For the audit only: no other service is told. */
 private void decidedAlone(Actor a,UUID key,String kind,UUID id,long version){
  jdbc.update("INSERT INTO medicuria_insurance.audit_events(id,cell_id,facility_id,aggregate_id,action,version,actor_id,command_id) VALUES(?,?,?,?,?,?,?,?)",
   UUID.randomUUID(),a.cell(),a.facility(),id,kind.toLowerCase()+".one_person_decided",version,a.id(),key);
 }
 /** The drawn "Refuse" of a proposed insurer, with a reason. Final. Another person than the proposer, unless the hospital lets one person do both (the DB CHECK reads the same setting). */
 public Reply refusePayer(Actor a,UUID key,UUID payer,long expected,String reason){
  a.require("m20:payer_activate");
  String why=req(reason,500,"reason_required");
  return command(a,key,"payer.REFUSED",Map.of("id",id(payer),"v",expected,"why",why),()->{
   var p=lock(a,"payers",payer);expect(p,expected);
   if(!"DRAFT".equals(p.get("status")))throw new Problem("invalid_transition");
   boolean alone=alone(a,SETUP,p.get("created_by"));
   long v=expected+1;
   jdbc.update("UPDATE medicuria_insurance.payers SET status='REFUSED',version=?,activated_by=?,decision_note=?,updated_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",
    v,a.id(),why.trim(),payer,a.cell(),a.facility());
   UUID ev=event(a,key,"PAYER",payer,"DRAFT","REFUSED",v,"refused");reason(a,payer,ev,why);if(alone)decidedAlone(a,key,"PAYER",payer,v);return ok(200,payer,"REFUSED",v);
  });
 }
 /** Activation needs at least one configured code, and a second person unless the hospital lets one person do both (the DB checks the same). */
 public Reply setPayerStatus(Actor a,UUID key,UUID payer,long expected,String target){return setPayerStatus(a,key,payer,expected,target,null);}
 /**
  * Puts an insurer in use or suspends it. Needs m20:payer_activate. The person who added the insurer, or changed its rules since it was last in use,
  * cannot put it in use, unless the hospital lets one person do both. Doing so also approves the rules still proposed (by others, or all when one person may).
  */
 public Reply setPayerStatus(Actor a,UUID key,UUID payer,long expected,String target,String reasonText){
  a.require("m20:payer_activate");String note=why(reasonText);
  if("REFUSED".equals(target))throw new Problem("reason_required"); // refusal goes through refusePayer, which needs a reason
  if(!List.of("ACTIVE","SUSPENDED").contains(target))throw new Problem("invalid_request");
  return command(a,key,"payer."+target,Map.of("id",payer,"v",expected),()->{
   var p=lock(a,"payers",payer);expect(p,expected);
   String from=(String)p.get("status");
   if("REFUSED".equals(from))throw new Problem("invalid_transition"); // refused is final, before any check of the target state
   boolean both=false,mayBoth="ACTIVE".equals(target)&&onePerson(a,SETUP);
   if("ACTIVE".equals(target)){
    // Second person for financial rules: whoever added or retired a rule since the payer was last put in use cannot put it back in use.
    Long mine=jdbc.queryForObject("SELECT count(*) FROM medicuria_insurance.audit_events e WHERE e.cell_id=? AND e.facility_id=? AND e.aggregate_id=? AND e.actor_id=? "+
     "AND e.action IN ('payer.rule_added','payer.rule_retired') AND e.occurred_at>coalesce((SELECT max(x.occurred_at) FROM medicuria_insurance.audit_events x "+
     "WHERE x.cell_id=e.cell_id AND x.facility_id=e.facility_id AND x.aggregate_id=e.aggregate_id AND x.action='payer.active'),'-infinity'::timestamptz)",Long.class,a.cell(),a.facility(),payer,a.id());
    both=a.id().equals(p.get("created_by"))||mine!=null&&mine>0;
    if(both&&!mayBoth)throw new Problem("independent_checker_required");
    if(countRules(a,payer,"CODE")==0)throw new Problem("payer_rules_not_configured");
   }
   if("REFUSED".equals(from)||"DRAFT".equals(from)&&"SUSPENDED".equals(target)||from.equals(target))throw new Problem("invalid_transition");
   long v=expected+1;
   jdbc.update("UPDATE medicuria_insurance.payers SET status=?,version=?,activated_by=CASE WHEN ?='ACTIVE' THEN ? ELSE activated_by END,updated_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",
    target,v,target,a.id(),payer,a.cell(),a.facility());
   if("ACTIVE".equals(target))  // the independent activator approves the rules still proposed (V138)
    jdbc.update("UPDATE medicuria_insurance.payer_rules SET review_status='APPROVED',reviewed_by=?,reviewed_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND payer_id=? AND review_status='PROPOSED' AND retired_at IS NULL AND (created_by<>? OR ?)",
     a.id(),a.cell(),a.facility(),payer,a.id(),mayBoth);
   UUID ev=event(a,key,"PAYER",payer,from,target,v,target.toLowerCase());reason(a,payer,ev,note);if(both)decidedAlone(a,key,"PAYER",payer,v);return ok(200,payer,target,v);
  });
 }
 /**
  * Adds a rule of an insurer: a code it accepts, whether a code needs its agreement first, or a ground for appeal. Needs m20:configure. An insurer in
  * use must be suspended first, so its rules never change under running claims.
  */
 public Reply addRule(Actor a,UUID key,UUID payer,String kind,String system,String code,String description,Boolean requiresAuthorization){
  a.require("m20:configure");
  if(kind==null||!List.of("CODE","AUTH_REQUIRED","APPEAL_GROUND").contains(kind))throw new Problem("invalid_rule_kind");
  if(system==null||!system.matches("[A-Za-z0-9_.-]{1,40}")||code==null||!code.matches("[A-Za-z0-9_.-]{1,64}"))throw new Problem("invalid_code");
  if(("AUTH_REQUIRED".equals(kind))!=(requiresAuthorization!=null))throw new Problem("invalid_rule");
  if(description!=null&&description.length()>240)throw new Problem("invalid_request");
  Map<String,Object> payload=new LinkedHashMap<>();payload.put("p",payer);payload.put("k",kind);payload.put("s",system);payload.put("c",code);payload.put("a",requiresAuthorization);
  return command(a,key,"rule.add",payload,()->{
   var p=lock(a,"payers",id(payer));
   if("ACTIVE".equals(p.get("status")))throw new Problem("payer_active_suspend_first");
   if(rule(a,payer,kind,system,code))throw new Problem("duplicate_entry");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_insurance.payer_rules(id,cell_id,facility_id,payer_id,rule_kind,code_system,code,description,requires_authorization,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),payer,kind,system,code,description,requiresAuthorization,a.id());
   event(a,key,"PAYER",payer,null,"RULE",1,"rule_added");return ok(201,id,"PROPOSED",1);
  });
 }
 /** Drawn "Change the rules" (V139): a terms change is a proposal (one open per payer) with a reason. */
 public Reply proposeTerms(Actor a,UUID key,UUID payer,java.math.BigDecimal share,Integer days,String needs,String reasonText){
  a.require("m20:configure");
  if(share!=null&&(share.signum()<0||share.compareTo(java.math.BigDecimal.valueOf(100))>0||share.scale()>2))throw new Problem("invalid_percent");
  if(days!=null&&(days<1||days>730))throw new Problem("invalid_days");
  String n=optText(needs,500),why=req(reasonText,500,"reason_required");
  Map<String,Object> fp=new LinkedHashMap<>();fp.put("p",id(payer));fp.put("s",String.valueOf(share));fp.put("d",String.valueOf(days));fp.put("n",String.valueOf(n));fp.put("w",why);
  return command(a,key,"payer.terms_propose",fp,()->{
   lock(a,"payers",payer);
   Long open=jdbc.queryForObject("SELECT count(*) FROM medicuria_insurance.payer_term_proposals WHERE cell_id=? AND facility_id=? AND payer_id=? AND status='PROPOSED'",Long.class,a.cell(),a.facility(),payer);
   if(open!=null&&open>0)throw new Problem("duplicate_entry");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_insurance.payer_term_proposals(id,cell_id,facility_id,payer_id,patient_share_percent,claim_days,needs_authorization_note,reason,proposed_by) VALUES(?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),payer,share,days,n,why.trim(),a.id());
   UUID ev=event(a,key,"PAYER",payer,null,"TERMS",1,"terms_proposed");reason(a,payer,ev,why);return ok(201,id,"PROPOSED",1);
  });
 }
 public List<Map<String,Object>> termProposals(Actor a,UUID payer){
  a.require("m20:read");
  return scoped(a,()->rows("SELECT * FROM medicuria_insurance.payer_term_proposals WHERE cell_id=? AND facility_id=? AND payer_id=? ORDER BY created_at DESC LIMIT 50",a.cell(),a.facility(),payer));
 }
 /** The second person on a terms proposal; an approval is applied to the payer in the same transaction (the DB guard checks it). */
 public Reply decideTerms(Actor a,UUID key,UUID proposal,String decision,String note){
  a.require("m20:payer_activate");
  if(!List.of("APPROVED","REFUSED").contains(decision))throw new Problem("invalid_request");
  String why=why(note);if("REFUSED".equals(decision)&&why==null)throw new Problem("reason_required");
  return command(a,key,"payer.terms_decide",Map.of("id",id(proposal),"d",decision,"w",String.valueOf(why)),()->{
   var t=lock(a,"payer_term_proposals",proposal);
   if(!"PROPOSED".equals(t.get("status")))throw new Problem("invalid_transition");
   boolean alone=alone(a,SETUP,t.get("proposed_by"));
   UUID payer=(UUID)t.get("payer_id");var p=lock(a,"payers",payer);
   jdbc.update("UPDATE medicuria_insurance.payer_term_proposals SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=? WHERE id=? AND cell_id=? AND facility_id=?",decision,a.id(),why,proposal,a.cell(),a.facility());
   long v=((Number)p.get("version")).longValue();
   if("APPROVED".equals(decision)){
    v=v+1;
    jdbc.update("UPDATE medicuria_insurance.payers SET patient_share_percent=?,claim_days=?,needs_authorization_note=?,terms_proposal_id=?,version=?,updated_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",
     t.get("patient_share_percent"),t.get("claim_days"),t.get("needs_authorization_note"),proposal,v,payer,a.cell(),a.facility());
   }
   UUID ev=event(a,key,"PAYER",payer,null,"TERMS",v,"terms_"+decision.toLowerCase());reason(a,payer,ev,why);if(alone)decidedAlone(a,key,"PAYER",payer,v);return ok(200,proposal,decision,v);
  });
 }
 /** Decides a proposed payer rule: APPROVED or REFUSED, by another person than the one who added it unless the hospital lets one person do both; a refusal needs a reason. */
 public Reply reviewRule(Actor a,UUID key,UUID rule,String decision,String reasonText){
  a.require("m20:payer_activate");
  if(!List.of("APPROVED","REFUSED").contains(decision))throw new Problem("invalid_request");
  String note=why(reasonText);
  if("REFUSED".equals(decision)&&note==null)throw new Problem("reason_required");
  return command(a,key,"rule.review",Map.of("id",id(rule),"d",decision,"why",String.valueOf(note)),()->{
   var r=lock(a,"payer_rules",rule);
   if(!"PROPOSED".equals(r.get("review_status"))||r.get("retired_at")!=null)throw new Problem("invalid_transition");
   boolean alone=alone(a,SETUP,r.get("created_by"));
   UUID payer=(UUID)r.get("payer_id");
   if("ACTIVE".equals(lock(a,"payers",payer).get("status")))throw new Problem("payer_active_suspend_first");
   jdbc.update("UPDATE medicuria_insurance.payer_rules SET review_status=?,reviewed_by=?,reviewed_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",decision,a.id(),rule,a.cell(),a.facility());
   UUID ev=event(a,key,"PAYER",payer,null,"RULE",1,"rule_"+decision.toLowerCase());reason(a,payer,ev,note);if(alone)decidedAlone(a,key,"PAYER",payer,1);return ok(200,rule,decision,1);
  });
 }
 /** Takes a rule out of use without deleting it. Needs m20:configure, and the insurer must be suspended first. */
 public Reply retireRule(Actor a,UUID key,UUID rule){
  a.require("m20:configure");
  return command(a,key,"rule.retire",Map.of("id",id(rule)),()->{
   var r=lock(a,"payer_rules",rule);
   if(r.get("retired_at")!=null)throw new Problem("invalid_transition");
   if("ACTIVE".equals(lock(a,"payers",(UUID)r.get("payer_id")).get("status")))throw new Problem("payer_active_suspend_first");
   jdbc.update("UPDATE medicuria_insurance.payer_rules SET retired_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",rule,a.cell(),a.facility());
   event(a,key,"PAYER",(UUID)r.get("payer_id"),null,"RULE",1,"rule_retired");return ok(200,rule,"RETIRED",1);
  });
 }
 // ---------------------------------------------------------------- coverage and eligibility (M20-S01)
 public Reply createCoverage(Actor a,UUID key,UUID patient,UUID payer,String policy,String member,String holder,LocalDate from,LocalDate to){
  return createCoverage(a,key,patient,payer,policy,member,holder,from,to,null);
 }
 /**
  * Records that a patient is insured, with policy and member numbers. Needs m20:coverage and an active insurer. The card number joins the request
  * fingerprint only when it is given, so earlier requests without it still match.
  *
  * <p>The registration desk records a cover with its own narrow right, m20:cover_record_desk, and only while the hospital's setting
  * reception_records_cover is on (off at the start). Such a row is marked recorded_at_desk, and the database refuses the mark while the setting is off (V1303).
  */
 public Reply createCoverage(Actor a,UUID key,UUID patient,UUID payer,String policy,String member,String holder,LocalDate from,LocalDate to,String card){
  boolean desk=!a.permissions().contains("m20:coverage");
  if(!a.permissions().contains("m20:coverage"))a.require("m20:cover_record_desk");
  String cardRef=card==null||card.isBlank()?null:req(card.trim(),80,"invalid_card");
  id(patient);id(payer);req(policy,80,"invalid_policy");req(member,80,"invalid_member");
  if(from==null||(to!=null&&to.isBefore(from))||(holder!=null&&holder.length()>80))throw new Problem("invalid_dates");
  Map<String,Object> payload=new LinkedHashMap<>();payload.put("pt",patient);payload.put("py",payer);payload.put("po",policy);payload.put("m",member);payload.put("h",holder);payload.put("f",from);payload.put("t",to);if(cardRef!=null)payload.put("c",cardRef);
  return command(a,key,"coverage.create",payload,()->{
   if(desk&&!deskRecordsCover(a))throw new Problem("reception_cover_off");
   payerActive(a,payer);UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_insurance.coverages(id,cell_id,facility_id,patient_ref,payer_id,policy_ref,member_ref,holder_ref,coverage_from,coverage_to,created_by,card_ref,recorded_at_desk) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),patient,payer,policy,member,holder,from,to,a.id(),cardRef,desk);
   event(a,key,"COVERAGE",id,null,"ACTIVE",1,"create");return ok(201,id,"ACTIVE",1);
  });
 }
 /** The hospital's setting "Reception records the patient's insurance cover" (reception_records_cover, V1303): the newest approved decision, else off. Call inside a scoped transaction. */
 boolean deskRecordsCover(Actor a){
  return Boolean.TRUE.equals(jdbc.queryForObject("SELECT medicuria_insurance.reception_records_cover(?,?)",Boolean.class,a.cell(),a.facility()));
 }
 /**
  * What the registration desk needs to record a cover: whether the hospital lets it ("recording"), and then the insurers in use, by id and name only.
  * With the setting off the list is empty and the answer says so; it is no refusal, so the desk page simply keeps sending the patient to the insurance desk.
  */
 public Map<String,Object> deskInsurers(Actor a){
  a.require("m20:cover_record_desk");
  return scoped(a,()->{
   Map<String,Object> m=new LinkedHashMap<>();
   boolean on=deskRecordsCover(a);
   m.put("recording",on);
   m.put("items",on?rows("SELECT id,name FROM medicuria_insurance.payers WHERE cell_id=? AND facility_id=? AND status='ACTIVE' ORDER BY name LIMIT 200",a.cell(),a.facility()):List.of());
   return m;
  });
 }
 public Reply endCoverage(Actor a,UUID key,UUID coverage,long expected,LocalDate end){return endCoverage(a,key,coverage,expected,end,null);}
 /** Ends a cover on a date not before its start; the record is kept. Needs m20:coverage. */
 public Reply endCoverage(Actor a,UUID key,UUID coverage,long expected,LocalDate end,String reasonText){
  a.require("m20:coverage");String note=why(reasonText);
  return command(a,key,"coverage.end",Map.of("id",id(coverage),"v",expected,"e",String.valueOf(end),"why",String.valueOf(note)),()->{
   var c=lock(a,"coverages",coverage);expect(c,expected);
   if("ENDED".equals(c.get("status")))throw new Problem("invalid_transition");
   LocalDate start=((java.sql.Date)c.get("coverage_from")).toLocalDate();
   if(end==null||end.isBefore(start))throw new Problem("invalid_dates");
   jdbc.update("UPDATE medicuria_insurance.coverages SET status='ENDED',coverage_to=?,version=?,updated_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",end,expected+1,coverage,a.cell(),a.facility());
   UUID ev=event(a,key,"COVERAGE",coverage,"ACTIVE","ENDED",expected+1,"end");reason(a,coverage,ev,note);return ok(200,coverage,"ENDED",expected+1);
  });
 }
 /** The decision is a human's reading of a recorded payer response (reference + digest). INCONCLUSIVE and NOT_ELIGIBLE are recorded too. */
 public Reply recordEligibility(Actor a,UUID key,UUID coverage,String responseRef,String responseSha,String decision,
   LocalDate confirmedFrom,LocalDate confirmedTo,String exclusions,Instant validUntil){
  a.require("m20:eligibility");
  id(coverage);req(responseRef,120,"invalid_source_response");hash(responseSha);
  if(decision==null||!List.of("ELIGIBLE","NOT_ELIGIBLE","INCONCLUSIVE").contains(decision))throw new Problem("invalid_decision");
  if(exclusions!=null&&exclusions.length()>1000)throw new Problem("invalid_request");
  if(validUntil==null||!validUntil.isAfter(clock.instant()))throw new Problem("invalid_valid_until");
  if("ELIGIBLE".equals(decision)&&confirmedFrom==null)throw new Problem("invalid_dates");
  if(confirmedFrom!=null&&confirmedTo!=null&&confirmedTo.isBefore(confirmedFrom))throw new Problem("invalid_dates");
  Map<String,Object> payload=new LinkedHashMap<>();payload.put("c",coverage);payload.put("r",responseRef);payload.put("s",responseSha);payload.put("d",decision);
  payload.put("f",confirmedFrom);payload.put("t",confirmedTo);payload.put("x",exclusions);payload.put("u",validUntil);
  return command(a,key,"eligibility.record",payload,()->{
   var c=lock(a,"coverages",coverage);
   if(!"ACTIVE".equals(c.get("status")))throw new Problem("coverage_not_active");
   payerActive(a,(UUID)c.get("payer_id"));
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_insurance.eligibility_checks(id,cell_id,facility_id,coverage_id,patient_ref,payer_id,source_response_ref,source_response_sha256,decision,confirmed_from,confirmed_to,exclusions,valid_until,decided_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),coverage,c.get("patient_ref"),c.get("payer_id"),responseRef,responseSha,decision,confirmedFrom,confirmedTo,exclusions,Timestamp.from(validUntil),a.id());
   event(a,key,"ELIGIBILITY",id,null,decision,1,"record");return ok(201,id,decision,1);
  });
 }
 // ---------------------------------------------------------------- authorization (M20-S02, S03)
 public Reply createAuthorization(Actor a,UUID key,UUID eligibility,UUID encounter,LocalDate from,LocalDate to,List<ServiceLine> services,
   String supportRef,String supportSha,Instant responseDueAt){
  a.require("m20:auth_request");
  id(eligibility);id(encounter);req(supportRef,120,"invalid_clinical_support");hash(supportSha);
  if(from==null||to==null||to.isBefore(from))throw new Problem("invalid_dates");
  if(services==null||services.isEmpty()||services.size()>100)throw new Problem("invalid_services");
  Map<String,Object> payload=new LinkedHashMap<>();payload.put("e",eligibility);payload.put("n",encounter);payload.put("f",from);payload.put("t",to);
  payload.put("s",services);payload.put("r",supportRef);payload.put("h",supportSha);payload.put("d",responseDueAt);
  return command(a,key,"authorization.create",payload,()->{
   var el=jdbc.queryForList("SELECT * FROM medicuria_insurance.eligibility_checks WHERE cell_id=? AND facility_id=? AND id=?",a.cell(),a.facility(),eligibility);
   if(el.isEmpty())throw new Problem("not_found");
   var e=el.get(0);
   requireUsableEligibility(e,from,to);
   // A cover may have ended after the insurer's eligibility answer: no care after that day is asked for.
   java.sql.Date coverEnd=(java.sql.Date)lock(a,"coverages",(UUID)e.get("coverage_id")).get("coverage_to");
   if(coverEnd!=null&&from.isAfter(coverEnd.toLocalDate()))throw new Problem("outside_confirmed_coverage");
   UUID payer=(UUID)e.get("payer_id");payerActive(a,payer);
   long estimate=0;Set<String> seen=new HashSet<>();
   for(ServiceLine s:services){
    if(s==null||s.quantity()<=0||s.estimatedMinor()<0)throw new Problem("invalid_services");
    if(!seen.add(s.codeSystem()+"|"+s.serviceCode()))throw new Problem("duplicate_entry");
    if(!rule(a,payer,"CODE",String.valueOf(s.codeSystem()),String.valueOf(s.serviceCode())))throw new Problem("code_not_configured");
    estimate=Math.addExact(estimate,s.estimatedMinor());
   }
   String cur=currency(currencyOf(a,payer));
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_insurance.authorizations(id,cell_id,facility_id,patient_ref,encounter_ref,coverage_id,payer_id,eligibility_id,requested_from,requested_to,estimate_minor,currency,clinical_support_ref,clinical_support_sha256,response_due_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),e.get("patient_ref"),encounter,e.get("coverage_id"),payer,eligibility,from,to,estimate,cur,supportRef,supportSha,
    responseDueAt==null?null:Timestamp.from(responseDueAt),a.id());
   for(ServiceLine s:services)
    jdbc.update("INSERT INTO medicuria_insurance.authorization_services(id,cell_id,facility_id,authorization_id,code_system,service_code,quantity,estimated_minor) VALUES(?,?,?,?,?,?,?,?)",
     UUID.randomUUID(),a.cell(),a.facility(),id,s.codeSystem(),s.serviceCode(),s.quantity(),s.estimatedMinor());
   event(a,key,"AUTHORIZATION",id,null,"DRAFT",1,"create");return ok(201,id,"DRAFT",1);
  });
 }
 /** Authorization estimates need a currency; it is not guessable, so it must come from configuration (an unconfigured payer fails closed). */
 private String currencyOf(Actor a,UUID payer){
  var r=jdbc.queryForList("SELECT code FROM medicuria_insurance.payer_rules WHERE cell_id=? AND facility_id=? AND payer_id=? AND rule_kind='CODE' AND code_system='CURRENCY' AND retired_at IS NULL AND review_status<>'REFUSED'",
   String.class,a.cell(),a.facility(),payer);
  if(r.size()!=1)throw new Problem("currency_not_configured");
  return r.get(0);
 }
 /** The insurer must have confirmed the patient, the confirmation must still be valid, and the whole care period must lie inside the confirmed dates. */
 private void requireUsableEligibility(Map<String,Object> e,LocalDate from,LocalDate to){
  if(!"ELIGIBLE".equals(e.get("decision")))throw new Problem("eligibility_not_confirmed");
  if(!((Timestamp)e.get("valid_until")).toInstant().isAfter(clock.instant()))throw new Problem("eligibility_expired");
  LocalDate cf=((java.sql.Date)e.get("confirmed_from")).toLocalDate();
  LocalDate ct=e.get("confirmed_to")==null?null:((java.sql.Date)e.get("confirmed_to")).toLocalDate();
  if(from.isBefore(cf)||(ct!=null&&to.isAfter(ct)))throw new Problem("outside_confirmed_coverage");
 }
 /** Fingerprint of what is sent to the insurer. The keys are sorted, so the same request always gives the same value. */
 private String authContent(Map<String,Object> auth,List<Map<String,Object>> services){
  Map<String,Object> m=new TreeMap<>();m.put("id",String.valueOf(auth.get("id")));m.put("payer",String.valueOf(auth.get("payer_id")));
  m.put("encounter",String.valueOf(auth.get("encounter_ref")));m.put("from",String.valueOf(auth.get("requested_from")));
  m.put("to",String.valueOf(auth.get("requested_to")));m.put("estimate",auth.get("estimate_minor"));m.put("support",auth.get("clinical_support_sha256"));
  m.put("services",services);return sha(encode(m));
 }
 /**
  * Sends a drafted request to the insurer. Needs m20:auth_request. The patient's confirmation is checked again at this moment. The status changes only
  * after the gateway returns a receipt.
  */
 public Reply submitAuthorization(Actor a,UUID key,UUID authId,long expected){
  a.require("m20:auth_request");
  return command(a,key,"authorization.submit",Map.of("id",id(authId),"v",expected),()->{
   var au=lock(a,"authorizations",authId);expect(au,expected);
   if(!"DRAFT".equals(au.get("status")))throw new Problem("invalid_transition");
   var e=jdbc.queryForMap("SELECT * FROM medicuria_insurance.eligibility_checks WHERE cell_id=? AND facility_id=? AND id=?",a.cell(),a.facility(),au.get("eligibility_id"));
   requireUsableEligibility(e,((java.sql.Date)au.get("requested_from")).toLocalDate(),((java.sql.Date)au.get("requested_to")).toLocalDate());
   payerActive(a,(UUID)au.get("payer_id"));
   var services=rows("SELECT code_system,service_code,quantity,estimated_minor FROM medicuria_insurance.authorization_services WHERE cell_id=? AND facility_id=? AND authorization_id=? ORDER BY service_code",a.cell(),a.facility(),authId);
   String receipt=req(gateway.send(PayerGateway.Kind.AUTHORIZATION,(UUID)au.get("payer_id"),authId,authContent(au,services),key),160,"payer_gateway_failed");
   long v=expected+1;
   jdbc.update("UPDATE medicuria_insurance.authorizations SET status='SUBMITTED',version=?,submitted_by=?,submitted_at=clock_timestamp(),receipt_ref=?,updated_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",
    v,a.id(),receipt,authId,a.cell(),a.facility());
   event(a,key,"AUTHORIZATION",authId,"DRAFT","SUBMITTED",v,"submit");return ok(200,authId,"SUBMITTED",v);
  });
 }
 // ---------------------------------------------------------------- who records the insurer's answer (setting insurer_answer_recorder)
 /** The two jobs' rights. The officer's right counts only while the hospital's setting names the insurance officer. */
 static final String ANSWER_MANAGER="m20:auth_record",ANSWER_OFFICER="m20:auth_record_officer",ANSWER_KEY="insurer_answer_recorder";
 /** The choices: the job, or both. */
 static final List<String> ANSWER_CHOICES=List.of("FINANCE_MANAGER","INSURANCE_OFFICER","EITHER");
 /** The setting in force: the newest approved change, else the finance manager, as before. Call inside the scoped transaction that uses it. */
 String answerRule(Actor a){
  var r=jdbc.queryForList("SELECT text_value FROM medicuria_insurance.register_setting_changes WHERE cell_id=? AND facility_id=? AND setting_key=? AND status='APPROVED' "+
   "ORDER BY decided_at DESC LIMIT 1",String.class,a.cell(),a.facility(),ANSWER_KEY);
  return r.isEmpty()?ANSWER_CHOICES.getFirst():r.getFirst();
 }
 /** The job for which this person may record an answer under a rule, or null. It is stamped on the row, and the database checks it again. */
 static String answerSide(Set<String> rights,String rule){
  if(rights.contains(ANSWER_MANAGER)&&!"INSURANCE_OFFICER".equals(rule))return "FINANCE_MANAGER";
  if(rights.contains(ANSWER_OFFICER)&&!"FINANCE_MANAGER".equals(rule))return "INSURANCE_OFFICER";
  return null;
 }
 /** Refuses a person with neither right, and a person whose job the hospital did not choose. */
 String requireAnswerSide(Actor a){
  mayAnswer(a);
  String side=answerSide(a.permissions(),answerRule(a));
  if(side==null)throw new Problem("answer_recorder_other_job");
  return side;
 }
 private static void mayAnswer(Actor a){
  if(!a.permissions().contains("m20:auth_record_officer"))a.require("m20:auth_record");
 }
 /**
  * Records the insurer's answer with its reference and document fingerprint. Needs the right of the job the hospital chose. An approval needs an amount and an end date in the
  * future; a refusal needs its reason code.
  */
 public Reply recordAuthorizationDecision(Actor a,UUID key,UUID authId,long expected,String outcome,String decisionRef,String decisionSha,
   Long approvedMinor,Integer limitUnits,String denialReason,Instant validUntil){
  mayAnswer(a);
  if(outcome==null||!List.of("APPROVED","DENIED").contains(outcome))throw new Problem("invalid_decision");
  req(decisionRef,120,"invalid_decision_ref");hash(decisionSha);
  if("APPROVED".equals(outcome)){money(approvedMinor);if(limitUnits!=null&&limitUnits<0)throw new Problem("invalid_request");
   if(validUntil==null||!validUntil.isAfter(clock.instant()))throw new Problem("invalid_valid_until");}
  else if(denialReason==null||!denialReason.matches("[A-Za-z0-9_.-]{1,64}"))throw new Problem("invalid_denial_reason");
  Map<String,Object> payload=new LinkedHashMap<>();payload.put("id",authId);payload.put("v",expected);payload.put("o",outcome);payload.put("r",decisionRef);
  payload.put("s",decisionSha);payload.put("a",approvedMinor);payload.put("l",limitUnits);payload.put("d",denialReason);payload.put("u",validUntil);
  return command(a,key,"authorization.decide",payload,()->{
   var au=lock(a,"authorizations",id(authId));expect(au,expected);
   if(!"SUBMITTED".equals(au.get("status")))throw new Problem("invalid_transition");
   String side=requireAnswerSide(a);
   // The payer's decision is recorded by someone who neither drafted nor submitted the request, unless the hospital lets one person do both.
   boolean alone=alone(a,AGREEMENT,au.get("submitted_by"),au.get("created_by"));
   long v=expected+1;
   jdbc.update("UPDATE medicuria_insurance.authorizations SET status=?,version=?,decided_by=?,answered_as=?,decided_at=clock_timestamp(),decision_ref=?,decision_sha256=?,approved_minor=?,limit_units=?,denial_reason_code=?,valid_until=?,updated_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",
    outcome,v,a.id(),side,decisionRef,decisionSha,"APPROVED".equals(outcome)?approvedMinor:null,"APPROVED".equals(outcome)?limitUnits:null,
    "DENIED".equals(outcome)?denialReason:null,"APPROVED".equals(outcome)?Timestamp.from(validUntil):null,authId,a.cell(),a.facility());
   event(a,key,"AUTHORIZATION",authId,"SUBMITTED",outcome,v,outcome.toLowerCase());if(alone)decidedAlone(a,key,"AUTHORIZATION",authId,v);return ok(200,authId,outcome,v);
  });
 }
 /** action: cancel (DRAFT or APPROVED) or expire (APPROVED past valid_until; the clock decides, the caller cannot force it). */
 public Reply closeAuthorization(Actor a,UUID key,UUID authId,long expected,String action){
  if(!action.equals("expire"))a.require("m20:cancel");
  else if(!a.permissions().contains("m20:auth_record_officer"))a.require("m20:auth_record");
  if(!List.of("cancel","expire").contains(action))throw new Problem("invalid_request");
  return command(a,key,"authorization."+action,Map.of("id",id(authId),"v",expected),()->{
   var au=lock(a,"authorizations",authId);expect(au,expected);
   if(action.equals("expire"))requireAnswerSide(a);
   String from=(String)au.get("status");
   String to=action.equals("expire")?"EXPIRED":"CANCELLED";
   boolean legal=action.equals("expire")?"APPROVED".equals(from):("DRAFT".equals(from)||"APPROVED".equals(from));
   if(!legal)throw new Problem("invalid_transition");
   if(action.equals("expire")&&((Timestamp)au.get("valid_until")).toInstant().isAfter(clock.instant()))throw new Problem("not_yet_expired");
   long v=expected+1;
   jdbc.update("UPDATE medicuria_insurance.authorizations SET status=?,version=?,updated_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",to,v,authId,a.cell(),a.facility());
   event(a,key,"AUTHORIZATION",authId,from,to,v,action);return ok(200,authId,to,v);
  });
 }
 // ---------------------------------------------------------------- claims (M20-S04, S05, S06)
 private record Built(List<Map<String,Object>> lines,long total,String currency,String snapshot){}
 /**
  * Builds the claim lines from billing's charges, never from what a user typed. A charge that appears twice is refused, and the total is added with an
  * overflow check.
  */
 private Built buildLines(Actor a,UUID encounter){
  var charges=ledger.chargesForEncounter(a.cell(),a.facility(),encounter);
  if(charges==null||charges.charges()==null||charges.charges().isEmpty())throw new Problem("no_billable_charges");
  currency(charges.currency());req(charges.snapshotRef(),160,"billing_ledger_invalid_snapshot");
  List<Map<String,Object>> lines=new ArrayList<>();long total=0;Set<UUID> ids=new HashSet<>();
  for(var c:charges.charges()){
   if(!ids.add(c.chargeId()))throw new Problem("billing_ledger_invalid_charge");
   Map<String,Object> m=new LinkedHashMap<>();m.put("chargeId",c.chargeId().toString());m.put("codeSystem",c.codeSystem());m.put("code",c.code());
   m.put("description",c.description());m.put("quantity",c.quantity());m.put("unitMinor",c.unitMinor());m.put("totalMinor",c.totalMinor());
   lines.add(m);total=Math.addExact(total,c.totalMinor());
  }
  return new Built(lines,total,charges.currency(),charges.snapshotRef());
 }
 /**
  * A claim is a picture of the bill when it was prepared. Before it is checked and before it is sent, that picture is compared with the bill now: a service
  * cancelled or added since is never sent as it was. While billing does not answer nothing can be compared, and the claim goes on as before.
  */
 private void billUnchanged(Actor a,Map<String,Object> c,UUID claimId,int version){
  Built now;
  try{now=buildLines(a,(UUID)c.get("encounter_ref"));}
  catch(Problem e){
   if("no_billable_charges".equals(e.code))throw new Problem("bill_changed");
   if("billing_ledger_unavailable".equals(e.code))return;
   throw e;
  }
  var kept=one("SELECT lines,total_minor,currency FROM medicuria_insurance.claim_versions WHERE cell_id=? AND facility_id=? AND claim_id=? AND claim_version=?",a.cell(),a.facility(),claimId,version);
  @SuppressWarnings("unchecked")List<Map<String,Object>> lines=(List<Map<String,Object>>)kept.get("lines");
  if(!picture(lines).equals(picture(now.lines()))||((Number)kept.get("total_minor")).longValue()!=now.total()||!String.valueOf(kept.get("currency")).trim().equals(now.currency()))throw new Problem("bill_changed");
 }
 /** What makes two bills the same: each charge with its code, quantity and amount. Its order and its wording do not count. */
 private static Set<String> picture(List<Map<String,Object>> lines){
  Set<String> out=new HashSet<>();
  for(var l:lines)out.add(l.get("chargeId")+"|"+l.get("codeSystem")+"|"+l.get("code")+"|"+l.get("quantity")+"|"+l.get("totalMinor"));
  return out;
 }
 private String versionSha(Built b,List<UUID> auths,List<Evidence> ev){
  Map<String,Object> m=new TreeMap<>();m.put("lines",b.lines());m.put("total",b.total());m.put("currency",b.currency());m.put("snapshot",b.snapshot());
  m.put("auths",auths.stream().map(UUID::toString).sorted().toList());m.put("evidence",ev);return sha(encode(m));
 }
 /**
  * Every agreement attached to a claim must belong to the same cover and the same visit. Returned sorted without repeats, so the version fingerprint is
  * stable.
  */
 private List<UUID> checkAuths(Actor a,UUID coverage,UUID encounter,List<UUID> authIds){
  List<UUID> out=authIds==null?List.of():authIds.stream().distinct().sorted().toList();
  for(UUID u:out){
   var r=jdbc.queryForList("SELECT 1 FROM medicuria_insurance.authorizations WHERE cell_id=? AND facility_id=? AND id=? AND coverage_id=? AND encounter_ref=?",a.cell(),a.facility(),u,coverage,encounter);
   if(r.isEmpty())throw new Problem("authorization_reference_invalid");
  }
  return out;
 }
 private List<Evidence> checkEvidence(List<Evidence> ev){
  List<Evidence> out=ev==null?List.of():ev;
  if(out.size()>50)throw new Problem("invalid_evidence");
  for(Evidence e:out){if(e==null)throw new Problem("invalid_evidence");req(e.ref(),160,"invalid_evidence");hash(e.sha256());}
  return out;
 }
 /** Saves one claim version with its fingerprint. Versions are only ever added. */
 private void insertVersion(Actor a,UUID claim,int version,Built b,List<UUID> auths,List<Evidence> ev){
  String uuidArray="{"+String.join(",",auths.stream().map(UUID::toString).toList())+"}";
  jdbc.update("INSERT INTO medicuria_insurance.claim_versions(claim_id,claim_version,cell_id,facility_id,lines,total_minor,currency,authorization_ids,ledger_snapshot_ref,evidence,content_sha256,created_by) VALUES(?,?,?,?,?::jsonb,?,?,?::uuid[],?,?::jsonb,?,?)",
   claim,version,a.cell(),a.facility(),encode(b.lines()),b.total(),b.currency(),uuidArray,b.snapshot(),encode(ev),versionSha(b,auths,ev),a.id());
 }
 public Reply prepareClaim(Actor a,UUID key,UUID encounter,UUID coverage,List<UUID> authIds,List<Evidence> evidence){return prepareClaim(a,key,encounter,coverage,authIds,evidence,null);}
 /** As above, with the date of service the preparer recorded (optional; a claim without it is never relayed to the programmes service). */
 public Reply prepareClaim(Actor a,UUID key,UUID encounter,UUID coverage,List<UUID> authIds,List<Evidence> evidence,LocalDate serviceDate){
  a.require("m20:claim_prepare");id(encounter);id(coverage);
  Map<String,Object> payload=new LinkedHashMap<>();payload.put("n",encounter);payload.put("c",coverage);payload.put("a",authIds);payload.put("e",evidence);
  if(serviceDate!=null)payload.put("d",serviceDate.toString());
  LocalDate today=LocalDate.ofInstant(clock.instant(),zone(a));
  return command(a,key,"claim.prepare",payload,()->{
   var cov=lock(a,"coverages",coverage);
   // A cover that ended after the care still pays for it: the claim then needs the date of service, which must lie within the cover.
   if(!"ACTIVE".equals(cov.get("status"))&&serviceDate==null)throw new Problem("coverage_not_active");
   java.sql.Date coverEnd=(java.sql.Date)cov.get("coverage_to");
   if(serviceDate!=null&&(serviceDate.isAfter(today)||serviceDate.isBefore(((java.sql.Date)cov.get("coverage_from")).toLocalDate())
     ||coverEnd!=null&&serviceDate.isAfter(coverEnd.toLocalDate())))throw new Problem("invalid_service_date");
   UUID payer=(UUID)cov.get("payer_id");payerActive(a,payer);
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,20))",encounter.toString()+coverage);
   Long open=jdbc.queryForObject("SELECT count(*) FROM medicuria_insurance.claims WHERE cell_id=? AND facility_id=? AND encounter_ref=? AND coverage_id=? AND status<>'CANCELLED'",Long.class,a.cell(),a.facility(),encounter,coverage);
   if(open!=null&&open>0)throw new Problem("duplicate_entry");
   List<UUID> auths=checkAuths(a,coverage,encounter,authIds);List<Evidence> ev=checkEvidence(evidence);
   Built b=buildLines(a,encounter);UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_insurance.claims(id,cell_id,facility_id,patient_ref,encounter_ref,coverage_id,payer_id,currency,total_minor,prepared_by,service_date) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),cov.get("patient_ref"),encounter,coverage,payer,b.currency(),b.total(),a.id(),serviceDate==null?null:java.sql.Date.valueOf(serviceDate));
   insertVersion(a,id,1,b,auths,ev);
   event(a,key,"CLAIM",id,null,"DRAFT",1,"prepare");return ok(201,id,"DRAFT",1);
  });
 }
 /** Corrected content before submission: a NEW immutable claim version (the earlier one is retained); status returns to DRAFT. */
 public Reply reviseClaim(Actor a,UUID key,UUID claimId,long expected,List<UUID> authIds,List<Evidence> evidence){
  a.require("m20:claim_prepare");
  Map<String,Object> payload=new LinkedHashMap<>();payload.put("id",claimId);payload.put("v",expected);payload.put("a",authIds);payload.put("e",evidence);
  return command(a,key,"claim.revise",payload,()->{
   var c=lock(a,"claims",id(claimId));expect(c,expected);
   String from=(String)c.get("status");
   if(!"DRAFT".equals(from)&&!"VALIDATED".equals(from))throw new Problem("invalid_transition");
   List<UUID> auths=checkAuths(a,(UUID)c.get("coverage_id"),(UUID)c.get("encounter_ref"),authIds);List<Evidence> ev=checkEvidence(evidence);
   Built b=buildLines(a,(UUID)c.get("encounter_ref"));
   int nv=((Number)c.get("claim_version")).intValue()+1;long v=expected+1;
   insertVersion(a,claimId,nv,b,auths,ev);
   jdbc.update("UPDATE medicuria_insurance.claims SET status='DRAFT',version=?,claim_version=?,currency=?,total_minor=?,validated_by=NULL,updated_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",
    v,nv,b.currency(),b.total(),claimId,a.cell(),a.facility());
   event(a,key,"CLAIM",claimId,from,"DRAFT",v,"revise");return ok(200,claimId,"DRAFT",v);
  });
 }
 /**
  * Checks the CURRENT version against configured payer rules only. A payer with no configured codes cannot validate anything (fail closed);
  * failures are recorded (insert-only) and the claim stays DRAFT. A PASS comes from someone other than the preparer unless the hospital decided otherwise.
  */
 public Reply validateClaim(Actor a,UUID key,UUID claimId,long expected){
  a.require("m20:claim_validate");ZoneId zone=zone(a);
  return command(a,key,"claim.validate",Map.of("id",id(claimId),"v",expected),()->{
   var c=lock(a,"claims",claimId);expect(c,expected);
   if(!"DRAFT".equals(c.get("status")))throw new Problem("invalid_transition");
   boolean alone=alone(a,CHECK,c.get("prepared_by"));
   UUID payer=(UUID)c.get("payer_id");payerActive(a,payer);
   if(countRules(a,payer,"CODE")==0)throw new Problem("payer_rules_not_configured");
   int cv=((Number)c.get("claim_version")).intValue();billUnchanged(a,c,claimId,cv);
   var ver=one("SELECT lines,authorization_ids FROM medicuria_insurance.claim_versions WHERE cell_id=? AND facility_id=? AND claim_id=? AND claim_version=?",a.cell(),a.facility(),claimId,cv);
   @SuppressWarnings("unchecked")List<Map<String,Object>> lines=(List<Map<String,Object>>)ver.get("lines");
   @SuppressWarnings("unchecked")List<String> authIds=(List<String>)ver.get("authorization_ids");
   List<Map<String,Object>> findings=new ArrayList<>();
   // An agreement has to hold on the day of the care, not on the day the claim is checked: a claim of December is often checked in January, when the
   // agreement has run out. Without a recorded date of service it has to hold today, as before.
   java.sql.Date served=(java.sql.Date)c.get("service_date");
   Instant held=served==null?clock.instant():served.toLocalDate().atStartOfDay(zone).toInstant();
   for(var l:lines){
    String sys=(String)l.get("codeSystem"),code=(String)l.get("code");
    if(!rule(a,payer,"CODE",sys,code))findings.add(finding("CODE_NOT_CONFIGURED",sys,code));
    if(authRequired(a,payer,sys,code)){
     boolean covered=false;
     for(String au:authIds){
      var r=jdbc.queryForList("SELECT 1 FROM medicuria_insurance.authorizations x JOIN medicuria_insurance.authorization_services s ON s.cell_id=x.cell_id AND s.facility_id=x.facility_id AND s.authorization_id=x.id "+
       "WHERE x.cell_id=? AND x.facility_id=? AND x.id=?::uuid AND (x.status='APPROVED' OR x.status='EXPIRED' AND ?) AND x.valid_until>? AND s.code_system=? AND s.service_code=?",
       a.cell(),a.facility(),au,served!=null,Timestamp.from(held),sys,code);
      if(!r.isEmpty()){covered=true;break;}
     }
     if(!covered)findings.add(finding("AUTHORIZATION_REQUIRED",sys,code));
    }
   }
   // More than the insurer agreed to: the hospital chose whether the person is told, or the claim is stopped.
   String rule=overRule(a);
   List<Map<String,Object>> warnings="OFF".equals(rule)?List.of():overAgreement(a,lines,authIds,((String)c.get("currency")).trim(),served!=null,Timestamp.from(held));
   boolean over=!warnings.isEmpty();
   if("REFUSE".equals(rule)){findings.addAll(warnings);warnings=List.of();}
   String outcome=findings.isEmpty()?"PASS":"FAIL";
   List<Map<String,Object>> kept=new ArrayList<>(findings);kept.addAll(warnings);
   jdbc.update("INSERT INTO medicuria_insurance.claim_validations(id,cell_id,facility_id,claim_id,claim_version,outcome,findings,validator_id,over_agreement) VALUES(?,?,?,?,?,?,?::jsonb,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),claimId,cv,outcome,encode(kept),a.id(),over);
   long v=expected;String state="DRAFT";
   if("PASS".equals(outcome)){
    v=expected+1;state="VALIDATED";
    jdbc.update("UPDATE medicuria_insurance.claims SET status='VALIDATED',version=?,validated_by=?,updated_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",v,a.id(),claimId,a.cell(),a.facility());
   }
   event(a,key,"CLAIM",claimId,"DRAFT",state,v,"PASS".equals(outcome)?"validated":"validation_failed");if(alone)decidedAlone(a,key,"CLAIM",claimId,v);
   Map<String,Object> body=new LinkedHashMap<>();body.put("id",claimId.toString());body.put("status",state);body.put("version",v);body.put("outcome",outcome);body.put("findings",findings);body.put("warnings",warnings);
   return new Reply(200,body);
  });
 }
 private static Map<String,Object> finding(String kind,String system,String code){
  Map<String,Object> m=new LinkedHashMap<>();m.put("kind",kind);m.put("codeSystem",system);m.put("code",code);return m;
 }
 /**
  * The insurer's part of the claim is billed to the insurer now, so the cashier asks the patient only for the patient's part. Only when the hospital recorded the
  * patient's percentage for this insurer. The claim is sent whether or not billing answers: a share billing could not take now waits and is tried again.
  */
 private void shareWithBilling(Actor a,Map<String,Object> c,UUID claimId){
  var percent=jdbc.queryForObject("SELECT patient_share_percent FROM medicuria_insurance.payers WHERE cell_id=? AND facility_id=? AND id=?",java.math.BigDecimal.class,a.cell(),a.facility(),c.get("payer_id"));
  if(percent==null)return;
  long insurer=insurerPart(((Number)c.get("total_minor")).longValue(),percent);
  if(insurer<=0)return;
  try{share(a,c,claimId,insurer);}
  catch(Problem e){
   org.slf4j.LoggerFactory.getLogger(InsuranceStore.class).warn("m20 insurer share not billed when the claim was sent, it is tried again: {}",e.code);
   jdbc.update("INSERT INTO medicuria_insurance.claim_shares(claim_id,cell_id,facility_id,amount_minor,currency,last_error,next_attempt_at) VALUES(?,?,?,?,?,?,?)",
    claimId,a.cell(),a.facility(),insurer,((String)c.get("currency")).trim(),cut(e.code),Timestamp.from(clock.instant()));
  }
 }
 /** The insurer's part of a claim, rounded down to a whole smallest unit: the patient bears the rest. One rule for the bill and for the list of claims. */
 static long insurerPart(long totalMinor,java.math.BigDecimal patientPercent){
  return java.math.BigDecimal.valueOf(totalMinor).multiply(java.math.BigDecimal.valueOf(100).subtract(patientPercent)).divide(java.math.BigDecimal.valueOf(100),0,java.math.RoundingMode.DOWN).longValueExact();
 }
 /** The insurer's part of this claim with the percentage recorded for that insurer, or the whole claim when none is. */
 private long insurerPartOf(Actor a,Map<String,Object> c){
  long total=((Number)c.get("total_minor")).longValue();
  var percent=jdbc.queryForObject("SELECT patient_share_percent FROM medicuria_insurance.payers WHERE cell_id=? AND facility_id=? AND id=?",java.math.BigDecimal.class,a.cell(),a.facility(),c.get("payer_id"));
  return percent==null?total:insurerPart(total,percent);
 }
 private static String cut(String code){return code.length()>120?code.substring(0,120):code;}
 /** The same command id every time, so billing puts the share on the bill once however often it is asked. */
 private void share(Actor a,Map<String,Object> c,UUID claimId,long insurer){
  ledger.shareClaim(a.cell(),a.facility(),claimId,(UUID)c.get("encounter_ref"),c.get("payer_id").toString(),insurer,((String)c.get("currency")).trim(),
   UUID.nameUUIDFromBytes(("m20.share|"+a.cell()+"|"+a.facility()+"|"+claimId+"|"+insurer).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
 }
 /**
  * Tries the shares that wait, each in its own transaction; returns how many reached the bill. A claim settled or written off meanwhile needs none: its
  * settlement made the share. It never gives up while the claim is open, and waits longer after each attempt (up to ten times the retry time).
  */
 public int retryShares(Actor a,Duration retry){
  List<UUID> due=scoped(a,()->jdbc.queryForList("SELECT claim_id FROM medicuria_insurance.claim_shares WHERE cell_id=? AND facility_id=? AND state='WAITING' AND next_attempt_at<=? ORDER BY next_attempt_at,claim_id LIMIT 25",
   UUID.class,a.cell(),a.facility(),Timestamp.from(clock.instant())));
  int billed=0;
  for(UUID id:due)if(scoped(a,()->retryShare(a,id,retry)))billed++;
  return billed;
 }
 private boolean retryShare(Actor a,UUID claimId,Duration retry){
  // The claim is locked first, as every command on it does, so a settlement and a retry never run together.
  var c=lock(a,"claims",claimId);
  var w=jdbc.queryForList("SELECT amount_minor,attempts FROM medicuria_insurance.claim_shares WHERE cell_id=? AND facility_id=? AND claim_id=? AND state='WAITING' FOR UPDATE",a.cell(),a.facility(),claimId);
  if(w.isEmpty())return false;
  boolean open=List.of("SUBMITTED","ADJUDICATED","APPEALED").contains(String.valueOf(c.get("status")));int attempts=((Number)w.getFirst().get("attempts")).intValue()+1;
  if(open)try{share(a,c,claimId,((Number)w.getFirst().get("amount_minor")).longValue());}
  catch(Problem e){
   jdbc.update("UPDATE medicuria_insurance.claim_shares SET attempts=?,last_error=?,next_attempt_at=? WHERE cell_id=? AND facility_id=? AND claim_id=?",
    attempts,cut(e.code),Timestamp.from(clock.instant().plus(retry.multipliedBy(Math.min(attempts,10)))),a.cell(),a.facility(),claimId);
   return false;
  }
  jdbc.update("UPDATE medicuria_insurance.claim_shares SET state=?,attempts=?,last_error=NULL,finished_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND claim_id=?",open?"BILLED":"ENDED",attempts,a.cell(),a.facility(),claimId);
  UUID ev=UUID.randomUUID();long v=((Number)c.get("version")).longValue();String action=open?"share_billed":"share_ended";
  jdbc.update("INSERT INTO medicuria_insurance.audit_events(id,cell_id,facility_id,aggregate_id,action,version,actor_id,command_id) VALUES(?,?,?,?,?,?,?,?)",ev,a.cell(),a.facility(),claimId,"claim."+action,v,a.id(),ev);
  jdbc.update("INSERT INTO medicuria_insurance.outbox(id,cell_id,facility_id,aggregate_id,event_type,payload) VALUES(?,?,?,?,?,?::jsonb)",ev,a.cell(),a.facility(),claimId,"m20.claim."+action,encode(Map.of("id",claimId.toString(),"kind","CLAIM","version",v)));
  return open;
 }
 /**
  * Sends a checked claim to the insurer. Needs m20:claim_submit and a passed check of this exact version. Also queues the claim for the programmes relay
  * and tells billing about the insurer's share, in the same transaction.
  */
 public Reply submitClaim(Actor a,UUID key,UUID claimId,long expected){
  a.require("m20:claim_submit");
  return command(a,key,"claim.submit",Map.of("id",id(claimId),"v",expected),()->{
   var c=lock(a,"claims",claimId);expect(c,expected);
   if(!"VALIDATED".equals(c.get("status")))throw new Problem("invalid_transition");
   int cv=((Number)c.get("claim_version")).intValue();
   Long pass=jdbc.queryForObject("SELECT count(*) FROM medicuria_insurance.claim_validations WHERE cell_id=? AND facility_id=? AND claim_id=? AND claim_version=? AND outcome='PASS'",Long.class,a.cell(),a.facility(),claimId,cv);
   if(pass==null||pass<1)throw new Problem("validation_required");
   billUnchanged(a,c,claimId,cv);
   UUID payer=(UUID)c.get("payer_id");payerActive(a,payer);
   String content=jdbc.queryForObject("SELECT content_sha256 FROM medicuria_insurance.claim_versions WHERE cell_id=? AND facility_id=? AND claim_id=? AND claim_version=?",String.class,a.cell(),a.facility(),claimId,cv);
   String receipt=req(gateway.send(PayerGateway.Kind.CLAIM,payer,claimId,content.trim(),key),160,"payer_gateway_failed");
   long v=expected+1;
   jdbc.update("UPDATE medicuria_insurance.claims SET status='SUBMITTED',version=?,submitted_by=?,submitted_at=clock_timestamp(),receipt_ref=?,updated_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",v,a.id(),receipt,claimId,a.cell(),a.facility());
   UUID submitted=event(a,key,"CLAIM",claimId,"VALIDATED","SUBMITTED",v,"submit");
   // Queued for the programmes (FIN) relay with the audit and outbox rows; it stays PENDING while the relay is not configured.
   jdbc.update("INSERT INTO medicuria_insurance.claim_relay(event_id,cell_id,facility_id,claim_id,claim_version) VALUES(?,?,?,?,?)",submitted,a.cell(),a.facility(),claimId,cv);
   shareWithBilling(a,c,claimId);
   return ok(200,claimId,"SUBMITTED",v);
  });
 }
 public Reply cancelClaim(Actor a,UUID key,UUID claimId,long expected){return cancelClaim(a,key,claimId,expected,null);}
 /** Cancels a claim that has not been sent yet. Needs m20:cancel. A claim already sent cannot be cancelled here. */
 public Reply cancelClaim(Actor a,UUID key,UUID claimId,long expected,String reasonText){
  a.require("m20:cancel");String note=why(reasonText);
  return command(a,key,"claim.cancel",Map.of("id",id(claimId),"v",expected,"why",String.valueOf(note)),()->{
   var c=lock(a,"claims",claimId);expect(c,expected);
   String from=(String)c.get("status");
   if(!"DRAFT".equals(from)&&!"VALIDATED".equals(from))throw new Problem("invalid_transition");
   jdbc.update("UPDATE medicuria_insurance.claims SET status='CANCELLED',version=?,updated_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",expected+1,claimId,a.cell(),a.facility());
   UUID ev=event(a,key,"CLAIM",claimId,from,"CANCELLED",expected+1,"cancel");reason(a,claimId,ev,note);return ok(200,claimId,"CANCELLED",expected+1);
  });
 }
 /** Recording is step one; an independent person must confirm before the claim moves to ADJUDICATED (maker-checker). */
 public Reply recordAdjudication(Actor a,UUID key,UUID claimId,long expected,String outcome,Long approvedMinor,List<Map<String,Object>> deniedLines,
   String remittanceRef,String responseSha){
  a.require("m20:adjudicate");
  if(outcome==null||!List.of("PAID","PARTIAL","DENIED").contains(outcome))throw new Problem("invalid_decision");
  money(approvedMinor);req(remittanceRef,160,"invalid_remittance");hash(responseSha);
  List<Map<String,Object>> denied=deniedLines==null?List.of():deniedLines;
  if(denied.size()>200)throw new Problem("invalid_request");
  Map<String,Object> payload=new LinkedHashMap<>();payload.put("id",claimId);payload.put("v",expected);payload.put("o",outcome);payload.put("a",approvedMinor);
  payload.put("d",denied);payload.put("r",remittanceRef);payload.put("s",responseSha);
  return command(a,key,"adjudication.record",payload,()->{
   var c=lock(a,"claims",id(claimId));expect(c,expected);
   if(!"SUBMITTED".equals(c.get("status")))throw new Problem("invalid_transition");
   long total=((Number)c.get("total_minor")).longValue();
   // "Paid in full" is the whole claim, or the whole of the insurer's own part when the patient pays a percentage: nothing was refused then.
   boolean amountOk=switch(outcome){case "PAID"->approvedMinor==total||approvedMinor>0&&approvedMinor==insurerPartOf(a,c);case "DENIED"->approvedMinor==0;default->approvedMinor>0&&approvedMinor<total;};
   if(!amountOk)throw new Problem("invalid_adjudication_amount");
   if("DENIED".equals(outcome)&&denied.isEmpty())throw new Problem("denied_lines_required");
   Long pending=jdbc.queryForObject("SELECT count(*) FROM medicuria_insurance.adjudications WHERE cell_id=? AND facility_id=? AND claim_id=? AND status='RECORDED'",Long.class,a.cell(),a.facility(),claimId);
   if(pending!=null&&pending>0)throw new Problem("duplicate_entry");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_insurance.adjudications(id,cell_id,facility_id,claim_id,claim_version,outcome,approved_minor,denied_lines,remittance_ref,response_sha256,recorded_by) VALUES(?,?,?,?,?,?,?,?::jsonb,?,?,?)",
    id,a.cell(),a.facility(),claimId,c.get("claim_version"),outcome,approvedMinor,encode(denied),remittanceRef,responseSha,a.id());
   event(a,key,"ADJUDICATION",id,null,"RECORDED",1,"record");return ok(201,id,"RECORDED",1);
  });
 }
 /**
  * The second person confirms the insurer's answer; the approved amount then becomes the claim's amount. Needs m20:adjudicate_confirm and never the
  * person who recorded the answer.
  */
 public Reply confirmAdjudication(Actor a,UUID key,UUID adjId,UUID claimId,long expected){
  a.require("m20:adjudicate_confirm");
  return command(a,key,"adjudication.confirm",Map.of("a",id(adjId),"c",id(claimId),"v",expected),()->{
   var c=lock(a,"claims",claimId);expect(c,expected);
   var adj=lock(a,"adjudications",adjId);
   if(!"RECORDED".equals(adj.get("status"))||!claimId.equals(adj.get("claim_id"))||!"SUBMITTED".equals(c.get("status")))throw new Problem("invalid_transition");
   boolean alone=alone(a,PAYMENT_ANSWER,adj.get("recorded_by"));
   jdbc.update("UPDATE medicuria_insurance.adjudications SET status='CONFIRMED',confirmed_by=?,confirmed_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",a.id(),adjId,a.cell(),a.facility());
   long v=expected+1;
   jdbc.update("UPDATE medicuria_insurance.claims SET status='ADJUDICATED',version=?,approved_minor=?,updated_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",v,adj.get("approved_minor"),claimId,a.cell(),a.facility());
   event(a,key,"ADJUDICATION",adjId,"RECORDED","CONFIRMED",2,"confirm");if(alone)decidedAlone(a,key,"ADJUDICATION",adjId,2);
   event(a,key,"CLAIM",claimId,"SUBMITTED","ADJUDICATED",v,"adjudicated");return ok(200,claimId,"ADJUDICATED",v);
  });
 }
 /**
  * Refuses an answer that was recorded wrongly, with the reason. The claim stays as sent and a correct answer is recorded anew; the wrong one is kept (V1320).
  * Done by the person who confirms answers, or by the person who recorded it: it accepts no money, so it needs no second person.
  */
 public Reply refuseAdjudication(Actor a,UUID key,UUID adjId,UUID claimId,long expected,String reasonText){
  if(!a.permissions().contains("m20:adjudicate"))a.require("m20:adjudicate_confirm");
  if(reasonText==null||reasonText.isBlank())throw new Problem("reason_required");
  if(reasonText.trim().length()>240)throw new Problem("invalid_reason");
  String note=reasonText.trim();
  return command(a,key,"adjudication.refuse",Map.of("a",id(adjId),"c",id(claimId),"v",expected,"why",note),()->{
   var c=lock(a,"claims",claimId);expect(c,expected);
   var adj=lock(a,"adjudications",adjId);
   if(!"RECORDED".equals(adj.get("status"))||!claimId.equals(adj.get("claim_id"))||!"SUBMITTED".equals(c.get("status")))throw new Problem("invalid_transition");
   if(!a.permissions().contains("m20:adjudicate_confirm")&&!a.id().equals(adj.get("recorded_by")))throw new Problem("permission_denied");
   jdbc.update("UPDATE medicuria_insurance.adjudications SET status='REFUSED',refused_by=?,refused_at=clock_timestamp(),refusal_reason=? WHERE id=? AND cell_id=? AND facility_id=?",a.id(),note,adjId,a.cell(),a.facility());
   UUID ev=event(a,key,"ADJUDICATION",adjId,"RECORDED","REFUSED",2,"refuse");reason(a,adjId,ev,note);return ok(200,adjId,"REFUSED",2);
  });
 }
 /** Appeals an answer that did not pay in full. Needs m20:appeal, at least one piece of evidence and a ground configured for that insurer. */
 public Reply submitAppeal(Actor a,UUID key,UUID claimId,long expected,UUID adjId,String ground,List<Evidence> evidence){
  a.require("m20:appeal");
  id(adjId);if(evidence==null||evidence.isEmpty())throw new Problem("evidence_required");checkEvidence(evidence);
  if(ground==null||!ground.matches("[A-Za-z0-9_.-]{1,64}"))throw new Problem("invalid_ground");
  Map<String,Object> payload=new LinkedHashMap<>();payload.put("id",claimId);payload.put("v",expected);payload.put("a",adjId);payload.put("g",ground);payload.put("e",evidence);
  return command(a,key,"appeal.submit",payload,()->{
   var c=lock(a,"claims",id(claimId));expect(c,expected);
   if(!"ADJUDICATED".equals(c.get("status")))throw new Problem("invalid_transition");
   var adj=lock(a,"adjudications",adjId);
   if(!"CONFIRMED".equals(adj.get("status"))||!claimId.equals(adj.get("claim_id"))||"PAID".equals(adj.get("outcome")))throw new Problem("not_appealable");
   UUID payer=(UUID)c.get("payer_id");payerActive(a,payer);
   if(!rule(a,payer,"APPEAL_GROUND","APPEAL",ground))throw new Problem("appeal_ground_not_configured");
   String content=sha(encode(new TreeMap<>(Map.of("claim",claimId.toString(),"adjudication",adjId.toString(),"ground",ground,"evidence",evidence))));
   String receipt=req(gateway.send(PayerGateway.Kind.APPEAL,payer,claimId,content,key),160,"payer_gateway_failed");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_insurance.appeals(id,cell_id,facility_id,claim_id,adjudication_id,ground_code,evidence,submitted_by,receipt_ref) VALUES(?,?,?,?,?,?,?::jsonb,?,?)",
    id,a.cell(),a.facility(),claimId,adjId,ground,encode(evidence),a.id(),receipt);
   long v=expected+1;
   jdbc.update("UPDATE medicuria_insurance.claims SET status='APPEALED',version=?,updated_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",v,claimId,a.cell(),a.facility());
   event(a,key,"APPEAL",id,null,"SUBMITTED",1,"submit");
   event(a,key,"CLAIM",claimId,"ADJUDICATED","APPEALED",v,"appealed");return ok(201,id,"SUBMITTED",v);
  });
 }
 /**
  * Records the insurer's answer to an appeal. Needs m20:appeal_record and another person than the one who sent the appeal, unless the hospital lets one person do both. The amount must fit the outcome:
  * unchanged when upheld, the full claim (or the whole of the insurer's own part) when overturned, in between when partial.
  */
 public Reply recordAppealDecision(Actor a,UUID key,UUID appealId,UUID claimId,long expected,String outcome,Long approvedMinor,String decisionRef,String decisionSha){
  a.require("m20:appeal_record");
  if(outcome==null||!List.of("UPHELD","OVERTURNED","PARTIAL").contains(outcome))throw new Problem("invalid_decision");
  money(approvedMinor);req(decisionRef,160,"invalid_decision_ref");hash(decisionSha);
  Map<String,Object> payload=new LinkedHashMap<>();payload.put("a",appealId);payload.put("c",claimId);payload.put("v",expected);payload.put("o",outcome);payload.put("m",approvedMinor);payload.put("r",decisionRef);payload.put("s",decisionSha);
  return command(a,key,"appeal.decide",payload,()->{
   var c=lock(a,"claims",id(claimId));expect(c,expected);
   var ap=lock(a,"appeals",id(appealId));
   if(!"APPEALED".equals(c.get("status"))||!"SUBMITTED".equals(ap.get("status"))||!claimId.equals(ap.get("claim_id")))throw new Problem("invalid_transition");
   boolean alone=alone(a,PAYMENT_ANSWER,ap.get("submitted_by"));
   long total=((Number)c.get("total_minor")).longValue(),current=((Number)c.get("approved_minor")).longValue();
   boolean amountOk=switch(outcome){case "UPHELD"->approvedMinor==current;case "OVERTURNED"->approvedMinor>current&&(approvedMinor==total||approvedMinor==insurerPartOf(a,c));default->approvedMinor>current&&approvedMinor<total;};
   if(!amountOk)throw new Problem("invalid_adjudication_amount");
   jdbc.update("UPDATE medicuria_insurance.appeals SET status='DECIDED',outcome=?,approved_minor=?,decision_ref=?,decision_sha256=?,decided_by=?,decided_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",
    outcome,approvedMinor,decisionRef,decisionSha,a.id(),appealId,a.cell(),a.facility());
   long v=expected+1;
   jdbc.update("UPDATE medicuria_insurance.claims SET status='ADJUDICATED',version=?,approved_minor=?,updated_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",v,approvedMinor,claimId,a.cell(),a.facility());
   event(a,key,"APPEAL",appealId,"SUBMITTED","DECIDED",2,"decide");if(alone)decidedAlone(a,key,"APPEAL",appealId,2);
   event(a,key,"CLAIM",claimId,"APPEALED","ADJUDICATED",v,"appeal_decided");return ok(200,claimId,"ADJUDICATED",v);
  });
 }
 /** Settlement amount must equal the confirmed approved amount: variances are refused (no override path is invented). */
 public Reply settleClaim(Actor a,UUID key,UUID claimId,long expected,String paymentRef,Long amountMinor){
  a.require("m20:settle");
  req(paymentRef,160,"invalid_payment_ref");money(amountMinor);
  Map<String,Object> payload=new LinkedHashMap<>();payload.put("id",claimId);payload.put("v",expected);payload.put("p",paymentRef);payload.put("a",amountMinor);
  return command(a,key,"claim.settle",payload,()->{
   var c=lock(a,"claims",id(claimId));expect(c,expected);
   if(!"ADJUDICATED".equals(c.get("status")))throw new Problem("invalid_transition");
   long approved=((Number)c.get("approved_minor")).longValue();
   if(approved==0)throw new Problem("nothing_to_settle");
   if(amountMinor!=approved)throw new Problem("settlement_variance_refused");
   // Billing answers before this transaction is committed. The id sent to it belongs to the claim, not to this attempt: when the save fails after
   // billing answered, the next attempt (by anybody) gets the same posting back instead of a second one. A claim settles only once.
   UUID posted=UUID.nameUUIDFromBytes(("m20.settle|"+a.cell()+"|"+a.facility()+"|"+claimId).getBytes(java.nio.charset.StandardCharsets.UTF_8));
   String posting=posted(()->ledger.settleClaim(a.cell(),a.facility(),claimId,(UUID)c.get("encounter_ref"),c.get("payer_id").toString(),approved,((String)c.get("currency")).trim(),paymentRef,posted));
   jdbc.update("INSERT INTO medicuria_insurance.settlements(id,cell_id,facility_id,claim_id,amount_minor,currency,payment_ref,ledger_posting_ref,settled_by) VALUES(?,?,?,?,?,?,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),claimId,approved,((String)c.get("currency")).trim(),paymentRef,posting,a.id());
   long v=expected+1;
   jdbc.update("UPDATE medicuria_insurance.claims SET status='SETTLED',version=?,updated_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",v,claimId,a.cell(),a.facility());
   event(a,key,"CLAIM",claimId,"ADJUDICATED","SETTLED",v,"settle");return ok(200,claimId,"SETTLED",v);
  });
 }

 /**
  * Asks billing to post a payment. A key that billing knows with other content means the payment is already in billing, with another reference or amount, and only
  * the save here is missing: the person is told that, and not that something collided.
  */
 private static String posted(java.util.function.Supplier<String> billing){
  try{return req(billing.get(),160,"billing_ledger_unavailable");}
  catch(Problem e){throw "billing_ledger_rejected:idempotency_collision".equals(e.code)?new Problem("payment_already_in_billing"):e;}
 }
 /** The insurer paid a claim of the insurance desk: the same posting in billing as the Claims page makes. Needs m20:settle. Returns billing's reference. */
 String settleDeskClaim(Actor a,UUID claimCase,UUID patient,String visit,UUID payer,long amount,String currency,String paymentRef,UUID command){
  a.require("m20:settle");
  try{return posted(()->ledger.settleVisit(a.cell(),a.facility(),claimCase,patient,visit,payer.toString(),amount,currency,paymentRef,command));}
  catch(Problem e){
   throw switch(e.code){
    case "billing_ledger_rejected:claim_visit_not_found"->new Problem("claim_visit_not_found");
    // Billing has less left to pay on this bill than the insurer paid: settled before, paid by the patient, or not issued yet.
    case "billing_ledger_rejected:settlement_amount_mismatch","billing_ledger_rejected:claim_allocation_not_found"->new Problem("insurer_share_not_on_bill");
    default->e;
   };
  }
 }
 /** What happens when a claim asks for more than the insurer agreed to. WARN is the shipped choice (V1321). */
 static final String OVER_KEY="claim_over_agreement";
 static final List<String> OVER_CHOICES=List.of("WARN","REFUSE","OFF");
 String overRule(Actor a){return jdbc.queryForObject("SELECT medicuria_insurance.claim_over_agreement(?,?)",String.class,a.cell(),a.facility());}
 /**
  * Compares the lines that the named, valid authorisations cover with what the insurer agreed to: the total amount and the total quantity. Several
  * authorisations count together. One without a limit, or in another currency, sets none.
  */
 private List<Map<String,Object>> overAgreement(Actor a,List<Map<String,Object>> lines,List<String> authorizations,String currency,boolean served,Timestamp held){
  Map<String,Map<String,Object>> agreed=new LinkedHashMap<>();long amount=0,units=0;
  for(var l:lines){
   boolean covered=false;
   for(String au:new LinkedHashSet<>(authorizations)){
    var r=jdbc.queryForList("SELECT x.approved_minor,x.limit_units,x.currency FROM medicuria_insurance.authorizations x JOIN medicuria_insurance.authorization_services s ON s.cell_id=x.cell_id AND s.facility_id=x.facility_id AND s.authorization_id=x.id "+
     "WHERE x.cell_id=? AND x.facility_id=? AND x.id=?::uuid AND (x.status='APPROVED' OR x.status='EXPIRED' AND ?) AND x.valid_until>? AND s.code_system=? AND s.service_code=?",
     a.cell(),a.facility(),au,served,held,l.get("codeSystem"),l.get("code"));
    if(!r.isEmpty()){covered=true;agreed.put(au,r.getFirst());}
   }
   if(covered){amount=Math.addExact(amount,((Number)l.get("totalMinor")).longValue());units=Math.addExact(units,((Number)l.get("quantity")).longValue());}
  }
  List<Map<String,Object>> out=new ArrayList<>();
  if(agreed.isEmpty())return out;
  if(agreed.values().stream().allMatch(x->x.get("approved_minor")!=null&&currency.equals(String.valueOf(x.get("currency")).trim()))){
   long limit=agreed.values().stream().mapToLong(x->((Number)x.get("approved_minor")).longValue()).sum();
   if(amount>limit)out.add(over("OVER_AGREED_AMOUNT",amount,limit));
  }
  if(agreed.values().stream().allMatch(x->x.get("limit_units")!=null)){
   long limit=agreed.values().stream().mapToLong(x->((Number)x.get("limit_units")).longValue()).sum();
   if(units>limit)out.add(over("OVER_AGREED_QUANTITY",units,limit));
  }
  return out;
 }
 private static Map<String,Object> over(String kind,long claimed,long agreed){Map<String,Object> m=new LinkedHashMap<>();m.put("kind",kind);m.put("claimed",claimed);m.put("agreed",agreed);return m;}

 // ---------------------------------------------------------------- write-off of a refused claim (V1286)
 /**
  * A fully refused claim (approved 0, appeal failed or none wanted) cannot settle and cannot be cancelled. Writing it off closes it for good.
  * As drawn ("Send for approval") this is only the request: nothing changes on the claim until another person decides it on Approvals.
  */
 public Reply writeOffClaim(Actor a,UUID key,UUID claimId,long expected,String reason){
  a.require("m20:cancel");
  String why=req(reason,240,"invalid_reason").trim();
  return command(a,key,"claim.writeoff.request",Map.of("id",id(claimId),"v",expected,"r",why),()->{
   var c=lock(a,"claims",claimId);expect(c,expected);
   writeOffAllowed(c);
   // The claim row is locked, so two people asking at once cannot both pass this check (the unique index refuses it as well).
   Long open=jdbc.queryForObject("SELECT count(*) FROM medicuria_insurance.claim_writeoff_requests WHERE cell_id=? AND facility_id=? AND claim_id=? AND status='REQUESTED'",
    Long.class,a.cell(),a.facility(),claimId);
   if(open!=null&&open>0)throw new Problem("writeoff_already_waiting");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_insurance.claim_writeoff_requests(id,cell_id,facility_id,claim_id,amount_minor,currency,reason,requested_by) VALUES(?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),claimId,c.get("total_minor"),((String)c.get("currency")).trim(),why,a.id());
   UUID ev=event(a,key,"CLAIM_WRITEOFF",id,null,"REQUESTED",1,"request");reason(a,id,ev,why);
   return ok(201,id,"REQUESTED",1);
  });
 }
 /** Only a claim the insurer decided at nothing can be given up; a part-approved one is settled for what was accepted. */
 private static void writeOffAllowed(Map<String,Object> claim){
  if(!"ADJUDICATED".equals(claim.get("status")))throw new Problem("invalid_transition");
  if(((Number)claim.get("approved_minor")).longValue()!=0)throw new Problem("partially_approved_cannot_write_off");
 }
 /** The write-off requests, newest first, with the patient and insurer of the claim and whether the caller asked for it. */
 public List<Map<String,Object>> writeOffs(Actor a,int lim){
  a.require("m20:read");
  return scoped(a,()->rows("SELECT r.id,r.claim_id,c.patient_ref,c.payer_id,r.amount_minor,r.currency,r.reason,r.status,r.version,r.requested_by,r.requested_at,r.decided_by,r.decided_at,"+
   "r.decision_note,r.released_minor,(r.requested_by=?) AS requested_by_me,medicuria_insurance.one_person_allowed(r.cell_id,r.facility_id,'"+WRITE_OFF+"') AS own_decision_allowed FROM medicuria_insurance.claim_writeoff_requests r "+
   "JOIN medicuria_insurance.claims c ON c.cell_id=r.cell_id AND c.facility_id=r.facility_id AND c.id=r.claim_id "+
   // What still waits comes first, so an old request is never pushed out of the list by newer decided ones.
   "WHERE r.cell_id=? AND r.facility_id=? ORDER BY (r.status='REQUESTED') DESC,r.requested_at DESC,r.id LIMIT ?",a.id(),a.cell(),a.facility(),limit(lim)));
 }
 /**
  * The decision, by another person than the one who asked unless the hospital lets one person do both (the database checks the same). Approved: billing releases the insurer's share of the
  * claim to the patient's account, then the claim is closed (CANCELLED, the only closed state for it), all with audit and outbox rows in this
  * transaction. When billing does not answer nothing is recorded; a retry never releases a share twice.
  */
 public Reply decideWriteOff(Actor a,UUID key,UUID requestId,long expected,String decision,String note){
  a.require("m20:writeoff_decide");
  if(decision==null||!List.of("APPROVE","REJECT").contains(decision))throw new Problem("invalid_decision");
  String n=note==null||note.isBlank()?null:req(note,240,"invalid_reason").trim();
  if("REJECT".equals(decision)&&n==null)throw new Problem("reason_required");
  return command(a,key,"claim.writeoff.decide",Map.of("id",id(requestId),"v",expected,"d",decision,"n",String.valueOf(n)),()->{
   // The claim is locked before its request, in the same order as when it is asked for.
   var claimIds=jdbc.queryForList("SELECT claim_id FROM medicuria_insurance.claim_writeoff_requests WHERE cell_id=? AND facility_id=? AND id=?",UUID.class,a.cell(),a.facility(),requestId);
   if(claimIds.isEmpty())throw new Problem("not_found");
   UUID claimId=claimIds.get(0);
   var c=lock(a,"claims",claimId);var r=lock(a,"claim_writeoff_requests",requestId);expect(r,expected);
   if(!"REQUESTED".equals(r.get("status")))throw new Problem("invalid_transition");
   boolean alone=alone(a,WRITE_OFF,r.get("requested_by"));
   long v=expected+1;Map<String,Object> out=new LinkedHashMap<>();out.put("id",requestId.toString());out.put("claimId",claimId.toString());out.put("version",v);
   if("REJECT".equals(decision)){
    jdbc.update("UPDATE medicuria_insurance.claim_writeoff_requests SET status='REJECTED',version=?,decided_by=?,decided_at=clock_timestamp(),decision_note=? WHERE id=? AND cell_id=? AND facility_id=?",
     v,a.id(),n,requestId,a.cell(),a.facility());
    UUID ev=event(a,key,"CLAIM_WRITEOFF",requestId,"REQUESTED","REJECTED",v,"reject");reason(a,requestId,ev,n);if(alone)decidedAlone(a,key,"CLAIM_WRITEOFF",requestId,v);
    out.put("status","REJECTED");return new Reply(200,out);
   }
   writeOffAllowed(c);
   String why=(String)r.get("reason");
   var released=ledger.releaseClaim(a.cell(),a.facility(),claimId,why,key);
   jdbc.update("UPDATE medicuria_insurance.claim_writeoff_requests SET status='APPROVED',version=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,released_minor=?,ledger_ref=? WHERE id=? AND cell_id=? AND facility_id=?",
    v,a.id(),n,released.releasedMinor(),req(released.postingRef(),160,"billing_ledger_unavailable"),requestId,a.cell(),a.facility());
   UUID decided=event(a,key,"CLAIM_WRITEOFF",requestId,"REQUESTED","APPROVED",v,"approve");reason(a,requestId,decided,n);if(alone)decidedAlone(a,key,"CLAIM_WRITEOFF",requestId,v);
   long cv=((Number)c.get("version")).longValue()+1;
   jdbc.update("UPDATE medicuria_insurance.claims SET status='CANCELLED',version=?,updated_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",cv,claimId,a.cell(),a.facility());
   UUID ev=event(a,key,"CLAIM",claimId,"ADJUDICATED","CANCELLED",cv,"written_off");reason(a,claimId,ev,why);
   out.put("status","APPROVED");out.put("releasedMinor",released.releasedMinor());return new Reply(200,out);
  });
 }

}
