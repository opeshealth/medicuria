package org.medicuria.analytics;

import java.util.*;

/**
 * One value a hospital may change for itself: its key, bilingual label, shipped default and safe bounds. The default is the value that was fixed in
 * code before, so nothing changes until an administrator saves another one. Pure: the caller stores the value and turns a refusal into its own error.
 */
public record SettingSpec(String key,Type type,String labelEn,String labelFr,Object fallback,long min,long max,Set<String> locked,String codePattern,int minEntries,int maxEntries,
  List<String> options){
 public enum Type{INTEGER,CODES,TEXT,CHOICE}
 /** Letters of any language, digits, space and the punctuation of a name or a title. No angle bracket, quote mark, control character or line break. */
 static final String NAME_PATTERN="[\\p{L}\\p{M}0-9 .,'’()/&-]+";
 /** A DHIS2 identifier: 11 letters and digits, starting with a letter. Never an address, a user name or a password. */
 static final String DHIS2_UID="[A-Za-z][A-Za-z0-9]{10}";
 static SettingSpec number(String key,String en,String fr,long fallback,long min,long max){
  return new SettingSpec(key,Type.INTEGER,en,fr,fallback,min,max,Set.of(),null,0,0,List.of());
 }
 /** A pick list. {@code maxCode} is the width of the column that stores the chosen code; locked codes carry a rule of the module and cannot be removed. */
 static SettingSpec codes(String key,String en,String fr,int maxCode,Set<String> locked,String... codeEnFr){
  List<Map<String,String>> all=new ArrayList<>();
  for(int i=0;i<codeEnFr.length;i+=3)all.add(entry(codeEnFr[i],codeEnFr[i+1],codeEnFr[i+2]));
  return new SettingSpec(key,Type.CODES,en,fr,List.copyOf(all),2,maxCode,locked,"[A-Z][A-Z0-9_]+",1,40,List.of());
 }
 /**
  * A list of codes that belong to the hospital (its ward codes, for example), each with its English and French name. It ships empty and may be emptied again;
  * a code is 1 to {@code maxCode} letters, digits, dots, underscores or hyphens, as the hospital writes it.
  */
 static SettingSpec ownCodes(String key,String en,String fr,int maxCode,int maxEntries){
  return new SettingSpec(key,Type.CODES,en,fr,List.of(),1,maxCode,Set.of(),"[A-Za-z0-9._-]+",0,maxEntries,List.of());
 }
 /** An optional text of at most {@code maxLength} characters matching {@code pattern}. It ships empty and may be emptied again; outer spaces are removed. */
 static SettingSpec text(String key,String en,String fr,int maxLength,String pattern){
  return new SettingSpec(key,Type.TEXT,en,fr,"",0,maxLength,Set.of(),pattern,0,0,List.of());
 }
 /** One of a fixed list of values. */
 static SettingSpec choice(String key,String en,String fr,String fallback,String... options){
  if(!List.of(options).contains(fallback))throw new IllegalArgumentException("fallback");
  return new SettingSpec(key,Type.CHOICE,en,fr,fallback,0,0,Set.of(),null,0,0,List.of(options));
 }
 private static Map<String,String> entry(String code,String en,String fr){
  Map<String,String> m=new LinkedHashMap<>();m.put("code",code);m.put("en",en);m.put("fr",fr);return Collections.unmodifiableMap(m);
 }
 private static String label(Object o){
  if(!(o instanceof String s)||s.isBlank()||s.length()>80||s.chars().anyMatch(c->c<32))throw new IllegalArgumentException("label");
  return s.strip();
 }
 /** Returns the value in its stored form, or throws IllegalArgumentException when it is outside the bounds. */
 public Object check(Object raw){
  if(type==Type.INTEGER){
   if(!(raw instanceof Integer||raw instanceof Long))throw new IllegalArgumentException("integer");
   long v=((Number)raw).longValue();
   if(v<min||v>max)throw new IllegalArgumentException("range");
   return v;
  }
  if(type==Type.TEXT){
   if(!(raw instanceof String s))throw new IllegalArgumentException("text");
   String t=s.strip();
   if(t.isEmpty())return "";
   if(t.length()>max||t.chars().anyMatch(c->c<32||c==127)||!t.matches(codePattern))throw new IllegalArgumentException("text");
   return t;
  }
  if(type==Type.CHOICE){
   if(!(raw instanceof String s)||!options.contains(s))throw new IllegalArgumentException("choice");
   return s;
  }
  if(!(raw instanceof List<?> l)||l.size()<minEntries||l.size()>maxEntries)throw new IllegalArgumentException("list");
  Map<String,Map<String,String>> out=new LinkedHashMap<>();
  for(Object o:l){
   if(!(o instanceof Map<?,?> m)||!(m.get("code") instanceof String c)||c.length()<min||c.length()>max||!c.matches(codePattern)||
     out.put(c,entry(c,label(m.get("en")),label(m.get("fr"))))!=null)throw new IllegalArgumentException("code");
  }
  if(!out.keySet().containsAll(locked))throw new IllegalArgumentException("locked");
  return List.copyOf(out.values());
 }
 static Set<String> codesOf(Object value){
  Set<String> out=new LinkedHashSet<>();
  for(Object o:(List<?>)value)out.add((String)((Map<?,?>)o).get("code"));
  return out;
 }
 /** The setting as the settings page reads it. */
 Map<String,Object> view(Object value,Object shipped,long version){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("key",key);m.put("type",type.name());m.put("labelEn",labelEn);m.put("labelFr",labelFr);m.put("value",value);m.put("default",shipped);
  m.put("min",min);m.put("max",max);m.put("locked",new TreeSet<>(locked));m.put("version",version);
  if(type==Type.TEXT)m.put("pattern","^"+codePattern+"$");
  // A code list tells the editor its own code rule and whether it may be emptied, so a hospital's ward codes are not forced into capitals.
  if(type==Type.CODES){m.put("pattern","^"+codePattern+"$");m.put("minEntries",minEntries);m.put("maxEntries",maxEntries);}
  if(type==Type.CHOICE)m.put("options",options);
  return m;
 }
}
