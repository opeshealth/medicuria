package org.medicuria.facility;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;
import java.util.regex.Pattern;
import org.medicuria.safety.ServiceReader;
import org.medicuria.security.TrustedAccessContext;

/**
 * The hospital's time zone: the one place clinical-core learns which calendar day an instant falls on (the day of a queue number, an age on
 * today's date). Timestamps on the API stay UTC instants; this zone only decides which day it is.
 *
 * The hospital sets its zone in the administration panel: facility setting m02.facilityTimeZone, kept by M02 (scheduling, screen M02-S05). When
 * the connection to M02 is configured ({@value #CONNECTION} + ORIGIN, ISSUER, AUDIENCE, SERVICE_ACTOR_ID and TOKEN_DIR, or TOKEN_ENDPOINT,
 * CLIENT_ID and CLIENT_SECRET_FILE; the service identity holds only m02:read) the value is read for the caller's facility and kept for a minute,
 * so a change needs no restart. A value already read stays in use while M02 cannot be reached.
 *
 * Until the hospital has set one, and without the connection, the deployment's zone applies: {@value #SETTING}, an id of the IANA time-zone
 * database. Any other text refuses start-up. With neither, days are counted in UTC and a start-up warning says so. No zone is written in code.
 */
public final class FacilityZone {
 /** The deployment's zone, and the name it had when only queue numbers used it. */
 public static final String SETTING="MEDICURIA_FACILITY_TIME_ZONE",FORMER_SETTING="MEDICURIA_M03_SERVICE_DAY_ZONE";
 /** Prefix of the connection to M02, where the hospital's own setting is kept. */
 public static final String CONNECTION="MEDICURIA_FACILITY_ZONE_SCHEDULING_";
 public static final Set<String> PERMISSIONS=Set.of("m02:read");
 static final String SETTINGS_PATH="/api/v1/scheduling/facility/settings";
 private static final List<String> CONNECTION_KEYS=List.of("ORIGIN","ISSUER","AUDIENCE","SERVICE_ACTOR_ID","TOKEN_DIR","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET_FILE");
 private static final Duration KEEP=Duration.ofSeconds(60),RETRY=Duration.ofSeconds(10);
 private static final Pattern PRINTABLE=Pattern.compile("[A-Za-z0-9_+:/-]{1,64}");

 /** The hospital's own setting for the caller's facility: empty while the hospital has not set one. It throws when the setting cannot be read. */
 @FunctionalInterface public interface Hospital { Optional<ZoneId> read(TrustedAccessContext actor); }

 private record Scope(UUID tenant,UUID facility){}
 private record Held(ZoneId zone,Instant next){}
 private final ZoneId deployment;private final Hospital hospital;private final Clock clock;
 private final Map<Scope,Held> held=new ConcurrentHashMap<>();
 private FacilityZone(ZoneId deployment,Hospital hospital,Clock clock){this.deployment=Objects.requireNonNull(deployment);this.hospital=hospital;this.clock=Objects.requireNonNull(clock);}

 /** One zone for every facility: a deployment without the M02 connection, and tests. */
 public static FacilityZone fixed(ZoneId zone){return new FacilityZone(zone,null,Clock.systemUTC());}
 /** The hospital's setting when it has one, else the deployment's zone. */
 public static FacilityZone of(ZoneId deployment,Hospital hospital,Clock clock){return new FacilityZone(deployment,Objects.requireNonNull(hospital),clock);}

 /**
  * From the environment. An unknown zone id, or a connection to M02 that is only partly set, refuses start-up with the name of the setting.
  * {@code cell} and {@code tenant} bind the service token that reads M02; a deployment that names neither cannot use the connection.
  */
 public static FacilityZone configured(Function<String,String> env,UUID cell,UUID tenant,Clock clock,List<String> warnings){
  ZoneId deployment=deployment(env,warnings);
  Map<String,String> connection=new HashMap<>();
  for(String key:CONNECTION_KEYS){String value=text(env.apply(CONNECTION+key));if(value!=null)connection.put(CONNECTION+key,value);}
  if(connection.isEmpty()){
   warnings.add(CONNECTION+"* is not set: the time zone the hospital sets in its own settings is not read by this service; "+SETTING+" applies.");
   return new FacilityZone(deployment,null,clock);
  }
  if(cell==null||tenant==null)throw new IllegalArgumentException(CONNECTION+"* needs the cell and the tenant of this deployment");
  try{return of(deployment,scheduling(new ServiceReader.Https(connection,CONNECTION,PERMISSIONS,cell,tenant,clock)),clock);}
  catch(RuntimeException invalid){throw new IllegalArgumentException(CONNECTION+"* is incomplete or invalid ("+invalid.getMessage()+"): set every value of the connection, or none");}
 }

 /** The deployment's zone: {@value #SETTING}, else the former name (reported), else UTC with a warning. An id outside the time-zone database is refused. */
 public static ZoneId deployment(Function<String,String> env,List<String> warnings){
  String id=text(env.apply(SETTING));
  if(id!=null)return zone(SETTING,id);
  id=text(env.apply(FORMER_SETTING));
  if(id!=null){
   warnings.add(FORMER_SETTING+" is the former name of "+SETTING+": set "+SETTING+" instead.");
   return zone(FORMER_SETTING,id);
  }
  warnings.add(SETTING+" is not set: until the hospital sets its time zone, days (queue numbers, ages) are counted in UTC.");
  return ZoneId.of("UTC");
 }
 private static String text(String value){return value==null||value.isBlank()?null:value.strip();}
 /** Only a region of the IANA time-zone database, or UTC: an offset such as +01:00 carries no rules and is refused. */
 private static ZoneId zone(String setting,String id){
  if(!known(id))throw new IllegalArgumentException(setting+" must be an IANA time zone id (Area/City, as in the time-zone database)"
   +(PRINTABLE.matcher(id).matches()?"; '"+id+"' is not one":""));
  return ZoneId.of(id);
 }
 private static boolean known(String id){return id.length()<=64&&ZoneId.getAvailableZoneIds().contains(id);}

 /** The hospital's setting as M02 answers it: {configured,timeZone,version}. Any other answer is unreadable, never "not set". */
 public static Hospital scheduling(ServiceReader m02){
  Objects.requireNonNull(m02);
  return actor->{
   if(!(m02.get(actor,SETTINGS_PATH).orElse(null) instanceof Map<?,?> answer)||!(answer.get("configured") instanceof Boolean configured))throw new IllegalStateException("facility settings answer");
   if(!configured)return Optional.empty();
   if(!(answer.get("timeZone") instanceof String id)||!known(id))throw new IllegalStateException("facility time zone answer");
   return Optional.of(ZoneId.of(id));
  };
 }

 /** The zone of the caller's facility now. */
 public ZoneId of(TrustedAccessContext actor){
  if(hospital==null)return deployment;
  Objects.requireNonNull(actor);
  Scope scope=new Scope(actor.tenantId(),actor.facilityId());
  Instant now=clock.instant();
  Held h=held.get(scope);
  if(h==null||!now.isBefore(h.next())){
   try{h=new Held(hospital.read(actor).orElse(null),now.plus(KEEP));}
   catch(RuntimeException unreadable){h=new Held(h==null?null:h.zone(),now.plus(RETRY));}
   held.put(scope,h);
  }
  return h.zone()!=null?h.zone():deployment;
 }
 /** The calendar day of the caller's facility at this instant. */
 public LocalDate today(TrustedAccessContext actor,Instant now){return now.atZone(of(actor)).toLocalDate();}
}
