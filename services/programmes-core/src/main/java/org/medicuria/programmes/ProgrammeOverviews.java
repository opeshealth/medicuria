package org.medicuria.programmes;

import static org.medicuria.programmes.Db.m;

import java.sql.Timestamp;
import java.time.*;
import java.time.temporal.TemporalAdjusters;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.programmes.Domain.*;

/**
 * Read-only counts for two drawn programme pages, computed from the shared case record (no copy, nothing stored):
 * MAL-F-P01 breakdown by month (cases, tested, confirmed, deaths) and the disease surveillance board (cases this week and last week per active condition
 * against the hospital's weekly alert threshold, a facility setting). Weeks start on Monday and months on the first, on the hospital's clock; programmes-core keeps no ward, so the unit is empty.
 */
@Service
public class ProgrammeOverviews {
 static final String S="medicuria_programmes.";
 private final Db db;private final FacilityZones zones;
 /** Direct construction (tests): the deployment zone is MEDICURIA_PROGRAMMES_FACILITY_ZONE when set, as in {@link Registers}. */
 public ProgrammeOverviews(Db db){this(db,System.getenv().getOrDefault("MEDICURIA_PROGRAMMES_FACILITY_ZONE",""));}
 @org.springframework.beans.factory.annotation.Autowired
 public ProgrammeOverviews(Db db,@org.springframework.beans.factory.annotation.Value("${medicuria.programmes.facility-zone:}") String facilityZone){this.db=db;this.zones=FacilityZones.programmes(facilityZone);}

 /** One row per month, newest first, for malaria conditions. Tested = cases with a linked laboratory result; deaths = reviewed outcomes DIED. */
 public Map<String,Object> malBreakdown(Actor a,Integer months){
  a.require(Perm.SURVEILLANCE_READ);
  int n=months==null?12:months;
  if(n<1||n>24)throw new Violation("invalid_field",List.of("months"));
  // Read before the transaction: it may ask M02 over the network. A case seen at 00:30 on the 1st belongs to the new month.
  ZoneId zone=zones.readOrUtc(a.cell(),a.facility());
  LocalDate first=LocalDate.ofInstant(db.clock.instant(),zone).withDayOfMonth(1).minusMonths(n-1);
  return db.scoped(a,()->{
   String mal="SELECT code FROM "+S+"sur_conditions WHERE status='ACTIVE' AND 'MAL'=ANY(programmes)";
   var rows=db.rows("SELECT to_char(date_trunc('month',c.first_observed_at AT TIME ZONE ?),'YYYY-MM') AS period,"+
    "count(*) FILTER (WHERE c.state NOT IN('discarded','retracted')) AS fever_cases,"+
    "count(*) FILTER (WHERE EXISTS(SELECT 1 FROM "+S+"care_links l WHERE l.case_id=c.id AND l.kind='LAB_RESULT' AND l.status='ACTIVE')) AS tested,"+
    "count(*) FILTER (WHERE c.state='confirmed') AS positive,"+
    "count(*) FILTER (WHERE EXISTS(SELECT 1 FROM "+S+"episode_outcomes o WHERE o.case_id=c.id AND o.status='REVIEWED' AND o.outcome='DIED')) AS deaths "+
    "FROM "+S+"sur_cases c WHERE c.condition_code IN("+mal+") AND c.first_observed_at>=? GROUP BY 1 ORDER BY 1 DESC",
    zone.getId(),Timestamp.from(first.atStartOfDay(zone).toInstant()));
   for(var r:rows)r.put("unit",null);
   return m("from",first.toString(),"months",n,"items",rows);
  });
 }

 /** Cases per active condition this week and last week, and whether this week reached the hospital's threshold. */
 public Map<String,Object> weeklyCounts(Actor a){
  a.require(Perm.SURVEILLANCE_READ);
  ZoneId zone=zones.readOrUtc(a.cell(),a.facility());
  LocalDate monday=LocalDate.ofInstant(db.clock.instant(),zone).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
  Instant thisWeek=monday.atStartOfDay(zone).toInstant(),lastWeek=monday.minusDays(DayOfWeek.values().length).atStartOfDay(zone).toInstant();
  return db.scoped(a,()->{
   long threshold=FacilitySettings.current(db).get("surveillance_weekly_threshold");
   var rows=db.rows("SELECT d.code AS condition_code,d.label_en,d.label_fr,"+
    "count(c.id) FILTER (WHERE c.first_observed_at>=?) AS this_week,count(c.id) FILTER (WHERE c.first_observed_at>=? AND c.first_observed_at<?) AS last_week "+
    "FROM "+S+"sur_conditions d LEFT JOIN "+S+"sur_cases c ON c.condition_code=d.code AND c.state NOT IN('discarded','retracted') "+
    "WHERE d.status='ACTIVE' GROUP BY d.code,d.label_en,d.label_fr ORDER BY d.code",Timestamp.from(thisWeek),Timestamp.from(lastWeek),Timestamp.from(thisWeek));
   for(var r:rows){long w=((Number)r.get("thisWeek")).longValue();r.put("threshold",threshold);r.put("status",w>=threshold?"ALERT":"OPEN");}
   return m("weekStart",monday.toString(),"threshold",threshold,"items",rows);
  });
 }
}
