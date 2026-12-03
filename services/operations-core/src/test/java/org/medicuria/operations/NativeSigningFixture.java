package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.operations.domain.OperationWorkflow;
import tools.jackson.databind.json.JsonMapper;

/** Synthetic key material: a throwaway wrapping key and a throwaway M05 attestation key. */
final class NativeSigningFixture {
 static final JsonMapper JSON=JsonMapper.builder().build();
 static final KeyPair M05=pair(),STRANGER=pair();
 private static KeyPair pair(){try{return KeyPairGenerator.getInstance("Ed25519").generateKeyPair();}catch(GeneralSecurityException e){throw new IllegalStateException(e);}}
 static SigningKeys keys(){
  byte[] kek=new byte[32];new SecureRandom().nextBytes(kek);
  return new SigningKeys(Map.of("kek-1",kek),"kek-1",Map.of("m05-1",M05.getPublic()),JSON);
 }
 static SigningKeys unconfigured(){return new SigningKeys(Map.of(),"",Map.of(),JSON);}
 static SigningSettings settings(int countersignatures,List<SigningSettings.Rule> more){
  var rules=new ArrayList<>(more);rules.add(new SigningSettings.Rule(null,List.of("SYNTHETIC_SIGN"),List.of("SYNTHETIC_SIGN"),countersignatures));
  return new SigningSettings(true,true,365,List.of("SYNTHETIC_OPERATE"),rules);
 }
 /** One officer proposes, another approves that version. */
 static void apply(NativeSigningService signing,OperationWorkflow.Actor proposer,SigningSettings v){
  long next=(Long)signing.settings(proposer).get("version")+1;
  signing.saveSettings(proposer,new NativeSigningService.SettingsRequest(next-1,v,UUID.randomUUID()));
  signing.decideSettings(new OperationWorkflow.Actor(UUID.randomUUID(),proposer.cell(),proposer.facility(),Set.of("m31:approve")),next,new NativeSigningService.SettingsDecisionRequest(true,UUID.randomUUID()));
 }
 private static String b64(byte[] v){return Base64.getUrlEncoder().withoutPadding().encodeToString(v);}
 static String attest(KeyPair key,OperationWorkflow.Actor a,Instant at,long life,Map<String,Object> change,String...codes){
  var claims=new TreeMap<String,Object>(Map.of("iss","medicuria-m05","aud","medicuria-document-signing","sub",a.actor().toString(),"cell",a.cell().toString(),
   "facility",a.facility().toString(),"codes",List.of(codes),"iat",at.getEpochSecond(),"exp",at.getEpochSecond()+life,"jti",UUID.randomUUID().toString()));
  claims.putAll(change);
  try{
   String input=b64("{\"alg\":\"EdDSA\",\"kid\":\"m05-1\"}".getBytes(StandardCharsets.UTF_8))+"."+b64(JSON.writeValueAsBytes(claims));
   var s=Signature.getInstance("Ed25519");s.initSign(key.getPrivate());s.update(input.getBytes(StandardCharsets.US_ASCII));
   return input+"."+b64(s.sign());
  }catch(GeneralSecurityException e){throw new IllegalStateException(e);}
 }
 static String attest(OperationWorkflow.Actor a,String...codes){return attest(M05,a,Instant.now(),60,Map.of(),codes);}
 private NativeSigningFixture(){}
}
