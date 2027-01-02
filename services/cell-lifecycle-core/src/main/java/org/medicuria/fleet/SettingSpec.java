package org.medicuria.fleet;

import java.util.*;

/** One whole number a hospital may change for itself: its key, bilingual label, shipped default and safe bounds. Pure: the caller stores the value. */
public record SettingSpec(String key,String labelEn,String labelFr,long fallback,long min,long max){
 /** Returns the value in its stored form, or throws IllegalArgumentException when it is outside the bounds. */
 public long check(Object raw){
  if(!(raw instanceof Integer||raw instanceof Long))throw new IllegalArgumentException("integer");
  long v=((Number)raw).longValue();
  if(v<min||v>max)throw new IllegalArgumentException("range");
  return v;
 }
 Map<String,Object> view(long value,long version){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("key",key);m.put("type","INTEGER");m.put("labelEn",labelEn);m.put("labelFr",labelFr);m.put("value",value);m.put("default",fallback);
  m.put("min",min);m.put("max",max);m.put("locked",List.of());m.put("version",version);
  return m;
 }
}
