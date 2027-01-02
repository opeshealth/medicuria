package org.medicuria.insurance;

import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;
import static org.medicuria.insurance.InsuranceApplication.*;
import static org.medicuria.insurance.InsuranceStore.*;

/**
 * The drawn insurance registers of drawing 17 as recorded cases (V537). The drawn steps, their permissions, the second person and the reason
 * are read from register_transitions, the same table the database checks. Each write: verified-scope RLS transaction, idempotent command,
 * the step row, audit and outbox in one transaction. A step that reaches a payer only writes an outbox row held for approval (nothing is sent).
 * Whether one person may take a second-person step is the hospital setting register_single_person_allowed (default: no), stamped on the step.
 * The approval of a claim has its own setting, claim_second_person_required (default: no second person, V1300); the steps
 * of the insurer and claim pages have theirs, InsuranceStore.SECOND_PERSON (default: a second person, V1301).
 */
@Component
public class InsuranceRegisterStore{
 public record CreateRequest(String screen,Map<String,String> fields,UUID patientRef,Long amountMinor,String currency){}
 /**
  * outcome (APPROVED, REFUSED) and the limit (amountMinor, currency) belong to the payer's answer. On the answer to a claim that was sent, amountMinor is the
  * money the insurer paid and paymentRef its bank reference. Every other step leaves them empty.
  */
 public record StepRequest(long expectedVersion,String step,String note,String outcome,Long amountMinor,String currency,String paymentRef){
  public StepRequest(long expectedVersion,String step,String note,String outcome,Long amountMinor,String currency){this(expectedVersion,step,note,outcome,amountMinor,currency,null);}
  public StepRequest(long expectedVersion,String step,String note){this(expectedVersion,step,note,null,null,null);}
 }
 private static final String S="medicuria_insurance.";
 private final InsuranceStore store;private final JdbcTemplate jdbc;private final JsonMapper json;private final boolean singlePersonAllowed;
 public InsuranceRegisterStore(InsuranceStore store,JdbcTemplate jdbc,JsonMapper json,
   @Value("${medicuria.insurance.register.single-person-allowed:false}")boolean singlePersonAllowed){
  this.store=store;this.jdbc=jdbc;this.json=json;this.singlePersonAllowed=singlePersonAllowed;
 }
 /** The hospital's time zone (M02, else the zone of the installation). */
 private FacilityZones zones=FacilityZones.fixed("");
 @org.springframework.beans.factory.annotation.Autowired
 void installZone(@Value("${medicuria.insurance.facility-zone:}")String zone){zones(FacilityZones.from(System.getenv(),"MEDICURIA_INSURANCE_",zone,java.time.Clock.systemUTC()));}
 /** The claim steps of the insurance store use the same zone. */
 void zones(FacilityZones z){zones=z;if(store!=null)store.zones(z);}
 private java.time.LocalDate today(Actor a){return today(a,java.time.Instant.now());}
 java.time.LocalDate today(Actor a,java.time.Instant now){return java.time.LocalDate.ofInstant(now,zones.read(a.cell(),a.facility()).orElse(java.time.ZoneId.of("UTC")));}
 private static String screen(String s){if(s==null||!s.matches("[a-z]{3,24}"))throw new Problem("not_found");return s;}
 private String encode(Object x){return json.writeValueAsString(x);}
 @SuppressWarnings("unchecked") private Map<String,Object> decode(String x){return x==null?Map.of():json.readValue(x,Map.class);}
 private Map<String,Object> def(String screen){
  try{return jdbc.queryForMap("SELECT start_status,create_permission,required_fields::text AS required,amount_field,patient_field FROM "+S+"register_screens WHERE screen=?",screen);}
  catch(EmptyResultDataAccessException e){throw new Problem("not_found");}
 }
 /**
  * Runs a write once per idempotency key, in one transaction. A repeat of the same request gets the stored answer; the same key with other content is
  * refused.
  */
 private Reply command(Actor a,UUID key,String name,Object payload,Supplier<Reply> work){
  if(key==null)throw new Problem("idempotency_key_required");
  String digest=sha(name+"|"+encode(payload));
  return store.scoped(a,()->{
   jdbc.update("INSERT INTO "+S+"commands(cell_id,facility_id,actor_id,command_id,request_hash) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING",a.cell(),a.facility(),a.id(),key,digest);
   var prior=jdbc.queryForMap("SELECT request_hash,response::text AS response,http_status FROM "+S+"commands WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? FOR UPDATE",
    a.cell(),a.facility(),a.id(),key);
   if(!digest.equals(prior.get("request_hash")))throw new Problem("idempotency_collision");
   if(prior.get("http_status")!=null)return new Reply(((Number)prior.get("http_status")).intValue(),json.readValue((String)prior.get("response"),Object.class));
   Reply r=work.get();
   jdbc.update("UPDATE "+S+"commands SET response=?::jsonb,http_status=? WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",
    encode(r.body()),r.status(),a.cell(),a.facility(),a.id(),key);
   return r;
  });
 }
 /**
  * Writes the audit row and the outbox row of one step. A step that would send a message outside the hospital is only marked as held; nothing is
  * transmitted.
  */
 private void event(Actor a,UUID key,UUID id,String screen,String action,String status,long version,boolean outward){
  UUID ev=UUID.randomUUID();
  jdbc.update("INSERT INTO "+S+"audit_events(id,cell_id,facility_id,aggregate_id,action,version,actor_id,command_id) VALUES(?,?,?,?,?,?,?,?)",
   ev,a.cell(),a.facility(),id,("register."+screen+"."+action),version,a.id(),key);
  Map<String,Object> p=new LinkedHashMap<>();p.put("id",id.toString());p.put("screen",screen);p.put("step",action);p.put("status",status);p.put("version",version);
  if(outward){p.put("held",true);p.put("transmit",false);p.put("reason","outward_message_needs_approval");}
  jdbc.update("INSERT INTO "+S+"outbox(id,cell_id,facility_id,aggregate_id,event_type,payload) VALUES(?,?,?,?,?,?::jsonb)",
   ev,a.cell(),a.facility(),id,outward?"m20.register.outward_held":"m20.register."+action,encode(p));
 }
 private static final String COLS="id::text AS id,screen,status,fields::text AS fields,patient_ref::text AS patient_ref,payer_id::text AS payer_id,"+
  "amount_minor,currency,version,source_case::text AS source_case,created_by::text AS created_by,last_actor::text AS last_actor,created_at,updated_at,"+
  // What the insurer answered to a claim is written on the step: the list shows it. A claim corrected and sent again has no answer until the next one.
  "(SELECT s.note FROM "+S+"register_steps s WHERE register_cases.screen='submissions' AND register_cases.status IN('DONE','ALERT') AND s.cell_id=register_cases.cell_id "+
  "AND s.facility_id=register_cases.facility_id AND s.case_id=register_cases.id AND s.step IN('a0','a1') ORDER BY s.version DESC LIMIT 1) AS answer_note,"+
  // What billing posted for this record: a payment written down before V1321 has none.
  "(SELECT sum(p.amount_minor)::bigint FROM "+S+"register_settlements p WHERE p.cell_id=register_cases.cell_id AND p.facility_id=register_cases.facility_id AND p.case_id=register_cases.id) AS settled_minor";
 private Map<String,Object> shape(Map<String,Object> r){
  Map<String,Object> m=new LinkedHashMap<>(r);m.put("fields",decode((String)r.get("fields")));m.put("source","REGISTER");
  m.put("created_at",moment(r.get("created_at")));m.put("updated_at",moment(r.get("updated_at")));return m;
 }
 /** A moment with its time zone (UTC). The text of a Timestamp names none, so a screen would read the server's clock as its own. */
 static String moment(Object at){return at instanceof java.sql.Timestamp t?t.toInstant().toString():at==null?null:String.valueOf(at);}
 public List<Map<String,Object>> list(Actor a,String screen,int limit){
  a.require("m20:read");String sc=screen(screen);int l=Math.max(1,Math.min(limit,100));
  return store.scoped(a,()->jdbc.queryForList("SELECT "+COLS+" FROM "+S+"register_cases WHERE cell_id=? AND facility_id=? AND screen=? ORDER BY updated_at DESC LIMIT ?",
   a.cell(),a.facility(),sc,l).stream().map(this::shape).toList());
 }
 public List<Map<String,Object>> steps(Actor a,UUID id){
  a.require("m20:read");
  return store.scoped(a,()->jdbc.queryForList("SELECT step,from_status,to_status,actor_id::text AS actor_id,note,second_person,self_approved,version,occurred_at::text AS occurred_at FROM "+S+
   "register_steps WHERE cell_id=? AND facility_id=? AND case_id=? ORDER BY version",a.cell(),a.facility(),id));
 }
 /** Drawn pre-authorisation requests, in the shape of the payer authorizations list, so every reader of pre-authorisations sees them. */
 public List<Map<String,Object>> preauthorisations(Actor a,int limit){
  a.require("m20:read");int l=Math.max(1,Math.min(limit,100));
  return store.scoped(a,()->jdbc.queryForList("SELECT id::text AS id,patient_ref::text AS patient_ref,payer_id::text AS payer_id,status,amount_minor,currency,version,fields->>'f5' AS requested_to,"+
   // The payer's limit is what the officer wrote on the tracking record of this request (newest first), never the hospital's own estimate.
   "(SELECT t.amount_minor FROM "+S+"register_cases t WHERE t.cell_id=c.cell_id AND t.facility_id=c.facility_id AND t.source_case=c.id AND t.screen='tracking' AND t.amount_minor IS NOT NULL "+
   " AND t.currency IS NOT DISTINCT FROM c.currency ORDER BY t.created_at DESC LIMIT 1) AS approved_limit,"+
   "fields->>'f1' AS payer_name FROM "+S+"register_cases c WHERE cell_id=? AND facility_id=? AND screen='preauth' ORDER BY updated_at DESC LIMIT ?",a.cell(),a.facility(),l)).stream().map(r->{
    Map<String,Object> m=new LinkedHashMap<>();
    String st=String.valueOf(r.get("status"));
    m.put("id",r.get("id"));m.put("status",switch(st){case "NEW"->"DRAFT";case "SENT"->"SUBMITTED";case "OK"->"APPROVED";case "REJECTED"->"DENIED";default->st;});
    m.put("patient_ref",r.get("patient_ref"));m.put("payer_id",r.get("payer_id"));m.put("payer_name",r.get("payer_name"));m.put("estimate_minor",r.get("amount_minor"));
    m.put("approved_minor","OK".equals(st)?r.get("approved_limit"):null);m.put("currency",r.get("currency"));m.put("requested_to",r.get("requested_to"));
    m.put("version",r.get("version"));m.put("overdue",false);m.put("source","REGISTER");return m;
   }).toList();
 }
 private static final java.util.regex.Pattern NUMBER=java.util.regex.Pattern.compile("\\b([0-9a-fA-F]{8})(?:-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})?\\b");
 /** The record that a new one follows, by screen: tracking an authorisation request, a submission and an appeal their claim. */
 private static final Map<String,String> FOLLOWS=Map.of("tracking","preauth","submissions","claims","appeals","claims");
 /**
  * The insurer paid: the money is posted to billing on the patient's bill, by the route of the Claims page, before the answer is kept. If billing does not take
  * it the answer is not kept either, so the two never say different things. "Paid in full" is the rest of the claim unless an amount is given. The command id
  * belongs to this answer, not to the attempt: pressing again after a lost answer gives the same posting back.
  */
 private void settle(Actor a,Map<String,Object> c,StepRequest r,String note,String paymentRef){
  boolean full="a0".equals(r.step());
  // An earlier page wrote the amount only in the words: money that billing would not hear of is not accepted.
  if(!full&&r.amountMinor()==null&&SameBill.paidIn(note))throw new Problem("invalid_amount");
  if(!full&&(r.amountMinor()==null||r.amountMinor()==0))return;
  a.require("m20:settle");
  UUID claimId=(UUID)c.get("source_case");
  if(claimId==null){var n=numbered(a,"claims",String.valueOf(decode(String.valueOf(c.get("fields"))).get("f0")));claimId=n==null?null:(UUID)n.get("id");}
  if(claimId==null)throw new Problem("claim_not_joined");
  Map<String,Object> claim=locked(a,claimId);
  UUID patient=(UUID)claim.get("patient_ref"),payer=(UUID)claim.get("payer_id");
  Object visit=decode(String.valueOf(claim.get("fields"))).get("f2");
  if(patient==null||payer==null||visit==null||claim.get("amount_minor")==null)throw new Problem("claim_not_joined");
  String code=String.valueOf(visit).strip(),currency=String.valueOf(claim.get("currency")).trim();
  // The same visit and insurer on the Claims page: that page settles it, so the money is never recorded in two places.
  if(!jdbc.queryForList("SELECT 1 FROM "+S+"claims WHERE cell_id=? AND facility_id=? AND patient_ref=? AND payer_id=? AND status<>'CANCELLED' AND left(encounter_ref::text,8)=left(lower(?),8) LIMIT 1",
   a.cell(),a.facility(),patient,payer,code).isEmpty())throw new Problem("claim_is_on_claims_page");
  long left=((Number)claim.get("amount_minor")).longValue()-jdbc.queryForObject("SELECT COALESCE(sum(amount_minor),0)::bigint FROM "+S+"register_settlements WHERE cell_id=? AND facility_id=? AND claim_case=?",
   Long.class,a.cell(),a.facility(),claimId);
  if(r.amountMinor()==null&&left==0)return;   // every part was paid and posted before
  if(r.amountMinor()!=null&&!currency.equals(r.currency()))throw new Problem("invalid_amount");
  long amount=r.amountMinor()!=null?r.amountMinor():left;
  if(amount<=0)throw new Problem("nothing_to_settle");
  if(amount>left)throw new Problem("paid_more_than_claimed");
  UUID id=(UUID)c.get("id");
  String ref=paymentRef!=null?paymentRef:"CLAIM "+claimId.toString().substring(0,8).toUpperCase(Locale.ROOT);
  String posting=store.settleDeskClaim(a,claimId,patient,code,payer,amount,currency,ref,
   UUID.nameUUIDFromBytes(("m20.desk|"+a.cell()+"|"+a.facility()+"|"+id+"|"+r.expectedVersion()).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
  jdbc.update("INSERT INTO "+S+"register_settlements(id,cell_id,facility_id,case_id,case_version,claim_case,amount_minor,currency,payment_ref,ledger_posting_ref,settled_by) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
   UUID.randomUUID(),a.cell(),a.facility(),id,r.expectedVersion()+1,claimId,amount,currency,ref,posting,a.id());
 }
 /** The record of that screen a typed number names (its first 8 characters, as the lists show it). Null unless exactly one matches. */
 private Map<String,Object> numbered(Actor a,String screen,String typed){
  var m=NUMBER.matcher(typed==null?"":typed);
  if(!m.find())return null;
  var l=jdbc.queryForList("SELECT id,patient_ref,payer_id FROM "+S+"register_cases WHERE cell_id=? AND facility_id=? AND screen=? AND left(id::text,8)=? LIMIT 2",
   a.cell(),a.facility(),screen,m.group(1).toLowerCase(Locale.ROOT));
  return l.size()==1?l.getFirst():null;
 }
 /** A key of its own for a record that a step makes on the next page, so a retry of the step never makes a second one. */
 private static UUID derived(UUID key,String what){return UUID.nameUUIDFromBytes((key+"|"+what).getBytes(java.nio.charset.StandardCharsets.UTF_8));}
 /**
  * "Send to payer" opens the request on Authorisation tracking, joined to it. The answer is due after the hospital's payer_chase_days, the same
  * wait after which the officer is reminded. The approved limit stays empty: only the payer's answer gives it.
  */
 private void track(Actor a,UUID key,UUID id,Map<String,Object> c){
  UUID t=UUID.randomUUID(),k=derived(key,"tracking");String start=(String)def("tracking").get("start_status");
  String due=today(a).plusDays(numberNow(a)).toString();
  jdbc.update("INSERT INTO "+S+"register_cases(id,cell_id,facility_id,screen,status,fields,patient_ref,payer_id,created_by,command_id,last_actor,source_case) VALUES(?,?,?,'tracking',?,?::jsonb,?,?,?,?,?,?)",
   t,a.cell(),a.facility(),start,encode(new TreeMap<>(Map.of("f0",id.toString().substring(0,8).toUpperCase(Locale.ROOT),"f1",due))),c.get("patient_ref"),c.get("payer_id"),a.id(),k,a.id(),id);
  event(a,k,t,"tracking","created",start,1,false);
 }
 /**
  * "Record covered" gives the cashier and the claim a cover to read, as the working screen does (InsuranceStore.createCoverage): same permission,
  * active payer, one row per patient, payer and policy. Returns why there is none otherwise; the check itself is still recorded.
  */
 private String cover(Actor a,UUID key,Map<String,Object> c){
  Map<String,Object> f=decode(String.valueOf(c.get("fields")));
  if(!a.permissions().contains("m20:coverage"))return "NO_PERMISSION";
  Object patient=c.get("patient_ref");if(patient==null)return "PATIENT_NOT_LINKED";
  Object payer=c.get("payer_id");
  if(payer==null){
   var p=jdbc.queryForList("SELECT id FROM "+S+"payers WHERE cell_id=? AND facility_id=? AND status='ACTIVE' AND lower(name)=lower(?)",a.cell(),a.facility(),String.valueOf(f.get("f1")));
   if(p.size()==1)payer=p.getFirst().get("id");
  }
  if(payer==null||jdbc.queryForList("SELECT 1 FROM "+S+"payers WHERE cell_id=? AND facility_id=? AND id=? AND status='ACTIVE' FOR UPDATE",a.cell(),a.facility(),payer).isEmpty())return "PAYER_NOT_ACTIVE";
  String policy=String.valueOf(f.get("f2")),holder=String.valueOf(f.get("f3"));
  java.time.LocalDate from,to;
  try{from=java.time.LocalDate.parse(String.valueOf(f.get("f4")));to=java.time.LocalDate.parse(String.valueOf(f.get("f5")));}
  catch(java.time.format.DateTimeParseException e){return "DATES_NOT_VALID";}
  if(to.isBefore(from)||policy.length()>80||holder.length()>80)return "DATES_NOT_VALID";
  if(!jdbc.queryForList("SELECT 1 FROM "+S+"coverages WHERE cell_id=? AND facility_id=? AND patient_ref=? AND payer_id=? AND policy_ref=? AND coverage_from=? AND coverage_to=? AND status='ACTIVE'",
   a.cell(),a.facility(),patient,payer,policy,from,to).isEmpty())return "ALREADY_RECORDED";
  UUID id=UUID.randomUUID();
  jdbc.update("INSERT INTO "+S+"coverages(id,cell_id,facility_id,patient_ref,payer_id,policy_ref,member_ref,holder_ref,coverage_from,coverage_to,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
   id,a.cell(),a.facility(),patient,payer,policy,policy,holder,from,to,a.id());
  event(a,derived(key,"coverage"),id,"coverage","created","ACTIVE",1,false);
  return "CREATED";
 }
 /**
  * The validity of a cover check (f4 to f5): two real dates, the end not before the start. Null when one is not written. The database checks the same
  * (V1302), so no cover is accepted with an end before its start.
  */
 static java.time.LocalDate[] validity(Map<String,?> f){
  Object from=f.get("f4"),to=f.get("f5");
  if(from==null||to==null)return null;
  java.time.LocalDate first,last;
  try{first=java.time.LocalDate.parse(String.valueOf(from));last=java.time.LocalDate.parse(String.valueOf(to));}
  catch(java.time.format.DateTimeParseException e){throw new Problem("invalid_dates");}
  if(last.isBefore(first))throw new Problem("invalid_dates");
  return new java.time.LocalDate[]{first,last};
 }
 /** On a claim: why a charge that another claim holds is asked for again. No drawn form has this field; the page shows it on the record. */
 private static final String AGAIN="f9";
 /**
  * A second claim for the same bill is refused, unless the person writes why. The lock lets two officers who press at the same moment wait for each other.
  * Only for a patient of the hospital: a number copied from a paper names nobody for certain.
  */
 private void notClaimedYet(Actor a,UUID patient,Map<String,String> f){
  String why=f.get(AGAIN),visit=f.getOrDefault("f2",""),insurer=f.getOrDefault("f1","");
  if(patient==null||why!=null&&why.length()>=3)return;
  jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,21))",a.facility()+"|"+patient);
  // The answer that counts is the last one. A submission made before the records were joined (V1287) names its claim only by number.
  var earlier=jdbc.query("SELECT c.fields->>'f4' AS charges,s.status AS answer,s.amount_minor AS paid,"+
    "(SELECT p.note FROM "+S+"register_steps p WHERE p.cell_id=s.cell_id AND p.facility_id=s.facility_id AND p.case_id=s.id AND p.step IN('a0','a1') ORDER BY p.version DESC LIMIT 1) AS note,"+
    "EXISTS(SELECT 1 FROM "+S+"register_cases x WHERE x.cell_id=c.cell_id AND x.facility_id=c.facility_id AND x.screen='appeals' AND "+NAMES.formatted("x")+") AS appealed "+
    "FROM "+S+"register_cases c LEFT JOIN LATERAL (SELECT y.* FROM "+S+"register_cases y WHERE y.cell_id=c.cell_id AND y.facility_id=c.facility_id AND y.screen='submissions' AND "+
    NAMES.formatted("y")+" ORDER BY y.updated_at DESC LIMIT 1) s ON true "+
    "WHERE c.cell_id=? AND c.facility_id=? AND c.screen='claims' AND c.patient_ref=? AND lower(btrim(c.fields->>'f2'))=lower(?) AND lower(btrim(c.fields->>'f1'))=lower(?)",
   (r,i)->new SameBill.Earlier(r.getString("charges"),r.getString("answer"),r.getString("note"),r.getObject("paid",Long.class),r.getBoolean("appealed")),
   a.cell(),a.facility(),patient,visit,insurer);
  if(SameBill.asksAgain(f.get("f4"),earlier))throw new Problem("bill_already_claimed");
 }
 /** The record %1$s follows claim c. */
 private static final String NAMES="(%1$s.source_case=c.id OR (%1$s.source_case IS NULL AND lower(left(btrim(%1$s.fields->>'f0'),8))=left(c.id::text,8)))";
 /**
  * Opens a record on one of the drawn registers. The register's definition in the database decides the right needed, the required fields and the first
  * status. The insurer is linked only when the typed name matches exactly one active insurer.
  */
 public Reply create(Actor a,UUID key,CreateRequest r){
  if(r==null||r.fields()==null)throw new Problem("invalid_request");
  String sc=screen(r.screen());
  Map<String,String> f=new TreeMap<>();
  for(var e:r.fields().entrySet()){
   String k=e.getKey(),v=e.getValue()==null?"":e.getValue().strip();
   if(k==null||!k.matches("f[0-9]")||v.length()>2000||v.chars().anyMatch(c->c<32&&c!='\n'&&c!='\t'))throw new Problem("invalid_field");
   if(!v.isEmpty())f.put(k,v);
  }
  if(r.amountMinor()!=null&&(r.amountMinor()<0||r.currency()==null||!r.currency().matches("[A-Z]{3}")))throw new Problem("invalid_amount");
  return command(a,key,"register.create",r,()->{
   var d=def(sc);
   permitted(a,(String)d.get("create_permission"));
   String req=String.valueOf(d.get("required"));
   for(String k:req.replaceAll("[{}]","").split(","))if(!k.isBlank()&&!f.containsKey(k.strip()))throw new Problem("field_required_"+k.strip());
   String amountField=(String)d.get("amount_field");
   if(amountField!=null&&f.containsKey(amountField)&&r.amountMinor()==null)throw new Problem("invalid_amount");
   if("eligibility".equals(sc))validity(f);
   UUID payer=null;
   // On a record that follows another, f1 is a date or a version, never the insurer.
   if(f.containsKey("f1")&&!FOLLOWS.containsKey(sc)){
    var p=jdbc.queryForList("SELECT id FROM "+S+"payers WHERE cell_id=? AND facility_id=? AND status='ACTIVE' AND lower(name)=lower(?)",a.cell(),a.facility(),f.get("f1"));
    if(p.size()==1)payer=(UUID)p.getFirst().get("id");
   }
   // The form names the record it follows by its number: join the two, so nothing is typed twice and the limit written here is the request's.
   var follows=FOLLOWS.containsKey(sc)?numbered(a,FOLLOWS.get(sc),f.get("f0")):null;
   if(follows!=null)payer=(UUID)follows.get("payer_id");
   UUID patient=r.patientRef()!=null||follows==null?r.patientRef():(UUID)follows.get("patient_ref");
   if("claims".equals(sc))notClaimedYet(a,patient,f);
   UUID id=UUID.randomUUID();String start=(String)d.get("start_status");
   jdbc.update("INSERT INTO "+S+"register_cases(id,cell_id,facility_id,screen,status,fields,patient_ref,payer_id,amount_minor,currency,created_by,command_id,last_actor,source_case) "+
    "VALUES(?,?,?,?,?,?::jsonb,?,?,?,?,?,?,?,?)",id,a.cell(),a.facility(),sc,start,encode(f),patient,payer,r.amountMinor(),r.amountMinor()==null?null:r.currency(),a.id(),key,a.id(),follows==null?null:follows.get("id"));
   event(a,key,id,sc,"created",start,1,false);
   return new Reply(201,shape(jdbc.queryForMap("SELECT "+COLS+" FROM "+S+"register_cases WHERE cell_id=? AND facility_id=? AND id=?",a.cell(),a.facility(),id)));
  });
 }
 /**
  * Moves a record to its next status. The transition table decides what is allowed, the right needed, whether a reason is needed and whether a second
  * person must act. The single-person setting in force is stamped on the step row, so the database can check the same rule.
  */
 public Reply step(Actor a,UUID key,UUID id,StepRequest r){
  java.time.LocalDate day=today(a);   // the zone may come from another service: asked before the transaction, then kept for a minute
  if(r==null||r.step()==null||!r.step().matches("a[0-9]"))throw new Problem("invalid_transition");
  String note=r.note()==null||r.note().isBlank()?null:r.note().strip();
  if(note!=null&&(note.length()>500||note.chars().anyMatch(c->c<32&&c!='\n')))throw new Problem("invalid_reason");
  if(r.outcome()!=null&&!r.outcome().matches("APPROVED|REFUSED"))throw new Problem("invalid_request");
  if(r.amountMinor()!=null&&(r.amountMinor()<0||"REFUSED".equals(r.outcome())||r.currency()==null||!r.currency().matches("[A-Z]{3}")))throw new Problem("invalid_amount");
  Map<String,Object> payload=new TreeMap<>(Map.of("id",id.toString(),"v",r.expectedVersion(),"s",r.step(),"n",note==null?"":note));
  if(r.outcome()!=null)payload.put("o",r.outcome());
  if(r.amountMinor()!=null)payload.put("m",r.amountMinor()+r.currency());
  String paymentRef=r.paymentRef()==null||r.paymentRef().isBlank()?null:r.paymentRef().strip();
  if(paymentRef!=null&&(paymentRef.length()>160||paymentRef.chars().anyMatch(ch->ch<32)))throw new Problem("invalid_payment_ref");
  if(paymentRef!=null)payload.put("p",paymentRef);
  return command(a,key,"register.step",payload,()->{
   // An answer moves the request and its tracking together. The request is always locked first, so two people answering at once wait for each other.
   var source=jdbc.queryForList("SELECT source_case FROM "+S+"register_cases WHERE cell_id=? AND facility_id=? AND id=? AND screen='tracking' AND source_case IS NOT NULL",UUID.class,a.cell(),a.facility(),id);
   Map<String,Object> request=source.isEmpty()?null:locked(a,source.getFirst());
   Map<String,Object> c=locked(a,id);
   if(((Number)c.get("version")).longValue()!=r.expectedVersion())throw new Problem("stale_version");
   String sc=(String)c.get("screen"),from=(String)c.get("status");
   var t=jdbc.queryForList("SELECT to_status,second_person,reason_required,outward,permission FROM "+S+"register_transitions WHERE screen=? AND step=? AND from_status=?",sc,r.step(),from);
   if(t.isEmpty())throw new Problem("invalid_transition");
   var tr=t.getFirst();
   String side="tracking".equals(sc)&&"a0".equals(r.step())?mayChase(a,(String)tr.get("permission")):permitted(a,(String)tr.get("permission"));
   boolean answers="tracking".equals(sc)&&"a1".equals(r.step()),decides="preauth".equals(sc)&&Set.of("a1","a2").contains(r.step());
   boolean pays="submissions".equals(sc)&&Set.of("a0","a1").contains(r.step());
   if((r.outcome()!=null&&!answers)||(r.amountMinor()!=null&&!answers&&!pays&&!(decides&&"a1".equals(r.step())))||(paymentRef!=null&&!pays))throw new Problem("invalid_request");
   boolean second=Boolean.TRUE.equals(tr.get("second_person"));
   if(Boolean.TRUE.equals(tr.get("reason_required"))&&note==null)throw new Problem("reason_required");
   // "Record covered" says the patient is covered on the hospital's day: a validity that is not two dates in order, or that does not hold today, is refused.
   if("eligibility".equals(sc)&&"a0".equals(r.step())){
    var valid=validity(decode(String.valueOf(c.get("fields"))));
    if(valid==null)throw new Problem("invalid_dates");
    if(day.isBefore(valid[0])||day.isAfter(valid[1]))throw new Problem("cover_not_valid_today");
   }
   UUID creator=(UUID)c.get("created_by"),previous=(UUID)c.get("last_actor");
   // The approval of a claim follows its own setting. Every other second-person step (the write-off of an appeal) keeps the general one.
   boolean single="claims".equals(sc)&&"a1".equals(r.step())?!claimSecondPerson(a):singlePersonNow(a);
   if(second&&!single&&(a.id().equals(creator)||a.id().equals(previous)))throw new Problem("independent_checker_required");
   String to=(String)tr.get("to_status");long v=r.expectedVersion()+1;
   if(side!=null&&(answers||decides))notOwnRequest(a,side,request!=null?request:c,single);
   if(answers)sameLimit(c,r);
   if(pays)settle(a,c,r,note,paymentRef);
   jdbc.update("UPDATE "+S+"register_cases SET status=?,version=?,last_actor=?,updated_at=clock_timestamp(),amount_minor=COALESCE(amount_minor,?),currency=COALESCE(currency,?) WHERE cell_id=? AND facility_id=? AND id=?",
    to,v,a.id(),answers&&c.get("amount_minor")==null?r.amountMinor():null,answers&&c.get("amount_minor")==null&&r.amountMinor()!=null?r.currency():null,a.cell(),a.facility(),id);
   jdbc.update("INSERT INTO "+S+"register_steps(id,cell_id,facility_id,case_id,screen,step,from_status,to_status,actor_id,case_creator,previous_actor,second_person,single_person_allowed,note,version,answered_as) "+
    "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",UUID.randomUUID(),a.cell(),a.facility(),id,sc,r.step(),from,to,a.id(),creator,previous,second,single,note,v,side);
   event(a,key,id,sc,r.step(),to,v,Boolean.TRUE.equals(tr.get("outward")));
   if("preauth".equals(sc)&&"a0".equals(r.step()))track(a,key,id,c);
   if(answers&&request!=null&&r.outcome()!=null){
    boolean yes="APPROVED".equals(r.outcome());String was=String.valueOf(request.get("status"));
    if("SENT".equals(was)){follow(a,key,request,yes?"a1":"a2",note,null,null);closeTracking(a,key,(UUID)request.get("id"),id,note,null,null);}
    // The request was answered before: the same answer is recorded, another one is refused rather than leaving two answers.
    else if(!(yes?"OK":"REJECTED").equals(was))throw new Problem("invalid_transition");
   }
   if(decides)closeTracking(a,key,id,null,note,r.amountMinor(),r.currency());
   if("eligibility".equals(sc)&&"a0".equals(r.step())){
    var done=shape(jdbc.queryForMap("SELECT "+COLS+" FROM "+S+"register_cases WHERE cell_id=? AND facility_id=? AND id=?",a.cell(),a.facility(),id));
    done.put("coverage",cover(a,key,c));return new Reply(200,done);
   }
   return new Reply(200,shape(jdbc.queryForMap("SELECT "+COLS+" FROM "+S+"register_cases WHERE cell_id=? AND facility_id=? AND id=?",a.cell(),a.facility(),id)));
  });
 }

 /** Checks the right a drawn step names. For the insurer's answer the hospital's setting decides which job; that job is returned for the step row. */
 private String permitted(Actor a,String right){
  if(ANSWER_MANAGER.equals(right))return store.requireAnswerSide(a);
  a.require(right);return null;
 }
 /** Chasing the payer records no answer: whoever asks the payer does it (V1300), and the finance manager still may. */
 private static String mayChase(Actor a,String right){
  if(!a.permissions().contains(ANSWER_MANAGER))a.require(right);
  return null;
 }
 /** An insurance officer does not record the answer to a request they wrote or sent, unless the hospital lets one person do both steps. */
 private void notOwnRequest(Actor a,String side,Map<String,Object> request,boolean single){
  if(single||!"INSURANCE_OFFICER".equals(side))return;
  boolean sent=!jdbc.queryForList("SELECT 1 FROM "+S+"register_steps WHERE cell_id=? AND facility_id=? AND case_id=? AND step='a0' AND actor_id=? LIMIT 1",a.cell(),a.facility(),request.get("id"),a.id()).isEmpty();
  if(sent||a.id().equals(request.get("created_by")))throw new Problem("independent_checker_required");
 }
 private Map<String,Object> locked(Actor a,UUID id){
  try{return jdbc.queryForMap("SELECT * FROM "+S+"register_cases WHERE cell_id=? AND facility_id=? AND id=? FOR UPDATE",a.cell(),a.facility(),id);}
  catch(EmptyResultDataAccessException e){throw new Problem("not_found");}
 }
 /** The limit is written once: an answer never replaces the one already on the record. */
 private static void sameLimit(Map<String,Object> c,StepRequest r){
  if(r.amountMinor()!=null&&c.get("amount_minor")!=null&&(((Number)c.get("amount_minor")).longValue()!=r.amountMinor()||!r.currency().equals(String.valueOf(c.get("currency")).trim())))
   throw new Problem("invalid_amount");
 }
 /** The step that an answer causes on the record joined to it: its own step row, audit and outbox, under the same right and in the same transaction. */
 private void follow(Actor a,UUID key,Map<String,Object> c,String step,String note,Long amount,String currency){
  UUID id=(UUID)c.get("id");String sc=(String)c.get("screen"),from=(String)c.get("status");long v=((Number)c.get("version")).longValue()+1;
  var t=jdbc.queryForMap("SELECT to_status,second_person,permission FROM "+S+"register_transitions WHERE screen=? AND step=? AND from_status=?",sc,step,from);
  String side=permitted(a,(String)t.get("permission"));String to=(String)t.get("to_status");boolean second=Boolean.TRUE.equals(t.get("second_person")),single=singlePersonNow(a);
  jdbc.update("UPDATE "+S+"register_cases SET status=?,version=?,last_actor=?,updated_at=clock_timestamp(),amount_minor=COALESCE(amount_minor,?),currency=COALESCE(currency,?) WHERE cell_id=? AND facility_id=? AND id=?",
   to,v,a.id(),c.get("amount_minor")==null?amount:null,c.get("amount_minor")==null&&amount!=null?currency:null,a.cell(),a.facility(),id);
  jdbc.update("INSERT INTO "+S+"register_steps(id,cell_id,facility_id,case_id,screen,step,from_status,to_status,actor_id,case_creator,previous_actor,second_person,single_person_allowed,note,version,answered_as) "+
   "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",UUID.randomUUID(),a.cell(),a.facility(),id,sc,step,from,to,a.id(),c.get("created_by"),c.get("last_actor"),second,single,note,v,side);
  event(a,derived(key,"answer|"+id),id,sc,step,to,v,false);
 }
 /** Every open tracking record of an answered request is closed with the same answer, so nobody chases a payer who has answered. */
 private void closeTracking(Actor a,UUID key,UUID request,UUID except,String note,Long amount,String currency){
  for(UUID t:jdbc.queryForList("SELECT id FROM "+S+"register_cases WHERE cell_id=? AND facility_id=? AND screen='tracking' AND status='PROGRESS' AND source_case=? ORDER BY created_at,id",UUID.class,a.cell(),a.facility(),request))
   if(!t.equals(except))follow(a,key,locked(a,t),"a1",note,amount,currency);
 }

 // ---------------------------------------------------------------- setting register_single_person_allowed (V538), two-person change
 /** choice is the value of insurer_answer_recorder: a job, or both. */
 public record SettingProposal(Boolean value,String reason,String key,Integer number,String choice){
  public SettingProposal(Boolean value,String reason,String key,Integer number){this(value,reason,key,number,null);}
 }
 /** Nobody widens their own rights: a person who would themselves record answers under the new choice, and does not now, neither proposes nor approves it. */
 private void noOwnGain(Actor a,String choice){
  if(answerSide(a.permissions(),choice)!=null&&answerSide(a.permissions(),store.answerRule(a))==null)throw new Problem("own_access_forbidden");
 }
 /** Drawing 17: the number setting of this service (payer_chase_days), registered in registers/facility-settings.d/drawn-registers-17.json. */
 static final String NUMBER_KEY="payer_chase_days";static final int NUMBER_MAX=365;
 @Value("${medicuria.insurance.register.payer-chase-days:30}") int numberSeed=30;
 /** The number in force: the newest approved change, else the deployment seed. */
 int numberNow(Actor a){
  var r=jdbc.queryForList("SELECT int_value FROM "+S+"register_setting_changes WHERE cell_id=? AND facility_id=? AND setting_key=? AND status='APPROVED' "+
   "ORDER BY decided_at DESC LIMIT 1",a.cell(),a.facility(),NUMBER_KEY);
  return r.isEmpty()?numberSeed:((Number)r.getFirst().get("int_value")).intValue();
 }
 public record SettingDecision(Boolean approve,String note){}
 /** The value in force: the newest approved change, else the deployment seed. Call inside the scoped transaction that uses it. */
 private boolean singlePersonNow(Actor a){
  var r=jdbc.queryForList("SELECT value FROM "+S+"register_setting_changes WHERE cell_id=? AND facility_id=? AND setting_key='register_single_person_allowed' AND status='APPROVED' "+
   "ORDER BY decided_at DESC LIMIT 1",a.cell(),a.facility());
  return r.isEmpty()?singlePersonAllowed:Boolean.TRUE.equals(r.getFirst().get("value"));
 }
 /** The setting "a second person approves claims" (V1300). */
 static final String CLAIM_KEY="claim_second_person_required";
 /** Whether the registration desk records a patient's insurance cover (V1303); off until a proposal another person approved says otherwise. */
 static final String DESK_KEY="reception_records_cover";
 /**
  * Must another person approve a claim? The newest approved decision, else what the hospital decided earlier for every register step, else no: a hospital
  * with one insurance officer can send its claims from the first day. The database marks an approval of one's own work (self_approved).
  */
 private boolean claimSecondPerson(Actor a){
  var r=jdbc.queryForList("SELECT setting_key,value FROM "+S+"register_setting_changes WHERE cell_id=? AND facility_id=? AND setting_key IN('"+CLAIM_KEY+"','register_single_person_allowed') AND status='APPROVED' "+
   "ORDER BY (setting_key='"+CLAIM_KEY+"') DESC,decided_at DESC LIMIT 1",a.cell(),a.facility());
  if(r.isEmpty())return false;
  boolean value=Boolean.TRUE.equals(r.getFirst().get("value"));
  return CLAIM_KEY.equals(r.getFirst().get("setting_key"))?value:!value;
 }
 /** The register settings in force, 20 change proposals (those still open first, then the newest) and whether the caller may change them. Needs m20:read. */
 public Map<String,Object> settings(Actor a){
  a.require("m20:read");
  return store.scoped(a,()->{
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("key","register_single_person_allowed");m.put("value",singlePersonNow(a));
   var all=new ArrayList<Map<String,Object>>(List.<Map<String,Object>>of(Map.of("key","register_single_person_allowed","value",singlePersonNow(a)),Map.of("key",CLAIM_KEY,"value",claimSecondPerson(a)),Map.of("key",NUMBER_KEY,"value",numberNow(a),"max",NUMBER_MAX),
    Map.of("key",ANSWER_KEY,"value",store.answerRule(a),"choices",ANSWER_CHOICES),Map.of("key",InsuranceStore.OVER_KEY,"value",store.overRule(a),"choices",InsuranceStore.OVER_CHOICES)));
   for(String step:SECOND_PERSON)all.add(Map.of("key",step,"value",!store.onePerson(a,step)));
   all.add(Map.of("key",DESK_KEY,"value",store.deskRecordsCover(a)));
   m.put("settings",all);
   // The page shows "Record the answer" only to a person who may take the step, and says who it waits for otherwise.
   m.put("mayRecordAnswer",answerSide(a.permissions(),store.answerRule(a))!=null);m.put("canEdit",a.permissions().contains("m20:configure"));
   m.put("proposals",jdbc.queryForList("SELECT id::text AS \"proposalId\",setting_key AS \"key\",value,int_value AS \"number\",text_value AS \"choice\",reason,proposed_by::text AS \"proposedBy\",proposed_at::text AS \"proposedAt\",status,"+
    "decided_by::text AS \"decidedBy\",decision_note AS \"decisionNote\" FROM "+S+"register_setting_changes WHERE cell_id=? AND facility_id=? ORDER BY (status='PROPOSED') DESC,proposed_at DESC LIMIT 20",a.cell(),a.facility()));
   return m;
  });
 }
 /** Proposes a new value for a register setting, with a reason. Needs m20:configure. Nothing changes until another person approves it. */
 public Reply proposeSetting(Actor a,UUID key,SettingProposal p){
  boolean num=p!=null&&NUMBER_KEY.equals(p.key()),answer=p!=null&&ANSWER_KEY.equals(p.key()),who=answer||p!=null&&InsuranceStore.OVER_KEY.equals(p.key());
  if(p==null||(p.key()!=null&&!num&&!who&&!CLAIM_KEY.equals(p.key())&&!DESK_KEY.equals(p.key())&&!SECOND_PERSON.contains(p.key())&&!"register_single_person_allowed".equals(p.key())))throw new Problem("invalid_request");
  if(who?p.choice()==null||!(answer?ANSWER_CHOICES:InsuranceStore.OVER_CHOICES).contains(p.choice()):num?(p.number()==null||p.number()<1||p.number()>NUMBER_MAX):p.value()==null)throw new Problem("invalid_request");
  String why=p.reason()==null?"":p.reason().strip();
  if(why.length()<3||why.length()>500)throw new Problem("reason_required");
  return command(a,key,"register.setting.propose",p,()->{
   a.require("m20:configure");
   if(answer)noOwnGain(a,p.choice());
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO "+S+"register_setting_changes(id,cell_id,facility_id,setting_key,value,int_value,text_value,reason,proposed_by,command_id) VALUES(?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),who?p.key():num?NUMBER_KEY:CLAIM_KEY.equals(p.key())||DESK_KEY.equals(p.key())||SECOND_PERSON.contains(p.key())?p.key():"register_single_person_allowed",num||who?null:p.value(),num?p.number():null,who?p.choice():null,why,a.id(),key);
   event(a,key,id,"settings","proposed","PROPOSED",1,false);
   return new Reply(201,Map.of("proposalId",id.toString(),"status","PROPOSED"));
  });
 }
 /**
  * Approves or rejects a proposed setting. Needs m20:configure and never the person who proposed it; a rejection needs a reason. An approved change is
  * the value in force from then on.
  */
 public Reply decideSetting(Actor a,UUID key,UUID proposal,SettingDecision d){
  if(d==null||d.approve()==null)throw new Problem("invalid_request");
  String note=d.note()==null||d.note().isBlank()?null:d.note().strip();
  if(!d.approve()&&(note==null||note.length()<3))throw new Problem("reason_required");
  if(note!=null&&note.length()>500)throw new Problem("reason_required");
  return command(a,key,"register.setting.decide",Map.of("p",proposal.toString(),"a",d.approve(),"n",note==null?"":note),()->{
   a.require("m20:configure");
   var r=jdbc.queryForList("SELECT proposed_by,status,setting_key,text_value FROM "+S+"register_setting_changes WHERE cell_id=? AND facility_id=? AND id=? FOR UPDATE",a.cell(),a.facility(),proposal);
   if(r.isEmpty())throw new Problem("not_found");
   if(!"PROPOSED".equals(r.getFirst().get("status")))throw new Problem("invalid_transition");
   if(a.id().equals(r.getFirst().get("proposed_by")))throw new Problem("independent_checker_required");
   if(d.approve()&&ANSWER_KEY.equals(r.getFirst().get("setting_key")))noOwnGain(a,(String)r.getFirst().get("text_value"));
   String to=d.approve()?"APPROVED":"REJECTED";
   jdbc.update("UPDATE "+S+"register_setting_changes SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=? WHERE cell_id=? AND facility_id=? AND id=?",
    to,a.id(),note,a.cell(),a.facility(),proposal);
   event(a,key,proposal,"settings",d.approve()?"approved":"rejected",to,2,false);
   return new Reply(200,Map.of("proposalId",proposal.toString(),"status",to));
  });
 }

 // ---------------------------------------------------------------- payer_chase_days reminders (drawing 17, V540), handed to M37 by RegisterReminderRelay
 /** Records one reminder for each case version that has waited longer than the setting in force, with its audit and outbox rows, in one transaction. */
 int raiseReminders(Actor a){
  return store.scoped(a,()->{
   int limit=numberNow(a);
   var due=jdbc.queryForList("SELECT c.id,c.screen,c.version FROM "+S+"register_cases c WHERE c.cell_id=? AND c.facility_id=? AND c.screen IN('preauth','submissions','appeals') AND c.status='SENT' "+
    "AND c.updated_at<clock_timestamp()-make_interval(days=>?) AND NOT EXISTS(SELECT 1 FROM "+S+"register_reminders r WHERE r.cell_id=c.cell_id "+
    "AND r.facility_id=c.facility_id AND r.case_id=c.id AND r.case_version=c.version) ORDER BY c.updated_at,c.id LIMIT 200 FOR UPDATE OF c SKIP LOCKED",
    a.cell(),a.facility(),limit);
   for(var c:due){
    UUID id=UUID.randomUUID(),caseId=(UUID)c.get("id");long v=((Number)c.get("version")).longValue();
    jdbc.update("INSERT INTO "+S+"register_reminders(id,cell_id,facility_id,case_id,case_version,setting_key,limit_value) VALUES(?,?,?,?,?,?,?)",
     id,a.cell(),a.facility(),caseId,v,NUMBER_KEY,limit);
    event(a,id,caseId,(String)c.get("screen"),"reminder_due","PENDING",v,false);
   }
   return due.size();
  });
 }
}
