package org.medicuria.longitudinal;

import java.util.*;

/**
 * One set of vital signs, taken together and saved together (observation.capture_vitals). A command carries texts only, so the set travels through the
 * record as one canonical text: {@link LongitudinalStrictJson} writes it from the readings of the request, and the same request always gives the same
 * text, which is how a repeat is recognised.
 */
final class VitalSignsSet {
 private VitalSignsSet(){}
 static final String OPERATION="observation.capture_vitals";
 /** The most readings of one set. A limit of the request size, not a hospital choice: a full set is about a dozen. */
 static final int MAX=20;
 private static final char BETWEEN_FIELDS='\u001f',BETWEEN_READINGS='\u001e';
 private static final List<String> FIELDS=List.of("observationId","kind","code","unit","value","context");
 /** @param kind numeric, or categorical for a coded answer such as AVPU; @param context the staff member's words about this reading, or empty */
 record Reading(UUID id,String kind,String code,String unit,String value,String context){
  /** The operation that records this reading alone: the same checks apply to it, and it is held for review under this name. */
  String operation(){return "observation.capture_"+kind;}
  Map<String,String> capture(String measuredAt){return Map.of("observationId",id.toString(),"code",code,"unit",unit,"value",value,"measuredAt",measuredAt);}
 }
 /** The canonical text of the readings of a request. Exactly the known members; only context may be left out. */
 static String encode(List<Map<String,String>> readings){
  if(readings.isEmpty()||readings.size()>MAX)throw new IllegalArgumentException("invalid set size");
  var out=new StringJoiner(String.valueOf(BETWEEN_READINGS));
  for(var reading:readings){
   if(!FIELDS.containsAll(reading.keySet())||reading.size()<FIELDS.size()-(reading.containsKey("context")?0:1))throw new IllegalArgumentException("invalid reading member");
   var line=new StringJoiner(String.valueOf(BETWEEN_FIELDS));
   for(String field:FIELDS){
    String value=reading.getOrDefault(field,"");
    if(value.indexOf(BETWEEN_FIELDS)>=0||value.indexOf(BETWEEN_READINGS)>=0)throw new IllegalArgumentException("invalid character in reading");
    line.add(value);
   }
   out.add(line.toString());
  }
  return out.toString();
 }
 /** The readings of a canonical text. Refuses a set that names a measurement twice. */
 static List<Reading> decode(String text){
  if(text==null||text.isEmpty())throw new IllegalArgumentException("missing readings");
  var out=new ArrayList<Reading>();var ids=new HashSet<UUID>();
  for(String line:text.split(String.valueOf(BETWEEN_READINGS),-1)){
   String[] f=line.split(String.valueOf(BETWEEN_FIELDS),-1);
   if(f.length!=FIELDS.size()||!Set.of("numeric","categorical").contains(f[1]))throw new IllegalArgumentException("invalid reading");
   UUID id=ClinicalCaseCore.uuid(f[0]);
   if(!ids.add(id)||ids.size()>MAX)throw new IllegalArgumentException("repeated or excessive reading");
   out.add(new Reading(id,f[1],f[2],f[3],f[4],f[5]));
  }
  return List.copyOf(out);
 }
}
