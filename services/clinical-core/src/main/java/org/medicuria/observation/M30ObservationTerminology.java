package org.medicuria.observation;

import java.time.Clock;
import java.util.*;
import org.medicuria.medication.M30Content;
import org.medicuria.observation.ObservationPorts.*;
import org.medicuria.safety.ContentJson;
import org.medicuria.security.TrustedAccessContext;

/**
 * Observation codes and their units from the facility's active, independently reviewed M30 rule package. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 * Convention on top of the M30 schema: each codeRefs item of kind OBSERVATION_CODE states its units, for example {"kind":"OBSERVATION_CODE","system":"http://loinc.org","code":"...","units":["..."]}.
 * The units are UCUM text in the reviewed definition (M30 concept codes cannot hold "/" or "["), so the definition hash and both reviews cover the pair. Matching is exact: UCUM is case sensitive.
 * An observation carries no code system, so a code listed twice is ambiguous and stays UNKNOWN. Nothing is cached between captures.
 */
final class M30ObservationTerminology implements TerminologySource {
 static final String PREFIX="MEDICURIA_M06_CONTENT_";
 static final Set<String> PERMISSIONS=Set.of("m30:activation_read","m30:package_read");
 private static final UUID READER=UUID.fromString("00000000-0000-4000-8000-0000000006a0");
 private final M30Content content;
 M30ObservationTerminology(M30Content content){this.content=Objects.requireNonNull(content);}
 static M30ObservationTerminology configured(Map<String,String> env,UUID cell,UUID tenant,Clock clock){return new M30ObservationTerminology(M30Content.configured(env,PREFIX,PERMISSIONS,cell,tenant,clock));}

 private static SourceUnavailableException unavailable(){return new SourceUnavailableException("M30 observation terminology");}
 /** The facility decides which content applies, so nothing can be answered before {@link #forDecision}. */
 @Override public Lookup code(String code){throw unavailable();}
 @Override public Lookup unit(String unit){throw unavailable();}
 @Override public TerminologySource forDecision(UUID tenant,UUID facility){
  try{
   var rules=content.open(new TrustedAccessContext(tenant,facility,READER,Set.of(),Set.of())).rules().orElseThrow(M30ObservationTerminology::unavailable);
   Map<String,Set<String>> units=new HashMap<>();Set<String> repeated=new HashSet<>();
   for(var ref:ContentJson.objects(rules.definition().get("codeRefs"))){
    if(!"OBSERVATION_CODE".equals(ref.get("kind")))continue;
    Set<String> reviewed=new HashSet<>();
    for(Object u:(List<?>)ref.get("units"))reviewed.add((String)u);
    String code=Objects.requireNonNull((String)ref.get("code"));
    if(units.put(code,reviewed)!=null)repeated.add(code);
   }
   units.keySet().removeAll(repeated);
   String reference="m30:"+rules.pin().subjectKey()+"/"+rules.pin().subjectVersion()+"/"+rules.pin().activationId();
   return new TerminologySource(){
    @Override public Lookup code(String code){return units.containsKey(code)?Lookup.KNOWN:Lookup.UNKNOWN;}
    @Override public Lookup unit(String unit){return units.values().stream().anyMatch(u->u.contains(unit))?Lookup.KNOWN:Lookup.UNKNOWN;}
    @Override public Lookup unitFor(String code,String unit){return units.getOrDefault(code,Set.of()).contains(unit)?Lookup.KNOWN:Lookup.UNKNOWN;}
    @Override public String reference(String code){return reference;}
   };
  }catch(RuntimeException e){throw unavailable();}
 }
}
