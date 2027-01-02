package org.medicuria.testdeployment;

import java.io.IOException;
import java.nio.file.*;
import java.util.*;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** Structural proof that the test-only package is additive: nothing production references it, the default build does not compile it, and the mode is never request-selectable. */
final class SyntheticIsolationTest {
 private static final Path MAIN=Path.of("src/main/java");
 private static List<Path> sources(Path root)throws IOException{try(Stream<Path> s=Files.walk(root)){return s.filter(p->p.toString().endsWith(".java")).toList();}}
 /** The hospital mode starts the same assembly, is left out of the default build in the same way and has its own start-up gate. */
 private static boolean inHospitalMode(Path p){return p.toString().replace('\\','/').contains("/org/medicuria/hospital/");}
 private static boolean inPackage(Path p){return p.toString().replace('\\','/').contains("/org/medicuria/testdeployment/");}

 @Test void noProductionSourceReferencesTheTestOnlyPackage()throws Exception{
  int checked=0;
  for(Path p:sources(MAIN)){
   if(inPackage(p)||inHospitalMode(p))continue;checked++;
   String text=Files.readString(p);
   assertFalse(text.matches("(?s).*(testdeployment|SyntheticTest|SyntheticRoster|SyntheticDeployment|SyntheticKeyResolver|org\\.medicuria\\.hospital\\.).*"),p+" must not reference the synthetic test package");
  }
  assertTrue(checked>300,"scanned the real production tree: "+checked);
 }
 @Test void theDefaultMavenBuildExcludesThePackageAndOnlyTheNamedProfileIncludesIt()throws Exception{
  String pom=Files.readString(Path.of("pom.xml"));
  assertTrue(pom.contains("<exclude>org/medicuria/testdeployment/**</exclude>")&&pom.contains("<testExclude>org/medicuria/testdeployment/**</testExclude>"));
  assertTrue(pom.contains("<exclude>org/medicuria/hospital/**</exclude>"));
  assertTrue(pom.contains("<id>synthetic-test-deployment</id>")&&pom.contains("combine.self=\"override\""));
  assertFalse(pom.contains("<activeByDefault>"),"the profile is never active by default");
  assertFalse(pom.contains("<activation>"),"no automatic activation (property, JDK or OS)");
 }
 @Test void theModeIsDecidedFromTheProcessEnvironmentOnlyAndNeverFromARequest()throws Exception{
  for(Path p:sources(MAIN)){
   if(!inPackage(p))continue;
   String name=p.getFileName().toString(),text=Files.readString(p);
   boolean mayReadEnv=name.equals("SyntheticTestCompositionRoot.java")||name.equals("SyntheticTestKit.java")||name.equals("PatientAttributeImport.java");
   if(!mayReadEnv)assertFalse(text.contains("System.getenv")||text.contains("System.getProperty"),name+" must not read the environment");
   // the only request-derived inputs are the bearer, the URL ids and (for provisioning) nothing in the body
   assertFalse(text.matches("(?s).*getFirst\\(\"X-Medicuria.*"),name+" must not read a mode header");
   assertFalse(text.contains("getRequestURI().getQuery")||text.contains("getRawQuery().split"),name+" must not read mode from a query string");
  }
 }
 /** Not test-only: what the assembly asks of either mode, and the operator command that adds former numbers of patients. */
 private static final Set<String> SHARED=Set.of("InstallationProfile.java","PatientAttributeImport.java");
 @Test void everyTestOnlyClassNameIsConspicuous()throws Exception{
  for(Path p:sources(MAIN)){if(inPackage(p)&&!SHARED.contains(p.getFileName().toString()))assertTrue(p.getFileName().toString().startsWith("Synthetic"),p.toString());}
 }
}
