package org.medicuria.scheduling;
import java.time.*;
import java.util.List;
/**
 * Resolves wall-clock appointments only with an explicit, valid zone offset.
 * Reference code: nothing in the running service calls it. Appointments are served by the scheduling service (M02).
 */
public final class AppointmentLocalTimeResolver {
 private AppointmentLocalTimeResolver() {}
 /** The instant of a wall-clock time. The offset must be given: when clocks change, one local time can mean two instants or none. */
 public static Instant resolve(LocalDateTime local, ZoneId zone, ZoneOffset selectedOffset) {
  if(local==null || zone==null || selectedOffset==null) throw new IllegalArgumentException("missing local time context");
  List<ZoneOffset> offsets=zone.getRules().getValidOffsets(local);
  if(!offsets.contains(selectedOffset)) throw new IllegalArgumentException("nonexistent or mismatched local time offset");
  return local.toInstant(selectedOffset);
 }
}
