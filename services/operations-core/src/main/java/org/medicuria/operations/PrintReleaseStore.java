package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * General print releases (M31, drawing 0-letterhead, V960). Any printed document of any module records a release before its paper is
 * printed: the copy number (1 = ORIGINAL, then COPY 2, 3...) and the verification code carried by the QR in the letterhead footer.
 * Contract: contracts/openapi/medicuria-operations-m31-print-releases-v1.yaml.
 * One transaction writes the release (append-only, it is the audit of the print) and an outbox row with opaque ids only. One command id
 * per intent: a retry after a lost reply returns the same release and number. Any signed-in workforce member may record a release of what
 * they print; the copy number is never chosen by the caller (the database counts it).
 * The public verification answers only: valid or not, kind, title, version, copy number, when, and the facility; never patient data.
 */
@Service
public final class PrintReleaseStore {
 private static final String ROLE="medicuria_operations_runtime";
 private static final char[] B32="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".toCharArray();
 private static final SecureRandom RANDOM=new SecureRandom();
 /**
  * language (en, fr, or both for one bilingual FR + EN sheet) and paper (A4, A5, A6, LETTER, THERMAL_80, THERMAL_58, LABEL) are optional (V1274): the reception desk sends them so
  * the print log shows in which language and on which paper a receipt, card or label was printed. Older callers leave them out.
  */
 public record NewRelease(UUID commandId,String documentKind,String documentRef,Long documentVersion,String documentTitle,String purpose,
  String contentDigest,String language,String paper){
  /** The V960 shape without language and paper, kept for existing callers. */
  public NewRelease(UUID commandId,String documentKind,String documentRef,Long documentVersion,String documentTitle,String purpose,String contentDigest){
   this(commandId,documentKind,documentRef,documentVersion,documentTitle,purpose,contentDigest,null,null);
  }
 }
 /** Paper sizes a desk or ward printer uses; the database check (V1274) holds the same list. */
 private static final Set<String> PAPERS=Set.of("A4","A5","A6","LETTER","THERMAL_80","THERMAL_58","LABEL");
 public record ReleaseView(UUID releaseId,String documentKind,String documentRef,long documentVersion,String documentTitle,int copyNumber,
  String printKind,String purpose,String verificationCode,String verificationPath,UUID printedBy,Instant printedAt,boolean replayed,
  String language,String paper){}
 public record Verification(boolean valid,String documentKind,String documentTitle,Long documentVersion,Integer copyNumber,String printKind,
  Instant printedAt,UUID facilityId,Integer copiesReleased){}

 private final JdbcTemplate jdbc;
 private final TransactionTemplate tx;
 private final JsonMapper json;
 public PrintReleaseStore(JdbcTemplate jdbc,PlatformTransactionManager manager,JsonMapper json,@Value("${medicuria.ops.db-runtime-role}")String role){
  if(!ROLE.equals(role))throw new IllegalStateException("m31_print_release_non_owner_runtime_required");
  this.jdbc=jdbc;this.tx=new TransactionTemplate(manager);this.json=json;
 }
 private <T> T scoped(UUID cell,UUID facility,Supplier<T> op){
  return Objects.requireNonNull(tx.execute(s->{
   String user=jdbc.queryForObject("SELECT current_user",String.class);
   if(!ROLE.equals(user))throw new WorkflowViolation("database_role_denied");
   jdbc.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,cell.toString());
   jdbc.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,facility.toString());
   return op.get();
  }));
 }
 static String verificationPath(UUID cell,UUID facility,String code){return "/verify/print/"+cell+"/"+facility+"/"+code;}
 private static String code(){
  var b=new StringBuilder(32);
  for(int i=0;i<32;i++)b.append(B32[RANDOM.nextInt(32)]);
  return b.toString();
 }
 private static String sha256(String s){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));}
  catch(NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }
 private static String optional(String v,int max){
  if(v==null||v.isBlank())return null;
  String s=v.strip();
  if(s.length()>max||s.chars().anyMatch(c->c<32))throw new WorkflowViolation("invalid_print_release");
  return s;
 }
 private ReleaseView row(ResultSet rs,boolean replayed,UUID cell,UUID facility)throws SQLException{
  String c=rs.getString("verification_code");
  return new ReleaseView(rs.getObject("release_id",UUID.class),rs.getString("document_kind"),rs.getString("document_ref"),rs.getLong("document_version"),
   rs.getString("document_title"),rs.getInt("copy_number"),rs.getString("print_kind"),rs.getString("purpose"),c,verificationPath(cell,facility,c),
   rs.getObject("actor_id",UUID.class),rs.getTimestamp("printed_at").toInstant(),replayed,rs.getString("language"),rs.getString("paper"));
 }
 private static final String COLS="release_id,document_kind,document_ref,document_version,document_title,copy_number,print_kind,purpose,"
  +"verification_code,actor_id,printed_at,request_hash,language,paper";

 /** Records one print of any document and gives its copy number and verification code. Open to every admitted member of staff. */
 public ReleaseView release(OperationWorkflow.Actor a,NewRelease r){
  if(r==null||r.commandId()==null)throw new WorkflowViolation("invalid_print_release");
  String kind=r.documentKind()==null?"":r.documentKind().strip();
  String ref=r.documentRef()==null?"":r.documentRef().strip();
  long version=r.documentVersion()==null?1:r.documentVersion();
  if(!kind.matches("[A-Z][A-Z0-9_]{1,47}")||!ref.matches("[A-Za-z0-9._:-]{1,120}")||version<1)throw new WorkflowViolation("invalid_print_release");
  String title=optional(r.documentTitle(),160),purpose=optional(r.purpose(),300);
  String digest=optional(r.contentDigest(),64);
  if(digest!=null&&!digest.matches("[a-f0-9]{64}"))throw new WorkflowViolation("invalid_print_release");
  // "both" = one bilingual sheet (FR + EN); V1274 allows en, fr and both.
  String language=optional(r.language(),4),paper=optional(r.paper(),16);
  if(language!=null&&!language.equals("en")&&!language.equals("fr")&&!language.equals("both"))throw new WorkflowViolation("invalid_print_release");
  if(paper!=null&&!PAPERS.contains(paper))throw new WorkflowViolation("invalid_print_release");
  // Language and paper join the fingerprint only when sent, so a V960 retry keeps the hash it had before V1274.
  String base=String.join("\u001f",kind,ref,Long.toString(version),Objects.toString(title,""),Objects.toString(purpose,""),Objects.toString(digest,""));
  String hash=sha256(language==null&&paper==null?base:base+"\u001f"+Objects.toString(language,"")+"\u001f"+Objects.toString(paper,""));
  return scoped(a.cell(),a.facility(),()->{
   var prior=jdbc.query("SELECT "+COLS+" FROM medicuria_operations.m31_print_releases WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",
    (rs,n)->{if(!hash.equals(rs.getString("request_hash")))throw new WorkflowViolation("idempotency_collision");return row(rs,true,a.cell(),a.facility());},
    a.cell(),a.facility(),a.actor(),r.commandId());
   if(!prior.isEmpty())return prior.getFirst();
   // One numbering at a time per document: concurrent prints of the same document wait here and get 2, 3, never the same number.
   jdbc.queryForObject("SELECT pg_advisory_xact_lock(hashtextextended(?,0))::text",String.class,
    "m31-print:"+a.cell()+":"+a.facility()+":"+kind+":"+ref+":"+version);
   Integer last=jdbc.queryForObject("SELECT COALESCE(max(copy_number),0) FROM medicuria_operations.m31_print_releases WHERE cell_id=? AND facility_id=? "+
    "AND document_kind=? AND document_ref=? AND document_version=?",Integer.class,a.cell(),a.facility(),kind,ref,version);
   int copy=(last==null?0:last)+1;
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.m31_print_releases(release_id,cell_id,facility_id,document_kind,document_ref,document_version,"+
    "document_title,copy_number,print_kind,purpose,content_digest,verification_code,actor_id,command_id,request_hash,language,paper) "+
    "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),kind,ref,version,title,copy,copy==1?"ORIGINAL":"COPY",purpose,digest,code(),a.actor(),r.commandId(),hash,language,paper);
   // Opaque ids and fixed codes only: no title, purpose or reference text that could name a patient.
   String payload=json.writeValueAsString(Map.of("releaseId",id.toString(),"module","M31","documentKind",kind,"documentVersion",version,"copyNumber",copy));
   jdbc.update("INSERT INTO medicuria_operations.m31_print_release_outbox(event_id,cell_id,facility_id,release_id,event_type,payload) VALUES(?,?,?,?,?,?::jsonb)",
    UUID.randomUUID(),a.cell(),a.facility(),id,"M31_PRINT_RELEASED",payload);
   return jdbc.query("SELECT "+COLS+" FROM medicuria_operations.m31_print_releases WHERE cell_id=? AND facility_id=? AND release_id=?",
    (rs,n)->row(rs,false,a.cell(),a.facility()),a.cell(),a.facility(),id).getFirst();
  });
 }

 /** The releases of one printed document, newest first (who printed which copy, when). */
 public List<ReleaseView> history(OperationWorkflow.Actor a,String kind,String ref){
  if(kind==null||ref==null||!kind.matches("[A-Z][A-Z0-9_]{1,47}")||!ref.matches("[A-Za-z0-9._:-]{1,120}"))throw new WorkflowViolation("invalid_print_release");
  return scoped(a.cell(),a.facility(),()->jdbc.query("SELECT "+COLS+" FROM medicuria_operations.m31_print_releases WHERE cell_id=? AND facility_id=? "+
   "AND document_kind=? AND document_ref=? ORDER BY document_version DESC,copy_number DESC LIMIT 200",(rs,n)->row(rs,false,a.cell(),a.facility()),
   a.cell(),a.facility(),kind,ref));
 }

 /** Public: whether a printed paper is a genuine release of this facility. Unknown code or scope: valid=false, nothing else. */
 public Verification verify(UUID cell,UUID facility,String code){
  Verification none=new Verification(false,null,null,null,null,null,null,null,null);
  if(cell==null||facility==null||code==null||!code.matches("[A-Z2-7]{32}"))return none;
  return scoped(cell,facility,()->{
   var l=jdbc.query("SELECT r.document_kind,r.document_title,r.document_version,r.copy_number,r.print_kind,r.printed_at,"+
    "(SELECT count(*) FROM medicuria_operations.m31_print_releases x WHERE x.cell_id=r.cell_id AND x.facility_id=r.facility_id "+
    " AND x.document_kind=r.document_kind AND x.document_ref=r.document_ref AND x.document_version=r.document_version)::int copies "+
    "FROM medicuria_operations.m31_print_releases r WHERE r.cell_id=? AND r.facility_id=? AND r.verification_code=?",
    (rs,n)->new Verification(true,rs.getString("document_kind"),rs.getString("document_title"),rs.getLong("document_version"),rs.getInt("copy_number"),
     rs.getString("print_kind"),rs.getTimestamp("printed_at").toInstant(),facility,rs.getInt("copies")),cell,facility,code);
   return l.isEmpty()?none:l.getFirst();
  });
 }
}
