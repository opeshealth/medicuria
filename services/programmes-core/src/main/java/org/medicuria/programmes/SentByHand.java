package org.medicuria.programmes;

import static org.medicuria.programmes.Domain.*;

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.*;

/**
 * Who took a report out of the hospital, on which day and by which way. No programme page sends anything itself, so a report is "Sent" only when a
 * person writes these three facts (V108). The words are kept on the row and in the audit record.
 */
record SentByHand(String by,java.sql.Date on,String way){
 /** The step that writes them, and the state it starts from: READY on a typed report, the older name PENDING_OWNER_APPROVAL on a sign-off. */
 static final String STEP="sent";
 static final List<String> WAYS=List.of("PAPER","PHONE","MESSAGE","EMAIL","ONLINE");
 /** Sets the three columns at the step itself, empties them when the report goes back to New to be corrected, and keeps them otherwise. */
 static final String COLUMNS=",sent_by=CASE WHEN ? THEN ? WHEN ? THEN NULL ELSE sent_by END,sent_on=CASE WHEN ? THEN ?::date WHEN ? THEN NULL ELSE sent_on END,"+
  "sent_way=CASE WHEN ? THEN ? WHEN ? THEN NULL ELSE sent_way END";

 /** The facts for this step; null for every other step. A missing fact, an unknown way or a day to come is refused. */
 static SentByHand of(String step,String by,String on,String way){
  if(!STEP.equals(step))return null;
  LocalDate day;
  try{day=LocalDate.parse(on==null?"":on.strip());}catch(RuntimeException e){throw new Violation("invalid_field",List.of("sentOn"));}
  // The latest "today" on earth: the hospital's own day is never refused, whatever its time zone.
  if(day.isAfter(LocalDate.now(ZoneOffset.ofHours(14))))throw new Violation("invalid_field",List.of("sentOn"));
  return new SentByHand(text(by,"sentBy",2,160),java.sql.Date.valueOf(day),oneOf(way,"sentWay",WAYS.toArray(String[]::new)));
 }
 static List<Object> columns(SentByHand s,String to){
  boolean now=s!=null,again="NEW".equals(to);
  return Arrays.asList(now,now?s.by():null,again,now,now?s.on():null,again,now,now?s.way():null,again);
 }
 /** The audit details of a step, with the three facts when it is this one. */
 static Map<String,Object> details(SentByHand s,Map<String,Object> details){
  if(s==null)return details;
  var out=new TreeMap<>(details);out.put("sentBy",s.by());out.put("sentOn",s.on().toString());out.put("sentWay",s.way());
  return out;
 }
}
