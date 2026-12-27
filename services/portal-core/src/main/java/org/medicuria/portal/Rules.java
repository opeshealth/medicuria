package org.medicuria.portal;

import java.time.Instant;
import java.util.*;

/** Invariant rules only. Patient authentication, identity proofing and legal relationship rules are
 * external authorities (P03 / M01 / M32); relationship types and scopes are configured data, never invented here. */
public final class Rules {
 private Rules(){}
 public record Actor(UUID id,UUID cell,UUID facility,Set<String> permissions){
  public Actor {
   Objects.requireNonNull(id);Objects.requireNonNull(cell);Objects.requireNonNull(facility);
   permissions=Set.copyOf(Objects.requireNonNull(permissions));
  }
  public void require(String permission){
   if(!permissions.contains(permission))throw new Problem("permission_denied");
  }
 }
 public static final Set<String> PERMISSIONS=Set.of("m18:read","m18:config_manage",
  "m18:account_invite","m18:account_verify","m18:account_activate","m18:account_manage",
  "m18:proxy_create","m18:proxy_verify","m18:proxy_activate","m18:proxy_revoke",
  "m18:release_request","m18:release_approve","m18:release_withdraw","m18:access_evaluate",
  "m18:correction_open","m18:correction_resolve","m18:appointment_decide","m18:message_reply",
  "m18:portal_settings","m18:portal_settings_approve","m18:installer_record",
  // The relay of the registration service only; no job holds it.
  "m18:death_mark");
 public static final class Problem extends RuntimeException {
  private final String code;
  public Problem(String code){super(code);this.code=code;}
  public String code(){return code;}
 }
 public record ConfigValue(String kind,String code,boolean active){
  public ConfigValue{
   if(!Set.of("RELATIONSHIP","SCOPE","SERVICE","TEAM").contains(kind))throw new Problem("invalid_config_kind");
   code=Rules.code(code);
  }
 }
 public record Invite(UUID subjectRef){public Invite{Objects.requireNonNull(subjectRef,"subject");}}
 /** The death mark of a patient as registration (M01) keeps it. A later revision replaces an earlier one, in whatever order they arrive. */
 public record DeathMark(UUID patientRef,long revision,boolean deceased,UUID sourceEventId){
  public DeathMark{
   if(patientRef==null||sourceEventId==null)throw new Problem("invalid_reference");
   if(revision<1)throw new Problem("invalid_version");
  }
 }
 /** notOwnAccess: the person states that the access they decide is not their own. Asked of whoever decides an access alone (V1575). */
 public record Version(long expectedVersion,Boolean notOwnAccess){
  public Version(long expectedVersion){this(expectedVersion,null);}
  public Version{if(expectedVersion<1)throw new Problem("invalid_version");}
 }
 /** Evidence is a reference to proof held by the identity / registration authority, never the proof itself. */
 public record Verification(long expectedVersion,String evidenceRef,Boolean notOwnAccess){
  public Verification(long expectedVersion,String evidenceRef){this(expectedVersion,evidenceRef,null);}
  public Verification{
   if(expectedVersion<1)throw new Problem("invalid_version");
   evidenceRef=ref(evidenceRef);
  }
 }
 public record Reasoned(long expectedVersion,String reason){
  public Reasoned{
   if(expectedVersion<1)throw new Problem("invalid_version");
   reason=code(reason);
  }
 }
 public record ProxyDraft(UUID subjectRef,UUID proxyAccountId,String relationshipCode,
                          List<String> scopes,String evidenceRef,Instant effectiveAt,Instant expiresAt){
  public ProxyDraft{
   Objects.requireNonNull(subjectRef);Objects.requireNonNull(proxyAccountId);
   relationshipCode=code(relationshipCode);
   if(scopes==null||scopes.isEmpty()||scopes.size()>32)throw new Problem("invalid_scopes");
   scopes=scopes.stream().map(Rules::code).distinct().sorted().toList();
   evidenceRef=ref(evidenceRef);
   Objects.requireNonNull(effectiveAt);Objects.requireNonNull(expiresAt);
   if(!expiresAt.isAfter(effectiveAt))throw new Problem("invalid_effective_window");
  }
 }
 public record ReleaseRequest(UUID subjectRef,String resourceRef){
  public ReleaseRequest{Objects.requireNonNull(subjectRef);resourceRef=ref(resourceRef);}
 }
 public record CorrectionRequest(UUID subjectRef,String targetRef,String statementRef){
  public CorrectionRequest{Objects.requireNonNull(subjectRef);targetRef=ref(targetRef);statementRef=ref(statementRef);}
 }
 public record Resolution(long expectedVersion,boolean accept,String resolutionCode){
  public Resolution{
   if(expectedVersion<1)throw new Problem("invalid_version");
   resolutionCode=code(resolutionCode);
  }
 }
 public static String ref(String input){
  if(input==null||!input.equals(input.strip())||input.length()<3||input.length()>160)throw new Problem("invalid_reference");
  return input;
 }
 public static String code(String input){
  if(input==null||!input.matches("[A-Z][A-Z0-9_]{1,63}"))throw new Problem("invalid_code");
  return input;
 }
 private static final Map<String,Set<String>> ACCOUNT=Map.of(
  "INVITED",Set.of("VERIFIED","CLOSED"),"VERIFIED",Set.of("ACTIVE","CLOSED"),
  "ACTIVE",Set.of("SUSPENDED","CLOSED"),"SUSPENDED",Set.of("ACTIVE","CLOSED"));
 private static final Map<String,Set<String>> GRANT=Map.of(
  "DRAFT",Set.of("VERIFIED","REVOKED"),"VERIFIED",Set.of("ACTIVE","REVOKED"),"ACTIVE",Set.of("REVOKED"));
 private static final Map<String,Set<String>> RELEASE=Map.of(
  "PENDING",Set.of("RELEASED","WITHDRAWN"),"RELEASED",Set.of("WITHDRAWN"));
 public static void accountTransition(String from,String to){permit(ACCOUNT,from,to);}
 public static void grantTransition(String from,String to){permit(GRANT,from,to);}
 public static void releaseTransition(String from,String to){permit(RELEASE,from,to);}
 private static void permit(Map<String,Set<String>> m,String from,String to){
  if(!m.getOrDefault(from,Set.of()).contains(to))throw new Problem("invalid_transition");
 }
 /** Time-of-use grant predicate: an expired, not-yet-effective or revoked grant never authorizes. */
 public static boolean grantLive(String status,Instant effective,Instant expiry,Instant now){
  return "ACTIVE".equals(status)&&!now.isBefore(effective)&&now.isBefore(expiry);
 }
}
