package org.medicuria.programmes;

import static org.medicuria.programmes.Db.m;
import static org.medicuria.programmes.Domain.*;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.programmes.Db.Reply;

/**
 * Malaria care pages over the owner modules. A care link keeps only the reference of the triage (M03), diagnosis (M05), laboratory (M11), medication
 * (M08, M09, M13), admission (M04), referral (M16) or obstetric (M17) record; the owner module keeps the record and the clinical decision. Outcomes,
 * prevention deliveries and approved code lists are the only programme records here, and each decision needs a second person. Nothing clinical is
 * shipped: no screening rule, test list, product, dose or indicator exists until the hospital's authorised people approve it (gate G2 stays open).
 */
@Service
public class Care {
 static final String S="medicuria_programmes.",PRODUCT_DATASET="programme.intervention.recorded.v1";
 private final Db db;private final Exchange exchange;private final Surveillance sur;private final OwnerRecords owners;private final FacilityZones zones;
 /** Direct construction (tests): the deployment zone is MEDICURIA_PROGRAMMES_FACILITY_ZONE when set, as in {@link Registers}. */
 public Care(Db db,Exchange exchange,Surveillance sur,OwnerRecords owners){this(db,exchange,sur,owners,System.getenv().getOrDefault("MEDICURIA_PROGRAMMES_FACILITY_ZONE",""));}
 @org.springframework.beans.factory.annotation.Autowired
 public Care(Db db,Exchange exchange,Surveillance sur,OwnerRecords owners,@org.springframework.beans.factory.annotation.Value("${medicuria.programmes.facility-zone:}") String facilityZone){
  this.db=db;this.exchange=exchange;this.sur=sur;this.owners=owners;this.zones=FacilityZones.programmes(facilityZone);}

 private static long version(Map<String,Object> r){return ((Number)r.get("version")).longValue();}
 private static void at(Map<String,Object> row,Long expected){if(expected==null||version(row)!=expected)throw new Violation("stale_version");}
 private static String[] array(Collection<String> v){return v.toArray(String[]::new);}
 private static String optional(String v,String field){return v==null||v.isBlank()?null:code(v,field);}

 // ================================================================== approved code lists (shared by MAL, UHC and FIN pages)
 public record CodeListRequest(String programme,String purpose,List<String> codes,String approvalRef,String reason){}
 public record CodeListDecision(Long expectedVersion,Boolean approve,String reason){}
 static final Map<String,Set<String>> PURPOSES=Map.of("MAL",Set.of("TEST","PRODUCT","COMMODITY","TEST_SYSTEM","ORGANISM_MAP","POSITIVE_RESULT","VACCINE"),"UHC",Set.of(),"FIN",Set.of("SHA_CROSSWALK"));
 /** Lists whose entries are tuples: the first part is the local code, which maps once. TEST_SYSTEM is test|system|version, the others local|target. */
 static final Map<String,Integer> TUPLES=Map.of("SHA_CROSSWALK",2,"ORGANISM_MAP",2,"TEST_SYSTEM",3);
 /** The right that a programme needs for reading, changing or approving. */
 private static String perm(String programme,String kind){
  return switch(programme){
   case "MAL"->kind.equals("read")?Perm.SURVEILLANCE_READ:kind.equals("command")?Perm.SURVEILLANCE_COMMAND:Perm.SURVEILLANCE_APPROVE;
   case "UHC"->kind.equals("read")?Perm.COVERAGE_READ:kind.equals("command")?Perm.COVERAGE_COMMAND:Perm.COVERAGE_APPROVE;
   default->kind.equals("read")?Perm.FINANCE_READ:kind.equals("command")?Perm.FINANCE_COMMAND:Perm.FINANCE_APPROVE;
  };
 }
 public Map<String,Object> codeLists(Actor a,String programme){
  oneOf(programme,"programme","MAL","UHC","FIN");a.require(perm(programme,"read"));
  return db.scoped(a,()->m("items",db.rows("SELECT * FROM "+S+"code_lists WHERE programme=? ORDER BY purpose,revision DESC LIMIT 200",programme)));
 }
 /** Proposes a new revision of an approved code list. In a mapping list a local code may appear once only. It is not used before it is approved. */
 public Reply proposeCodeList(Actor a,UUID cmd,CodeListRequest q){
  oneOf(q.programme(),"programme","MAL","UHC","FIN");a.require(perm(q.programme(),"command"));
  if(q.purpose()==null||!PURPOSES.get(q.programme()).contains(q.purpose()))throw new Violation("invalid_field",List.of("purpose"));
  code(q.approvalRef(),"approvalRef");String why=reason(q.reason());
  if(q.codes()==null||q.codes().isEmpty()||q.codes().size()>500)throw new Violation("invalid_field",List.of("codes"));
  var codes=new ArrayList<String>();
  for(String c:new LinkedHashSet<>(q.codes())){
   Integer arity=TUPLES.get(q.purpose());
   if(arity!=null){
    // local|target (for example an SHA 2011 function, or an organism), or test|system|version; one local code maps once.
    String[] part=c==null?new String[0]:c.split("\\|",-1);
    if(part.length!=arity)throw new Violation("invalid_field",List.of("codes"));
    var tuple=new ArrayList<String>();for(String x:part)tuple.add(code(x.strip(),"codes"));
    if(codes.stream().anyMatch(x->x.startsWith(tuple.getFirst()+"|")))throw new Violation("ambiguous_code",List.of(tuple.getFirst()));
    codes.add(String.join("|",tuple));
   }else codes.add(code(c==null?null:c.strip(),"codes"));
  }
  return db.command(a,cmd,"CODE_LIST",q,()->{
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,52))::text",a.facility()+"|"+q.programme()+"|"+q.purpose());
   int rev=db.jdbc.queryForObject("SELECT coalesce(max(revision),0)+1 FROM "+S+"code_lists WHERE programme=? AND purpose=?",Integer.class,q.programme(),q.purpose());
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"code_lists(id,cell_id,facility_id,programme,purpose,revision,status,codes,approval_ref,created_by,reason) VALUES(?,?,?,?,?,?,'DRAFT',?,?,?,?)",
    id,a.cell(),a.facility(),q.programme(),q.purpose(),rev,array(codes),q.approvalRef(),a.id(),why);
   db.audit(a,cmd,"CODE_LIST",id,"DRAFTED",null,"DRAFT",1,m("programme",q.programme(),"purpose",q.purpose(),"revision",rev,"codes",codes.size()));
   return new Reply(201,db.one("SELECT * FROM "+S+"code_lists WHERE id=?",id));
  });
 }
 /** A second person activates the list; the list in force retires in the same transaction. */
 public Reply decideCodeList(Actor a,UUID cmd,UUID id,CodeListDecision d){
  String why=reason(d.reason());boolean yes=need(d.approve(),"approve");
  return db.command(a,cmd,"CODE_LIST_DECISION|"+id,d,()->{
   var r=db.one("SELECT * FROM "+S+"code_lists WHERE id=? FOR UPDATE",id);
   a.require(perm((String)r.get("programme"),"approve"));
   at(r,d.expectedVersion());
   if(!"DRAFT".equals(r.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(r.get("createdBy")))throw new Violation("second_person_required");
   if(yes)for(var old:db.rows("SELECT id,version FROM "+S+"code_lists WHERE programme=? AND purpose=? AND status='ACTIVE' FOR UPDATE",r.get("programme"),r.get("purpose"))){
    db.jdbc.update("UPDATE "+S+"code_lists SET status='RETIRED',version=version+1 WHERE id=?",old.get("id"));
    db.audit(a,cmd,"CODE_LIST",(UUID)old.get("id"),"RETIRED","ACTIVE","RETIRED",version(old)+1,m("by",id.toString()));
   }
   db.jdbc.update("UPDATE "+S+"code_lists SET status=?,approved_by=?,decided_at=clock_timestamp(),version=version+1 WHERE id=?",yes?"ACTIVE":"REJECTED",a.id(),id);
   db.audit(a,cmd,"CODE_LIST",id,yes?"ACTIVATED":"REJECTED","DRAFT",yes?"ACTIVE":"REJECTED",version(r)+1,m("reason",why));
   return new Reply(200,db.one("SELECT * FROM "+S+"code_lists WHERE id=?",id));
  });
 }
 /** The list in force, or a refusal: an unapproved code is never accepted and never guessed. Call inside a scoped transaction. */
 @SuppressWarnings("unchecked")
 Map<String,Object> approved(String programme,String purpose,String value,String field){
  var l=db.rows("SELECT * FROM "+S+"code_lists WHERE programme=? AND purpose=? AND status='ACTIVE'",programme,purpose);
  if(l.isEmpty())throw new Violation("code_list_not_approved",List.of(purpose));
  if(value!=null&&!((List<String>)l.getFirst().get("codes")).contains(value))throw new Violation("code_not_approved",List.of(field));
  return l.getFirst();
 }

 // ================================================================== MAL-F-P02, P03, P07, P08, P10: care links (references only)
 static final Map<String,Set<String>> PAGE_KINDS=Map.of(
  "MAL-F-P02",Set.of("TRIAGE","DIAGNOSIS"),"MAL-F-P03",Set.of("LAB_ORDER"),"MAL-F-P07",Set.of("PRESCRIPTION","ADMINISTRATION","DISPENSE"),
  "MAL-F-P08",Set.of("ADMISSION","DISCHARGE","REFERRAL"),"MAL-F-P10",Set.of("ANC_EPISODE"));
 static final Map<String,String> OWNER=Map.ofEntries(Map.entry("TRIAGE","M03"),Map.entry("DIAGNOSIS","M05"),Map.entry("LAB_ORDER","M11"),Map.entry("LAB_RESULT","M11"),
  Map.entry("PRESCRIPTION","M08"),Map.entry("ADMINISTRATION","M09"),Map.entry("DISPENSE","M13"),Map.entry("ADMISSION","M04"),Map.entry("DISCHARGE","M04"),
  Map.entry("REFERRAL","M16"),Map.entry("ANC_EPISODE","M17"));
 public record CareLinkRequest(String pageId,UUID caseId,UUID patientRef,String kind,String targetRef,Integer targetVersion,String testCode,String reason){}
 public record Withdraw(Long expectedVersion,String reason){}
 /** The records of other modules linked to a surveillance case or patient, at most 200. */
 public Map<String,Object> links(Actor a,UUID caseId,UUID patient,String pageId){
  a.require(Perm.SURVEILLANCE_READ);
  if(pageId!=null&&!PAGE_KINDS.containsKey(pageId)&&!"MAL-F-P04".equals(pageId))throw new Violation("invalid_field",List.of("page"));
  return db.scoped(a,()->m("items",db.rows("SELECT * FROM "+S+"care_links WHERE (?::uuid IS NULL OR case_id=?) AND (?::uuid IS NULL OR patient_ref=?) AND (?::text IS NULL OR page_id=?) "+
   "ORDER BY created_at DESC LIMIT 200",caseId,caseId,patient,patient,pageId,pageId)));
 }
 /** The case must be a malaria case of an approved condition, and the patient of the link is the patient of the case. */
 @SuppressWarnings("unchecked")
 private Map<String,Object> malariaCase(UUID caseId,UUID patient){
  var k=db.one("SELECT c.*,d.programmes FROM "+S+"sur_cases c LEFT JOIN "+S+"sur_conditions d ON d.code=c.condition_code AND d.status='ACTIVE' WHERE c.id=? FOR UPDATE OF c",caseId);
  if(k.get("programmes")==null||!((List<String>)k.get("programmes")).contains("MAL"))throw new Violation("condition_not_approved",List.of(String.valueOf(k.get("conditionCode"))));
  if(patient!=null&&k.get("patientRef")!=null&&!patient.equals(k.get("patientRef")))throw new Violation("patient_mismatch");
  return k;
 }
 /**
  * Links a malaria record to an order, result or other record of its owner module. The owner confirms the record first; if it cannot answer, the
  * link is refused.
  */
 public Reply link(Actor a,UUID cmd,CareLinkRequest q){
  a.require(Perm.SURVEILLANCE_COMMAND);
  if(q.pageId()==null||!PAGE_KINDS.containsKey(q.pageId())||!PAGE_KINDS.get(q.pageId()).contains(q.kind()))throw new Violation("invalid_field",List.of("kind"));
  need(q.patientRef(),"patientRef");code(q.targetRef(),"targetRef");String why=reason(q.reason());
  if(q.targetVersion()!=null&&q.targetVersion()<1)throw new Violation("invalid_field",List.of("targetVersion"));
  boolean lab="LAB_ORDER".equals(q.kind());
  String test=lab?code(q.testCode(),"testCode"):null;
  if(!lab&&q.testCode()!=null)throw new Violation("invalid_field",List.of("testCode"));
  // The owner confirms the record before anything is written; an owner that cannot answer refuses the link.
  OwnerRecords.require(owners,a,q.kind(),q.targetRef(),q.patientRef());
  return db.command(a,cmd,"CARE_LINK",q,()->{
   if(q.caseId()!=null)malariaCase(q.caseId(),q.patientRef());
   if(lab)approved("MAL","TEST",test,"testCode");
   var same=db.rows("SELECT * FROM "+S+"care_links WHERE kind=? AND target_ref=? AND coalesce(target_version,0)=? AND case_id IS NOT DISTINCT FROM ? AND status='ACTIVE'",
    q.kind(),q.targetRef(),q.targetVersion()==null?0:q.targetVersion(),q.caseId());
   if(!same.isEmpty())throw new Violation("already_linked");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"care_links(id,cell_id,facility_id,page_id,case_id,patient_ref,kind,target_module,target_ref,target_version,test_code,status,reason,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,'ACTIVE',?,?)",
    id,a.cell(),a.facility(),q.pageId(),q.caseId(),q.patientRef(),q.kind(),OWNER.get(q.kind()),q.targetRef(),q.targetVersion(),test,why,a.id());
   db.audit(a,cmd,"CARE_LINK",id,"LINKED",null,"ACTIVE",1,m("page",q.pageId(),"kind",q.kind(),"module",OWNER.get(q.kind())));
   return new Reply(201,db.one("SELECT * FROM "+S+"care_links WHERE id=?",id));
  });
 }
 /** A wrong link is withdrawn with a reason; it is kept. A laboratory evidence link is corrected by its owner's corrected result, not here. */
 public Reply withdraw(Actor a,UUID cmd,UUID id,Withdraw q){
  a.require(Perm.SURVEILLANCE_COMMAND);String why=reason(q.reason());
  return db.command(a,cmd,"CARE_LINK_WITHDRAW|"+id,q,()->{
   var r=db.one("SELECT * FROM "+S+"care_links WHERE id=? FOR UPDATE",id);
   at(r,q.expectedVersion());
   if(!"ACTIVE".equals(r.get("status"))||"LAB_RESULT".equals(r.get("kind")))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE "+S+"care_links SET status='WITHDRAWN',withdrawn_by=?,withdraw_reason=?,withdrawn_at=clock_timestamp(),version=version+1 WHERE id=?",a.id(),why,id);
   db.audit(a,cmd,"CARE_LINK",id,"WITHDRAWN","ACTIVE","WITHDRAWN",version(r)+1,m("reason",why));
   return new Reply(200,db.one("SELECT * FROM "+S+"care_links WHERE id=?",id));
  });
 }

 // ================================================================== MAL-F-P04: verified laboratory evidence from the M11 relay
 /**
  * Posted by the M11 relay when a result of an approved malaria test is verified or corrected in M11 (M11-S07, M11-S09). Test, method, specimen and
  * organism travel together (audit finding A01); the minimum diagnostic dataset leaves through the exchange outbox in the same transaction, and a
  * correction supersedes the earlier event. The browser cannot call this: verification happens in M11.
  */
 public record LabEvidence(String resultRef,Integer resultVersion,String orderRef,UUID patientRef,UUID caseId,String testCode,String testSystem,String testVersion,
  String method,String specimen,String organism,String interpretation,String status,Instant observedAt,Boolean synthetic){}
 /**
  * Takes a laboratory result from the relay as evidence. Test, code system and organism must be on the approved lists. A newer version replaces an
  * older one, never the other way round.
  */
 public Reply labEvidence(Actor a,UUID cmd,LabEvidence q){
  a.require(Perm.OUTBOX_COMMAND);
  code(q.resultRef(),"resultRef");code(q.orderRef(),"orderRef");need(q.patientRef(),"patientRef");code(q.testCode(),"testCode");code(q.testSystem(),"testSystem");code(q.testVersion(),"testVersion");
  code(q.method(),"method");code(q.specimen(),"specimen");code(q.organism(),"organism");code(q.interpretation(),"interpretation");oneOf(q.status(),"status","final","corrected");
  if(q.resultVersion()==null||q.resultVersion()<1)throw new Violation("invalid_field",List.of("resultVersion"));
  need(q.observedAt(),"observedAt");need(q.synthetic(),"synthetic");
  return db.command(a,cmd,"LAB_EVIDENCE",q,()->{
   approved("MAL","TEST",q.testCode(),"testCode");
   // The test's code system and version, and the organism, must be the approved mapping the relay used: nothing invented travels on.
   approved("MAL","TEST_SYSTEM",q.testCode()+"|"+q.testSystem()+"|"+q.testVersion(),"testSystem");
   @SuppressWarnings("unchecked") var organisms=(List<String>)approved("MAL","ORGANISM_MAP",null,"organism").get("codes");
   if(organisms.stream().noneMatch(x->x.endsWith("|"+q.organism())))throw new Violation("code_not_approved",List.of("organism"));
   if(q.caseId()!=null)malariaCase(q.caseId(),q.patientRef());
   var same=db.rows("SELECT * FROM "+S+"care_links WHERE kind='LAB_RESULT' AND target_ref=? AND target_version=?",q.resultRef(),q.resultVersion());
   if(!same.isEmpty()){
    if(!"ACTIVE".equals(same.getFirst().get("status")))throw new Violation("newer_version_exists");
    return new Reply(200,same.getFirst());
   }
   var earlier=db.rows("SELECT * FROM "+S+"care_links WHERE kind='LAB_RESULT' AND target_ref=? AND status='ACTIVE' ORDER BY target_version DESC LIMIT 1 FOR UPDATE",q.resultRef());
   boolean correction="corrected".equals(q.status());
   if(correction&&earlier.isEmpty())throw new Violation("invalid_transition");
   if(!earlier.isEmpty()&&((Number)earlier.getFirst().get("targetVersion")).intValue()>=q.resultVersion())throw new Violation("newer_version_exists");
   UUID previous=earlier.isEmpty()?null:(UUID)earlier.getFirst().get("eventId"),event=UUID.randomUUID(),id=UUID.randomUUID();
   Map<String,Object> p=new TreeMap<>();
   p.put("result_ref",q.resultRef());p.put("result_version",q.resultVersion());p.put("order_ref",q.orderRef());p.put("facility_ref",a.facility().toString());
   p.put("test_code",q.testCode());p.put("test_system",q.testSystem());p.put("test_version",q.testVersion());p.put("method",q.method());p.put("specimen",q.specimen());
   p.put("organism",q.organism());p.put("interpretation",q.interpretation());p.put("status",q.status());p.put("observed_at",q.observedAt().toString());
   if(previous!=null)p.put("supersedes",previous.toString());
   String dataset=correction?"clinical.diagnostic.corrected.v1":"clinical.diagnostic.verified.v1";
   exchange.enqueue(a,cmd,new Exchange.Event(event,dataset,"1.0.0","M11",q.resultRef(),"lab_result",q.resultRef(),q.resultVersion(),previous,previous==null?"upsert":"correct",
    q.observedAt(),db.clock.instant(),id,null,q.synthetic(),q.patientRef(),null,null,p));
   if(!earlier.isEmpty()){
    var e=earlier.getFirst();
    db.jdbc.update("UPDATE "+S+"care_links SET status='WITHDRAWN',withdrawn_by=?,withdraw_reason='Superseded by a newer result version',withdrawn_at=clock_timestamp(),version=version+1 WHERE id=?",a.id(),e.get("id"));
    db.audit(a,cmd,"CARE_LINK",(UUID)e.get("id"),"SUPERSEDED","ACTIVE","WITHDRAWN",version(e)+1,m("by",id.toString()));
   }
   db.jdbc.update("INSERT INTO "+S+"care_links(id,cell_id,facility_id,page_id,case_id,patient_ref,kind,target_module,target_ref,target_version,test_code,event_id,status,reason,created_by) "+
    "VALUES(?,?,?,'MAL-F-P04',?,?,'LAB_RESULT','M11',?,?,?,?,'ACTIVE',?,?)",id,a.cell(),a.facility(),q.caseId(),q.patientRef(),q.resultRef(),q.resultVersion(),q.testCode(),event,
    correction?"Corrected result from M11":"Verified result from M11",a.id());
   db.audit(a,cmd,"CARE_LINK",id,"EVIDENCE",null,"ACTIVE",1,m("event",event.toString(),"dataset",dataset));
   return new Reply(201,db.one("SELECT * FROM "+S+"care_links WHERE id=?",id));
  });
 }

 // ================================================================== MAL-F-P09: outcome and reviewed attribution
 public record OutcomeRequest(String outcome,String attribution,LocalDate outcomeDate,String sourceRef,String reason){}
 public record OutcomeReview(Long expectedVersion,Boolean approve,String reason){}
 /** Every recorded outcome of the facility, newest first, with the case reference and patient of its case (the drawn outcome registers). */
 public Map<String,Object> allOutcomes(Actor a,String status){
  a.require(Perm.SURVEILLANCE_READ);
  if(status!=null)oneOf(status,"status","PROPOSED","REVIEWED","REJECTED","SUPERSEDED");
  return db.scoped(a,()->m("items",db.rows("SELECT o.*,c.episode_ref,c.patient_ref,c.condition_code FROM "+S+"episode_outcomes o JOIN "+S+"sur_cases c ON c.id=o.case_id "+
   "WHERE (?::text IS NULL OR o.status=?) ORDER BY o.created_at DESC LIMIT 200",status,status)));
 }
 /** The outcomes recorded for a case. Only a reviewed one is the current one; without it the outcome is UNKNOWN. */
 public Map<String,Object> outcomes(Actor a,UUID caseId){
  a.require(Perm.SURVEILLANCE_READ);
  return db.scoped(a,()->{
   var l=db.rows("SELECT * FROM "+S+"episode_outcomes WHERE case_id=? ORDER BY revision DESC",caseId);
   var current=l.stream().filter(x->"REVIEWED".equals(x.get("status"))).findFirst();
   return m("items",l,"current",current.isPresent()?current.get():m("outcome","UNKNOWN","attribution","UNKNOWN","status","NONE"));
  });
 }
 /** Proposes how an episode ended; another person reviews it. A known outcome needs its date and its source record. */
 public Reply proposeOutcome(Actor a,UUID cmd,UUID caseId,OutcomeRequest q){
  a.require(Perm.SURVEILLANCE_COMMAND);
  oneOf(q.outcome(),"outcome","UNKNOWN","RECOVERED","DIED","TRANSFERRED_OUT","LOST_TO_FOLLOW_UP","ON_TREATMENT");
  oneOf(q.attribution(),"attribution","UNKNOWN","ATTRIBUTED","NOT_ATTRIBUTED");
  // Unknown stays unknown: a known outcome needs its date and the source record in the owner module (discharge M04-S07 or problem list M05-S03).
  if(!"UNKNOWN".equals(q.outcome())&&(q.outcomeDate()==null||q.sourceRef()==null))throw new Violation("invalid_field",List.of(q.outcomeDate()==null?"outcomeDate":"sourceRef"));
  String source=optional(q.sourceRef(),"sourceRef");String why=reason(q.reason());
  // Both ends of the check are days at the hospital; the zone is read before the transaction.
  ZoneId zone=zones.readOrUtc(a.cell(),a.facility());
  return db.command(a,cmd,"OUTCOME|"+caseId,q,()->{
   var k=malariaCase(caseId,null);
   if(q.outcomeDate()!=null&&(q.outcomeDate().isAfter(LocalDate.ofInstant(db.clock.instant(),zone))
    ||q.outcomeDate().isBefore(LocalDate.ofInstant(Instant.parse((String)k.get("firstObservedAt")),zone))))throw new Violation("invalid_field",List.of("outcomeDate"));
   if(!db.rows("SELECT id FROM "+S+"episode_outcomes WHERE case_id=? AND status='PROPOSED'",caseId).isEmpty())throw new Violation("draft_exists");
   int rev=db.jdbc.queryForObject("SELECT coalesce(max(revision),0)+1 FROM "+S+"episode_outcomes WHERE case_id=?",Integer.class,caseId);
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"episode_outcomes(id,cell_id,facility_id,case_id,revision,outcome,attribution,outcome_date,source_ref,status,reason,created_by) VALUES(?,?,?,?,?,?,?,?,?,'PROPOSED',?,?)",
    id,a.cell(),a.facility(),caseId,rev,q.outcome(),q.attribution(),q.outcomeDate(),source,why,a.id());
   db.audit(a,cmd,"EPISODE_OUTCOME",id,"PROPOSED",null,"PROPOSED",1,m("case",caseId.toString(),"revision",rev));
   return new Reply(201,db.one("SELECT * FROM "+S+"episode_outcomes WHERE id=?",id));
  });
 }
 /** A second person reviews. The reviewed revision supersedes the one before; a changed attribution of a notified case is notified as a correction. */
 public Reply reviewOutcome(Actor a,UUID cmd,UUID id,OutcomeReview q){
  a.require(Perm.SURVEILLANCE_APPROVE);
  boolean yes=need(q.approve(),"approve");String why=reason(q.reason());
  return db.command(a,cmd,"OUTCOME_REVIEW|"+id,q,()->{
   var o=db.one("SELECT * FROM "+S+"episode_outcomes WHERE id=? FOR UPDATE",id);
   at(o,q.expectedVersion());
   if(!"PROPOSED".equals(o.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(o.get("createdBy")))throw new Violation("second_person_required");
   UUID caseId=(UUID)o.get("caseId");UUID event=null;
   if(yes){
    var before=db.rows("SELECT * FROM "+S+"episode_outcomes WHERE case_id=? AND status='REVIEWED' FOR UPDATE",caseId);
    String previous=before.isEmpty()?"UNKNOWN":(String)before.getFirst().get("attribution");
    for(var b:before){
     db.jdbc.update("UPDATE "+S+"episode_outcomes SET status='SUPERSEDED',version=version+1 WHERE id=?",b.get("id"));
     db.audit(a,cmd,"EPISODE_OUTCOME",(UUID)b.get("id"),"SUPERSEDED","REVIEWED","SUPERSEDED",version(b)+1,m("by",id.toString()));
    }
    if(!previous.equals(o.get("attribution")))event=sur.notifyAttribution(a,cmd,caseId,previous.toLowerCase(Locale.ROOT),((String)o.get("attribution")).toLowerCase(Locale.ROOT),why);
   }
   db.jdbc.update("UPDATE "+S+"episode_outcomes SET status=?,reviewed_by=?,review_reason=?,reviewed_at=clock_timestamp(),event_id=?,version=version+1 WHERE id=?",yes?"REVIEWED":"REJECTED",a.id(),why,event,id);
   db.audit(a,cmd,"EPISODE_OUTCOME",id,yes?"REVIEWED":"REJECTED","PROPOSED",yes?"REVIEWED":"REJECTED",version(o)+1,m("event",event==null?null:event.toString()));
   return new Reply(200,db.one("SELECT * FROM "+S+"episode_outcomes WHERE id=?",id));
  });
 }

 // ================================================================== MAL-F-P10 and P12: prevention and campaign deliveries
 public record InterventionRequest(String kind,UUID patientRef,String obstetricEpisodeRef,String campaignRound,String productCode,String quantity,String unit,
  String deliveryStatus,String notDeliveredReason,Instant deliveredAt,String policyVersion,Boolean synthetic,String reason){}
 /** Antenatal, campaign and vaccination interventions, at most 200. */
 public Map<String,Object> interventions(Actor a,String kind,UUID patient){
  a.require(Perm.SURVEILLANCE_READ);
  if(kind!=null)oneOf(kind,"kind","ANTENATAL","CAMPAIGN","VACCINATION");
  return db.scoped(a,()->m("items",db.rows("SELECT * FROM "+S+"interventions WHERE (?::text IS NULL OR kind=?) AND (?::uuid IS NULL OR patient_ref=?) ORDER BY delivered_at DESC LIMIT 200",kind,kind,patient,patient)));
 }
 /**
  * The product must be on the approved PRODUCT list; the amount and unit are what was given, never a dose rule. A pregnancy delivery names the M17
  * obstetric episode, a campaign delivery its round. The minimum intervention dataset leaves through the outbox in the same transaction.
  */
 public Reply recordIntervention(Actor a,UUID cmd,InterventionRequest q){
  a.require(Perm.SURVEILLANCE_COMMAND);
  oneOf(q.kind(),"kind","ANTENATAL","CAMPAIGN","VACCINATION");oneOf(q.deliveryStatus(),"deliveryStatus","DELIVERED","NOT_DELIVERED");
  code(q.productCode(),"productCode");code(q.unit(),"unit");code(q.policyVersion(),"policyVersion");need(q.deliveredAt(),"deliveredAt");need(q.synthetic(),"synthetic");
  if(q.quantity()==null||!q.quantity().matches("[0-9]{1,9}(\\.[0-9]{1,3})?"))throw new Violation("invalid_field",List.of("quantity"));
  boolean anc="ANTENATAL".equals(q.kind()),vac="VACCINATION".equals(q.kind());
  if(anc){need(q.patientRef(),"patientRef");code(q.obstetricEpisodeRef(),"obstetricEpisodeRef");}else if(vac)need(q.patientRef(),"patientRef");else code(q.campaignRound(),"campaignRound");
  String missed="NOT_DELIVERED".equals(q.deliveryStatus())?code(q.notDeliveredReason(),"notDeliveredReason"):null;
  String why=reason(q.reason());
  if(anc)OwnerRecords.require(owners,a,"ANC_EPISODE",q.obstetricEpisodeRef(),q.patientRef());
  return db.command(a,cmd,"INTERVENTION",q,()->{
   if(q.deliveredAt().isAfter(db.clock.instant().plusSeconds(300)))throw new Violation("invalid_field",List.of("deliveredAt"));
   // A vaccine comes from the hospital's approved VACCINE list (reference data, two-person approved); other deliveries from the PRODUCT list.
   var list=approved("MAL",vac?"VACCINE":"PRODUCT",q.productCode(),"productCode");
   UUID id=UUID.randomUUID(),event=UUID.randomUUID();
   Map<String,Object> p=new TreeMap<>();
   p.put("intervention_ref",id.toString());p.put("programme","MAL");p.put("campaign_round",anc?"antenatal":vac?"vaccination":q.campaignRound());p.put("product_code",q.productCode());
   p.put("quantity",q.quantity());p.put("unit",q.unit());p.put("delivery_status",q.deliveryStatus().toLowerCase(Locale.ROOT));p.put("delivered_at",q.deliveredAt().toString());p.put("policy_version",q.policyVersion());
   exchange.enqueue(a,cmd,new Exchange.Event(event,PRODUCT_DATASET,"1.0.0","PROGRAMMES",id.toString(),"intervention",id.toString(),1,null,"upsert",q.deliveredAt(),db.clock.instant(),id,null,
    q.synthetic(),q.patientRef(),null,null,p));
   db.jdbc.update("INSERT INTO "+S+"interventions(id,cell_id,facility_id,programme,kind,patient_ref,obstetric_episode_ref,campaign_round,product_code,quantity,unit,delivery_status,not_delivered_reason,"+
    "delivered_at,policy_version,code_list_id,status,event_id,synthetic,reason,created_by) VALUES(?,?,?,'MAL',?,?,?,?,?,?,?,?,?,?,?,?,'RECORDED',?,?,?,?)",
    id,a.cell(),a.facility(),q.kind(),q.patientRef(),anc?q.obstetricEpisodeRef():null,anc||vac?null:q.campaignRound(),q.productCode(),q.quantity(),q.unit(),q.deliveryStatus(),missed,
    Timestamp.from(q.deliveredAt()),q.policyVersion(),list.get("id"),event,q.synthetic(),why,a.id());
   db.audit(a,cmd,"INTERVENTION",id,"RECORDED",null,"RECORDED",1,m("kind",q.kind(),"event",event.toString()));
   return new Reply(201,db.one("SELECT * FROM "+S+"interventions WHERE id=?",id));
  });
 }
 /** A second person voids a wrong delivery; the void is sent as a retraction of the same intervention. */
 public Reply voidIntervention(Actor a,UUID cmd,UUID id,Withdraw q){
  a.require(Perm.SURVEILLANCE_APPROVE);String why=reason(q.reason());
  return db.command(a,cmd,"INTERVENTION_VOID|"+id,q,()->{
   var r=db.one("SELECT * FROM "+S+"interventions WHERE id=? FOR UPDATE",id);
   at(r,q.expectedVersion());
   if(!"RECORDED".equals(r.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(r.get("createdBy")))throw new Violation("second_person_required");
   Map<String,Object> p=new TreeMap<>();
   p.put("intervention_ref",id.toString());p.put("programme","MAL");p.put("campaign_round","ANTENATAL".equals(r.get("kind"))?"antenatal":"VACCINATION".equals(r.get("kind"))?"vaccination":r.get("campaignRound"));p.put("product_code",r.get("productCode"));
   p.put("quantity",r.get("quantity"));p.put("unit",r.get("unit"));p.put("delivery_status","voided");p.put("delivered_at",r.get("deliveredAt"));p.put("policy_version",r.get("policyVersion"));
   exchange.enqueue(a,cmd,new Exchange.Event(UUID.randomUUID(),PRODUCT_DATASET,"1.0.0","PROGRAMMES",id.toString(),"intervention",id.toString(),2,(UUID)r.get("eventId"),"retract",
    Instant.parse((String)r.get("deliveredAt")),db.clock.instant(),id,null,(Boolean)r.get("synthetic"),(UUID)r.get("patientRef"),null,null,p));
   db.jdbc.update("UPDATE "+S+"interventions SET status='VOIDED',voided_by=?,void_reason=?,version=version+1 WHERE id=?",a.id(),why,id);
   db.audit(a,cmd,"INTERVENTION",id,"VOIDED","RECORDED","VOIDED",version(r)+1,m("reason",why));
   return new Reply(200,db.one("SELECT * FROM "+S+"interventions WHERE id=?",id));
  });
 }

 // ================================================================== MAL-F-P01: facility overview from the case kernel
 /**
  * Counts of the shared case record and its completeness for MAL conditions: cases by state, open signals, overdue notifications and reports due or
  * missing. Programme indicators are computed by the M28 programme indicator projection from ACTIVE definitions (Indicators) and read from M28; until
  * the hospital approves a definition the page says so instead of showing a number.
  */
 public Map<String,Object> overview(Actor a){
  a.require(Perm.SURVEILLANCE_READ);
  return db.scoped(a,()->{
   String mal="SELECT code FROM "+S+"sur_conditions WHERE status='ACTIVE' AND 'MAL'=ANY(programmes)";
   var conditions=db.jdbc.queryForList(mal,String.class);
   // Indicator values are computed by M28 for ACTIVE definitions of this page only; without one the page has no number (gate G2).
   long defined=db.jdbc.queryForObject("SELECT count(*) FROM "+S+"indicator_definitions WHERE page_id='MAL-F-P01' AND status='ACTIVE'",Long.class);
   String blocked=defined==0?"G2":null;
   if(conditions.isEmpty())return m("configured",false,"indicators",null,"indicatorDefinitionsActive",defined,"indicatorsBlockedBy",blocked);
   var byState=db.rows("SELECT state,count(*) AS n FROM "+S+"sur_cases WHERE condition_code IN("+mal+") GROUP BY state ORDER BY state");
   long signals=db.jdbc.queryForObject("SELECT count(*) FROM "+S+"sur_signals WHERE status='OPEN' AND condition_code IN("+mal+")",Long.class);
   long overdue=db.jdbc.queryForObject("SELECT count(*) FROM "+S+"sur_cases c JOIN "+S+"sur_conditions d ON d.code=c.condition_code AND d.status='ACTIVE' AND 'MAL'=ANY(d.programmes) "+
    "WHERE c.notified_revision IS NULL AND c.state NOT IN('under_review','discarded','retracted') AND c.first_observed_at+make_interval(hours=>d.notify_within_hours)<?",Long.class,Timestamp.from(db.clock.instant()));
   long links=db.jdbc.queryForObject("SELECT count(*) FROM "+S+"care_links WHERE status='ACTIVE'",Long.class);
   long outcomesPending=db.jdbc.queryForObject("SELECT count(*) FROM "+S+"episode_outcomes WHERE status='PROPOSED'",Long.class);
   var lists=db.rows("SELECT purpose,revision,status FROM "+S+"code_lists WHERE programme='MAL' AND status='ACTIVE' ORDER BY purpose");
   return m("configured",true,"conditions",conditions,"casesByState",byState,"openSignals",signals,"notificationOverdue",overdue,"activeCareLinks",links,
    "outcomesWaitingReview",outcomesPending,"approvedCodeLists",lists,"indicators",null,"indicatorDefinitionsActive",defined,"indicatorsBlockedBy",blocked,"asOf",db.clock.instant().toString());
  });
 }
}
