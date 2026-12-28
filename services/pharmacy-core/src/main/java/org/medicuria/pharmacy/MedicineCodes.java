package org.medicuria.pharmacy;

import java.util.*;
import java.util.regex.Pattern;

/**
 * Which codes name one and the same medicine. A prescription carries the id of a medicines-list (M30) entry; a batch may have been saved with that id, with
 * the id of an earlier version of the same entry, or with the product code of the entry. Nothing is guessed: codes belong together only when every entry
 * that was ever in force with that product code is the same medicine (same entry key, same form, same route). Otherwise the product code is ambiguous.
 * Pure rules, no reads and no writes: stored batches, movements and dispenses are never changed by it.
 */
final class MedicineCodes {
 private MedicineCodes(){}
 private static final Pattern ID=Pattern.compile("^[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}$");

 /** One entry of the medicines list. id and code in capitals, as the pharmacy stores them. inForceOnce: approved now, or approved before it was replaced or withdrawn. */
 record Entry(String id,String key,String code,String form,String route,boolean approved,boolean inForceOnce,String name,String nameFr){
  /** An entry whose name was not read: only its codes are used. */
  Entry(String id,String key,String code,String form,String route,boolean approved,boolean inForceOnce){this(id,key,code,form,route,approved,inForceOnce,null,null);}
  /** As a prescription writes a medicine: its name and its form. Null when the name was not read. */
  String display(){return name==null||name.isBlank()?null:(name.strip()+" "+form).strip();}
  /** The English and the French name are both compared with the fixed list. */
  boolean controlledName(){return ControlledNames.has(name)||ControlledNames.has(nameFr);}
  boolean sameMedicine(Entry o){return key.equals(o.key)&&form.equalsIgnoreCase(o.form)&&route.equals(o.route);}
 }
 /**
  * codes: every code certain to name this medicine, the asked one first. shared: the product code that names more than one medicine, or null.
  * rivals: the entry ids that share it. read: false when the medicines list could not be read, so only the asked code itself is certain.
  */
 record Match(List<String> codes,String shared,List<String> rivals,boolean read){
  boolean ambiguous(){return shared!=null;}
 }

 static boolean isEntryId(String code){return code!=null&&ID.matcher(code).matches();}

 private static List<Entry> withCode(List<Entry> list,String code){return list.stream().filter(e->e.inForceOnce()&&e.code().equals(code)).toList();}
 private static boolean oneMedicine(List<Entry> entries){return entries.stream().allMatch(e->e.sameMedicine(entries.getFirst()));}

 /** list null: the medicines list could not be read. */
 static Match match(List<Entry> list,String code){
  if(list==null)return new Match(List.of(code),null,List.of(),false);
  String product=code;
  if(isEntryId(code)){
   Entry own=list.stream().filter(e->e.id().equals(code)&&e.inForceOnce()).findFirst().orElse(null);
   if(own==null)return new Match(List.of(code),null,List.of(),true);
   product=own.code();
  }
  List<Entry> same=withCode(list,product);
  if(same.isEmpty())return new Match(List.of(code),null,List.of(),true);
  if(!oneMedicine(same))return new Match(List.of(code),product,same.stream().map(Entry::id).sorted().toList(),true);
  LinkedHashSet<String> codes=new LinkedHashSet<>();
  codes.add(code);codes.add(product);
  same.stream().map(Entry::id).sorted().forEach(codes::add);
  return new Match(List.copyOf(codes),null,List.of(),true);
 }

 /** The medicine a code names, or null when the list was not read, does not hold it, or the code names two medicines. */
 static Entry named(List<Entry> list,String code){
  if(list==null)return null;
  Match m=match(list,code);
  if(m.ambiguous()&&!isEntryId(code))return null;
  return list.stream().filter(e->isEntryId(code)?e.id().equals(code):e.inForceOnce()&&e.code().equals(code)).findFirst().orElse(null);
 }
 /** Every code of the medicines whose name is on the fixed controlled list. Empty when the list was not read. */
 static Set<String> controlledByName(List<Entry> list){
  Set<String> out=new TreeSet<>();
  if(list!=null)for(Entry e:list)if(e.inForceOnce()&&e.controlledName())out.addAll(match(list,e.id()).codes());
  return out;
 }

 /** Gives what is known under one code of a medicine to every code of the same medicine. The first one given wins, so pass the newest first. */
 static <T> Map<String,T> spread(List<Entry> list,Map<String,T> newestFirst){
  Map<String,T> out=new HashMap<>();
  newestFirst.forEach((code,value)->{for(String c:match(list,code).codes())out.putIfAbsent(c,value);});
  return out;
 }

 /**
  * The code to save for a medicine a person chose: the id of the entry in force. A product code of two medicines in force is refused.
  * A code the list does not hold, or a list that could not be read, is kept as it came: it is resolved again when the stock is used.
  */
 static String toSave(List<Entry> list,String code){
  if(list==null||isEntryId(code))return code;
  List<Entry> inForce=withCode(list,code).stream().filter(Entry::approved).toList();
  if(inForce.size()>1)throw new Domain.Violation("medicine_code_ambiguous",List.of(code));
  return inForce.isEmpty()?code:inForce.getFirst().id();
 }
}
