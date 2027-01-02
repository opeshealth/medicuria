package org.medicuria.hospital;

import java.time.Clock;
import org.medicuria.boot.ClinicalCoreApplication;
import org.medicuria.events.ClinicalOutboxRunner;
import org.medicuria.testdeployment.SyntheticDeploymentRefused;
import org.medicuria.testdeployment.SyntheticTestCompositionRoot;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;

/**
 * clinical-core of a hospital with real patients. It wires nothing itself: {@link HospitalDeploymentConfig} checks that the hospital mode may start, and the
 * one assembly of {@link SyntheticTestCompositionRoot} builds the same modules as on a test deployment.
 */
@SpringBootConfiguration // no component scan: every endpoint is handed over by the assembly
@EnableAutoConfiguration
public class HospitalClinicalCoreApplication {
 /** Exits 78 with a stable refusal code unless every gate passes; no port is opened before that. */
 public static void main(String[] args)throws Exception{
  HospitalDeploymentConfig cfg;SyntheticTestCompositionRoot.Assembly assembly;
  try{
   cfg=HospitalDeploymentConfig.fromEnvironment(System.getenv(),Clock.systemUTC());
   if(!ClinicalCoreApplication.runtimeAccepted(System.getenv(ClinicalCoreApplication.RUNTIME_SETTING)))throw new HospitalDeploymentRefused("clinical_runtime_invalid");
   assembly=SyntheticTestCompositionRoot.assembleAndStartWorkers(cfg,SyntheticTestCompositionRoot.driverManager(cfg),Clock.systemUTC(),HospitalDeploymentConfig.assemblyEnvironment(System::getenv));
  }catch(HospitalDeploymentRefused r){System.err.println(r.getMessage());System.exit(78);return;}
  catch(SyntheticDeploymentRefused r){System.err.println("hospital deployment refused: "+r.code());System.exit(78);return;}
  // When the process is told to stop, the workers stop after the web server.
  SpringApplication.getShutdownHandlers().add(ClinicalOutboxRunner::stopAll);
  var host=SyntheticTestCompositionRoot.serve(HospitalClinicalCoreApplication.class,cfg,assembly);
  System.err.println("hospital deployment listening on "+cfg.bindHost()+":"+host.port()+" (Spring Boot runtime)");
 }
}
