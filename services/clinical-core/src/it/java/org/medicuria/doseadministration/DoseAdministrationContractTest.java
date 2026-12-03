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
 @Test void doseValuesAreExactPositiveDecimals(){
  assertEquals(0,DoseAdministrationModel.parseDose("2.50").compareTo(DoseAdministrationModel.parseDose("2.5")));
  for(String bad:List.of("0","0.0","-1","1e3","+1","abc","","1.1234567",".5"))assertThrows(SafetyRefused.class,()->DoseAdministrationModel.parseDose(bad),bad);
  assertThrows(SafetyRefused.class,()->DoseAdministrationModel.parseDose(null));
 }
}
