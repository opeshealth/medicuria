package org.medicuria.operations.certificates;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;
import static org.medicuria.operations.certificates.CertificateModels.*;

/**
 * M27 certificates in one scoped, RLS-verified transaction per command: certificate row, idempotency, audit and outbox commit together.
 * <p>Permissions. This service has no doctor or clinician permission, so certifying, signing, amending and voiding require the existing
 * M27 release approval permission {@code m27:authorize}; reads need {@code m27:read}; recording a coroner/police referral needs
 * {@code m27:authorize} or {@code m27:review}; print templates are configuration under {@code m27:evidence_configure} with maker-checker.
 * The certifying doctor is always the caller; only that person can sign the draft. A signed certificate never changes: a correction is a
 * new version, linked to the previous one with a reason, which its own author signs.
 */
@Service
public final class CertificateStore {
 private static final String ROLE="medicuria_operations_runtime";
 static final String CERTIFY="m27:authorize";
 static final java.util.regex.Pattern ICD10=java.util.regex.Pattern.compile("^[A-Z][0-9][0-9A-Z](\\.[0-9A-Z]{1,4})?$");
 private static final java.util.regex.Pattern REF=java.util.regex.Pattern.compile("^[A-Za-z0-9_.:/-]{1,160}$");
 /** Sick-leave longer than this many days needs a written reason; nothing may exceed the hard ceiling. */
 static final int MAX_DAYS_WITHOUT_REASON=90,MAX_DAYS=366;
 private final JdbcTemplate jdbc;
 private final TransactionTemplate tx;
 private final JsonMapper json;

 @Autowired
 public CertificateStore(JdbcTemplate jdbc,PlatformTransactionManager manager,JsonMapper json,@Value("${medicuria.ops.db-runtime-role}")String role){
  if(!ROLE.equals(role))throw new IllegalStateException("certificate_non_owner_runtime_required");
  this.jdbc=jdbc;this.tx=new TransactionTemplate(manager);this.json=json;
 }

 // ------------------------------------------------------------------ plumbing (same envelope as MortuaryStore)
 private <T> T scoped(OperationWorkflow.Actor actor,Supplier<T> operation){
  return Objects.requireNonNull(tx.execute(status->{
   String user=jdbc.queryForObject("SELECT current_user",String.class);
   Boolean restricted=jdbc.queryForObject(
    "SELECT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolinherit "+
    "AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication FROM pg_roles WHERE rolname=current_user",Boolean.class);
   if(!ROLE.equals(user)||!Boolean.TRUE.equals(restricted))throw new WorkflowViolation("database_role_denied");
   jdbc.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,actor.cell().toString());
   jdbc.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,actor.facility().toString());
   return operation.get();
  }));
 }
 static String digest(String value){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));}
  catch(NoSuchAlgorithmException e){throw new IllegalStateException("sha256_unavailable");}
 }
 static String hashParts(Object...values){
  StringBuilder b=new StringBuilder();
  for(Object o:values){String v=o==null?"\u0000":String.valueOf(o);b.append(v.length()).append(':').append(v);}
  return digest(b.toString());
 }
 private record Prior(String type,UUID id){}
 /** Idempotency: the same key with the same request replays the first result; the same key with a different request is refused. */
 private Prior start(OperationWorkflow.Actor a,UUID cmd,String hash){
  if(cmd==null)throw new WorkflowViolation("idempotency_key_required");
  jdbc.update("INSERT INTO medicuria_operations.m27_certificate_commands(cell_id,facility_id,actor_id,command_id,request_sha256) "+
   "VALUES(?,?,?,?,?) ON CONFLICT(cell_id,facility_id,actor_id,command_id) DO NOTHING",a.cell(),a.facility(),a.actor(),cmd,hash);
  var row=jdbc.queryForMap("SELECT request_sha256,result_type,result_id FROM medicuria_operations.m27_certificate_commands "+
   "WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? FOR UPDATE",a.cell(),a.facility(),a.actor(),cmd);
  if(!hash.equals(String.valueOf(row.get("request_sha256")).trim()))throw new WorkflowViolation("idempotency_collision");
  return row.get("result_id")==null?null:new Prior((String)row.get("result_type"),(UUID)row.get("result_id"));
 }
 private void finish(OperationWorkflow.Actor a,UUID cmd,String type,UUID id){
  if(jdbc.update("UPDATE medicuria_operations.m27_certificate_commands SET result_type=?,result_id=? "+
   "WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? AND result_id IS NULL",type,id,a.cell(),a.facility(),a.actor(),cmd)!=1)
   throw new WorkflowViolation("idempotency_collision");
 }
 private static void expect(Prior p,String type){if(!type.equals(p.type()))throw new WorkflowViolation("idempotency_collision");}
 /** Audit row plus outbox event. The payload carries identifiers and codes only: never a cause of death or a diagnosis. */
 private void event(OperationWorkflow.Actor a,UUID cmd,String subjectType,UUID subject,String action,String details,Map<String,Object> payload){
  UUID evt=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_operations.m27_certificate_audit_events(event_id,cell_id,facility_id,subject_type,subject_id,action,actor_id,command_id,details_sha256) "+
   "VALUES(?,?,?,?,?,?,?,?,?)",evt,a.cell(),a.facility(),subjectType,subject,action,a.actor(),cmd,digest(details));
  Map<String,Object> body=new LinkedHashMap<>(payload);
  body.put("module","M27");body.put("subjectType",subjectType);body.put("subjectId",subject.toString());body.put("action",action);
  jdbc.update("INSERT INTO medicuria_operations.m27_certificate_outbox(event_id,cell_id,facility_id,event_type,payload) VALUES(?,?,?,?,?::jsonb)",
   evt,a.cell(),a.facility(),subjectType+"_"+action,json.writeValueAsString(body));
 }
 private static String text(String v,int max,String error){
  if(v==null)return null;
  String s=v.strip();
  if(s.isEmpty())return null;
  if(s.length()>max)throw new WorkflowViolation(error);
  for(int i=0;i<s.length();i++){char c=s.charAt(i);if(Character.isISOControl(c)&&c!='\n')throw new WorkflowViolation(error);}
  return s;
 }
 private static String icd(String v){
  if(v==null||v.isBlank())return null;
  String s=v.strip().toUpperCase(Locale.ROOT);
  if(!ICD10.matcher(s).matches())throw new WorkflowViolation("invalid_icd10_format");
  return s;
 }
 private static String coded(String v,List<String> allowed,String error){
  if(v==null||!allowed.contains(v))throw new WorkflowViolation(error);
  return v;
 }
 private static Timestamp ts(Instant i){return i==null?null:Timestamp.from(i);}
 private static Instant instant(ResultSet rs,String col)throws SQLException{var t=rs.getTimestamp(col);return t==null?null:t.toInstant();}

 // ------------------------------------------------------------------ death certificate (MCCD)
 private record Mccd(Instant deathAt,String place,String placeDetail,String manner,List<CauseLine> causes,String contributing,
  boolean autopsyRequested,boolean autopsyPerformed,String pregnancy,String amendmentReason){}
 private static Mccd validate(DeathCertificateRequest r,boolean amendment){
  if(r==null)throw new WorkflowViolation("invalid_death_certificate");
  if(r.deathAt()==null)throw new WorkflowViolation("death_time_required");
  if(r.deathAt().isAfter(Instant.now().plus(5,ChronoUnit.MINUTES)))throw new WorkflowViolation("death_time_in_future");
  String place=coded(r.placeOfDeath(),PLACES,"invalid_place_of_death");
  String manner=coded(r.manner(),MANNERS,"invalid_manner_of_death");
  String pregnancy=coded(r.pregnancyStatus(),PREGNANCY,"invalid_pregnancy_status");
  if(r.autopsyRequested()==null||r.autopsyPerformed()==null)throw new WorkflowViolation("autopsy_status_required");
  List<CauseLine> in=r.causes()==null?List.of():r.causes();
  if(in.isEmpty())throw new WorkflowViolation("immediate_cause_required");
  if(in.size()>4)throw new WorkflowViolation("invalid_cause_chain");
  List<CauseLine> causes=new ArrayList<>();
  for(CauseLine c:in){
   if(c==null)throw new WorkflowViolation("invalid_cause_chain");
   String t=text(c.text(),500,"invalid_cause_chain");
   if(t==null)throw new WorkflowViolation(causes.isEmpty()?"immediate_cause_required":"invalid_cause_chain");
   causes.add(new CauseLine(t,text(c.interval(),60,"invalid_cause_chain"),icd(c.icd10())));
  }
  String reason=text(r.amendmentReason(),1000,"invalid_amendment_reason");
  if(amendment&&reason==null)throw new WorkflowViolation("amendment_reason_required");
  if(!amendment&&reason!=null)throw new WorkflowViolation("invalid_amendment_reason");
  return new Mccd(r.deathAt(),place,text(r.placeDetail(),300,"invalid_place_of_death"),manner,List.copyOf(causes),
   text(r.contributingConditions(),1000,"invalid_contributing_conditions"),r.autopsyRequested(),r.autopsyPerformed(),pregnancy,reason);
 }
 private static String contentHash(Mccd m){
  List<Object> parts=new ArrayList<>(List.of(m.deathAt().toString(),m.place(),Objects.toString(m.placeDetail(),""),m.manner()));
  for(CauseLine c:m.causes()){parts.add(c.text());parts.add(Objects.toString(c.interval(),""));parts.add(Objects.toString(c.icd10(),""));}
  parts.add("|");parts.add(Objects.toString(m.contributing(),""));parts.add(m.autopsyRequested());parts.add(m.autopsyPerformed());
  parts.add(m.pregnancy());parts.add(Objects.toString(m.amendmentReason(),""));
  return hashParts(parts.toArray());
 }
 private static String cause(List<CauseLine> c,int i,int field){
  if(i>=c.size())return null;
  return switch(field){case 0->c.get(i).text();case 1->c.get(i).interval();default->c.get(i).icd10();};
 }
 private void insertDeath(OperationWorkflow.Actor a,UUID id,UUID caseId,UUID decedent,int version,UUID previous,Mccd m){
  var c=m.causes();
  jdbc.update("INSERT INTO medicuria_operations.m27_death_certificates(cell_id,facility_id,certificate_id,case_id,decedent_ref,version_no,"+
   "previous_certificate_id,amendment_reason,death_at,place_of_death,place_detail,manner,cause_a,interval_a,icd_a,cause_b,interval_b,icd_b,"+
   "cause_c,interval_c,icd_c,cause_d,interval_d,icd_d,contributing_conditions,autopsy_requested,autopsy_performed,pregnancy_status,"+
   "certifier_id,content_sha256) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
   a.cell(),a.facility(),id,caseId,decedent,version,previous,m.amendmentReason(),ts(m.deathAt()),m.place(),m.placeDetail(),m.manner(),
   cause(c,0,0),cause(c,0,1),cause(c,0,2),cause(c,1,0),cause(c,1,1),cause(c,1,2),cause(c,2,0),cause(c,2,1),cause(c,2,2),
   cause(c,3,0),cause(c,3,1),cause(c,3,2),m.contributing(),m.autopsyRequested(),m.autopsyPerformed(),m.pregnancy(),a.actor(),contentHash(m));
 }
 private static String requestHash(String op,Object key,Mccd m){return hashParts(op,key,contentHash(m));}
 public DeathCertificateView draftDeathCertificate(OperationWorkflow.Actor a,UUID caseId,UUID cmd,DeathCertificateRequest req){
  a.require(CERTIFY);
  if(caseId==null)throw new WorkflowViolation("missing_required_identifier");
  if(cmd==null)throw new WorkflowViolation("idempotency_key_required");
  Mccd m=validate(req,false);
  String hash=requestHash("MCCD_DRAFT",caseId,m);
  return scoped(a,()->{
   Prior p=start(a,cmd,hash);
   if(p!=null){expect(p,"DEATH_CERTIFICATE");return deathView(a,p.id());}
   var cases=jdbc.query("SELECT decedent_ref FROM medicuria_operations.mortuary_cases WHERE cell_id=? AND facility_id=? AND case_id=? FOR UPDATE",
    (rs,i)->rs.getObject("decedent_ref",UUID.class),a.cell(),a.facility(),caseId);
   if(cases.size()!=1)throw new WorkflowViolation("not_found");
   Long existing=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m27_death_certificates WHERE cell_id=? AND facility_id=? AND case_id=?",
    Long.class,a.cell(),a.facility(),caseId);
   if(existing!=null&&existing>0)throw new WorkflowViolation("death_certificate_exists");
   UUID id=UUID.randomUUID();
   insertDeath(a,id,caseId,cases.getFirst(),1,null,m);
   event(a,cmd,"DEATH_CERTIFICATE",id,"DRAFTED",hash,Map.of("caseId",caseId.toString(),"versionNo",1,"manner",m.manner(),
    "referralRequired",REFERRAL_MANNERS.contains(m.manner())));
   finish(a,cmd,"DEATH_CERTIFICATE",id);
   return deathView(a,id);
  });
 }
 /** A correction of a SIGNED, current certificate: a new DRAFT version linked to it. The previous version stays as it was signed. */
 public DeathCertificateView amendDeathCertificate(OperationWorkflow.Actor a,UUID certificateId,UUID cmd,DeathCertificateRequest req){
  a.require(CERTIFY);
  if(certificateId==null)throw new WorkflowViolation("missing_required_identifier");
  if(cmd==null)throw new WorkflowViolation("idempotency_key_required");
  Mccd m=validate(req,true);
  String hash=requestHash("MCCD_AMEND",certificateId,m);
  return scoped(a,()->{
   Prior p=start(a,cmd,hash);
   if(p!=null){expect(p,"DEATH_CERTIFICATE");return deathView(a,p.id());}
   var prev=lockDeath(a,certificateId);
   if(!"SIGNED".equals(prev.get("status")))throw new WorkflowViolation("certificate_not_signed");
   if(hasSuccessor(a,certificateId))throw new WorkflowViolation("certificate_superseded");
   UUID caseId=(UUID)prev.get("case_id");
   jdbc.queryForList("SELECT 1 FROM medicuria_operations.mortuary_cases WHERE cell_id=? AND facility_id=? AND case_id=? FOR UPDATE",a.cell(),a.facility(),caseId);
   UUID id=UUID.randomUUID();
   int version=((Number)prev.get("version_no")).intValue()+1;
   insertDeath(a,id,caseId,(UUID)prev.get("decedent_ref"),version,certificateId,m);
   event(a,cmd,"DEATH_CERTIFICATE",id,"AMENDED",hash,Map.of("caseId",caseId.toString(),"versionNo",version,
    "previousCertificateId",certificateId.toString(),"manner",m.manner(),"referralRequired",REFERRAL_MANNERS.contains(m.manner())));
   finish(a,cmd,"DEATH_CERTIFICATE",id);
   return deathView(a,id);
  });
 }
 public DeathCertificateView signDeathCertificate(OperationWorkflow.Actor a,UUID certificateId,UUID cmd){
  a.require(CERTIFY);
  if(certificateId==null)throw new WorkflowViolation("missing_required_identifier");
  if(cmd==null)throw new WorkflowViolation("idempotency_key_required");
  String hash=hashParts("MCCD_SIGN",certificateId);
  return scoped(a,()->{
   Prior p=start(a,cmd,hash);
   if(p!=null){expect(p,"DEATH_CERTIFICATE");return deathView(a,p.id());}
   var row=lockDeath(a,certificateId);
   if(!"DRAFT".equals(row.get("status")))throw new WorkflowViolation("certificate_already_signed");
   if(!a.actor().equals(row.get("certifier_id")))throw new WorkflowViolation("certifier_must_sign");
   jdbc.update("UPDATE medicuria_operations.m27_death_certificates SET status='SIGNED',signed_by=?,signed_at=clock_timestamp() "+
    "WHERE cell_id=? AND facility_id=? AND certificate_id=? AND status='DRAFT'",a.actor(),a.cell(),a.facility(),certificateId);
   event(a,cmd,"DEATH_CERTIFICATE",certificateId,"SIGNED",hash+row.get("content_sha256"),Map.of("caseId",row.get("case_id").toString(),
    "versionNo",row.get("version_no"),"manner",row.get("manner"),"referralRequired",row.get("referral_required")));
   finish(a,cmd,"DEATH_CERTIFICATE",certificateId);
   return deathView(a,certificateId);
  });
 }
 /** Records the coroner / police referral reference that an unnatural or uninvestigated death needs before handover. */
 public DeathCertificateView recordReferral(OperationWorkflow.Actor a,UUID certificateId,UUID cmd,ReferralRequest req){
  if(!a.permissions().contains(CERTIFY))a.require("m27:review");
  if(certificateId==null)throw new WorkflowViolation("missing_required_identifier");
  if(cmd==null)throw new WorkflowViolation("idempotency_key_required");
  if(req==null)throw new WorkflowViolation("invalid_referral");
  String kind=coded(req.authorityKind(),REFERRAL_AUTHORITIES,"invalid_referral");
  String ref=req.referralRef()==null?null:req.referralRef().strip();
  if(ref==null||!REF.matcher(ref).matches())throw new WorkflowViolation("invalid_referral");
  String hash=hashParts("MCCD_REFERRAL",certificateId,kind,ref);
  return scoped(a,()->{
   Prior p=start(a,cmd,hash);
   if(p!=null){expect(p,"DEATH_REFERRAL");return deathView(a,certificateId);}
   var row=lockDeath(a,certificateId);
   if(!"SIGNED".equals(row.get("status")))throw new WorkflowViolation("certificate_not_signed");
   if(hasSuccessor(a,certificateId))throw new WorkflowViolation("certificate_superseded");
   if(!Boolean.TRUE.equals(row.get("referral_required")))throw new WorkflowViolation("referral_not_required");
   UUID caseId=(UUID)row.get("case_id");
   Long dup=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m27_death_referrals WHERE cell_id=? AND facility_id=? AND case_id=? "+
    "AND authority_kind=? AND referral_ref=?",Long.class,a.cell(),a.facility(),caseId,kind,ref);
   if(dup!=null&&dup>0)throw new WorkflowViolation("referral_already_recorded");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.m27_death_referrals(cell_id,facility_id,referral_id,case_id,certificate_id,authority_kind,referral_ref,recorded_by) "+
    "VALUES(?,?,?,?,?,?,?,?)",a.cell(),a.facility(),id,caseId,certificateId,kind,ref,a.actor());
   event(a,cmd,"DEATH_REFERRAL",id,"RECORDED",hash,Map.of("caseId",caseId.toString(),"certificateId",certificateId.toString(),"authorityKind",kind));
   finish(a,cmd,"DEATH_REFERRAL",id);
   return deathView(a,certificateId);
  });
 }
 public DeathCertificateView deathCertificate(OperationWorkflow.Actor a,UUID certificateId){
  a.require("m27:read");
  if(certificateId==null)throw new WorkflowViolation("missing_required_identifier");
  return scoped(a,()->deathView(a,certificateId));
 }
 /** Every version of the case's certificate, newest first. Empty when none has been drafted. */
 public List<DeathCertificateView> deathCertificatesOfCase(OperationWorkflow.Actor a,UUID caseId){
  a.require("m27:read");
  if(caseId==null)throw new WorkflowViolation("missing_required_identifier");
  return scoped(a,()->{
   Long n=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.mortuary_cases WHERE cell_id=? AND facility_id=? AND case_id=?",
    Long.class,a.cell(),a.facility(),caseId);
   if(n==null||n!=1)throw new WorkflowViolation("not_found");
   List<UUID> ids=jdbc.query("SELECT certificate_id FROM medicuria_operations.m27_death_certificates WHERE cell_id=? AND facility_id=? AND case_id=? "+
    "ORDER BY version_no DESC",(rs,i)->rs.getObject("certificate_id",UUID.class),a.cell(),a.facility(),caseId);
   List<DeathCertificateView> out=new ArrayList<>();
   for(UUID id:ids)out.add(deathView(a,id));
   return out;
  });
 }
 /**
  * Release fence used by the mortuary HANDOVER: true when the case's latest SIGNED certificate names a manner that needs a coroner or
  * police referral and no referral reference is recorded. Must run inside the caller's scoped transaction.
  */
 public static boolean referralOutstanding(JdbcTemplate jdbc,UUID cell,UUID facility,UUID caseId){
  Boolean b=jdbc.queryForObject("SELECT COALESCE((SELECT d.referral_required FROM medicuria_operations.m27_death_certificates d "+
   "WHERE d.cell_id=? AND d.facility_id=? AND d.case_id=? AND d.status='SIGNED' ORDER BY d.version_no DESC LIMIT 1),false) "+
   "AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m27_death_referrals r WHERE r.cell_id=? AND r.facility_id=? AND r.case_id=?)",
   Boolean.class,cell,facility,caseId,cell,facility,caseId);
  return Boolean.TRUE.equals(b);
 }
 private Map<String,Object> lockDeath(OperationWorkflow.Actor a,UUID id){
  var rows=jdbc.queryForList("SELECT * FROM medicuria_operations.m27_death_certificates WHERE cell_id=? AND facility_id=? AND certificate_id=? FOR UPDATE",
   a.cell(),a.facility(),id);
  if(rows.size()!=1)throw new WorkflowViolation("not_found");
  return rows.getFirst();
 }
 private boolean hasSuccessor(OperationWorkflow.Actor a,UUID id){
  Long n=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m27_death_certificates WHERE cell_id=? AND facility_id=? AND previous_certificate_id=?",
   Long.class,a.cell(),a.facility(),id);
  return n!=null&&n>0;
 }
 private DeathCertificateView deathView(OperationWorkflow.Actor a,UUID id){
  var found=jdbc.query("SELECT d.*,NOT EXISTS(SELECT 1 FROM medicuria_operations.m27_death_certificates s WHERE s.cell_id=d.cell_id "+
   "AND s.facility_id=d.facility_id AND s.previous_certificate_id=d.certificate_id) AS is_current "+
   "FROM medicuria_operations.m27_death_certificates d WHERE d.cell_id=? AND d.facility_id=? AND d.certificate_id=?",(rs,i)->{
    List<CauseLine> causes=new ArrayList<>();
    for(String k:List.of("a","b","c","d")){
     String t=rs.getString("cause_"+k);
     if(t!=null)causes.add(new CauseLine(t,rs.getString("interval_"+k),rs.getString("icd_"+k)));
    }
    return new Object[]{rs.getObject("case_id",UUID.class),rs.getObject("decedent_ref",UUID.class),rs.getInt("version_no"),
     rs.getObject("previous_certificate_id",UUID.class),rs.getString("amendment_reason"),rs.getString("status"),rs.getBoolean("is_current"),
     instant(rs,"death_at"),rs.getString("place_of_death"),rs.getString("place_detail"),rs.getString("manner"),List.copyOf(causes),
     rs.getString("contributing_conditions"),rs.getBoolean("autopsy_requested"),rs.getBoolean("autopsy_performed"),rs.getString("pregnancy_status"),
     rs.getBoolean("referral_required"),rs.getObject("certifier_id",UUID.class),rs.getObject("signed_by",UUID.class),instant(rs,"signed_at"),
     instant(rs,"created_at"),rs.getString("content_sha256").trim()};
   },a.cell(),a.facility(),id);
  if(found.size()!=1)throw new WorkflowViolation("not_found");
  Object[] r=found.getFirst();
  UUID caseId=(UUID)r[0];
  List<ReferralView> referrals=jdbc.query("SELECT referral_id,authority_kind,referral_ref,recorded_by,recorded_at FROM medicuria_operations.m27_death_referrals "+
   "WHERE cell_id=? AND facility_id=? AND case_id=? ORDER BY recorded_at,referral_id",(rs,i)->new ReferralView(rs.getObject("referral_id",UUID.class),
    rs.getString("authority_kind"),rs.getString("referral_ref"),rs.getObject("recorded_by",UUID.class),instant(rs,"recorded_at")),a.cell(),a.facility(),caseId);
  boolean blocked=referralOutstanding(jdbc,a.cell(),a.facility(),caseId);
  @SuppressWarnings("unchecked") List<CauseLine> causes=(List<CauseLine>)r[11];
  return new DeathCertificateView(id,caseId,(UUID)r[1],(Integer)r[2],(UUID)r[3],(String)r[4],(String)r[5],(Boolean)r[6],(Instant)r[7],
   (String)r[8],(String)r[9],(String)r[10],causes,(String)r[12],(Boolean)r[13],(Boolean)r[14],(String)r[15],(Boolean)r[16],referrals,blocked,
   (UUID)r[17],(UUID)r[18],(Instant)r[19],(Instant)r[20],(String)r[21]);
 }

 // ------------------------------------------------------------------ medical certificate / sick note
 private record Sick(UUID patient,UUID encounter,String kind,LocalDate from,LocalDate to,String extension,String diagnosis,String icd,
  boolean disclose,String remarks){}
 private static Sick validate(MedicalCertificateRequest r){
  if(r==null)throw new WorkflowViolation("invalid_medical_certificate");
  if(r.patientRef()==null)throw new WorkflowViolation("missing_required_identifier");
  String kind=coded(r.kind(),MEDICAL_KINDS,"invalid_certificate_kind");
  if(r.validFrom()==null)throw new WorkflowViolation("certificate_period_required");
  LocalDate to=r.validTo();
  if("UNFIT_FOR_WORK".equals(kind)&&to==null)throw new WorkflowViolation("certificate_period_required");
  if(to!=null&&to.isBefore(r.validFrom()))throw new WorkflowViolation("invalid_certificate_period");
  String extension=text(r.extensionReason(),1000,"invalid_extension_reason");
  if(to!=null){
   long days=ChronoUnit.DAYS.between(r.validFrom(),to)+1;
   if(days>MAX_DAYS)throw new WorkflowViolation("certificate_period_too_long");
   if(days>MAX_DAYS_WITHOUT_REASON&&extension==null)throw new WorkflowViolation("extension_reason_required");
  }
  return new Sick(r.patientRef(),r.encounterRef(),kind,r.validFrom(),to,extension,text(r.diagnosis(),500,"invalid_diagnosis"),
   icd(r.diagnosisIcd10()),Boolean.TRUE.equals(r.discloseDiagnosis()),text(r.remarks(),1000,"invalid_remarks"));
 }
 private static String contentHash(Sick s){
  return hashParts("SICK",s.patient(),s.encounter(),s.kind(),s.from(),s.to(),s.extension(),s.diagnosis(),s.icd(),s.disclose(),s.remarks());
 }
 public MedicalCertificateView createMedicalCertificate(OperationWorkflow.Actor a,UUID cmd,MedicalCertificateRequest req){
  a.require(CERTIFY);
  if(cmd==null)throw new WorkflowViolation("idempotency_key_required");
  Sick s=validate(req);
  String content=contentHash(s),hash=hashParts("SICK_CREATE",content);
  return scoped(a,()->{
   Prior p=start(a,cmd,hash);
   if(p!=null){expect(p,"MEDICAL_CERTIFICATE");return medicalView(a,p.id());}
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.m27_medical_certificates(cell_id,facility_id,certificate_id,patient_ref,encounter_ref,kind,valid_from,"+
    "valid_to,extension_reason,diagnosis,diagnosis_icd,disclose_diagnosis,remarks,certifier_id,content_sha256) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),id,s.patient(),s.encounter(),s.kind(),java.sql.Date.valueOf(s.from()),s.to()==null?null:java.sql.Date.valueOf(s.to()),
    s.extension(),s.diagnosis(),s.icd(),s.disclose(),s.remarks(),a.actor(),content);
   event(a,cmd,"MEDICAL_CERTIFICATE",id,"DRAFTED",hash,Map.of("patientRef",s.patient().toString(),"kind",s.kind()));
   finish(a,cmd,"MEDICAL_CERTIFICATE",id);
   return medicalView(a,id);
  });
 }
 public MedicalCertificateView signMedicalCertificate(OperationWorkflow.Actor a,UUID id,UUID cmd){
  a.require(CERTIFY);
  if(id==null)throw new WorkflowViolation("missing_required_identifier");
  if(cmd==null)throw new WorkflowViolation("idempotency_key_required");
  String hash=hashParts("SICK_SIGN",id);
  return scoped(a,()->{
   Prior p=start(a,cmd,hash);
   if(p!=null){expect(p,"MEDICAL_CERTIFICATE");return medicalView(a,p.id());}
   var row=lockMedical(a,id);
   if(!"DRAFT".equals(row.get("status")))throw new WorkflowViolation("certificate_already_signed");
   if(!a.actor().equals(row.get("certifier_id")))throw new WorkflowViolation("certifier_must_sign");
   jdbc.update("UPDATE medicuria_operations.m27_medical_certificates SET status='SIGNED',signed_by=?,signed_at=clock_timestamp() "+
    "WHERE cell_id=? AND facility_id=? AND certificate_id=? AND status='DRAFT'",a.actor(),a.cell(),a.facility(),id);
   event(a,cmd,"MEDICAL_CERTIFICATE",id,"SIGNED",hash+row.get("content_sha256"),Map.of("patientRef",row.get("patient_ref").toString(),"kind",row.get("kind")));
   finish(a,cmd,"MEDICAL_CERTIFICATE",id);
   return medicalView(a,id);
  });
 }
 public MedicalCertificateView voidMedicalCertificate(OperationWorkflow.Actor a,UUID id,UUID cmd,VoidRequest req){
  a.require(CERTIFY);
  if(id==null)throw new WorkflowViolation("missing_required_identifier");
  if(cmd==null)throw new WorkflowViolation("idempotency_key_required");
  String reason=req==null?null:text(req.reason(),1000,"void_reason_required");
  if(reason==null)throw new WorkflowViolation("void_reason_required");
  String hash=hashParts("SICK_VOID",id,reason);
  return scoped(a,()->{
   Prior p=start(a,cmd,hash);
   if(p!=null){expect(p,"MEDICAL_CERTIFICATE");return medicalView(a,p.id());}
   var row=lockMedical(a,id);
   if(!"SIGNED".equals(row.get("status")))throw new WorkflowViolation("certificate_not_signed");
   jdbc.update("UPDATE medicuria_operations.m27_medical_certificates SET status='VOIDED',voided_by=?,voided_at=clock_timestamp(),void_reason=? "+
    "WHERE cell_id=? AND facility_id=? AND certificate_id=? AND status='SIGNED'",a.actor(),reason,a.cell(),a.facility(),id);
   event(a,cmd,"MEDICAL_CERTIFICATE",id,"VOIDED",hash,Map.of("patientRef",row.get("patient_ref").toString()));
   finish(a,cmd,"MEDICAL_CERTIFICATE",id);
   return medicalView(a,id);
  });
 }
 public MedicalCertificateView medicalCertificate(OperationWorkflow.Actor a,UUID id){
  a.require("m27:read");
  if(id==null)throw new WorkflowViolation("missing_required_identifier");
  return scoped(a,()->medicalView(a,id));
 }
 public List<MedicalCertificateView> medicalCertificatesOfPatient(OperationWorkflow.Actor a,UUID patientRef){
  a.require("m27:read");
  if(patientRef==null)throw new WorkflowViolation("missing_required_identifier");
  return scoped(a,()->{
   List<UUID> ids=jdbc.query("SELECT certificate_id FROM medicuria_operations.m27_medical_certificates WHERE cell_id=? AND facility_id=? AND patient_ref=? "+
    "ORDER BY created_at DESC,certificate_id LIMIT 200",(rs,i)->rs.getObject("certificate_id",UUID.class),a.cell(),a.facility(),patientRef);
   List<MedicalCertificateView> out=new ArrayList<>();
   for(UUID id:ids)out.add(medicalView(a,id));
   return out;
  });
 }
 private Map<String,Object> lockMedical(OperationWorkflow.Actor a,UUID id){
  var rows=jdbc.queryForList("SELECT * FROM medicuria_operations.m27_medical_certificates WHERE cell_id=? AND facility_id=? AND certificate_id=? FOR UPDATE",
   a.cell(),a.facility(),id);
  if(rows.size()!=1)throw new WorkflowViolation("not_found");
  return rows.getFirst();
 }
 private MedicalCertificateView medicalView(OperationWorkflow.Actor a,UUID id){
  var found=jdbc.query("SELECT * FROM medicuria_operations.m27_medical_certificates WHERE cell_id=? AND facility_id=? AND certificate_id=?",(rs,i)->{
   LocalDate from=rs.getDate("valid_from").toLocalDate();
   var t=rs.getDate("valid_to");
   LocalDate to=t==null?null:t.toLocalDate();
   return new MedicalCertificateView(id,rs.getObject("patient_ref",UUID.class),rs.getObject("encounter_ref",UUID.class),rs.getString("kind"),from,to,
    to==null?1:ChronoUnit.DAYS.between(from,to)+1,rs.getString("extension_reason"),rs.getString("diagnosis"),rs.getString("diagnosis_icd"),
    rs.getBoolean("disclose_diagnosis"),rs.getString("remarks"),rs.getString("status"),rs.getObject("certifier_id",UUID.class),
    rs.getObject("signed_by",UUID.class),instant(rs,"signed_at"),rs.getObject("voided_by",UUID.class),instant(rs,"voided_at"),
    rs.getString("void_reason"),instant(rs,"created_at"),rs.getString("content_sha256").trim());
  },a.cell(),a.facility(),id);
  if(found.size()!=1)throw new WorkflowViolation("not_found");
  return found.getFirst();
 }

 // ------------------------------------------------------------------ print templates (maker-checker, ship empty)
 public TemplateView createTemplate(OperationWorkflow.Actor a,UUID cmd,TemplateRequest req){
  a.require("m27:evidence_configure");
  if(cmd==null)throw new WorkflowViolation("idempotency_key_required");
  if(req==null)throw new WorkflowViolation("invalid_print_template");
  String code=coded(req.docCode(),CertificateRender.DOC_CODES,"invalid_print_template");
  String locale=coded(req.locale(),List.of("en","fr"),"invalid_locale");
  String issuer=text(req.issuerName(),240,"invalid_print_template");
  if(issuer==null)throw new WorkflowViolation("invalid_print_template");
  String address=text(req.issuerAddress(),500,"invalid_print_template"),footer=text(req.footerText(),2000,"invalid_print_template");
  String legal=text(req.legalNoticeText(),4000,"invalid_print_template");
  String hash=hashParts("TEMPLATE_CREATE",code,locale,issuer,address,footer,legal);
  return scoped(a,()->{
   Prior p=start(a,cmd,hash);
   if(p!=null){expect(p,"PRINT_TEMPLATE");return templateView(a,p.id());}
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.m27_print_templates(cell_id,facility_id,template_id,doc_code,locale,issuer_name,issuer_address,footer_text,"+
    "legal_notice_text,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)",a.cell(),a.facility(),id,code,locale,issuer,address,footer,legal,a.actor());
   event(a,cmd,"PRINT_TEMPLATE",id,"CREATED",hash,Map.of("docCode",code,"locale",locale));
   finish(a,cmd,"PRINT_TEMPLATE",id);
   return templateView(a,id);
  });
 }
 public TemplateView approveTemplate(OperationWorkflow.Actor a,UUID id,UUID cmd){
  a.require("m27:evidence_configure");
  if(id==null)throw new WorkflowViolation("missing_required_identifier");
  if(cmd==null)throw new WorkflowViolation("idempotency_key_required");
  String hash=hashParts("TEMPLATE_APPROVE",id);
  return scoped(a,()->{
   Prior p=start(a,cmd,hash);
   if(p!=null){expect(p,"PRINT_TEMPLATE");return templateView(a,p.id());}
   var t=lockTemplate(a,id);
   if(!"DRAFT".equals(t.get("status")))throw new WorkflowViolation("invalid_state_transition");
   if(a.actor().equals(t.get("created_by")))throw new WorkflowViolation("maker_checker_denied");
   Long active=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m27_print_templates WHERE cell_id=? AND facility_id=? AND doc_code=? AND locale=? AND status='ACTIVE'",
    Long.class,a.cell(),a.facility(),t.get("doc_code"),String.valueOf(t.get("locale")).trim());
   if(active!=null&&active>0)throw new WorkflowViolation("template_active_exists");
   jdbc.update("UPDATE medicuria_operations.m27_print_templates SET status='ACTIVE',approved_by=?,approved_at=clock_timestamp() "+
    "WHERE cell_id=? AND facility_id=? AND template_id=? AND status='DRAFT'",a.actor(),a.cell(),a.facility(),id);
   event(a,cmd,"PRINT_TEMPLATE",id,"APPROVED",hash,Map.of());
   finish(a,cmd,"PRINT_TEMPLATE",id);
   return templateView(a,id);
  });
 }
 public TemplateView retireTemplate(OperationWorkflow.Actor a,UUID id,UUID cmd){
  a.require("m27:evidence_configure");
  if(id==null)throw new WorkflowViolation("missing_required_identifier");
  if(cmd==null)throw new WorkflowViolation("idempotency_key_required");
  String hash=hashParts("TEMPLATE_RETIRE",id);
  return scoped(a,()->{
   Prior p=start(a,cmd,hash);
   if(p!=null){expect(p,"PRINT_TEMPLATE");return templateView(a,p.id());}
   var t=lockTemplate(a,id);
   if(!"ACTIVE".equals(t.get("status")))throw new WorkflowViolation("invalid_state_transition");
   jdbc.update("UPDATE medicuria_operations.m27_print_templates SET status='RETIRED',retired_at=clock_timestamp() "+
    "WHERE cell_id=? AND facility_id=? AND template_id=? AND status='ACTIVE'",a.cell(),a.facility(),id);
   event(a,cmd,"PRINT_TEMPLATE",id,"RETIRED",hash,Map.of());
   finish(a,cmd,"PRINT_TEMPLATE",id);
   return templateView(a,id);
  });
 }
 public List<TemplateView> templates(OperationWorkflow.Actor a){
  a.require("m27:read");
  return scoped(a,()->jdbc.query("SELECT * FROM medicuria_operations.m27_print_templates WHERE cell_id=? AND facility_id=? ORDER BY created_at DESC,template_id LIMIT 200",
   (rs,i)->templateRow(a,rs),a.cell(),a.facility()));
 }
 private Map<String,Object> lockTemplate(OperationWorkflow.Actor a,UUID id){
  var rows=jdbc.queryForList("SELECT * FROM medicuria_operations.m27_print_templates WHERE cell_id=? AND facility_id=? AND template_id=? FOR UPDATE",a.cell(),a.facility(),id);
  if(rows.size()!=1)throw new WorkflowViolation("not_found");
  return rows.getFirst();
 }
 private static TemplateView templateRow(OperationWorkflow.Actor a,ResultSet rs)throws SQLException{
  UUID creator=rs.getObject("created_by",UUID.class);
  return new TemplateView(rs.getObject("template_id",UUID.class),rs.getString("doc_code"),rs.getString("locale").trim(),rs.getString("issuer_name"),
   rs.getString("issuer_address"),rs.getString("footer_text"),rs.getString("legal_notice_text"),rs.getString("status"),creator,
   rs.getObject("approved_by",UUID.class),a.actor().equals(creator));
 }
 private TemplateView templateView(OperationWorkflow.Actor a,UUID id){
  var rows=jdbc.query("SELECT * FROM medicuria_operations.m27_print_templates WHERE cell_id=? AND facility_id=? AND template_id=?",(rs,i)->templateRow(a,rs),
   a.cell(),a.facility(),id);
  if(rows.size()!=1)throw new WorkflowViolation("not_found");
  return rows.getFirst();
 }

 // ------------------------------------------------------------------ stored, verifiable printouts
 private static String locale(String l){return coded(l,List.of("en","fr"),"invalid_locale");}
 /** Prints the current SIGNED version only. Fails closed (print_template_not_configured) without an approved ACTIVE template. */
 public PrintedView printDeathCertificate(OperationWorkflow.Actor a,UUID certificateId,UUID cmd,PrintRequest req){
  a.require("m27:read");
  if(certificateId==null)throw new WorkflowViolation("missing_required_identifier");
  if(cmd==null)throw new WorkflowViolation("idempotency_key_required");
  String loc=locale(req==null?null:req.locale());
  if(req.copy()!=null&&!"FULL".equals(req.copy()))throw new WorkflowViolation("invalid_print_request");
  String hash=hashParts("PRINT_MCCD",certificateId,loc);
  return scoped(a,()->{
   Prior p=start(a,cmd,hash);
   if(p!=null){expect(p,"PRINT_DOCUMENT");return printed(a,p.id());}
   lockDeath(a,certificateId);
   var c=deathView(a,certificateId);
   if(!"SIGNED".equals(c.status()))throw new WorkflowViolation("certificate_not_signed");
   if(!c.current())throw new WorkflowViolation("certificate_superseded");
   var t=activeTemplate(a,"M27-MCCD",loc);
   Map<String,Object> snap=CertificateRender.deathSnapshot(c);
   return store(a,cmd,"M27-MCCD",loc,certificateId,"FULL",t,snap);
  });
 }
 /**
  * Prints a SIGNED (not voided) medical certificate. copy=EMPLOYER (default) leaves the diagnosis out unless the patient agreed to
  * disclose it; copy=FULL is the patient's own copy.
  */
 public PrintedView printMedicalCertificate(OperationWorkflow.Actor a,UUID id,UUID cmd,PrintRequest req){
  a.require("m27:read");
  if(id==null)throw new WorkflowViolation("missing_required_identifier");
  if(cmd==null)throw new WorkflowViolation("idempotency_key_required");
  String loc=locale(req==null?null:req.locale());
  String copy=req.copy()==null?"EMPLOYER":coded(req.copy(),List.of("EMPLOYER","FULL"),"invalid_print_request");
  String hash=hashParts("PRINT_SICK",id,loc,copy);
  return scoped(a,()->{
   Prior p=start(a,cmd,hash);
   if(p!=null){expect(p,"PRINT_DOCUMENT");return printed(a,p.id());}
   lockMedical(a,id);
   var c=medicalView(a,id);
   if("VOIDED".equals(c.status()))throw new WorkflowViolation("certificate_voided");
   if(!"SIGNED".equals(c.status()))throw new WorkflowViolation("certificate_not_signed");
   var t=activeTemplate(a,"M27-MEDCERT",loc);
   return store(a,cmd,"M27-MEDCERT",loc,id,copy,t,CertificateRender.medicalSnapshot(c,"FULL".equals(copy)||c.discloseDiagnosis()));
  });
 }
 private Map<String,Object> activeTemplate(OperationWorkflow.Actor a,String code,String loc){
  var rows=jdbc.queryForList("SELECT * FROM medicuria_operations.m27_print_templates WHERE cell_id=? AND facility_id=? AND doc_code=? AND locale=? AND status='ACTIVE'",
   a.cell(),a.facility(),code,loc);
  if(rows.isEmpty())throw new WorkflowViolation("print_template_not_configured");
  return rows.getFirst();
 }
 private PrintedView store(OperationWorkflow.Actor a,UUID cmd,String code,String loc,UUID source,String copyKind,Map<String,Object> t,Map<String,Object> snapshot){
  Integer prior=jdbc.queryForObject("SELECT COALESCE(max(copy_no),0) FROM medicuria_operations.m27_print_documents WHERE cell_id=? AND facility_id=? "+
   "AND doc_code=? AND source_id=? AND copy_kind=?",Integer.class,a.cell(),a.facility(),code,source,copyKind);
  int copy=(prior==null?0:prior)+1;
  UUID id=UUID.randomUUID();
  String html=CertificateRender.html(code,loc,t,snapshot,id,copy);
  String digest=digest(html);
  jdbc.update("INSERT INTO medicuria_operations.m27_print_documents(cell_id,facility_id,document_id,doc_code,locale,source_id,copy_kind,copy_no,template_id,"+
   "snapshot,body_html,content_digest,generated_by) VALUES(?,?,?,?,?,?,?,?,?,?::jsonb,?,?,?)",a.cell(),a.facility(),id,code,loc,source,copyKind,copy,
   t.get("template_id"),json.writeValueAsString(snapshot),html,digest,a.actor());
  event(a,cmd,"PRINT_DOCUMENT",id,"GENERATED",digest,Map.of("docCode",code,"sourceId",source.toString(),"copyKind",copyKind,"copyNo",copy,"digest",digest));
  finish(a,cmd,"PRINT_DOCUMENT",id);
  return printed(a,id);
 }
 private PrintedView printed(OperationWorkflow.Actor a,UUID id){
  var rows=jdbc.query("SELECT * FROM medicuria_operations.m27_print_documents WHERE cell_id=? AND facility_id=? AND document_id=?",(rs,i)->{
   String d=rs.getString("content_digest").trim();
   int copy=rs.getInt("copy_no");
   return new PrintedView(id,rs.getString("doc_code"),rs.getString("locale").trim(),rs.getObject("source_id",UUID.class),rs.getString("copy_kind"),copy,copy>1,
    d,d.substring(0,16).toUpperCase(Locale.ROOT),rs.getString("body_html"),instant(rs,"generated_at"));
  },a.cell(),a.facility(),id);
  if(rows.size()!=1)throw new WorkflowViolation("not_found");
  return rows.getFirst();
 }
 public PrintedView printedDocument(OperationWorkflow.Actor a,UUID id){
  a.require("m27:read");
  if(id==null)throw new WorkflowViolation("missing_required_identifier");
  return scoped(a,()->printed(a,id));
 }
 /** Staff check of a paper copy: the document number and the 16-character verification code printed on it. No clinical content is returned. */
 public VerifyView verify(OperationWorkflow.Actor a,UUID id,String code){
  a.require("m27:read");
  if(id==null)throw new WorkflowViolation("missing_required_identifier");
  String sig=code==null||code.isBlank()?null:code.strip().toLowerCase(Locale.ROOT);
  if(sig!=null&&!sig.matches("[0-9a-f]{16,64}"))throw new WorkflowViolation("invalid_verification_code");
  return scoped(a,()->{
   var rows=jdbc.queryForList("SELECT doc_code,copy_kind,copy_no,content_digest,generated_at FROM medicuria_operations.m27_print_documents "+
    "WHERE cell_id=? AND facility_id=? AND document_id=?",a.cell(),a.facility(),id);
   if(rows.isEmpty())return new VerifyView("NOT_FOUND",id,null,null,null,null,null);
   var r=rows.getFirst();
   String d=String.valueOf(r.get("content_digest")).trim();
   return new VerifyView(sig==null?"FOUND":d.startsWith(sig)?"VALID":"MISMATCH",id,(String)r.get("doc_code"),(String)r.get("copy_kind"),
    ((Number)r.get("copy_no")).intValue(),d.substring(0,16).toUpperCase(Locale.ROOT),((Timestamp)r.get("generated_at")).toInstant());
  });
 }
}
