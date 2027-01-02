package org.medicuria.operations;

import java.util.*;
import java.util.function.Supplier;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.OperationWorkflow;
import tools.jackson.databind.json.JsonMapper;
import static org.medicuria.operations.AuthorityEvidenceIssuer.*;

/**
 * M27 issuer of medicuria_operations.mortuary_authority_evidence: death, identity, intake, storage, custody, legal release, recipient, release
 * authorization and handover evidence. It uses the existing dedicated login medicuria_operations_evidence_issuer (R001, R002), never the runtime.
 * Permissions m27:evidence_request, m27:evidence_issue and m27:evidence_configure. Confirming a death stays outside M27: this records an
 * independent authority's reference after two people reviewed it.
 */
@RestController @RequestMapping("/api/v1/operations/M27/authority-evidence")
public class MortuaryEvidenceApi {
 static final Set<String> ACTIONS=Set.of("RECEIVE","IDENTIFY","STORE","TRANSFER","REVIEW_RELEASE","AUTHORIZE_RELEASE","HANDOVER");
 static final Set<String> KINDS=Set.of("DEATH_CONFIRMED","IDENTITY_ATTESTED","INTAKE_AUTHORIZED","BELONGINGS_SEALED","IDENTITY_VERIFIED",
  "STORAGE_SAFE","CUSTODY_ACCEPTED","LEGAL_RELEASE","RECIPIENT_VERIFIED","RELEASE_AUTHORIZATION","HANDOVER_RECEIPT","BELONGINGS_RELEASED");
 static final Set<String> KEYS=Set.of("decedent_ref","case_id","for_action","expected_version","proof_kind","external_ref","authority_issuer",
  "valid_from","valid_until","digest_sha256","storage_code","receiving_staff_id","witness_staff_id","recipient_ref");
 static final String REF="[A-Za-z0-9_.:/-]{1,160}";

 static Claim claim(JdbcTemplate jdbc,Who who,Map<String,Object> m){
  onlyKeys(m,KEYS);
  UUID decedent=uuid(m,"decedent_ref"),caseId=optionalUuid(m,"case_id");
  String action=text(m,"for_action","[A-Z_]{2,32}"),kind=text(m,"proof_kind","[A-Z_]{2,32}");
  if(!ACTIONS.contains(action)||!KINDS.contains(kind)||!(m.get("expected_version") instanceof Number n)||n.doubleValue()!=Math.rint(n.doubleValue()))
   throw refuse("invalid_evidence_request");
  long version=((Number)m.get("expected_version")).longValue();
  if(caseId==null?!(version==0&&"RECEIVE".equals(action)):(version<1||"RECEIVE".equals(action)))throw refuse("invalid_evidence_request");
  boolean stale=false,bodyHere=false;
  if(caseId!=null){
   var rows=jdbc.queryForList("SELECT decedent_ref,version,released_at FROM medicuria_operations.mortuary_cases WHERE case_id=?",caseId);
   if(rows.size()!=1||!decedent.equals(rows.getFirst().get("decedent_ref")))throw refuse("not_found");
   // The identification belongs to version 1 for good, and every release step asks that it is valid today. While the body is here it can be issued
   // again (by two people, like the first); without this a body whose paper expired could never leave.
   boolean renewed="IDENTIFY".equals(action)&&"IDENTITY_VERIFIED".equals(kind)&&version==1&&rows.getFirst().get("released_at")==null;
   stale=((Number)rows.getFirst().get("version")).longValue()!=version&&!renewed;
   bodyHere=rows.getFirst().get("released_at")==null;
  }
  UUID receiver=optionalUuid(m,"receiving_staff_id"),witness=optionalUuid(m,"witness_staff_id");
  if(who.id().equals(receiver)||who.id().equals(witness))throw refuse("independent_checker_required");
  String external=text(m,"external_ref",REF),issuer=text(m,"authority_issuer",CODE),digest=text(m,"digest_sha256","[a-f0-9]{64}");
  String storage=optionalText(m,"storage_code",REF),recipient=optionalText(m,"recipient_ref",REF);
  if(stale&&!(bodyHere&&releasePaperRenewed(jdbc,decedent,caseId,action,kind,version,external,recipient)))throw refuse("stale_version");
  var from=instant(m,"valid_from");var until=instant(m,"valid_until");
  Map<String,Object> c=new TreeMap<>();
  c.put("decedent_ref",decedent.toString());c.put("case_id",caseId==null?null:caseId.toString());c.put("for_action",action);
  c.put("expected_version",version);c.put("proof_kind",kind);c.put("external_ref",external);c.put("authority_issuer",issuer);
  c.put("valid_from",from.toString());c.put("valid_until",until.toString());c.put("digest_sha256",digest);c.put("storage_code",storage);
  c.put("receiving_staff_id",receiver==null?null:receiver.toString());c.put("witness_staff_id",witness==null?null:witness.toString());
  c.put("recipient_ref",recipient);
  return new Claim(kind,decedent,issuer,from,until,c);
 }
 /**
  * The legal release and the release authorization are asked for again at the authorization and at the handover, at the version they were issued for.
  * While the body is here such a paper can be issued again (by two people), but only as a repeat of one that was issued: same case, same person, same
  * step, same version, same reference and same recipient. A paper of any other kind, or one never issued, stays refused.
  */
 private static boolean releasePaperRenewed(JdbcTemplate jdbc,UUID decedent,UUID caseId,String action,String kind,long version,String external,String recipient){
  if(!("REVIEW_RELEASE".equals(action)&&"LEGAL_RELEASE".equals(kind))&&!("AUTHORIZE_RELEASE".equals(action)&&"RELEASE_AUTHORIZATION".equals(kind)))return false;
  return recipient!=null&&jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.mortuary_authority_evidence WHERE case_id=? AND decedent_ref=? AND for_action=? AND proof_kind=? "+
   "AND expected_version=? AND external_ref=? AND recipient_ref=?",Long.class,caseId,decedent,action,kind,version,external,recipient)>0;
 }
 /**
  * The mortuary audit and outbox. Each case version already has exactly one audit row (its own transition), and intake evidence precedes its case,
  * so evidence rows carry no case (V211); the ledger row named by aggregateId holds the case. The payload names no person or reference.
  */
 static void audit(JdbcTemplate jdbc,Who who,UUID aggregate,String action,UUID command,String digest,Map<String,Object> claim){
  UUID event=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_operations.mortuary_audit_events(event_id,cell_id,facility_id,case_id,case_version,action,from_state,to_state,"+
   "actor_id,command_id,evidence_hash) VALUES(?,?,?,NULL,1,?,NULL,?,?,?,?)",event,who.cell(),who.facility(),action,action,who.id(),command,digest);
  Map<String,Object> payload=new TreeMap<>();
  payload.put("aggregateId",aggregate.toString());payload.put("action",action);
  if(claim.get("proof_kind")!=null)payload.put("proofKind",claim.get("proof_kind"));
  jdbc.update("INSERT INTO medicuria_operations.mortuary_outbox(event_id,cell_id,facility_id,case_id,case_version,event_type,payload) "+
   "VALUES(?,?,?,NULL,1,?,?::jsonb)",event,who.cell(),who.facility(),action,JsonMapper.builder().build().writeValueAsString(payload));
 }
 static final Spec SPEC=new Spec("M27","medicuria_operations","mortuary_authority_evidence","approved_by","mortuary_evidence_requests",
  "mortuary_evidence_settings",MortuaryEvidenceApi::claim,MortuaryEvidenceApi::audit);

 /** The engine on the existing issuer gateway: its login, role check, pool and cell placement declaration. */
 static Database gateway(EvidenceIssuerGateway gateway){
  return new Database(){
   public JdbcTemplate jdbc(){
    JdbcTemplate j=gateway.jdbc();
    if(j==null)throw refuse("evidence_issuer_not_configured");
    return j;
   }
   public <T> T scoped(Who who,Supplier<T> work){
    return gateway.scoped(new OperationWorkflow.Actor(who.id(),who.cell(),who.facility(),who.permissions()),work);
   }
  };
 }
 @Configuration(proxyBeanMethods=false)
 static class Wiring {
  @Bean(destroyMethod="")
  AuthorityEvidenceIssuer mortuaryEvidenceIssuer(EvidenceIssuerGateway gateway,JsonMapper json){
   return new AuthorityEvidenceIssuer(SPEC,gateway(gateway),EvidenceSigner.fromEnvironment(System::getenv,"MEDICURIA_M27_EVIDENCE_SIGNING_"),json);
  }
 }

 public record NewRequest(Map<String,Object> claim,UUID commandId){}
 private final WorkforceAdmission admission;private final AuthorityEvidenceIssuer issuer;
 public MortuaryEvidenceApi(WorkforceAdmission admission,AuthorityEvidenceIssuer issuer){this.admission=admission;this.issuer=issuer;}
 private Who who(Jwt jwt){
  OperationWorkflow.Actor a=admission.requireAuthoritativeGrant(jwt);
  return new Who(a.actor(),a.cell(),a.facility(),a.permissions());
 }
 private static <T> ResponseEntity<T> ok(HttpStatus status,T body){return ResponseEntity.status(status).header("Cache-Control","no-store").body(body);}
 @GetMapping("/requests")
 public ResponseEntity<List<Map<String,Object>>> list(@AuthenticationPrincipal Jwt jwt,@RequestParam(required=false) String state){
  return ok(HttpStatus.OK,issuer.list(who(jwt),state));
 }
 @PostMapping("/requests")
 public ResponseEntity<Map<String,Object>> request(@AuthenticationPrincipal Jwt jwt,@RequestBody NewRequest body){
  return ok(HttpStatus.CREATED,issuer.request(who(jwt),body==null?null:body.claim(),body==null?null:body.commandId()));
 }
 @PostMapping("/requests/{requestId}/decision")
 public ResponseEntity<Map<String,Object>> decide(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID requestId,@RequestBody Decision body){
  return ok(HttpStatus.OK,issuer.decide(who(jwt),requestId,body));
 }
 @PostMapping("/requests/{requestId}/revocation")
 public ResponseEntity<Map<String,Object>> revoke(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID requestId,@RequestBody Decision body){
  return ok(HttpStatus.OK,issuer.revoke(who(jwt),requestId,body));
 }
 @GetMapping("/settings")
 public ResponseEntity<Map<String,Object>> settings(@AuthenticationPrincipal Jwt jwt){return ok(HttpStatus.OK,issuer.settings(who(jwt)));}
 @PostMapping("/settings/{key}")
 public ResponseEntity<Map<String,Object>> propose(@AuthenticationPrincipal Jwt jwt,@PathVariable String key,@RequestBody Proposal body){
  return ok(HttpStatus.CREATED,issuer.propose(who(jwt),key,body));
 }
 @PostMapping("/settings/{key}/{version}/decision")
 public ResponseEntity<Map<String,Object>> decideSetting(@AuthenticationPrincipal Jwt jwt,@PathVariable String key,@PathVariable long version,
   @RequestBody Decision body){
  return ok(HttpStatus.OK,issuer.decideSetting(who(jwt),key,version,body));
 }
}
