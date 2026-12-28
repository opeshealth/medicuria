package org.medicuria.referrals;

import com.zaxxer.hikari.HikariDataSource;
import java.time.Clock;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.json.JsonMapper;
import static org.medicuria.referrals.AuthorityEvidenceIssuer.*;

/**
 * M16 issuer of medicuria_referral.authority_proofs: patient consent, receiving decision, handover receipt and follow-up verification.
 * Permissions m16:evidence_request, m16:evidence_issue and m16:evidence_configure. Login medicuria_referral_evidence_issuer (R001).
 */
@RestController @RequestMapping("/api/v1/referrals/evidence")
public class ReferralEvidenceApi {
 static final String ROLE="medicuria_referral_evidence_issuer";
 static final Set<String> KINDS=Set.of("PATIENT_CONSENT","RECEIVING_DECISION","HANDOVER_RECEIPT","FOLLOWUP_VERIFICATION");
 static final Set<String> KEYS=Set.of("patient_ref","referral_id","recipient_facility","kind","issuer","valid_from","valid_until","digest_sha256");

 /**
  * Checks the fields of a requested proof. A consent proof comes before the referral exists, so it names none; every other kind names one, must match
  * its patient and receiving hospital, and cannot be asked by the person who wrote it.
  */
 static Claim claim(JdbcTemplate jdbc,Who who,Map<String,Object> m){
  onlyKeys(m,KEYS);
  String kind=text(m,"kind","[A-Z_]{2,24}");
  if(!KINDS.contains(kind))throw refuse("invalid_evidence_request");
  UUID patient=uuid(m,"patient_ref"),recipient=uuid(m,"recipient_facility"),referral=optionalUuid(m,"referral_id");
  if(("PATIENT_CONSENT".equals(kind))!=(referral==null)||recipient.equals(who.facility()))throw refuse("invalid_evidence_request");
  if(referral!=null){
   var rows=jdbc.queryForList("SELECT patient_ref,recipient_facility,creator_id FROM medicuria_referral.referrals WHERE id=?",referral);
   if(rows.size()!=1)throw refuse("not_found");
   var r=rows.getFirst();
   if(!patient.equals(r.get("patient_ref"))||!recipient.equals(r.get("recipient_facility")))throw refuse("proof_wrong_scope");
   if(who.id().equals(r.get("creator_id")))throw refuse("independent_checker_required");
  }
  String issuer=text(m,"issuer",CODE),digest=text(m,"digest_sha256","[0-9a-f]{64}");
  var from=instant(m,"valid_from");var until=instant(m,"valid_until");
  Map<String,Object> c=new TreeMap<>();
  c.put("patient_ref",patient.toString());c.put("referral_id",referral==null?null:referral.toString());
  c.put("recipient_facility",recipient.toString());c.put("kind",kind);c.put("issuer",issuer);
  c.put("valid_from",from.toString());c.put("valid_until",until.toString());c.put("digest_sha256",digest);
  return new Claim(kind,patient,issuer,from,until,c);
 }
 /** Writes the audit row and the outbox row of one step, in the transaction of that step. */
 static void audit(JdbcTemplate jdbc,Who who,UUID aggregate,String action,UUID command,String digest,Map<String,Object> claim){
  UUID event=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_referral.audit_events(id,cell_id,facility_id,aggregate_id,action,version,actor_id,command_id) "+
   "VALUES(?,?,?,?,?,1,?,?)",event,who.cell(),who.facility(),aggregate,action,who.id(),command);
  Map<String,Object> payload=new TreeMap<>();
  payload.put("aggregateId",aggregate.toString());payload.put("action",action);payload.put("digest",digest);
  if(claim.get("kind")!=null)payload.put("kind",claim.get("kind"));
  jdbc.update("INSERT INTO medicuria_referral.outbox(id,cell_id,facility_id,aggregate_id,event_type,payload) VALUES(?,?,?,?,?,?::jsonb)",
   event,who.cell(),who.facility(),aggregate,"m16.evidence."+action.toLowerCase(Locale.ROOT),JsonMapper.builder().build().writeValueAsString(payload));
 }
 static final Spec SPEC=new Spec("M16","medicuria_referral","authority_proofs","external_actor","evidence_requests","evidence_settings",
  ReferralEvidenceApi::claim,ReferralEvidenceApi::audit);

 @Configuration(proxyBeanMethods=false)
 static class Wiring {
  /** Issuing uses its own database account, apart from the service's normal one. Without that account the service runs, but no proof can be issued. */
  @Bean(destroyMethod="")
  AuthorityEvidenceIssuer referralEvidenceIssuer(
    @Value("${medicuria.referrals.evidence-issuer.jdbc-url:}") String url,
    @Value("${medicuria.referrals.evidence-issuer.username:}") String user,
    @Value("${medicuria.referrals.evidence-issuer.password:}") String password,
    CellPlacements placements,JsonMapper json){
   HikariDataSource pool=null;
   if(!url.isBlank()&&!user.isBlank()&&!password.isBlank()){
    pool=new HikariDataSource();
    pool.setJdbcUrl(url);pool.setUsername(user);pool.setPassword(password);
    // The same limits as the main pool (application.yml): a database that stops while a connection is opened is not waited for without end.
    pool.addDataSourceProperty("loginTimeout","10");pool.addDataSourceProperty("connectTimeout","10");
    pool.addDataSourceProperty("socketTimeout","300");pool.addDataSourceProperty("tcpKeepAlive","true");
    pool.setMaximumPoolSize(2);pool.setMinimumIdle(0);pool.setInitializationFailTimeout(-1);pool.setPoolName("m16-evidence-issuer");
    if(placements.declared())pool.addDataSourceProperty("options",placements.options());
   }
   return new AuthorityEvidenceIssuer(SPEC,database(pool,ROLE),EvidenceSigner.fromEnvironment(System::getenv,"MEDICURIA_M16_EVIDENCE_SIGNING_"),json);
  }
 }

 public record NewRequest(Map<String,Object> claim,UUID commandId){}
 private final AuthorityEvidenceIssuer issuer;private final Clock clock;
 public ReferralEvidenceApi(AuthorityEvidenceIssuer issuer,Clock clock){this.issuer=issuer;this.clock=clock;}
 private Who who(Jwt jwt){
  ReferralApplication.Actor a=ReferralApplication.actor(jwt,clock.instant());
  return new Who(a.id(),a.cell(),a.facility(),a.permissions());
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
