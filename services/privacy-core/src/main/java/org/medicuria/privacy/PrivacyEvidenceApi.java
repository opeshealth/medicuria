package org.medicuria.privacy;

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
import static org.medicuria.privacy.AuthorityEvidenceIssuer.*;

/**
 * M32 issuer of medicuria_privacy.authority_evidence: the independent legal or privacy attestation a consent directive needs before it is verified.
 * Permissions m32:evidence_request, m32:evidence_issue and m32:evidence_configure. Login medicuria_privacy_evidence_issuer (R001).
 */
@RestController @RequestMapping("/api/v1/privacy/evidence")
public class PrivacyEvidenceApi {
 static final String ROLE="medicuria_privacy_evidence_issuer";
 static final String CODE_PATTERN="[A-Z][A-Z0-9_]{1,63}";
 static final Set<String> KEYS=Set.of("subject_ref","purpose","recipient","operation","source_ref","issuer","valid_from","valid_until","digest_sha256");

 /** Checks the fields of a requested proof. Unknown fields are refused, so nothing unexpected is ever signed. */
 static Claim claim(JdbcTemplate jdbc,Who who,Map<String,Object> m){
  onlyKeys(m,KEYS);
  UUID subject=uuid(m,"subject_ref");
  String purpose=text(m,"purpose",CODE_PATTERN),recipient=text(m,"recipient",CODE_PATTERN),operation=text(m,"operation",CODE_PATTERN);
  String source=text(m,"source_ref","[A-Za-z0-9_.:/-]{1,160}"),issuer=text(m,"issuer",CODE),digest=text(m,"digest_sha256","[0-9a-f]{64}");
  var from=instant(m,"valid_from");var until=instant(m,"valid_until");
  Map<String,Object> c=new TreeMap<>();
  c.put("subject_ref",subject.toString());c.put("purpose",purpose);c.put("recipient",recipient);c.put("operation",operation);
  c.put("source_ref",source);c.put("issuer",issuer);c.put("valid_from",from.toString());c.put("valid_until",until.toString());
  c.put("digest_sha256",digest);
  return new Claim(operation,subject,issuer,from,until,c);
 }
 /** Writes the audit row and the outbox row of one step, in the transaction of that step. */
 static void audit(JdbcTemplate jdbc,Who who,UUID aggregate,String action,UUID command,String digest,Map<String,Object> claim){
  UUID event=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_privacy.audit_events(event_id,cell_id,facility_id,aggregate_type,aggregate_id,action,aggregate_version,"+
   "actor_id,command_id,digest_sha256) VALUES(?,?,?,'evidence',?,?,1,?,?,?)",event,who.cell(),who.facility(),aggregate,action,who.id(),command,digest);
  Map<String,Object> payload=new TreeMap<>();
  payload.put("aggregateId",aggregate.toString());payload.put("action",action);payload.put("version",1);
  jdbc.update("INSERT INTO medicuria_privacy.outbox(event_id,cell_id,facility_id,aggregate_id,event_type,payload) VALUES(?,?,?,?,?,?::jsonb)",
   event,who.cell(),who.facility(),aggregate,"m32.evidence."+action,JsonMapper.builder().build().writeValueAsString(payload));
 }
 static final Spec SPEC=new Spec("M32","medicuria_privacy","authority_evidence","approved_by","evidence_requests","evidence_settings",
  PrivacyEvidenceApi::claim,PrivacyEvidenceApi::audit);

 @Configuration(proxyBeanMethods=false)
 static class Wiring {
  /** Issuing uses its own database account, apart from the service's normal one. Without that account the service runs, but no proof can be issued. */
  @Bean(destroyMethod="")
  AuthorityEvidenceIssuer privacyEvidenceIssuer(
    @Value("${medicuria.privacy.evidence-issuer.jdbc-url:}") String url,
    @Value("${medicuria.privacy.evidence-issuer.username:}") String user,
    @Value("${medicuria.privacy.evidence-issuer.password:}") String password,
    CellPlacements placements,JsonMapper json){
   HikariDataSource pool=null;
   if(!url.isBlank()&&!user.isBlank()&&!password.isBlank()){
    pool=new HikariDataSource();
    pool.setJdbcUrl(url);pool.setUsername(user);pool.setPassword(password);
    // The same limits as the main pool (application.yml): a database that stops while a connection is opened is not waited for without end.
    pool.addDataSourceProperty("loginTimeout","10");pool.addDataSourceProperty("connectTimeout","10");
    pool.addDataSourceProperty("socketTimeout","300");pool.addDataSourceProperty("tcpKeepAlive","true");
    pool.setMaximumPoolSize(2);pool.setMinimumIdle(0);pool.setInitializationFailTimeout(-1);pool.setPoolName("m32-evidence-issuer");
    if(placements.declared())pool.addDataSourceProperty("options",placements.options());
   }
   return new AuthorityEvidenceIssuer(SPEC,database(pool,ROLE),EvidenceSigner.fromEnvironment(System::getenv,"MEDICURIA_M32_EVIDENCE_SIGNING_"),json);
  }
 }

 public record NewRequest(Map<String,Object> claim,UUID commandId){}
 private final AuthorityEvidenceIssuer issuer;private final Clock clock;
 public PrivacyEvidenceApi(AuthorityEvidenceIssuer issuer,Clock clock){this.issuer=issuer;this.clock=clock;}
 private Who who(Jwt jwt){
  Rules.Actor a=PrivacyPlatform.actor(jwt,clock.instant());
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
