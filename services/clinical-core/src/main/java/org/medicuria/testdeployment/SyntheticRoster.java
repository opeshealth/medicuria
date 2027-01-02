package org.medicuria.testdeployment;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.http.BearerAdmission;
import org.medicuria.longitudinal.LongitudinalHttpHandler;
import org.medicuria.security.*;

/**
 * TEST-ONLY roster of SYNTHETIC staff, loaded once from a file the operator controls. It is simultaneously the privilege source, the session
 * revocation fence and (through {@link #evidence}) the synthetic consent/purpose evidence: a patient listed for a staff member is a patient whose
 * synthetic consent the roster asserts. Nothing here is real consent. The file is a closed {@code key=value} format (no JSON library, duplicates
 * and unknown keys refused, no wildcard capability):
 * <pre>
 * schema=medicuria.synthetic-roster.v1
 * synthetic=true
 * grant.1.actor=&lt;uuid&gt;   grant.1.tenant=&lt;uuid&gt;   grant.1.facility=&lt;uuid&gt;
 * grant.1.capabilities=encounter.write,bed:read     grant.1.patients=&lt;uuid&gt;,&lt;uuid&gt;
 * grant.1.facilityActive=true   grant.1.shiftActive=true   grant.1.revoked=false
 * </pre>
 * Optional {@code patientScope=facility-registered}: a grant that lists at least one patient also covers every patient registered at its
 * facility, read from the registry at each request, so a patient registered after start can be cared for. A grant that lists no patient stays
 * without clinical scope. The default, {@code listed}, keeps the file as the only source.
 * <p>A person who is not in the file may be a staff member an administrator added on screen: with {@link #withStaff} their rights come from
 * their approved, running jobs in the identity database, read at each request. The file always wins: a person it lists, revoked or not, is
 * never looked up elsewhere.
 * <p>The hospital mode uses another file, {@link #parseServices}: service identities only, each with its {@code service} name.
 */
public final class SyntheticRoster implements TrustedSessionAdmission.FencedPrivilegeSource,org.medicuria.registration.PatientRegistryHttpHandler.Posture {
 private record Key(UUID actor,UUID tenant,UUID facility){}
 private record Grant(Set<String> capabilities,Set<UUID> patients,boolean facilityActive,boolean shiftActive,boolean revoked){}
 private static final Pattern CAP=Pattern.compile("^[a-z][a-z0-9._:-]{1,63}$");
 private static final Pattern UUID_RE=Pattern.compile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$");
 private static final Pattern SERVICE_KEY=Pattern.compile("^grant\\.([0-9]{1,3})\\.(service|actor|tenant|facility|capabilities|patients|facilityActive|shiftActive|revoked)$");
 private static final Pattern SERVICE_NAME=Pattern.compile("^(?=.{3,80}$)[a-z0-9]+(?:[.-][a-z0-9]+)+$");
 private static final Pattern KEY=Pattern.compile("^grant\\.([0-9]{1,3})\\.(actor|tenant|facility|capabilities|patients|facilityActive|shiftActive|revoked)$");
 /** Patients registered at a facility. A failure is thrown: the request then answers 503. */
 @FunctionalInterface public interface PatientDirectory { Set<UUID> registered(UUID tenant,UUID facility,UUID actor); }
 private final Map<Key,Grant> grants;private final boolean facilityScope;private final PatientDirectory directory;
 /** The clinical rights of a staff member who is not in the file; empty when there are none now. A failed read is thrown. */
 @FunctionalInterface public interface StaffRights {
  Optional<Held> of(UUID actor,UUID tenant,UUID facility);
  /** The patients an emergency access in force opens for this person; none when it cannot be read. */
  default Set<UUID> emergency(UUID actor,UUID tenant,UUID facility){return Set.of();}
 }
 /** patientScope: the job works with the patients registered at the facility. */
 public record Held(Set<String> capabilities,boolean patientScope){}
 private final StaffRights staff;
 private SyntheticRoster(Map<Key,Grant> grants,boolean facilityScope,PatientDirectory directory,StaffRights staff){this.grants=Map.copyOf(grants);this.facilityScope=facilityScope;this.directory=directory;this.staff=staff;}
 /** Adds the staff members of the identity database (SyntheticStaffRights) to the file. */
 public SyntheticRoster withStaff(StaffRights s){return new SyntheticRoster(grants,facilityScope,directory,Objects.requireNonNull(s));}
 /** The patients of the person's scope and those of an emergency access in force. */
 private Set<UUID> withEmergency(Key k,Set<UUID> patients){
  if(staff==null)return patients;
  Set<UUID> opened;try{opened=staff.emergency(k.actor(),k.tenant(),k.facility());}catch(RuntimeException e){return patients;}
  if(opened.isEmpty())return patients;
  Set<UUID> all=new HashSet<>(patients);all.addAll(opened);return all;
 }
 private Optional<Held> staff(Key k){
  if(staff==null||grants.containsKey(k))return Optional.empty();
  try{return staff.of(k.actor(),k.tenant(),k.facility()).filter(h->!h.capabilities().isEmpty()&&h.capabilities().stream().allMatch(c->CAP.matcher(c).matches()));}
  catch(AdmissionUnavailable e){throw e;}
  catch(RuntimeException e){throw new AdmissionUnavailable("staff rights",e);}   // unreadable is not "no rights": 503, never 401
 }
 private Set<UUID> registered(TrustedSessionAdmission.VerifiedIdentity i){
  try{return directory.registered(i.tenant(),i.facility(),i.actor());}
  catch(RuntimeException e){throw new AdmissionUnavailable("patient directory",e);}   // an unread registry must not look like "no such patient"
 }
 /** The facilities of the staff file for one tenant, in a fixed order. */
 public List<String> facilities(UUID tenant){return grants.keySet().stream().filter(k->k.tenant().equals(tenant)).map(k->k.facility().toString()).distinct().sorted().toList();}
 /** True when the file asks for {@code patientScope=facility-registered}; it has an effect only once a directory is attached. */
 public boolean facilityScope(){return facilityScope;}
 public SyntheticRoster withDirectory(PatientDirectory d){return new SyntheticRoster(grants,facilityScope,Objects.requireNonNull(d),staff);}
 private static SyntheticDeploymentRefused bad(String why){return new SyntheticDeploymentRefused("roster_invalid:"+why);}

 public static SyntheticRoster load(Path file){
  try{return parse(Files.readAllLines(file,StandardCharsets.UTF_8));}catch(IOException e){throw new SyntheticDeploymentRefused("roster_missing");}
 }
 /** The service file of a hospital. */
 public static SyntheticRoster loadServices(Path file){
  try{return parseServices(Files.readAllLines(file,StandardCharsets.UTF_8));}catch(IOException e){throw new SyntheticDeploymentRefused("roster_missing");}
 }
 /**
  * The file of the hospital mode, schema {@code medicuria.service-roster.v1}: the same lines, and {@code grant.1.service=<name>} for each. A line without a
  * service name is a person and refuses the file, and a service names no patient. Staff come from {@link #withStaff} alone; their job says whether they
  * work with the patients of the facility.
  */
 public static SyntheticRoster parseServices(List<String> lines){return parse(lines,true);}
 /** Reads the roster file. Any unknown key, duplicate or wildcard permission refuses the whole file. */
 public static SyntheticRoster parse(List<String> lines){return parse(lines,false);}
 private static SyntheticRoster parse(List<String> lines,boolean services){
  Map<String,String> kv=new LinkedHashMap<>();
  for(String raw:lines){
   String line=raw.strip();if(line.isEmpty()||line.startsWith("#"))continue;
   int eq=line.indexOf('=');if(eq<1)throw bad("line");
   String k=line.substring(0,eq).strip(),v=line.substring(eq+1).strip();
   if(kv.putIfAbsent(k,v)!=null)throw bad("duplicate:"+k);
  }
  if(!(services?"medicuria.service-roster.v1":"medicuria.synthetic-roster.v1").equals(kv.remove("schema")))throw bad("schema");
  if(!services&&!"true".equals(kv.remove("synthetic")))throw bad("synthetic_marker");
  String scope=services?"facility-registered":kv.remove("patientScope");
  if(scope!=null&&!scope.equals("listed")&&!scope.equals("facility-registered"))throw bad("patientScope");
  Map<String,Map<String,String>> byGrant=new TreeMap<>();
  for(var e:kv.entrySet()){
   var m=(services?SERVICE_KEY:KEY).matcher(e.getKey());if(!m.matches())throw bad("unknown_key:"+e.getKey());
   byGrant.computeIfAbsent(m.group(1),x->new HashMap<>()).put(m.group(2),e.getValue());
  }
  if(byGrant.isEmpty()||byGrant.size()>400)throw bad("size");
  Map<Key,Grant> out=new HashMap<>();
  for(var numbered:byGrant.entrySet()){
   var g=numbered.getValue();String number=numbered.getKey();
   if(services&&!SERVICE_NAME.matcher(g.getOrDefault("service","")).matches())throw new SyntheticDeploymentRefused("roster_lists_person");
   for(String f:List.of("actor","tenant","facility","capabilities","patients","facilityActive","shiftActive","revoked"))if(!g.containsKey(f))throw bad("missing:"+f);
   Key key=new Key(id(g.get("actor")),id(g.get("tenant")),id(g.get("facility")));
   Set<String> caps=new TreeSet<>();
   // A retired job leaves its line with no permission. That line gives nothing and must never stop the clinical service: it is kept as a withdrawn grant,
   // so the person has no access through it and is, as for every listed person, not looked up elsewhere.
   boolean empty=g.get("capabilities").isBlank();
   if(empty)System.err.println("roster: grant "+number+" has no permission and is skipped (retired job?)");
   else for(String c:g.get("capabilities").split(",",-1)){c=c.strip();if(!CAP.matcher(c).matches()||c.contains("*"))throw bad("capability");caps.add(c);}
   Set<UUID> pats=new HashSet<>();
   if(!g.get("patients").isEmpty())for(String p:g.get("patients").split(",",-1))pats.add(id(p.strip()));
   if(pats.size()>64||services&&!pats.isEmpty())throw bad("patients");
   Grant grant=new Grant(caps,pats,bool(g.get("facilityActive")),bool(g.get("shiftActive")),bool(g.get("revoked"))||empty);
   Grant other=out.get(key);
   if(other==null||other.capabilities().isEmpty())out.put(key,grant);
   else if(!empty)throw bad("duplicate_actor");
  }
  return new SyntheticRoster(out,"facility-registered".equals(scope),null,null);
 }
 private static UUID id(String s){if(!UUID_RE.matcher(s).matches())throw bad("uuid");return UUID.fromString(s);}
 private static boolean bool(String s){if(s.equals("true"))return true;if(s.equals("false"))return false;throw bad("boolean");}
 public int size(){return grants.size();}
 /** One line of the file: who, and at which facility. */
 public record Listed(UUID actor,UUID facility){}
 public List<Listed> listed(){return grants.keySet().stream().map(k->new Listed(k.actor(),k.facility())).toList();}

 /** The rights of a signed-in person, or empty. The file wins; only a person it does not list is looked up in the identity database. */
 @Override public Optional<TrustedSessionAdmission.Privileges> forVerifiedIdentity(TrustedSessionAdmission.VerifiedIdentity i){
  Key key=new Key(i.actor(),i.tenant(),i.facility());Grant g=grants.get(key);
  if(g==null){
   var held=staff(key);
   if(held.isEmpty())return Optional.empty();
   Set<UUID> registered=Set.of();
   if(held.get().patientScope()&&facilityScope&&directory!=null)registered=registered(i);
   registered=registered.isEmpty()?withEmergency(key,registered):new FacilityPatients(i.tenant(),i.facility(),registered,Set.of());
   return Optional.of(new TrustedSessionAdmission.Privileges(held.get().capabilities(),registered,true,true));
  }
  if(g.revoked())return Optional.empty();
  Set<UUID> patients=g.patients();
  if(facilityScope&&directory!=null&&!patients.isEmpty()){
   // The registry's own list is shared by all requests; the patients the file names beside it are kept apart.
   patients=new FacilityPatients(i.tenant(),i.facility(),registered(i),patients);
  }else patients=withEmergency(key,patients);
  return Optional.of(new TrustedSessionAdmission.Privileges(g.capabilities(),patients,g.facilityActive(),g.shiftActive()));
 }
 /** A revoked or unlisted actor fails the fence even with a perfectly signed token. */
 @Override public boolean current(TrustedSessionAdmission.VerifiedIdentity i,Instant now){
  Key key=new Key(i.actor(),i.tenant(),i.facility());Grant g=grants.get(key);return g!=null?!g.revoked():staff(key).isPresent();
 }
 /** M01 registry posture from the synthetic roster: an unlisted or revoked actor fails every check. */
 private Grant grantFor(TrustedAccessContext a){
  Key key=new Key(a.actorId(),a.tenantId(),a.facilityId());Grant g=grants.get(key);
  return g!=null?g:staff(key).map(h->new Grant(h.capabilities(),Set.of(),true,true,false)).orElse(null);
 }
 @Override public boolean facilityActive(TrustedAccessContext a){Grant g=grantFor(a);return g!=null&&!g.revoked()&&g.facilityActive();}
 @Override public boolean shiftValid(TrustedAccessContext a,Instant now){Grant g=grantFor(a);return g!=null&&!g.revoked()&&g.shiftActive();}
 @Override public boolean grantsCurrent(TrustedAccessContext a,Instant now){Grant g=grantFor(a);return g!=null&&!g.revoked();}
 /** Synthetic consent/purpose evidence: only for a patient the roster lists for this actor and a capability the actor holds. Short-lived. */
 public LongitudinalHttpHandler.ClinicalEvidenceSource evidence(Clock clock){
  Objects.requireNonNull(clock);
  return (actor,patient,capability,now)->{
   if(actor==null||patient==null||capability==null||now==null||!actor.permittedPatientIds().contains(patient)||!actor.capabilities().contains(capability))return Optional.empty();
   return Optional.of(new TrustedClinicalAccessEvidence(actor.tenantId(),actor.facilityId(),actor.actorId(),patient,now.minusSeconds(1),now.plusSeconds(60),
     true,true,true,true,true,true,true,actor.capabilities()));
  };
 }
 public static BearerAdmission admission(TrustedSessionAdmission.IdentityVerifier verifier,SyntheticRoster roster,InstallationProfile cfg){
  return new BearerAdmission(new TrustedSessionAdmission(verifier,roster,cfg.issuer(),cfg.audience(),roster,cfg.singleFactorAdmitted()));
 }
}
