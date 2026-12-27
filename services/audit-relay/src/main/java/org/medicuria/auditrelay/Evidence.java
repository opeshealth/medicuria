package org.medicuria.auditrelay;

import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.security.spec.PKCS8EncodedKeySpec;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

/** One source audit row expressed as the M34 ingest envelope. Holds identifiers and digests, never the row content. */
public final class Evidence {
 private Evidence(){}
 /**
  * One facility the relay serves. Streams and deliveries are keyed by cell and facility. A source whose first scope column is tenant_id
  * (the clinical database) is read with the tenant instead of the cell; where the two are the same id the tenant may be left out.
  */
 public record Scope(UUID cell,UUID facility,UUID tenant){
  public Scope{Objects.requireNonNull(cell);Objects.requireNonNull(facility);Objects.requireNonNull(tenant);}
  public Scope(UUID cell,UUID facility){this(cell,facility,cell);}
  /** The value of the source's first scope column for this scope. */
  public UUID first(Registry.Source s){return "tenant_id".equals(s.scopeColumns().get(0))?tenant:cell;}
 }
 public record SourceRow(UUID eventId,UUID actor,UUID subject,String action,String outcome,Instant occurredAt,String canonicalJson){}
 public record Envelope(UUID streamId,UUID sourceId,UUID sourceEventId,UUID sourceActor,UUID subjectRef,long sequence,String action,
   String outcome,String payloadSha256,UUID proofId,Instant occurredAt){
  public Envelope{occurredAt=occurredAt.truncatedTo(ChronoUnit.MICROS);}
  /** The same digest as org.medicuria.auditcore.AuditStore.envelope; a mismatch makes M34 refuse the event, which the HTTP tests exercise. */
  public String sha256(){
   return sha("M34|"+streamId+"|"+sourceId+"|"+sourceEventId+"|"+sourceActor+"|"+(subjectRef==null?"-":subjectRef.toString())+"|"+
    sequence+"|"+action+"|"+outcome+"|"+payloadSha256+"|"+occurredAt);
  }
 }
 public static String sha(String s){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));}
  catch(NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }
 public static UUID streamId(Registry.Source s,Scope scope){return Registry.uuid("medicuria-audit-stream|"+s.key()+"|"+scope.cell()+"|"+scope.facility());}
 /** Deterministic, so the external issuer and the relay agree on a proof id without talking to each other. */
 public static UUID proofId(Registry.Source s,UUID eventId){return Registry.uuid("medicuria-audit-proof|"+s.key()+"|"+eventId);}
 /** M34 action codes are upper snake case. Source codes such as patient:read are mapped; anything unusable is refused. */
 public static String action(String raw){
  if(raw==null)throw new IllegalArgumentException("source_action_missing");
  String a=raw.strip().toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9_]","_");
  if(!a.matches("[A-Z][A-Z0-9_]{1,63}"))throw new IllegalArgumentException("source_action_unmappable");
  return a;
 }
 /**
  * The action of a row about a hospital setting, with the setting in it: SETTING_CHANGE__M22_EXPIRY_WARNING_DAYS. Two underscores part what was done from
  * the setting, because the name of a setting may hold any word. A longer code is cut at the 64 characters M34 takes. Any other row keeps its own action.
  */
 static String settingAction(Registry.Source s,String raw,String setting){
  if(s.setting()==null||setting==null||setting.isBlank()||raw==null)return raw;
  String code="SETTING_"+(s.setting().verb()!=null?s.setting().verb():raw)+"__"+setting;
  return code.length()>64?code.substring(0,64):code;
 }
 public static String outcome(Registry.Source s,String raw){
  if(s.outcome()==null)return "SUCCESS";
  String mapped=s.outcomeMap().get(raw);
  if(mapped==null)throw new IllegalArgumentException("source_outcome_unmapped");
  return mapped;
 }

 /** Signs the evidence an external proof publisher attests to. Without a configured key the relay does not run. */
 public static final class Signer {
  private final String keyId;private final PrivateKey key;
  public Signer(String keyId,PrivateKey key){
   if(keyId==null||!keyId.matches("[A-Za-z0-9._:-]{1,80}")||key==null)throw new IllegalArgumentException("relay_signing_not_configured");
   this.keyId=keyId;this.key=key;
  }
  /** Reads the signing key of the relay from its file. An unusable key stops the start-up. */
  public static Signer fromPkcs8File(String keyId,Path path){
   try{
    String pem=Files.readString(path,StandardCharsets.US_ASCII).replaceAll("-----[A-Z ]+-----","").replaceAll("\\s","");
    return new Signer(keyId,KeyFactory.getInstance("Ed25519").generatePrivate(new PKCS8EncodedKeySpec(Base64.getDecoder().decode(pem))));
   }catch(java.io.IOException|GeneralSecurityException|IllegalArgumentException e){throw new IllegalStateException("relay_signing_key_unusable");}
  }
  public String keyId(){return keyId;}
  public String sign(UUID proofId,String envelopeSha256){
   try{
    Signature s=Signature.getInstance("Ed25519");s.initSign(key);
    s.update(("M34-RELAY|"+proofId+"|"+envelopeSha256).getBytes(StandardCharsets.UTF_8));
    return Base64.getEncoder().encodeToString(s.sign());
   }catch(GeneralSecurityException e){throw new IllegalStateException("relay_signing_failed",e);}
  }
 }
}
