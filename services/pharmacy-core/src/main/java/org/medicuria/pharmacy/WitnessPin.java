package org.medicuria.pharmacy;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.medicuria.pharmacy.Domain.Violation;

/**
 * The second person at the counter: they type their staff ID and PIN when a controlled medicine is handed over. The PIN never comes here. The sign-in
 * service checks it, and that the person is a nurse, a pharmacist or a doctor of this hospital, then signs a proof for that person and this one hand-over.
 *
 * Proof (contracts/openapi/medicuria-staff-signin-v1.yaml, /internal/step-up, purpose PHARMACY_WITNESS): base64url(payload) "." base64url(HMAC-SHA256(key,
 * payload)), payload "v1|user_ref|PHARMACY_WITNESS|request_hash|expires_epoch_seconds|nonce". The key is this service's own and signs nothing else.
 */
@FunctionalInterface
public interface WitnessPin {
 /** File holding the key as 64 lower-case hexadecimal characters. */
 String KEY_FILE="MEDICURIA_M13_WITNESS_PROOF_KEY_FILE",PURPOSE="PHARMACY_WITNESS";
 /** No key: a medicine that needs a witness cannot be handed over. */
 WitnessPin NONE=(proof,witness,requestHash,now)->{throw new Violation("witness_pin_unavailable");};

 /** The hash of the signed proof, kept with the hand-over and accepted once; or a refusal. */
 String verify(String proof,UUID witness,String requestHash,Instant now);

 /** What a proof is bound to besides the witness: this dispense and the person who hands it over. The web server computes the same value. */
 static String requestHash(UUID dispense,UUID actor){return Db.sha("m13-witness-v1|"+dispense+"|"+actor);}

 /** The same for a controlled medicine that is destroyed: this stock movement and the person who approves it. Its own words, so no proof of a hand-over fits. */
 static String destructionHash(UUID movement,UUID actor){return Db.sha("m13-destruction-witness-v1|"+movement+"|"+actor);}

 /** Without a readable key the witness PIN cannot be checked, and every use of it is refused. */
 static WitnessPin select(Function<String,String> env){
  String file=env.apply(KEY_FILE);
  if(file==null||file.isBlank())return NONE;
  try{return withKey(HexFormat.of().parseHex(Files.readString(Path.of(file.strip()),StandardCharsets.US_ASCII).strip()));}
  catch(IOException|IllegalArgumentException e){ // the message could carry part of the file, so it is not logged
   System.getLogger(WitnessPin.class.getName()).log(System.Logger.Level.WARNING,"M13 witness proof key invalid; the witness PIN stays unavailable");
   return NONE;
  }
 }

 /** Checks the signed proof of the sign-in service: right witness, right purpose, right request, not too old. Every fault gives the same refusal. */
 static WitnessPin withKey(byte[] given){
  if(given==null||given.length!=32)throw new IllegalArgumentException("witness proof key");
  byte[] key=given.clone();
  Pattern shape=Pattern.compile("^([A-Za-z0-9_-]{1,900})\\.([A-Za-z0-9_-]{43})$");
  Pattern content=Pattern.compile("^v1\\|([0-9a-f-]{36})\\|([A-Z_]{1,64})\\|([0-9a-f]{64})\\|([0-9]{1,12})\\|[A-Za-z0-9_-]{8,64}$");
  return (proof,witness,requestHash,now)->{
   var m=shape.matcher(proof==null?"":proof);
   if(!m.matches())throw new Violation("witness_pin_refused");
   byte[] payload,sent;
   try{payload=Base64.getUrlDecoder().decode(m.group(1));sent=Base64.getUrlDecoder().decode(m.group(2));}
   catch(IllegalArgumentException e){throw new Violation("witness_pin_refused");}
   if(!MessageDigest.isEqual(hmac(key,payload),sent))throw new Violation("witness_pin_refused");
   String signed=new String(payload,StandardCharsets.UTF_8);
   var f=content.matcher(signed);
   if(!f.matches()||!f.group(1).equals(witness.toString())||!f.group(2).equals(PURPOSE)||!f.group(3).equals(requestHash)||Long.parseLong(f.group(4))<now.getEpochSecond())
    throw new Violation("witness_pin_refused");
   return Db.sha(signed);
  };
 }
 static byte[] hmac(byte[] key,byte[] data){
  try{Mac m=Mac.getInstance("HmacSHA256");m.init(new SecretKeySpec(key,"HmacSHA256"));return m.doFinal(data);}
  catch(GeneralSecurityException e){throw new IllegalStateException(e);}
 }
}
