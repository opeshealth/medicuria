package org.medicuria.programmes;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import java.util.regex.Pattern;

/** Pure programme rules: permissions, governed datasets and the canonical form that is hashed and signed. No I/O and no clock. */
public final class Domain {
 private Domain(){}

 public static class Violation extends RuntimeException {
  private final List<String> details;
  public Violation(String code){this(code,List.of());}
  public Violation(String code,List<String> details){super(code,null,false,false);this.details=List.copyOf(details);}
  public String code(){return getMessage();}
  public List<String> details(){return details;}
 }

 /** One permission set for each page. Programme permissions give no clinical or billing access. */
 public static final class Perm {
  private Perm(){}
  public static final String
   CONNECTION_READ="programmes:connection:read",CONNECTION_COMMAND="programmes:connection:command",CONNECTION_APPROVE="programmes:connection:approve",
   POLICY_READ="programmes:policy:read",POLICY_COMMAND="programmes:policy:command",POLICY_APPROVE="programmes:policy:approve",
   MAPPING_READ="programmes:mapping:read",MAPPING_COMMAND="programmes:mapping:command",MAPPING_APPROVE="programmes:mapping:approve",
   OUTBOX_READ="programmes:outbox:read",OUTBOX_COMMAND="programmes:outbox:command",
   EXCEPTIONS_READ="programmes:exceptions:read",EXCEPTIONS_COMMAND="programmes:exceptions:command",EXCEPTIONS_APPROVE="programmes:exceptions:approve",
   INBOX_READ="programmes:inbox:read",INBOX_SURVEILLANCE="programmes:inbox:surveillance",INBOX_BILLING="programmes:inbox:billing",INBOX_POLICY="programmes:inbox:policy",
   RECONCILIATION_READ="programmes:reconciliation:read",RECONCILIATION_COMMAND="programmes:reconciliation:command",RECONCILIATION_APPROVE="programmes:reconciliation:approve",
   /** The registration desk reads the Health ID a patient already has, to say it and print it on the patient card: that one read and nothing else of
    * identity (no search at OHN, no request, no link). It counts only while the hospital's setting reception_reads_health_id is on (HealthIds.issuedLinks). */
   HEALTH_ID_READ="programmes:healthid:read",
   IDENTITY_READ="programmes:identity:read",IDENTITY_COMMAND="programmes:identity:command",IDENTITY_APPROVE="programmes:identity:approve",
   SURVEILLANCE_READ="programmes:surveillance:read",SURVEILLANCE_COMMAND="programmes:surveillance:command",SURVEILLANCE_APPROVE="programmes:surveillance:approve",SURVEILLANCE_SIGNAL="programmes:surveillance:signal",
   COVERAGE_READ="programmes:coverage:read",COVERAGE_COMMAND="programmes:coverage:command",COVERAGE_APPROVE="programmes:coverage:approve",
   FINANCE_READ="programmes:finance:read",FINANCE_COMMAND="programmes:finance:command",FINANCE_APPROVE="programmes:finance:approve",
   SETTINGS_MANAGE="programmes:settings:manage",
   /** HIV and tuberculosis follow-up (FollowUps): held by the treating staff only, not part of surveillance, coverage or finance. */
   FOLLOWUP_READ="programmes:followup:read",FOLLOWUP_COMMAND="programmes:followup:command",
   /** Views facility aggregates (hospital statistician). It opens no case, patient, report content or bill. */
   STATISTICS_READ="programmes:statistics:read";
  public static final Set<String> ALL=Set.of(CONNECTION_READ,CONNECTION_COMMAND,CONNECTION_APPROVE,POLICY_READ,POLICY_COMMAND,POLICY_APPROVE,MAPPING_READ,MAPPING_COMMAND,MAPPING_APPROVE,
   OUTBOX_READ,OUTBOX_COMMAND,EXCEPTIONS_READ,EXCEPTIONS_COMMAND,EXCEPTIONS_APPROVE,INBOX_READ,INBOX_SURVEILLANCE,INBOX_BILLING,INBOX_POLICY,
   RECONCILIATION_READ,RECONCILIATION_COMMAND,RECONCILIATION_APPROVE,IDENTITY_READ,IDENTITY_COMMAND,IDENTITY_APPROVE,SETTINGS_MANAGE,
   SURVEILLANCE_READ,SURVEILLANCE_COMMAND,SURVEILLANCE_APPROVE,SURVEILLANCE_SIGNAL,COVERAGE_READ,COVERAGE_COMMAND,COVERAGE_APPROVE,FINANCE_READ,FINANCE_COMMAND,FINANCE_APPROVE,FOLLOWUP_READ,FOLLOWUP_COMMAND,STATISTICS_READ,HEALTH_ID_READ);
 }
 /** jobs: the jobs the token names. A job gives no right by itself; it only answers a pick of jobs. */
 public record Actor(UUID id,UUID cell,UUID facility,Set<String> grants,Set<String> jobs){
  public Actor{grants=Set.copyOf(grants);jobs=Set.copyOf(jobs);}
  public Actor(UUID id,UUID cell,UUID facility,Set<String> grants){this(id,cell,facility,grants,Set.of());}
  public void require(String p){if(!grants.contains(p))throw new Violation("permission_denied");}
  public boolean has(String p){return grants.contains(p);}
  /** The exchange worker of one facility. It holds no permission and calls only internal methods. */
  static Actor worker(UUID cell,UUID facility){return new Actor(UUID.nameUUIDFromBytes("programmes-exchange-worker".getBytes(StandardCharsets.UTF_8)),cell,facility,Set.of());}
 }

 /**
  * One dataset of specification section 11. {@code required} and {@code optional} together are the only payload keys; anything else is refused, so a chart can
  * never travel. {@code inboxPermission} opens a received payload, and {@code owner} is the Medicuria module that acts on it.
  */
 public record Dataset(String code,boolean outbound,String owner,String inboxPermission,Set<String> required,Set<String> optional){
  public boolean report(){return code.startsWith("report.snapshot.");}
  public Set<String> fields(){var s=new TreeSet<>(required);s.addAll(optional);return s;}
  /** The payload must have every required field and no unknown one. */
  void check(Map<String,Object> payload){
   if(payload==null)throw new Violation("invalid_payload");
   var missing=new TreeSet<>(required);missing.removeAll(payload.keySet());
   var extra=new TreeSet<>(payload.keySet());extra.removeAll(fields());
   if(!missing.isEmpty()||!extra.isEmpty()){missing.addAll(extra);throw new Violation("invalid_payload",List.copyOf(missing));}
  }
 }
 private static Dataset out(String code,String required,String optional){return new Dataset(code,true,"",null,set(required),set(optional));}
 private static Dataset in(String code,String owner,String perm,String required,String optional){return new Dataset(code,false,owner,perm,set(required),set(optional));}
 private static Set<String> set(String csv){return csv.isEmpty()?Set.of():Set.of(csv.split(","));}
 private static final String RESULT="result_ref,result_version,order_ref,facility_ref,test_code,test_system,test_version,method,specimen,organism,interpretation,status,observed_at",
  REPORT="dataset,org_unit,period,report_key,revision,indicator_definitions,cells,completeness,suppression,watermark,approval_ref";
 public static final Map<String,Dataset> DATASETS;
 static{
  Map<String,Dataset> m=new LinkedHashMap<>();
  for(Dataset d:List.of(
   out("clinical.diagnostic.verified.v1",RESULT,"patient_link_ref,supersedes"),
   out("clinical.diagnostic.corrected.v1",RESULT+",supersedes","patient_link_ref"),
   out("surveillance.case.revised.v1","case_ref,episode_ref,classification,condition_code,definition_version,evidence_refs,onset_at,reporting_area","residence_area,exposure_area,previous_attribution,new_attribution,supersedes"),
   out("programme.intervention.recorded.v1","intervention_ref,programme,campaign_round,product_code,quantity,unit,delivery_status,delivered_at,policy_version","recipient_ref,lot"),
   out("report.snapshot.approved.v1",REPORT,""),
   out("report.snapshot.revised.v1",REPORT+",supersedes",""),
   out("identity.merge.notified.v1","kind,survivor_health_id,retired_health_id",""),
   out("claims.claim.submitted.v1","claim_ref,revision,provider,payer,service_date,lines,currency,eligibility_ref","preauthorization_ref,supersedes"),
   in("claims.claim.adjudicated.v1","M20",Perm.INBOX_BILLING,"claim_ref,revision,payer,lines,currency,decision","reason,approved_amount"),
   in("coverage.eligibility.decided.v1","M20",Perm.INBOX_BILLING,"inquiry_ref,scheme_ref,member_ref,service_date,package_version,decision,expiry","service_line_restrictions,reason_codes"),
   in("coverage.reservation.changed.v1","M20",Perm.INBOX_BILLING,"reservation_ref,service_line_ref,quantity,state,expiry,version","reversal_ref"),
   in("finance.settlement.confirmed.v1","M19",Perm.INBOX_BILLING,"instruction_ref,external_txn_ref,obligation_refs,settled_amount,currency,value_date,status,remittance_ref",""),
   in("finance.settlement.reversed.v1","M19",Perm.INBOX_BILLING,"instruction_ref,external_txn_ref,obligation_refs,settled_amount,currency,value_date,status,remittance_ref,reversal_of",""),
   in("surveillance.task.assigned.v1","SUR",Perm.INBOX_SURVEILLANCE,"task_ref,condition,assigned_org,due_at,purpose,evidence_ref,action_code","incident_ref"),
   in("surveillance.task.feedback.v1","SUR",Perm.INBOX_SURVEILLANCE,"task_ref,condition,assigned_org,purpose,action_code","incident_ref,due_at,evidence_ref"),
   in("identity.merge.decided.v1","M01",Perm.IDENTITY_COMMAND,"notice_ref,notice_version,kind,decision,survivor_health_id,retired_health_id,decided_at","merge_case_ref"),
   in("policy.pack.published.v1","M30",Perm.INBOX_POLICY,"pack_ref,version,effective_from,jurisdiction,signature_ref,approval_refs,compatibility_range,digest","effective_to")))m.put(d.code(),d);
  DATASETS=Collections.unmodifiableMap(m);
 }
 public static Dataset dataset(String code){
  Dataset d=code==null?null:DATASETS.get(code);
  if(d==null)throw new Violation("unknown_dataset");
  return d;
 }
 public static Dataset outbound(String code){
  Dataset d=dataset(code);
  if(!d.outbound())throw new Violation("unknown_dataset");
  return d;
 }

 // ---- validation
 static final Pattern CODE=Pattern.compile("[A-Za-z0-9][A-Za-z0-9_.:/-]{0,119}"),SECRET_REF=Pattern.compile("[a-z0-9][a-z0-9-]{1,62}");
 static String code(String v,String field){
  if(v==null||!CODE.matcher(v).matches())throw new Violation("invalid_field",List.of(field));
  return v;
 }
 /** A note typed over several lines is kept on one line, not refused; every other control character is. */
 static String text(String v,String field,int min,int max){
  String s=v==null?"":v.replaceAll("[\\r\\n]+"," ").strip();
  if(s.length()<min||s.length()>max||s.chars().anyMatch(c->c<32)||s.indexOf('<')>=0)throw new Violation("invalid_field",List.of(field));
  return s;
 }
 static String reason(String v){return text(v,"reason",5,300);}
 static String oneOf(String v,String field,String... allowed){
  if(v==null||!List.of(allowed).contains(v))throw new Violation("invalid_field",List.of(field));
  return v;
 }
 static <T> T need(T v,String field){if(v==null)throw new Violation("invalid_field",List.of(field));return v;}

 // ---- canonical JSON: sorted keys, no white space, integers only. Decimals travel as text, so both sides hash the same bytes.
 public static String canonical(Object o){StringBuilder b=new StringBuilder();write(o,b,0);return b.toString();}
 /**
  * Writes the canonical form that is hashed and signed: keys sorted, no spaces. Decimals must be text, because their written form differs between
  * systems.
  */
 private static void write(Object o,StringBuilder b,int depth){
  if(depth>12)throw new Violation("invalid_payload",List.of("too_deep"));
  switch(o){
   case null->b.append("null");
   case Boolean v->b.append(v);
   case Integer v->b.append(v);
   case Long v->b.append(v);
   case java.math.BigInteger v->b.append(v);
   case String s->string(s,b);
   case UUID u->string(u.toString(),b);
   case Map<?,?> m->{
    TreeMap<String,Object> t=new TreeMap<>();
    m.forEach((k,v)->t.put((String)k,v));
    b.append('{');boolean first=true;
    for(var e:t.entrySet()){if(!first)b.append(',');first=false;string(e.getKey(),b);b.append(':');write(e.getValue(),b,depth+1);}
    b.append('}');
   }
   case Collection<?> l->{b.append('[');boolean first=true;for(Object v:l){if(!first)b.append(',');first=false;write(v,b,depth+1);}b.append(']');}
   case Number n->throw new Violation("invalid_payload",List.of("decimal_must_be_text"));
   default->throw new Violation("invalid_payload");
  }
 }
 private static void string(String s,StringBuilder b){
  b.append('"');
  for(int i=0;i<s.length();i++){
   char c=s.charAt(i);
   if(c=='"'||c=='\\')b.append('\\').append(c);
   else if(c<32)b.append(String.format("\\u%04x",(int)c));
   else b.append(c);
  }
  b.append('"');
 }
 public static String sha256(String s){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));}
  catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }

 /** Wait before the next attempt: doubles from the base to the ceiling, then up to 20 percent is taken off by {@code jitter} (0 to 1). */
 static long backoffSeconds(int attempt,long base,long ceiling,double jitter){
  double wait=Math.min((double)ceiling,base*Math.pow(2,Math.max(1,Math.min(attempt,30))-1));
  return Math.max(1,Math.round(wait*(1-0.2*jitter)));
 }
}
