package org.medicuria.statistics;

import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.*;

/**
 * Runs one row-level source of {@link StatRecordsSources} as ONE statement: the number of records behind the figure and one page of them, read from
 * the same snapshot. The caller supplies a connection already bound to the tenant and facility (row-level security applies), inside a READ ONLY
 * transaction it rolls back. Request text reaches the statement only as bound values; the SQL itself is built from constants of this package.
 *
 * Demographics come from patient_registration_demographics exactly as the aggregates join it (tenant and patient): a patient registered at another
 * facility has no readable row, so name, age and sex stay null. A sex is female or male, or null when none is recorded. The Health ID is not returned: clinical-core holds identifiers only
 * as encrypted attribute envelopes (V031), which plain SQL cannot open.
 */
final class StatRecordsQuery {
 private StatRecordsQuery(){}
 static final int MAX_LIMIT=200,TIMEOUT=15;
 /** Breakdown key to the column that carries it: the b_ columns come from the source, sex and age band from the demographics join below. */
 static final Map<String,String> COLUMNS=Map.ofEntries(Map.entry("clinic","b_clinic"),Map.entry("category","b_category"),Map.entry("ward","b_ward"),Map.entry("outcome","b_outcome"),
  Map.entry("code","b_code"),Map.entry("codeSystem","b_code_system"),Map.entry("modality","b_modality"),Map.entry("priority","b_priority"),Map.entry("status","b_status"),
  Map.entry("sex","sex"),Map.entry("ageBand","age_band"));
 /** StatDims.sex over the values the column may hold (V211, V505): female or male, otherwise null (not recorded). */
 private static final String SEX="(CASE WHEN d.administrative_sex IN ('female','male') THEN d.administrative_sex END)";

 record Row(String recordType,String recordId,Instant occurredAt,UUID patientId,String healthId,String patientName,String sex,Integer ageYears,String place,String status){}
 record Page(long total,List<Row> rows,String nextCursor){}
 private record Cursor(Instant occurredAt,String recordId){}

 static String encode(Instant occurredAt,String recordId){
  return Base64.getUrlEncoder().withoutPadding().encodeToString((occurredAt+"|"+recordId).getBytes(StandardCharsets.UTF_8));
 }
 /** Throws IllegalArgumentException for anything this class did not issue. A cursor is a position, never a permission: the scope still comes from the connection. */
 private static Cursor decode(String cursor){
  if(cursor.isEmpty()||cursor.length()>400)throw new IllegalArgumentException("cursor");
  String text=new String(Base64.getUrlDecoder().decode(cursor),StandardCharsets.UTF_8);
  int bar=text.indexOf('|');
  if(bar<1||bar==text.length()-1)throw new IllegalArgumentException("cursor");
  String id=text.substring(bar+1);
  if(!id.matches("[A-Za-z0-9._:-]{1,120}"))throw new IllegalArgumentException("cursor");
  try{return new Cursor(Instant.parse(text.substring(0,bar)),id);}catch(DateTimeException e){throw new IllegalArgumentException("cursor");}
 }
 /** Validates a cursor without reading anything. */
 static void check(String cursor){decode(cursor);}

 /** The statement for one source and the given breakdown keys (already checked against the source). Binds: start, end, cutoff, zone, one per key, cursor x4, limit. */
 static String sql(StatRecordsSources.Source source,Collection<String> keys){
  StringBuilder filters=new StringBuilder();
  for(String key:keys){
   String column=COLUMNS.get(key);
   if(column==null||!source.dims().contains(key))throw new IllegalArgumentException("breakdown key has no column for this source: "+key);
   // Sex is only ever female or male (the endpoint refuses any other value): a record with no recorded sex is in no sex row, so it never matches.
   if(key.equals("sex")){filters.append(" AND k.sex=?");continue;}
   // The aggregates publish another missing value as "unknown"; the same word selects those records here.
   filters.append(" AND COALESCE(k.").append(column).append(",'unknown')=?");
  }
  return "WITH p AS (SELECT ?::timestamptz AS s,?::timestamptz AS e,?::timestamptz AS cut,?::text AS z), src AS ("+source.sql()+"),"
   +" k AS (SELECT src.*,d.legal_name,d.date_of_birth AS dob,d.estimated_age_years AS est,"+SEX+" AS sex,"
   +StatDims.ageBandSql("d.date_of_birth","d.estimated_age_years","(src.occurred_at AT TIME ZONE p.z)")+" AS age_band,(src.occurred_at AT TIME ZONE p.z)::date AS event_date"
   +" FROM src CROSS JOIN p LEFT JOIN patient_registration_demographics d ON d.tenant_id=src.tenant_id AND d.patient_id=src.patient_id),"
   +" f AS (SELECT k.* FROM k WHERE TRUE"+filters+")"
   +" SELECT (SELECT count(*) FROM f),g.record_id,g.occurred_at,g.patient_id,g.legal_name,g.sex,g.dob,g.est,g.event_date,g.place,g.status"
   +" FROM (SELECT 1 AS one) o LEFT JOIN (SELECT f.* FROM f WHERE (?::timestamptz IS NULL OR f.occurred_at>?::timestamptz OR (f.occurred_at=?::timestamptz AND f.record_id>?::text))"
   +" ORDER BY f.occurred_at,f.record_id LIMIT ?) g ON TRUE ORDER BY g.occurred_at,g.record_id";
 }

 /**
  * total is the whole figure for the breakdown, whatever the page. Rows are in time order, then by record id. nextCursor is null on the last page.
  * breakdown keys must be dims of the source ({@link StatRecordsSources#find} guarantees it); a cursor not issued here throws IllegalArgumentException.
  */
 static Page read(Connection c,StatRecordsSources.Source source,Map<String,String> breakdown,StatPeriod p,String cursor,int limit)throws SQLException{
  if(limit<1||limit>MAX_LIMIT)throw new IllegalArgumentException("limit");
  Cursor after=cursor==null?null:decode(cursor);
  List<String> keys=new ArrayList<>();
  for(String key:breakdown.keySet())if(!source.ignored().contains(key))keys.add(key);
  Instant start=p.start(),end=p.endExclusive();
  if(source.clampToCutoff()){
   // InpatientArea counts events up to the earlier of the period end and the cutoff.
   if(end.isAfter(p.cutoff()))end=p.cutoff();
   if(end.isBefore(start))end=start;
  }
  try(PreparedStatement s=c.prepareStatement(sql(source,keys))){
   s.setQueryTimeout(TIMEOUT);
   int i=1;
   s.setTimestamp(i++,Timestamp.from(start));s.setTimestamp(i++,Timestamp.from(end));s.setTimestamp(i++,Timestamp.from(p.cutoff()));s.setString(i++,p.zone().getId());
   for(String key:keys)s.setString(i++,breakdown.get(key));
   Timestamp at=after==null?null:Timestamp.from(after.occurredAt());
   s.setTimestamp(i++,at);s.setTimestamp(i++,at);s.setTimestamp(i++,at);s.setString(i++,after==null?null:after.recordId());
   // One more than asked, only to learn whether another page exists.
   s.setInt(i,limit+1);
   long total=0;List<Row> rows=new ArrayList<>();boolean more=false;
   try(ResultSet r=s.executeQuery()){
    while(r.next()){
     total=r.getLong(1);
     String id=r.getString(2);
     if(id==null)continue;
     if(rows.size()==limit){more=true;continue;}
     Instant occurred=r.getTimestamp(3).toInstant();
     LocalDate dob=r.getObject(7,LocalDate.class);int est=r.getInt(8);Integer estimated=r.wasNull()?null:Integer.valueOf(est);
     LocalDate on=r.getObject(9,LocalDate.class);
     rows.add(new Row(source.recordType(),id,occurred,r.getObject(4,UUID.class),null,r.getString(5),r.getString(6),age(dob,estimated,on),r.getString(10),r.getString(11)));
    }
   }
   Row last=rows.isEmpty()?null:rows.get(rows.size()-1);
   return new Page(total,List.copyOf(rows),more?encode(last.occurredAt(),last.recordId()):null);
  }
 }
 /** Whole years at the event date: from the date of birth when known, otherwise the estimated age, otherwise null (never zero for "unknown"). */
 static Integer age(LocalDate dob,Integer estimated,LocalDate on){
  if(dob!=null)return on==null||dob.isAfter(on)?null:Integer.valueOf((int)ChronoUnit.YEARS.between(dob,on));
  return estimated;
 }
}
