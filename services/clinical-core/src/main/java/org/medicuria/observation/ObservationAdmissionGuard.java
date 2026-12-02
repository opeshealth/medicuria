package org.medicuria.observation;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.medicuria.observation.ObservationPorts.*;

/**
 * Pre-admission check for observation commands. It never classifies, interprets or diagnoses: it only
 *  - refuses unknown codes/units WHEN a terminology source is configured (fail closed when that source is unavailable),
 *  - refuses an unregistered/revoked device WHEN a device registry is configured (fail closed when unavailable),
 *  - quarantines stale / future-dated / implausible values against REVIEWED ACTIVE policies,
 *  - flags a breach of a reviewed CRITICAL policy so the gateway escalates it (the value is still recorded).
 * Raw device references can be recorded as staff attestations. A DEVICE_VERIFIED claim requires a current registry check. Reference ranges are information for
 * readers and are not evaluated here.
 */
public final class ObservationAdmissionGuard {
 public enum Outcome { ADMIT, QUARANTINE, REJECT, ADMIT_AND_ESCALATE }
 public record Decision(Outcome outcome,String reasonCode,ActivePolicy policy,String direction){
  static final Decision ADMIT=new Decision(Outcome.ADMIT,null,null,null);
  static Decision reject(String r){return new Decision(Outcome.REJECT,r,null,null);}
 }
 /** Thrown inside the command transaction to refuse (maps to 422); nothing is recorded. */
 public static final class Refusal extends IllegalArgumentException {
  private final String reason;
  public Refusal(String reason){super("observation refused: "+reason);this.reason=reason;}
  public String reason(){return reason;}
 }
 /** Thrown inside the command transaction to divert a command to quarantine (maps to 409); nothing is recorded in the case aggregate. */
 public static final class Quarantined extends IllegalStateException {
  private final transient Decision decision;private final transient Map<String,String> inputs;
  public Quarantined(Decision decision,Map<String,String> inputs){super("observation quarantined: "+decision.reasonCode());this.decision=decision;this.inputs=Map.copyOf(inputs);}
  public Decision decision(){return decision;}
  public Map<String,String> inputs(){return inputs;}
 }
 private static final Set<String> CAPTURES=Set.of("observation.capture_numeric","observation.capture_text","observation.capture_categorical","observation.capture_correction");
 private final TerminologySource terminology;
 private final PolicySource policies;
 private final DeviceSourceRegistry devices;
 public ObservationAdmissionGuard(TerminologySource terminology,PolicySource policies,DeviceSourceRegistry devices){
  this.terminology=terminology;this.policies=policies;this.devices=devices;
 }
 /** Captures without a governed policy remain available. Device verification still requires a registry. */
 public static ObservationAdmissionGuard unconfigured(){return new ObservationAdmissionGuard(null,null,null);}

 public boolean isCapture(String operation){return CAPTURES.contains(operation);}

 public Decision evaluate(UUID tenant,UUID facility,String operation,Map<String,String> in,Instant now){return evaluate(tenant,facility,operation,in,now,false);}

 /**
  * @param reviewedRelease true ONLY when re-entering a measurement that a different person released from quarantine: the staleness / future-date and
  *        plausibility holds are not applied again (that review is exactly what the release was), while terminology, device and critical-result
  *        handling still are, so a released critical value is still escalated before it is recorded.
  */
 public Decision evaluate(UUID tenant,UUID facility,String operation,Map<String,String> in,Instant now,boolean reviewedRelease){
  Objects.requireNonNull(tenant);Objects.requireNonNull(facility);Objects.requireNonNull(operation);Objects.requireNonNull(in);Objects.requireNonNull(now);
  if(operation.equals("observation.attach_device"))return devices==null?Decision.ADMIT:checkDevice(tenant,facility,in.get("device"));
  if(!CAPTURES.contains(operation))return Decision.ADMIT;
  String code=in.get("code"),unit=in.get("unit"),value=in.get("value"),measured=in.get("measuredAt");
  if(code==null||unit==null||value==null||measured==null)return Decision.ADMIT; // the aggregate rejects malformed inputs itself
  if(terminology!=null){
   try{
    if(terminology.code(code)!=Lookup.KNOWN)return Decision.reject("UNKNOWN_CODE");
    if(terminology.unit(unit)!=Lookup.KNOWN)return Decision.reject("UNKNOWN_UNIT");
   }catch(RuntimeException e){return Decision.reject("TERMINOLOGY_UNAVAILABLE");}
  }
  if(policies==null)return Decision.ADMIT;
  List<ActivePolicy> active;
  try{active=policies.active(tenant,facility,code,unit);}catch(RuntimeException e){return Decision.reject("POLICY_UNAVAILABLE");}
  Instant at;
  try{at=Instant.parse(measured);}catch(RuntimeException e){return Decision.ADMIT;}
  for(ActivePolicy p:active){
   if(reviewedRelease||p.kind()!=PolicyKind.STALENESS)continue;
   if(at.isBefore(now.minus(Duration.ofSeconds(p.maxAgeSeconds()))))return new Decision(Outcome.QUARANTINE,"STALE_MEASUREMENT",p,null);
   if(at.isAfter(now.plus(Duration.ofSeconds(p.maxFutureSkewSeconds()))))return new Decision(Outcome.QUARANTINE,"FUTURE_DATED_MEASUREMENT",p,null);
  }
  BigDecimal n=null;
  if(operation.equals("observation.capture_numeric")||operation.equals("observation.capture_correction")){
   try{n=new BigDecimal(value.strip());}catch(NumberFormatException e){return Decision.ADMIT;} // aggregate refuses non-numeric
  }
  if(n==null)return Decision.ADMIT;
  for(ActivePolicy p:active){
   if(!reviewedRelease&&p.kind()==PolicyKind.PLAUSIBILITY&&outside(p,n)!=null)return new Decision(Outcome.QUARANTINE,"IMPLAUSIBLE_VALUE",p,null);
  }
  for(ActivePolicy p:active){
   if(p.kind()==PolicyKind.CRITICAL){String d=outside(p,n);if(d!=null)return new Decision(Outcome.ADMIT_AND_ESCALATE,"CRITICAL_RESULT",p,d);}
  }
  return Decision.ADMIT;
 }
 /** Called inside the scoped observation transaction with the device persisted on the observation. */
 public void requireRegisteredDevice(UUID tenant,UUID facility,String device){
  if(devices==null)throw new Refusal("DEVICE_REGISTRY_UNAVAILABLE");
  if(device==null||device.isBlank())throw new Refusal("UNREGISTERED_DEVICE");
  Decision decision=checkDevice(tenant,facility,device);
  if(decision.outcome()==Outcome.REJECT)throw new Refusal(decision.reasonCode());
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
