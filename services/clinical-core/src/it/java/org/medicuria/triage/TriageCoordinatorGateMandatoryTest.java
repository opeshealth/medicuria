package org.medicuria.triage;

import java.lang.reflect.Modifier;
import java.nio.file.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** No permissive path by omission: the coordinator has no constructor without a gate, a null gate is refused, and main contains no allow-all gate. */
final class TriageCoordinatorGateMandatoryTest {
 @Test void everyPublicConstructorRequiresAGate(){
  for(var c:TriageCommandCoordinator.class.getDeclaredConstructors()){
   if(!Modifier.isPublic(c.getModifiers()))continue;
   assertTrue(java.util.Arrays.asList(c.getParameterTypes()).contains(TriageCommandCoordinator.PatientGate.class),"constructor without a gate: "+c);
  }
 }
 @Test void aNullGateIsRefused(){
  assertThrows(NullPointerException.class,()->new TriageCommandCoordinator(null,TestPatientGates.ALLOW_ALL));
  assertThrows(NullPointerException.class,()->new TriageCommandCoordinator((TriagePersistencePort)java.lang.reflect.Proxy.newProxyInstance(TriagePersistencePort.class.getClassLoader(),new Class<?>[]{TriagePersistencePort.class},(p,m,a)->null),null));
 }
 @Test void mainTreeHasNoAllowAllGateAndNoOneArgumentConstruction()throws Exception{
  try(var files=Files.walk(Path.of("src/main/java"))){
   for(var f:files.filter(p->p.toString().endsWith(".java")).toList()){
    String s=Files.readString(f);
    assertFalse(s.contains("ALLOW_ALL"),f.toString());
    assertFalse(s.matches("(?s).*new TriageCommandCoordinator[(][A-Za-z0-9_]+[)].*"),f.toString());
   }
  }
 }
}
