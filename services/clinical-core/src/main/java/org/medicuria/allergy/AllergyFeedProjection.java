package org.medicuria.allergy;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;

/**
 * Projection of the M07 allergy list onto the M26 nutrition-core consumer contract (contracts/openapi/medicuria-m26-nutrition-v1.yaml, schema AllergyFeed:
 * exactly {sourceEventId, sourceVersion, allergenCodes[&lt;=64 of ^[A-Z0-9_]{2,40}$], verifiedAt}; PUT /feed/patients/{patientRef}/allergies).
 *
 * Safety rules (hazard H03/H04; "no unknown-to-negative inference"):
 *  - An EMPTY allergenCodes list ("verified no known allergies") is produced ONLY from an explicit NO_KNOWN_ALLERGIES assessment. Never from absence, from
 *    UNKNOWN, or from a list whose entries were all excluded by policy (that case is REASSESSMENT_REQUIRED).
 *  - NOT_ASSESSED and UNKNOWN produce no feed at all (M26 keeps/derives UNKNOWN itself).
 *  - An included entry that is uncoded or has no governed code mapping makes the whole feed NOT_FEEDABLE (UNMAPPED_ENTRY); entries are never silently dropped.
 *  - Which statuses/types are included and which terminology code maps to which M26 allergen code are governed configuration (M07_FEED_POLICY, M07_FEED_CODE_MAP).
 *    Without both active configurations nothing is produced (FEED_UNCONFIGURED).
 *  - sourceVersion = the monotonic allergy list_version (never decreases; +1 per list change). sourceEventId is deterministic for (tenant, patient, version),
 *    so re-pulling the same version is an M26 idempotent "already_applied".
 * DELTA vs M26 (documented, not hidden): AllergyFeed has no "withdraw/unknown" message, so a transition to UNKNOWN cannot be pushed; M26 will only notice
 * through its own freshness check (ALLERGY_OUTDATED). Item-level status (intolerance vs allergy, refuted) is flattened by the governed policy.
 */
public final class AllergyFeedProjection {
 private AllergyFeedProjection(){}
 public static final Pattern M26_CODE=Pattern.compile("^[A-Z0-9_]{2,40}$");
 public static final int M26_MAX_CODES=64;
 public record HeadView(String state,long listVersion,Instant verifiedAt){}
 public record ItemView(String type,String clinicalStatus,String verificationStatus,String system,String code,String version){}
 public record Result(String status,String reason,Map<String,Object> feed){
  public boolean ready(){return "READY".equals(status);}
 }
 private static Result no(String reason){return new Result("NOT_FEEDABLE",reason,null);}

 public static UUID sourceEventId(UUID tenant,UUID patient,long listVersion){
  return UUID.nameUUIDFromBytes(("medicuria-m07-allergy-feed|"+tenant+"|"+patient+"|"+listVersion).getBytes(StandardCharsets.UTF_8));
 }
 @SuppressWarnings("unchecked")
 public static Result project(UUID tenant,UUID patient,HeadView head,List<ItemView> items,Map<String,Object> policy,Map<String,Object> codeMap){
  if(head==null)return no("NOT_ASSESSED");
  if(policy==null||codeMap==null)return no("FEED_UNCONFIGURED");
  List<String> codes=new ArrayList<>();
  switch(head.state()){
   case "UNKNOWN"->{return no("UNKNOWN");}
   case "NO_KNOWN_ALLERGIES"->{}
   case "HAS_ALLERGIES"->{
    Set<String> types=new HashSet<>((List<String>)policy.get("includeTypes")),clinical=new HashSet<>((List<String>)policy.get("includeClinicalStatuses")),verification=new HashSet<>((List<String>)policy.get("includeVerificationStatuses"));
    Map<String,String> map=new HashMap<>();
    for(Object o:(List<Object>)codeMap.get("mappings")){var m=(Map<String,Object>)o;map.put(m.get("system")+"|"+m.get("code"),(String)m.get("feedCode"));}
    for(ItemView it:items){
     if(it.clinicalStatus()==null||!types.contains(it.type())||!clinical.contains(it.clinicalStatus())||!verification.contains(it.verificationStatus()))continue;
     if(it.system()==null)return no("UNMAPPED_ENTRY");
     String feed=map.get(it.system()+"|"+it.code());
     if(feed==null||!M26_CODE.matcher(feed).matches())return no("UNMAPPED_ENTRY");
     codes.add(feed);
    }
    if(codes.isEmpty())return no("REASSESSMENT_REQUIRED");
   }
   default->{return no("INVALID_STATE");}
  }
  List<String> distinct=new ArrayList<>(new TreeSet<>(codes));
  if(distinct.size()>M26_MAX_CODES)return no("TOO_MANY_ENTRIES");
  Map<String,Object> feed=new LinkedHashMap<>();
  feed.put("sourceEventId",sourceEventId(tenant,patient,head.listVersion()).toString());
  feed.put("sourceVersion",head.listVersion());
  feed.put("allergenCodes",distinct);
  feed.put("verifiedAt",head.verifiedAt().toString());
  return new Result("READY",null,feed);
 }
}
