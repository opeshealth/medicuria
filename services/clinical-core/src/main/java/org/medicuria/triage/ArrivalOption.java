package org.medicuria.triage;

import java.math.BigDecimal;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.safety.ContentJson;

/**
 * The further reception and triage settings of a hospital (V1237), kept by name in the {@code options} of the versioned arrival settings, so each
 * change has its author, time and reason like the others. A missing name means the default here, which is the registered one
 * (registers/facility-settings.d/registration-triage-workflow.json): keep both in step.
 */
public enum ArrivalOption {
 /** Hours an unfinished arrival of an earlier day stays on reception's and triage's lists (0: only today's arrivals). */
 OPEN_ARRIVAL_HOURS("openArrivalHours",0,168,24),
 /** Hours a patient who is not yet eligible stays held for a consultation point; no default here: the installation's value then applies. */
 HOLD_EXPIRY_HOURS("holdExpiryHours",1,720,null),
 /** Hours after an emergency arrival at the latest until new orders are paid first again (V1249, patient_in_emergency holds the same default). */
 EMERGENCY_PAYS_LATER_HOURS("emergencyPaysLaterHours",1,720,72),
 /** Hours after the doctor finished the consultation until an emergency patient pays first again, unless the emergency file still has the patient (V1395 holds the same default). */
 EMERGENCY_ENDS_AFTER_FINISH_HOURS("emergencyEndsAfterFinishHours",1,720,12),
 /** Minutes a call stays on the waiting-room screen, in the patient's live status and as a message worth sending (15, as {@link QueueCalls#SHOWN}). */
 CALL_SHOWN_MINUTES("callShownMinutes",1,120,15),
 /** Hours an open visit is continued by a new consultation of the same patient; no default here: the installation's value then applies. */
 VISIT_REUSE_HOURS("visitReuseHours",0,720,null),
 /** Statistics: hours after which a proposed outcome of a stay counts as waiting too long ({@link org.medicuria.triage.api.ArrivalSettingReads} holds the same default). */
 OUTCOME_LATE_HOURS("outcomeLateHours",1,720,48),
 /** Statistics: days after which a laboratory order or an examination without its result counts as overdue ({@link org.medicuria.triage.api.ArrivalSettingReads} holds the same default). */
 ORDER_OVERDUE_DAYS("orderOverdueDays",1,365,7),
 /** Hours a waiting ticket must be old, besides being of an earlier hospital day, to be passed over by "next patient". */
 OLD_TICKET_HOURS("oldTicketHours",1,72,6),
 /** Days the doctor's home and own report look back for the reason of a follow-up. */
 REASON_LOOKBACK_DAYS("reasonLookbackDays",7,365,90),
 /** Days the Missed and Done lists of the doctor's follow-ups go back. */
 FOLLOW_UP_LOOKBACK_DAYS("followUpLookbackDays",30,1095,365),
 /** Whether an emergency arrival sends the escalation message at once. */
 EMERGENCY_ARRIVAL_ALERT("emergencyArrivalAlert",true),
 /** Whether the triage nurses are told when the reassessment time of the hospital's own acuity policy has passed. */
 REASSESSMENT_ALERT("reassessmentAlert",true),
 /** The unit the blood glucose meters of the hospital show; the value is always stored in mmol/L. */
 GLUCOSE_UNIT("glucoseUnit",List.of("MMOL_L","G_L","MG_DL")),
 /** The hospital's own usual ranges by age, "SIGN:fromMonths:toMonths:low:high", and in pregnancy, "SIGN:PREGNANT:low:high"; empty: the ranges the screen names. */
 VITAL_RANGES("vitalRanges",Pattern.compile("^(BPS|BPD|HR|TEMP|RR|SPO2):(PREGNANT|(0|[1-9][0-9]{0,3}):([1-9][0-9]{0,3})):[0-9]{1,3}(\\.[0-9])?:[0-9]{1,3}(\\.[0-9])?$")),
 /** Self check-ins one check-in point takes in a minute; the public page of a point may be read six times as often. */
 SELF_CHECKINS_PER_MINUTE("selfCheckinsPerMinute",5,60,20),
 /** Latest visits of a patient whose signed notes a director may read, where the hospital allows that at all ({@link org.medicuria.triage.api.ArrivalSettingReads}). */
 DIRECTOR_NOTE_VISITS("directorNoteVisits",5,100,20),
 /** Minutes after which the waiting time of a patient on the triage page asks for attention, and after which it is late. The screen shows them; nothing is decided by them. */
 TRIAGE_WAIT_ATTENTION_MINUTES("triageWaitAttentionMinutes",1,1440,30),TRIAGE_WAIT_LATE_MINUTES("triageWaitLateMinutes",1,1440,60),
 /** The hospital's own words beside the standard ones (V1621): what was done about an alert on a measurement. */
 OBSERVATION_ANSWERS("observationAnswers",Set.of("PATIENT_ASSESSED","MEASUREMENT_REPEATED","CARE_CHANGED","SENIOR_REVIEW_REQUESTED","MEASUREMENT_ENTERED_IN_ERROR")),
 /** The hospital's own reasons why the scanner was not used when a dose was checked (V1621). */
 SCAN_REASONS("scanReasons",Set.of("SCANNER_UNAVAILABLE","WRISTBAND_UNREADABLE","PRODUCT_CODE_UNREADABLE","VERIFICATION_SERVICE_UNAVAILABLE")),
 /** The hospital's own steps of the care of a newborn (V1621). */
 NEWBORN_CARE("newbornCare",Set.of("VITAMIN_K","EYE_CARE","BREASTFEEDING","BCG","POLIO_0","HEPATITIS_B")),
 /** The hospital's own reasons why reception takes a ticket off the queue. */
 QUEUE_REMOVE_REASONS("queueRemoveReasons",Set.of("PATIENT_LEFT","REGISTERED_TWICE","SENT_TO_EMERGENCY","OTHER"));

 /** Most lines of one list: a bound on the stored value, not a hospital choice. */
 private static final int MAX_LINES=100,MAX_WORDS=20;
 private static final Pattern OWN_CODE=Pattern.compile("^[A-Z][A-Z0-9_]{2,39}$");
 public final String field;
 private final int min,max;
 private final List<String> choices;
 private final Pattern line;
 /** The standard codes a hospital's own word may not repeat; null for a setting that is no list of words. */
 private final Set<String> taken;
 private final Object fallback;
 ArrivalOption(String field,int min,int max,Integer fallback){this.field=field;this.min=min;this.max=max;this.choices=null;this.line=null;this.taken=null;this.fallback=fallback;}
 ArrivalOption(String field,boolean fallback){this.field=field;this.min=0;this.max=0;this.choices=null;this.line=null;this.taken=null;this.fallback=fallback;}
 ArrivalOption(String field,List<String> choices){this.field=field;this.min=0;this.max=0;this.choices=choices;this.line=null;this.taken=null;this.fallback=choices.get(0);}
 ArrivalOption(String field,Pattern line){this.field=field;this.min=0;this.max=0;this.choices=null;this.line=line;this.taken=null;this.fallback=List.of();}
 ArrivalOption(String field,Set<String> taken){this.field=field;this.min=0;this.max=0;this.choices=null;this.line=null;this.taken=taken;this.fallback=List.of();}

 /** The value as it is stored, or IllegalArgumentException when it is not one this setting takes. */
 Object checked(Object v){
  if(taken!=null)return words(v);
  if(line!=null){
   if(v==null)return List.of();
   if(!(v instanceof List<?> l)||l.size()>MAX_LINES)throw new IllegalArgumentException(field);
   var out=new ArrayList<String>();
   for(Object o:l){
    if(!(o instanceof String s)||!line.matcher(s.strip()).matches())throw new IllegalArgumentException(field);
    String[] p=s.strip().split(":");
    boolean pregnant="PREGNANT".equals(p[1]);int low=pregnant?2:3;
    if(!pregnant&&Integer.parseInt(p[1])>=Integer.parseInt(p[2])||new BigDecimal(p[low]).compareTo(new BigDecimal(p[low+1]))>=0)throw new IllegalArgumentException(field);
    out.add(s.strip());
   }
   return List.copyOf(out);
  }
  if(choices!=null){if(!(v instanceof String s)||!choices.contains(s))throw new IllegalArgumentException(field);return s;}
  if(max==0){if(!(v instanceof Boolean))throw new IllegalArgumentException(field);return v;}
  if(!(v instanceof Number n))throw new IllegalArgumentException(field);
  int i;try{i=new BigDecimal(n.toString()).intValueExact();}catch(ArithmeticException e){throw new IllegalArgumentException(field);}
  if(i<min||i>max)throw new IllegalArgumentException(field);
  return i;
 }
 /** The hospital's own words, each a code with its English and French label. Nothing, or an empty text, is an empty list. */
 private List<Map<String,String>> words(Object v){
  if(v==null||"".equals(v))return List.of();
  if(!(v instanceof List<?> l)||l.size()>MAX_WORDS)throw new IllegalArgumentException(field);
  var seen=new HashSet<String>();var out=new ArrayList<Map<String,String>>();
  for(Object o:l){
   if(!(o instanceof Map<?,?> m)||!m.keySet().equals(Set.of("code","en","fr")))throw new IllegalArgumentException(field);
   if(!(m.get("code") instanceof String code)||!OWN_CODE.matcher(code).matches()||taken.contains(code)||!seen.add(code))throw new IllegalArgumentException(field);
   var word=new LinkedHashMap<String,String>();word.put("code",code);
   for(String k:List.of("en","fr")){
    if(!(m.get(k) instanceof String s)||s.isBlank()||s.strip().length()>60||s.chars().anyMatch(Character::isISOControl))throw new IllegalArgumentException(field);
    word.put(k,s.strip());
   }
   out.add(Collections.unmodifiableMap(word));
  }
  return List.copyOf(out);
 }
 /** Whether {@code code} is one of the hospital's own words in these settings. */
 boolean has(Map<String,Object> options,String code){
  return options.get(field) instanceof List<?> l&&l.stream().anyMatch(o->o instanceof Map<?,?> m&&m.get("code") instanceof String s&&s.equals(code));
 }
 /** Every setting by its field name: the stored value, or the default (null for one that leaves the installation's value in force). */
 static Map<String,Object> withDefaults(Map<String,Object> stored){
  var out=new LinkedHashMap<String,Object>();
  for(var o:values()){
   Object v=o.fallback;
   if(stored.get(o.field)!=null)try{v=o.checked(stored.get(o.field));}catch(IllegalArgumentException notReadable){v=o.fallback;}
   out.put(o.field,v);
  }
  return Collections.unmodifiableMap(out);
 }
 /** The value in force for the facility of this connection. */
 public Object in(Connection c)throws SQLException{
  var stored=SafetySqlText.latestOptions(c);
  return withDefaults(stored).get(field);
 }
 /** Reads the stored names of the version in force; an installation without a version yet has none. */
 static final class SafetySqlText{
  private SafetySqlText(){}
  static Map<String,Object> latestOptions(Connection c)throws SQLException{
   try(var q=c.prepareStatement("SELECT options::text FROM consultation_arrival_settings ORDER BY version DESC LIMIT 1");var r=q.executeQuery()){
    return r.next()?parse(r.getString(1)):Map.of();
   }
  }
  static Map<String,Object> parse(String json){return ContentJson.object(ContentJson.parse(json.getBytes(java.nio.charset.StandardCharsets.UTF_8)));}
 }
}
