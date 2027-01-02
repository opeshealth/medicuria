package org.medicuria.testdeployment;

import java.io.IOException;
import java.nio.file.*;
import java.util.*;
import java.util.regex.*;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/**
 * The image that hospitals run starts SyntheticTestCompositionRoot (services/clinical-core/Dockerfile), not ProductionCompositionRoot. A handler, relay, job
 * or check wired only in the production root is therefore written and tested but never works: the payment check of laboratory and imaging was such a case.
 * This test reads both sources without a database and fails when the running root lacks what the other one has. A difference that is meant stands in
 * DELIBERATE with its reason; an entry that is no longer a difference must be removed.
 */
final class SyntheticRootParityTest {
 private static final Path MAIN=Path.of("src/main/java/org/medicuria");
 private static final Map<String,String> DELIBERATE=Map.of(
  "ClinicalKmsProvider","key custody: this root takes its one key from its settings (SyntheticKeyResolver)",
  "KmsKeyResolver","key custody: this root takes its one key from its settings (SyntheticKeyResolver)",
  "PatientCareScopePort","the staff file or the registry of the facility decides which patients are in scope (SyntheticRoster)",
  "PinnedJwksVerifier","one issuer key pinned by the settings (SyntheticTestIdentityVerifier)",
  "ProductionAdmissionBoundary","sign-in passes SyntheticRoster.admission",
  "WorkforceGrantRoster","rights come from the staff file and the identity database (SyntheticRoster, SyntheticStaffRights)",
  "ProductionRouter","routes are dispatched by path prefix (PrefixRouter)",
  "ProductionStartupRefused","this root refuses with SyntheticDeploymentRefused",
  "requireForEnabledLaboratory()","this root sweeps every facility of the staff file when no list is set, and only warns when the sweep is off");

 private static String code(Path p)throws IOException{
  return Files.readString(p).replaceAll("(?s)/\\*.*?\\*/","").replaceAll("(?m)(^|\\s)//.*$","").replaceAll("(?m)^import .*$","").replaceAll("\"(\\\\.|[^\"\\\\])*\"","\"\"");
 }
 private static Map<String,Integer> count(String text,String regex,Set<String> known,String suffix){
  Map<String,Integer> out=new TreeMap<>();
  for(Matcher m=Pattern.compile(regex).matcher(text);m.find();)if(known.contains(m.group(1)))out.merge(m.group(1)+suffix,1,Integer::sum);
  return out;
 }

 @Test void theRunningRootWiresEverythingTheProductionRootWires()throws Exception{
  Path productionRoot=MAIN.resolve("production/ProductionCompositionRoot.java"),runningRoot=MAIN.resolve("testdeployment/SyntheticTestCompositionRoot.java");
  Set<String> classes=new HashSet<>(),wiring=new HashSet<>();
  try(Stream<Path> files=Files.walk(MAIN)){
   for(Path p:files.filter(f->f.toString().endsWith(".java")).toList()){
    String name=p.getFileName().toString().replace(".java","");
    classes.add(name);
    if(p.equals(productionRoot)||p.equals(runningRoot))continue;
    // What connects one part to another after it was made: a public method that takes something and answers its own class or nothing.
    for(Matcher m=Pattern.compile("public (?:static )?(?:"+Pattern.quote(name)+"|void) (\\w+)\\([^)]").matcher(code(p));m.find();)wiring.add(m.group(1));
   }
  }
  wiring.removeAll(Set.of("handle","open","close","set","get","init","put","add","log","send","println","create","next"));
  String production=code(productionRoot),running=code(runningRoot);
  Set<String> missing=new TreeSet<>();
  Map<String,Integer> classesHere=count(running,"\\b([A-Z]\\w+)",classes,"");
  for(String c:count(production,"\\b([A-Z]\\w+)",classes,"").keySet())if(!c.equals("ProductionCompositionRoot")&&!classesHere.containsKey(c))missing.add(c);
  Map<String,Integer> callsHere=count(running,"\\.\\s*([a-z]\\w*)\\(",wiring,"()");
  // Counted, because one check may be given to several handlers (withServicePayment: medicines, laboratory, imaging).
  count(production,"\\.\\s*([a-z]\\w*)\\(",wiring,"()").forEach((call,n)->{if(callsHere.getOrDefault(call,0)<n)missing.add(call);});
  Set<String> forgotten=new TreeSet<>(missing);forgotten.removeAll(DELIBERATE.keySet());
  assertEquals(Set.of(),forgotten,"wired in ProductionCompositionRoot only: demo and live never run it. Wire it in SyntheticTestCompositionRoot too, or give the reason in DELIBERATE");
  Set<String> stale=new TreeSet<>(DELIBERATE.keySet());stale.removeAll(missing);
  assertEquals(Set.of(),stale,"no longer a difference: remove it from DELIBERATE");
 }
 @Test void bothRootsCheckThePatientBeforeABedIsGiven()throws Exception{
  assertTrue(code(MAIN.resolve("production/ProductionCompositionRoot.java")).contains("new GatedPlacementGuard(encounters,clock,patientGate)"));
  assertTrue(code(MAIN.resolve("testdeployment/SyntheticTestCompositionRoot.java")).contains("new GatedPlacementGuard(gateway,clock,patients)"),"a merged record gets no bed");
 }
 /** A relay handed out by assemble() but never started delivers nothing and says nothing. */
 @Test void everyRelayOfAnAssemblyIsStarted()throws Exception{
  for(String root:List.of("production/ProductionCompositionRoot.java","testdeployment/SyntheticTestCompositionRoot.java")){
   String text=code(MAIN.resolve(root));
   int relays=0;
   for(Matcher m=Pattern.compile("ClinicalOutboxRunner (\\w+)[,)]").matcher(text);m.find();relays++)
    assertTrue(text.contains("a."+m.group(1)+"().start("),root+" never starts "+m.group(1));
   assertTrue(relays>=4,root+": relays found: "+relays);
  }
 }
 /** The hospital mode wires no module of its own: it starts the assembly compared above, so what holds for one holds for both. */
 @Test void theHospitalModeStartsTheSameAssembly()throws Exception{
  String start=code(MAIN.resolve("hospital/HospitalClinicalCoreApplication.java"));
  assertTrue(start.contains("SyntheticTestCompositionRoot.assembleAndStartWorkers(cfg,")&&start.contains("SyntheticTestCompositionRoot.serve(HospitalClinicalCoreApplication.class,cfg,assembly)"));
  try(Stream<Path> files=Files.walk(MAIN.resolve("hospital"))){
   for(Path p:files.filter(f->f.toString().endsWith(".java")).toList()){
    String text=code(p);
    for(String own:List.of("routes","HttpHandler(","Relay","Worker.configured","Jdbc","new PrefixRouter"))assertFalse(text.contains(own),p+" wires "+own+" itself: put it in the shared assembly");
   }
  }
  String assembly=code(MAIN.resolve("testdeployment/SyntheticTestCompositionRoot.java"));
  assertEquals(1,Pattern.compile("new Assembly\\(").matcher(assembly).results().count(),"one assembly");
  assertEquals(1,Pattern.compile("cfg\\.testSupportRoutes\\(\\)").matcher(assembly).results().count(),"the test support route is the only route one mode has and the other has not");
 }
 @Test void theImageStillStartsThisRoot()throws Exception{
  assertTrue(Files.readString(Path.of("Dockerfile")).contains("org.medicuria.testdeployment.SyntheticTestCompositionRoot\"]"),"when the image starts another root, compare with that one");
  assertTrue(Files.readString(Path.of("Dockerfile")).contains("if [ \\\"$MEDICURIA_PROFILE\\\" = hospital ]; then exec java $JAVA_OPTS -cp '/app/app.jar:/app/lib/*' org.medicuria.hospital.HospitalClinicalCoreApplication; fi;"),"only the exact profile starts the hospital mode");
 }
}
