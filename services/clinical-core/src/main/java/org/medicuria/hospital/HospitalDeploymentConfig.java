package org.medicuria.hospital;

import java.math.BigInteger;
import java.nio.file.*;
import java.time.*;
import java.time.format.DateTimeParseException;
import java.util.*;
import java.util.function.Function;
import java.util.regex.Pattern;
import org.medicuria.facility.FacilityZone;
import org.medicuria.safety.AuthorizationReference;
import org.medicuria.security.TrustedSessionAdmission;
import org.medicuria.testdeployment.InstallationProfile;
import org.medicuria.testdeployment.SyntheticRoster;
import org.medicuria.testdeployment.SyntheticTestIdentityVerifier;

/**
 * The start-up gate of the hospital mode: an installation that holds real patients. It is off unless {@code MEDICURIA_PROFILE=hospital} is set, and then asks
 * for the written authorization of the hospital: its reference, its day and the job of the person who gave it. It is not a way around the declaration of a
 * test deployment: any setting of a test deployment beside it refuses the start, and the test mode refuses this profile.
 *
 * <p>Every value is read once, at start, from the process environment. The first missing or doubtful one stops the start with its stable code (exit 78).
 * Settings are named {@code MEDICURIA_HOSPITAL_*}; the constructor reads every one of them.
 */
public final class HospitalDeploymentConfig implements InstallationProfile {
 public static final String PROFILE="hospital",PREFIX="MEDICURIA_HOSPITAL_";
 private static final Pattern TEST_SETTING=Pattern.compile("^MEDICURIA_(?:TEST|SYNTHETIC|DEMO|E2E)(?:_.*)?$"),TEST_SWITCH=Pattern.compile("^MEDICURIA_.*_(?:TEST|SYNTHETIC|DEMO|E2E)(?:_.*)?$");
 private static final Pattern TEST_PROFILE=Pattern.compile("(?i)(^|[^a-z])(test|tests|testing|synthetic|demo|ci|dev|development|staging)([^a-z]|$)");
 private static final Pattern REFERENCE=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9:/_.\\-]{5,255}$"),JOB=Pattern.compile("^\\p{L}[\\p{L}\\p{M}0-9 .,'’()/-]{2,99}$");
 private static final Pattern ADDRESS=Pattern.compile("^https://(?=[a-z0-9.-]{3,200}(?::|$))[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+(?::([0-9]{4,5}))?$");
 private static final Pattern RESERVED=Pattern.compile("\\.(?:invalid|test|example|localhost)(?::[0-9]+)?$");
 private static final Pattern NAME=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._-]{2,79}$"),ISSUER_KID=Pattern.compile("^[A-Za-z0-9_-]{8,80}$");
 private static final Pattern JDBC=Pattern.compile("^jdbc:postgresql://([A-Za-z0-9.\\-\\[\\]:]+)(?::([0-9]{1,5}))?/([A-Za-z0-9_\\-]+)(?:\\?logServerErrorDetail=false)?$");
 private static final Pattern MARKED=Pattern.compile("synthetic|test|demo");

 private final String issuer,audience,issuerKid,thumbprint,jdbcUrl,dbUser,dbPassword,bindHost,reference,job;
 private final BigInteger modulus;private final LocalDate authorizedOn;private final int port,factors;
 private final SyntheticRoster roster;private final HospitalKeys keys;private final byte[] searchKey;private final Set<String> adopted;
 private final HospitalModeEndpoint mode;

 private static HospitalDeploymentRefused no(String code){return new HospitalDeploymentRefused(code);}
 private static String get(Map<String,String> env,String name){String v=env.get(PREFIX+name);return v==null||v.isBlank()?null:v.strip();}
 private static String need(Map<String,String> env,String name,String code){String v=get(env,name);if(v==null)throw no(code);return v;}

 /** The mode itself, without any other setting: the exact profile, and nothing of a test deployment beside it. */
 static void requireHospitalMode(Map<String,String> env){
  if(!PROFILE.equals(env.getOrDefault(AuthorizationReference.PROFILE_ENV,"").strip()))throw no("profile_not_hospital");
  env.forEach((k,v)->{
   if(v==null||v.isBlank())return;
   if(TEST_SETTING.matcher(k).matches())throw no("test_switch_present");
   // A connection may say that its messages are real (..._SYNTHETIC=false); any other value is a test switch.
   if(TEST_SWITCH.matcher(k).matches()&&!v.strip().equals("false")&&!v.strip().equals("0"))throw no("test_switch_present");
  });
  for(String k:List.of("SPRING_PROFILES_ACTIVE","MEDICURIA_ENVIRONMENT","APP_ENV","NODE_ENV","DEPLOYMENT_ENVIRONMENT")){
   String v=env.get(k);if(v!=null&&TEST_PROFILE.matcher(v).find())throw no("test_switch_present");
  }
 }

 public static HospitalDeploymentConfig fromEnvironment(Map<String,String> env,Clock clock){
  Objects.requireNonNull(env);Objects.requireNonNull(clock);
  requireHospitalMode(env);
  return new HospitalDeploymentConfig(env,clock);
 }
 private HospitalDeploymentConfig(Map<String,String> env,Clock clock){
  reference=need(env,"AUTHORIZATION_REF","authorization_reference_missing");
  if(!REFERENCE.matcher(reference).matches())throw no("authorization_reference_invalid");
  if(AuthorizationReference.placeholder(reference))throw no("authorization_reference_placeholder");
  authorizedOn=day(need(env,"AUTHORIZATION_DATE","authorization_date_missing"));
  if(authorizedOn.isAfter(LocalDate.ofInstant(clock.instant(),zone(env))))throw no("authorization_date_in_future");
  job=need(env,"AUTHORIZATION_JOB","authorization_job_missing");
  if(!JOB.matcher(job).matches())throw no("authorization_job_invalid");
  if(AuthorizationReference.placeholder(job))throw no("authorization_job_placeholder");

  String address=need(env,"WEB_ADDRESS","web_address_missing");
  var a=ADDRESS.matcher(address);
  if(!a.matches()||RESERVED.matcher(address).find()||a.group(1)!=null&&(Integer.parseInt(a.group(1))<1024||Integer.parseInt(a.group(1))>65535))throw no("web_address_invalid");
  issuer=need(env,"ISSUER","issuer_missing");
  if(!issuer.equals(address+"/oidc"))throw no("issuer_not_this_installation");

  adopted=adoptedNames(get(env,"ADOPTED_NAMES"));Set<String> used=new HashSet<>();
  audience=name(need(env,"AUDIENCE","audience_missing"),"audience",used);
  issuerKid=name(need(env,"ISSUER_KID","issuer_key_missing"),"issuer_key_id",used);
  if(!ISSUER_KID.matcher(issuerKid).matches())throw no("issuer_key_id_invalid");
  try{modulus=new BigInteger(1,Base64.getUrlDecoder().decode(need(env,"ISSUER_JWK_N","issuer_key_missing")));}catch(IllegalArgumentException e){throw no("issuer_key_invalid");}
  if(modulus.bitLength()<2048||modulus.bitLength()>4096)throw no("issuer_key_invalid");
  thumbprint=need(env,"ISSUER_JWK_THUMBPRINT","issuer_key_thumbprint_missing");
  if(!thumbprint.matches("[A-Za-z0-9_-]{43}"))throw no("issuer_key_thumbprint_invalid");

  if(get(env,"DATA_KEY_B64")!=null||get(env,"DATA_KEY")!=null)throw no("data_key_in_variable");
  String active=name(need(env,"DATA_KEY_ID","data_key_missing"),"data_key_id",used);
  Map<String,String> files=new LinkedHashMap<>();files.put(active,need(env,"DATA_KEY_FILE","data_key_missing"));
  String retired=get(env,"RETIRED_DATA_KEYS");
  if(retired!=null)for(String entry:retired.split(",",-1)){
   int eq=entry.indexOf('=');if(eq<1||eq==entry.length()-1)throw no("retired_keys_invalid");
   if(files.putIfAbsent(name(entry.substring(0,eq).strip(),"data_key_id",used),entry.substring(eq+1).strip())!=null)throw no("retired_keys_invalid");
  }
  Map<String,byte[]> bytes=new LinkedHashMap<>();files.forEach((id,file)->bytes.put(id,HospitalKeys.read(file)));
  keys=new HospitalKeys(active,bytes);
  // Fingerprints and search tokens were made with the bytes of one key and cannot be made again, so that key is named as soon as there are two.
  String search=get(env,"SEARCH_KEY_ID");
  if(search==null){if(files.size()>1)throw no("search_key_id_missing");search=active;}
  if(!bytes.containsKey(search))throw no("search_key_id_unknown");
  searchKey=bytes.get(search).clone();

  jdbcUrl=need(env,"DB_URL","database_missing");
  var m=JDBC.matcher(jdbcUrl);if(!m.matches())throw no("database_url_invalid");
  requireDatabase(m.group(3).toLowerCase(Locale.ROOT));
  if(MARKED.matcher(m.group(3).toLowerCase(Locale.ROOT)).find())used.add(m.group(3).toLowerCase(Locale.ROOT));
  dbUser=need(env,"DB_USER","database_missing");String user=dbUser.toLowerCase(Locale.ROOT);
  if(user.equals("postgres")||user.contains("owner")||user.contains("admin"))throw no("database_role_unrestricted");
  dbPassword=need(env,"DB_PASSWORD","database_missing");
  bindHost=Objects.requireNonNullElse(get(env,"BIND"),"127.0.0.1");
  if(bindHost.equals("0.0.0.0")||bindHost.equals("::")||bindHost.equals("[::]"))throw no("bind_wildcard_refused");
  int p;try{p=Integer.parseInt(Objects.requireNonNullElse(get(env,"PORT"),"8480"));}catch(NumberFormatException e){throw no("port_invalid");}
  if(p<1024||p>65535)throw no("port_invalid");
  port=p;

  for(String k:List.of("CELL_ID","TENANT_ID"))uuid(need(env,k,"cell_or_tenant_missing"),"cell_or_tenant_missing");
  for(String k:List.of("DB_URL","DB_USER","DB_PASSWORD"))need(env,"STAFF_IDENTITY_"+k,"staff_identity_missing");
  uuid(need(env,"STAFF_IDENTITY_CELL_ID","staff_identity_missing"),"staff_identity_missing");
  Path file=Path.of(need(env,"SERVICE_ROSTER_FILE","service_roster_missing"));
  if(!Files.isRegularFile(file,LinkOption.NOFOLLOW_LINKS))throw no("service_roster_missing");
  roster=SyntheticRoster.loadServices(file);
  // Hospital setting: how many factors a sign-in needs. 1 (default): staff ID with a password or PIN. 2: a sign-in that says it was one factor is refused.
  String f=Objects.requireNonNullElse(get(env,"SIGN_IN_FACTORS"),"1");
  if(!f.equals("1")&&!f.equals("2"))throw no("sign_in_factors_invalid");
  factors=Integer.parseInt(f);
  if(!used.containsAll(adopted))throw no("adopted_name_unused");
  mode=new HospitalModeEndpoint(factors);
 }

 private static LocalDate day(String v){
  if(!v.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}"))throw no("authorization_date_invalid");
  try{return LocalDate.parse(v);}catch(DateTimeParseException e){throw no("authorization_date_invalid");}
 }
 /** The zone of the installation, as FacilityZone reads it: UTC when none is set. */
 private static ZoneId zone(Map<String,String> env){
  String z=env.get(FacilityZone.SETTING);
  try{return z==null||z.isBlank()?ZoneOffset.UTC:ZoneId.of(z.strip());}catch(DateTimeException e){throw no("facility_time_zone");}
 }
 private static void uuid(String v,String code){try{UUID.fromString(v);}catch(IllegalArgumentException e){throw no(code);}}
 /** Names an installation already carries in its data, listed one by one. No pattern is accepted. */
 private static Set<String> adoptedNames(String list){
  if(list==null)return Set.of();
  Set<String> out=new HashSet<>();
  for(String n:list.split(",",-1))if(!NAME.matcher(n.strip()).matches()||!out.add(n.strip()))throw no("adopted_names_invalid");
  return Set.copyOf(out);
 }
 private String name(String v,String what,Set<String> used){
  if(!NAME.matcher(v).matches())throw no(what+"_invalid");
  if(MARKED.matcher(v.toLowerCase(Locale.ROOT)).find()){if(!adopted.contains(v))throw no(what+"_not_adopted");used.add(v);}
  return v;
 }

 /**
  * The shared assembly asks for the installation's own values under the names of the test mode. This gives it the hospital's values for them
  * ({@code MEDICURIA_TEST_CELL_ID} is answered with {@code MEDICURIA_HOSPITAL_CELL_ID}) and never a test value; every other name is read as it is.
  */
 public static Function<String,String> assemblyEnvironment(Function<String,String> env){
  return k->env.apply(k.startsWith("MEDICURIA_TEST_")?PREFIX+k.substring("MEDICURIA_TEST_".length()):k);
 }

 @Override public String issuer(){return issuer;} @Override public String audience(){return audience;}
 @Override public String jdbcUrl(){return jdbcUrl;} @Override public String dbUser(){return dbUser;} @Override public String dbPassword(){return dbPassword;}
 @Override public String bindHost(){return bindHost;} @Override public int port(){return port;}
 /** The issuer was compared with the installation's own address when this object was made, and cannot change after that. */
 @Override public void requireIssuer(){}
 @Override public void requireDatabase(String name){
  if(name.equals("postgres")||name.startsWith("template"))throw no("database_name_invalid");
  if(MARKED.matcher(name).find()&&!adopted.contains(name))throw no("database_name_not_adopted");
 }
 @Override public Keys keys(){return keys;}
 @Override public byte[] fingerprintKey(){return searchKey.clone();}
 @Override public TrustedSessionAdmission.IdentityVerifier identityVerifier(Clock clock,Instant keyValidUntil){
  return SyntheticTestIdentityVerifier.forHospital(issuer,audience,issuerKid,modulus,thumbprint,clock,keyValidUntil);
 }
 @Override public boolean singleFactorAdmitted(){return factors==1;}
 @Override public SyntheticRoster roster(){return roster;}
 @Override public boolean staffFromIdentityOnly(){return true;}
 @Override public boolean testSupportRoutes(){return false;}
 @Override public Map<String,String> marking(){return Map.of("X-Medicuria-Deployment-Mode",PROFILE);}
 @Override public List<Object> ownControllers(){return List.of(mode);}
 @Override public boolean ownsPath(String rawPath){return HospitalModeEndpoint.PATH.equals(rawPath);}
 @Override public List<String> banner(){
  return List.of("Medicuria hospital mode: this installation holds the records of real patients.",
   "Authorization "+reference+" of "+authorizedOn+", given by: "+job+".",
   "Sign-in: "+(factors==1?"one factor is enough (staff ID with a password or PIN).":"two factors are required."));
 }
 @Override public String toString(){return "HospitalDeploymentConfig[issuer="+issuer+", audience="+audience+", bind="+bindHost+":"+port+", secrets=redacted]";}
}
