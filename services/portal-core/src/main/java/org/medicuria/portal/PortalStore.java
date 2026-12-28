package org.medicuria.portal;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;
import static org.medicuria.portal.Rules.*;

/** Atomic, role-verified, cell+facility-scoped portal transactions. Writes only M18-owned records.
 * It issues no patient credentials and releases no clinical data: it only records and evaluates
 * account, proxy and release state. Every mutation writes audit + outbox in the same transaction. */
@Component
public class PortalStore {
 public record Reply(int status,Object body){}
 private static final Set<String> TABLES=Set.of("config_values","accounts","proxy_grants",
  "result_releases","correction_requests","appointment_requests","message_threads","patient_preferences","proxy_requests","profile_requests","record_copy_requests");
 private final JdbcTemplate jdbc;
 private final JsonMapper json;
 private final Clock clock;
 private final TransactionTemplate transaction;
 private final String expectedRole;
 public PortalStore(JdbcTemplate jdbc,JsonMapper json,PlatformTransactionManager manager,Clock clock,
       @Value("${medicuria.portal.db-runtime-role}")String role){
  if(!"medicuria_portal_runtime".equals(role))throw new IllegalStateException("portal_requires_independent_nonowner_role");
  this.jdbc=jdbc;this.json=json;this.clock=clock;this.transaction=new TransactionTemplate(manager);this.expectedRole=role;
 }
 /**
  * Runs work in one transaction limited to the caller's installation and facility by row-level security. The connected role is checked every time: a
  * role that could bypass row-level security is refused.
  */
 public <T> T scoped(Actor actor,Supplier<T> op){
  return Objects.requireNonNull(transaction.execute(t->{
   // One round trip for the role check and the limits of this transaction (they were four), so a busy page holds its connection for less time.
   Map<String,Object> gate=jdbc.queryForMap("SELECT current_user::text AS principal,(SELECT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls "+
     "AND NOT rolinherit AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication FROM pg_roles WHERE rolname=current_user) AS restricted,"+
     "set_config('medicuria.cell',?,true) AS cell,set_config('medicuria.facility',?,true) AS facility",actor.cell().toString(),actor.facility().toString());
   if(!expectedRole.equals(gate.get("principal"))||!Boolean.TRUE.equals(gate.get("restricted")))throw new Problem("db_role_denied");
   return op.get();
  }));
 }
 static String sha(String text){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
   .digest(text.getBytes(StandardCharsets.UTF_8)));}
  catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }
 String encode(Object body){return json.writeValueAsString(body);}
 Object decode(String text){return json.readValue(text,Object.class);}
 /**
  * Runs a write once per idempotency key, in one transaction. The command row is locked first, so two copies of the same request cannot both do the
  * work; a repeat gets the stored answer and the same key with other content is refused.
  */
 public Reply command(Actor actor,UUID key,String operation,Object input,Supplier<Reply> op){
  if(key==null)throw new Problem("idempotency_key_required");
  String digest=sha(operation+"|"+encode(input));
  return scoped(actor,()->{
   jdbc.update("INSERT INTO medicuria_portal.commands(cell_id,facility_id,actor_id,command_id,request_hash) "+
    "VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING",actor.cell(),actor.facility(),actor.id(),key,digest);
   var prior=jdbc.queryForMap("SELECT request_hash,response::text AS response,http_status "+
    "FROM medicuria_portal.commands WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? FOR UPDATE",
    actor.cell(),actor.facility(),actor.id(),key);
   if(!digest.equals(prior.get("request_hash")))throw new Problem("idempotency_collision");
   if(prior.get("http_status")!=null)
    return new Reply(((Number)prior.get("http_status")).intValue(),decode((String)prior.get("response")));
   Reply result=op.get();
   if(jdbc.update("UPDATE medicuria_portal.commands SET response=?::jsonb,http_status=? "+
      "WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? AND http_status IS NULL",
      encode(result.body()),result.status(),actor.cell(),actor.facility(),actor.id(),key)!=1)
    throw new Problem("idempotency_collision");
   return result;
  });
 }
 Map<String,Object> row(String table,Actor actor,UUID id){
  if(!TABLES.contains(table))throw new IllegalArgumentException("table");
  try{return jdbc.queryForMap("SELECT * FROM medicuria_portal."+table+
    " WHERE cell_id=? AND facility_id=? AND id=? FOR UPDATE",actor.cell(),actor.facility(),id);
  }catch(EmptyResultDataAccessException e){throw new Problem("not_found");}
 }
 static void version(Map<String,Object> item,long expected){
  if(((Number)item.get("version")).longValue()!=expected)throw new Problem("stale_version");
 }
 Map<String,Object> result(String table,Actor actor,UUID id){
  var row=row(table,actor,id);
  Map<String,Object> out=new LinkedHashMap<>();
  out.put("id",id.toString());
  out.put("status",row.containsKey("status")?String.valueOf(row.get("status")):"CONFIGURED");
  out.put("version",((Number)row.get("version")).longValue());
  return out;
 }
 void event(Actor actor,UUID key,String type,UUID id,String action,long version){event(actor,key,type,id,action,version,Map.of());}
 /** Same audit and outbox row; extra carries the facts a consumer needs (for example the subject and choice of a consent event). */
 void event(Actor actor,UUID key,String type,UUID id,String action,long version,Map<String,Object> extra){
  UUID eventId=UUID.randomUUID();
  Map<String,Object> body=new LinkedHashMap<>(extra);body.put("aggregateId",id.toString());body.put("action",action);body.put("version",version);
  String payload=encode(body);
  String digest=sha(type+"|"+id+"|"+action+"|"+version+"|"+actor.id()+"|"+key);
  jdbc.update("INSERT INTO medicuria_portal.audit_events(event_id,cell_id,facility_id,"+
   "aggregate_type,aggregate_id,action,aggregate_version,actor_id,command_id,digest_sha256) "+
   "VALUES(?,?,?,?,?,?,?,?,?,?)",eventId,actor.cell(),actor.facility(),type,id,action,version,actor.id(),key,digest);
  jdbc.update("INSERT INTO medicuria_portal.outbox(event_id,cell_id,facility_id,aggregate_id,event_type,payload) "+
   "VALUES(?,?,?,?,?,?::jsonb)",eventId,actor.cell(),actor.facility(),id,"m18."+type+"."+action,payload);
 }
 /** Applies a guarded transition: version check, then SET clause, then audit+outbox, one transaction. */
 Reply step(Actor actor,UUID key,String table,String type,UUID id,long expected,String action,
                    String set,Object... args){
  var current=row(table,actor,id);
  version(current,expected);
  List<Object> params=new ArrayList<>(Arrays.asList(args));
  params.add(id);params.add(actor.cell());params.add(actor.facility());
  jdbc.update("UPDATE medicuria_portal."+table+" SET "+set+",version=version+1,updated_at=clock_timestamp() "+
   "WHERE id=? AND cell_id=? AND facility_id=?",params.toArray());
  event(actor,key,type,id,action,expected+1);
  return new Reply(200,result(table,actor,id));
 }
 /** As step, for tables that have no updated_at column. "table" and "set" are fixed text from the callers and never come from a request. */
 Reply stepNoUpdatedAt(Actor actor,UUID key,String table,String type,UUID id,long expected,
                               String action,String set,Object... args){
  var current=row(table,actor,id);
  version(current,expected);
  List<Object> params=new ArrayList<>(Arrays.asList(args));
  params.add(id);params.add(actor.cell());params.add(actor.facility());
  jdbc.update("UPDATE medicuria_portal."+table+" SET "+set+",version=version+1 "+
   "WHERE id=? AND cell_id=? AND facility_id=?",params.toArray());
  event(actor,key,type,id,action,expected+1);
  return new Reply(200,result(table,actor,id));
 }
 static Timestamp ts(Instant i){return Timestamp.from(i);}

 // ---- configuration (ships empty; no relationship type or scope exists until an operator adds it)
 public Reply configure(Actor actor,UUID key,ConfigValue c){
  actor.require("m18:config_manage");
  if(c==null)throw new Problem("invalid_config");
  return command(actor,key,"CONFIGURE",c,()->{
   var existing=jdbc.queryForList("SELECT id,version FROM medicuria_portal.config_values "+
    "WHERE cell_id=? AND facility_id=? AND kind=? AND code=? FOR UPDATE",
    actor.cell(),actor.facility(),c.kind(),c.code());
   if(existing.isEmpty()){
    UUID id=UUID.randomUUID();
    jdbc.update("INSERT INTO medicuria_portal.config_values(id,cell_id,facility_id,kind,code,active,created_by) "+
     "VALUES(?,?,?,?,?,?,?)",id,actor.cell(),actor.facility(),c.kind(),c.code(),c.active(),actor.id());
    event(actor,key,"config",id,"CREATE",1);
    return new Reply(201,result("config_values",actor,id));
   }
   UUID id=(UUID)existing.get(0).get("id");
   long v=((Number)existing.get(0).get("version")).longValue();
   return step(actor,key,"config_values","config",id,v,c.active()?"ACTIVATE":"DEACTIVATE","active=?",c.active());
  });
 }
 boolean configured(Actor actor,String kind,String code){
  Long n=jdbc.queryForObject("SELECT count(*) FROM medicuria_portal.config_values WHERE cell_id=? AND facility_id=? "+
   "AND kind=? AND code=? AND active",Long.class,actor.cell(),actor.facility(),kind,code);
  return n!=null&&n==1;
 }

 // ---- portal accounts
 public Reply invite(Actor actor,UUID key,Invite request){
  actor.require("m18:account_invite");
  if(request==null)throw new Problem("invalid_subject");
  return command(actor,key,"INVITE",request,()->{
   UUID id=UUID.randomUUID();
   Long open=jdbc.queryForObject("SELECT count(*) FROM medicuria_portal.accounts WHERE cell_id=? AND facility_id=? "+
    "AND subject_ref=? AND status<>'CLOSED'",Long.class,actor.cell(),actor.facility(),request.subjectRef());
   if(open!=null&&open>0)throw new Problem("duplicate_open_account");
   jdbc.update("INSERT INTO medicuria_portal.accounts(id,cell_id,facility_id,subject_ref,inviter_id) VALUES(?,?,?,?,?)",
    id,actor.cell(),actor.facility(),request.subjectRef(),actor.id());
   event(actor,key,"account",id,"INVITE",1);
   return new Reply(201,result("accounts",actor,id));
  });
 }
 /** Whether the person who invited may also check the identity and open the account (hospital setting, yes as shipped). Inside a scoped transaction. */
 /** The hospital lets the person who prepared a release or opened a correction request decide it too (V1574). Off as shipped. */
 private boolean oneAnswers(Actor actor){return Boolean.FALSE.equals(setting(actor,"m18.resultsSecondPerson"));}
 private boolean onePerson(Actor actor){return Boolean.TRUE.equals(setting(actor,"m18.onePersonOpensAccount"));}
 /** The rule in force, so that the page offers one press or tells who comes next. */
 public Map<String,Object> openingRule(Actor actor){
  actor.require("m18:read");
  return scoped(actor,()->Map.of("onePerson",onePerson(actor),"onePersonDecidesAccess",oneDecidesAccess(actor),"onePersonAnswers",oneAnswers(actor)));
 }
 /** Whether one person may reopen an account they suspended, and check or put in force a family access they prepared (hospital setting, no as shipped). */
 private boolean oneDecidesAccess(Actor actor){return Boolean.FALSE.equals(setting(actor,"m18.accessSecondPerson"));}
 /**
  * Nobody decides an access for themselves, whatever the setting says. own: the numbers of the patient, the account and its holder. Staff and patient
  * numbers are not linked, so a person who decides alone also states that the access is not theirs; the database keeps that statement and asks for it too.
  */
 private void decidesAccess(Actor actor,boolean alone,Boolean notOwnAccess,Object... own){
  if(Arrays.asList(own).contains(actor.id()))throw new Problem("own_access_denied");
  if(!alone)return;
  if(!oneDecidesAccess(actor))throw new Problem("independent_checker_required");
  if(!Boolean.TRUE.equals(notOwnAccess))throw new Problem("own_access_statement_required");
 }
 /** Records that the patient's identity was checked, with the reference of the check. Needs m18:account_verify; another person than the inviter unless
  * the hospital lets one person open an account. The stamp sent here is only the installation value: the database puts the hospital's own choice on it. */
 public Reply verifyAccount(Actor actor,UUID key,UUID id,Verification v){
  actor.require("m18:account_verify");
  if(v==null)throw new Problem("invalid_evidence");
  return command(actor,key,"VERIFY_ACCOUNT",List.of(id,v),()->{
   var a=row("accounts",actor,id);version(a,v.expectedVersion());
   accountTransition((String)a.get("status"),"VERIFIED");
   boolean alone=onePerson(actor);
   if(!alone&&actor.id().equals(a.get("inviter_id")))throw new Problem("independent_checker_required");
   return step(actor,key,"accounts","account",id,v.expectedVersion(),"VERIFY",
    "status='VERIFIED',verified_by=?,identity_evidence_ref=?,verify_alone_allowed=?",actor.id(),v.evidenceRef(),alone);
  });
 }
 /** Opens the account for use, only after the identity check. Needs m18:account_activate; a person who neither invited nor verified the patient, unless
  * the hospital lets one person open an account. */
 public Reply activateAccount(Actor actor,UUID key,UUID id,Version v){
  actor.require("m18:account_activate");
  if(v==null)throw new Problem("invalid_version");
  return command(actor,key,"ACTIVATE_ACCOUNT",List.of(id,v),()->{
   var a=row("accounts",actor,id);version(a,v.expectedVersion());
   accountTransition((String)a.get("status"),"ACTIVE");
   boolean alone=onePerson(actor);
   if(!alone&&(actor.id().equals(a.get("verified_by"))||actor.id().equals(a.get("inviter_id"))))
    throw new Problem("independent_checker_required");
   return step(actor,key,"accounts","account",id,v.expectedVersion(),"ACTIVATE",
    "status='ACTIVE',activated_by=?,open_alone_allowed=?",actor.id(),alone);
  });
 }
 /** Blocks an account, with a reason. Needs m18:account_manage. */
 public Reply suspendAccount(Actor actor,UUID key,UUID id,Reasoned r){
  actor.require("m18:account_manage");
  if(r==null)throw new Problem("invalid_reason");
  return command(actor,key,"SUSPEND_ACCOUNT",List.of(id,r),()->{
   var a=row("accounts",actor,id);version(a,r.expectedVersion());
   accountTransition((String)a.get("status"),"SUSPENDED");
   return step(actor,key,"accounts","account",id,r.expectedVersion(),"SUSPEND",
    "status='SUSPENDED',suspended_by=?,suspend_reason=?",actor.id(),r.reason());
  });
 }
 /** Opens a suspended account again. Needs m18:account_manage and another person than the one who suspended it, unless the hospital switched m18.accessSecondPerson off. */
 public Reply reinstateAccount(Actor actor,UUID key,UUID id,Version v){
  actor.require("m18:account_manage");
  if(v==null)throw new Problem("invalid_version");
  return command(actor,key,"REINSTATE_ACCOUNT",List.of(id,v),()->{
   var a=row("accounts",actor,id);version(a,v.expectedVersion());
   accountTransition((String)a.get("status"),"ACTIVE");
   boolean alone=actor.id().equals(a.get("suspended_by"));
   decidesAccess(actor,alone,v.notOwnAccess(),id,a.get("subject_ref"));
   return step(actor,key,"accounts","account",id,v.expectedVersion(),alone?"ACCOUNT_REINSTATE_ONE_PERSON":"REINSTATE",
    "status='ACTIVE',suspended_by=NULL,suspend_reason=NULL,reinstated_by=?,reinstate_not_own=?",actor.id(),v.notOwnAccess());
  });
 }
 /** Closes an account for good, with a reason; the row is kept. Needs m18:account_manage. */
 public Reply closeAccount(Actor actor,UUID key,UUID id,Reasoned r){
  actor.require("m18:account_manage");
  if(r==null)throw new Problem("invalid_reason");
  return command(actor,key,"CLOSE_ACCOUNT",List.of(id,r),()->{
   var a=row("accounts",actor,id);version(a,r.expectedVersion());
   accountTransition((String)a.get("status"),"CLOSED");
   return step(actor,key,"accounts","account",id,r.expectedVersion(),"CLOSE",
    "status='CLOSED',closed_by=?,close_reason=?,closed_at=clock_timestamp()",actor.id(),r.reason());
  });
 }

 // ---- proxy grants (independent of consent and of age: nothing here grants access by itself)
 public Reply createGrant(Actor actor,UUID key,ProxyDraft d){
  actor.require("m18:proxy_create");
  if(d==null)throw new Problem("invalid_grant");
  return command(actor,key,"CREATE_GRANT",d,()->{
   if(!configured(actor,"RELATIONSHIP",d.relationshipCode()))throw new Problem("relationship_not_configured");
   for(String s:d.scopes())if(!configured(actor,"SCOPE",s))throw new Problem("scope_not_configured");
   Map<String,Object> account;
   try{account=jdbc.queryForMap("SELECT subject_ref,status FROM medicuria_portal.accounts "+
    "WHERE cell_id=? AND facility_id=? AND id=?",actor.cell(),actor.facility(),d.proxyAccountId());}
   catch(EmptyResultDataAccessException e){throw new Problem("proxy_account_not_found");}
   if(d.subjectRef().equals(account.get("subject_ref")))throw new Problem("proxy_self_denied");
   if("CLOSED".equals(account.get("status")))throw new Problem("account_not_active");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_portal.proxy_grants(id,cell_id,facility_id,subject_ref,proxy_account_id,"+
    "relationship_code,scopes,evidence_ref,effective_at,expires_at,creator_id) VALUES(?,?,?,?,?,?,?::text[],?,?,?,?)",
    id,actor.cell(),actor.facility(),d.subjectRef(),d.proxyAccountId(),d.relationshipCode(),
    "{"+String.join(",",d.scopes())+"}",d.evidenceRef(),ts(d.effectiveAt()),ts(d.expiresAt()),actor.id());
   event(actor,key,"grant",id,"CREATE",1);
   return new Reply(201,result("proxy_grants",actor,id));
  });
 }
 /** Records that the proof for acting on a patient's behalf was checked. Needs m18:proxy_verify and another person than the one who created the grant, unless the hospital switched m18.accessSecondPerson off. */
 public Reply verifyGrant(Actor actor,UUID key,UUID id,Verification v){
  actor.require("m18:proxy_verify");
  if(v==null)throw new Problem("invalid_evidence");
  return command(actor,key,"VERIFY_GRANT",List.of(id,v),()->{
   var g=row("proxy_grants",actor,id);version(g,v.expectedVersion());
   grantTransition((String)g.get("status"),"VERIFIED");
   boolean alone=actor.id().equals(g.get("creator_id"));
   decidesAccess(actor,alone,v.notOwnAccess(),grantOwners(actor,g));
   return step(actor,key,"proxy_grants","grant",id,v.expectedVersion(),alone?"PROXY_VERIFY_ONE_PERSON":"VERIFY",
    "status='VERIFIED',verified_by=?,verification_ref=?,verify_not_own=?",actor.id(),v.evidenceRef(),v.notOwnAccess());
  });
 }
 /**
  * Puts the grant in force. Needs m18:proxy_activate and a person who neither created nor verified it, unless the hospital switched
  * m18.accessSecondPerson off. Refused when the end date has passed or the
  * account of the person acting is not active.
  */
 public Reply activateGrant(Actor actor,UUID key,UUID id,Version v){
  actor.require("m18:proxy_activate");
  if(v==null)throw new Problem("invalid_version");
  return command(actor,key,"ACTIVATE_GRANT",List.of(id,v),()->{
   var g=row("proxy_grants",actor,id);version(g,v.expectedVersion());
   grantTransition((String)g.get("status"),"ACTIVE");
   boolean alone=actor.id().equals(g.get("creator_id"))||actor.id().equals(g.get("verified_by"));
   decidesAccess(actor,alone,v.notOwnAccess(),grantOwners(actor,g));
   if(!((Timestamp)g.get("expires_at")).toInstant().isAfter(clock.instant()))
    throw new Problem("invalid_effective_window");
   var account=row("accounts",actor,(UUID)g.get("proxy_account_id"));
   if(!"ACTIVE".equals(account.get("status")))throw new Problem("account_not_active");
   return step(actor,key,"proxy_grants","grant",id,v.expectedVersion(),alone?"PROXY_ACTIVATE_ONE_PERSON":"ACTIVATE",
    "status='ACTIVE',activated_by=?,activate_not_own=?",actor.id(),v.notOwnAccess());
  });
 }
 /** Whose access a grant is: the patient, the account that acts, and the person behind that account. */
 private Object[] grantOwners(Actor actor,Map<String,Object> g){
  UUID account=(UUID)g.get("proxy_account_id");
  return new Object[]{g.get("subject_ref"),account,row("accounts",actor,account).get("subject_ref")};
 }
 /** Ends a grant at once, with a reason. Needs m18:proxy_revoke. */
 public Reply revokeGrant(Actor actor,UUID key,UUID id,Reasoned r){
  actor.require("m18:proxy_revoke");
  if(r==null)throw new Problem("invalid_reason");
  return command(actor,key,"REVOKE_GRANT",List.of(id,r),()->{
   var g=row("proxy_grants",actor,id);version(g,r.expectedVersion());
   grantTransition((String)g.get("status"),"REVOKED");
   return step(actor,key,"proxy_grants","grant",id,r.expectedVersion(),"REVOKE",
    "status='REVOKED',revoked_by=?,revoke_reason=?,revoked_at=clock_timestamp()",actor.id(),r.reason());
  });
 }

 private volatile PatientPorts.ReleaseConsentSource releaseConsent=PatientPorts.ReleaseConsentSource.UNAVAILABLE;
 @org.springframework.beans.factory.annotation.Autowired(required=false)
 public void releaseConsentSource(PatientPorts.ReleaseConsentSource source){if(source!=null)this.releaseConsent=source;}
 // ---- result release gate: unreleased results stay inaccessible
 public Reply requestRelease(Actor actor,UUID key,ReleaseRequest r){
  actor.require("m18:release_request");
  if(r==null)throw new Problem("invalid_release");
  // M32: the patient's consent is checked before anything is written; fails closed when privacy-core cannot answer.
  releaseConsent.require(actor.cell(),actor.facility(),r.subjectRef());
  return command(actor,key,"REQUEST_RELEASE",r,()->{
   Long live=jdbc.queryForObject("SELECT count(*) FROM medicuria_portal.result_releases WHERE cell_id=? AND facility_id=? "+
    "AND subject_ref=? AND resource_ref=? AND status IN ('PENDING','RELEASED')",Long.class,
    actor.cell(),actor.facility(),r.subjectRef(),r.resourceRef());
   if(live!=null&&live>0)throw new Problem("duplicate_release");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_portal.result_releases(id,cell_id,facility_id,subject_ref,resource_ref,requested_by) "+
    "VALUES(?,?,?,?,?,?)",id,actor.cell(),actor.facility(),r.subjectRef(),r.resourceRef(),actor.id());
   event(actor,key,"release",id,"REQUEST",1);
   return new Reply(201,result("result_releases",actor,id));
  });
 }
 /** Shows a result to the patient. Needs m18:release_approve and another person than the one who asked, unless the hospital switched m18.resultsSecondPerson off. */
 public Reply approveRelease(Actor actor,UUID key,UUID id,Version v){
  actor.require("m18:release_approve");
  if(v==null)throw new Problem("invalid_version");
  return command(actor,key,"APPROVE_RELEASE",List.of(id,v),()->{
   var r=row("result_releases",actor,id);version(r,v.expectedVersion());
   releaseTransition((String)r.get("status"),"RELEASED");
   boolean alone=actor.id().equals(r.get("requested_by"));
   if(alone&&!oneAnswers(actor))throw new Problem("independent_checker_required");
   return step(actor,key,"result_releases","release",id,v.expectedVersion(),alone?"RELEASE_ONE_PERSON":"RELEASE",
    "status='RELEASED',released_by=?",actor.id());
  });
 }
 /** Hides a released result from the patient again, with a reason. Needs m18:release_withdraw. */
 public Reply withdrawRelease(Actor actor,UUID key,UUID id,Reasoned w){
  actor.require("m18:release_withdraw");
  if(w==null)throw new Problem("invalid_reason");
  return command(actor,key,"WITHDRAW_RELEASE",List.of(id,w),()->{
   var r=row("result_releases",actor,id);version(r,w.expectedVersion());
   releaseTransition((String)r.get("status"),"WITHDRAWN");
   return step(actor,key,"result_releases","release",id,w.expectedVersion(),"WITHDRAW",
    "status='WITHDRAWN',withdrawn_by=?,reason=?",actor.id(),w.reason());
  });
 }

 // ---- correction requests (S09): intake and independent human resolution only
 public Reply openCorrection(Actor actor,UUID key,CorrectionRequest c){
  actor.require("m18:correction_open");
  if(c==null)throw new Problem("invalid_correction");
  return command(actor,key,"OPEN_CORRECTION",c,()->{
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_portal.correction_requests(id,cell_id,facility_id,subject_ref,target_ref,"+
    "statement_ref,opened_by) VALUES(?,?,?,?,?,?,?)",id,actor.cell(),actor.facility(),c.subjectRef(),
    c.targetRef(),c.statementRef(),actor.id());
   event(actor,key,"correction",id,"OPEN",1);
   return new Reply(201,result("correction_requests",actor,id));
  });
 }
 /**
  * Accepts or declines a patient's correction request. Needs m18:correction_resolve. It records the decision only; the clinical record is corrected in
  * its own service.
  */
 public Reply resolveCorrection(Actor actor,UUID key,UUID id,Resolution r){
  actor.require("m18:correction_resolve");
  if(r==null)throw new Problem("invalid_resolution");
  return command(actor,key,"RESOLVE_CORRECTION",List.of(id,r),()->{
   var c=row("correction_requests",actor,id);version(c,r.expectedVersion());
   if(!"OPEN".equals(c.get("status")))throw new Problem("invalid_transition");
   boolean alone=actor.id().equals(c.get("opened_by"));
   if(alone&&!oneAnswers(actor))throw new Problem("independent_checker_required");
   return stepNoUpdatedAt(actor,key,"correction_requests","correction",id,r.expectedVersion(),
    (r.accept()?"ACCEPT":"DECLINE")+(alone?"_ONE_PERSON":""),"status=?,resolved_by=?,resolution_code=?,resolved_at=clock_timestamp()",
    r.accept()?"ACCEPTED":"DECLINED",actor.id(),r.resolutionCode());
  });
 }

 /** Exact time-of-use access predicate. Returns only a decision and a reason code (no PHI).
  * Self access needs an ACTIVE own account; proxy access additionally needs an ACTIVE, in-window,
  * unrevoked grant whose scope covers the request and is still configured; a named resource needs a RELEASED release. */
 public Map<String,Object> evaluate(Actor actor,UUID actingAccount,UUID subject,String scope,String resourceRef){
  actor.require("m18:access_evaluate");
  if(actingAccount==null||subject==null)throw new Problem("invalid_request");
  code(scope);
  if(resourceRef!=null)ref(resourceRef);
  return scoped(actor,()->{
   String reason=decide(actor,actingAccount,subject,scope,resourceRef);
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("allowed","ALLOWED".equals(reason));
   out.put("reason",reason);
   return out;
  });
 }
 /** Hospital setting m18.deathClosesAccess (registers/facility-settings.d/portal-admin.json). */
 private volatile boolean deathClosesAccess=true;
 @Value("${medicuria.portal.settings.death-closes-access:true}")
 public void deathClosesAccess(boolean on){this.deathClosesAccess=on;}
 /** Accounts and grants stay as they are, so a mark taken back opens the same access again without anybody rebuilding it. */
 public Reply markDeath(Actor actor,UUID key,DeathMark m){
  actor.require("m18:death_mark");
  if(m==null)throw new Problem("invalid_reference");
  return command(actor,key,"DEATH_MARK",m,()->{
   int added=jdbc.update("INSERT INTO medicuria_portal.subject_death_marks(cell_id,facility_id,subject_ref,revision,deceased,source_event_id,recorded_by) "+
    "VALUES(?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",actor.cell(),actor.facility(),m.patientRef(),m.revision(),m.deceased(),m.sourceEventId(),actor.id());
   if(added==1)event(actor,key,"subject",m.patientRef(),m.deceased()?"DEATH_MARKED":"DEATH_MARK_CORRECTED",m.revision());
   return new Reply(200,Map.of("status","RECORDED"));
  });
 }
 /** Inside the caller's scoped transaction. */
 boolean closedByDeath(Actor actor,UUID subject){
  if(!deathClosesAccess||subject==null)return false;
  return jdbc.queryForList("SELECT deceased FROM medicuria_portal.subject_death_marks WHERE cell_id=? AND facility_id=? AND subject_ref=? "+
   "ORDER BY revision DESC LIMIT 1",Boolean.class,actor.cell(),actor.facility(),subject).contains(Boolean.TRUE);
 }
 /** Installation values of the settings an administrator can change (PortalAdminStore.KEYS). Open and at once until the service sets them at start. */
 private volatile Map<String,Object> settingDefaults=Map.of("m18.portalOpen",true,"m18.resultsReleaseHours",0L,"m18.patientAppointmentRequests",true,
  "m18.onePersonOpensAccount",true,"m18.settingsSecondPerson",true,"m18.resultsSecondPerson",true,"m18.accessSecondPerson",true);
 void settingDefaults(Map<String,Object> values){this.settingDefaults=Map.copyOf(values);}
 /** The setting in force: the newest applied change, else the installation value. Call it inside a scoped transaction. */
 Object setting(Actor actor,String key){
  var applied=jdbc.queryForList("SELECT value_json::text FROM medicuria_portal.setting_changes WHERE cell_id=? AND facility_id=? AND setting_key=? "+
   "AND status='APPLIED' ORDER BY decided_at DESC,id LIMIT 1",String.class,actor.cell(),actor.facility(),key);
  return applied.isEmpty()?settingDefaults.get(key):decode(applied.getFirst());
 }
 /** Releases approved up to this moment are shown. The hospital's delay (m18.resultsReleaseHours) leaves the doctor time to speak to the patient first. */
 Timestamp shownUntil(Actor actor){
  long hours=((Number)setting(actor,"m18.resultsReleaseHours")).longValue();
  // No delay: a day ahead, so that a database clock slightly in front of this one hides nothing.
  return Timestamp.from(clock.instant().plus(hours==0?Duration.ofDays(1):Duration.ofHours(-hours)));
 }
 /**
  * The one access decision for the portal: may this account see this patient's data in this area? Everything not clearly allowed is refused: an account
  * not active, a person who died, no grant in force, an area not granted, a result not released.
  */
 String decide(Actor actor,UUID acting,UUID subject,String scope,String resourceRef){
  var accounts=jdbc.queryForList("SELECT subject_ref,status FROM medicuria_portal.accounts "+
   "WHERE cell_id=? AND facility_id=? AND id=?",actor.cell(),actor.facility(),acting);
  if(accounts.isEmpty())return "ACCOUNT_NOT_FOUND";
  if(!"ACTIVE".equals(accounts.get(0).get("status")))return "ACCOUNT_NOT_ACTIVE";
  // The account of a person who died is used by nobody, also not to act for a child; and nobody acts for a person who died.
  UUID holder=(UUID)accounts.get(0).get("subject_ref");
  if(closedByDeath(actor,holder)||!subject.equals(holder)&&closedByDeath(actor,subject))return "SUBJECT_DECEASED";
  if(!subject.equals(accounts.get(0).get("subject_ref"))){
   var grants=jdbc.queryForList("SELECT status,effective_at,expires_at,scopes::text AS scopes "+
    "FROM medicuria_portal.proxy_grants WHERE cell_id=? AND facility_id=? AND proxy_account_id=? "+
    "AND subject_ref=? AND status='ACTIVE'",actor.cell(),actor.facility(),acting,subject);
   Instant now=clock.instant();
   boolean live=false,covered=false;
   for(var g:grants){
    if(!grantLive((String)g.get("status"),((Timestamp)g.get("effective_at")).toInstant(),
      ((Timestamp)g.get("expires_at")).toInstant(),now))continue;
    live=true;
    String raw=String.valueOf(g.get("scopes"));
    if(Arrays.asList(raw.substring(1,raw.length()-1).split(",")).contains(scope))covered=true;
   }
   if(!live)return "NO_LIVE_PROXY_GRANT";
   if(!covered)return "SCOPE_NOT_GRANTED";
   if(!configured(actor,"SCOPE",scope))return "SCOPE_NOT_CONFIGURED";
  }
  if(resourceRef!=null){
   Long released=jdbc.queryForObject("SELECT count(*) FROM medicuria_portal.result_releases WHERE cell_id=? AND facility_id=? "+
    "AND subject_ref=? AND resource_ref=? AND status='RELEASED' AND updated_at<=?",Long.class,actor.cell(),actor.facility(),subject,resourceRef,shownUntil(actor));
   if(released==null||released==0)return "RESULT_NOT_RELEASED";
  }
  return "ALLOWED";
 }

 /** Common staff list. Needs m18:read. The table name must be in the fixed list, because it becomes part of the query. */
 /** The states in which a row still waits for the staff. */
 private static final String WAITING="'REQUESTED','OPEN','PENDING','INVITED','VERIFIED'";
 /** The usual order: what still waits first, the oldest at the top. When the list is cut, a finished row is lost, never a patient's request. */
 private static final String OLDEST_WAITING_FIRST="CASE WHEN to_jsonb(t)->>'status' IN ("+WAITING+") THEN created_at END ASC NULLS LAST,created_at DESC,id";
 /** Conversations stay OPEN after an answer, so their state does not say who waits. The last writer does: a patient without an answer comes first, the
  *  newest message at the top, then the answered ones and last the closed ones. A new message is therefore never cut off by old conversations. */
 private static final String UNANSWERED_FIRST="CASE WHEN t.status<>'OPEN' THEN 2 WHEN (SELECT m.sender_kind FROM medicuria_portal.messages m WHERE m.cell_id=t.cell_id "+
  "AND m.facility_id=t.facility_id AND m.thread_id=t.id ORDER BY m.created_at DESC,m.id LIMIT 1)='PATIENT' THEN 0 ELSE 1 END,t.last_message_at DESC,id";
 /** One staff list, at most 100 rows. */
 public List<Object> listing(Actor actor,String table,int limit){
  // The portal's own settings are read by whoever may change them; every other list (accounts, messages) names patients and keeps m18:read.
  if(!"config_values".equals(table)||!actor.permissions().contains("m18:config_manage"))actor.require("m18:read");
  if(!TABLES.contains(table))throw new IllegalArgumentException("table");
  int bounded=Math.max(1,Math.min(limit,100));
  return scoped(actor,()->{
   List<String> rows=jdbc.queryForList("SELECT to_jsonb(t)::text FROM medicuria_portal."+table+" t "+
    "WHERE cell_id=? AND facility_id=? ORDER BY "+("message_threads".equals(table)?UNANSWERED_FIRST:OLDEST_WAITING_FIRST)+" LIMIT ?",String.class,
    actor.cell(),actor.facility(),bounded);
   List<Object> out=new ArrayList<>();
   for(String r:rows)out.add(decode(r));
   return out;
  });
 }
}
