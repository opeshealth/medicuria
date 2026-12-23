package org.medicuria.doseadministration;

import java.nio.file.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.doseadministration.DoseAdministrationPorts.*;
import org.medicuria.safety.*;
import static org.junit.jupiter.api.Assertions.*;

/** No database: dark default, fail-closed ports, policy shape, and the source-level rule that M09 never mints a dose_id. */
final class DoseAdministrationContractTest {
 private static final Path SRC=Path.of("src/main/java/org/medicuria/doseadministration");
 @Test void theShippedPortsNeverPass(){
  var p=DoseAdministrationPorts.unintegrated();
  assertEquals("dose_source_unavailable",assertThrows(SafetyRefused.class,()->p.orders().lockDose(null,null,UUID.randomUUID())).code());
  assertEquals("dose_source_unavailable",assertThrows(SafetyRefused.class,()->p.orders().dueDoses(null,null,UUID.randomUUID())).code());
  assertEquals(Verdict.UNKNOWN,p.bedside().verify(null,null,null,null,null));
  assertEquals(ContentStatus.UNAVAILABLE,p.formulary().status(null,null,null));
  assertFalse(ModuleGate.fromEnvironment("M09").enabled(),"the process default is refusal");
 }
 @Test void doseIdIsNeverMintedHere()throws Exception{
  for(String f:List.of("DoseAdministrationJdbc.java","DoseAdministrationHttpHandler.java","DoseAdministrationModel.java","DoseAdministrationPorts.java")){
   String s=Files.readString(SRC.resolve(f));
   assertFalse(s.matches("(?s).*[dD]ose(?:Id)?\\s*=\\s*UUID\\.randomUUID.*"),f);
   assertFalse(s.contains("doseId=UUID.randomUUID"),f);
  }
  String h=Files.readString(SRC.resolve("DoseAdministrationHttpHandler.java"));
  assertTrue(h.contains("uuid(b.get(\"doseId\"))"),"the dose id comes from the request and must then resolve through the order port");
 }
 private static Map<String,Object> policy(){return SafetyJson.parseObject(DoseAdministrationPgFixture.policyJson(true,null));}
 @Test void everyPolicyFieldIsRequiredAndThereAreNoDefaults(){
  assertEquals(600L,DoseAdministrationModel.parsePolicy(1,policy()).checkValidSeconds());
  assertNull(DoseAdministrationModel.parsePolicy(1,policy()).downtimeProcedureRef());
  for(String k:policy().keySet()){var p=new LinkedHashMap<>(policy());p.remove(k);assertEquals("invalid_policy",assertThrows(SafetyRefused.class,()->DoseAdministrationModel.parsePolicy(1,p),k).code(),k);}
  var extra=new LinkedHashMap<>(policy());extra.put("defaultWitness",true);assertThrows(SafetyRefused.class,()->DoseAdministrationModel.parsePolicy(1,extra));
  var manualNotListed=new LinkedHashMap<>(policy());manualNotListed.put("manualIdentityMethods",List.of("NOT_LISTED"));assertThrows(SafetyRefused.class,()->DoseAdministrationModel.parsePolicy(1,manualNotListed));
  assertThrows(SafetyRefused.class,()->DoseAdministrationModel.parsePolicy(1,null));
 }
 @Test void siteListAndBedsidePinAreOptionalPolicySettingsWithTheDrawnDefault(){
  var p=DoseAdministrationModel.parsePolicy(1,policy());
  assertTrue(p.bedsideWitnessPin());assertEquals(List.of("EXISTING_DRIP_LINE","LEFT_ARM","RIGHT_ARM","ABDOMEN","THIGH"),p.administrationSites().stream().map(DoseAdministrationModel.Site::code).toList());
  var own=new LinkedHashMap<>(policy());own.put("bedsideWitnessPin",false);own.put("administrationSites",List.of(Map.of("code","LEFT_HAND","en","Left hand","fr","Main gauche","uses",List.of("VEIN"))));
  var q=DoseAdministrationModel.parsePolicy(1,own);assertFalse(q.bedsideWitnessPin());assertEquals("Main gauche",q.administrationSites().getFirst().fr());
  for(Object bad:List.of(List.of(),"LEFT_ARM",List.of(Map.of("code","LEFT_HAND")),List.of(Map.of("code","LEFT_HAND","en","Left hand","fr","Main gauche","uses",List.of("OTHER")))))
   {var x=new LinkedHashMap<>(policy());x.put("administrationSites",bad);assertThrows(SafetyRefused.class,()->DoseAdministrationModel.parsePolicy(1,x),String.valueOf(bad));}
 }
 /** A proof in the format of the sign-in service (/internal/step-up). */
 static String proof(byte[] key,UUID person,String purpose,String hash,long expires){return proof(key,person,purpose,hash,expires,"c3ludGhldGljLW5vbmNl");}
 static String proof(byte[] key,UUID person,String purpose,String hash,long expires,String nonce){
  byte[] payload=("v1|"+person+"|"+purpose+"|"+hash+"|"+expires+"|"+nonce).getBytes(java.nio.charset.StandardCharsets.UTF_8);
  var b64=Base64.getUrlEncoder().withoutPadding();
  return b64.encodeToString(payload)+"."+b64.encodeToString(WitnessPinProof.hmac(key,payload));
 }
 @Test void aWitnessProofIsGoodOnlyForItsPersonPurposeCheckAndTime(){
  byte[] key=new byte[32],other=new byte[32];Arrays.fill(other,(byte)1);var verifier=new WitnessPinProof(key);
  UUID w=UUID.randomUUID();String hash=WitnessPinProof.requestHash(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID());
  var now=java.time.Instant.ofEpochSecond(1_800_000_000L);long exp=now.getEpochSecond()+60;String good=proof(key,w,"MEDICATION_WITNESS",hash,exp);
  assertTrue(verifier.verify(good,w,hash,now).matches("[0-9a-f]{64}"));
  for(String bad:Arrays.asList(null,"","x.y",good+"A",proof(other,w,"MEDICATION_WITNESS",hash,exp),proof(key,w,"EMERGENCY_ACCESS",hash,exp),proof(key,UUID.randomUUID(),"MEDICATION_WITNESS",hash,exp),proof(key,w,"MEDICATION_WITNESS","0".repeat(64),exp),proof(key,w,"MEDICATION_WITNESS",hash,now.getEpochSecond()-1)))
   assertEquals("witness_pin_refused",assertThrows(SafetyRefused.class,()->verifier.verify(bad,w,hash,now)).code());
  assertTrue(WitnessPinProof.configured(Map.of()).isEmpty());assertTrue(WitnessPinProof.configured(Map.of(WitnessPinProof.KEY_FILE,"does-not-exist")).isEmpty());
 }
 /** Only a proof with the right key and the exact mark says that the witness's job may witness doses. */
 @Test void aProofSaysWhetherTheJobMayWitness(){
  byte[] key=new byte[32],other=new byte[32];Arrays.fill(other,(byte)1);var verifier=new WitnessPinProof(key);
  UUID w=UUID.randomUUID();String hash="0".repeat(64),job="JOB-"+"A".repeat(22);long exp=1_800_000_060L;
  String good=proof(key,w,"MEDICATION_WITNESS",hash,exp,job);
  assertTrue(verifier.jobAttested(good));assertTrue(verifier.verify(good,w,hash,java.time.Instant.ofEpochSecond(1_800_000_000L)).matches("[0-9a-f]{64}"));
  for(String bad:Arrays.asList(null,"","x.y",proof(key,w,"MEDICATION_WITNESS",hash,exp),proof(key,w,"MEDICATION_WITNESS",hash,exp,"A".repeat(22)),proof(key,w,"EMERGENCY_ACCESS",hash,exp,job),proof(other,w,"MEDICATION_WITNESS",hash,exp,job)))
   assertFalse(verifier.jobAttested(bad),String.valueOf(bad));
 }
 @Test void doseValuesAreExactPositiveDecimals(){
  assertEquals(0,DoseAdministrationModel.parseDose("2.50").compareTo(DoseAdministrationModel.parseDose("2.5")));
  for(String bad:List.of("0","0.0","-1","1e3","+1","abc","","1.1234567",".5"))assertThrows(SafetyRefused.class,()->DoseAdministrationModel.parseDose(bad),bad);
  assertThrows(SafetyRefused.class,()->DoseAdministrationModel.parseDose(null));
 }
}
