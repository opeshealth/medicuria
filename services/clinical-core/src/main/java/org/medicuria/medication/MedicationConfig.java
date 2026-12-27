package org.medicuria.medication;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.medication.MedicationPorts.RulePackage;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;

/**
 * Governed M08 configuration (V060). It ships EMPTY, and an absent ACTIVE row means refuse. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 * Shape validation only: which inputs a package needs, what its rules say and how long a ticket lives are the content owner's decisions. Maker-checker is enforced by the V051 guard as well as here.
 */
public final class MedicationConfig {
 private MedicationConfig(){}
 public static final String RULE_PACKAGE="M08_RULE_PACKAGE",RELEASE_POLICY="M08_RELEASE_POLICY";
 private static final Pattern INPUT=Pattern.compile("^[a-z][a-z0-9_.]{2,63}$"),EVIDENCE=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9:/_.\\-]{5,255}$");

 private static void refuseUnless(boolean ok){if(!ok)throw new SafetyRefused("invalid_config");}
 private static void need(TrustedAccessContext a,String capability){if(!a.capabilities().contains(capability))throw new SafetyRefused("permission_denied");}

 /** Interaction content: see {@link MedicationInteractions}. Rule package: requiredInputIds (non-empty), rules (non-empty and opaque to this module), overrideReasonCodes (may be empty: then no override is possible). Release policy: ticketTtlSeconds. */
 static void validate(String kind,Map<String,Object> p){
  refuseUnless(p!=null);
  if(RULE_PACKAGE.equals(kind)){
   refuseUnless(Set.of("requiredInputIds","rules","overrideReasonCodes").equals(p.keySet()));
   refuseUnless(p.get("requiredInputIds") instanceof List<?> ids&&!ids.isEmpty()&&ids.size()<=32&&ids.stream().allMatch(x->x instanceof String s&&INPUT.matcher(s).matches())&&new HashSet<>(ids).size()==ids.size());
   refuseUnless(p.get("rules") instanceof List<?> rules&&!rules.isEmpty());
   refuseUnless(p.get("overrideReasonCodes") instanceof List<?> codes&&codes.stream().allMatch(x->x instanceof String s&&MedicationModel.REASON.matcher(s).matches()));
  }else if(MedicationInteractions.KIND.equals(kind)){
   MedicationInteractions.validate(p);   // shape only: the pairs are the hospital's reviewed interaction source, never supplied here
  }else if(RELEASE_POLICY.equals(kind)){
   refuseUnless(Set.of("ticketTtlSeconds").equals(p.keySet()));
   refuseUnless(p.get("ticketTtlSeconds") instanceof Long ttl&&ttl>=1&&ttl<=86400);
  }else throw new SafetyRefused("invalid_config");
 }

 /** Refuses a version whose stored text this service could not read again: once in force it would stop every prescription, and nobody can approve what nobody can read. */
 private static void requireReadable(Connection c,TrustedAccessContext a,String kind,int version) throws SQLException {
  String stored=SafetySql.one(c,"SELECT payload::text FROM medication_governed_config WHERE tenant_id=? AND config_kind=? AND config_version=?",r->r.getString(1),a.tenantId(),kind,version).orElseThrow(()->new SafetyRefused("not_found"));
  try{validate(kind,parse(kind,stored));}catch(SafetyRefused|IllegalArgumentException|ClassCastException e){throw new SafetyRefused("config_not_readable");}
 }

 /** Stores a new DRAFT version of one configuration kind. Needs medication:config:propose. It has no effect until {@link #approve}. */
 public static int propose(Connection c,TrustedAccessContext a,String kind,Map<String,Object> payload,String evidenceRef,String authorizationRef,Instant now) throws SQLException {
  need(a,"medication:config:propose");validate(kind,payload);
  refuseUnless(evidenceRef!=null&&EVIDENCE.matcher(evidenceRef).matches());
  int next=SafetySql.one(c,"SELECT COALESCE(max(config_version),0)+1 FROM medication_governed_config WHERE tenant_id=? AND config_kind=?",r->r.getInt(1),a.tenantId(),kind).orElse(1);
  SafetySql.exec(c,"INSERT INTO medication_governed_config (tenant_id,config_kind,config_version,status,payload,payload_hash,evidence_ref,authorization_ref,proposed_by,proposed_at) VALUES (?,?,?,'DRAFT',?::jsonb,'pending',?,?,?,?)",
   a.tenantId(),kind,next,SafetyJson.render(payload),evidenceRef,authorizationRef,a.actorId(),now);
  requireReadable(c,a,kind,next);
  return next;
 }
 /** Puts a draft in force and retires the version before it, in the caller's transaction. Needs medication:config:approve; the proposer only where the hospital allows one person (rule medication.lists_second_person).
  *  Answers whether one person did both, so the audit can say it. */
 public static boolean approve(Connection c,TrustedAccessContext a,String kind,int version,Instant now) throws SQLException {
  need(a,"medication:config:approve");
  var row=SafetySql.one(c,"SELECT status,proposed_by FROM medication_governed_config WHERE tenant_id=? AND config_kind=? AND config_version=? FOR UPDATE",r->new Object[]{r.getString(1),r.getObject(2,UUID.class)},a.tenantId(),kind,version).orElseThrow(()->new SafetyRefused("not_found"));
  if(!"DRAFT".equals(row[0]))throw new SafetyRefused("illegal_state");
  boolean alone=a.actorId().equals(row[1]);
  if(alone&&WorkflowRules.on(c,a,WorkflowRule.MEDICATION_LISTS_SECOND_PERSON))throw new SafetyRefused("maker_checker_violation");
  requireReadable(c,a,kind,version);
  SafetySql.exec(c,"UPDATE medication_governed_config SET status='RETIRED',retired_at=? WHERE tenant_id=? AND config_kind=? AND status='ACTIVE'",now,a.tenantId(),kind);
  SafetySql.exec(c,"UPDATE medication_governed_config SET status='ACTIVE',approved_by=?,approved_at=? WHERE tenant_id=? AND config_kind=? AND config_version=?",a.actorId(),now,a.tenantId(),kind,version);
  return alone;
 }
 public static void retire(Connection c,TrustedAccessContext a,String kind,int version,Instant now) throws SQLException {
  need(a,"medication:config:approve");
  if(SafetySql.exec(c,"UPDATE medication_governed_config SET status='RETIRED',retired_at=? WHERE tenant_id=? AND config_kind=? AND config_version=? AND status='ACTIVE'",now,a.tenantId(),kind,version)!=1)throw new SafetyRefused("illegal_state");
 }

 /** The stored content of one kind. Only the interaction list is read with the longer limits. */
 @SuppressWarnings("unchecked")
 private static Map<String,Object> parse(String kind,String json){byte[] raw=json.getBytes(java.nio.charset.StandardCharsets.UTF_8);return (Map<String,Object>)(MedicationInteractions.KIND.equals(kind)?MedicationInteractions.read(raw):SafetyJson.parse(raw));}
 public static Optional<RulePackage> activeRules(Connection c,UUID tenant) throws SQLException {
  return SafetySql.one(c,"SELECT config_version,payload_hash,payload::text FROM medication_governed_config WHERE tenant_id=? AND config_kind=? AND status='ACTIVE'",r->new RulePackage(r.getInt(1),r.getString(2),parse(RULE_PACKAGE,r.getString(3))),tenant,RULE_PACKAGE);
 }
 public static Optional<Long> ticketTtlSeconds(Connection c,UUID tenant) throws SQLException {
  return SafetySql.one(c,"SELECT payload::text FROM medication_governed_config WHERE tenant_id=? AND config_kind=? AND status='ACTIVE'",r->(Long)parse(RELEASE_POLICY,r.getString(1)).get("ticketTtlSeconds"),tenant,RELEASE_POLICY);
 }
 /** The stored content, or nothing when it is over the limits of the reader: one version that cannot be read must not hide the whole list, and the screens offer no approval without content. */
 private static Optional<Map<String,Object>> readable(String kind,String json){try{return Optional.of(parse(kind,json));}catch(IllegalArgumentException e){return Optional.empty();}}
 /** For the screens: which versions exist and in what state. */
 public static List<Map<String,Object>> list(Connection c,TrustedAccessContext a) throws SQLException {
  boolean content=a.capabilities().contains("medication:config:propose")||a.capabilities().contains("medication:config:approve");
  boolean own=!WorkflowRules.on(c,a,WorkflowRule.MEDICATION_LISTS_SECOND_PERSON);
  int[] room={MedicationInteractions.MAX_LIST_STORED};
  return SafetySql.query(c,"SELECT config_kind,config_version,status,payload_hash,evidence_ref,proposed_by,approved_by,CASE WHEN status='DRAFT' OR (status='ACTIVE' AND config_kind<>'M08_INTERACTION_CONTENT') THEN payload::text END FROM medication_governed_config WHERE tenant_id=? ORDER BY config_kind,config_version DESC",r->{
   Map<String,Object> m=new LinkedHashMap<>();m.put("kind",r.getString(1));m.put("version",(long)r.getInt(2));m.put("status",r.getString(3));m.put("payloadHash",r.getString(4));m.put("evidenceRef",r.getString(5));
   m.put("proposedBy",r.getObject(6,UUID.class).toString());UUID b=r.getObject(7,UUID.class);m.put("approvedBy",b==null?null:b.toString());
   // The approver reads what they approve, the waiting interaction list too. The list in force is long and has its own read (interaction-list), so it is not repeated here.
   // Waiting interaction lists are sent newest first while they fit in one answer. An older one that does not fit has no content and cannot be approved.
   String text=r.getString(8);if(text!=null&&MedicationInteractions.KIND.equals(r.getString(1))&&(room[0]-=text.length())<0)text=null;
   m.put("proposedByMe",r.getObject(6,UUID.class).equals(a.actorId()));m.put("ownProposalAllowed",own);if(content&&text!=null)readable(r.getString(1),text).ifPresent(p->m.put("payload",p));return m;},a.tenantId());
 }
}
