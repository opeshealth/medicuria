package org.medicuria.operations.billing;

import java.util.*;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * The name of a billed service in the language of the reader. The price list keeps the hospital's name and, beside it, its French name
 * (m19_charge_codes.description_fr, V1317); bills keep a copy of the first only. A visit whose name the hospital typed in one language
 * ("PRENATALE") is shown in the other one from the short list of usual visit names below. Any other name stays as the hospital wrote it.
 */
final class ServiceNames {
 private ServiceNames(){}
 /** English and French name of the usual visits. Compared as a whole, without accents or capitals: part of a longer name is never translated. */
 private static final String[][] VISITS={
  {"Antenatal","Prénatale"},{"Antenatal consultation","Consultation prénatale"},{"Postnatal","Postnatale"},{"Postnatal consultation","Consultation postnatale"},
  {"General consultation","Consultation générale"},{"Specialist consultation","Consultation spécialisée"},{"Specialist consultation","Consultation spécialiste"},
  {"Paediatric consultation","Consultation pédiatrique"},{"Gynaecology consultation","Consultation gynécologique"},{"Emergency consultation","Consultation d'urgence"},
  {"Follow-up consultation","Consultation de suivi"},{"Dental consultation","Consultation dentaire"}};
 private static final Map<String,String> TO_EN=new HashMap<>(),TO_FR=new HashMap<>();
 static{for(String[] v:VISITS){TO_EN.putIfAbsent(key(v[1]),v[0]);TO_FR.putIfAbsent(key(v[0]),v[1]);}}
 private static String key(String s){return PriceListSql.foldText(s).strip().replaceAll("\\s+"," ");}

 static String en(String name){return name==null?null:TO_EN.getOrDefault(key(name),name);}
 /** The hospital's own French name first. */
 static String fr(String name,String recorded){return recorded!=null&&!recorded.isBlank()?recorded.strip():name==null?null:TO_FR.getOrDefault(key(name),name);}

 /** The French names the hospital recorded, by the name kept on the bills. A name two services share with different French names is left out. */
 private static Map<String,String> recorded(BillingCore core,OperationWorkflow.Actor a,Collection<String> names){
  Map<String,String> out=new HashMap<>();
  if(!names.isEmpty())core.jdbc.query("SELECT description,min(description_fr) AS fr FROM medicuria_operations.m19_charge_codes WHERE cell_id=? AND facility_id=? AND description=ANY(?::text[]) "+
    "AND NULLIF(btrim(description_fr),'') IS NOT NULL GROUP BY description HAVING count(DISTINCT description_fr)=1",
   (org.springframework.jdbc.core.RowCallbackHandler)r->out.put(r.getString("description"),r.getString("fr")),a.cell(),a.facility(),names.toArray(String[]::new));
  return out;
 }
 private static List<String> names(List<Map<String,Object>> rows){return rows.stream().map(r->r.get("description")).filter(Objects::nonNull).map(String::valueOf).distinct().toList();}

 /** Adds descriptionEn and descriptionFr to the lines of a bill; description stays as it was written on it. Runs in the caller's transaction. */
 static List<Map<String,Object>> both(BillingCore core,OperationWorkflow.Actor a,List<Map<String,Object>> rows){
  Map<String,String> fr=recorded(core,a,names(rows));
  for(Map<String,Object> r:rows){
   String name=r.get("description")==null?null:String.valueOf(r.get("description"));
   r.put("descriptionEn",en(name));r.put("descriptionFr",fr(name,fr.get(name)));
  }
  return rows;
 }
 /** The same rows, named in the language of a paper: en, fr, or both (bi), French first as on the rest of it. The rows given are not changed. */
 static List<Map<String,Object>> onPaper(BillingCore core,OperationWorkflow.Actor a,List<Map<String,Object>> rows,String locale){
  Map<String,String> fr="en".equals(locale)?Map.of():recorded(core,a,names(rows));
  List<Map<String,Object>> out=new ArrayList<>();
  for(Map<String,Object> r:rows){
   Map<String,Object> m=new LinkedHashMap<>(r);
   if(r.get("description")!=null){
    String name=String.valueOf(r.get("description")),e=en(name),f=fr(name,fr.get(name));
    m.put("description","en".equals(locale)?e:"fr".equals(locale)||f.equalsIgnoreCase(e)?f:f+" · "+e);
   }
   out.add(m);
  }
  return out;
 }
}
