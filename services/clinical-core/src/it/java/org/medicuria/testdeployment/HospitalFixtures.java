package org.medicuria.testdeployment;

import java.nio.file.*;
import java.nio.file.attribute.PosixFilePermissions;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.medicuria.hospital.HospitalDeploymentConfig;

/** A complete, valid hospital environment that each negative test then breaks in exactly one way. The values are invented and belong to no installation. */
final class HospitalFixtures {
 private HospitalFixtures(){}
 static final Clock CLOCK=Clock.fixed(Instant.parse("2027-01-15T10:00:00Z"),ZoneOffset.UTC);
 static final String ADDRESS="https://records.hopital-lumiere.cm",ISSUER=ADDRESS+"/oidc",AUDIENCE="medicuria-clinical",KEY_ID="hpl-data-key-1",DATABASE="clinical";
 static final UUID CELL=UUID.randomUUID();
 static final String HEADER="schema=medicuria.service-roster.v1\n";

 /** The key file rules are POSIX rules: on a computer without them the configuration refuses, which has its own test. */
 static boolean posix(){return FileSystems.getDefault().supportedFileAttributeViews().contains("posix");}
 static void needsPosix(){Assumptions.assumeTrue(posix(),"file permissions of a hospital server");}
 static byte[] key(){byte[] k=new byte[32];new java.security.SecureRandom().nextBytes(k);return k;}
 static Path keyFile(Path dir,byte[] key,String permissions)throws Exception{
  Path p=dir.resolve("key-"+UUID.randomUUID());Files.writeString(p,Base64.getEncoder().encodeToString(key)+"\n");
  if(posix())Files.setPosixFilePermissions(p,PosixFilePermissions.fromString(permissions));
  return p.toAbsolutePath();
 }
 static String service(int n,UUID actor,UUID tenant,UUID facility,String caps){
  return SyntheticFixtures.rosterLine(n,actor,tenant,facility,caps,"",true,true,false)+"grant."+n+".service=portal-choices-"+n+"\n";
 }
 static Map<String,String> env(Path dir,byte[] key)throws Exception{
  Path roster=SyntheticFixtures.rosterFile(dir,HEADER+service(1,UUID.randomUUID(),SyntheticFixtures.TENANT,SyntheticFixtures.FACILITY,"portal.consent.feed"));
  Map<String,String> e=new HashMap<>();
  e.put("MEDICURIA_PROFILE","hospital");
  e.put("MEDICURIA_HOSPITAL_AUTHORIZATION_REF","HPL/DIR/2027-003");
  e.put("MEDICURIA_HOSPITAL_AUTHORIZATION_DATE","2027-01-14");
  e.put("MEDICURIA_HOSPITAL_AUTHORIZATION_JOB","Hospital director");
  e.put("MEDICURIA_HOSPITAL_WEB_ADDRESS",ADDRESS);
  e.put("MEDICURIA_HOSPITAL_ISSUER",ISSUER);
  e.put("MEDICURIA_HOSPITAL_AUDIENCE",AUDIENCE);
  e.put("MEDICURIA_HOSPITAL_ISSUER_KID","hpl-issuer-1");
  e.put("MEDICURIA_HOSPITAL_ISSUER_JWK_N",SyntheticFixtures.KEY.modulusB64Url());
  e.put("MEDICURIA_HOSPITAL_ISSUER_JWK_THUMBPRINT",SyntheticFixtures.KEY.thumbprint());
  e.put("MEDICURIA_HOSPITAL_DATA_KEY_ID",KEY_ID);
  e.put("MEDICURIA_HOSPITAL_DATA_KEY_FILE",keyFile(dir,key,"r--------").toString());
  e.put("MEDICURIA_HOSPITAL_SERVICE_ROSTER_FILE",roster.toString());
  e.put("MEDICURIA_HOSPITAL_DB_URL","jdbc:postgresql://127.0.0.1:5432/"+DATABASE);
  e.put("MEDICURIA_HOSPITAL_DB_USER","medicuria_clinical_runtime");
  e.put("MEDICURIA_HOSPITAL_DB_PASSWORD","not-a-real-password");
  e.put("MEDICURIA_HOSPITAL_CELL_ID",CELL.toString());
  e.put("MEDICURIA_HOSPITAL_TENANT_ID",SyntheticFixtures.TENANT.toString());
  e.put("MEDICURIA_HOSPITAL_STAFF_IDENTITY_DB_URL","jdbc:postgresql://127.0.0.1:5432/identity");
  e.put("MEDICURIA_HOSPITAL_STAFF_IDENTITY_DB_USER","clinical_staff_reader");
  e.put("MEDICURIA_HOSPITAL_STAFF_IDENTITY_DB_PASSWORD","not-a-real-password");
  e.put("MEDICURIA_HOSPITAL_STAFF_IDENTITY_CELL_ID",CELL.toString());
  return e;
 }
 static HospitalDeploymentConfig config(Map<String,String> env){return HospitalDeploymentConfig.fromEnvironment(env,CLOCK);}
}
