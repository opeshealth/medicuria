package org.medicuria.allergy;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;

/**
 * Projection of the M07 allergy list onto the M26 nutrition-core consumer contract (contracts/openapi/medicuria-m26-nutrition-v1.yaml, schema AllergyFeed:
 * {sourceEventId, sourceVersion, allergenCodes[&lt;=64 of ^[A-Z0-9_]{2,40}$], verifiedAt, state?}; PUT /feed/patients/{patientRef}/allergies).
 *
 * Safety rules (hazard H03/H04; "no unknown-to-negative inference"):
 *  - Verified projections retain the four legacy fields. Only an explicit NO_KNOWN_ALLERGIES assessment emits an empty list without a state.
 *  - Every committed list version is transferable. A list that cannot be expressed as verified codes carries a blocking state and no codes:
 *    UNKNOWN = the assessment itself is unknown; WITHDRAWN = M07 holds an assessment the consumer cannot interpret (uncoded or unmapped entry, no governed
 *    configuration, nothing left inside the inclusion policy, too many codes), so any earlier snapshot is void. The reason stays in M07 and is not sent.
 *  - Only an unassessed patient is NOT_FEEDABLE: there is no authoritative version to send.
 *  - sourceEventId is deterministic for (tenant, patient, listVersion). Consumers apply the increasing version atomically and acknowledge exact repeats.
 *
 * Scope (W3-04 review, 2026-12-08): this projection feeds the M26 nutrition consumer only. It is NOT the input of the prescribing check: the M09/M30
 * medication rules read the M07 list directly (MedicationJdbc.patientFacts), where an active uncoded entry sets PatientFacts.uncodedAllergy and every
 * order gets the WARNING finding UNCODED_ALLERGY_NOT_EVALUATED ("uncoded allergy - review"). WITHDRAWN here therefore never hides an uncoded allergy
 * from a prescriber; for the diet it is the fail-safe answer (the kitchen must not rely on an earlier list) and is kept.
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
 private static Result withdrawn(UUID tenant,UUID patient,HeadView head,String reason){return new Result("READY",reason,feed(tenant,patient,head,List.of(),"WITHDRAWN"));}
 private static Map<String,Object> feed(UUID tenant,UUID patient,HeadView head,List<String> codes,String state){
  Map<String,Object> feed=new LinkedHashMap<>();
  feed.put("sourceEventId",sourceEventId(tenant,patient,head.listVersion()).toString());
  feed.put("sourceVersion",head.listVersion());
  feed.put("allergenCodes",codes);
  feed.put("verifiedAt",head.verifiedAt().toString());
  if(state!=null)feed.put("state",state);
  return feed;
 }

 public static UUID sourceEventId(UUID tenant,UUID patient,long listVersion){
  return UUID.nameUUIDFromBytes(("medicuria-m07-allergy-feed|"+tenant+"|"+patient+"|"+listVersion).getBytes(StandardCharsets.UTF_8));
 }
 /**
  * Turns one version of the list into the feed for the kitchen. No assessment: nothing is sent. One entry without an approved code withdraws the whole
  * list, because a partial list looks safe and is not. Only NO_KNOWN gives a verified empty list.
  */
 @SuppressWarnings("unchecked")
 public static Result project(UUID tenant,UUID patient,HeadView head,List<ItemView> items,Map<String,Object> policy,Map<String,Object> codeMap){
  if(head==null)return no("NOT_ASSESSED");
  boolean unknown="UNKNOWN".equals(head.state());
  // "No known allergies", said explicitly, holds nothing to translate: it goes to the kitchen without the hospital's translation list. A patient with
  // an allergy still waits for that list.
  boolean noneKnown="NO_KNOWN_ALLERGIES".equals(head.state());
  if(!unknown&&!noneKnown&&(policy==null||codeMap==null))return withdrawn(tenant,patient,head,"FEED_UNCONFIGURED");
  List<String> codes=new ArrayList<>();
  switch(head.state()){
   case "UNKNOWN","NO_KNOWN_ALLERGIES"->{}
   case "HAS_ALLERGIES"->{
    Set<String> types=new HashSet<>((List<String>)policy.get("includeTypes")),clinical=new HashSet<>((List<String>)policy.get("includeClinicalStatuses")),verification=new HashSet<>((List<String>)policy.get("includeVerificationStatuses"));
    Map<String,String> map=new HashMap<>();
    for(Object o:(List<Object>)codeMap.get("mappings")){var m=(Map<String,Object>)o;map.put(m.get("system")+"|"+m.get("code"),(String)m.get("feedCode"));}
    for(ItemView it:items){
     if(it.clinicalStatus()==null||!types.contains(it.type())||!clinical.contains(it.clinicalStatus())||!verification.contains(it.verificationStatus()))continue;
     if(it.system()==null)return withdrawn(tenant,patient,head,"UNMAPPED_ENTRY");
     String feed=map.get(it.system()+"|"+it.code());
     if(feed==null||!M26_CODE.matcher(feed).matches())return withdrawn(tenant,patient,head,"UNMAPPED_ENTRY");
     codes.add(feed);
    }
    if(codes.isEmpty())return withdrawn(tenant,patient,head,"REASSESSMENT_REQUIRED");
   }
   default->{return no("INVALID_STATE");}
  }
  List<String> distinct=new ArrayList<>(new TreeSet<>(codes));
  if(distinct.size()>M26_MAX_CODES)return withdrawn(tenant,patient,head,"TOO_MANY_ENTRIES");
  return new Result("READY",null,feed(tenant,patient,head,distinct,unknown?"UNKNOWN":null));
 }
}
