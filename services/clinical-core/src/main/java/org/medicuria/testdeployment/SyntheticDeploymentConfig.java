package org.medicuria.testdeployment;

import java.math.BigInteger;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import java.util.regex.Pattern;

/**
 * TEST-ONLY configuration gate for the synthetic-data composition root. Nothing here is reachable from a request: the mode is decided once, at
 * process start, from the process environment, and every check is an allow-list. Any missing or doubtful input refuses with a stable code.
 *
 * <p>The three independent switches are ALL required: {@code MEDICURIA_TEST_DEPLOYMENT=true}, the exact acknowledgement phrase in
 * {@code MEDICURIA_SYNTHETIC_DATA_ACK}, and {@code MEDICURIA_PROFILE=test-deployment}. A production-looking profile marker in any common
 * variable refuses first. The issuer must be a reserved, non-resolvable synthetic name (RFC 2606/6761 TLD: .invalid, .test, .example, .localhost)
 * and the audience, key ids and data-key id carry a {@code synthetic} marker so a production secret can never be pasted in by accident.
 */
public final class SyntheticDeploymentConfig implements InstallationProfile {
 public static final String ACK_PHRASE="I-ACKNOWLEDGE-SYNTHETIC-DATA-ONLY-NO-REAL-PATIENTS";
 static final Pattern ISSUER=Pattern.compile("^https://(?=[a-z0-9.-]{3,200}$)(?:[a-z0-9-]+\\.)*[a-z0-9-]*(?:synthetic|test)[a-z0-9-]*(?:\\.[a-z0-9-]+)*\\.(?:invalid|test|example|localhost)$");
 private static final List<String> REAL_IDP_MARKERS=List.of("google","microsoft","okta","auth0","amazon","aws","azure","apple","github","gitlab","keycloak","cognito","ping","onelogin","france","gov","health","hospital","clinic","nhs");
 private static final Pattern PRODUCTION_MARKER=Pattern.compile("(?i)(^|[^a-z])(prod|production|live|preprod)([^a-z]|$)");
 private static final Pattern AUDIENCE=Pattern.compile("^medicuria-synthetic-[a-z0-9-]{2,60}$");
 private static final Pattern ISSUER_KID=Pattern.compile("^synthetic-test-[A-Za-z0-9_-]{4,60}$");
 private static final Pattern DATA_KEY_ID=Pattern.compile("^synthetic-test-key-[A-Za-z0-9._-]{1,40}$");
 private static final Pattern JDBC=Pattern.compile("^jdbc:postgresql://([A-Za-z0-9.\\-\\[\\]:]+)(?::([0-9]{1,5}))?/([A-Za-z0-9_\\-]+)(?:\\?logServerErrorDetail=false)?$");

 private final String issuer,audience,issuerKid,thumbprint,dataKeyId,jdbcUrl,dbUser,dbPassword,bindHost,webHost;
 private final BigInteger modulus;private final byte[] dataKey;private final Path rosterFile;private final int port;

 private SyntheticDeploymentConfig(String issuer,String audience,String issuerKid,BigInteger modulus,String thumbprint,String dataKeyId,byte[] dataKey,
   Path rosterFile,String jdbcUrl,String dbUser,String dbPassword,String bindHost,int port,String webHost){
  this.issuer=issuer;this.webHost=webHost;this.audience=audience;this.issuerKid=issuerKid;this.modulus=modulus;this.thumbprint=thumbprint;this.dataKeyId=dataKeyId;this.dataKey=dataKey;
  this.rosterFile=rosterFile;this.jdbcUrl=jdbcUrl;this.dbUser=dbUser;this.dbPassword=dbPassword;this.bindHost=bindHost;this.port=port;
 }
 private static SyntheticDeploymentRefused no(String code){return new SyntheticDeploymentRefused(code);}
 private static String get(Map<String,String> env,String k){String v=env.get(k);return v==null?null:v.strip();}
 private static String need(Map<String,String> env,String k,String code){String v=get(env,k);if(v==null||v.isEmpty())throw no(code);return v;}

 /** The three start-up switches only (also used by the key/token tooling). Throws unless ALL hold; never returns a partial answer. */
 public static void requireTestSwitches(Map<String,String> env){
  Objects.requireNonNull(env);
  for(String k:List.of("MEDICURIA_PROFILE","SPRING_PROFILES_ACTIVE","MEDICURIA_ENVIRONMENT","APP_ENV","NODE_ENV","DEPLOYMENT_ENVIRONMENT")){
   String v=get(env,k);
   if(v!=null&&PRODUCTION_MARKER.matcher(v).find())throw no("production_profile_refused");
  }
  if(!"true".equals(get(env,"MEDICURIA_TEST_DEPLOYMENT")))throw no("test_deployment_flag_missing");
  if(!ACK_PHRASE.equals(get(env,"MEDICURIA_SYNTHETIC_DATA_ACK")))throw no("synthetic_data_acknowledgement_missing");
  if(!"test-deployment".equals(get(env,"MEDICURIA_PROFILE")))throw no("profile_not_test_deployment");
 }

 public static void requireSyntheticIssuer(String issuer){
  if(issuer==null||!ISSUER.matcher(issuer).matches())throw no("issuer_not_synthetic");
  String lower=issuer.toLowerCase(Locale.ROOT);
  for(String m:REAL_IDP_MARKERS)if(lower.contains(m))throw no("issuer_looks_real");
 }

 private static final Pattern WEB_HOST=Pattern.compile("^(?=.{3,200}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$");
 /** The one exception to the reserved-name rule, owner decision 2026-12-09: so that the stack's phone apps can sign in, its own synthetic issuer may
  * be served under the stack's own web address, exactly https://<MEDICURIA_SYNTHETIC_WEB_HOST>[:port]/oidc (deploy/synthetic/e2e/tls-edge.mjs).
  * No other public address qualifies, and every other synthetic check (switches, acknowledgement, audiences, key ids, pinned key) still applies. */
 public static void requireSyntheticIssuer(String issuer,String webHost){
  try{requireSyntheticIssuer(issuer);}
  catch(SyntheticDeploymentRefused refused){
   String host=webHost==null?null:webHost.strip();
   if(issuer==null||host==null||!WEB_HOST.matcher(host).matches()||!issuer.matches("^https://"+Pattern.quote(host)+"(?::(?:102[4-9]|10[3-9][0-9]|1[1-9][0-9]{2}|[2-9][0-9]{3}|[1-5][0-9]{4}|6[0-4][0-9]{3}|65[0-4][0-9]{2}|655[0-2][0-9]|6553[0-5]))?/oidc$"))throw refused;
  }
 }
 public static void requireSyntheticIssuer(SyntheticDeploymentConfig cfg){requireSyntheticIssuer(cfg.issuer,cfg.webHost);}

 /** Reads and checks the whole configuration once, at start. The first missing or doubtful value stops the start with its code. */
 public static SyntheticDeploymentConfig fromEnvironment(Map<String,String> env){
  requireTestSwitches(env);
  String issuer=need(env,"MEDICURIA_TEST_ISSUER","issuer_missing");String webHost=get(env,"MEDICURIA_SYNTHETIC_WEB_HOST");
  if(webHost!=null&&webHost.isEmpty())webHost=null;
  requireSyntheticIssuer(issuer,webHost);
  String audience=need(env,"MEDICURIA_TEST_AUDIENCE","audience_missing");
  if(!AUDIENCE.matcher(audience).matches())throw no("audience_not_synthetic");
  String kid=need(env,"MEDICURIA_TEST_ISSUER_KID","issuer_key_missing");
  if(!ISSUER_KID.matcher(kid).matches())throw no("issuer_key_id_not_synthetic");
  BigInteger n;
  try{n=new BigInteger(1,Base64.getUrlDecoder().decode(need(env,"MEDICURIA_TEST_ISSUER_JWK_N","issuer_key_missing")));}
  catch(IllegalArgumentException e){throw no("issuer_key_invalid");}
  if(n.bitLength()<2048||n.bitLength()>4096)throw no("issuer_key_invalid");
  String thumb=need(env,"MEDICURIA_TEST_ISSUER_JWK_THUMBPRINT","issuer_key_thumbprint_missing");
  if(!thumb.matches("[A-Za-z0-9_-]{43}"))throw no("issuer_key_thumbprint_invalid");
  String keyId=need(env,"MEDICURIA_TEST_DATA_KEY_ID","data_key_missing");
  if(!DATA_KEY_ID.matcher(keyId).matches())throw no("data_key_id_not_synthetic");
  byte[] key;
  try{key=Base64.getDecoder().decode(need(env,"MEDICURIA_TEST_DATA_KEY_B64","data_key_missing"));}catch(IllegalArgumentException e){throw no("data_key_invalid");}
  if(key.length!=32||new HashSet<>(java.util.stream.IntStream.range(0,32).mapToObj(i->key[i]).toList()).size()<8)throw no("data_key_invalid");
  Path roster=Path.of(need(env,"MEDICURIA_TEST_ROSTER_FILE","roster_missing"));
  if(!Files.isRegularFile(roster)||Files.isSymbolicLink(roster))throw no("roster_missing");
  String url=need(env,"MEDICURIA_TEST_DB_URL","database_missing");
  var m=JDBC.matcher(url);
  if(!m.matches())throw no("database_url_invalid");
  // The server's answer to a refused row would carry its values into the log.
  if(!url.contains("?"))url+="?logServerErrorDetail=false";
  String db=m.group(3).toLowerCase(Locale.ROOT);
  if(!(db.contains("synthetic")||db.contains("test")))throw no("database_not_synthetic");
  for(String bad:List.of("prod","live","postgres"))if(db.contains(bad))throw no("database_not_synthetic");
  String user=need(env,"MEDICURIA_TEST_DB_USER","database_missing");
  if(user.equalsIgnoreCase("postgres")||user.toLowerCase(Locale.ROOT).contains("owner")||user.toLowerCase(Locale.ROOT).contains("admin"))throw no("database_role_unrestricted");
  String pass=need(env,"MEDICURIA_TEST_DB_PASSWORD","database_missing");
  String host=get(env,"MEDICURIA_TEST_BIND");if(host==null||host.isEmpty())host="127.0.0.1";
  if(host.equals("0.0.0.0")||host.equals("::")||host.equals("[::]"))throw no("bind_wildcard_refused");
  int port;try{port=Integer.parseInt(Objects.requireNonNullElse(get(env,"MEDICURIA_TEST_PORT"),"8480"));}catch(NumberFormatException e){throw no("port_invalid");}
  if(port<1024||port>65535)throw no("port_invalid");
  return new SyntheticDeploymentConfig(issuer,audience,kid,n,thumb,keyId,key,roster,url,user,pass,host,port,webHost);
 }

 public String issuer(){return issuer;} public String audience(){return audience;} public String issuerKid(){return issuerKid;}
 public BigInteger issuerModulus(){return modulus;} public String issuerThumbprint(){return thumbprint;}
 public String dataKeyId(){return dataKeyId;} public byte[] dataKey(){return dataKey.clone();} public Path rosterFile(){return rosterFile;}
 public String jdbcUrl(){return jdbcUrl;} public String dbUser(){return dbUser;} public String dbPassword(){return dbPassword;}
 public String bindHost(){return bindHost;} public int port(){return port;}
 /** As at start: see {@link #requireSyntheticIssuer(String,String)}. */
 @Override public void requireIssuer(){requireSyntheticIssuer(this);}
 @Override public void requireDatabase(String db){
  if(!(db.contains("synthetic")||db.contains("test"))||db.contains("prod")||db.contains("live")||db.equals("postgres"))throw no("database_not_synthetic");
 }
 @Override public Keys keys(){return new SyntheticKeyResolver(this);}
 @Override public byte[] fingerprintKey(){return dataKey();}
 @Override public org.medicuria.security.TrustedSessionAdmission.IdentityVerifier identityVerifier(java.time.Clock clock,java.time.Instant keyValidUntil){return new SyntheticTestIdentityVerifier(this,clock,keyValidUntil);}
 /** The verifier of the test mode already answers for its tokens, so nothing is relaxed here. */
 @Override public boolean singleFactorAdmitted(){return false;}
 @Override public SyntheticRoster roster(){return SyntheticRoster.load(rosterFile);}
 @Override public boolean staffFromIdentityOnly(){return false;}
 @Override public List<String> banner(){return SyntheticTestCompositionRoot.banner(this);}
 @Override public Map<String,String> marking(){return SyntheticTestCompositionRoot.MARKING;}
 @Override public boolean testSupportRoutes(){return true;}
 public boolean bindsBeyondLoopback(){return !(bindHost.equals("127.0.0.1")||bindHost.equals("localhost")||bindHost.equals("::1")||bindHost.equals("[::1]"));}
 @Override public String toString(){return "SyntheticDeploymentConfig[issuer="+issuer+", audience="+audience+", bind="+bindHost+":"+port+", secrets=redacted]";}
}
