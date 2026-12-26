package org.medicuria.longitudinal;

import java.sql.Connection;
import java.time.Instant;
import java.util.*;
import java.util.function.Predicate;
import java.util.regex.Pattern;
import org.medicuria.facility.SigningAuthorityGate;
import org.medicuria.security.TrustedAccessContext;

/**
 * M05 fail-closed signing-authority policy for the note operations that create a clinical signature.
 * It defines NO privilege vocabulary: the accepted privilege codes per operation are supplied by the deploying hospital (they must be the same codes its
 * credentialing process records in the V046 professional-authority registry) and are only shape-checked here. A signature is permitted only when the
 * authenticated actor (never a request field) holds a positive, current, unrevoked registry grant for at least one accepted code of that operation.
 * No configured code, an unconfigured gate, a gate error or a negative answer all refuse. {@link #denyAll()} is the default everywhere.
 */
public final class NoteSigningPolicy {
 /** Operations that record a signature and therefore need registry authority. */
 public static final Set<String> GATED_OPERATIONS=Set.of("note.sign","note.sign_amendment","note.cosign");
 private static final Pattern CODE=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$");
 private static final NoteSigningPolicy DENY_ALL=new NoteSigningPolicy(SigningAuthorityGate.DENY_ALL,Map.of());
 private final SigningAuthorityGate gate;
 private final Map<String,Set<String>> codes;

 /** Refuses a code that is badly formed or belongs to an operation that signs nothing, so a mistake shows at start-up and not at the first signature. */
 public NoteSigningPolicy(SigningAuthorityGate gate,Map<String,Set<String>> acceptedPrivilegeCodesByOperation){
  this.gate=Objects.requireNonNull(gate);
  var copy=new HashMap<String,Set<String>>();
  for(var e:Objects.requireNonNull(acceptedPrivilegeCodesByOperation).entrySet()){
   if(!GATED_OPERATIONS.contains(e.getKey()))throw new IllegalArgumentException("not a signing operation: "+e.getKey());
   for(String c:e.getValue())if(c==null||!CODE.matcher(c).matches())throw new IllegalArgumentException("invalid privilege code shape");
   copy.put(e.getKey(),Set.copyOf(e.getValue()));
  }
  this.codes=Map.copyOf(copy);
 }
 public static NoteSigningPolicy denyAll(){return DENY_ALL;}

 /** The signer has no confirmed right to sign. Thrown only after access to the patient was proven, so saying it tells nothing about a patient. */
 static final class AuthorityMissing extends SecurityException{
  private static final long serialVersionUID=1L;
  AuthorityMissing(){super("signing authority unavailable");}
 }

 /** True for operations that are not signatures; for signatures only on positive registry evidence. Never throws. */
 public boolean permits(TrustedAccessContext identity,String operation,Instant at){
  return permits(identity,operation,at,code->gate.maySign(identity,identity.actorId(),code,at));
 }
 /** The same decision made again inside the writing transaction, after the case row is locked and before the signature is applied. Never throws. */
 boolean permitsInTransaction(Connection writing,TrustedAccessContext identity,String operation,Instant at){
  return permits(identity,operation,at,code->gate.maySignInTransaction(writing,identity,identity.actorId(),code,at));
 }
 private boolean permits(TrustedAccessContext identity,String operation,Instant at,Predicate<String> held){
  if(!GATED_OPERATIONS.contains(operation))return true;
  if(identity==null||at==null)return false;
  Set<String> accepted=codes.getOrDefault(operation,Set.of());
  for(String code:accepted){
   try{if(held.test(code))return true;}catch(RuntimeException e){/* fail closed */}
  }
  return false;
 }
}
