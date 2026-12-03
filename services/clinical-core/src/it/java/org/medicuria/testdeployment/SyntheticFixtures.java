package org.medicuria.testdeployment;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

/** Test fixtures: a complete, valid synthetic environment that each negative test then breaks in exactly one way. Synthetic values only. */
final class SyntheticFixtures {
 private SyntheticFixtures(){}
 static final SyntheticTestKit.KeyMaterial KEY=SyntheticTestKit.generate("synthetic-test-kid-0001");
 static final SyntheticTestKit.KeyMaterial OTHER_KEY=SyntheticTestKit.generate("synthetic-test-kid-0001");
 static final String ISSUER="https://idp.synthetic-issuer.invalid";
 static final String AUDIENCE="medicuria-synthetic-cell";
 static final UUID TENANT=UUID.randomUUID(),FACILITY=UUID.randomUUID();

 static Path rosterFile(Path dir,String body)throws Exception{Path p=dir.resolve("roster-"+UUID.randomUUID()+".txt");Files.writeString(p,body);return p;}
 static String rosterLine(int n,UUID actor,UUID tenant,UUID facility,String caps,String patients,boolean fac,boolean shift,boolean revoked){
  String g="grant."+n+".";
  return g+"actor="+actor+"\n"+g+"tenant="+tenant+"\n"+g+"facility="+facility+"\n"+g+"capabilities="+caps+"\n"+g+"patients="+patients+"\n"+g+"facilityActive="+fac+"\n"+g+"shiftActive="+shift+"\n"+g+"revoked="+revoked+"\n";
 }
 static final String HEADER="schema=medicuria.synthetic-roster.v1\nsynthetic=true\n";

 static Map<String,String> env(Path roster){
  Map<String,String> e=new HashMap<>();
  e.put("MEDICURIA_TEST_DEPLOYMENT","true");
  e.put("MEDICURIA_SYNTHETIC_DATA_ACK",SyntheticDeploymentConfig.ACK_PHRASE);
  e.put("MEDICURIA_PROFILE","test-deployment");
  e.put("MEDICURIA_TEST_ISSUER",ISSUER);
  e.put("MEDICURIA_TEST_AUDIENCE",AUDIENCE);
  e.put("MEDICURIA_TEST_ISSUER_KID",KEY.kid());
  e.put("MEDICURIA_TEST_ISSUER_JWK_N",KEY.modulusB64Url());
  e.put("MEDICURIA_TEST_ISSUER_JWK_THUMBPRINT",KEY.thumbprint());
  e.put("MEDICURIA_TEST_DATA_KEY_ID","synthetic-test-key-0001");
  byte[] k=new byte[32];new java.security.SecureRandom().nextBytes(k);
  e.put("MEDICURIA_TEST_DATA_KEY_B64",Base64.getEncoder().encodeToString(k));
  e.put("MEDICURIA_TEST_ROSTER_FILE",roster.toString());
  e.put("MEDICURIA_TEST_DB_URL","jdbc:postgresql://127.0.0.1:5432/synthetic_test_db");
  e.put("MEDICURIA_TEST_DB_USER","medicuria_clinical_runtime");
  e.put("MEDICURIA_TEST_DB_PASSWORD","not-a-real-password");
  e.put("MEDICURIA_TEST_PORT","18480");
  return e;
 }
}
