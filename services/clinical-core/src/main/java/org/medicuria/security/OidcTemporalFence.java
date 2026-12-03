package org.medicuria.security;
import java.time.*;
/**
 * P03-B0021: time policy for already signature-verified claims; not a token validator.
 *
 * <p>Two different ages are checked. Token freshness is iat, nbf and exp: a token lives at most one hour and is refused from exp on. Login age is how long ago the
 * person authenticated (auth_time). A token exchanged late in a session is fresh while its login is old, so a caller that admits session tokens passes its own login-age limit.
 */
public final class OidcTemporalFence {
 private static final Duration RECENT_AUTHENTICATION=Duration.ofSeconds(300);
 private OidcTemporalFence(){}
 /** The recent-authentication profile: auth_time at most 300 seconds old. */
 public static boolean current(Instant issuedAt,Instant notBefore,Instant expiresAt,Instant authenticatedAt,Instant now){
  return current(issuedAt,notBefore,expiresAt,authenticatedAt,now,RECENT_AUTHENTICATION);
 }
 /** The same token checks with a caller-supplied login-age limit. A missing, zero or negative limit refuses every token. */
 public static boolean current(Instant issuedAt,Instant notBefore,Instant expiresAt,Instant authenticatedAt,Instant now,Duration maxLoginAge){
  if(issuedAt==null||notBefore==null||expiresAt==null||authenticatedAt==null||now==null||maxLoginAge==null||maxLoginAge.isNegative()||maxLoginAge.isZero())return false;
  if(expiresAt.isBefore(issuedAt)||!expiresAt.isAfter(issuedAt)||expiresAt.isAfter(issuedAt.plusSeconds(3600)))return false;
  if(notBefore.isAfter(expiresAt)||authenticatedAt.isAfter(issuedAt)||authenticatedAt.isBefore(issuedAt.minus(maxLoginAge)))return false;
  if(authenticatedAt.isAfter(now)||issuedAt.isAfter(now.plusSeconds(30))||notBefore.isAfter(now.plusSeconds(30))||!now.isBefore(expiresAt))return false;
  return !authenticatedAt.isBefore(now.minus(maxLoginAge));
 }
}
