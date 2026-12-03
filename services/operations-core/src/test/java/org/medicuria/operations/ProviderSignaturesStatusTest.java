package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Duration;
import java.util.*;
import org.junit.jupiter.api.Test;

/** M37-S03 shows only whether receipt keys are set; the key material never leaves the secret store. */
class ProviderSignaturesStatusTest {
 @Test void statusTellsOnlyWhetherKeysAreSet(){
  assertEquals(Map.of("configured",false,"keyCount",0),new ProviderSignatures(Optional.empty()).status());
  var two=new ProviderSignatures(Optional.of(new ProviderSignature(Map.of("k1",new byte[32],"k2",new byte[40]),Duration.ofMinutes(5))));
  Map<String,Object> s=two.status();
  assertEquals(Map.of("configured",true,"keyCount",2),s);
  assertFalse(s.toString().contains("k1"),"no key id or secret is reported");
 }
}
