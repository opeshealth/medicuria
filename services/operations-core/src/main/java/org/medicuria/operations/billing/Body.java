package org.medicuria.operations.billing;

import java.util.*;
import java.util.regex.Pattern;

/** Strict request-body reader: unknown keys, wrong types and malformed values are rejected, never coerced. */
public final class Body {
 private static final Pattern CODE=Pattern.compile("[A-Za-z0-9_.:-]{1,40}");
 private final Map<String,Object> m;
 private Body(Map<String,Object> m){this.m=m;}
 /** Wraps a request body. Any key outside {@code allowed} is refused, so a client never believes that a field it sent was used. */
 public static Body of(Map<String,Object> raw,String... allowed){
  if(raw==null)throw BillingException.bad("invalid_body");
  Set<String> ok=new HashSet<>(Arrays.asList(allowed));
  for(String k:raw.keySet())if(!ok.contains(k))throw BillingException.bad("unknown_field");
  return new Body(raw);
 }
 public String text(String k,int max){
  Object v=m.get(k);
  if(!(v instanceof String s)||s.isBlank()||s.length()>max)throw BillingException.bad("invalid_"+k);
  return s.strip();
 }
 public String optText(String k,int max){return m.get(k)==null?null:text(k,max);}
 public String code(String k){
  String s=text(k,40);if(!CODE.matcher(s).matches())throw BillingException.bad("invalid_"+k);return s;
 }
 public String optCode(String k){return m.get(k)==null?null:code(k);}
 public UUID uuid(String k){
  Object v=m.get(k);
  try{if(v instanceof String s)return UUID.fromString(s);}catch(IllegalArgumentException ignored){}
  throw BillingException.bad("invalid_"+k);
 }
 public UUID optUuid(String k){return m.get(k)==null?null:uuid(k);}
 /** An amount in whole minor units (no decimals, never negative). A number sent as text or with a fraction is refused, never rounded. */
 public long minor(String k){
  Object v=m.get(k);
  if(v instanceof Integer||v instanceof Long){long l=((Number)v).longValue();if(l>=0&&l<=1_000_000_000_000_000L)return l;}
  throw BillingException.bad("invalid_"+k);
 }
 /** One to {@code max} different identifiers, in the order sent. */
 public List<UUID> uuids(String k,int max){
  if(!(m.get(k) instanceof List<?> l)||l.isEmpty()||l.size()>max)throw BillingException.bad("invalid_"+k);
  Set<UUID> out=new LinkedHashSet<>();
  for(Object v:l)try{out.add(UUID.fromString((String)v));}catch(RuntimeException e){throw BillingException.bad("invalid_"+k);}
  return List.copyOf(out);
 }
 public Long optMinor(String k){return m.get(k)==null?null:minor(k);}
 public int integer(String k,int lo,int hi){
  Object v=m.get(k);
  if(v instanceof Integer i&&i>=lo&&i<=hi)return i;
  throw BillingException.bad("invalid_"+k);
 }
 public boolean bool(String k){
  if(m.get(k) instanceof Boolean b)return b;
  throw BillingException.bad("invalid_"+k);
 }
 public boolean optBool(String k,boolean dflt){return m.get(k)==null?dflt:bool(k);}
 public String currency(String k){
  String s=text(k,3);if(!s.matches("[A-Z]{3}"))throw BillingException.bad("invalid_"+k);return s;
 }
 public java.time.Instant instant(String k){
  try{return java.time.Instant.parse(text(k,40));}catch(java.time.format.DateTimeParseException e){throw BillingException.bad("invalid_"+k);}
 }
 public java.time.Instant optInstant(String k){return m.get(k)==null?null:instant(k);}
}
