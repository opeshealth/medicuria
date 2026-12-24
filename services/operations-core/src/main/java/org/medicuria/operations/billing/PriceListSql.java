package org.medicuria.operations.billing;

import java.text.Normalizer;
import java.util.*;

/**
 * The words and SQL pieces of the price list search: a search ignores accents and capitals ("echographie" finds "Échographie"), every word
 * typed must be found, and an item belongs to one group of the cashier's drawing. Only fixed text is put in a statement; what a person typed is always
 * a bound value.
 */
final class PriceListSql {
 private PriceListSql(){}
 /** The groups of the drawing, in its order; the first three letters of each start the code of a new item (LAB-101). */
 static final List<String> GROUPS=List.of("CONSULTATION","LABORATORY","IMAGING","PHARMACY","PROCEDURES","WARD","THEATRE","MATERNITY","OTHER");
 static final Set<String> UNITS=Set.of("EACH","PER_DAY","PER_UNIT");
 static final Set<String> STATES=Set.of("DRAFT","ACTIVE","RETIRED");
 static final Set<String> SOURCE_KINDS=Set.of("REGISTRATION","CONSULTATION","LAB_TEST","IMAGING","DISPENSE","BED","TRIAGE_ARRIVAL","BED_DAY","EMAR_DOSE","WARD_ROUND","PROCEDURE","BIRTH","TRANSFUSION","AMBULANCE","MORTUARY","ANTENATAL","SPECIALTY");
 /** The accents left on their own by NFD: grave, acute, circumflex, tilde, macron, breve, dot, diaeresis, ring, caron, dot below, cedilla, ogonek. */
 private static final String MARKS="\u0300\u0301\u0302\u0303\u0304\u0306\u0307\u0308\u030A\u030C\u0323\u0327\u0328";

 static String prefix(String group){return group.substring(0,3);}

 /** The text as it is compared, in SQL. {@link #foldText(String)} does the same in Java. */
 static String fold(String expression){
  return "replace(replace(replace(replace(replace(lower(translate(normalize("+expression+",NFD),'"+MARKS+"','')),'\u0153','oe'),'\u0152','oe'),'\u00E6','ae'),'\u00C6','ae'),'\u2019','''')";
 }
 static String foldText(String text){
  return Normalizer.normalize(text,Normalizer.Form.NFD).replaceAll("["+MARKS+"]","").toLowerCase(Locale.ROOT).replace("\u0153","oe").replace("\u00E6","ae").replace('\u2019','\'');
 }
 /** One LIKE pattern for each word typed; what a person types is never a wildcard. */
 static List<String> patterns(String q){
  if(q==null||q.isBlank())return List.of();
  if(q.length()>80)throw BillingException.bad("invalid_q");
  List<String> out=new ArrayList<>();
  for(String word:foldText(q).strip().split("\\s+"))out.add("%"+word.replace("\\","\\\\").replace("%","\\%").replace("_","\\_")+"%");
  return out;
 }
 /** The group and the unit the approved service mapping gives each charge code; needs the cell and the facility as bound values. */
 static final String MAPPED="(SELECT st.charge_code,min(CASE WHEN st.source_kind IN('CONSULTATION','REGISTRATION','TRIAGE_ARRIVAL') THEN 'CONSULTATION' WHEN st.source_kind='LAB_TEST' THEN 'LABORATORY' "+
  "WHEN st.source_kind='IMAGING' THEN 'IMAGING' WHEN st.source_kind IN('DISPENSE','EMAR_DOSE') THEN 'PHARMACY' WHEN st.source_kind IN('PROCEDURE','TRANSFUSION','SPECIALTY') THEN 'PROCEDURES' WHEN st.source_kind IN('BIRTH','ANTENATAL') THEN 'MATERNITY' "+
  "WHEN st.source_kind IN('BED','BED_DAY','WARD_ROUND') THEN 'WARD' ELSE 'OTHER' END) AS grp,bool_or(st.source_kind IN('BED','BED_DAY')) AS per_day "+
  "FROM medicuria_operations.m19_service_tariffs st WHERE st.cell_id=? AND st.facility_id=? AND st.status='ACTIVE' GROUP BY st.charge_code)";
 /** The group of a charge code {@code cc} joined to {@link #MAPPED} as {@code sm}: what the hospital recorded, else its mapping, else its code (LAB-101), else OTHER. */
 static final String GROUP;
 static{
  StringBuilder s=new StringBuilder("COALESCE(cc.category,sm.grp,CASE substring(cc.code from '^([A-Z]{3})-[0-9]{3,}$')");
  for(String g:GROUPS)s.append(" WHEN '").append(prefix(g)).append("' THEN '").append(g).append('\'');
  GROUP=s.append(" END,'OTHER')").toString();
 }
}
