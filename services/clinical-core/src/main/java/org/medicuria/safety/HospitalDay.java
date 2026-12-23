package org.medicuria.safety;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Objects;
import java.util.function.Function;
import org.medicuria.security.TrustedAccessContext;

/**
 * Which calendar day it is in the hospital, for the checks "this date is not in the future" (birth date, start of an allergy or a diagnosis). Such a check
 * against the UTC day refused today's date during the first hour after midnight in Douala. The composition root gives the hospital's zone once at start
 * (FacilityZone::of); until then the day is the UTC day, as before.
 */
public final class HospitalDay {
 private static volatile Function<TrustedAccessContext,ZoneId> zone=a->ZoneOffset.UTC;
 private HospitalDay(){}
 /** Called by the composition root with the zone of the caller's facility. */
 public static void in(Function<TrustedAccessContext,ZoneId> facilityZone){zone=Objects.requireNonNull(facilityZone);}
 public static ZoneId zone(TrustedAccessContext actor){return zone.apply(actor);}
 public static LocalDate of(TrustedAccessContext actor,Instant now){return now.atZone(zone(actor)).toLocalDate();}
}
