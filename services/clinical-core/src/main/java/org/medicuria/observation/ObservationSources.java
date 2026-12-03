package org.medicuria.observation;

import java.time.Clock;
import java.util.*;
import java.util.function.Supplier;
import org.medicuria.observation.ObservationPorts.*;

/**
 * M06's three governed sources. Each is configured on its own with ORIGIN, ISSUER, AUDIENCE, SERVICE_ACTOR_ID and TOKEN_DIR after its prefix (the content source also needs PACKAGE_KEY).
 * With no setting a source behaves as before this adapter existed. With a partial or malformed one it never answers, so the operations that depend on it are refused.
 */
public record ObservationSources(TerminologySource terminology,DeviceSourceRegistry devices,CriticalResultEscalation escalation) {
 public static ObservationSources configured(Map<String,String> env,UUID cell,UUID tenant,Clock clock,Collection<String> warnings){
  TerminologySource closedTerms=new TerminologySource(){
   @Override public Lookup code(String code){throw new SourceUnavailableException("M30 observation terminology");}
   @Override public Lookup unit(String unit){throw new SourceUnavailableException("M30 observation terminology");}
  };
  DeviceSourceRegistry closedDevices=(t,f,d)->{throw new SourceUnavailableException("M36 device registry");};
  return new ObservationSources(
   source(env,M30ObservationTerminology.PREFIX,()->M30ObservationTerminology.configured(env,cell,tenant,clock),null,closedTerms,warnings,
    "No M06 terminology source is configured: manual observation codes and units are not checked against reviewed content.","The M06 terminology settings are invalid: every observation capture is refused."),
   source(env,M36DeviceRegistry.PREFIX,()->M36DeviceRegistry.configured(env,cell,tenant,clock),null,closedDevices,warnings,
    "No M06 device registry is configured: device-verified provenance is refused. Manual sources are unaffected.","The M06 device registry settings are invalid: device references and device-verified provenance are refused."),
   source(env,M37CriticalEscalation.PREFIX,()->M37CriticalEscalation.configured(env,cell,tenant,clock),new UnavailableEscalation(),new UnavailableEscalation(),warnings,
    "No M06 critical alert path is configured: a value outside a reviewed critical limit is refused.","The M06 critical alert settings are invalid: a value outside a reviewed critical limit is refused."));
 }
 private static <T> T source(Map<String,String> env,String prefix,Supplier<? extends T> build,T absent,T closed,Collection<String> warnings,String whenAbsent,String whenInvalid){
  if(env.keySet().stream().noneMatch(k->k.startsWith(prefix))){warnings.add(whenAbsent);return absent;}
  try{return build.get();}catch(IllegalArgumentException e){warnings.add(whenInvalid);return closed;}
 }
}
