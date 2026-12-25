package org.medicuria.longitudinal;

import java.time.Instant;
import java.util.*;
import java.util.function.Consumer;
import org.medicuria.observation.ObservationAdmissionGuard;
import static org.medicuria.longitudinal.ClinicalCaseCore.*;
import static org.medicuria.longitudinal.ClinicalActionInput.*;

/** M06 measurement evidence; no automatic priority, diagnostic or dose decisions. */
public final class ObservationActions {
 private ObservationActions(){}
 public static final List<String> OPERATIONS=List.of(
  "observation.capture_numeric", "observation.capture_text", "observation.capture_categorical",
  "observation.attach_device", "observation.record_context", "observation.attach_source",
  "observation.add_metadata", "observation.remove_metadata", "observation.request_verification",
  "observation.verify", "observation.reject", "observation.request_recheck",
  "observation.capture_correction", "observation.verify_correction", "observation.invalidate",
  "observation.create_set", "observation.join_set", "observation.complete_set",
  "observation.timeline", "observation.correction_lineage"
 );
 /** Every observation action, the whole set of vital signs included. */
 static boolean isOperation(String action){return OPERATIONS.contains(action)||VitalSignsSet.OPERATION.equals(action);}
 public static Result run(ClinicalCaseCore core,Scope scope,Actor actor,Command cmd,
                         String action,Map<String,String> args){
  return run(core,scope,actor,cmd,action,args,in->{});
 }
 /** @param admission runs inside the command transaction after input validation and before any mutation (never on an idempotent replay); it may refuse by throwing. */
 public static Result run(ClinicalCaseCore core,Scope scope,Actor actor,Command cmd,
                         String action,Map<String,String> args,Consumer<Map<String,String>> admission){
  return run(core,scope,actor,cmd,action,args,SourceProof.NONE,admission);
 }
 /** Proof obtained from the governed sources before the patient record was locked. */
 interface SourceProof {
  /** Refuses unless the stored device was proven for this observation. Returns the registry reference, or null when it has none. */
  String device(Observation observation);
  /** References kept with a newly captured observation, under reserved "system:" keys. */
  default Map<String,String> captured(){return Map.of();}
  /** The same for one measurement of a set. */
  default Map<String,String> captured(UUID observation){return captured();}
  /** Runs in the writing transaction of a new command: what must commit with the measurement or not at all. */
  default void commitWith(java.sql.Connection transaction){}
  SourceProof NONE=o->{throw new ObservationAdmissionGuard.Refusal("DEVICE_REGISTRY_UNAVAILABLE");};
 }
 static Result run(ClinicalCaseCore core,Scope scope,Actor actor,Command cmd,String action,
                   Map<String,String> args,SourceProof proof,Consumer<Map<String,String>> admission){
  return run(core,scope,actor,cmd,action,args,proof,admission,false);
 }
 /** @param alone the hospital needs no second person here (rule observation.verification_second_person is off): the author may verify or reject
  *  their own measurement. It still needs the right observation.verify, and the measurement keeps a mark that its author verified it. */
 static Result run(ClinicalCaseCore core,Scope scope,Actor actor,Command cmd,String action,
                   Map<String,String> args,SourceProof proof,Consumer<Map<String,String>> admission,boolean alone){
  if(!isOperation(action)||action.equals("observation.timeline")||action.equals("observation.correction_lineage"))
   throw new IllegalArgumentException("write operation unavailable");
  // A capture may name the device the reading came from (optional; a staff-entered reference, as attach_device; not a registry claim).
  String device=null;
  if(CAPTURE_WITH_DEVICE.contains(action)&&args!=null&&args.containsKey("device")){
   var rest=new java.util.HashMap<>(args);device=rest.remove("device");args=rest;
  }
  Map<String,String> in=switch(action) {
            case "observation.capture_numeric" -> validateExact(args,"observationId","code","unit","value","measuredAt");
            case "observation.capture_text" -> validateExact(args,"observationId","code","unit","value","measuredAt");
            case "observation.capture_categorical" -> validateExact(args,"observationId","code","unit","value","measuredAt");
            case "observation.attach_device" -> validateExact(args,"observationId","device");
            case "observation.record_context" -> validateExact(args,"observationId","context");
            case "observation.attach_source" -> validateExact(args,"observationId","source");
            case "observation.add_metadata" -> validateExact(args,"observationId","key","metadata");
            case "observation.remove_metadata" -> validateExact(args,"observationId","key");
            case "observation.request_verification" -> validateExact(args,"observationId");
            case "observation.verify" -> validateExact(args,"observationId");
            case "observation.reject" -> validateExact(args,"observationId","reason");
            case "observation.request_recheck" -> validateExact(args,"observationId","reason");
            case "observation.capture_correction" -> validateExact(args,"observationId","priorId","code","unit","value","measuredAt");
            case "observation.verify_correction" -> validateExact(args,"observationId");
            case "observation.invalidate" -> validateExact(args,"observationId","reason");
            case "observation.create_set" -> validateExact(args,"setId");
            case "observation.join_set" -> validateExact(args,"setId","observationId");
            case "observation.complete_set" -> validateExact(args,"setId");
            case "observation.capture_vitals" -> validateExact(args,"measuredAt","source","readings");
            default -> throw new IllegalArgumentException("unknown action");
        };
  if(device!=null){var all=new java.util.LinkedHashMap<>(in);all.put("device",device);in=validateExact(all,"observationId","code","unit","value","measuredAt","device");}
  final Map<String,String> input=in;
  return core.execute(scope,actor,cmd,"observation.write",action,canonical(input),s->{admission.accept(input);apply(s,actor,cmd,action,input,proof,alone);},tx->proof.commitWith(tx.connection()));
 }
 private static final Set<String> CAPTURE_WITH_DEVICE=Set.of("observation.capture_numeric","observation.capture_text","observation.capture_categorical");
 public static final Set<String> SOURCE_TYPES=Set.of("DEVICE_VERIFIED","MANUAL_ENTRY","PATIENT_REPORTED");
 /** The typed source of a recorded source string, or UNTYPED for legacy free text. */
 public static String sourceTypeOf(String source){
  if(source==null)return "UNTYPED";
  int colon=source.indexOf(':');String head=colon<0?source:source.substring(0,colon);
  return SOURCE_TYPES.contains(head)?head:"UNTYPED";
 }
 private static boolean hasDevice(Observation o){return o.device!=null&&!o.device.isEmpty();}
 /** What the reviewed critical limits said when the value was captured. An observation without a stored answer was never evaluated; nothing is inferred for it. */
 public static String interpretation(Observation o){
  String v=o.metadata.get("system:interpretation");
  if(v!=null)return v.startsWith(ObservationAdmissionGuard.UNAVAILABLE)?ObservationAdmissionGuard.UNAVAILABLE:v.split(":",2)[0];
  String alert=o.metadata.get("system:critical-alert"); // recorded before interpretations were stored
  return alert==null?ObservationAdmissionGuard.NOT_EVALUATED:alert.contains(" LOW ")?"CRITICAL_LOW":"CRITICAL_HIGH";
 }
 public static String sourceType(Observation o){return sourceTypeOf(o.metadata.get("evidence-source"));}
 private static Observation mutable(State s,UUID id){var o=observation(s,id);
  require(o.status==Observation.Status.CAPTURED);return o;}
 /** Adds one measurement. A correction must be of the same kind as the value it replaces; the old value stays and is marked as corrected. */
 private static void capture(State s,Actor a,UUID id,Map<String,String> in,String kind,UUID prior,SourceProof proof){
  require(takesMeasurements(s,instant(in,"measuredAt"))&&!s.observations.containsKey(id));
  String value=required(in,"value",256);
  if(kind.equals("numeric")){
   try{double v=Double.parseDouble(value);if(!Double.isFinite(v))throw new NumberFormatException();}
   catch(NumberFormatException e){throw new IllegalArgumentException("invalid numeric measurement");}
  }
  var o=new Observation(id,a.id(),prior,required(in,"code",128),required(in,"unit",64),value,kind,instant(in,"measuredAt"));
  if(prior!=null){var previous=observation(s,prior);require(previous.status==Observation.Status.VERIFIED||
      previous.status==Observation.Status.REJECTED||previous.status==Observation.Status.INVALIDATED);
      require(previous.code.equals(o.code));previous.status=Observation.Status.CORRECTED;}
  if(in.containsKey("device"))o.device=required(in,"device",128);
  o.metadata.putAll(proof.captured(id));
  s.observations.put(id,o);
 }
 /** Every reading of the set with its source, its context and the request for verification, or none: a refused reading throws, and nothing is stored. */
 private static void captureVitals(State s,Actor a,Map<String,String> in,SourceProof proof){
  String source=required(in,"source",128);
  // A device claim needs a proof for each device and stays with the single reading.
  if(sourceTypeOf(source).equals("DEVICE_VERIFIED"))throw new IllegalArgumentException("a set is entered by hand");
  for(var reading:VitalSignsSet.decode(in.get("readings"))){
   capture(s,a,reading.id(),reading.capture(in.get("measuredAt")),reading.kind(),null,proof);
   var o=observation(s,reading.id());
   o.metadata.put("evidence-source",source);
   if(!reading.context().isEmpty())o.context=text(reading.context(),256);
   o.status=Observation.Status.PENDING;
  }
 }
 /** The proof of every step is kept: who claimed, requested and verified can rest on different device states. */
 private static void verifyDeviceSource(Observation o,String op,SourceProof proof){
  if(sourceType(o).equals("DEVICE_VERIFIED")){
   String reference=proof.device(o);
   if(reference!=null)o.metadata.put("system:device-"+op.substring("observation.".length()),reference);
  }
 }
 /** The stamp of the rule on a measurement decided by its own author; without the exemption the author is refused. */
 private static void decidedBy(Observation o,Actor a,boolean alone){
  if(!o.author.equals(a.id()))return;
  require(alone);o.metadata.put("system:second-person","NOT_REQUIRED");
 }
 /** The rules of a measurement. Only its author completes it; it counts as verified only after the verification step, and the source of a value is set once. */
 private static void apply(State s,Actor a,Command c,String op,Map<String,String> in,SourceProof proof,boolean alone){
  if(op.equals(VitalSignsSet.OPERATION)){captureVitals(s,a,in,proof);return;}
  UUID id=op.equals("observation.create_set")||op.equals("observation.complete_set") ? null:requiredId(in,"observationId");
  switch(op){
   case "observation.capture_numeric" -> capture(s,a,id,in,"numeric",null,proof);
   case "observation.capture_text" -> capture(s,a,id,in,"text",null,proof);
   case "observation.capture_categorical" -> capture(s,a,id,in,"categorical",null,proof);
   case "observation.attach_device" -> {var o=mutable(s,id);require(o.author.equals(a.id()));
      // provenance consistency: a manually entered or patient-reported value cannot also claim a device
      String kind=sourceType(o);forbid(kind.equals("MANUAL_ENTRY")||kind.equals("PATIENT_REPORTED"));
      String device=required(in,"device",128);
      if(kind.equals("DEVICE_VERIFIED"))require(device.equals(o.device));
      o.device=device;}
   case "observation.record_context" -> {var o=mutable(s,id);require(o.author.equals(a.id()));
      o.context=required(in,"context",256);}
   case "observation.attach_source" -> {var o=mutable(s,id);require(o.author.equals(a.id()));
      require(!o.metadata.containsKey("evidence-source")); // provenance is set once
      String source=required(in,"source",128);
      // typed source: DEVICE_VERIFIED, MANUAL_ENTRY or PATIENT_REPORTED (optionally ":detail"); other text stays an untyped legacy source
      String kind=sourceTypeOf(source);
      if(kind.equals("DEVICE_VERIFIED"))require(hasDevice(o));
      if(kind.equals("MANUAL_ENTRY")||kind.equals("PATIENT_REPORTED"))require(!hasDevice(o));
      o.metadata.put("evidence-source",source);verifyDeviceSource(o,op,proof);}
   case "observation.add_metadata" -> {var o=mutable(s,id);require(o.author.equals(a.id()));
      String key=required(in,"key",64);forbid(key.equals("evidence-source")||key.startsWith("system:"));
      require(!o.metadata.containsKey(key));o.metadata.put(key,required(in,"metadata",512));}
   case "observation.remove_metadata" -> {var o=mutable(s,id);require(o.author.equals(a.id()));
      String key=required(in,"key",64);forbid(key.equals("evidence-source")||key.startsWith("system:"));require(o.metadata.remove(key)!=null);}
   case "observation.request_verification" -> {var o=mutable(s,id);require(o.author.equals(a.id()));
      verifyDeviceSource(o,op,proof);
      o.status=Observation.Status.PENDING;}
   case "observation.verify" -> {var o=observation(s,id);require(o.status==Observation.Status.PENDING);decidedBy(o,a,alone);
      a.require("observation.verify");verifyDeviceSource(o,op,proof);
      o.verifier=a.id();o.status=Observation.Status.VERIFIED;}
   case "observation.reject" -> {var o=observation(s,id);require(o.status==Observation.Status.PENDING);decidedBy(o,a,alone);
      a.require("observation.verify");o.verifier=a.id();o.verificationReason=required(in,"reason",512);
      o.status=Observation.Status.REJECTED;}
   case "observation.request_recheck" -> {var o=observation(s,id);
      require(o.status==Observation.Status.VERIFIED||o.status==Observation.Status.REJECTED);
      o.metadata.put("system:recheck-requested",required(in,"reason",512));}
   case "observation.capture_correction" -> {var prior=requiredId(in,"priorId");require(!id.equals(prior));
      capture(s,a,id,in,"numeric",prior,proof);}
   case "observation.verify_correction" -> {var o=observation(s,id);require(o.replaces!=null&&o.status==Observation.Status.PENDING);decidedBy(o,a,alone);
      a.require("observation.verify");verifyDeviceSource(o,op,proof);
      o.status=Observation.Status.VERIFIED;o.verifier=a.id();}
   case "observation.invalidate" -> {var o=observation(s,id);
      require(o.status==Observation.Status.CAPTURED||o.status==Observation.Status.REJECTED||o.status==Observation.Status.VERIFIED);
      a.require("observation.invalidate");o.status=Observation.Status.INVALIDATED;
      o.invalidationReason=required(in,"reason",512);}
   case "observation.create_set" -> {UUID set=requiredId(in,"setId");require(takesMeasurements(s,null)&&!s.observationSets.containsKey(set));
      s.observationSets.put(set,new ArrayList<>());}
   case "observation.join_set" -> {UUID set=requiredId(in,"setId");
      var group=s.observationSets.get(set);require(group!=null&&!s.verifiedSets.contains(set));
      var o=observation(s,id);require(o.setId==null);o.setId=set;group.add(id);}
   case "observation.complete_set" -> {UUID set=requiredId(in,"setId");var group=s.observationSets.get(set);
      require(group!=null&&!group.isEmpty()&&!s.verifiedSets.contains(set));
      require(group.stream().allMatch(x->observation(s,x).status==Observation.Status.VERIFIED));
      s.verifiedSets.add(set);}
   default -> throw new IllegalArgumentException("unknown observation operation");
  }
 }
 /** Authorized in-memory read-model projections; caller must enforce backend row scope when loading case. */
 public static List<Observation> timeline(State source,Scope scope,Actor actor,String code,int limit){
  actor.require("observation.read");if(!scope.equals(source.scope))throw new SecurityException("clinical resource unavailable");
  if(limit<1||limit>500)throw new IllegalArgumentException("page limit");String sought=text(code,128);
  return source.observations.values().stream().filter(o->o.code.equals(sought))
    .sorted(Comparator.comparing((Observation o)->o.measuredAt).thenComparing(o->o.id))
    .limit(limit).map(Observation::new).toList();
 }
 public record TimelinePage(List<Observation> rows,UUID next){}
 /** Cursor-paged timeline: ordered by (measuredAt,id); afterId is the last row of the previous page and must exist for this code. */
 public static TimelinePage timelinePage(State source,Scope scope,Actor actor,String code,UUID afterId,int limit){
  actor.require("observation.read");if(!scope.equals(source.scope))throw new SecurityException("clinical resource unavailable");
  if(limit<1||limit>500)throw new IllegalArgumentException("page limit");String sought=text(code,128);
  List<Observation> ordered=source.observations.values().stream().filter(o->o.code.equals(sought))
    .sorted(Comparator.comparing((Observation o)->o.measuredAt).thenComparing(o->o.id)).toList();
  int start=0;
  if(afterId!=null){
   int at=-1;for(int i=0;i<ordered.size();i++)if(ordered.get(i).id.equals(afterId)){at=i;break;}
   if(at<0)throw new IllegalArgumentException("unknown cursor");
   start=at+1;
  }
  int end=(int)Math.min((long)ordered.size(),(long)start+limit);
  var shown=ordered.subList(start,end).stream().map(Observation::new).toList();
  return new TimelinePage(shown,end<ordered.size()?shown.get(shown.size()-1).id:null);
 }
 /** A value with every value it replaced and every value that replaced it, oldest first. Needs observation.read. */
 public static List<Observation> correctionLineage(State source,Scope scope,Actor actor,UUID selected){
  actor.require("observation.read");if(!scope.equals(source.scope))throw new SecurityException("clinical resource unavailable");
  var root=observation(source,selected);Set<UUID> ids=new LinkedHashSet<>();
  // A correction selected directly must reveal its verified predecessor, not only descendants.
  for(Observation cur=root;cur!=null;cur=cur.replaces==null?null:observation(source,cur.replaces)){
   if(!ids.add(cur.id)||ids.size()>100)throw new SecurityException("invalid observation correction lineage");
  }
  boolean changed;do {changed=false;for(var o:source.observations.values()){
      if(o.replaces!=null&&ids.contains(o.replaces)&&ids.add(o.id)){changed=true;
       if(ids.size()>100)throw new SecurityException("observation correction lineage exceeds bound");}
   }}while(changed);
  return ids.stream().map(id->new Observation(observation(source,id)))
   .sorted(Comparator.comparing((Observation o)->o.measuredAt).thenComparing(o->o.id)).toList();
 }
}
