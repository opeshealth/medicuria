package org.medicuria.scheduling;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import static org.medicuria.scheduling.SchedulingApplication.*;

/**
 * Booked appointments whose doctor will not be there (V573): the shift was taken back, or HR says the person is on approved leave, suspended or
 * gone. Reception gets the list and one message; nothing is cancelled or moved by itself. The list is worked out on reading, so an appointment
 * that was moved or cancelled, or whose doctor is back, leaves it.
 */
@Service
public class StaffGaps {
 static final int SHOWN=100;
 private final SchedulingStore store;private final JdbcTemplate jdbc;
 public StaffGaps(SchedulingStore store,JdbcTemplate jdbc){this.store=store;this.jdbc=jdbc;}

 private static final String T="medicuria_schedule.",
  OF_THE_SLOT="rs.cell_id=s.cell_id AND rs.facility_id=s.facility_id AND rs.resource_id=s.resource_id AND rs.starts_at<=s.starts_at AND rs.ends_at>=s.ends_at",
  MAPPED=T+"staff_resource_map m WHERE m.cell_id=s.cell_id AND m.facility_id=s.facility_id AND m.resource_id=s.resource_id AND m.active",
  // Stands for the zone in use until the hospital saves its own; missing() fills it in.
  INSTALL_ZONE="@installZone@",
  // The day of the slot at the hospital, because leave is given in whole hospital days.
  SLOT_DAY="(s.starts_at AT TIME ZONE COALESCE((SELECT z.time_zone FROM "+T+"facility_settings z WHERE z.cell_id=s.cell_id AND z.facility_id=s.facility_id),'"+INSTALL_ZONE+"'))::date",
  AWAY="EXISTS(SELECT 1 FROM "+T+"staff_absences x WHERE x.cell_id=m.cell_id AND x.facility_id=m.facility_id AND x.staff_ref=m.staff_ref AND x.ended_at IS NULL "+
   "AND x.from_day<="+SLOT_DAY+" AND (x.to_day IS NULL OR x.to_day>="+SLOT_DAY+"))";
 /**
  * Still to come and still booked, no shift covers it, and either its shift was taken back or everybody linked to the service is away that day.
  * A service nobody was ever linked to is not in the list: nobody is missing there.
  */
 private static final String MISSING=" WHERE p.cell_id=? AND p.facility_id=? AND p.status IN('REQUESTED','CONFIRMED') AND s.starts_at>clock_timestamp() "+
  "AND NOT EXISTS(SELECT 1 FROM "+T+"roster_shifts rs WHERE "+OF_THE_SLOT+" AND rs.revoked_at IS NULL) "+
  "AND (EXISTS(SELECT 1 FROM "+T+"roster_shifts rs WHERE "+OF_THE_SLOT+" AND rs.revoked_at IS NOT NULL) "+
  "OR (EXISTS(SELECT 1 FROM "+MAPPED+") AND NOT EXISTS(SELECT 1 FROM "+MAPPED+" AND NOT "+AWAY+")))";
 /** The rule above with the zone given at installation: a name from the time zone list, checked when the service starts. */
 private String missing(){return MISSING.replace(INSTALL_ZONE,store.installZone().getId());}

 /** The list for reception, earliest first, with the columns of the appointments page. Needs m02:read; the patient only with m02:read_patient. */
 public Map<String,Object> list(Actor a){
  a.require("m02:read");
  return store.scoped(a,()->{
   var rows=jdbc.queryForList("SELECT "+SchedulingStore.APPOINTMENT_PAGE_FROM+missing()+" ORDER BY s.starts_at,p.id LIMIT "+(SHOWN+1),a.cell(),a.facility());
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("items",rows.stream().limit(SHOWN).map(r->SchedulingStore.project(a,r)).toList());out.put("hasMore",rows.size()>SHOWN);
   return out;
  });
 }

 /**
  * After a pass over HR's feed: keeps the absences and writes one message for all appointments newly without their doctor. A part the feed does
  * not carry (an older HR service) changes nothing: unknown is not "nobody is away". Returns how many appointments are new.
  */
 public int after(Actor a,Map<String,Object> feed){
  a.require("m02:roster_ingest");
  return store.scoped(a,()->{
   if(feed.get("absences") instanceof List<?> leave)keep(a,"LEAVE",leave(leave));
   if(feed.get("notAllowedToWork") instanceof List<?> stopped)keep(a,"STOPPED",stopped(stopped,today(a)));
   return tell(a);
  });
 }
 private record Absence(UUID id,UUID staff,LocalDate from,LocalDate to){}
 private static List<Absence> leave(List<?> rows){
  List<Absence> out=new ArrayList<>();
  for(Object o:rows)out.add(read(()->{var m=(Map<?,?>)o;
   return new Absence(UUID.fromString((String)m.get("leave_id")),UUID.fromString((String)m.get("actor_id")),LocalDate.parse((String)m.get("from_date")),LocalDate.parse((String)m.get("to_date")));}));
  return out;
 }
 private static List<Absence> stopped(List<?> rows,LocalDate today){
  List<Absence> out=new ArrayList<>();
  for(Object o:rows)out.add(read(()->{UUID staff=UUID.fromString((String)((Map<?,?>)o).get("actor_id"));
   return new Absence(UUID.nameUUIDFromBytes(("m24-stopped|"+staff).getBytes(StandardCharsets.UTF_8)),staff,today,null);}));
  return out;
 }
 /** One unreadable row refuses the whole part: skipping it would end an absence that still stands. */
 private static Absence read(java.util.function.Supplier<Absence> row){
  try{Absence x=row.get();if(x.to()!=null&&x.to().isBefore(x.from()))throw new Denied("roster_feed_invalid");return x;}
  catch(IllegalArgumentException|ClassCastException|NullPointerException|java.time.DateTimeException e){throw new Denied("roster_feed_invalid");}
 }
 private void keep(Actor a,String kind,List<Absence> now){
  for(Absence x:now)
   // A stopped person keeps the day the stop was first seen, except after a return.
   jdbc.update("INSERT INTO "+T+"staff_absences AS x(id,cell_id,facility_id,staff_ref,kind,from_day,to_day) VALUES(?,?,?,?,?,?,?) ON CONFLICT(cell_id,facility_id,id) DO UPDATE "+
     "SET from_day=CASE WHEN x.kind='STOPPED' AND x.ended_at IS NULL THEN x.from_day ELSE EXCLUDED.from_day END,to_day=EXCLUDED.to_day,ended_at=NULL,updated_at=clock_timestamp() "+
     "WHERE x.ended_at IS NOT NULL OR x.to_day IS DISTINCT FROM EXCLUDED.to_day OR (x.kind='LEAVE' AND x.from_day<>EXCLUDED.from_day)",
    x.id(),a.cell(),a.facility(),x.staff(),kind,java.sql.Date.valueOf(x.from()),x.to()==null?null:java.sql.Date.valueOf(x.to()));
  String known="{"+String.join(",",now.stream().map(x->x.id().toString()).toList())+"}";
  jdbc.update("UPDATE "+T+"staff_absences SET ended_at=clock_timestamp(),updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND kind=? AND ended_at IS NULL AND NOT(id=ANY(?::uuid[]))",
   a.cell(),a.facility(),kind,known);
 }
 private LocalDate today(Actor a){
  return jdbc.queryForObject("SELECT (clock_timestamp() AT TIME ZONE ?)::date",LocalDate.class,store.zoneOf(a).getId());
 }
 private int tell(Actor a){
  UUID notice=UUID.randomUUID();int n=0;
  for(var r:jdbc.queryForList("SELECT p.id,p.slot_id,p.version FROM "+T+"appointments p JOIN "+T+"slots s ON s.cell_id=p.cell_id AND s.facility_id=p.facility_id AND s.id=p.slot_id"+missing()+" ORDER BY s.starts_at,p.id",a.cell(),a.facility())){
   if(jdbc.update("INSERT INTO "+T+"appointment_staff_gaps(cell_id,facility_id,appointment_id,slot_id) VALUES(?,?,?,?) ON CONFLICT DO NOTHING",a.cell(),a.facility(),r.get("id"),r.get("slot_id"))==0)continue;
   store.audit(a,notice,"appointment",(UUID)r.get("id"),"STAFF_MISSING",((Number)r.get("version")).longValue());n++;
  }
  if(n>0)jdbc.update("INSERT INTO "+T+"desk_notices(id,cell_id,facility_id,appointments) VALUES(?,?,?,?)",notice,a.cell(),a.facility(),n);
  return n;
 }
}
