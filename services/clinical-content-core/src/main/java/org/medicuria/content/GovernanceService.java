package org.medicuria.content;

import static org.medicuria.content.Db.m;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.content.Db.Reply;
import org.medicuria.content.domain.Domain.*;

/**
 * Clinical governance reviews of the modules that need an independent human review before use. A record is made only by a signed-in person with a
 * competency that another person confirmed. This service creates no approval by itself, copies none to a new version and opens no module:
 * every module keeps its own gate, and the gate stays closed until the hospital configures it with the reference of a real review.
 */
@Service
public class GovernanceService {
 /** Modules under the open independent review (Issue #71, registers/production-completion-ownership-40-v1.json). */
 public static final List<String> GATED=List.of("M07","M08","M09","M10","M11","M12","M13","M14","M15","M17","M18","M19","M20","M36");
 public record CompetencyRequest(UUID reviewerId,String moduleId,String qualification,String registrationRef,String evidenceRef,int validForDays){}
 public record SubmissionRequest(String moduleId,String workflow,String versionLabel,String materialDigest,String changeSummary,String riskAssessmentRef,List<String> evidenceRefs){}
 public record DecisionRequest(String materialDigest,boolean approve,String conditions,String rationale,List<String> evidenceRefs,int validForDays){}
 public record RevokeRequest(String reason){}
 private final Db db;
 public GovernanceService(Db db){this.db=db;}

 private static String text(String v,int max,String code){
  if(v==null||v.isBlank()||v.length()>max)throw new Violation(code);
  return v.strip();
 }
 private static String module(String v){if(v==null||!GATED.contains(v))throw new Violation("module_not_governed");return v;}
 private static String[] refs(List<String> v){
  if(v==null||v.isEmpty()||v.size()>20)throw new Violation("evidence_required");
  return v.stream().map(x->text(x,300,"evidence_required")).toArray(String[]::new);
 }

 // ------------------------------------------------------------------ facility settings
 /** Who may write and approve the prescribing rule package: shared by three jobs (the default), or the medical directors alone. */
 public static final String THREE_JOBS="THREE_JOBS",MEDICAL_DIRECTORS="MEDICAL_DIRECTORS";
 /** rulePackageApproval and governanceDecider are optional: a caller that does not send one leaves the value as it is. */
 public record SettingsRequest(int competencyMaxDays,int approvalMaxDays,int expectedRevision,String rulePackageApproval,String governanceDecider,Boolean contentSecondPerson,Boolean packageSecondPerson){
  public SettingsRequest(int competencyMaxDays,int approvalMaxDays,int expectedRevision,String rulePackageApproval,String governanceDecider){this(competencyMaxDays,approvalMaxDays,expectedRevision,rulePackageApproval,governanceDecider,null,null);}
  public SettingsRequest(int competencyMaxDays,int approvalMaxDays,int expectedRevision,String rulePackageApproval){this(competencyMaxDays,approvalMaxDays,expectedRevision,rulePackageApproval,null,null,null);}
 }
 /** contentSecondPerson: medicines list, code matches, activation. packageSecondPerson: the author of a rule package gives neither of its two reviews (V564). */
 private record Limits(int competency,int approval,int revision,String rulePackageApproval,String decider,boolean contentSecondPerson,boolean packageSecondPerson){}
 /**
  * Whether this person took the first step of the record and may not take the second. The choice is written on the record by the database when the first step
  * is taken; whoever switched the second person off cannot use that for their own records.
  */
 static boolean needsAnother(Actor a,Map<String,Object> row,String firstStep){return a.id().equals(row.get(firstStep))&&!Boolean.TRUE.equals(row.get("singlePersonAllowed"));}
 /** Who decides a governance review: the medical director (default), the hospital director, or either. */
 public static final String MEDICAL_DIRECTOR="MEDICAL_DIRECTOR",HOSPITAL_DIRECTOR="HOSPITAL_DIRECTOR",EITHER="EITHER";
 private static final Set<String> DECIDERS=Set.of(MEDICAL_DIRECTOR,HOSPITAL_DIRECTOR,EITHER);
 /** The job for which this person may decide under a choice, or null. It is stamped on the decision, and the database checks it again. */
 static String decidesAs(Set<String> grants,String decider){
  if(grants.contains(Perm.GOV_DECIDE)&&!HOSPITAL_DIRECTOR.equals(decider))return MEDICAL_DIRECTOR;
  if(grants.contains(Perm.GOV_DECIDE_DIRECTOR)&&!MEDICAL_DIRECTOR.equals(decider))return HOSPITAL_DIRECTOR;
  return null;
 }
 /** The caller is inside the facility scope. */
 private Limits limits(){
  var r=db.rows("SELECT competency_max_days,approval_max_days,revision,rule_package_approval,governance_decider,content_second_person,package_second_person FROM medicuria_content.governance_settings ORDER BY revision DESC LIMIT 1");
  return r.isEmpty()?new Limits(1096,366,0,THREE_JOBS,MEDICAL_DIRECTOR,true,true):new Limits(((Number)r.getFirst().get("competencyMaxDays")).intValue(),((Number)r.getFirst().get("approvalMaxDays")).intValue(),((Number)r.getFirst().get("revision")).intValue(),(String)r.getFirst().get("rulePackageApproval"),(String)r.getFirst().get("governanceDecider"),
   Boolean.TRUE.equals(r.getFirst().get("contentSecondPerson")),Boolean.TRUE.equals(r.getFirst().get("packageSecondPerson")));
 }
 /** The value in force, for the rule packages. The caller is inside the facility scope. */
 static String rulePackageApproval(Db db){
  var r=db.rows("SELECT rule_package_approval FROM medicuria_content.governance_settings ORDER BY revision DESC LIMIT 1");
  return r.isEmpty()?THREE_JOBS:(String)r.getFirst().get("rulePackageApproval");
 }
 /** The longest validity of an approval, in days, for the rule packages. The caller is inside the facility scope. */
 static int approvalMaxDays(Db db){
  var r=db.rows("SELECT approval_max_days FROM medicuria_content.governance_settings ORDER BY revision DESC LIMIT 1");
  return r.isEmpty()?366:((Number)r.getFirst().get("approvalMaxDays")).intValue();
 }
 /** The value in force for the rest of this command: a change of the settings waits until the command has ended, and the command waits for a change. */
 static String heldRulePackageApproval(Db db,Actor a){
  db.jdbc.queryForList("SELECT pg_advisory_xact_lock_shared(hashtextextended(?,0))::text",lockName(a,"settings",""));
  return rulePackageApproval(db);
 }
 /** The may... values tell the page which steps to offer to this person (mayDecide: or to say who it waits for). Each command checks its right again. */
 private static Map<String,Object> view(Actor a,Limits l){
  Set<String> g=a.grants();
  Map<String,Object> v=values(a,l);
  v.put("maySubmit",g.contains(Perm.GOV_SUBMIT));
  v.put("mayConfirmCompetency",g.contains(Perm.COMPETENCY_VERIFY)||(g.contains(Perm.GOV_DECIDE)&&!MEDICAL_DIRECTOR.equals(l.decider())));
  v.put("mayRevokeCompetency",g.contains(Perm.GOV_REVOKE));
  v.put("mayRevokeDecision",g.contains(Perm.GOV_REVOKE)||(g.contains(Perm.GOV_DECIDE_DIRECTOR)&&decidesAs(g,l.decider())!=null));
  v.put("mayChangeSettings",g.contains(Perm.GOV_SETTINGS)||g.contains(Perm.COMPETENCY_VERIFY));
  return v;
 }
 private static Map<String,Object> values(Actor a,Limits l){return m("governanceDecider",l.decider(),"mayDecide",decidesAs(a.grants(),l.decider())!=null,"competencyMaxDays",l.competency(),"approvalMaxDays",l.approval(),"rulePackageApproval",l.rulePackageApproval(),
  "contentSecondPerson",l.contentSecondPerson(),"packageSecondPerson",l.packageSecondPerson(),"revision",l.revision());}
 public Map<String,Object> settings(Actor a){if(!a.grants().contains(Perm.GOV_READ))a.require(Perm.GOV_SETTINGS);return db.scoped(a,()->view(a,limits()));}
 /** Applies to new records at once. Records already made keep their own dates. */
 public Reply putSettings(Actor a,UUID cmd,SettingsRequest r){
  if(!a.grants().contains(Perm.COMPETENCY_VERIFY))a.require(Perm.GOV_SETTINGS);
  return db.command(a,cmd,"GOV_SETTINGS",r,()->{
   if(r.competencyMaxDays()<1||r.competencyMaxDays()>1096||r.approvalMaxDays()<1||r.approvalMaxDays()>366)throw new Violation("invalid_validity");
   if(r.rulePackageApproval()!=null&&!THREE_JOBS.equals(r.rulePackageApproval())&&!MEDICAL_DIRECTORS.equals(r.rulePackageApproval()))throw new Violation("invalid_rule_package_approval");
   if(r.governanceDecider()!=null&&!DECIDERS.contains(r.governanceDecider()))throw new Violation("invalid_governance_decider");
   lock(a,"settings","");
   Limits before=limits();
   if(before.revision()!=r.expectedRevision())throw new Violation("stale_version");
   String mode=r.rulePackageApproval()==null?before.rulePackageApproval():r.rulePackageApproval();
   String decider=r.governanceDecider()==null?before.decider():r.governanceDecider();
   // Nobody gives themselves the decision: a person who would decide under the new choice, and does not now, cannot make that choice.
   if(decidesAs(a.grants(),decider)!=null&&decidesAs(a.grants(),before.decider())==null)throw new Violation("own_access_forbidden");
   boolean content=r.contentSecondPerson()==null?before.contentSecondPerson():r.contentSecondPerson(),pack=r.packageSecondPerson()==null?before.packageSecondPerson():r.packageSecondPerson();
   if((before.contentSecondPerson()&&!content||before.packageSecondPerson()&&!pack)&&db.rows("SELECT 1 AS one FROM medicuria_content.second_person_off_requests WHERE revision=? AND content_second_person=? AND package_second_person=? AND requested_by<>?",before.revision(),content,pack,a.id()).isEmpty()){
    // V564: the first person asks, another person sends the same change. Nothing of this form is saved until then.
    boolean askedBefore=db.jdbc.update("INSERT INTO medicuria_content.second_person_off_requests(cell_id,facility_id,revision,content_second_person,package_second_person,requested_by) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING",
      a.cell(),a.facility(),before.revision(),content,pack,a.id())!=1;
    boolean settingChangeWaits=askedBefore;if(settingChangeWaits)throw new Violation("second_person_required");
    db.audit(a,cmd,"GOVERNANCE_SETTINGS",a.facility(),"ASK_OFF",null,"WAITING",before.revision()+1,m("contentSecondPerson",content,"packageSecondPerson",pack));
    return new Reply(202,view(a,before));
   }
   int next=r.expectedRevision()+1;
   db.jdbc.update("INSERT INTO medicuria_content.governance_settings(cell_id,facility_id,revision,competency_max_days,approval_max_days,actor_id,changed_at,rule_package_approval,governance_decider,content_second_person,package_second_person) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),next,r.competencyMaxDays(),r.approvalMaxDays(),a.id(),Timestamp.from(db.clock.instant()),mode,decider,content,pack);
   db.audit(a,cmd,"GOVERNANCE_SETTINGS",a.facility(),"CHANGE",null,"CHANGED",next,m("competencyMaxDays",r.competencyMaxDays(),"approvalMaxDays",r.approvalMaxDays(),
    "rulePackageApproval",mode,"rulePackageApprovalBefore",before.rulePackageApproval(),"governanceDecider",decider,"governanceDeciderBefore",before.decider(),
    "contentSecondPerson",content,"contentSecondPersonBefore",before.contentSecondPerson(),"packageSecondPerson",pack,"packageSecondPersonBefore",before.packageSecondPerson()));
   return new Reply(200,view(a,limits()));
  });
 }

 // ------------------------------------------------------------------ competency
 public Reply confirmCompetency(Actor a,UUID cmd,CompetencyRequest r){
  // Where the hospital director decides, the medical director confirms that person's competence: the director cannot do it for themselves.
  if(!a.grants().contains(Perm.GOV_DECIDE))a.require(Perm.COMPETENCY_VERIFY);
  return db.command(a,cmd,"GOV_COMPETENCY",r,()->{
   if(!a.grants().contains(Perm.COMPETENCY_VERIFY)&&MEDICAL_DIRECTOR.equals(limits().decider()))throw new Violation("permission_denied");
   if(r.reviewerId()==null)throw new Violation("malformed_request");
   if(a.id().equals(r.reviewerId()))throw new Violation("approver_must_be_independent");
   if(r.validForDays()<1||r.validForDays()>limits().competency())throw new Violation("invalid_validity");
   UUID id=UUID.randomUUID();Instant now=db.clock.instant();
   db.jdbc.update("INSERT INTO medicuria_content.governance_competencies(id,cell_id,facility_id,reviewer_id,module_id,qualification,registration_ref,evidence_ref,verified_by,verified_at,valid_until) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),r.reviewerId(),module(r.moduleId()),text(r.qualification(),200,"qualification_required"),text(r.registrationRef(),120,"qualification_required"),
    text(r.evidenceRef(),300,"evidence_required"),a.id(),Timestamp.from(now),Timestamp.from(now.plus(Duration.ofDays(r.validForDays()))));
   db.audit(a,cmd,"GOVERNANCE_COMPETENCY",id,"CONFIRM",null,"CONFIRMED",1,m("moduleId",r.moduleId(),"reviewerId",r.reviewerId().toString()));
   return new Reply(201,db.one("SELECT * FROM medicuria_content.governance_competencies WHERE id=?",id));
  });
 }
 public Reply revokeCompetency(Actor a,UUID cmd,UUID id,RevokeRequest r){return revoke(a,cmd,id,r,"governance_competencies","GOVERNANCE_COMPETENCY");}
 public Map<String,Object> competencies(Actor a,int page,int size){
  return page(a,page,size,"governance_competencies","verified_at DESC,id");
 }

 // ------------------------------------------------------------------ submissions and decisions
 /** Every version is submitted on its own. The newest submission of a module and workflow replaces the earlier ones: an earlier approval stops counting. */
 public Reply submit(Actor a,UUID cmd,SubmissionRequest r){
  a.require(Perm.GOV_SUBMIT);
  return db.command(a,cmd,"GOV_SUBMIT",r,()->{
   String mod=module(r.moduleId());
   if(r.workflow()==null||!r.workflow().matches("[A-Za-z0-9][A-Za-z0-9._-]{0,79}")||r.versionLabel()==null||!r.versionLabel().matches("[A-Za-z0-9][A-Za-z0-9._+-]{0,79}"))throw new Violation("invalid_version_label");
   if(r.materialDigest()==null||!r.materialDigest().matches("[0-9a-f]{64}"))throw new Violation("invalid_digest");
   String[] evidence=refs(r.evidenceRefs());
   lock(a,mod,r.workflow());
   Integer seq=db.jdbc.queryForObject("SELECT COALESCE(max(sequence),0)+1 FROM medicuria_content.governance_submissions WHERE module_id=? AND workflow=?",Integer.class,mod,r.workflow());
   UUID id=UUID.randomUUID();
   db.jdbc.update(c->{
    var p=c.prepareStatement("INSERT INTO medicuria_content.governance_submissions(id,cell_id,facility_id,module_id,workflow,sequence,version_label,material_digest,change_summary,risk_assessment_ref,evidence_refs,author_id,submitted_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)");
    Object[] v={id,a.cell(),a.facility(),mod,r.workflow(),seq,r.versionLabel(),r.materialDigest(),text(r.changeSummary(),2000,"reason_required"),text(r.riskAssessmentRef(),300,"risk_assessment_required"),null,a.id(),Timestamp.from(db.clock.instant())};
    for(int i=0;i<v.length;i++)if(i==10)p.setArray(11,c.createArrayOf("text",evidence));else p.setObject(i+1,v[i]);
    return p;
   });
   db.audit(a,cmd,"GOVERNANCE_SUBMISSION",id,"SUBMIT",null,"SUBMITTED",seq,m("moduleId",mod,"workflow",r.workflow(),"versionLabel",r.versionLabel(),"materialDigest",r.materialDigest()));
   return new Reply(201,submission(id));
  });
 }
 /** The reviewer is the signed-in person. The digest is sent back so a decision never lands on other material than the person read. */
 public Reply decide(Actor a,UUID cmd,UUID id,DecisionRequest r){
  if(!a.grants().contains(Perm.GOV_DECIDE_DIRECTOR))a.require(Perm.GOV_DECIDE);
  return db.command(a,cmd,"GOV_DECIDE|"+id,r,()->{
   Map<String,Object> s=db.one("SELECT * FROM medicuria_content.governance_submissions WHERE id=?",id);
   lock(a,(String)s.get("moduleId"),(String)s.get("workflow"));
   if(a.id().equals(s.get("authorId")))throw new Violation("reviewer_must_be_independent");
   String as=deciding(a);
   if(!s.get("materialDigest").equals(r.materialDigest()))throw new Violation("stale_version");
   if(!latest(s))throw new Violation("invalid_transition");
   if(r.approve()&&(r.validForDays()<1||r.validForDays()>limits().approval()))throw new Violation("invalid_validity");
   String rationale=text(r.rationale(),2000,"reason_required"),conditions=r.conditions()==null||r.conditions().isBlank()?null:text(r.conditions(),2000,"reason_required");
   if(!r.approve()&&conditions!=null)throw new Violation("malformed_request");
   String[] evidence=refs(r.evidenceRefs());
   Instant now=db.clock.instant();
   var competency=db.rows("SELECT id FROM medicuria_content.governance_competencies WHERE reviewer_id=? AND module_id=? AND revoked_at IS NULL AND valid_until>? AND verified_by<>? ORDER BY valid_until DESC,id LIMIT 1",
    a.id(),s.get("moduleId"),Timestamp.from(now),s.get("authorId"));
   if(competency.isEmpty())throw new Violation("competency_required");
   UUID did=UUID.randomUUID();
   db.jdbc.update(c->{
    var p=c.prepareStatement("INSERT INTO medicuria_content.governance_decisions(id,cell_id,facility_id,submission_id,competency_id,material_digest,reviewer_id,decision,conditions,rationale,evidence_refs,decided_at,expires_at,decided_as) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    Object[] v={did,a.cell(),a.facility(),id,competency.getFirst().get("id"),r.materialDigest(),a.id(),r.approve()?"APPROVE":"REJECT",conditions,rationale,null,Timestamp.from(now),r.approve()?Timestamp.from(now.plus(Duration.ofDays(r.validForDays()))):null,as};
    for(int i=0;i<v.length;i++)if(i==10)p.setArray(11,c.createArrayOf("text",evidence));else p.setObject(i+1,v[i]);
    return p;
   });
   db.audit(a,cmd,"GOVERNANCE_DECISION",did,r.approve()?"APPROVE":"REJECT","SUBMITTED",r.approve()?"APPROVED":"REJECTED",1,m("submissionId",id.toString(),"moduleId",s.get("moduleId"),"materialDigest",r.materialDigest(),"decidedAs",as));
   return new Reply(201,submission(id));
  });
 }
 /** The job this person decides for, under the hospital's choice in force; a change of the choice waits until this command has ended. */
 private String deciding(Actor a){
  db.jdbc.queryForList("SELECT pg_advisory_xact_lock_shared(hashtextextended(?,0))::text",lockName(a,"settings",""));
  String as=decidesAs(a.grants(),limits().decider());
  if(as==null)throw new Violation("decider_other_job");
  return as;
 }
 public Reply revokeDecision(Actor a,UUID cmd,UUID id,RevokeRequest r){return revoke(a,cmd,id,r,"governance_decisions","GOVERNANCE_DECISION");}
 /** Withdraws a competence or a similar record, with a reason. The row is kept and can be withdrawn only once. */
 private Reply revoke(Actor a,UUID cmd,UUID id,RevokeRequest r,String table,String type){
  boolean decision="governance_decisions".equals(table);
  if(!decision||!a.grants().contains(Perm.GOV_DECIDE_DIRECTOR))a.require(Perm.GOV_REVOKE);
  return db.command(a,cmd,type+"_REVOKE|"+id,r,()->{
   // Taking a decision back belongs to the job that decides.
   if(decision&&!a.grants().contains(Perm.GOV_REVOKE))deciding(a);
   String why=text(r.reason(),500,"reason_required");
   db.one("SELECT id FROM medicuria_content."+table+" WHERE id=?",id);
   if(db.jdbc.update("UPDATE medicuria_content."+table+" SET revoked_at=?,revoked_by=?,revoke_reason=? WHERE id=? AND revoked_at IS NULL",Timestamp.from(db.clock.instant()),a.id(),why,id)!=1)throw new Violation("invalid_transition");
   db.audit(a,cmd,type,id,"REVOKE",null,"REVOKED",2,m());
   return new Reply(200,db.one("SELECT * FROM medicuria_content."+table+" WHERE id=?",id));
  });
 }

 // ------------------------------------------------------------------ reads
 /** One row for each gated module and submitted workflow. Without a submission the module is listed as not submitted; there is no default approval. */
 public Map<String,Object> modules(Actor a){
  a.require(Perm.GOV_READ);
  return db.scoped(a,()->{
   var newest=db.rows("SELECT DISTINCT ON (module_id,workflow) * FROM medicuria_content.governance_submissions ORDER BY module_id,workflow,sequence DESC");
   List<Map<String,Object>> items=new ArrayList<>();
   for(String mod:GATED){
    var own=newest.stream().filter(s->mod.equals(s.get("moduleId"))).toList();
    if(own.isEmpty())items.add(m("moduleId",mod,"workflow",null,"submissionId",null,"versionLabel",null,"review","NOT_SUBMITTED","conditions",List.of(),"expiresAt",null));
    for(var s:own)items.add(standing(s));
   }
   return m("items",items,"opensModuleGates",false);
  });
 }
 public Map<String,Object> submissions(Actor a,int page,int size){
  Map<String,Object> p=page(a,page,size,"governance_submissions","submitted_at DESC,id");
  return p;
 }
 public Map<String,Object> get(Actor a,UUID id){a.require(Perm.GOV_READ);return db.scoped(a,()->submission(id));}

 /** One submission with every decision, the competence behind each and where it stands now. */
 private Map<String,Object> submission(UUID id){
  Map<String,Object> s=new LinkedHashMap<>(db.one("SELECT * FROM medicuria_content.governance_submissions WHERE id=?",id));
  s.put("decisions",db.rows("SELECT d.*,c.qualification,c.registration_ref,c.verified_by AS competency_verified_by,c.valid_until AS competency_valid_until,c.revoked_at AS competency_revoked_at "+
   "FROM medicuria_content.governance_decisions d JOIN medicuria_content.governance_competencies c ON c.id=d.competency_id WHERE d.submission_id=? ORDER BY d.decided_at,d.id",id));
  s.put("standing",standing(s));
  return s;
 }
 private boolean latest(Map<String,Object> s){
  return db.rows("SELECT 1 FROM medicuria_content.governance_submissions WHERE module_id=? AND workflow=? AND sequence>?",s.get("moduleId"),s.get("workflow"),s.get("sequence")).isEmpty();
 }
 /** CURRENT needs: the newest version, an unrevoked and unexpired approval whose competency still stands, and no standing rejection. Anything else is not cleared. */
 private Map<String,Object> standing(Map<String,Object> s){
  Timestamp now=Timestamp.from(db.clock.instant());
  var live=db.rows("SELECT d.decision,d.conditions,d.expires_at,(d.decision='REJECT' OR (d.expires_at>? AND c.revoked_at IS NULL AND c.valid_until>?)) AS counts FROM medicuria_content.governance_decisions d "+
   "JOIN medicuria_content.governance_competencies c ON c.id=d.competency_id WHERE d.submission_id=? AND d.revoked_at IS NULL ORDER BY d.expires_at,d.id",now,now,s.get("id"));
  var good=live.stream().filter(d->"APPROVE".equals(d.get("decision"))&&Boolean.TRUE.equals(d.get("counts"))).toList();
  String review=!latest(s)?"REPLACED":live.stream().anyMatch(d->"REJECT".equals(d.get("decision")))?"REJECTED":!good.isEmpty()?"CURRENT":live.isEmpty()?"WAITING":"LAPSED";
  boolean current="CURRENT".equals(review);
  return m("moduleId",s.get("moduleId"),"workflow",s.get("workflow"),"submissionId",s.get("id").toString(),"versionLabel",s.get("versionLabel"),"review",review,
   "conditions",current?good.stream().map(d->d.get("conditions")).filter(Objects::nonNull).toList():List.of(),"expiresAt",current?good.getLast().get("expiresAt"):null);
 }
 /** Common paged list. The table and the order are fixed text from this class. */
 private Map<String,Object> page(Actor a,int page,int size,String table,String order){
  a.require(Perm.GOV_READ);
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  return db.scoped(a,()->{
   long total=db.jdbc.queryForObject("SELECT count(*) FROM medicuria_content."+table,Long.class);
   return db.pageOf(db.rows("SELECT * FROM medicuria_content."+table+" ORDER BY "+order+" LIMIT ? OFFSET ?",size,(long)page*size),page,size,total);
  });
 }
 private static String lockName(Actor a,String module,String workflow){return "m30governance|"+a.cell()+"|"+a.facility()+"|"+module+"|"+workflow;}
 private void lock(Actor a,String module,String workflow){
  db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,0))::text",lockName(a,module,workflow));
 }
}
