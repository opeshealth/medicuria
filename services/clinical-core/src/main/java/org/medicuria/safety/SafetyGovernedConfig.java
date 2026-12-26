package org.medicuria.safety;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.security.TrustedAccessContext;

/**
 * Governed, versioned, maker-checker configuration of the safety platform and of M07 (table safety_governed_config, V051). The table ships EMPTY. Two
 * technical lists come with Medicuria and count while the hospital has none in force (V1402, {@link #SHIPPED_VERSION}). Nothing here supplies clinical content: kinds define the SHAPE a reviewed payload must have; the payloads themselves (which fields are rule inputs, which freshness
 * rule applies, which terminology systems are accepted, which allergy entries feed which consumer code) belong to the hospital's clinical content owner.
 * Consumers must treat an absent ACTIVE configuration as "refuse", never as "allow". Capabilities: safety:config:propose (maker), safety:config:approve (checker).
 */
public final class SafetyGovernedConfig {
 private SafetyGovernedConfig(){}
 public static final String REGISTRY="SAFETY_INPUT_REGISTRY",FRESHNESS="SAFETY_FRESHNESS_RULES",M07_TERMINOLOGY="M07_TERMINOLOGY_BINDINGS",M07_FEED_POLICY="M07_FEED_POLICY",M07_FEED_CODE_MAP="M07_FEED_CODE_MAP";
 public static final Set<String> KINDS=Set.of(REGISTRY,FRESHNESS,M07_TERMINOLOGY,M07_FEED_POLICY,M07_FEED_CODE_MAP);
 /** Version written in the log for a list that comes with Medicuria (safety_shipped_config, V1402). No hospital version ever reaches it. */
 public static final int SHIPPED_VERSION=1_000_000;
 public record Config(String kind,int version,String status,Map<String,Object> payload){}
 private static final Pattern EVIDENCE=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9:/_.\\-]{5,255}$");
 private static final Pattern IDENT=Pattern.compile("^[a-z][a-z0-9_.]{2,63}$"),FIELD=Pattern.compile("^[a-z][a-z0-9_.]{1,63}$"),TOKEN=Pattern.compile("^[A-Za-z0-9_.:\\-]{2,64}$");
 private static final Pattern STATE=Pattern.compile("^[A-Z][A-Z0-9_]{1,63}$"),SYSTEM=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9:/_.\\-]{0,199}$"),CODE=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._\\-]{0,63}$"),FEED=Pattern.compile("^[A-Z0-9_]{2,40}$");
 private static final Set<String> FHIR_TYPES=Set.of("allergy","intolerance"),FHIR_CLINICAL=Set.of("active","inactive","resolved"),FHIR_VERIFICATION=Set.of("unconfirmed","presumed","confirmed","refuted","entered-in-error");

 private static void need(TrustedAccessContext a,String capability){if(!a.capabilities().contains(capability))throw new SafetyRefused("permission_denied");}

 @SuppressWarnings("unchecked")
 private static List<Object> list(Object o,int min,int max){
  if(!(o instanceof List<?> l)||l.size()<min||l.size()>max)throw new SafetyRefused("invalid_config");
  return (List<Object>)l;
 }
 @SuppressWarnings("unchecked")
 private static Map<String,Object> obj(Object o,Set<String> required,Set<String> optional){
  if(!(o instanceof Map<?,?> m))throw new SafetyRefused("invalid_config");
  Set<String> keys=(Set<String>)(Set<?>)m.keySet();
  Set<String> all=new HashSet<>(required);all.addAll(optional);
  if(!keys.containsAll(required)||!all.containsAll(keys))throw new SafetyRefused("invalid_config");
  return (Map<String,Object>)m;
 }
 private static String str(Object o,Pattern p){if(!(o instanceof String s)||!p.matcher(s).matches())throw new SafetyRefused("invalid_config");return s;}
 private static List<String> strings(Object o,Pattern p,int min,int max){
  List<String> out=new ArrayList<>();
  for(Object x:list(o,min,max))out.add(str(x,p));
  if(new HashSet<>(out).size()!=out.size())throw new SafetyRefused("invalid_config");
  return out;
 }
 private static List<String> subsetOf(Object o,Set<String> allowed){
  List<String> out=strings(o,Pattern.compile("^[a-z\\-]{3,32}$"),1,allowed.size());
  if(!allowed.containsAll(out))throw new SafetyRefused("invalid_config");
  return out;
 }

 /** Shape validation only. Meaning (which input, which system, which code) is the content owner's decision. */
 public static void validate(String kind,Map<String,Object> payload){
  if(kind==null||!KINDS.contains(kind)||payload==null)throw new SafetyRefused("invalid_config");
  switch(kind){
   case REGISTRY->{
    var root=obj(payload,Set.of("inputs"),Set.of());
    Set<String> ids=new HashSet<>();
    for(Object o:list(root.get("inputs"),1,64)){
     var in=obj(o,Set.of("inputId","sourceModule","sourceField","affectsDecisions","freshnessRuleRef","asyncAllowed"),Set.of("unassessedStates"));
     if(!ids.add(str(in.get("inputId"),IDENT)))throw new SafetyRefused("invalid_config");
     str(in.get("sourceModule"),Pattern.compile("^M[0-9]{2}$"));str(in.get("sourceField"),FIELD);
     strings(in.get("affectsDecisions"),TOKEN,1,16);
     if(in.get("freshnessRuleRef")!=null)str(in.get("freshnessRuleRef"),TOKEN);
     if(!(in.get("asyncAllowed") instanceof Boolean))throw new SafetyRefused("invalid_config");
     if(in.containsKey("unassessedStates"))strings(in.get("unassessedStates"),STATE,0,8);
    }
   }
   case FRESHNESS->{
    var root=obj(payload,Set.of("rules"),Set.of());
    Set<String> refs=new HashSet<>();
    for(Object o:list(root.get("rules"),1,64)){
     var r=obj(o,Set.of("ruleRef","maxAgeSeconds"),Set.of());
     if(!refs.add(str(r.get("ruleRef"),TOKEN)))throw new SafetyRefused("invalid_config");
     if(!(r.get("maxAgeSeconds") instanceof Long s)||s<1||s>31536000L)throw new SafetyRefused("invalid_config");
    }
   }
   case M07_TERMINOLOGY->{
    var root=obj(payload,Set.of("substanceSystems","manifestationSystems","allowUncodedSubstance"),Set.of());
    strings(root.get("substanceSystems"),SYSTEM,1,16);strings(root.get("manifestationSystems"),SYSTEM,0,16);
    if(!(root.get("allowUncodedSubstance") instanceof Boolean))throw new SafetyRefused("invalid_config");
   }
   case M07_FEED_POLICY->{
    var root=obj(payload,Set.of("consumer","includeTypes","includeClinicalStatuses","includeVerificationStatuses"),Set.of());
    str(root.get("consumer"),Pattern.compile("^M[0-9]{2}$"));
    subsetOf(root.get("includeTypes"),FHIR_TYPES);subsetOf(root.get("includeClinicalStatuses"),FHIR_CLINICAL);subsetOf(root.get("includeVerificationStatuses"),FHIR_VERIFICATION);
   }
   case M07_FEED_CODE_MAP->{
    var root=obj(payload,Set.of("consumer","mappings"),Set.of());
    str(root.get("consumer"),Pattern.compile("^M[0-9]{2}$"));
    Set<String> seen=new HashSet<>();
    for(Object o:list(root.get("mappings"),1,250)){
     var m=obj(o,Set.of("system","code","feedCode"),Set.of());
     if(!seen.add(str(m.get("system"),SYSTEM)+"|"+str(m.get("code"),CODE)))throw new SafetyRefused("invalid_config");
     str(m.get("feedCode"),FEED);
    }
   }
   default->throw new SafetyRefused("invalid_config");
  }
 }

 public static Optional<Config> active(Connection c,UUID tenant,String kind) throws SQLException {
  var own=SafetySql.one(c,"SELECT config_kind,config_version,status,payload::text FROM safety_governed_config WHERE tenant_id=? AND config_kind=? AND status='ACTIVE'",
   r->new Config(r.getString(1),r.getInt(2),r.getString(3),SafetyJson.parseObject(r.getString(4))),tenant,kind);
  return own.isPresent()?own:shipped(c,kind);
 }
 /** The list that comes with Medicuria for this kind; empty for every kind that holds a decision of the hospital. */
 private static Optional<Config> shipped(Connection c,String kind) throws SQLException {
  if(!REGISTRY.equals(kind)&&!M07_TERMINOLOGY.equals(kind))return Optional.empty();
  return SafetySql.one(c,"SELECT safety_shipped_config(?)::text",r->new Config(kind,SHIPPED_VERSION,"ACTIVE",SafetyJson.parseObject(r.getString(1))),kind);
 }
 /** A specific version (ACTIVE or RETIRED) - used to interpret a registry version recorded in the log. */
 public static Optional<Config> version(Connection c,UUID tenant,String kind,int version) throws SQLException {
  if(version==SHIPPED_VERSION)return shipped(c,kind);
  return SafetySql.one(c,"SELECT config_kind,config_version,status,payload::text FROM safety_governed_config WHERE tenant_id=? AND config_kind=? AND config_version=? AND status IN ('ACTIVE','RETIRED')",
   r->new Config(r.getString(1),r.getInt(2),r.getString(3),SafetyJson.parseObject(r.getString(4))),tenant,kind,version);
 }

 /** A DRAFT awaiting its checker: payload, evidence and the maker, so the checker sees what is being approved. */
 public static Optional<java.util.Map<String,Object>> draft(Connection c,UUID tenant,String kind,int version) throws SQLException {
  return SafetySql.one(c,"SELECT config_kind,config_version,status,payload::text,evidence_ref,proposed_by FROM safety_governed_config WHERE tenant_id=? AND config_kind=? AND config_version=? AND status='DRAFT'",
   r->{var o=new java.util.LinkedHashMap<String,Object>();o.put("kind",r.getString(1));o.put("version",(long)r.getInt(2));o.put("status",r.getString(3));o.put("payload",SafetyJson.parseObject(r.getString(4)));o.put("evidenceRef",r.getString(5));o.put("proposedBy",r.getObject(6,UUID.class).toString());return o;},tenant,kind,version);
 }

 /**
  * Which versions of every kind exist and in what state (first-day set-up page, 22 December 2026). Anybody working in the hospital may read the state, so a
  * refusal can say what is missing; the content of a DRAFT or of the version in force is given only to the people who propose or approve it.
  */
 public static List<Map<String,Object>> list(Connection c,TrustedAccessContext a){
  need(a,"facility:view");
  boolean content=a.capabilities().contains("safety:config:propose")||a.capabilities().contains("safety:config:approve");
  return tx(c,conn->SafetySql.query(conn,"SELECT config_kind,config_version,status,payload::text,evidence_ref,proposed_by,approved_by FROM safety_governed_config WHERE tenant_id=? ORDER BY config_kind,config_version DESC",r->{
   Map<String,Object> o=new LinkedHashMap<>();UUID by=r.getObject(6,UUID.class),ok=r.getObject(7,UUID.class);
   o.put("kind",r.getString(1));o.put("version",(long)r.getInt(2));o.put("status",r.getString(3));
   if(content&&!"RETIRED".equals(r.getString(3)))o.put("payload",SafetyJson.parseObject(r.getString(4)));
   o.put("evidenceRef",r.getString(5));o.put("proposedBy",by.toString());o.put("proposedByMe",by.equals(a.actorId()));o.put("approvedBy",ok==null?null:ok.toString());return o;},a.tenantId()));
 }

 private interface Work<T>{T run(Connection c) throws SQLException;}
 private static <T> T tx(Connection c,Work<T> w){
  try{return w.run(c);}catch(SQLException e){throw new SafetyRefused(SafetySql.map(e));}
 }

 /** Maker: proposes the next DRAFT version of a kind. Returns the version number. */
 public static int propose(Connection c,TrustedAccessContext a,String kind,Map<String,Object> payload,String evidenceRef,String authorizationRef,Instant now){
  need(a,"safety:config:propose");validate(kind,payload);
  if(evidenceRef==null||!EVIDENCE.matcher(evidenceRef).matches()||authorizationRef==null||!EVIDENCE.matcher(authorizationRef).matches())throw new SafetyRefused("invalid_config");
  return tx(c,conn->{
   int next=SafetySql.one(conn,"SELECT COALESCE(max(config_version),0)+1 FROM safety_governed_config WHERE tenant_id=? AND config_kind=?",r->r.getInt(1),a.tenantId(),kind).orElse(1);
   SafetySql.exec(conn,"INSERT INTO safety_governed_config (tenant_id,config_kind,config_version,status,payload,evidence_ref,authorization_ref,proposed_by,proposed_at) VALUES (?,?,?,'DRAFT',?::jsonb,?,?,?,?)",
    a.tenantId(),kind,next,SafetyJson.render(payload),evidenceRef,authorizationRef,a.actorId(),now);
   return next;
  });
 }

 /** Checker (a DIFFERENT actor): activates a DRAFT, retiring the previous ACTIVE version in the same transaction. */
 public static void approve(Connection c,TrustedAccessContext a,String kind,int version,Instant now){
  need(a,"safety:config:approve");
  tx(c,conn->{
   var draft=SafetySql.one(conn,"SELECT proposed_by,status,payload::text FROM safety_governed_config WHERE tenant_id=? AND config_kind=? AND config_version=? FOR UPDATE",
    r->new Object[]{r.getObject(1,UUID.class),r.getString(2),r.getString(3)},a.tenantId(),kind,version).orElseThrow(()->new SafetyRefused("not_found"));
   if(!"DRAFT".equals(draft[1]))throw new SafetyRefused("config_not_draft");
   if(a.actorId().equals(draft[0]))throw new SafetyRefused("maker_checker_violation");
   validate(kind,SafetyJson.parseObject((String)draft[2]));
   SafetySql.exec(conn,"UPDATE safety_governed_config SET status='RETIRED',retired_at=? WHERE tenant_id=? AND config_kind=? AND status='ACTIVE'",now,a.tenantId(),kind);
   SafetySql.exec(conn,"UPDATE safety_governed_config SET status='ACTIVE',approved_by=?,approved_at=? WHERE tenant_id=? AND config_kind=? AND config_version=? AND status='DRAFT'",
    a.actorId(),now,a.tenantId(),kind,version);
   return null;
  });
 }
}
