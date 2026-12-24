package org.medicuria.doseadministration;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/** M30 and M36 responses in their published JSON shapes, held in memory. OBVIOUSLY SYNTHETIC: no drug, dose, limit or rule here is clinical content and none of it ships. */
final class MedicationContentPeers implements ServiceReader {
 static final String KEY="SYNTH-MED-RULES",GTIN="04006381333931",OTHER_GTIN="09506000134352",SCAN_CODE="SYNTH-PRODUCT-SCAN";
 final UUID entry=UUID.randomUUID(),product=UUID.randomUUID(),author=UUID.randomUUID(),clinical=UUID.randomUUID(),policy=UUID.randomUUID(),device=UUID.randomUUID(),association=UUID.randomUUID();
 final Instant now;
 /** Runs at the start of every peer call. */
 Runnable onCall=()->{};
 boolean down;String entryStatus="APPROVED",flags="\"NOT_HIGH_ALERT\"",packageStatus="APPROVED",hashOverride;
 Instant approvalExpires;
 int packageVersion=1;UUID packageId=UUID.randomUUID(),packageActivation=UUID.randomUUID(),packagePrevious,entryActivation=UUID.randomUUID();
 String associationState="ACTIVE";UUID associatedPatient;
 final Map<UUID,String> readings=new LinkedHashMap<>();
 String definition;
 /** The route written on the formulary entry: a route, or the name of a group of routes the package lists. */
 String entryRoute="R1";
 MedicationContentPeers(Instant now){this.now=now;approvalExpires=now.plusSeconds(86400);definition=definition(100);}

 /** Synthetic rules: a hard stop above a synthetic number, a hard stop on one synthetic substance, and a soft stop on a synthetic priority. */
 static String definition(int limit){
  String text="\"text\":{\"en\":\"Synthetic\",\"fr\":\"Synthétique\"}";
  StringBuilder refs=new StringBuilder();
  for(String k:List.of("DOSE_UNIT|urn:synthetic:units|U1","DISPENSE_UNIT|urn:synthetic:units|U1","ROUTE|urn:synthetic:routes|R1","ROUTE|urn:synthetic:routes|R2","FREQUENCY|urn:synthetic:frequencies|F1")){
   String[] p=k.split("\\|");refs.append(refs.isEmpty()?"":",").append("{\"kind\":\""+p[0]+"\",\"system\":\""+p[1]+"\",\"code\":\""+p[2]+"\"}");}
  return "{\"schemaVersion\":1,\"codeRefs\":["+refs+"],\"rules\":["
   +"{\"id\":\"S_LIMIT\",\"when\":{\"all\":[{\"field\":\"order.dose.value\",\"op\":\"gt\",\"value\":"+limit+".0}]},\"advise\":{\"code\":\"SYNTH_LIMIT\",\"severity\":\"CRITICAL\","+text+"}},"
   +"{\"id\":\"S_SUBSTANCE\",\"when\":{\"all\":[{\"field\":\"patient.allergy_codes\",\"op\":\"contains\",\"value\":\"urn:synthetic:substances|S1\"}]},\"advise\":{\"code\":\"SYNTH_SUBSTANCE\",\"severity\":\"CRITICAL\","+text+"}},"
   +"{\"id\":\"S_WEIGHT\",\"when\":{\"all\":[{\"field\":\"order.priority\",\"op\":\"eq\",\"value\":\"stat\"},{\"field\":\"order.weight.value\",\"op\":\"lt\",\"value\":5}]},\"advise\":{\"code\":\"SYNTH_WEIGHT\",\"severity\":\"WARNING\","+text+"}},"
   +"{\"id\":\"S_SOFT\",\"when\":{\"all\":[{\"field\":\"order.priority\",\"op\":\"eq\",\"value\":\"urgent\"}]},\"advise\":{\"code\":\"SYNTH_SOFT\",\"severity\":\"WARNING\","+text+"}}]}";
 }
 static String hash(String definition){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(ContentJson.canonical(ContentJson.parse(definition.getBytes(StandardCharsets.UTF_8))).getBytes(StandardCharsets.UTF_8)));}
  catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }
 /** Newer versions of the same formulary entry, newest first. The first one is then in force. */
 record Later(UUID id,int version,UUID activation,String activationStatus,String restrictions){}
 final List<Later> later=new ArrayList<>();
 /** M30 approves and activates a newer version of the entry. The ordered version becomes SUPERSEDED, as M30 does. */
 Later newer(String restrictions){
  var l=new Later(UUID.randomUUID(),2+later.size(),UUID.randomUUID(),"ACTIVE",restrictions);
  later.replaceAll(x->new Later(x.id(),x.version(),x.activation(),"SUPERSEDED",x.restrictions()));later.addFirst(l);
  entryStatus="SUPERSEDED";return l;
 }
 private String entryJson(UUID id,int version,String restrictions,String status){
  return "{\"id\":"+q(id)+",\"entryKey\":\"SYNTH-ENTRY\",\"versionNo\":"+version+",\"productVersionId\":"+q(product)+",\"productCode\":"+q(GTIN)+",\"formulation\":\"synthetic form\",\"route\":"+q(entryRoute)+",\"restrictions\":["+restrictions+"],\"status\":"+q(status)+",\"authorId\":"+q(author)+",\"approverId\":"+q(clinical)+"}";
 }
 /** M30 activates a later package version. */
 void activate(int version,String def){packagePrevious=packageActivation;packageActivation=UUID.randomUUID();packageId=UUID.randomUUID();packageVersion=version;definition=def;}
 String scan(UUID patient,String gtin,Instant at){
  associatedPatient=patient;UUID id=UUID.randomUUID();
  readings.put(id,"{\"reading_id\":\""+id+"\",\"device_id\":\""+device+"\",\"association_id\":\""+association+"\",\"source_code\":\"SYNTH-SCAN\",\"observation_code\":\""+SCAN_CODE+"\",\"value_num\":"+new java.math.BigDecimal(gtin)+".000000,\"unit\":\"1\",\"device_time\":\""+at+"\",\"status\":\"ACCEPTED\"}");
  return "m36:"+device+":"+id;
 }
 private static String q(Object v){return v==null?"null":"\""+v+"\"";}
 private String activation(UUID id,String type,String key,UUID subject,UUID previous){
  return "{\"id\":"+q(id)+",\"subjectType\":"+q(type)+",\"subjectKey\":"+q(key)+",\"subjectId\":"+q(subject)+",\"status\":\"ACTIVE\",\"activatedBy\":"+q(clinical)+",\"previousId\":"+q(previous)+",\"version\":1}";
 }
 private String approval(String role,UUID who){return "{\"role\":"+q(role)+",\"decision\":\"APPROVE\",\"reviewerId\":"+q(who)+",\"expiresAt\":"+q(approvalExpires)+",\"revokedAt\":null}";}
 @Override public Optional<Object> get(TrustedAccessContext a,String path){
  onCall.run();
  if(down)throw new SafetyRefused("unavailable");
  String body=null;
  if(path.equals("/api/v1/content/activations/active")){
   List<String> l=new ArrayList<>();
   if(packageStatus.equals("APPROVED"))l.add(activation(packageActivation,"RULE_PACKAGE",KEY,packageId,packagePrevious));
   if(entryStatus.equals("APPROVED"))l.add(activation(entryActivation,"FORMULARY","SYNTH-ENTRY",entry,null));
   if(!later.isEmpty()&&later.getFirst().activationStatus().equals("ACTIVE"))l.add(activation(later.getFirst().activation(),"FORMULARY","SYNTH-ENTRY",later.getFirst().id(),entryActivation));
   body="{\"items\":["+String.join(",",l)+"]}";
  }else if(path.equals("/api/v1/content/activations?subjectKey=SYNTH-ENTRY&page=0&size=100")){
   List<String> l=new ArrayList<>();
   for(var x:later)l.add(activation(x.activation(),"FORMULARY","SYNTH-ENTRY",x.id(),entryActivation).replace("\"ACTIVE\"",q(x.activationStatus())));
   l.add(activation(entryActivation,"FORMULARY","SYNTH-ENTRY",entry,null).replace("\"ACTIVE\"",q(entryStatus.equals("APPROVED")?"ACTIVE":entryStatus.equals("SUPERSEDED")?"SUPERSEDED":"RETIRED")));
   body="{\"items\":["+String.join(",",l)+"],\"page\":0,\"size\":100,\"total\":"+l.size()+"}";
  }else if(later.stream().anyMatch(x->path.equals("/api/v1/content/formulary/"+x.id()))){
   var x=later.stream().filter(y->path.endsWith(y.id().toString())).findFirst().orElseThrow();
   body=entryJson(x.id(),x.version(),x.restrictions(),"APPROVED");
  }else if(path.equals("/api/v1/content/formulary/"+entry))
   body=entryJson(entry,1,flags,entryStatus);
  else if(path.equals("/api/v1/content/code-system-versions/"+product+"/concepts/"+GTIN))body="{\"code\":"+q(GTIN)+",\"status\":\"ACTIVE\",\"displayEn\":\"Synthetic product\"}";
  else if(path.equals("/api/v1/content/packages/"+packageId)){
   String h=hashOverride==null?hash(definition):hashOverride;
   body="{\"id\":"+q(packageId)+",\"packageKey\":"+q(KEY)+",\"versionNo\":"+packageVersion+",\"status\":"+q(packageStatus)+",\"definition\":"+definition+",\"definitionHash\":"+q(h)+",\"validatedHash\":"+q(h)+",\"effectiveFrom\":"+q(now.minusSeconds(3600))+",\"effectiveTo\":null,\"authorId\":"+q(author)+",\"approvals\":["+approval("CLINICAL",clinical)+","+approval("POLICY",policy)+"]}";
  }else if(path.equals("/api/v1/operations/M36/devices/"+device))body="{\"device_id\":"+q(device)+",\"state\":\"ACTIVE\"}";
  else if(path.startsWith("/api/v1/operations/M36/readings?status=ACCEPTED&deviceId="+device))body="["+String.join(",",readings.values())+"]";
  else if(path.startsWith("/api/v1/operations/M36/associations?deviceId="+device))
   body="[{\"association_id\":"+q(association)+",\"device_id\":"+q(device)+",\"patient_ref\":"+q(associatedPatient)+",\"state\":"+q(associationState)+",\"ends_at\":null,\"created_by\":"+q(author)+",\"verified_by\":"+q(clinical)+"}]";
  return body==null?Optional.empty():Optional.of(ContentJson.parse(body.getBytes(StandardCharsets.UTF_8)));
 }
}
