package org.medicuria.programmes;

import static org.medicuria.programmes.Db.m;
import static org.medicuria.programmes.Domain.*;

import java.time.LocalDate;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.programmes.Db.Reply;

/**
 * Coverage (UHC) and hospital finance (FIN) records that no owner module keeps. Coverage, eligibility, pre-authorisation and claims stay in M20; charges,
 * invoices, payments, refunds and cash sessions stay in M19. This service keeps only the requests the facility makes for a patient (enrolment, subsidy,
 * contribution, grievance), payer remittance matching with its difference queue, and cost centres with versioned cost snapshots. Every decision needs a
 * second person, and an amount is never posted, written off or collected here.
 */
@Service
public class Coverage {
 static final String S="medicuria_programmes.";
 private final Db db;private final OwnerRecords owners;
 private final FacilityZones zones;
 /** Direct construction (tests): the deployment zone is MEDICURIA_PROGRAMMES_FACILITY_ZONE when set, as in {@link Care}. */
 public Coverage(Db db,OwnerRecords owners){this(db,owners,System.getenv().getOrDefault("MEDICURIA_PROGRAMMES_FACILITY_ZONE",""));}
 @org.springframework.beans.factory.annotation.Autowired
 public Coverage(Db db,OwnerRecords owners,@org.springframework.beans.factory.annotation.Value("${medicuria.programmes.facility-zone:}") String facilityZone){
  this.db=db;this.owners=owners;this.zones=FacilityZones.programmes(facilityZone);}
 /** The hospital's own day; asked before the transaction, because it may ask the scheduling service. */
 private LocalDate today(Actor a){return LocalDate.ofInstant(db.clock.instant(),zones.readOrUtc(a.cell(),a.facility()));}

 private static long version(Map<String,Object> r){return ((Number)r.get("version")).longValue();}
 private static void at(Map<String,Object> row,Long expected){if(expected==null||version(row)!=expected)throw new Violation("stale_version");}
 private static String optional(String v,String field){return v==null||v.isBlank()?null:code(v,field);}
 private static String currency(String v){if(v==null||!v.matches("[A-Z]{3}"))throw new Violation("invalid_field",List.of("currency"));return v;}
 private static long minor(Long v,String field){if(v==null||v<0||v>999_999_999_999L)throw new Violation("invalid_field",List.of(field));return v;}
 /** FIN-F-P12: a closed month is locked. Call inside a scoped transaction; the database refuses the write too. */
 private void unlocked(Actor a,LocalDate first,LocalDate last){
  if(Boolean.TRUE.equals(db.jdbc.queryForObject("SELECT "+S+"period_locked(?,?,?,?)",Boolean.class,a.cell(),a.facility(),first,last)))throw new Violation("period_locked");
 }

 // ================================================================== UHC-F-P03, P09, P10, P11: requests for a patient
 public record ApplicationRequest(String kind,UUID patientRef,String schemeRef,String subject,List<String> evidenceRefs,Long amountMinor,String currency,String reason){}
 public record ApplicationStep(Long expectedVersion,String reason){}
 public record ApplicationDecision(Long expectedVersion,Boolean approve,String authorityRef,String reason){}
 public record OwnerRecord(Long expectedVersion,String ownerRecordRef,String reason){}
 /** Applications for enrolment, subsidy, contribution or grievance, with their history and the authority's answer. */
 public Map<String,Object> applications(Actor a,String kind,UUID patient,String status){
  a.require(Perm.COVERAGE_READ);
  if(kind!=null)oneOf(kind,"kind","ENROLMENT","SUBSIDY","CONTRIBUTION","GRIEVANCE");
  if(status!=null)oneOf(status,"status","SUBMITTED","UNDER_REVIEW","APPROVED","REJECTED","WITHDRAWN");
  return db.scoped(a,()->{
   var l=db.rows("SELECT * FROM "+S+"applications WHERE (?::text IS NULL OR kind=?) AND (?::uuid IS NULL OR patient_ref=?) AND (?::text IS NULL OR status=?) ORDER BY created_at DESC LIMIT 200",
    kind,kind,patient,patient,status,status);
   for(var r:l)r.put("history",db.rows("SELECT action,status,reason,reference,actor_id,recorded_at FROM "+S+"application_events WHERE application_id=? ORDER BY seq",r.get("id")));
   for(var r:l)r.put("authorityAnswer",UhcAdapters.authorityAnswer(db,(UUID)r.get("id")));
   return m("items",l);
  });
 }
 private void event(Actor a,UUID id,String action,String status,String why,String ref){
  db.jdbc.update("INSERT INTO "+S+"application_events(cell_id,facility_id,application_id,action,status,reason,reference,actor_id) VALUES(?,?,?,?,?,?,?,?)",a.cell(),a.facility(),id,action,status,why,ref,a.id());
 }
 /**
  * A subsidy request and a contribution due carry the amount in minor units of the currency the hospital bills in; enrolment and grievance carry none.
  * The scheme reference names the scheme as M20 knows it. Only one open request of a kind per patient and scheme.
  */
 public Reply submit(Actor a,UUID cmd,ApplicationRequest q){
  a.require(Perm.COVERAGE_COMMAND);
  oneOf(q.kind(),"kind","ENROLMENT","SUBSIDY","CONTRIBUTION","GRIEVANCE");need(q.patientRef(),"patientRef");code(q.schemeRef(),"schemeRef");
  String subject=text(q.subject(),"subject",5,300);String why=reason(q.reason());
  boolean money=Set.of("SUBSIDY","CONTRIBUTION").contains(q.kind());
  Long amount=money?minor(q.amountMinor(),"amountMinor"):null;String cur=money?currency(q.currency()):null;
  if(!money&&(q.amountMinor()!=null||q.currency()!=null))throw new Violation("invalid_field",List.of("amountMinor"));
  var evidence=q.evidenceRefs()==null?List.<String>of():q.evidenceRefs();
  if(evidence.size()>20)throw new Violation("invalid_field",List.of("evidenceRefs"));
  evidence.forEach(x->code(x,"evidenceRefs"));
  if("ENROLMENT".equals(q.kind())&&evidence.isEmpty())throw new Violation("invalid_field",List.of("evidenceRefs"));
  return db.command(a,cmd,"APPLICATION",q,()->{
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,53))::text",a.facility()+"|"+q.kind()+"|"+q.patientRef()+"|"+q.schemeRef());
   if(!db.rows("SELECT id FROM "+S+"applications WHERE kind=? AND patient_ref=? AND scheme_ref=? AND status IN('SUBMITTED','UNDER_REVIEW')",q.kind(),q.patientRef(),q.schemeRef()).isEmpty())
    throw new Violation("request_pending");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"applications(id,cell_id,facility_id,kind,patient_ref,scheme_ref,subject,evidence_refs,amount_minor,currency,status,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,'SUBMITTED',?)",
    id,a.cell(),a.facility(),q.kind(),q.patientRef(),q.schemeRef(),subject,new LinkedHashSet<>(evidence).toArray(String[]::new),amount,cur,a.id());
   event(a,id,"SUBMITTED","SUBMITTED",why,null);
   db.audit(a,cmd,"APPLICATION",id,"SUBMITTED",null,"SUBMITTED",1,m("kind",q.kind()));
   return new Reply(201,db.one("SELECT * FROM "+S+"applications WHERE id=?",id));
  });
 }
 /** A person other than the requester takes the request for review. For a grievance this is the independent reviewer, who alone decides it. */
 public Reply review(Actor a,UUID cmd,UUID id,ApplicationStep q){
  a.require(Perm.COVERAGE_APPROVE);String why=reason(q.reason());
  return db.command(a,cmd,"APPLICATION_REVIEW|"+id,q,()->{
   var r=db.one("SELECT * FROM "+S+"applications WHERE id=? FOR UPDATE",id);
   at(r,q.expectedVersion());
   if(!"SUBMITTED".equals(r.get("status")))throw new Violation("invalid_transition");
   if("GRIEVANCE".equals(r.get("kind"))&&a.id().equals(r.get("createdBy")))throw new Violation("second_person_required");
   FacilitySettings.otherPerson(a,r);
   db.jdbc.update("UPDATE "+S+"applications SET status='UNDER_REVIEW',reviewer=?,updated_at=clock_timestamp(),version=version+1 WHERE id=?",a.id(),id);
   event(a,id,"REVIEWING","UNDER_REVIEW",why,null);
   db.audit(a,cmd,"APPLICATION",id,"REVIEWING","SUBMITTED","UNDER_REVIEW",version(r)+1,FacilitySettings.decided(a,r,m()));
   return new Reply(200,db.one("SELECT * FROM "+S+"applications WHERE id=?",id));
  });
 }
 /**
  * Records the decision. Enrolment, subsidy and contribution need the reference of the deciding authority (the membership number is issued by the
  * authority, never here). A grievance is decided by its independent reviewer.
  */
 public Reply decide(Actor a,UUID cmd,UUID id,ApplicationDecision q){
  a.require(Perm.COVERAGE_APPROVE);boolean yes=need(q.approve(),"approve");String why=reason(q.reason());String ref=optional(q.authorityRef(),"authorityRef");
  return db.command(a,cmd,"APPLICATION_DECISION|"+id,q,()->{
   var r=db.one("SELECT * FROM "+S+"applications WHERE id=? FOR UPDATE",id);
   at(r,q.expectedVersion());
   if(!"UNDER_REVIEW".equals(r.get("status")))throw new Violation("invalid_transition");
   if("GRIEVANCE".equals(r.get("kind"))&&a.id().equals(r.get("createdBy")))throw new Violation("second_person_required");
   FacilitySettings.otherPerson(a,r);
   if("GRIEVANCE".equals(r.get("kind"))&&!a.id().equals(r.get("reviewer")))throw new Violation("independent_reviewer_required");
   if(yes&&!"GRIEVANCE".equals(r.get("kind"))&&ref==null)throw new Violation("approval_reference_required");
   // An answer read from the authority through its adapter (UhcAdapters.checkAuthority) cannot be overruled here: a declined request is not approved locally.
   if(yes&&"DECLINED".equals(UhcAdapters.authorityAnswer(db,id)))throw new Violation("authority_answer_conflict");
   String to=yes?"APPROVED":"REJECTED";
   db.jdbc.update("UPDATE "+S+"applications SET status=?,authority_ref=?,decision_reason=?,decided_by=?,decided_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE id=?",to,ref,why,a.id(),id);
   event(a,id,to,to,why,ref);
   db.audit(a,cmd,"APPLICATION",id,to,"UNDER_REVIEW",to,version(r)+1,FacilitySettings.decided(a,r,m("kind",r.get("kind"))));
   return new Reply(200,db.one("SELECT * FROM "+S+"applications WHERE id=?",id));
  });
 }
 /** Withdraws an application that is not decided yet, with a reason. */
 public Reply withdraw(Actor a,UUID cmd,UUID id,ApplicationStep q){
  a.require(Perm.COVERAGE_COMMAND);String why=reason(q.reason());
  return db.command(a,cmd,"APPLICATION_WITHDRAW|"+id,q,()->{
   var r=db.one("SELECT * FROM "+S+"applications WHERE id=? FOR UPDATE",id);
   at(r,q.expectedVersion());
   if(!Set.of("SUBMITTED","UNDER_REVIEW").contains(r.get("status")))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE "+S+"applications SET status='WITHDRAWN',decision_reason=?,updated_at=clock_timestamp(),version=version+1 WHERE id=?",why,id);
   event(a,id,"WITHDRAWN","WITHDRAWN",why,null);
   db.audit(a,cmd,"APPLICATION",id,"WITHDRAWN",(String)r.get("status"),"WITHDRAWN",version(r)+1,m());
   return new Reply(200,db.one("SELECT * FROM "+S+"applications WHERE id=?",id));
  });
 }
 /** After an approved subsidy or contribution, the M19 record that applied it (discount, allocation or receipt) is linked here. Money moves only in M19. */
 public Reply ownerRecord(Actor a,UUID cmd,UUID id,OwnerRecord q){
  a.require(Perm.COVERAGE_COMMAND);code(q.ownerRecordRef(),"ownerRecordRef");String why=reason(q.reason());
  // A subsidy is applied on an M19 invoice and a contribution is collected as an M19 payment: the record must exist there.
  String kind=db.scoped(a,()->(String)db.one("SELECT kind FROM "+S+"applications WHERE id=?",id).get("kind"));
  OwnerRecords.require(owners,a,"SUBSIDY".equals(kind)?"M19_INVOICE":"M19_PAYMENT",q.ownerRecordRef(),null);
  return db.command(a,cmd,"APPLICATION_OWNER|"+id,q,()->{
   var r=db.one("SELECT * FROM "+S+"applications WHERE id=? FOR UPDATE",id);
   at(r,q.expectedVersion());
   if(!"APPROVED".equals(r.get("status"))||!Set.of("SUBSIDY","CONTRIBUTION").contains(r.get("kind"))||r.get("ownerRecordRef")!=null)throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE "+S+"applications SET owner_record_ref=?,updated_at=clock_timestamp(),version=version+1 WHERE id=?",q.ownerRecordRef(),id);
   event(a,id,"LINKED","APPROVED",why,q.ownerRecordRef());
   db.audit(a,cmd,"APPLICATION",id,"LINKED","APPROVED","APPROVED",version(r)+1,m("module","M19"));
   return new Reply(200,db.one("SELECT * FROM "+S+"applications WHERE id=?",id));
  });
 }
 /** UHC-F-P01: the facility work queue. Coverage itself is read from M20 by the page; nothing is copied here. */
 public Map<String,Object> overview(Actor a){
  a.require(Perm.COVERAGE_READ);
  return db.scoped(a,()->m("applications",db.rows("SELECT kind,status,count(*) AS n FROM "+S+"applications GROUP BY kind,status ORDER BY kind,status"),
   "coverageFeedback",db.rows("SELECT dataset,state,count(*) AS n FROM "+S+"inbox_messages WHERE dataset LIKE 'coverage.%' GROUP BY dataset,state ORDER BY dataset,state"),
   "asOf",db.clock.instant().toString()));
 }

 // ================================================================== FIN-F-P09: remittance matching and difference queue
 public record RemittanceLine(String claimRef,Long claimedMinor,Long paidMinor){}
 public record RemittanceRequest(String payerRef,String remittanceRef,LocalDate valueDate,String currency,List<RemittanceLine> lines,String reason){}
 public record LineProposal(Long expectedVersion,String resolution,String ownerRecordRef,String reason){}
 public record LineDecision(Long expectedVersion,Boolean approve,String reason){}
 /** Payments of the payers with their lines. "differences" counts the lines that still need work. */
 public Map<String,Object> remittances(Actor a,String status){
  a.require(Perm.FINANCE_READ);
  if(status!=null)oneOf(status,"status","MATCHED","DIFFERENCE","PROPOSED","RESOLVED");
  return db.scoped(a,()->{
   var l=db.rows("SELECT * FROM "+S+"remittances ORDER BY value_date DESC,created_at DESC LIMIT 100");
   for(var r:l)r.put("lines",db.rows("SELECT * FROM "+S+"remittance_lines WHERE remittance_id=? AND (?::text IS NULL OR status=?) ORDER BY line_no",r.get("id"),status,status));
   return m("items",l,"differences",db.jdbc.queryForObject("SELECT count(*) FROM "+S+"remittance_lines WHERE status IN('DIFFERENCE','PROPOSED')",Long.class));
  });
 }
 /** The advice as the payer sent it. A line whose paid amount differs from the claimed amount goes to the difference queue; nothing is written off. */
 public Reply recordRemittance(Actor a,UUID cmd,RemittanceRequest q){
  a.require(Perm.FINANCE_COMMAND);
  code(q.payerRef(),"payerRef");code(q.remittanceRef(),"remittanceRef");need(q.valueDate(),"valueDate");currency(q.currency());String why=reason(q.reason());
  if(q.lines()==null||q.lines().isEmpty()||q.lines().size()>5000)throw new Violation("invalid_field",List.of("lines"));
  Set<String> claims=new HashSet<>();long total=0;
  for(var l:q.lines()){
   if(l==null||!claims.add(code(l.claimRef(),"claimRef")))throw new Violation("invalid_field",List.of("lines"));
   minor(l.claimedMinor(),"claimedMinor");total=Math.addExact(total,minor(l.paidMinor(),"paidMinor"));
  }
  final long sum=total;
  for(String claim:claims)OwnerRecords.require(owners,a,"M20_CLAIM",claim,null);
  LocalDate today=today(a);
  return db.command(a,cmd,"REMITTANCE",q,()->{
   if(q.valueDate().isAfter(today.plusDays(1)))throw new Violation("invalid_field",List.of("valueDate"));
   unlocked(a,q.valueDate(),q.valueDate());
   if(!db.rows("SELECT id FROM "+S+"remittances WHERE payer_ref=? AND remittance_ref=?",q.payerRef(),q.remittanceRef()).isEmpty())throw new Violation("already_recorded");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"remittances(id,cell_id,facility_id,payer_ref,remittance_ref,value_date,currency,total_minor,created_by,reason) VALUES(?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),q.payerRef(),q.remittanceRef(),q.valueDate(),q.currency(),sum,a.id(),why);
   int n=0,diff=0;
   for(var l:q.lines()){
    boolean same=l.claimedMinor().equals(l.paidMinor());if(!same)diff++;
    db.jdbc.update("INSERT INTO "+S+"remittance_lines(id,cell_id,facility_id,remittance_id,line_no,claim_ref,claimed_minor,paid_minor,status) VALUES(?,?,?,?,?,?,?,?,?)",
     UUID.randomUUID(),a.cell(),a.facility(),id,++n,l.claimRef(),l.claimedMinor(),l.paidMinor(),same?"MATCHED":"DIFFERENCE");
   }
   db.audit(a,cmd,"REMITTANCE",id,"RECORDED",null,"RECORDED",1,m("lines",n,"differences",diff));
   return new Reply(201,m("remittance",db.one("SELECT * FROM "+S+"remittances WHERE id=?",id),"differences",diff));
  });
 }
 /** One person proposes how a difference is settled, naming the M19 or M20 record (appeal, accepted partial payment, payer error, posting). */
 public Reply proposeLine(Actor a,UUID cmd,UUID id,LineProposal q){
  a.require(Perm.FINANCE_COMMAND);
  oneOf(q.resolution(),"resolution","DENIAL_APPEAL","PARTIAL_ACCEPTED","PAYER_ERROR","POSTED");code(q.ownerRecordRef(),"ownerRecordRef");String why=reason(q.reason());
  OwnerRecords.require(owners,a,"POSTED".equals(q.resolution())?"M19_PAYMENT":"M20_CLAIM",q.ownerRecordRef(),null);
  return db.command(a,cmd,"REMITTANCE_LINE|"+id,q,()->{
   var r=db.one("SELECT * FROM "+S+"remittance_lines WHERE id=? FOR UPDATE",id);
   at(r,q.expectedVersion());lineUnlocked(a,r);
   if(!"DIFFERENCE".equals(r.get("status")))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE "+S+"remittance_lines SET status='PROPOSED',resolution=?,owner_record_ref=?,proposed_by=?,resolve_reason=?,version=version+1 WHERE id=?",q.resolution(),q.ownerRecordRef(),a.id(),why,id);
   db.audit(a,cmd,"REMITTANCE_LINE",id,"PROPOSED","DIFFERENCE","PROPOSED",version(r)+1,m("resolution",q.resolution()));
   return new Reply(200,db.one("SELECT * FROM "+S+"remittance_lines WHERE id=?",id));
  });
 }
 private void lineUnlocked(Actor a,Map<String,Object> line){
  LocalDate d=db.jdbc.queryForObject("SELECT value_date FROM "+S+"remittances WHERE id=?",LocalDate.class,line.get("remittanceId"));unlocked(a,d,d);
 }
 /** Another person accepts or returns the proposed solution of a payment difference. Refused in a closed month. */
 public Reply decideLine(Actor a,UUID cmd,UUID id,LineDecision q){
  a.require(Perm.FINANCE_APPROVE);boolean yes=need(q.approve(),"approve");String why=reason(q.reason());
  return db.command(a,cmd,"REMITTANCE_LINE_DECISION|"+id,q,()->{
   var r=db.one("SELECT * FROM "+S+"remittance_lines WHERE id=? FOR UPDATE",id);
   at(r,q.expectedVersion());lineUnlocked(a,r);
   if(!"PROPOSED".equals(r.get("status")))throw new Violation("invalid_transition");
   FacilitySettings.otherPerson(a,r,"proposedBy");
   if(yes)db.jdbc.update("UPDATE "+S+"remittance_lines SET status='RESOLVED',resolved_by=?,resolve_reason=?,version=version+1 WHERE id=?",a.id(),why,id);
   else db.jdbc.update("UPDATE "+S+"remittance_lines SET status='DIFFERENCE',resolution=NULL,owner_record_ref=NULL,proposed_by=NULL,resolve_reason=?,version=version+1 WHERE id=?",why,id);
   db.audit(a,cmd,"REMITTANCE_LINE",id,yes?"RESOLVED":"RETURNED","PROPOSED",yes?"RESOLVED":"DIFFERENCE",version(r)+1,FacilitySettings.decided(a,r,"proposedBy",m()));
   return new Reply(200,db.one("SELECT * FROM "+S+"remittance_lines WHERE id=?",id));
  });
 }

 // ================================================================== FIN-F-P11: cost centres and versioned cost snapshots
 public record CostCentreRequest(String code,String labelEn,String labelFr,String reason){}
 public record SnapshotRequest(UUID costCentreId,LocalDate periodStart,LocalDate periodEnd,String currency,Long directMinor,Long allocatedMinor,String allocationBasis,
  String financeApprovalRef,List<String> sourceRefs,String reason){}
 public record SnapshotDecision(Long expectedVersion,Boolean approve,String reason){}
 /** The cost centres with their last 24 cost snapshots. */
 public Map<String,Object> costCentres(Actor a){
  a.require(Perm.FINANCE_READ);
  return db.scoped(a,()->{
   var l=db.rows("SELECT * FROM "+S+"cost_centres ORDER BY code LIMIT 500");
   for(var r:l)r.put("snapshots",db.rows("SELECT * FROM "+S+"cost_snapshots WHERE cost_centre_id=? ORDER BY period_start DESC,revision DESC LIMIT 24",r.get("id")));
   return m("items",l);
  });
 }
 /** Adds a cost centre, with its audit record. Needs the finance command right and a reason. A code already in use is refused. */
 public Reply addCostCentre(Actor a,UUID cmd,CostCentreRequest q){
  a.require(Perm.FINANCE_COMMAND);
  code(q.code(),"code");text(q.labelEn(),"labelEn",2,160);text(q.labelFr(),"labelFr",2,160);String why=reason(q.reason());
  return db.command(a,cmd,"COST_CENTRE",q,()->{
   if(!db.rows("SELECT id FROM "+S+"cost_centres WHERE code=?",q.code()).isEmpty())throw new Violation("already_recorded");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"cost_centres(id,cell_id,facility_id,code,label_en,label_fr,status,created_by,reason) VALUES(?,?,?,?,?,?,'ACTIVE',?,?)",
    id,a.cell(),a.facility(),q.code(),q.labelEn().strip(),q.labelFr().strip(),a.id(),why);
   db.audit(a,cmd,"COST_CENTRE",id,"CREATED",null,"ACTIVE",1,m("code",q.code()));
   return new Reply(201,db.one("SELECT * FROM "+S+"cost_centres WHERE id=?",id));
  });
 }
 /** A snapshot is a draft until a second person approves it; it supersedes the approved snapshot of the same period. Its basis needs a finance approval reference. */
 public Reply draftSnapshot(Actor a,UUID cmd,SnapshotRequest q){
  a.require(Perm.FINANCE_COMMAND);
  need(q.costCentreId(),"costCentreId");need(q.periodStart(),"periodStart");need(q.periodEnd(),"periodEnd");currency(q.currency());
  if(!q.periodEnd().isAfter(q.periodStart())||q.periodStart().plusDays(400).isBefore(q.periodEnd()))throw new Violation("period_too_large");
  minor(q.directMinor(),"directMinor");minor(q.allocatedMinor(),"allocatedMinor");code(q.allocationBasis(),"allocationBasis");code(q.financeApprovalRef(),"financeApprovalRef");
  if(q.sourceRefs()==null||q.sourceRefs().isEmpty()||q.sourceRefs().size()>50)throw new Violation("invalid_field",List.of("sourceRefs"));
  q.sourceRefs().forEach(x->code(x,"sourceRefs"));String why=reason(q.reason());
  return db.command(a,cmd,"COST_SNAPSHOT",q,()->{
   var c=db.one("SELECT * FROM "+S+"cost_centres WHERE id=?",q.costCentreId());
   if(!"ACTIVE".equals(c.get("status")))throw new Violation("invalid_transition");
   unlocked(a,q.periodStart(),q.periodEnd().minusDays(1));
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,54))::text",a.facility()+"|"+q.costCentreId()+"|"+q.periodStart());
   if(!db.rows("SELECT id FROM "+S+"cost_snapshots WHERE cost_centre_id=? AND period_start=? AND status='DRAFT'",q.costCentreId(),q.periodStart()).isEmpty())throw new Violation("draft_exists");
   int rev=db.jdbc.queryForObject("SELECT coalesce(max(revision),0)+1 FROM "+S+"cost_snapshots WHERE cost_centre_id=? AND period_start=?",Integer.class,q.costCentreId(),q.periodStart());
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"cost_snapshots(id,cell_id,facility_id,cost_centre_id,period_start,period_end,revision,currency,direct_minor,allocated_minor,allocation_basis,finance_approval_ref,source_refs,status,created_by,reason) "+
    "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,'DRAFT',?,?)",id,a.cell(),a.facility(),q.costCentreId(),q.periodStart(),q.periodEnd(),rev,q.currency(),q.directMinor(),q.allocatedMinor(),q.allocationBasis(),
    q.financeApprovalRef(),new LinkedHashSet<>(q.sourceRefs()).toArray(String[]::new),a.id(),why);
   db.audit(a,cmd,"COST_SNAPSHOT",id,"DRAFTED",null,"DRAFT",1,m("revision",rev));
   return new Reply(201,db.one("SELECT * FROM "+S+"cost_snapshots WHERE id=?",id));
  });
 }
 /** Another person approves or refuses the costs of a period. Approval replaces the earlier revision. Refused in a closed month. */
 public Reply decideSnapshot(Actor a,UUID cmd,UUID id,SnapshotDecision q){
  a.require(Perm.FINANCE_APPROVE);boolean yes=need(q.approve(),"approve");String why=reason(q.reason());
  return db.command(a,cmd,"COST_SNAPSHOT_DECISION|"+id,q,()->{
   var r=db.one("SELECT * FROM "+S+"cost_snapshots WHERE id=? FOR UPDATE",id);
   at(r,q.expectedVersion());
   if(!"DRAFT".equals(r.get("status")))throw new Violation("invalid_transition");
   unlocked(a,LocalDate.parse((String)r.get("periodStart")),LocalDate.parse((String)r.get("periodEnd")).minusDays(1));
   FacilitySettings.otherPerson(a,r);
   if(yes)for(var old:db.rows("SELECT id,version FROM "+S+"cost_snapshots WHERE cost_centre_id=? AND period_start=? AND status='APPROVED' FOR UPDATE",r.get("costCentreId"),LocalDate.parse((String)r.get("periodStart")))){
    db.jdbc.update("UPDATE "+S+"cost_snapshots SET status='SUPERSEDED',version=version+1 WHERE id=?",old.get("id"));
    db.audit(a,cmd,"COST_SNAPSHOT",(UUID)old.get("id"),"SUPERSEDED","APPROVED","SUPERSEDED",version(old)+1,m("by",id.toString()));
   }
   db.jdbc.update("UPDATE "+S+"cost_snapshots SET status=?,approved_by=?,decided_at=clock_timestamp(),version=version+1 WHERE id=?",yes?"APPROVED":"REJECTED",a.id(),id);
   db.audit(a,cmd,"COST_SNAPSHOT",id,yes?"APPROVED":"REJECTED","DRAFT",yes?"APPROVED":"REJECTED",version(r)+1,FacilitySettings.decided(a,r,m("reason",why)));
   return new Reply(200,db.one("SELECT * FROM "+S+"cost_snapshots WHERE id=?",id));
  });
 }

 // ================================================================== FIN-F-P12: monthly financial close of the programme finance records
 /** Kinds of report a close includes: an approved cost snapshot or a remittance of this service, or a document reference (for example the M19 trial balance export). */
 static final Set<String> CLOSE_KINDS=Set.of("COST_SNAPSHOT","REMITTANCE","DOCUMENT");
 public record CloseRequest(LocalDate periodMonth,List<String> reports,String reason){}
 public record CloseDecision(Long expectedVersion,Boolean approve,String reason){}
 public Map<String,Object> closes(Actor a){
  a.require(Perm.FINANCE_READ);
  return db.scoped(a,()->m("items",db.rows("SELECT * FROM "+S+"financial_closes ORDER BY period_month DESC,created_at DESC LIMIT 60")));
 }
 /** Open items of the month: a cost snapshot still in draft or a remittance difference not yet settled. A month with open items cannot close. */
 private long openItems(LocalDate month){
  LocalDate next=month.plusMonths(1);
  return db.jdbc.queryForObject("SELECT (SELECT count(*) FROM "+S+"cost_snapshots WHERE status='DRAFT' AND period_start<? AND period_end>?)"+
   "+(SELECT count(*) FROM "+S+"remittance_lines l JOIN "+S+"remittances r ON r.id=l.remittance_id WHERE l.status IN('DIFFERENCE','PROPOSED') AND r.value_date>=? AND r.value_date<?)",
   Long.class,next,month,month,next);
 }
 /** Each included report must exist here and belong to the month: an approved cost snapshot that covers part of it, or a remittance valued in it. */
 private void included(List<String> refs,LocalDate month){
  LocalDate next=month.plusMonths(1);
  for(String ref:refs){
   String[] p=ref.split("\\|",2);
   switch(p[0]){
    case "COST_SNAPSHOT"->{
     var l=db.rows("SELECT status,period_start,period_end FROM "+S+"cost_snapshots WHERE id=?::uuid AND period_start<? AND period_end>?",p[1],next,month);
     if(l.isEmpty()||!"APPROVED".equals(l.getFirst().get("status")))throw new Violation("report_not_in_period",List.of(ref));
    }
    case "REMITTANCE"->{
     if(db.rows("SELECT id FROM "+S+"remittances WHERE id=?::uuid AND value_date>=? AND value_date<?",p[1],month,next).isEmpty())throw new Violation("report_not_in_period",List.of(ref));
    }
    default->{}
   }
  }
 }
 /**
  * One person proposes the close of an ended month, naming the reports it includes. The month must have no open item. The second person closes it;
  * from then the month is locked.
  */
 public Reply proposeClose(Actor a,UUID cmd,CloseRequest q){
  a.require(Perm.FINANCE_COMMAND);
  LocalDate month=need(q.periodMonth(),"periodMonth");if(month.getDayOfMonth()!=1)throw new Violation("invalid_field",List.of("periodMonth"));
  String why=reason(q.reason());
  if(q.reports()==null||q.reports().isEmpty()||q.reports().size()>200)throw new Violation("invalid_field",List.of("reports"));
  var refs=new LinkedHashSet<String>();
  for(String r:q.reports()){
   String[] p=r==null?new String[0]:r.split("\\|",-1);
   if(p.length!=2||!CLOSE_KINDS.contains(p[0]))throw new Violation("invalid_field",List.of("reports"));
   String ref=code(p[1].strip(),"reports");
   if(!"DOCUMENT".equals(p[0]))try{UUID.fromString(ref);}catch(IllegalArgumentException e){throw new Violation("invalid_field",List.of("reports"));}
   refs.add(p[0]+"|"+ref);
  }
  LocalDate today=today(a);
  return db.command(a,cmd,"FINANCIAL_CLOSE",q,()->{
   if(month.plusMonths(1).isAfter(today))throw new Violation("period_not_ended");
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,55))::text",a.facility()+"|close|"+month);
   unlocked(a,month,month);
   if(!db.rows("SELECT id FROM "+S+"financial_closes WHERE period_month=? AND status='PROPOSED'",month).isEmpty())throw new Violation("request_pending");
   if(openItems(month)>0)throw new Violation("open_items_in_period");
   included(List.copyOf(refs),month);
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"financial_closes(id,cell_id,facility_id,period_month,report_refs,status,proposed_by,reason) VALUES(?,?,?,?,?,'PROPOSED',?,?)",
    id,a.cell(),a.facility(),month,refs.toArray(String[]::new),a.id(),why);
   db.audit(a,cmd,"FINANCIAL_CLOSE",id,"PROPOSED",null,"PROPOSED",1,m("period",month.toString(),"reports",refs.size()));
   return new Reply(201,db.one("SELECT * FROM "+S+"financial_closes WHERE id=?",id));
  });
 }
 /** Another person closes the month or refuses. Refused while the month has open items. */
 public Reply decideClose(Actor a,UUID cmd,UUID id,CloseDecision q){
  a.require(Perm.FINANCE_APPROVE);boolean yes=need(q.approve(),"approve");String why=reason(q.reason());
  return db.command(a,cmd,"FINANCIAL_CLOSE_DECISION|"+id,q,()->{
   var r=db.one("SELECT * FROM "+S+"financial_closes WHERE id=? FOR UPDATE",id);
   at(r,q.expectedVersion());
   if(!"PROPOSED".equals(r.get("status")))throw new Violation("invalid_transition");
   FacilitySettings.otherPerson(a,r,"proposedBy");
   LocalDate month=LocalDate.parse((String)r.get("periodMonth"));
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,55))::text",a.facility()+"|close|"+month);
   if(yes){
    if(openItems(month)>0)throw new Violation("open_items_in_period");
    @SuppressWarnings("unchecked") List<String> refs=(List<String>)r.get("reportRefs");included(refs,month);
   }
   String to=yes?"CLOSED":"REJECTED";
   db.jdbc.update("UPDATE "+S+"financial_closes SET status=?,closed_by=?,decision_reason=?,decided_at=clock_timestamp(),version=version+1 WHERE id=?",to,a.id(),why,id);
   db.audit(a,cmd,"FINANCIAL_CLOSE",id,to,"PROPOSED",to,version(r)+1,FacilitySettings.decided(a,r,"proposedBy",m("period",month.toString())));
   return new Reply(200,db.one("SELECT * FROM "+S+"financial_closes WHERE id=?",id));
  });
 }
}
