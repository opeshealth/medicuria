package org.medicuria.hr.gate;

import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.spec.X509EncodedKeySpec;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;

/**
 * Signed proof that a phone was at the hospital gate. The gate signs the challenge with its own key; the proof is valid for 90 seconds, so a photograph
 * of it is of no use later.
 */
public final class GateProof {
 private GateProof(){}
 public static String digest(String binding){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(binding.getBytes(StandardCharsets.UTF_8)));}
  catch(NoSuchAlgorithmException impossible){throw new IllegalStateException(impossible);}
 }
 private static byte[] message(String challenge,String gate,long epoch){
  if(!challenge.matches("[a-f0-9]{64}")||!gate.matches("[A-Za-z0-9_-]{1,48}"))throw new IllegalArgumentException();
  return ("MEDICURIA-M24-GATE-V1\n"+challenge+"\n"+gate+"\n"+epoch).getBytes(StandardCharsets.US_ASCII);
 }
 /** Signs that this challenge was presented at this gate at this second. */
 public static String sign(PrivateKey key,String challenge,String gate,Instant at)throws GeneralSecurityException{
  Signature signature=Signature.getInstance("Ed25519");
  signature.initSign(key);
  signature.update(message(challenge,gate,at.getEpochSecond()));
  return gate+"."+at.getEpochSecond()+"."+Base64.getUrlEncoder().withoutPadding().encodeToString(signature.sign());
 }
 /** Returns the gate the proof names, or throws. Accepted from 5 seconds ahead (clocks differ) to 90 seconds old. */
 public static String verify(String publicKey,String challenge,String receipt,Instant now)throws GeneralSecurityException{
  if(receipt==null||receipt.length()>220)throw new SignatureException();
  String[] fields=receipt.split("\\.",-1);
  if(fields.length!=3||!fields[1].matches("[0-9]{1,12}"))throw new SignatureException();
  long epoch=Long.parseLong(fields[1]);
  if(epoch>now.getEpochSecond()+5||epoch<now.getEpochSecond()-90)throw new SignatureException();
  Signature signature=Signature.getInstance("Ed25519");
  signature.initVerify(KeyFactory.getInstance("Ed25519").generatePublic(new X509EncodedKeySpec(Base64.getDecoder().decode(publicKey))));
  signature.update(message(challenge,fields[0],epoch));
  if(!signature.verify(Base64.getUrlDecoder().decode(fields[2])))throw new SignatureException();
  return fields[0];
 }
}
