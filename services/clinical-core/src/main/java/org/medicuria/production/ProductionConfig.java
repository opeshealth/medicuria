package org.medicuria.production;

import java.net.URI;
import java.time.Duration;
import java.util.*;

/**
 * Production process configuration. Everything is read once from the environment at start-up, nothing is defaulted that affects trust, and every missing or
 * doubtful value refuses start with a stable code. The profile is required and must be exact. The {@code production} profile additionally requires verified
 * database TLS, a standard HTTPS issuer and a production-grade KMS provider.
 *
 * <p>The optional inputs are the ports that fail closed by themselves: MEDICURIA_M32_PROVIDER, MEDICURIA_CARE_SCOPE_PROVIDER and MEDICURIA_NOTE_SIGNING_CODES.
 * Leaving them out starts the process with those functions refused; naming a provider that cannot be loaded refuses start.
 */
public final class ProductionConfig {
 public record Database(String url,String user,String password){
  @Override public String toString(){return "Database[url="+url+", user="+user+", password=redacted]";}
 }
 private final Map<String,String> env;
 private final boolean production;
 private final UUID cell,tenant;
 private final String bindHost,issuer,audience,kmsProvider,m32Provider,careScopeProvider;
 private final int port;
 private final URI jwksUri;
 private final Map<String,String> jwksPins;
 private final Duration maxLoginAge;
 private final Database clinicalDb,rosterDb;
 private final Database outboxDb;
 private final Database lookupIndexerDb;private final String patientAttributeKeyId,patientLookupKeyId;private final int patientSearchesPerMinute;
 private final String longitudinalKeyId,triageKeyId,fingerprintKeyId,quarantineKeyId;
 private final Set<String> retiredKeyIds;
 private final Map<String,Set<String>> noteSigningCodes;
 private final String cellPlacements;

 private static ProductionStartupRefused no(String code){return new ProductionStartupRefused(code);}
 private static String opt(Map<String,String> env,String k){String v=env.get(k);return v==null||v.isBlank()?null:v.strip();}
 private static String need(Map<String,String> env,String k,String code){String v=opt(env,k);if(v==null)throw no(code);return v;}
 private static UUID uuid(Map<String,String> env,String k,String code){
  String v=need(env,k,code+"_missing");
  try{UUID u=UUID.fromString(v);if(u.toString().equals(v))return u;}catch(IllegalArgumentException ignored){/* refused below */}
  throw no(code+"_invalid");
 }
 private static Database db(Map<String,String> env,String prefix,String code,boolean production){
  String url=need(env,prefix+"_URL",code+"_missing");
  if(!url.matches("^jdbc:postgresql://[A-Za-z0-9.\\-\\[\\]:]+(:[0-9]{1,5})?/[A-Za-z0-9_\\-]+(\\?[A-Za-z0-9_=&.\\-/%]*)?$"))throw no(code+"_url_invalid");
  if(production&&!url.matches(".*[?&]sslmode=verify-full(&.*)?$"))throw no(code+"_tls_required");
  String user=need(env,prefix+"_USER",code+"_missing");
  if(user.equalsIgnoreCase("postgres"))throw no(code+"_role_unrestricted");
  return new Database(url,user,need(env,prefix+"_PASSWORD",code+"_missing"));
 }
 private static String keyId(Map<String,String> env,String k,String code){
  String v=need(env,k,code);
  if(!v.matches("[A-Za-z0-9._:/-]{1,128}"))throw no("kms_key_id_invalid");
  return v;
 }

 private ProductionConfig(Map<String,String> e){
  env=Map.copyOf(e);
  String profile=need(e,"MEDICURIA_DEPLOYMENT_PROFILE","profile_missing");
  if(!profile.equals("production")&&!profile.equals("nonproduction"))throw no("profile_invalid");
  production=profile.equals("production");

  cell=uuid(e,"MEDICURIA_CELL_ID","cell_id");
  tenant=uuid(e,"MEDICURIA_CELL_TENANT_ID","tenant_id");

  bindHost=need(e,"MEDICURIA_CLINICAL_BIND","bind_missing");
  if(bindHost.equals("0.0.0.0")||bindHost.equals("::")||bindHost.equals("[::]"))throw no("bind_wildcard_refused");
  try{port=Integer.parseInt(need(e,"MEDICURIA_CLINICAL_PORT","port_missing"));}catch(NumberFormatException x){throw no("port_invalid");}
  if(port<1||port>65535)throw no("port_invalid");

  clinicalDb=db(e,"MEDICURIA_CLINICAL_DB","clinical_database",production);
  rosterDb=db(e,"MEDICURIA_ROSTER_DB","roster_database",production);
  outboxDb=opt(e,"MEDICURIA_OUTBOX_DB_URL")==null?null:db(e,"MEDICURIA_OUTBOX_DB","outbox_database",production);
  lookupIndexerDb=opt(e,"MEDICURIA_LOOKUP_INDEXER_DB_URL")==null?null:db(e,"MEDICURIA_LOOKUP_INDEXER_DB","lookup_indexer_database",production);

  issuer=need(e,"MEDICURIA_OIDC_ISSUER","oidc_issuer_missing");
  URI iss;
  try{iss=URI.create(issuer);}catch(IllegalArgumentException x){throw no("oidc_issuer_invalid");}
  if(!"https".equals(iss.getScheme())||iss.getHost()==null||iss.getRawUserInfo()!=null||iss.getRawQuery()!=null||iss.getRawFragment()!=null||issuer.endsWith("/")||issuer.length()>512)throw no("oidc_issuer_invalid");
  if(production&&iss.getPort()!=-1)throw no("oidc_issuer_invalid");
  audience=need(e,"MEDICURIA_OIDC_AUDIENCE","oidc_audience_missing");
  if(!audience.matches("[A-Za-z0-9._:/-]{3,256}"))throw no("oidc_audience_invalid");

  String jwks=need(e,"MEDICURIA_OIDC_JWKS_URI","oidc_jwks_uri_missing");
  try{jwksUri=URI.create(jwks);}catch(IllegalArgumentException x){throw no("oidc_jwks_uri_invalid");}
  String issuerPath=iss.getPath()==null?"":iss.getPath(),jwksPath=jwksUri.getPath()==null?"":jwksUri.getPath();
  if(!"https".equals(jwksUri.getScheme())||!Objects.equals(jwksUri.getHost(),iss.getHost())||jwksUri.getPort()!=iss.getPort()||jwksUri.getRawUserInfo()!=null||jwksUri.getRawQuery()!=null||jwksUri.getRawFragment()!=null
     ||!jwksPath.startsWith(issuerPath+"/")||jwksPath.contains("/../")||jwks.indexOf('%')>=0||!(jwksPath.endsWith("/jwks")||jwksPath.endsWith("/jwks.json")||jwksPath.endsWith("/certs")))throw no("oidc_jwks_uri_invalid");

  Map<String,String> pins=new HashMap<>();
  for(String part:need(e,"MEDICURIA_OIDC_JWKS_PINS","oidc_pins_missing").split(",")){
   int eq=part.indexOf('=');
   if(eq<1)throw no("oidc_pins_invalid");
   String kid=part.substring(0,eq).strip(),thumb=part.substring(eq+1).strip();
   if(!kid.matches("[A-Za-z0-9_-]{8,80}")||!thumb.matches("[A-Za-z0-9_-]{43}")||pins.putIfAbsent(kid,thumb)!=null)throw no("oidc_pins_invalid");
  }
  if(pins.size()>16)throw no("oidc_pins_invalid");
  jwksPins=Map.copyOf(pins);

  String loginAge=need(e,"MEDICURIA_OIDC_MAX_LOGIN_AGE_SECONDS","oidc_max_login_age_missing");
  if(!loginAge.matches("[1-9][0-9]{0,8}"))throw no("oidc_max_login_age_invalid");
  maxLoginAge=Duration.ofSeconds(Long.parseLong(loginAge));

  kmsProvider=need(e,"MEDICURIA_KMS_PROVIDER","kms_provider_missing");
  longitudinalKeyId=keyId(e,"MEDICURIA_KMS_LONGITUDINAL_KEY_ID","kms_longitudinal_key_missing");
  triageKeyId=keyId(e,"MEDICURIA_KMS_TRIAGE_KEY_ID","kms_triage_key_missing");
  fingerprintKeyId=keyId(e,"MEDICURIA_KMS_FINGERPRINT_KEY_ID","kms_fingerprint_key_missing");
  quarantineKeyId=keyId(e,"MEDICURIA_KMS_QUARANTINE_KEY_ID","kms_quarantine_key_missing");
  patientAttributeKeyId=opt(e,"MEDICURIA_KMS_PATIENT_ATTRIBUTE_KEY_ID")==null?null:keyId(e,"MEDICURIA_KMS_PATIENT_ATTRIBUTE_KEY_ID","kms_key_id_invalid");
  patientLookupKeyId=opt(e,"MEDICURIA_KMS_PATIENT_LOOKUP_KEY_ID")==null?null:keyId(e,"MEDICURIA_KMS_PATIENT_LOOKUP_KEY_ID","kms_key_id_invalid");
  String searchLimit=opt(e,"MEDICURIA_PATIENT_SEARCHES_PER_MINUTE");
  try{patientSearchesPerMinute=searchLimit==null?0:Integer.parseInt(searchLimit);}catch(NumberFormatException x){throw no("patient_search_limit_invalid");}
  if(patientSearchesPerMinute<0||patientSearchesPerMinute>100000)throw no("patient_search_limit_invalid");
  Set<String> retired=new HashSet<>();
  String retiredRaw=opt(e,"MEDICURIA_KMS_RETIRED_KEY_IDS");
  if(retiredRaw!=null)for(String id:retiredRaw.split(",")){
   if(!id.strip().matches("[A-Za-z0-9._:/-]{1,128}"))throw no("kms_key_id_invalid");
   retired.add(id.strip());
  }
  retiredKeyIds=Set.copyOf(retired);

  m32Provider=opt(e,"MEDICURIA_M32_PROVIDER");
  careScopeProvider=opt(e,"MEDICURIA_CARE_SCOPE_PROVIDER");
  noteSigningCodes=signing(opt(e,"MEDICURIA_NOTE_SIGNING_CODES"));
  cellPlacements=placements(opt(e,"MEDICURIA_CELL_PLACEMENTS"));
 }

 /** Hospital-supplied V046 registry codes per signing operation, in the form {@code note.sign=CODE_A|CODE_B;note.cosign=CODE_C}. Empty means nobody can sign. */
 /** The same parser, for a composition root that reads MEDICURIA_NOTE_SIGNING_CODES itself. */
 public static Map<String,Set<String>> parseNoteSigningCodes(String raw){return signing(raw);}
 private static Map<String,Set<String>> signing(String raw){
  if(raw==null)return Map.of();
  Map<String,Set<String>> out=new HashMap<>();
  for(String part:raw.split(";")){
   int eq=part.indexOf('=');
   if(eq<1)throw no("note_signing_codes_invalid");
   Set<String> codes=new HashSet<>();
   for(String c:part.substring(eq+1).split("\\|")){
    if(!c.strip().matches("[A-Z][A-Z0-9_]{2,63}"))throw no("note_signing_codes_invalid");
    codes.add(c.strip());
   }
   if(out.putIfAbsent(part.substring(0,eq).strip(),Set.copyOf(codes))!=null)throw no("note_signing_codes_invalid");
  }
  return Map.copyOf(out);
 }

 /** The M39 placements this process was started for, in the form {@code route-key=epoch,other-route=epoch}. Null means a standalone hospital with no cell fleet. */
 private static String placements(String raw){
  if(raw==null)return null;
  Map<String,String> routes=new TreeMap<>();
  for(String part:raw.split(",",-1)){
   String p=part.strip();
   if(!p.matches("[a-z0-9][a-z0-9.-]{2,119}=[1-9][0-9]{0,17}")||routes.putIfAbsent(p.substring(0,p.indexOf('=')),p)!=null)throw no("cell_placements_invalid");
  }
  return String.join(",",routes.values());
 }

 public static ProductionConfig fromEnvironment(Map<String,String> env){return new ProductionConfig(Objects.requireNonNull(env));}

 public Map<String,String> environment(){return env;}
 public boolean production(){return production;}
 public UUID cell(){return cell;}
 public UUID tenant(){return tenant;}
 public String bindHost(){return bindHost;}
 public int port(){return port;}
 public Database clinicalDb(){return clinicalDb;}
 public Database rosterDb(){return rosterDb;}
 public Database outboxDb(){return outboxDb;}
 public Database lookupIndexerDb(){return lookupIndexerDb;}
 public String patientAttributeKeyId(){return patientAttributeKeyId;}
 public String patientLookupKeyId(){return patientLookupKeyId;}
 public int patientSearchesPerMinute(){return patientSearchesPerMinute;}
 public String issuer(){return issuer;}
 public String audience(){return audience;}
 public URI jwksUri(){return jwksUri;}
 public Map<String,String> jwksPins(){return jwksPins;}
 public Duration maxLoginAge(){return maxLoginAge;}
 public String kmsProvider(){return kmsProvider;}
 public String longitudinalKeyId(){return longitudinalKeyId;}
 public String triageKeyId(){return triageKeyId;}
 public String fingerprintKeyId(){return fingerprintKeyId;}
 public String quarantineKeyId(){return quarantineKeyId;}
 public Set<String> retiredKeyIds(){return retiredKeyIds;}
 public String m32Provider(){return m32Provider;}
 public String careScopeProvider(){return careScopeProvider;}
 public Map<String,Set<String>> noteSigningCodes(){return noteSigningCodes;}
 /** Normalized {@code route-key=epoch} list, or null for a standalone hospital. */
 public String cellPlacements(){return cellPlacements;}
 @Override public String toString(){return "ProductionConfig[profile="+(production?"production":"nonproduction")+", cell="+cell+", issuer="+issuer+", bind="+bindHost+":"+port+", secrets=redacted]";}
}
