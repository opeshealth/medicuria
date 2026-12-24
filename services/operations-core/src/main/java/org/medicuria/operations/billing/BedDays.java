package org.medicuria.operations.billing;

import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;

/**
 * Bed-day rule of the inpatient folio (pure, unit-tested). A patient is charged one bed day for each hospital day whose census time (the facility's
 * local census hour, a governed M19 setting) falls inside one of their bed stays: admitted at or before the census and not yet released. A stay
 * recorded as assigned in error is never charged. A patient is charged at most once per day, whatever the number of stays or transfers, and the
 * ward of the stay that covers the census names the service (so each ward can carry its own tariff). When the hospital keeps the minimum day, an
 * admission whose stays have all ended without covering any census (a day case) is charged one day on its admission date.
 * The day reference is derived from the patient and the date only, so running the census again, by schedule or on demand, never charges twice.
 */
public final class BedDays {
 private BedDays(){}
 public record Stay(UUID stayRef,UUID patient,UUID encounter,String wardCode,String wardName,Instant admittedAt,Instant releasedAt,String releaseReason){
  boolean inError(){return "ASSIGNED_IN_ERROR".equals(releaseReason);}
  boolean covers(Instant census){return !admittedAt.isAfter(census)&&(releasedAt==null||releasedAt.isAfter(census));}
 }
 public record Day(UUID ref,UUID patient,UUID encounter,String wardCode,String wardName,LocalDate date,Instant at){}

 /** The census instant of a local date. */
 static Instant census(LocalDate date,ZoneId zone,int hour){return date.atTime(hour,0).atZone(zone).toInstant();}
 /** Stable reference of the bed day of a patient on a date: once per patient per day. */
 static UUID ref(UUID patient,LocalDate date){return UUID.nameUUIDFromBytes(("m19-bed-day|"+patient+"|"+date).getBytes(StandardCharsets.UTF_8));}
 /** The reference of the same day charged again, after its first charge was taken back because the bed was given in error. */
 static UUID again(UUID ref){return UUID.nameUUIDFromBytes(("m19-bed-day-again|"+ref).getBytes(StandardCharsets.UTF_8));}

 /**
  * The bed days due up to {@code now} for these stays, none before {@code floor} (nothing before the start of automatic capture is billed).
  * {@code stays} must hold every stay of each admission (encounter) listed, so the minimum day is decided on the whole admission.
  */
 public static List<Day> plan(List<Stay> stays,ZoneId zone,int censusHour,boolean minimumOne,Instant floor,Instant now){
  if(censusHour<0||censusHour>23)throw new IllegalArgumentException("census_hour");
  Map<String,Day> due=new TreeMap<>();
  Map<String,Stay> coverer=new HashMap<>();
  Set<String> coveredAdmissions=new HashSet<>();
  for(Stay s:stays){
   if(s.inError())continue;
   Instant end=s.releasedAt()==null||s.releasedAt().isAfter(now)?now:s.releasedAt();
   LocalDate first=s.admittedAt().atZone(zone).toLocalDate().minusDays(1),last=end.atZone(zone).toLocalDate();
   for(LocalDate d=first;!d.isAfter(last);d=d.plusDays(1)){
    Instant c=census(d,zone,censusHour);
    if(!s.covers(c)||c.isAfter(now))continue;
    coveredAdmissions.add(s.patient()+"|"+s.encounter());
    if(c.isBefore(floor))continue;
    String key=s.patient()+"|"+d;
    Stay held=coverer.get(key);
    // On a transfer day the stay the patient was in at the census wins; with two covering stays, the later admission.
    if(held!=null&&!s.admittedAt().isAfter(held.admittedAt()))continue;
    coverer.put(key,s);
    due.put(key,new Day(ref(s.patient(),d),s.patient(),s.encounter(),s.wardCode(),s.wardName(),d,c));
   }
  }
  if(minimumOne){
   Map<String,List<Stay>> admissions=new LinkedHashMap<>();
   for(Stay s:stays)if(!s.inError())admissions.computeIfAbsent(s.patient()+"|"+s.encounter(),k->new ArrayList<>()).add(s);
   for(var e:admissions.entrySet()){
    if(coveredAdmissions.contains(e.getKey()))continue;
    List<Stay> list=e.getValue();
    if(list.stream().anyMatch(s->s.releasedAt()==null||s.releasedAt().isAfter(now)))continue;   // still in a bed: decided at discharge
    Stay firstStay=list.stream().min(Comparator.comparing(Stay::admittedAt)).orElseThrow();
    if(firstStay.admittedAt().isBefore(floor))continue;
    LocalDate d=firstStay.admittedAt().atZone(zone).toLocalDate();
    due.putIfAbsent(firstStay.patient()+"|"+d,new Day(ref(firstStay.patient(),d),firstStay.patient(),firstStay.encounter(),firstStay.wardCode(),firstStay.wardName(),d,firstStay.admittedAt()));
   }
  }
  return List.copyOf(due.values());
 }
}
