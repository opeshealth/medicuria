package org.medicuria.nutrition;

import java.util.UUID;
import org.springframework.context.annotation.Bean;
import org.medicuria.nutrition.domain.Domain.*;
import org.medicuria.privacyclient.PrivacyGate;

/** M32 authorization for patient-identifiable nutrition reads and print models. Refused unless M32 explicitly allows it. */
@org.springframework.stereotype.Component
public class ConsentEnforcement {
 @org.springframework.context.annotation.Configuration(proxyBeanMethods=false)
 static class Wiring{@Bean PrivacyGate privacyGate(){return PrivacyGate.forDeployment(System.getenv());}}
 private final PrivacyGate gate;
 public ConsentEnforcement(PrivacyGate gate){this.gate=java.util.Objects.requireNonNull(gate);}
 void require(Actor a,UUID patient,String path){
  try{gate.require(new PrivacyGate.Evaluation(a.cell(),a.facility(),patient,path));}
  catch(PrivacyGate.Denied d){throw new Violation(d.code());}
 }
}
