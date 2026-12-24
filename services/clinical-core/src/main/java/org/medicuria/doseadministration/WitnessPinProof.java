package org.medicuria.doseadministration;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.medicuria.doseadministration.DoseAdministrationPorts.WitnessPinPort;
import org.medicuria.safety.SafetyRefused;

/**
 * The bedside witness (drawing 3-nurse): the second person types their staff ID and PIN beside the nurse. The PIN never comes here. The sign-in service
 * checks it (same lockout and audit as sign-in) and signs a proof for that person, for the purpose MEDICATION_WITNESS and for one check; this class
 * verifies the proof, so the browser and the web server cannot simply name a witness.
 *
 * Proof (contracts/openapi/medicuria-staff-signin-v1.yaml, /internal/step-up): base64url(payload) "." base64url(HMAC-SHA256(key, payload)), payload
 * "v1|user_ref|MEDICATION_WITNESS|request_hash|expires_epoch_seconds|nonce". The nonce is 22 characters; "JOB-" before it says that the person's approved job
 * in this hospital holds the right medication:witness. key = HMAC-SHA256(unlock secret, "medicuria-medication-witness-v1"): a key of
 * its own, so this service can neither unlock a screen nor sign any other kind of proof.
 */
final class WitnessPinProof implements WitnessPinPort {
 /** File holding the key as 64 lower-case hexadecimal characters. */
 static final String KEY_FILE="MEDICURIA_M09_WITNESS_PROOF_KEY_FILE",PURPOSE="MEDICATION_WITNESS";
 private static final Pattern PROOF=Pattern.compile("^([A-Za-z0-9_-]{1,900})\\.([A-Za-z0-9_-]{43})$");
 private static final Pattern PAYLOAD=Pattern.compile("^v1\\|([0-9a-f-]{36})\\|([A-Z_]{1,64})\\|([0-9a-f]{64})\\|([0-9]{1,12})\\|([A-Za-z0-9_-]{8,64})$"),JOB_NONCE=Pattern.compile("^JOB-[A-Za-z0-9_-]{22}$");
 private final byte[] key;
 WitnessPinProof(byte[] key){if(key==null||key.length!=32)throw new IllegalArgumentException("witness proof key");this.key=key.clone();}
 /** Empty when no key is configured or it cannot be read: bedside PIN confirmation then answers witness_pin_unavailable, and the witness uses their own sign-in. */
 static Optional<WitnessPinPort> configured(Map<String,String> env){
  String file=env.get(KEY_FILE);
  if(file==null||file.isBlank())return Optional.empty();
  try{
   String hex=Files.readString(Path.of(file.strip()),StandardCharsets.US_ASCII).strip();
   return Optional.of(new WitnessPinProof(HexFormat.of().parseHex(hex)));
  }catch(IOException|IllegalArgumentException e){   // the message could carry part of the file, so it is not logged
   System.getLogger(WitnessPinProof.class.getName()).log(System.Logger.Level.WARNING,"M09 witness proof key invalid; the bedside witness PIN stays unavailable");
   return Optional.empty();
  }
 }
 /** What a proof is bound to besides the witness: the nurse's own check of one dose. The web server computes the same value for the sign-in service. */
 static String requestHash(UUID check,UUID dose,UUID patient,UUID nurse){
  return sha256("m09-witness-v1|"+check+"|"+dose+"|"+patient+"|"+nurse);
 }
 private static String sha256(String s){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));}
  catch(GeneralSecurityException e){throw new SafetyRefused("unavailable");}
 }
 static byte[] hmac(byte[] key,byte[] data){
  try{Mac m=Mac.getInstance("HmacSHA256");m.init(new SecretKeySpec(key,"HmacSHA256"));return m.doFinal(data);}
  catch(GeneralSecurityException e){throw new SafetyRefused("unavailable");}
 }
 /**
  * Accepts the proof only when the signature is right (compared in constant time) and it names this witness, purpose and request and has not expired.
  * Returns the hash that is stored with the dose; the PIN itself never comes here.
  */
 @Override public String verify(String proof,UUID witness,String requestHash,Instant now){
  var m=PROOF.matcher(proof==null?"":proof);
  if(!m.matches())throw refused();
  byte[] payload,sent;
  try{payload=Base64.getUrlDecoder().decode(m.group(1));sent=Base64.getUrlDecoder().decode(m.group(2));}
  catch(IllegalArgumentException e){throw refused();}
  if(!MessageDigest.isEqual(hmac(key,payload),sent))throw refused();
  var f=PAYLOAD.matcher(new String(payload,StandardCharsets.UTF_8));
  if(!f.matches()||!f.group(1).equals(witness.toString())||!f.group(2).equals(PURPOSE)||!f.group(3).equals(requestHash)||Long.parseLong(f.group(4))<now.getEpochSecond())throw refused();
  return sha256(new String(payload,StandardCharsets.UTF_8));   // the signed content, not its encoding: another spelling of the same proof is still the same proof
 }
 @Override public boolean jobAttested(String proof){
  var m=PROOF.matcher(proof==null?"":proof);
  if(!m.matches())return false;
  try{
   byte[] payload=Base64.getUrlDecoder().decode(m.group(1));
   if(!MessageDigest.isEqual(hmac(key,payload),Base64.getUrlDecoder().decode(m.group(2))))return false;
   var f=PAYLOAD.matcher(new String(payload,StandardCharsets.UTF_8));
   return f.matches()&&f.group(2).equals(PURPOSE)&&JOB_NONCE.matcher(f.group(5)).matches();
  }catch(IllegalArgumentException e){return false;}
 }
 private static SafetyRefused refused(){return new SafetyRefused("witness_pin_refused");}
}
