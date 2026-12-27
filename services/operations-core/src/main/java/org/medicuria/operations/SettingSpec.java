package org.medicuria.operations;

import java.util.*;

/**
 * One value a hospital may change for itself: its key, bilingual label, shipped default and safe bounds. The default is the value that was fixed in
 * code before, so nothing changes until an administrator saves another one. Pure: the caller stores the value and turns a refusal into its own error.
 */
public record SettingSpec(String key,Type type,String labelEn,String labelFr,Object fallback,long min,long max,Set<String> locked){
 public enum Type{INTEGER,CODES,WHOLE_NUMBERS,PAYER_CATEGORIES,AMOUNTS,CHOICE,TEXT}
 /** Names the statistics of M19 give to the parts of an invoice that no third-party payer bears; a hospital payer category may not reuse one. */
 static final Set<String> RESERVED_PAYER_CATEGORIES=Set.of("SELF_PAY","EXEMPTION","CREDIT","UNPAID","THIRD_PARTY_UNMAPPED");
 /** Most entries of a payer mapping: with payer references of up to 120 characters the stored value stays inside the 16 KiB of the column. */
 static final int MAX_PAYERS=80;
 static SettingSpec number(String key,String en,String fr,long fallback,long min,long max){
  return new SettingSpec(key,Type.INTEGER,en,fr,fallback,min,max,Set.of());
 }
 /** 1 to {@code maxCount} strictly increasing whole numbers, each from {@code min} to {@code max}. */
 static SettingSpec wholeNumbers(String key,String en,String fr,List<Integer> fallback,long min,long max){
  return new SettingSpec(key,Type.WHOLE_NUMBERS,en,fr,fallback==null?null:List.copyOf(fallback),min,max,Set.of());
 }
 /**
  * 1 to {@link #MAX_AMOUNTS} different positive whole amounts in minor units (cash denominations, for example), each from {@code min} to {@code max},
  * in any order; stored largest first. Ships with no value ({@code null}): nothing is assumed about a hospital's currency until it says so.
  */
 static SettingSpec amounts(String key,String en,String fr,long min,long max){
  if(min<1||max<min)throw new IllegalArgumentException("bounds");
  return new SettingSpec(key,Type.AMOUNTS,en,fr,null,min,max,Set.of());
 }
 /** Payer reference to hospital payer category. Ships empty: nothing is mapped until the hospital says so. {@code min}/{@code max}: entry count. */
 static SettingSpec payerCategories(String key,String en,String fr){
  return new SettingSpec(key,Type.PAYER_CATEGORIES,en,fr,List.of(),0,MAX_PAYERS,Set.of());
 }
 /**
  * One code out of a fixed list the module understands (for example where the consultation fee is charged). The allowed codes are in {@code locked}
  * because the code, not the hospital, gives them their meaning; the hospital only picks one. Stored as the code string.
  */
 static SettingSpec choice(String key,String en,String fr,String fallback,String... allowed){
  Set<String> codes=new LinkedHashSet<>(List.of(allowed));
  if(!codes.contains(fallback))throw new IllegalArgumentException("fallback");
  return new SettingSpec(key,Type.CHOICE,en,fr,fallback,1,allowed.length,Collections.unmodifiableSet(codes));
 }
 /** One line of text of at most {@code max} characters, or empty. {@code rule}: the form it must have (kept in {@code locked}), or null for any text. */
 static SettingSpec text(String key,String en,String fr,String fallback,int max,String rule){
  return new SettingSpec(key,Type.TEXT,en,fr,fallback,0,max,rule==null?Set.of():Set.of(rule));
 }
 /** Most bytes of a text, so that the stored value stays inside the 16 KiB of the column. */
 private static final int MAX_TEXT_BYTES=15000;
 /** Empty text, or one line inside the length and in the form asked for. */
 private String checkText(Object raw){
  if(!(raw instanceof String s))throw new IllegalArgumentException("text");
  String v=s.strip();
  if(v.length()>max||v.chars().anyMatch(c->c<32||c==127)||v.getBytes(java.nio.charset.StandardCharsets.UTF_8).length>MAX_TEXT_BYTES)throw new IllegalArgumentException("text");
  if(!v.isEmpty()&&!locked.isEmpty()&&!v.matches(locked.iterator().next()))throw new IllegalArgumentException("form");
  return v;
 }
 /** A pick list. {@code maxCode} is the width of the column that stores the chosen code; locked codes carry a rule of the module and cannot be removed. */
 static SettingSpec codes(String key,String en,String fr,int maxCode,Set<String> locked,String... codeEnFr){
  List<Map<String,String>> all=new ArrayList<>();
  for(int i=0;i<codeEnFr.length;i+=3)all.add(entry(codeEnFr[i],codeEnFr[i+1],codeEnFr[i+2]));
  return new SettingSpec(key,Type.CODES,en,fr,List.copyOf(all),2,maxCode,locked);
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
  if(type==Type.WHOLE_NUMBERS)return checkWholeNumbers(raw);
  if(type==Type.AMOUNTS)return checkAmounts(raw);
  if(type==Type.PAYER_CATEGORIES)return checkPayerCategories(raw);
  if(type==Type.TEXT)return checkText(raw);
  if(type==Type.CHOICE){
   if(!(raw instanceof String v)||!locked.contains(v))throw new IllegalArgumentException("choice");
   return v;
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
 /**
  * A value read back from the database. A list saved before one of its codes became compulsory still counts: the missing code is added from the shipped
  * list, so an update never stops the work that reads the list. Saving a list without it stays refused (check).
  */
 Object read(Object raw){
  if(type!=Type.CODES||!(raw instanceof List<?> l))return check(raw);
  Set<Object> held=new HashSet<>();
  for(Object o:l)if(o instanceof Map<?,?> m)held.add(m.get("code"));
  List<Object> all=new ArrayList<>(l);
  for(Object o:(List<?>)fallback)if(o instanceof Map<?,?> m&&locked.contains(m.get("code"))&&!held.contains(m.get("code")))all.add(m);
  return check(all);
 }
 private static final int MAX_NUMBERS=6;
 /** A list of whole numbers within the bounds, each greater than the one before. */
 private List<Long> checkWholeNumbers(Object raw){
  if(!(raw instanceof List<?> l)||l.isEmpty()||l.size()>MAX_NUMBERS)throw new IllegalArgumentException("list");
  List<Long> out=new ArrayList<>();
  for(Object o:l){
   if(!(o instanceof Integer||o instanceof Long))throw new IllegalArgumentException("integer");
   long v=((Number)o).longValue();
   if(v<min||v>max)throw new IllegalArgumentException("range");
   if(!out.isEmpty()&&v<=out.getLast())throw new IllegalArgumentException("increasing");
   out.add(v);
  }
  return List.copyOf(out);
 }
 static final int MAX_AMOUNTS=12;
 /** A list of amounts within the bounds without repeats, stored from the largest to the smallest. */
 private List<Long> checkAmounts(Object raw){
  if(!(raw instanceof List<?> l)||l.isEmpty()||l.size()>MAX_AMOUNTS)throw new IllegalArgumentException("list");
  TreeSet<Long> out=new TreeSet<>(Comparator.reverseOrder());
  for(Object o:l){
   if(!(o instanceof Integer||o instanceof Long))throw new IllegalArgumentException("integer");
   long v=((Number)o).longValue();
   if(v<min||v>max)throw new IllegalArgumentException("range");
   if(!out.add(v))throw new IllegalArgumentException("duplicate");
  }
  return List.copyOf(out);
 }
 private static final java.util.regex.Pattern CATEGORY=java.util.regex.Pattern.compile("[A-Z][A-Z0-9_]{1,39}");
 /** Payer names and the category each belongs to. A payer appears once; reserved categories are refused. */
 private List<Map<String,String>> checkPayerCategories(Object raw){
  if(!(raw instanceof List<?> l)||l.size()<min||l.size()>max)throw new IllegalArgumentException("list");
  Map<String,Map<String,String>> out=new LinkedHashMap<>();
  for(Object o:l){
   if(!(o instanceof Map<?,?> m)||m.size()!=2||!(m.get("payer") instanceof String p)||!(m.get("category") instanceof String c))throw new IllegalArgumentException("entry");
   String payer=p.strip();
   if(payer.isEmpty()||payer.length()>120||payer.chars().anyMatch(x->x<32||x==127))throw new IllegalArgumentException("payer");
   if(!CATEGORY.matcher(c).matches()||RESERVED_PAYER_CATEGORIES.contains(c))throw new IllegalArgumentException("category");
   Map<String,String> e=new LinkedHashMap<>();e.put("payer",payer);e.put("category",c);
   if(out.put(payer,Collections.unmodifiableMap(e))!=null)throw new IllegalArgumentException("duplicate");
  }
  return List.copyOf(out.values());
 }
 static Set<String> codesOf(Object value){
  Set<String> out=new LinkedHashSet<>();
  for(Object o:(List<?>)value)out.add((String)((Map<?,?>)o).get("code"));
  return out;
 }
 /** The setting as the administrator's editor needs it: value, shipped default, labels and bounds. */
 Map<String,Object> view(Object value,Object shipped,long version){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("key",key);m.put("type",type.name());m.put("labelEn",labelEn);m.put("labelFr",labelFr);m.put("value",value);m.put("default",shipped);
  m.put("min",min);m.put("max",max);m.put("locked",type==Type.TEXT?List.of():new TreeSet<>(locked));m.put("version",version);
  // What the web editor needs to check a value before it is sent; the service checks it again.
  if(type==Type.WHOLE_NUMBERS)m.put("maxEntries",MAX_NUMBERS);
  if(type==Type.AMOUNTS)m.put("maxEntries",MAX_AMOUNTS);
  if(type==Type.CHOICE){m.put("allowed",List.copyOf(locked));m.put("options",List.copyOf(locked));}
  if(type==Type.TEXT&&!locked.isEmpty())m.put("pattern",locked.iterator().next());
  if(type==Type.PAYER_CATEGORIES)m.put("reserved",new TreeSet<>(RESERVED_PAYER_CATEGORIES));
  return m;
 }
}
