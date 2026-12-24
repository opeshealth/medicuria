package org.medicuria.observation;

import java.time.*;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.observation.ObservationPorts.*;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * Device provenance from M36. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 * The device reference is m36:{deviceId}. A verified claim needs an ACTIVE device of an APPROVED model, an APPROVED mapping to this exact code and unit decided by someone other than its proposer,
 * and one open patient association, verified by someone other than its creator, that names this patient and began before the measurement.
 * The association must still be open at every step (claim, request and verification). That is stricter than "open when measured": a revoked or reassigned device can never gain verified provenance later.
 * This proves the device, its mapping and its patient. It does not prove that a typed number equals what the device displayed: that stays the independent verifier's act.
 */
final class M36DeviceRegistry implements DeviceSourceRegistry {
 static final String PREFIX="MEDICURIA_M06_DEVICES_";
 static final Set<String> PERMISSIONS=Set.of("m36:read");
 private static final String API="/api/v1/operations/M36/";
 private static final int PAGE=200;
 private static final Pattern DEVICE=Pattern.compile("^m36:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$");
 private static final UUID READER=UUID.fromString("00000000-0000-4000-8000-0000000006a1");
 private static final Duration SKEW=Duration.ofSeconds(60);
 private final ServiceReader reader;private final Clock clock;
 M36DeviceRegistry(ServiceReader reader,Clock clock){this.reader=Objects.requireNonNull(reader);this.clock=Objects.requireNonNull(clock);}
 static M36DeviceRegistry configured(Map<String,String> env,UUID cell,UUID tenant,Clock clock){return new M36DeviceRegistry(new ServiceReader.Https(env,PREFIX,PERMISSIONS,cell,tenant,clock),clock);}

 @Override public DeviceStatus status(UUID tenant,UUID facility,String deviceRef){
  try{return status(actor(tenant,facility),deviceRef);}catch(RuntimeException e){throw new SourceUnavailableException("M36 device registry");}
 }
 /** Whether this device may vouch for this measurement, with the ids that prove it. An M36 failure is raised as unavailable, never as "not registered". */
 @Override public DeviceEvidence evidence(DeviceClaim c){
  try{
   var a=actor(c.tenant(),c.facility());
   var status=status(a,c.device());
   if(status!=DeviceStatus.REGISTERED_ACTIVE)return new DeviceEvidence(status,null);
   String device=id(c.device());
   var mapping=list(a,"devices/"+device+"/mappings").stream().filter(m->"APPROVED".equals(m.get("decision"))&&independent(m,"proposed_by","decided_by")
     &&c.code().equals(m.get("observation_code"))&&c.unit().equals(m.get("unit"))).findFirst();
   if(mapping.isEmpty())return new DeviceEvidence(DeviceStatus.UNMAPPED,null);
   var open=list(a,"associations?deviceId="+device+"&limit="+PAGE).stream().filter(x->device.equals(x.get("device_id"))&&"ACTIVE".equals(x.get("state"))&&x.get("ends_at")==null).toList();
   if(open.size()!=1)return new DeviceEvidence(DeviceStatus.NOT_ASSOCIATED,null);
   var link=open.getFirst();
   if(!independent(link,"created_by","verified_by")||!c.patient().toString().equals(link.get("patient_ref"))||Instant.parse((String)link.get("starts_at")).isAfter(c.measuredAt())
      ||c.measuredAt().isAfter(clock.instant().plus(SKEW)))return new DeviceEvidence(DeviceStatus.NOT_ASSOCIATED,null);
   return new DeviceEvidence(DeviceStatus.REGISTERED_ACTIVE,c.device()+" mapping:"+UUID.fromString((String)mapping.get().get("mapping_id"))+" association:"+UUID.fromString((String)link.get("association_id")));
  }catch(RuntimeException e){throw new SourceUnavailableException("M36 device registry");}
 }
 private static TrustedAccessContext actor(UUID tenant,UUID facility){return new TrustedAccessContext(tenant,facility,READER,Set.of(),Set.of());}
 private static String id(String deviceRef){var m=DEVICE.matcher(deviceRef==null?"":deviceRef);return m.matches()?m.group(1):null;}
 private static boolean independent(Map<String,Object> row,String maker,String checker){return row.get(maker)!=null&&row.get(checker)!=null&&!row.get(maker).equals(row.get(checker));}
 /** The device's own state: known, active, and of an approved model. */
 private DeviceStatus status(TrustedAccessContext a,String deviceRef){
  String device=id(deviceRef);
  if(device==null)return DeviceStatus.UNKNOWN;
  var found=reader.get(a,API+"devices/"+device);
  if(found.isEmpty())return DeviceStatus.UNKNOWN;
  var row=ContentJson.object(found.get());Object model=row.get("model_id");
  if(!device.equals(row.get("device_id"))||model==null)throw new IllegalStateException("device");
  if(!"ACTIVE".equals(row.get("state")))return DeviceStatus.REVOKED;
  // M36 lists models newest first with no single read. A model that the page does not show cannot be judged, so the answer is "unavailable", not "revoked".
  var known=list(a,"models?limit="+PAGE).stream().filter(x->model.equals(x.get("model_id"))).findFirst().orElseThrow();
  return "APPROVED".equals(known.get("decision"))?DeviceStatus.REGISTERED_ACTIVE:DeviceStatus.REVOKED;
 }
 private List<Map<String,Object>> list(TrustedAccessContext a,String path){return ContentJson.objects(reader.get(a,API+path).orElseThrow());}
}
