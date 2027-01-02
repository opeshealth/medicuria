package org.medicuria.hr;

import java.util.*;

/**
 * One value a hospital may change for itself: its key, bilingual label, shipped default and safe bounds. The default is the value that was fixed in
 * code before, so nothing changes until an administrator saves another one. Pure: the caller stores the value and turns a refusal into its own error.
 */
public record SettingSpec(String key,Type type,String labelEn,String labelFr,Object fallback,long min,long max,Set<String> locked,boolean twoPerson,String pattern){
 public enum Type{INTEGER,CODES,TEXT}
 static SettingSpec number(String key,String en,String fr,long fallback,long min,long max){
  return new SettingSpec(key,Type.INTEGER,en,fr,fallback,min,max,Set.of(),false,null);
 }
 /** A governed value: no shipped value (null until approved) and every change needs a second, independent person. */
 static SettingSpec governed(String key,String en,String fr,long min,long max){
  return new SettingSpec(key,Type.INTEGER,en,fr,null,min,max,Set.of(),true,null);
 }
 /** The same with a standard value in force until two people agree on another one. */
 static SettingSpec governed(String key,String en,String fr,long fallback,long min,long max){
  return new SettingSpec(key,Type.INTEGER,en,fr,fallback,min,max,Set.of(),true,null);
 }
 /** A pick list. {@code maxCode} is the width of the column that stores the chosen code; locked codes carry a rule of the module and cannot be removed. */
 static SettingSpec codes(String key,String en,String fr,int maxCode,Set<String> locked,String... codeEnFr){
  List<Map<String,String>> all=new ArrayList<>();
  for(int i=0;i<codeEnFr.length;i+=3)all.add(entry(codeEnFr[i],codeEnFr[i+1],codeEnFr[i+2]));
  return new SettingSpec(key,Type.CODES,en,fr,List.copyOf(all),2,maxCode,locked,false,null);
 }
 /** A required short text matching {@code pattern} (whole value), at most {@code maxLength} characters; outer spaces are removed. */
 static SettingSpec text(String key,String en,String fr,String fallback,int minLength,int maxLength,String pattern){
  return new SettingSpec(key,Type.TEXT,en,fr,fallback,minLength,maxLength,Set.of(),false,pattern);
 }
 /** A yes (1) or no (0) that starts as yes: every change needs a reason and a second, independent person. */
 static SettingSpec governedYes(String key,String en,String fr){return new SettingSpec(key,Type.INTEGER,en,fr,1L,0,1,Set.of(),true,null);}
 /** The same, for an approval the hospital does not ask for unless it chooses so. */
 static SettingSpec governedNo(String key,String en,String fr){return new SettingSpec(key,Type.INTEGER,en,fr,0L,0,1,Set.of(),true,null);}
 /** A choice between named jobs that opens confidential records: it has a shipped value, and every change needs a second, independent person. */
 static SettingSpec governedChoice(String key,String en,String fr,String fallback,String pattern){
  return new SettingSpec(key,Type.TEXT,en,fr,fallback,2,24,Set.of(),true,pattern);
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
   if(!(raw instanceof String str))throw new IllegalArgumentException("text");
   String t=str.strip();
   if(t.length()<min||t.length()>max||!t.matches(pattern))throw new IllegalArgumentException("text");
   return t;
  }
  if(!(raw instanceof List<?> l)||l.isEmpty()||l.size()>40)throw new IllegalArgumentException("list");
  Map<String,Map<String,String>> out=new LinkedHashMap<>();
  for(Object o:l){
   if(!(o instanceof Map<?,?> m)||!(m.get("code") instanceof String c)||c.length()<min||c.length()>max||!c.matches("[A-Z][A-Z0-9_]+")||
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
  m.put("min",min);m.put("max",max);m.put("locked",new TreeSet<>(locked));if(type==Type.TEXT)m.put("pattern","^"+pattern+"$");m.put("version",version);m.put("twoPerson",twoPerson);
  return m;
 }
}
