package org.medicuria.operations.api;

import java.time.ZoneId;
import java.util.Optional;
import java.util.UUID;
import java.util.function.BiFunction;
import org.medicuria.operations.FacilityZones;

/** OPS-ROOT-owned read of the hospital's time zone, so feature modules do not use the root FacilityZones class (module boundaries). */
public final class FacilityClock {
 private FacilityClock(){}
 /** The reader of the facility time zone; {@code installDefault} applies while M02 has none. Call the reader outside any database transaction. */
 public static BiFunction<UUID,UUID,Optional<ZoneId>> zones(String installDefault){
  return FacilityZones.operations(installDefault)::read;
 }
}
