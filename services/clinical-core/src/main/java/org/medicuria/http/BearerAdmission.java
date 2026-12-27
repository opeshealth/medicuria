package org.medicuria.http;
import com.sun.net.httpserver.Headers;
import org.medicuria.security.TrustedSessionAdmission;
import org.medicuria.security.TrustedAccessContext;
import java.time.Instant;
import java.util.*;
/**
 * The sign-in check of every clinical request. It takes the one Authorization header, checks the shape and length of the token and hands it to the
 * verifier, which checks the signature. Empty means not signed in: the handler answers 401.
 * A check that failed itself (database, keys) comes out as AdmissionUnavailable: the handler answers 503.
 */
public final class BearerAdmission {
 private final java.util.function.BiFunction<String,Instant,Optional<TrustedAccessContext>> admitVerified;
 public BearerAdmission(TrustedSessionAdmission sessions){this.admitVerified=Objects.requireNonNull(sessions)::admit;}
 /** Production path must supply a cryptographically validating identity source and current grants/revocation. */
 public BearerAdmission(org.medicuria.security.ProductionAdmissionBoundary sessions){this.admitVerified=Objects.requireNonNull(sessions)::admit;}
 public Optional<TrustedAccessContext> admit(Headers headers,Instant now) {
  if(headers==null||now==null)return Optional.empty();
  return admitValues(headers.get("Authorization"),now);
 }
 /** The same admission for an endpoint served by Spring MVC. */
 public Optional<TrustedAccessContext> admit(ClinicalExchange.Headers headers,Instant now) {
  if(headers==null||now==null)return Optional.empty();
  return admitValues(headers.get("Authorization"),now);
 }
 private Optional<TrustedAccessContext> admitValues(List<String> values,Instant now) {
  if(values==null||values.size()!=1)return Optional.empty();
  String raw=values.get(0);
  if(raw==null||!raw.startsWith("Bearer ")||raw.length()>8200)return Optional.empty();
  String token=raw.substring(7);
  if(!token.matches("[A-Za-z0-9_.~-]{16,8192}"))return Optional.empty();
  return admitVerified.apply(token,now);
 }
}
