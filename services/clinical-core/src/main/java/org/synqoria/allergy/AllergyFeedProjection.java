package org.synqoria.allergy;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;

/**
 * Projection of the M07 allergy list onto the M26 nutrition-core consumer contract (contracts/openapi/synqoria-m26-nutrition-v1.yaml, schema AllergyFeed:
 * {sourceEventId, sourceVersion, allergenCodes[&lt;=64 of ^[A-Z0-9_]{2,40}$], verifiedAt, state?}; PUT /feed/patients/{patientRef}/allergies).
 *
 * Safety rules (hazard H03/H04; "no unknown-to-negative inference"):
 *  - Verified projections retain the four legacy fields. Only an explicit NO_KNOWN_ALLERGIES assessment emits an empty list without a state.
 *  - A committed UNKNOWN emits an explicit blocking state, even without terminology mappings. An unassessed patient has no authoritative version to send.
 *  - Included uncoded/unmapped entries and missing governed configuration prevent a verified projection.
 *  - sourceEventId is deterministic for (tenant, patient, listVersion). Consumers apply the increasing version atomically and acknowledge exact repeats.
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
  return UUID.nameUUIDFromBytes(("synqoria-m07-allergy-feed|"+tenant+"|"+patient+"|"+listVersion).getBytes(StandardCharsets.UTF_8));
 }
 @SuppressWarnings("unchecked")
 public static Result project(UUID tenant,UUID patient,HeadView head,List<ItemView> items,Map<String,Object> policy,Map<String,Object> codeMap){
  if(head==null)return no("NOT_ASSESSED");
  boolean unknown="UNKNOWN".equals(head.state());
  if(!unknown&&(policy==null||codeMap==null))return no("FEED_UNCONFIGURED");
  List<String> codes=new ArrayList<>();
  switch(head.state()){
   case "UNKNOWN","NO_KNOWN_ALLERGIES"->{}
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
  if(unknown)feed.put("state","UNKNOWN");
  return new Result("READY",null,feed);
 }
}
