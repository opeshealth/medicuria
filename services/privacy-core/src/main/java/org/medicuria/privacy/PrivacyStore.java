package org.medicuria.privacy;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;
import static org.medicuria.privacy.Rules.*;

/** Atomic, role-verified, hospital-cell-scoped consent and disclosure transactions.
 * Writes only M32-owned records; it cannot issue legal proofs or release clinical data.
 */
@Component
public class PrivacyStore {
 public record Reply(int status,Object body){}
 private static final Set<String> TABLES=Set.of("directives","disclosures","privacy_cases",
  "retention_policies","legal_holds","erasure_requests");
 private final JdbcTemplate jdbc;
 private final JsonMapper json;
 private final Clock clock;
 private final TransactionTemplate transaction;
 private final String expectedRole;
 public PrivacyStore(JdbcTemplate jdbc,JsonMapper json,PlatformTransactionManager manager,Clock clock,
       @Value("${medicuria.privacy.db-runtime-role}")String role){
  if(!"medicuria_privacy_runtime".equals(role))throw new IllegalStateException("privacy_requires_independent_nonowner_role");
  this.jdbc=jdbc;this.json=json;this.clock=clock;this.transaction=new TransactionTemplate(manager);this.expectedRole=role;
 }
 /**
  * Runs work in one transaction limited to the caller's installation and facility by row-level security. The connected role is checked every time: a
  * role that could bypass row-level security is refused.
  */
 public <T> T scoped(Actor actor,Supplier<T> op){
  return Objects.requireNonNull(transaction.execute(t->{
   String current=jdbc.queryForObject("SELECT current_user",String.class);
   Boolean restricted=jdbc.queryForObject("SELECT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls "+
     "AND NOT rolinherit AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication "+
     "FROM pg_roles WHERE rolname=current_user",Boolean.class);
   if(!expectedRole.equals(current)||!Boolean.TRUE.equals(restricted))throw new Problem("db_role_denied");
   jdbc.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,actor.cell().toString());
   jdbc.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,actor.facility().toString());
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
   jdbc.update("INSERT INTO medicuria_privacy.commands(cell_id,facility_id,actor_id,command_id,request_hash) "+
    "VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING",
    actor.cell(),actor.facility(),actor.id(),key,digest);
   var prior=jdbc.queryForMap("SELECT request_hash,response::text AS response,http_status "+
    "FROM medicuria_privacy.commands WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? FOR UPDATE",
    actor.cell(),actor.facility(),actor.id(),key);
   if(!digest.equals(prior.get("request_hash")))throw new Problem("idempotency_collision");
   if(prior.get("http_status")!=null)
    return new Reply(((Number)prior.get("http_status")).intValue(),decode((String)prior.get("response")));
   Reply result=op.get();
   if(jdbc.update("UPDATE medicuria_privacy.commands SET response=?::jsonb,http_status=? "+
      "WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? AND http_status IS NULL",
      encode(result.body()),result.status(),actor.cell(),actor.facility(),actor.id(),key)!=1)
    throw new Problem("idempotency_collision");
   return result;
  });
 }
 private Map<String,Object> row(String table,Actor actor,UUID id){
  if(!TABLES.contains(table))throw new IllegalArgumentException("table");
  try{return jdbc.queryForMap("SELECT * FROM medicuria_privacy."+table+
    " WHERE cell_id=? AND facility_id=? AND id=? FOR UPDATE",actor.cell(),actor.facility(),id);
  }catch(EmptyResultDataAccessException e){throw new Problem("not_found");}
 }
 private void version(Map<String,Object> item,long expected){
  if(((Number)item.get("version")).longValue()!=expected)throw new Problem("stale_version");
 }
 private Map<String,Object> result(String table,Actor actor,UUID id){
  var row=row(table,actor,id);
  return Map.of("id",id.toString(),"status",String.valueOf(row.get("status")),
   "version",((Number)row.get("version")).longValue());
 }
 /** The hospital lets one person do both steps of this rule (V013; PostgreSQL reads the same one). */
 private boolean oneMay(Actor actor,String rule){return PersonRules.oneMay(jdbc,actor.cell(),actor.facility(),rule);}
 /** The JDBC handle, for sibling M32 components (ConsentFollowups) that run inside {@link #command}/{@link #scoped}. */
 JdbcTemplate jdbc(){return jdbc;}
 /** Audit record and outbox row for one state change, written in the caller's transaction. */
 void event(Actor actor,UUID key,String type,UUID id,String action,long version){
  UUID eventId=UUID.randomUUID();
  String payload=encode(Map.of("aggregateId",id.toString(),"action",action,"version",version));
  String digest=sha(type+"|"+id+"|"+action+"|"+version+"|"+actor.id()+"|"+key);
  jdbc.update("INSERT INTO medicuria_privacy.audit_events(event_id,cell_id,facility_id,"+
   "aggregate_type,aggregate_id,action,aggregate_version,actor_id,command_id,digest_sha256) "+
   "VALUES(?,?,?,?,?,?,?,?,?,?)",
   eventId,actor.cell(),actor.facility(),type,id,action,version,actor.id(),key,digest);
  jdbc.update("INSERT INTO medicuria_privacy.outbox(event_id,cell_id,facility_id,aggregate_id,event_type,payload) "+
   "VALUES(?,?,?,?,?,?::jsonb)",eventId,actor.cell(),actor.facility(),id,"m32."+type+"."+action,payload);
 }
 /** Only separately issued, unrevoked attestations can establish a consent.
  * FOR SHARE prevents a concurrent independent issuer revocation from racing this check.
  */
 private void attested(Actor actor,Map<String,Object> directive,UUID proof){
  jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?::text,32))",
   proof.toString());
  var matches=jdbc.queryForList(
   "SELECT proof_id FROM medicuria_privacy.authority_evidence "+
   "WHERE cell_id=? AND facility_id=? AND proof_id=? AND subject_ref=? "+
   "AND purpose=? AND recipient=? AND operation=? AND (approved_by<>? OR medicuria_privacy.person_rule_off(cell_id,facility_id,'consent_steps_need_second_person')) "+
   "AND revoked_at IS NULL AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp() "+
   "",actor.cell(),actor.facility(),proof,directive.get("subject_ref"),
   directive.get("purpose"),directive.get("recipient"),directive.get("operation"),actor.id());
  if(matches.size()!=1)throw new Problem("authority_evidence_required");
 }
 /**
  * Is this consent in force now? It must be active, inside its dates and, unless it was taken at the desk, still backed by a proof that is valid and not
  * revoked.
  */
 boolean active(Actor actor,Map<String,Object> d){
  if(!"ACTIVE".equals(d.get("status")))return false;
  java.time.Instant now=clock.instant();
  java.time.Instant start=((java.sql.Timestamp)d.get("effective_at")).toInstant();
  java.time.Instant until=((java.sql.Timestamp)d.get("expires_at")).toInstant();
  if(!allowed("ACTIVE",start,until,now,true))return false;
  // Consent for care recorded at the desk has no separate attestation: the row itself says who took it, from whom and when (V009).
  if("AT_DESK".equals(d.get("approval_mode")))return true;
  UUID proof=(UUID)d.get("proof_id");
  if(proof==null)return false;
  jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?::text,32))",
    proof.toString());
  // Validated for the actual subject/scope, but do not require a different checker here:
  // the original checker and the reader may be the same person at a later time.
  Long n=jdbc.queryForObject(
   "SELECT count(*) FROM medicuria_privacy.authority_evidence WHERE "+
   "cell_id=? AND facility_id=? AND proof_id=? AND subject_ref=? AND purpose=? "+
   "AND recipient=? AND operation=? AND revoked_at IS NULL "+
   "AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp()",
   Long.class,actor.cell(),actor.facility(),proof,d.get("subject_ref"),
   d.get("purpose"),d.get("recipient"),d.get("operation"));
  return n!=null&&n==1;
 }
 /** Records what the patient agreed to (status DRAFT). Needs m32:directive_create. It allows nothing until it is verified and activated. */
 public Reply create(Actor actor,UUID key,Directive request){
  actor.require("m32:directive_create");
  if(request==null)throw new Problem("invalid_directive");
  return command(actor,key,"CREATE_DIRECTIVE",request,()->{
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_privacy.directives(id,cell_id,facility_id,subject_ref,purpose,recipient,"+
     "operation,effective_at,expires_at,creator_id,evidence_ref,interpreter_ref,withdrawal_ref) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
     id,actor.cell(),actor.facility(),request.subjectRef(),request.purpose(),request.recipient(),
     request.operation(),java.sql.Timestamp.from(request.effectiveAt()),
     java.sql.Timestamp.from(request.expiresAt()),actor.id(),request.evidenceRef(),request.interpreterRef(),request.withdrawalRef());
   event(actor,key,"directive",id,"CREATE",1);
   // Consent is now being recorded for this patient: close any open "consent pending" follow-up
   // (raised at Reception when consent was "Not possible now") in this same transaction.
   // A follow-up that allows care for a time stays open: a draft, or consent for another purpose, must not end that care.
   ConsentFollowups.closeOnConsentRecorded(this,actor,key,request.subjectRef(),id,false);
   return new Reply(201,result("directives",actor,id));
  });
 }
 /** Confirms a draft against its proof. Needs m32:directive_verify and, unless the hospital chose otherwise, not the person who recorded it. */
 public Reply verify(Actor actor,UUID key,UUID id,Verification v){
  actor.require("m32:directive_verify");
  if(v==null)throw new Problem("invalid_evidence");
  return command(actor,key,"VERIFY_DIRECTIVE",List.of(id,v),()->{
   var d=row("directives",actor,id);
   version(d,v.expectedVersion());
   transition((String)d.get("status"),"VERIFIED");
   boolean alone=actor.id().equals(d.get("creator_id"));
   if(alone&&!oneMay(actor,PersonRules.CONSENTS))throw new Problem("independent_checker_required");
   attested(actor,d,v.evidenceId());
   jdbc.update("UPDATE medicuria_privacy.directives SET status='VERIFIED',version=version+1,"+
    "verified_by=?,proof_id=?,updated_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",
    actor.id(),v.evidenceId(),id,actor.cell(),actor.facility());
   event(actor,key,"directive",id,"VERIFY",v.expectedVersion()+1);
   if(alone)event(actor,key,"directive",id,"CONSENT_DECIDED_WITHOUT_SECOND_PERSON",v.expectedVersion()+1);
   return new Reply(200,result("directives",actor,id));
  });
 }
 /**
  * Puts a verified consent in force. Needs m32:directive_activate and a person who neither recorded nor verified it, unless the hospital chose otherwise. The proof is checked again, the
  * earlier consent for the same use is replaced, and for a care consent the open follow-ups are closed.
  */
 public Reply activate(Actor actor,UUID key,UUID id,Version v){
  actor.require("m32:directive_activate");
  if(v==null)throw new Problem("invalid_version");
  return command(actor,key,"ACTIVATE_DIRECTIVE",List.of(id,v),()->{
   var d=row("directives",actor,id);
   version(d,v.expectedVersion());
   transition((String)d.get("status"),"ACTIVE");
   boolean alone=actor.id().equals(d.get("creator_id"))||actor.id().equals(d.get("verified_by"));
   if(alone&&!oneMay(actor,PersonRules.CONSENTS))throw new Problem("independent_checker_required");
   attested(actor,d,(UUID)d.get("proof_id"));
   if(!((java.sql.Timestamp)d.get("expires_at")).toInstant().isAfter(clock.instant()))
    throw new Problem("invalid_effective_window");
   jdbc.update("UPDATE medicuria_privacy.directives SET status='ACTIVE',version=version+1,"+
    "activated_by=?,updated_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",
    actor.id(),id,actor.cell(),actor.facility());
   event(actor,key,"directive",id,"ACTIVATE",v.expectedVersion()+1);
   if(alone)event(actor,key,"directive",id,"CONSENT_DECIDED_WITHOUT_SECOND_PERSON",v.expectedVersion()+1);
   supersede(actor,key,id,d);
   if(CareConsents.isCare((String)d.get("purpose"),(String)d.get("recipient"),(String)d.get("operation")))
    ConsentFollowups.closeOnConsentRecorded(this,actor,key,(UUID)d.get("subject_ref"),id,true);
   return new Reply(200,result("directives",actor,id));
  });
 }
 /** Ends a consent at once. Needs m32:directive_revoke. Disclosures that rested on it are looked at again in the same transaction. */
 public Reply revoke(Actor actor,UUID key,UUID id,Version v){
  actor.require("m32:directive_revoke");
  if(v==null)throw new Problem("invalid_version");
  return command(actor,key,"REVOKE_DIRECTIVE",List.of(id,v),()->{
   var d=row("directives",actor,id);
   version(d,v.expectedVersion());
   transition((String)d.get("status"),"REVOKED");
   jdbc.update("UPDATE medicuria_privacy.directives SET status='REVOKED',version=version+1,"+
    "revoked_by=?,revoked_at=clock_timestamp(),updated_at=clock_timestamp() "+
    "WHERE id=? AND cell_id=? AND facility_id=?",actor.id(),id,actor.cell(),actor.facility());
   event(actor,key,"directive",id,"REVOKE",v.expectedVersion()+1);
   reevaluateDisclosures(actor,key,id,"CONSENT_REVOKED");
   return new Reply(200,result("directives",actor,id));
  });
 }
 /** Exact, time-of-use consent predicate. Only Boolean eligibility is returned; no PHI. */
 public Map<String,Object> evaluate(Actor actor,UUID subject,String purpose,String recipient,String operation){
  actor.require("m32:policy_evaluate");
  code(purpose);code(recipient);code(operation);
  return scoped(actor,()->{
   if(CareConsents.isCare(purpose,recipient,operation)){
    // Care has more answers than yes: "blocked" tells the caller that the patient said no, so no other basis may be tried. Only where consent is required.
    var care=CareConsents.state(this,actor,subject);
    return Map.of("allowed",care.get("allowed"),"blocked","REFUSED".equals(care.get("state"))&&Boolean.TRUE.equals(care.get("required")),"evaluatedAt",clock.instant().toString());
   }
   var items=jdbc.queryForList("SELECT * FROM medicuria_privacy.directives "+
    "WHERE cell_id=? AND facility_id=? AND subject_ref=? AND purpose=? AND recipient=? AND operation=? "+
    "AND status='ACTIVE' ORDER BY created_at DESC,id LIMIT 100",
    actor.cell(),actor.facility(),subject,purpose,recipient,operation);
   boolean permitted=items.stream().anyMatch(d->active(actor,d)&&!limited(actor,d));
   return Map.of("allowed",permitted,"evaluatedAt",clock.instant().toString());
  });
 }
 /** Uses that an accepted request to limit the use of a record never touches: care by the hospital, and the patient's own access. The database keeps the same list (V012). */
 private static final Set<String> ALWAYS_OPEN=Set.of("CARE","PATIENT_ACCESS");
 /** When the patient's last accepted request to limit or stop other uses took effect; null: none. */
 java.sql.Timestamp limitedSince(Actor actor,UUID subject){
  return jdbc.queryForObject("SELECT medicuria_privacy.use_limited_since(?,?,?)",java.sql.Timestamp.class,actor.cell(),actor.facility(),subject);
 }
 /** Whether a consent was given before such a request, and so no longer counts. A consent given after it does. */
 private boolean limited(Actor actor,Map<String,Object> d){
  if(ALWAYS_OPEN.contains(d.get("purpose")))return false;
  var since=limitedSince(actor,(UUID)d.get("subject_ref"));
  return since!=null&&!((java.sql.Timestamp)d.get("created_at")).after(since);
 }
 /** The consent must be in force and match the disclosure exactly: patient, purpose, recipient and operation. */
 private Map<String,Object> scopedActive(Actor actor,UUID id,Disclosure request){
  var d=row("directives",actor,id);
  if(!d.get("subject_ref").equals(request.subjectRef())||
   !d.get("purpose").equals(request.purpose())||
   !d.get("recipient").equals(request.recipient())||
   !d.get("operation").equals(request.operation())||!active(actor,d))
    throw new Problem("consent_not_active");
  if(limited(actor,d))throw new Problem("use_limited");
  return d;
 }
 /** Asks to share a patient's data. Needs m32:disclosure_request and a matching consent in force. Nothing is shared until another person approves. */
 public Reply requestDisclosure(Actor actor,UUID key,Disclosure req){
  actor.require("m32:disclosure_request");
  if(req==null)throw new Problem("invalid_disclosure");
  return command(actor,key,"REQUEST_DISCLOSURE",req,()->{
   scopedActive(actor,req.directiveId(),req);
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_privacy.disclosures(id,cell_id,facility_id,subject_ref,directive_id,"+
    "purpose,recipient,operation,record_class,requester_id) VALUES(?,?,?,?,?,?,?,?,?,?)",
    id,actor.cell(),actor.facility(),req.subjectRef(),req.directiveId(),req.purpose(),
    req.recipient(),req.operation(),req.recordClass(),actor.id());
   event(actor,key,"disclosure",id,"REQUEST",1);
   return new Reply(201,result("disclosures",actor,id));
  });
 }
 /** A newly active directive replaces any earlier active one for exactly the same subject, purpose, recipient and operation. Its disclosures keep their standing because the same consent continues. */
 private void supersede(Actor actor,UUID key,UUID replacement,Map<String,Object> d){
  for(var old:jdbc.queryForList("SELECT id,version FROM medicuria_privacy.directives WHERE cell_id=? AND facility_id=? AND subject_ref=? AND purpose=? "+
    "AND recipient=? AND operation=? AND status='ACTIVE' AND id<>? ORDER BY id FOR UPDATE",
    actor.cell(),actor.facility(),d.get("subject_ref"),d.get("purpose"),d.get("recipient"),d.get("operation"),replacement)){
   UUID id=(UUID)old.get("id");long next=((Number)old.get("version")).longValue()+1;
   transition("ACTIVE","SUPERSEDED");
   jdbc.update("UPDATE medicuria_privacy.directives SET status='SUPERSEDED',version=version+1,superseded_by=?,updated_at=clock_timestamp() "+
    "WHERE id=? AND cell_id=? AND facility_id=?",replacement,id,actor.cell(),actor.facility());
   event(actor,key,"directive",id,"SUPERSEDE",next);
  }
 }
 void supersedeCare(Actor actor,UUID key,UUID replacement,UUID subject){
  supersede(actor,key,replacement,Map.of("subject_ref",subject,"purpose",CareConsents.PURPOSE,"recipient",CareConsents.RECIPIENT,"operation",CareConsents.OPERATION));
 }
 /** The patient takes the consent for care back: every one in force is revoked in the caller's transaction. */
 void endCareConsents(Actor actor,UUID key,UUID subject){
  for(var d:jdbc.queryForList("SELECT id,version FROM medicuria_privacy.directives WHERE cell_id=? AND facility_id=? AND subject_ref=? AND purpose=? "+
    "AND recipient=? AND operation=? AND status='ACTIVE' ORDER BY id FOR UPDATE",actor.cell(),actor.facility(),subject,CareConsents.PURPOSE,CareConsents.RECIPIENT,CareConsents.OPERATION)){
   UUID id=(UUID)d.get("id");
   jdbc.update("UPDATE medicuria_privacy.directives SET status='REVOKED',version=version+1,revoked_by=?,revoked_at=clock_timestamp(),updated_at=clock_timestamp() "+
    "WHERE id=? AND cell_id=? AND facility_id=?",actor.id(),id,actor.cell(),actor.facility());
   event(actor,key,"directive",id,"REVOKE",((Number)d.get("version")).longValue()+1);
   reevaluateDisclosures(actor,key,id,"CONSENT_REVOKED");
  }
 }
 /** An authorization must not outlive its consent: every AUTHORIZED disclosure under an ended directive moves to REVIEW_REQUIRED in the same transaction. */
 private void reevaluateDisclosures(Actor actor,UUID key,UUID directive,String reason){
  for(var row:jdbc.queryForList("SELECT id,version FROM medicuria_privacy.disclosures WHERE cell_id=? AND facility_id=? AND directive_id=? AND status='AUTHORIZED' ORDER BY id FOR UPDATE",
    actor.cell(),actor.facility(),directive)){
   UUID id=(UUID)row.get("id");long next=((Number)row.get("version")).longValue()+1;
   jdbc.update("UPDATE medicuria_privacy.disclosures SET status='REVIEW_REQUIRED',version=version+1,reason=? WHERE id=? AND cell_id=? AND facility_id=?",
    reason,id,actor.cell(),actor.facility());
   event(actor,key,"disclosure",id,"REEVALUATE",next);
  }
 }
 /** Marks directives past their expiry. Evaluation already refuses them by time; this makes the record say so and re-evaluates their disclosures. */
 public Reply expireDue(Actor actor,UUID key){
  actor.require("m32:directive_revoke");
  return command(actor,key,"EXPIRE_DUE",Map.of(),()->{
   var due=jdbc.queryForList("SELECT id,version FROM medicuria_privacy.directives WHERE cell_id=? AND facility_id=? AND status='ACTIVE' AND expires_at<=? "+
     "ORDER BY expires_at,id LIMIT 100 FOR UPDATE",actor.cell(),actor.facility(),java.sql.Timestamp.from(clock.instant()));
   for(var row:due){
    UUID id=(UUID)row.get("id");long next=((Number)row.get("version")).longValue()+1;
    jdbc.update("UPDATE medicuria_privacy.directives SET status='EXPIRED',version=version+1,expired_at=?,updated_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",
     java.sql.Timestamp.from(clock.instant()),id,actor.cell(),actor.facility());
    event(actor,key,"directive",id,"EXPIRE",next);
    reevaluateDisclosures(actor,key,id,"CONSENT_EXPIRED");
   }
   return new Reply(200,Map.of("expired",due.size()));
  });
 }
 /** Approves or refuses a request to share. Needs m32:disclosure_review; another person than the one who asked, unless the hospital chose otherwise (V014). The consent is checked again at this moment. */
 public Reply reviewDisclosure(Actor actor,UUID key,UUID id,Decision decision){
  actor.require("m32:disclosure_review");
  if(decision==null)throw new Problem("invalid_decision");
  return command(actor,key,"REVIEW_DISCLOSURE",List.of(id,decision),()->{
   var d=row("disclosures",actor,id);
   version(d,decision.expectedVersion());
   if(!Set.of("PENDING","REVIEW_REQUIRED").contains(d.get("status")))throw new Problem("invalid_transition");
   boolean alone=actor.id().equals(d.get("requester_id"));
   if(alone&&(actor.id().equals(d.get("subject_ref"))||!oneMay(actor,PersonRules.SHARING)))throw new Problem("independent_checker_required");
   if(decision.approve()){
    scopedActive(actor,(UUID)d.get("directive_id"),
     new Disclosure((UUID)d.get("subject_ref"),(UUID)d.get("directive_id"),
      (String)d.get("purpose"),(String)d.get("recipient"),
      (String)d.get("operation"),(String)d.get("record_class")));
   }
   String status=decision.approve()?"AUTHORIZED":"DENIED";
   jdbc.update("UPDATE medicuria_privacy.disclosures SET status=?,version=version+1,"+
    "reviewer_id=?,reason=?,reviewed_at=clock_timestamp() "+
    "WHERE id=? AND cell_id=? AND facility_id=?",status,actor.id(),
    decision.approve()?"AUTHORIZED":decision.reason(),id,actor.cell(),actor.facility());
   event(actor,key,"disclosure",id,status,decision.expectedVersion()+1);
   if(alone)event(actor,key,"disclosure",id,"SHARING_DECIDED_WITHOUT_SECOND_PERSON",decision.expectedVersion()+1);
   return new Reply(200,result("disclosures",actor,id));
  });
 }
 /** Opens a privacy case for a patient (for example a complaint or a request for a copy). Needs m32:case_create. */
 public Reply openCase(Actor actor,UUID key,PrivacyCase request){
  actor.require("m32:case_create");
  if(request==null)throw new Problem("invalid_case");
  return command(actor,key,"OPEN_CASE",request,()->{
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_privacy.privacy_cases(id,cell_id,facility_id,subject_ref,"+
    "category,reason,opened_by) VALUES(?,?,?,?,?,?,?)",
    id,actor.cell(),actor.facility(),request.subjectRef(),request.category(),request.reason(),actor.id());
   event(actor,key,"privacy_case",id,"OPEN",1);
   return new Reply(201,result("privacy_cases",actor,id));
  });
 }
 /** Adds an entry to the breach record of an open INCIDENT. Whoever may open or review a case may add one; nothing is ever changed or removed. */
 public Reply recordBreach(Actor actor,UUID key,UUID id,Breach b){
  if(!actor.permissions().contains("m32:case_create"))actor.require("m32:case_review");
  if(b==null)throw new Problem("invalid_breach");
  if(b.foundAt().isAfter(clock.instant()))throw new Problem("invalid_breach");
  return command(actor,key,"RECORD_BREACH",List.of(id,b),()->{
   var c=row("privacy_cases",actor,id);
   if(!"INCIDENT".equals(c.get("category"))||!"OPEN".equals(c.get("status")))throw new Problem("invalid_transition");
   // The case row is locked, so two entries at once get two numbers.
   long entry=jdbc.queryForObject("SELECT coalesce(max(entry),0)+1 FROM medicuria_privacy.privacy_breaches WHERE cell_id=? AND facility_id=? AND case_id=?",
    Long.class,actor.cell(),actor.facility(),id);
   jdbc.update("INSERT INTO medicuria_privacy.privacy_breaches(id,cell_id,facility_id,case_id,entry,found_at,data_kinds,people_count,authority_told_at,"+
     "persons_told_at,measures,recorded_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
    UUID.randomUUID(),actor.cell(),actor.facility(),id,entry,java.sql.Timestamp.from(b.foundAt()),b.dataKinds(),b.peopleCount(),
    b.authorityToldAt()==null?null:java.sql.Timestamp.from(b.authorityToldAt()),b.personsToldAt()==null?null:java.sql.Timestamp.from(b.personsToldAt()),
    b.measures(),actor.id());
   event(actor,key,"privacy_breach",id,"RECORD",entry);
   return new Reply(201,Map.of("id",id.toString(),"entry",entry));
  });
 }
 /** Every entry of one case's breach record, newest first. For the privacy office. */
 public List<Map<String,Object>> breaches(Actor actor,UUID id){
  actor.requireOffice();
  return scoped(actor,()->jdbc.queryForList("SELECT entry,found_at,data_kinds,people_count,authority_told_at,persons_told_at,measures,recorded_by,recorded_at "+
   "FROM medicuria_privacy.privacy_breaches WHERE cell_id=? AND facility_id=? AND case_id=? ORDER BY entry DESC LIMIT 100",actor.cell(),actor.facility(),id));
 }
 /**
  * Whether the answer accepts the request. The phone apps installed before this release send approve=true for both answers, because the service then
  * refused approve=false, and say the answer in the reason: ACCEPTED_... or REFUSED_... So a reason that begins with REFUSED_ is a refusal, whatever approve
  * says. The opposite, approve=false with ACCEPTED_, is sent by no app: it is refused, and the case stays open.
  */
 static boolean caseGranted(Decision decision){
  if(!decision.approve()&&decision.reason().startsWith("ACCEPTED_"))throw new Problem("contradictory_decision");
  return decision.approve()&&!decision.reason().startsWith("REFUSED_");
 }
 /** Answers a case. Another person than the one who opened it, unless the hospital chose otherwise for a patient's request; never a case about oneself, and a
  * complaint or an incident always by another person, since it may be about the one who opened it. An accepted request to limit or stop a use ends, at once, what earlier consents allowed for anything but care (see {@link #limited}). */
 public Reply closeCase(Actor actor,UUID key,UUID id,Decision decision){
  actor.require("m32:case_review");
  if(decision==null)throw new Problem("invalid_decision");
  boolean granted=caseGranted(decision);
  return command(actor,key,"CLOSE_CASE",List.of(id,decision),()->{
   var c=row("privacy_cases",actor,id);
   version(c,decision.expectedVersion());
   if(!"OPEN".equals(c.get("status")))throw new Problem("invalid_transition");
   boolean alone=actor.id().equals(c.get("opened_by"));
   if(actor.id().equals(c.get("subject_ref"))||alone&&(Set.of("COMPLAINT","INCIDENT").contains(c.get("category"))||!oneMay(actor,PersonRules.CASES)))
    throw new Problem("independent_checker_required");
   jdbc.update("UPDATE medicuria_privacy.privacy_cases SET status='CLOSED',version=version+1,"+
    "closed_by=?,close_reason=?,granted=?,closed_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",
    actor.id(),decision.reason(),granted,id,actor.cell(),actor.facility());
   event(actor,key,"privacy_case",id,granted?"CLOSE":"REFUSE",decision.expectedVersion()+1);
   if(alone)event(actor,key,"privacy_case",id,"CASE_CLOSED_WITHOUT_SECOND_PERSON",decision.expectedVersion()+1);
   if(granted&&Set.of("RESTRICTION","OBJECTION").contains(c.get("category")))
    for(var d:jdbc.queryForList("SELECT id FROM medicuria_privacy.directives WHERE cell_id=? AND facility_id=? AND subject_ref=? AND purpose NOT IN ('CARE','PATIENT_ACCESS') ORDER BY id",
      actor.cell(),actor.facility(),c.get("subject_ref")))reevaluateDisclosures(actor,key,(UUID)d.get("id"),"USE_LIMITED");
   var out=new LinkedHashMap<>(result("privacy_cases",actor,id));out.put("granted",granted);
   return new Reply(200,out);
  });
 }
 // ---- Retention policy: configurable, versioned, independently reviewed.
 /**
  * The usual periods offered to a hospital that has none, as drafts: usual hospital practice, not a statement of the law (the text says so). Each one
  * counts only after another person has checked and activated it, and a hospital that needs another period enters its own.
  */
 static final List<RetentionPolicy> USUAL=List.of(usual("CLINICAL_RECORD",20),usual("LABORATORY_RESULT",20),usual("IMAGING",20),usual("PRESCRIPTION",20),
  usual("BLOOD_TRANSFUSION",30),usual("BILLING",10),usual("STAFF_FILE",10),usual("ACCESS_LOG",10));
 private static RetentionPolicy usual(String recordClass,int years){
  return new RetentionPolicy(recordClass,years*365+years/4,"ANONYMIZE","Usual practice, "+years+" years. To be confirmed by the hospital's lawyer.");
 }
 /** Adds a draft for each usual kind of record that has no draft and no active period yet. Asking twice adds nothing. */
 public Reply proposeUsualPolicies(Actor actor,UUID key){
  actor.requireSetting("m32:retention_manage");
  return command(actor,key,"PROPOSE_USUAL_RETENTION",Map.of(),()->{
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,32))::text","m32|usual-retention|"+actor.cell()+"|"+actor.facility());
   int added=0;
   for(var p:USUAL){
    if(jdbc.queryForObject("SELECT count(*) FROM medicuria_privacy.retention_policies WHERE cell_id=? AND facility_id=? AND record_class=? AND status IN ('DRAFT','ACTIVE')",
      Integer.class,actor.cell(),actor.facility(),p.recordClass())>0)continue;
    insertPolicy(actor,key,p);added++;
   }
   return new Reply(201,Map.of("added",added));
  });
 }
 /** Saves a retention rule as a draft, with its audit and outbox rows. */
 private UUID insertPolicy(Actor actor,UUID key,RetentionPolicy p){
  UUID id=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_privacy.retention_policies(id,cell_id,facility_id,record_class,"+
   "retention_days,disposition,basis_ref,creator_id) VALUES(?,?,?,?,?,?,?,?)",
   id,actor.cell(),actor.facility(),p.recordClass(),p.retentionDays(),p.disposition(),p.basisRef(),actor.id());
  event(actor,key,"retention_policy",id,"CREATE",1);
  return id;
 }
 public Reply createPolicy(Actor actor,UUID key,RetentionPolicy p){
  actor.requireSetting("m32:retention_manage");
  if(p==null)throw new Problem("invalid_policy");
  return command(actor,key,"CREATE_RETENTION_POLICY",p,()->{
   return new Reply(201,result("retention_policies",actor,insertPolicy(actor,key,p)));
  });
 }
 /** Puts a retention rule in force. Needs m32:retention_review; another person than the one who wrote it, unless the hospital chose otherwise (V014). */
 public Reply activatePolicy(Actor actor,UUID key,UUID id,Version v){
  actor.requireSetting("m32:retention_review");
  if(v==null)throw new Problem("invalid_version");
  return command(actor,key,"ACTIVATE_RETENTION_POLICY",List.of(id,v),()->{
   var p=row("retention_policies",actor,id);
   version(p,v.expectedVersion());
   if(!"DRAFT".equals(p.get("status")))throw new Problem("invalid_transition");
   boolean alone=actor.id().equals(p.get("creator_id"));
   if(alone&&!oneMay(actor,PersonRules.KEEPING))throw new Problem("independent_checker_required");
   jdbc.update("UPDATE medicuria_privacy.retention_policies SET status='ACTIVE',version=version+1,"+
    "reviewer_id=?,updated_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",
    actor.id(),id,actor.cell(),actor.facility());
   event(actor,key,"retention_policy",id,"ACTIVATE",v.expectedVersion()+1);
   if(alone)event(actor,key,"retention_policy",id,"KEEPING_PERIOD_WITHOUT_SECOND_PERSON",v.expectedVersion()+1);
   return new Reply(200,result("retention_policies",actor,id));
  });
 }
 /** Takes a retention rule out of use; the row is kept. Needs m32:retention_review. */
 public Reply retirePolicy(Actor actor,UUID key,UUID id,Version v){
  actor.requireSetting("m32:retention_review");
  if(v==null)throw new Problem("invalid_version");
  return command(actor,key,"RETIRE_RETENTION_POLICY",List.of(id,v),()->{
   var p=row("retention_policies",actor,id);
   version(p,v.expectedVersion());
   if(!"ACTIVE".equals(p.get("status")))throw new Problem("invalid_transition");
   jdbc.update("UPDATE medicuria_privacy.retention_policies SET status='RETIRED',version=version+1,"+
    "retired_by=?,updated_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",
    actor.id(),id,actor.cell(),actor.facility());
   event(actor,key,"retention_policy",id,"RETIRE",v.expectedVersion()+1);
   return new Reply(200,result("retention_policies",actor,id));
  });
 }
 // ---- Legal holds
 public Reply placeHold(Actor actor,UUID key,LegalHold h){
  actor.require("m32:hold_manage");
  if(h==null)throw new Problem("invalid_hold");
  return command(actor,key,"PLACE_HOLD",h,()->{
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_privacy.legal_holds(id,cell_id,facility_id,subject_ref,record_class,"+
    "reason,basis_ref,placed_by) VALUES(?,?,?,?,?,?,?,?)",
    id,actor.cell(),actor.facility(),h.subjectRef(),h.recordClass(),h.reason(),h.basisRef(),actor.id());
   event(actor,key,"legal_hold",id,"PLACE",1);
   return new Reply(201,result("legal_holds",actor,id));
  });
 }
 /** Ends a hold that stops records from being erased. Needs m32:hold_manage and, unless the hospital chose otherwise, not the person who placed it. */
 public Reply releaseHold(Actor actor,UUID key,UUID id,Version v){
  actor.require("m32:hold_manage");
  if(v==null)throw new Problem("invalid_version");
  return command(actor,key,"RELEASE_HOLD",List.of(id,v),()->{
   var h=row("legal_holds",actor,id);
   version(h,v.expectedVersion());
   if(!"ACTIVE".equals(h.get("status")))throw new Problem("invalid_transition");
   boolean alone=actor.id().equals(h.get("placed_by"));
   if(alone&&!oneMay(actor,PersonRules.HOLDS))throw new Problem("independent_checker_required");
   jdbc.update("UPDATE medicuria_privacy.legal_holds SET status='RELEASED',version=version+1,"+
    "released_by=?,released_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",
    actor.id(),id,actor.cell(),actor.facility());
   event(actor,key,"legal_hold",id,"RELEASE",v.expectedVersion()+1);
   if(alone)event(actor,key,"legal_hold",id,"HOLD_RELEASED_WITHOUT_SECOND_PERSON",v.expectedVersion()+1);
   return new Reply(200,result("legal_holds",actor,id));
  });
 }
 private void noHold(Actor actor,UUID subject,String recordClass){
  Long n=jdbc.queryForObject("SELECT count(*) FROM medicuria_privacy.legal_holds WHERE cell_id=? AND facility_id=? "+
   "AND subject_ref=? AND status='ACTIVE' AND (record_class IS NULL OR record_class=?)",
   Long.class,actor.cell(),actor.facility(),subject,recordClass);
  if(n!=null&&n>0)throw new Problem("legal_hold_active");
 }
 // ---- Erasure requests: decision + fulfilment evidence only; M32 never deletes clinical data.
 public Reply requestErasure(Actor actor,UUID key,ErasureRequest r){
  actor.require("m32:erasure_request");
  if(r==null)throw new Problem("invalid_erasure_request");
  return command(actor,key,"REQUEST_ERASURE",r,()->{
   var policies=jdbc.queryForList("SELECT id,retention_days FROM medicuria_privacy.retention_policies "+
    "WHERE cell_id=? AND facility_id=? AND record_class=? AND status='ACTIVE'",
    actor.cell(),actor.facility(),r.recordClass());
   if(policies.size()!=1)throw new Problem("retention_policy_required");
   int days=((Number)policies.get(0).get("retention_days")).intValue();
   UUID id=UUID.randomUUID();
   java.time.Instant eligible=r.recordReferenceDate().plus(java.time.Duration.ofDays(days));
   jdbc.update("INSERT INTO medicuria_privacy.erasure_requests(id,cell_id,facility_id,subject_ref,record_class,"+
    "policy_id,record_reference_date,eligible_at,requester_id) VALUES(?,?,?,?,?,?,?,?,?)",
    id,actor.cell(),actor.facility(),r.subjectRef(),r.recordClass(),(UUID)policies.get(0).get("id"),
    java.sql.Timestamp.from(r.recordReferenceDate()),java.sql.Timestamp.from(eligible),actor.id());
   event(actor,key,"erasure_request",id,"REQUEST",1);
   return new Reply(201,result("erasure_requests",actor,id));
  });
 }
 /**
  * Approves or refuses an erasure request. Needs m32:erasure_review and never the person who asked. An approval is refused while a hold is active or the
  * retention period still runs. This records the decision only.
  */
 public Reply reviewErasure(Actor actor,UUID key,UUID id,Decision d){
  actor.require("m32:erasure_review");
  if(d==null)throw new Problem("invalid_decision");
  return command(actor,key,"REVIEW_ERASURE",List.of(id,d),()->{
   var e=row("erasure_requests",actor,id);
   version(e,d.expectedVersion());
   if(!"REQUESTED".equals(e.get("status")))throw new Problem("invalid_transition");
   if(actor.id().equals(e.get("requester_id")))throw new Problem("independent_checker_required");
   if(d.approve()){
    noHold(actor,(UUID)e.get("subject_ref"),(String)e.get("record_class"));
    if(((java.sql.Timestamp)e.get("eligible_at")).toInstant().isAfter(clock.instant()))
     throw new Problem("retention_period_running");
   }
   String status=d.approve()?"APPROVED":"DENIED";
   jdbc.update("UPDATE medicuria_privacy.erasure_requests SET status=?,version=version+1,reviewer_id=?,"+
    "reason=?,reviewed_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",
    status,actor.id(),d.approve()?null:d.reason(),id,actor.cell(),actor.facility());
   event(actor,key,"erasure_request",id,status,d.expectedVersion()+1);
   return new Reply(200,result("erasure_requests",actor,id));
  });
 }
 /** Records that the data-owning module evidenced completion; a hold placed after approval blocks it. */
 public Reply fulfilErasure(Actor actor,UUID key,UUID id,Fulfilment f){
  actor.require("m32:erasure_fulfil");
  if(f==null)throw new Problem("invalid_reference");
  return command(actor,key,"FULFIL_ERASURE",List.of(id,f),()->{
   var e=row("erasure_requests",actor,id);
   version(e,f.expectedVersion());
   if(!"APPROVED".equals(e.get("status")))throw new Problem("invalid_transition");
   if(actor.id().equals(e.get("requester_id")))throw new Problem("independent_checker_required");
   noHold(actor,(UUID)e.get("subject_ref"),(String)e.get("record_class"));
   jdbc.update("UPDATE medicuria_privacy.erasure_requests SET status='FULFILLED',version=version+1,"+
    "fulfilled_by=?,fulfilment_ref=?,fulfilled_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",
    actor.id(),f.fulfilmentRef(),id,actor.cell(),actor.facility());
   event(actor,key,"erasure_request",id,"FULFIL",f.expectedVersion()+1);
   return new Reply(200,result("erasure_requests",actor,id));
  });
 }
 public List<Map<String,Object>> listing(Actor actor,String table,int limit){
  return listing(actor,table,limit,0,null);
 }
 /** Bounded, scoped listing with offset pagination and an optional exact status filter. Needs m32:read; the office's own lists also need a right of the office. */
 public List<Map<String,Object>> listing(Actor actor,String table,int limit,int offset,String status){
  // How long records are kept is a rule of the hospital, about no patient. Every other list is about patients.
  if("retention_policies".equals(table))actor.requireSetting("m32:read");
  else if("directives".equals(table))actor.requireConsentList();
  else actor.requireOffice();
  if(!TABLES.contains(table))throw new Problem("invalid_collection");
  if(limit<1||limit>100)throw new Problem("invalid_limit");
  if(offset<0||offset>100000)throw new Problem("invalid_offset");
  if(status!=null)code(status);
  return scoped(actor,()->status==null
   ?jdbc.queryForList("SELECT * FROM medicuria_privacy."+table+" WHERE cell_id=? AND facility_id=? "+
     "ORDER BY created_at DESC,id LIMIT ? OFFSET ?",actor.cell(),actor.facility(),limit,offset)
   :jdbc.queryForList("SELECT * FROM medicuria_privacy."+table+" WHERE cell_id=? AND facility_id=? "+
     "AND status=? ORDER BY created_at DESC,id LIMIT ? OFFSET ?",
     actor.cell(),actor.facility(),status,limit,offset));
 }
 /** Directive listing narrowed to one patient (subjectRef), so callers such as Reception never
  * fetch other patients' directives and filter them in the browser. The subject filter is applied
  * in SQL, inside the same cell/facility scope (and row-level security via scoped()), and uses
  * the existing index m32_directive_subject (cell_id,facility_id,subject_ref,status,...).
  * A null subject falls back to the plain scoped listing. */
 public List<Map<String,Object>> directivesForSubject(Actor actor,UUID subject,int limit,int offset,String status){
  if(subject==null)return listing(actor,"directives",limit,offset,status);
  actor.require("m32:read");
  if(limit<1||limit>100)throw new Problem("invalid_limit");
  if(offset<0||offset>100000)throw new Problem("invalid_offset");
  if(status!=null)code(status);
  return scoped(actor,()->status==null
   ?jdbc.queryForList("SELECT * FROM medicuria_privacy.directives WHERE cell_id=? AND facility_id=? "+
     "AND subject_ref=? ORDER BY created_at DESC,id LIMIT ? OFFSET ?",
     actor.cell(),actor.facility(),subject,limit,offset)
   :jdbc.queryForList("SELECT * FROM medicuria_privacy.directives WHERE cell_id=? AND facility_id=? "+
     "AND subject_ref=? AND status=? ORDER BY created_at DESC,id LIMIT ? OFFSET ?",
     actor.cell(),actor.facility(),subject,status,limit,offset));
 }
 /** Subject-facing accounting of disclosures. Redacted by construction: no actor identifiers,
  * directive linkage, free-text reasons or clinical content leave this method. The read itself is
  * written to the immutable audit trail in the same transaction. */
 public Map<String,Object> disclosureAccounting(Actor actor,UUID subject,int limit,int offset){
  actor.require("m32:disclosure_account");
  if(subject==null)throw new Problem("invalid_subject");
  if(limit<1||limit>100)throw new Problem("invalid_limit");
  if(offset<0||offset>100000)throw new Problem("invalid_offset");
  return scoped(actor,()->{
   var rows=jdbc.queryForList("SELECT id,purpose,recipient,operation,record_class,status,created_at,reviewed_at "+
    "FROM medicuria_privacy.disclosures WHERE cell_id=? AND facility_id=? AND subject_ref=? "+
    "ORDER BY created_at DESC,id LIMIT ? OFFSET ?",actor.cell(),actor.facility(),subject,limit,offset);
   Long total=jdbc.queryForObject("SELECT count(*) FROM medicuria_privacy.disclosures "+
    "WHERE cell_id=? AND facility_id=? AND subject_ref=?",Long.class,actor.cell(),actor.facility(),subject);
   List<Map<String,Object>> items=new ArrayList<>();
   for(var r:rows){
    Map<String,Object> item=new LinkedHashMap<>();
    item.put("id",String.valueOf(r.get("id")));
    item.put("purpose",r.get("purpose"));item.put("recipient",r.get("recipient"));
    item.put("operation",r.get("operation"));item.put("recordClass",r.get("record_class"));
    item.put("status",r.get("status"));
    item.put("requestedAt",String.valueOf(((java.sql.Timestamp)r.get("created_at")).toInstant()));
    item.put("decidedAt",r.get("reviewed_at")==null?null:
     String.valueOf(((java.sql.Timestamp)r.get("reviewed_at")).toInstant()));
    items.add(item);
   }
   UUID eventId=UUID.randomUUID(),command=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_privacy.audit_events(event_id,cell_id,facility_id,aggregate_type,"+
    "aggregate_id,action,aggregate_version,actor_id,command_id,digest_sha256) VALUES(?,?,?,?,?,?,?,?,?,?)",
    eventId,actor.cell(),actor.facility(),"disclosure_accounting",subject,"READ",0,actor.id(),command,
    sha("disclosure_accounting|"+subject+"|READ|"+actor.id()+"|"+command));
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("subject",subject.toString());out.put("generatedAt",clock.instant().toString());
   out.put("total",total==null?0:total);out.put("limit",limit);out.put("offset",offset);
   out.put("disclosures",items);
   out.put("clinicalDataIncluded",false);
   return out;
  });
 }
}
