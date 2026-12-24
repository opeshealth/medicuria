package org.medicuria.fleet.edge;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.Arrays;
import java.util.Base64;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.Callable;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * M39 edge-to-cell request proof, distinct from the control-plane routing HMAC.
 *
 * The gateway issues a short-lived proof after signed routing and a live fence.
 * A hospital cell verifies it under its own trusted JWT/mTLS enforcement and an
 * exclusive fence lease held through the entire clinical command transaction.
 *
 * Do NOT install as an unauthenticated user-facing admission mechanism.
 * A distributed replay store and local epoch lock are mandatory on cells.
 */
public final class CellEpochProof {
 private CellEpochProof(){}
 private static final String DOMAIN="medicuria.m39.edge-to-cell.v1";
 private static final int MAX_TOKEN_CHARS=3600;
 private static final int MAX_PAYLOAD_BYTES=2300;
 private static final long TTL_SECONDS=8;
 private static final long MAX_SKEW_SECONDS=2;
 private static final Base64.Encoder URL_ENCODER=Base64.getUrlEncoder().withoutPadding();
 private static final Base64.Decoder URL_DECODER=Base64.getUrlDecoder();
 private static final SecureRandom RNG=new SecureRandom();

 public static final class Denied extends RuntimeException {
  public Denied(String code){super(code,null,false,false);}
 }

 public record Binding(String routeKey,UUID cellId,UUID facilityId,
   long placementEpoch,long directoryVersion) {
  public Binding {
   if(!validRoute(routeKey)||cellId==null||facilityId==null||
      cellId.equals(new UUID(0,0))||facilityId.equals(new UUID(0,0))||
      placementEpoch<1||directoryVersion<1)
    throw new Denied("invalid_cell_fence_binding");
  }
 }

 /** Must hold the atomic local epoch lock for the entire clinical transaction. */
 @FunctionalInterface public interface FencedTransaction {
  <T> T withinFence(Binding binding,Callable<T> command) throws Exception;
 }

 /** Atomically reject replayed nonces across ALL cell replicas; insert once. */
 @FunctionalInterface public interface DistributedReplayStore {
  boolean markFirst(UUID cellId,String nonce,Instant expiresAt) throws Exception;
 }

 private record Wire(String keyId,Binding binding,String method,String path,String query,
   long issuedAt,long expiresAt,String nonce,String bearerSha256,String bodySha256){}

 public static final class Issuer {
  private final byte[] secret;
  private final String keyId;
  private final Clock clock;
  public Issuer(String keyId,byte[] secret,Clock clock) {
   checkKeyId(keyId);
   this.keyId=keyId;
   this.secret=validatedSecret(secret);
   this.clock=Objects.requireNonNull(clock);
  }
  /**
   * Makes the short-lived signed proof the gateway sends along. It covers the route, the staff token and the exact request, so it cannot be used for
   * another one.
   */
  public String issue(Binding binding,String method,String path,String query,
    String bearerToken,byte[] body){
   Objects.requireNonNull(binding);
   validateRequest(method,path,query,bearerToken,body);
   long now=clock.instant().getEpochSecond();
   byte[] nonce=new byte[16];RNG.nextBytes(nonce);
   Wire w=new Wire(keyId,binding,method,path,query==null?"":query,
    now,now+TTL_SECONDS,URL_ENCODER.encodeToString(nonce),
    sha256(bearerToken.getBytes(StandardCharsets.UTF_8)),sha256(body));
   byte[] encoded=encode(w);
   return "e1."+URL_ENCODER.encodeToString(encoded)+"."+URL_ENCODER.encodeToString(hmac(secret,encoded));
  }
 }

 public static final class Guard {
  private final Map<String,byte[]> keys;
  private final Clock clock;
  private final DistributedReplayStore replay;
  private final FencedTransaction fence;
  /** Needs at least one key, and at most six, so keys can be changed without a stop. */
  public Guard(Map<String,byte[]> trustedKeys,Clock clock,DistributedReplayStore replay,
   FencedTransaction fence){
   Objects.requireNonNull(trustedKeys);
   if(trustedKeys.isEmpty()||trustedKeys.size()>6)throw new Denied("cell_proof_keys_missing");
   java.util.Map<String,byte[]> copy=new java.util.HashMap<>();
   trustedKeys.forEach((id,key)->{checkKeyId(id);copy.put(id,validatedSecret(key));});
   this.keys=Map.copyOf(copy);
   this.clock=Objects.requireNonNull(clock);
   this.replay=Objects.requireNonNull(replay);
   this.fence=Objects.requireNonNull(fence);
  }

  /**
   * This must run only AFTER downstream TLS client-certificate verification,
   * independent JWT signature/issuer/audience + professional grant checks.
   * Request header values are never used to choose a cell or facility.
   *
   * A real cell implementation must atomically read/lock its authoritative
   * placement row inside the SAME DB transaction as the clinical operation;
   * route switches require a conflicting lock. A preflight-only read does
   * not implement this interface correctly.
   */
  public <T> T execute(String proof,Binding trustedLocalBinding,String method,String path,
    String query,String independentlyVerifiedBearer,byte[] body,Callable<T> operation){
   if(trustedLocalBinding==null||operation==null)
    throw new Denied("cell_fence_unavailable");
   validateRequest(method,path,query,independentlyVerifiedBearer,body);
   Wire parsed=parseAndVerify(proof);
   long now=clock.instant().getEpochSecond();
   if(parsed.issuedAt()>now+MAX_SKEW_SECONDS || parsed.expiresAt()<now ||
      parsed.expiresAt()-parsed.issuedAt()!=TTL_SECONDS ||
      parsed.issuedAt()<now-TTL_SECONDS-MAX_SKEW_SECONDS)
    throw new Denied("cell_proof_expired");
   if(!trustedLocalBinding.equals(parsed.binding()) ||
      !method.equals(parsed.method())||!path.equals(parsed.path())||
      !(query==null?"":query).equals(parsed.query()) ||
      !MessageDigest.isEqual(decodedHash(parsed.bearerSha256()),
       decodedHash(sha256(independentlyVerifiedBearer.getBytes(StandardCharsets.UTF_8))))||
      !MessageDigest.isEqual(decodedHash(parsed.bodySha256()),decodedHash(sha256(body))))
    throw new Denied("cell_proof_binding_mismatch");
   try{
    return fence.withinFence(trustedLocalBinding,()->{
     if(!replay.markFirst(trustedLocalBinding.cellId(),parsed.nonce(),
       Instant.ofEpochSecond(parsed.expiresAt())))
      throw new Denied("cell_proof_replay");
     return operation.call();
    });
   }catch(Denied d){throw d;}
   catch(Exception e){throw new Denied("cell_fence_unavailable");}
  }

  /** Checks the form and the signature of a proof. Only one spelling of a proof is accepted, so a copy written differently cannot pass as new. */
  private Wire parseAndVerify(String proof) {
   if(proof==null||proof.length()<80||proof.length()>MAX_TOKEN_CHARS ||
     !proof.matches("e1\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]{43}"))
    throw new Denied("invalid_cell_proof");
   String[] parts=proof.split("\\.",-1);
   if(parts.length!=3)throw new Denied("invalid_cell_proof");
   try{
    byte[] payload=URL_DECODER.decode(parts[1]),sig=URL_DECODER.decode(parts[2]);
    if(payload.length<50||payload.length>MAX_PAYLOAD_BYTES||sig.length!=32)
     throw new Denied("invalid_cell_proof");
    Wire w=decode(payload);
    byte[] key=keys.get(w.keyId());
    if(key==null||!MessageDigest.isEqual(hmac(key,payload),sig))
     throw new Denied("invalid_cell_proof_signature");
    if(!URL_ENCODER.encodeToString(payload).equals(parts[1])||
       !URL_ENCODER.encodeToString(sig).equals(parts[2]))
     throw new Denied("invalid_cell_proof");
    return w;
   }catch(Denied d){throw d;}
   catch(Exception e){throw new Denied("invalid_cell_proof");}
  }
 }

 private static String sha256(byte[] value){
  try{return java.util.HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value));}
  catch(Exception e){throw new IllegalStateException("sha256_unavailable");}
 }
 private static byte[] decodedHash(String sha){
  if(sha==null||!sha.matches("[0-9a-f]{64}"))throw new Denied("invalid_cell_proof");
  return java.util.HexFormat.of().parseHex(sha);
 }
 private static byte[] hmac(byte[] key,byte[] payload) {
  try{
   Mac mac=Mac.getInstance("HmacSHA256");
   mac.init(new SecretKeySpec(key,"HmacSHA256"));
   mac.update(DOMAIN.getBytes(StandardCharsets.UTF_8));
   mac.update((byte)0);
   return mac.doFinal(payload);
  }catch(Exception e){throw new Denied("cell_proof_crypto_unavailable");}
 }
 private static byte[] validatedSecret(byte[] input){
  if(input==null||input.length<32||input.length>128)throw new Denied("cell_proof_keys_missing");
  return input.clone();
 }
 private static void checkKeyId(String id){
  if(id==null||!id.matches("[a-z0-9][a-z0-9_-]{2,31}"))
   throw new Denied("invalid_cell_proof_key_id");
 }
 private static boolean validRoute(String v){
  return v!=null&&v.matches("[a-z0-9][a-z0-9.-]{2,119}");
 }
 private static void validateRequest(String method,String path,String query,String token,byte[] body) {
  if(method==null||!java.util.Set.of("GET","POST","PUT","PATCH","DELETE").contains(method)||
    !CellEdgeForwarder.validPath(path)||!CellEdgeForwarder.validQuery(query)||
    token==null||token.isBlank()||token.length()>16384||body==null||
    body.length>CellEdgeForwarder.MAX_REQUEST_BYTES)
   throw new Denied("invalid_cell_proof_request");
 }

 /** Writes the proof in one fixed form; the signature covers these bytes. */
 private static byte[] encode(Wire w){
  try{
   ByteArrayOutputStream bytes=new ByteArrayOutputStream();
   DataOutputStream out=new DataOutputStream(bytes);
   out.writeInt(1);
   out.writeUTF(w.keyId());
   out.writeUTF(w.binding().routeKey());
   out.writeUTF(w.binding().cellId().toString());
   out.writeUTF(w.binding().facilityId().toString());
   out.writeLong(w.binding().placementEpoch());
   out.writeLong(w.binding().directoryVersion());
   out.writeUTF(w.method());out.writeUTF(w.path());out.writeUTF(w.query());
   out.writeLong(w.issuedAt());out.writeLong(w.expiresAt());
   out.writeUTF(w.nonce());out.writeUTF(w.bearerSha256());out.writeUTF(w.bodySha256());
   out.flush();
   if(bytes.size()>MAX_PAYLOAD_BYTES)throw new Denied("cell_proof_payload_too_large");
   return bytes.toByteArray();
  }catch(Denied d){throw d;}
  catch(Exception e){throw new Denied("invalid_cell_proof_request");}
 }
 /** Reads the bytes back and refuses any that the fixed form would not have written. */
 private static Wire decode(byte[] bytes) throws Exception{
  try(DataInputStream in=new DataInputStream(new ByteArrayInputStream(bytes))){
   if(in.readInt()!=1)throw new Denied("invalid_cell_proof");
   String id=in.readUTF();checkKeyId(id);
   Binding b=new Binding(in.readUTF(),UUID.fromString(in.readUTF()),
     UUID.fromString(in.readUTF()),in.readLong(),in.readLong());
   String method=in.readUTF(),path=in.readUTF(),query=in.readUTF();
   long issued=in.readLong(),expires=in.readLong();
   String nonce=in.readUTF(),bearerHash=in.readUTF(),bodyHash=in.readUTF();
   if(in.available()!=0||!nonce.matches("[A-Za-z0-9_-]{22}")||
     !URL_ENCODER.encodeToString(URL_DECODER.decode(nonce)).equals(nonce))
    throw new Denied("invalid_cell_proof");
   decodedHash(bearerHash);decodedHash(bodyHash);
   validateRequest(method,path,query,"verified-token",new byte[0]);
   Wire w=new Wire(id,b,method,path,query,issued,expires,nonce,bearerHash,bodyHash);
   if(!Arrays.equals(encode(w),bytes))throw new Denied("invalid_cell_proof");
   return w;
  }
 }
}
