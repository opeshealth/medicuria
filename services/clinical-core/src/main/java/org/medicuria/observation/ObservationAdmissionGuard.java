package org.medicuria.observation;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.medicuria.observation.ObservationPorts.*;

/**
 * Pre-admission check for observation commands. It never classifies, interprets or diagnoses: it only
 *  - refuses a vital sign no living person can have (PossibleVitals, the same rule as triage), whoever sends it and even after a release,
 *  - refuses unknown codes/units WHEN a terminology source is configured. When that source or the policy store cannot answer, the measurement is still admitted and marked
 *    as not interpreted: a missing answer is never read as a normal one, and never a reason to lose the measurement (decision 22),
 *  - refuses an unregistered/revoked device WHEN a device registry is configured (fail closed when unavailable),
 *  - quarantines stale / future-dated / implausible values against REVIEWED ACTIVE policies,
 *  - flags a breach of a reviewed CRITICAL policy so the gateway records an alert with the value.
 * Raw device references can be recorded as staff attestations. A DEVICE_VERIFIED claim requires a current registry check. Reference ranges are information for
 * readers and are not evaluated here.
 */
public final class ObservationAdmissionGuard {
 public enum Outcome { ADMIT, QUARANTINE, REJECT, ADMIT_AND_ESCALATE }
 public static final String UNAVAILABLE="UNAVAILABLE",NOT_EVALUATED="NOT_EVALUATED",NO_BREACH="NO_CRITICAL_LIMIT_BREACHED";
 /**
  * terminology names the reviewed M30 version that answered for an admitted capture; null when none was consulted. unavailable names the source that did not answer, or is null.
  * interpretation is what the reviewed critical limits say about an admitted capture: CRITICAL_LOW, CRITICAL_HIGH, NO_CRITICAL_LIMIT_BREACHED (which is not "normal"),
  * NOT_EVALUATED (no reviewed limit applies) or UNAVAILABLE.
  */
 public record Decision(Outcome outcome,String reasonCode,ActivePolicy policy,String direction,String terminology,String unavailable,String interpretation){
  Decision(Outcome outcome,String reasonCode,ActivePolicy policy,String direction){this(outcome,reasonCode,policy,direction,null,null,NOT_EVALUATED);}
  private static Decision admit(String terminology,String unavailable,String interpretation){return new Decision(Outcome.ADMIT,null,null,null,terminology,unavailable,unavailable==null?interpretation:UNAVAILABLE);}
  static final Decision ADMIT=new Decision(Outcome.ADMIT,null,null,null);
  static Decision reject(String r){return new Decision(Outcome.REJECT,r,null,null);}
 }
 /** Thrown to refuse the command (maps to 422); nothing is recorded. */
 public static final class Refusal extends IllegalArgumentException {
  private final String reason;
  public Refusal(String reason){super("observation refused: "+reason);this.reason=reason;}
  public String reason(){return reason;}
 }
 /** Thrown to divert a command to quarantine (maps to 409); nothing is recorded in the case aggregate. */
 public static final class Quarantined extends IllegalStateException {
  private final transient Decision decision;private final transient Map<String,String> inputs;
  public Quarantined(Decision decision,Map<String,String> inputs){super("observation quarantined: "+decision.reasonCode());this.decision=decision;this.inputs=Map.copyOf(inputs);}
  public Decision decision(){return decision;}
  public Map<String,String> inputs(){return inputs;}
 }
 /** Some readings of a set wait for a second person (maps to 409); nothing of the set is recorded, and the answer names the held ones. */
 public static final class SetHeld extends IllegalStateException {
  private final List<UUID> observations;
  public SetHeld(List<UUID> observations){super("vital signs held: "+observations.size());this.observations=List.copyOf(observations);}
  public List<UUID> observations(){return observations;}
  public String problem(){return "{\"status\":409,\"code\":\"observation_set_held\",\"observationIds\":["+
    String.join(",",observations.stream().map(id->"\""+id+"\"").toList())+"]}";}
 }
 private static final Set<String> CAPTURES=Set.of("observation.capture_numeric","observation.capture_text","observation.capture_categorical","observation.capture_correction");
 private final TerminologySource terminology;
 private final PolicySource policies;
 private final DeviceSourceRegistry devices;
 private final DeviceVerificationSource deviceRule;
 public ObservationAdmissionGuard(TerminologySource terminology,PolicySource policies,DeviceSourceRegistry devices){this(terminology,policies,devices,null);}
 /** @param deviceRule the facility setting "Device readings must be verified"; null: never held for it (setting not wired) */
 public ObservationAdmissionGuard(TerminologySource terminology,PolicySource policies,DeviceSourceRegistry devices,DeviceVerificationSource deviceRule){
  this.terminology=terminology;this.policies=policies;this.devices=devices;this.deviceRule=deviceRule;
 }
 public static final String IMPOSSIBLE_VALUE="IMPOSSIBLE_VALUE";
 public static final String DEVICE_READING_UNVERIFIED="DEVICE_READING_UNVERIFIED";
 /** Captures without a governed policy remain available. Device verification still requires a registry. */
 public static ObservationAdmissionGuard unconfigured(){return new ObservationAdmissionGuard(null,null,null);}

 private static final Set<String> DEVICE_CLAIMS=Set.of("observation.attach_source","observation.request_verification","observation.verify","observation.verify_correction");
 public boolean isCapture(String operation){return CAPTURES.contains(operation);}
 /** True for the commands that assert or rely on device provenance. */
 public boolean isDeviceClaim(String operation){return DEVICE_CLAIMS.contains(operation);}
 /** True when a configured source decides this operation, so the gateway must ask it before the patient record is locked. */
 public boolean consults(String operation){
  return CAPTURES.contains(operation)?terminology!=null||policies!=null||deviceRule!=null:devices!=null&&(operation.equals("observation.attach_device")||DEVICE_CLAIMS.contains(operation));
 }

 public Decision evaluate(UUID tenant,UUID facility,String operation,Map<String,String> in,Instant now){return evaluate(tenant,facility,operation,in,now,false);}

 /**
  * @param reviewedRelease true ONLY when re-entering a measurement that a different person released from quarantine: the staleness / future-date and
  *        plausibility holds are not applied again (that review is exactly what the release was), while terminology, device and critical-result
  *        handling still are, so a released critical value still raises its alert.
  */
 public Decision evaluate(UUID tenant,UUID facility,String operation,Map<String,String> in,Instant now,boolean reviewedRelease){return evaluate(tenant,facility,null,operation,in,now,reviewedRelease);}
 /** The same for a known patient, whose age decides which critical limits apply. */
 public Decision evaluate(UUID tenant,UUID facility,UUID patient,String operation,Map<String,String> in,Instant now,boolean reviewedRelease){
  Objects.requireNonNull(tenant);Objects.requireNonNull(facility);Objects.requireNonNull(operation);Objects.requireNonNull(in);Objects.requireNonNull(now);
  if(operation.equals("observation.attach_device"))return devices==null?Decision.ADMIT:checkDevice(tenant,facility,in.get("device"));
  if(!CAPTURES.contains(operation))return Decision.ADMIT;
  if(org.medicuria.observation.api.PossibleVitals.impossible(in.get("code"),in.get("value")))return Decision.reject(IMPOSSIBLE_VALUE);
  // A reading that names the device it came from waits for a second person when the facility says so (V1061). A released item is that review.
  String device=in.get("device");
  if(!reviewedRelease&&deviceRule!=null&&device!=null&&!device.isBlank()){
   boolean hold;
   try{hold=deviceRule.required(tenant,facility);}catch(RuntimeException e){return Decision.reject("DEVICE_SETTING_UNAVAILABLE");}
   if(hold)return new Decision(Outcome.QUARANTINE,DEVICE_READING_UNVERIFIED,null,null);
  }
  String code=in.get("code"),unit=in.get("unit"),value=in.get("value"),measured=in.get("measuredAt");
  if(code==null||unit==null||value==null||measured==null)return Decision.ADMIT; // the aggregate rejects malformed inputs itself
  String reference=null,down=null;
  if(terminology!=null){
   try{
    var content=terminology.forDecision(tenant,facility);
    if(content.code(code)!=Lookup.KNOWN)return Decision.reject("UNKNOWN_CODE");
    if(content.unitFor(code,unit)!=Lookup.KNOWN)return Decision.reject("UNKNOWN_UNIT");
    reference=content.reference(code);
   }catch(RuntimeException e){down="TERMINOLOGY_UNAVAILABLE";}
  }
  Decision admitted=Decision.admit(reference,down,NOT_EVALUATED);
  if(policies==null)return admitted;
  List<ActivePolicy> active;
  try{active=policies.active(tenant,facility,patient,code,unit);}catch(RuntimeException e){return Decision.admit(reference,down==null?"POLICY_UNAVAILABLE":down,UNAVAILABLE);}
  Instant at;
  try{at=Instant.parse(measured);}catch(RuntimeException e){return admitted;}
  for(ActivePolicy p:active){
   if(reviewedRelease||p.kind()!=PolicyKind.STALENESS)continue;
   if(at.isBefore(now.minus(Duration.ofSeconds(p.maxAgeSeconds()))))return new Decision(Outcome.QUARANTINE,"STALE_MEASUREMENT",p,null);
   if(at.isAfter(now.plus(Duration.ofSeconds(p.maxFutureSkewSeconds()))))return new Decision(Outcome.QUARANTINE,"FUTURE_DATED_MEASUREMENT",p,null);
  }
  BigDecimal n=null;
  if(operation.equals("observation.capture_numeric")||operation.equals("observation.capture_correction")){
   try{n=new BigDecimal(value.strip());}catch(NumberFormatException e){return admitted;} // aggregate refuses non-numeric
  }
  if(n==null)return admitted;
  for(ActivePolicy p:active){
   if(!reviewedRelease&&p.kind()==PolicyKind.PLAUSIBILITY&&outside(p,n)!=null)return new Decision(Outcome.QUARANTINE,"IMPLAUSIBLE_VALUE",p,null);
  }
  boolean limited=false;
  for(ActivePolicy p:active){
   if(p.kind()!=PolicyKind.CRITICAL)continue;
   limited=true;String d=outside(p,n);
   // With M30 down the reviewed local limit for this exact code and unit still applies, so a breach is still alerted.
   if(d!=null)return new Decision(Outcome.ADMIT_AND_ESCALATE,"CRITICAL_RESULT",p,d,reference,down,"CRITICAL_"+d);
  }
  return Decision.admit(reference,down,limited?NO_BREACH:NOT_EVALUATED);
 }
 /** Current proof for the device persisted on the observation. Returns the registry's reference, or null when it has none. Refuses everything that is not a positive answer. */
 public String requireVerifiedDevice(DeviceClaim claim){
  if(devices==null)throw new Refusal("DEVICE_REGISTRY_UNAVAILABLE");
  if(claim.device()==null||claim.device().isBlank())throw new Refusal("UNREGISTERED_DEVICE");
  DeviceEvidence found;
  try{found=Objects.requireNonNull(devices.evidence(claim));}catch(RuntimeException e){throw new Refusal("DEVICE_REGISTRY_UNAVAILABLE");}
  switch(found.status()){
   case REGISTERED_ACTIVE -> {return found.reference();}
   case UNMAPPED -> throw new Refusal("DEVICE_MAPPING_NOT_REVIEWED");
   case NOT_ASSOCIATED -> throw new Refusal("DEVICE_NOT_ASSOCIATED_WITH_PATIENT");
   default -> throw new Refusal("UNREGISTERED_DEVICE");
  }
 }

 private Decision checkDevice(UUID tenant,UUID facility,String device){
  if(device==null||device.isBlank())return Decision.ADMIT; // the aggregate refuses it
  try{
   return devices.status(tenant,facility,device)==DeviceStatus.REGISTERED_ACTIVE?Decision.ADMIT:Decision.reject("UNREGISTERED_DEVICE");
  }catch(RuntimeException e){return Decision.reject("DEVICE_REGISTRY_UNAVAILABLE");}
 }
 /** "LOW" / "HIGH" when the value lies outside the policy bounds, else null. */
 private static String outside(ActivePolicy p,BigDecimal v){
  if(p.lower()!=null&&v.compareTo(p.lower())<0)return "LOW";
  if(p.upper()!=null&&v.compareTo(p.upper())>0)return "HIGH";
  return null;
 }
}
