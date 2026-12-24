package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * HMAC-SHA256 callback authentication with key-id rotation. The signed string binds provider, cell,
 * facility, timestamp and the exact raw body, so a valid callback cannot be replayed to another tenant.
 */
public final class ProviderSignature {
 public static final int MAX_BODY=16*1024;
 private final Map<String,byte[]> keys;
 private final Duration skew;
 public ProviderSignature(Map<String,byte[]> keysById,Duration skew){
  if(keysById.isEmpty())throw new IllegalArgumentException("no_keys");
  for(var e:keysById.entrySet())
   if(!e.getKey().matches("[A-Za-z0-9_-]{1,40}")||e.getValue().length<32)throw new IllegalArgumentException("weak_key");
  this.keys=Map.copyOf(keysById);this.skew=skew;
 }
 /** Number of keys accepted now; more than one while a key is being replaced. */
 public int keyCount(){return keys.size();}
 /** The signature a provider must send for this body. Provider, cell, facility and time are part of it. */
 public static String sign(byte[] key,String provider,UUID cell,UUID facility,long epochSeconds,byte[] body){
  try{
   Mac mac=Mac.getInstance("HmacSHA256");mac.init(new SecretKeySpec(key,"HmacSHA256"));
   mac.update((provider+"|"+cell+"|"+facility+"|"+epochSeconds+"|").getBytes(StandardCharsets.UTF_8));
   return HexFormat.of().formatHex(mac.doFinal(body));
  }catch(java.security.GeneralSecurityException e){throw new IllegalStateException("hmac_unavailable");}
 }
 /** Throws WorkflowViolation("callback_rejected") for every failure; the reason is never echoed. */
 public void verify(String provider,UUID cell,UUID facility,String keyId,String timestamp,
                    String signatureHex,byte[] body,Instant now){
  try{
   byte[] key=keyId==null?null:keys.get(keyId);
   if(key==null||body==null||body.length>MAX_BODY||timestamp==null||signatureHex==null||
      !signatureHex.matches("[0-9a-f]{64}"))throw new WorkflowViolation("callback_rejected");
   long ts=Long.parseLong(timestamp);
   if(Math.abs(now.getEpochSecond()-ts)>skew.toSeconds())throw new WorkflowViolation("callback_rejected");
   byte[] expected=sign(key,provider,cell,facility,ts,body).getBytes(StandardCharsets.US_ASCII);
   if(!MessageDigest.isEqual(expected,signatureHex.getBytes(StandardCharsets.US_ASCII)))
    throw new WorkflowViolation("callback_rejected");
  }catch(NumberFormatException e){throw new WorkflowViolation("callback_rejected");}
 }
}
