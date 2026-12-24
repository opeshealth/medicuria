package org.medicuria.imaging;

import java.io.IOException;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.security.interfaces.RSAPrivateKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.time.*;
import java.util.*;
import java.util.function.Function;
import java.util.regex.Pattern;
import org.medicuria.security.TrustedAccessContext;

/**
 * Opens one study in the facility's PACS viewer.
 *  1. DICOMweb QIDO-RS (DICOM PS3.18, Search for Studies) confirms that the PACS holds exactly this Study Instance UID with this request's Accession Number and Patient ID.
 *  2. IHE Invoke Image Display (RAD-106, requestType=STUDY, studyUID) gives the viewer address. A STUDY invocation carries no patient identifier.
 *  3. The address carries a short-lived RS256 JWT (RFC 7519, as access_token per RFC 6750 section 2.3) naming the staff member, this one study and a single-use id.
 *     The PACS holds only the public key.
 * The QIDO-RS bearer ({facility}.token) and the signing key ({facility}.pem, PKCS#8 RSA) are re-read for every launch. Missing or malformed settings leave the refusing adapter
 * in place. Nothing here reads, returns, stores or logs image data, addresses or credentials.
 */
public final class IhePacsViewer implements ImagingPorts.PacsViewerPort {
 private static final String PREFIX="MEDICURIA_M12_PACS_";
 private static final List<String> KEYS=List.of("VIEWER_URL","DICOMWEB_URL","CREDENTIAL_DIR","LAUNCH_ISSUER","LAUNCH_AUDIENCE","LAUNCH_SECONDS");
 private static final Duration TIMEOUT=Duration.ofSeconds(4);
 private static final int MAX_BODY=65536;
 private static final Pattern BEARER=Pattern.compile("^[A-Za-z0-9._~+/-]{16,8192}=*$");
 private final UUID tenant;
 private final URI viewer,dicomweb;
 private final Path credentials;
 private final String issuer,audience,patientIdIssuer;
 private final int launchSeconds;
 private final HttpClient http;
 private final Clock clock;

 IhePacsViewer(Function<String,String> env,UUID tenant,Clock clock,HttpClient http){
  this.tenant=Objects.requireNonNull(tenant);this.clock=Objects.requireNonNull(clock);this.http=Objects.requireNonNull(http);
  if(http.followRedirects()!=HttpClient.Redirect.NEVER)throw new IllegalArgumentException("redirects");
  viewer=M02AppointmentReader.https(required(env,"VIEWER_URL"));
  dicomweb=M02AppointmentReader.https(required(env,"DICOMWEB_URL"));
  credentials=Path.of(required(env,"CREDENTIAL_DIR"));
  if(!credentials.isAbsolute())throw new IllegalArgumentException("credential directory");
  issuer=required(env,"LAUNCH_ISSUER");audience=required(env,"LAUNCH_AUDIENCE");
  patientIdIssuer=env.apply(PREFIX+"PATIENT_ID_ISSUER");
  String seconds=env.apply(PREFIX+"LAUNCH_SECONDS");
  launchSeconds=seconds==null?120:Integer.parseInt(seconds);
  if(launchSeconds<30||launchSeconds>300)throw new IllegalArgumentException("launch seconds");
 }

 public static ImagingPorts.PacsViewerPort configured(Function<String,String> env,UUID tenant,Clock clock){
  if(KEYS.stream().allMatch(k->env.apply(PREFIX+k)==null))return new ImagingPorts.RefusingPacsViewerPort();
  try{return new IhePacsViewer(env,tenant,clock,HttpClient.newBuilder().connectTimeout(TIMEOUT).followRedirects(HttpClient.Redirect.NEVER).build());}
  catch(IllegalArgumentException e){
   System.getLogger(IhePacsViewer.class.getName()).log(System.Logger.Level.WARNING,"M12 PACS configuration invalid; the study viewer cannot be opened");
   return new ImagingPorts.RefusingPacsViewerPort();
  }
 }
 private static String required(Function<String,String> env,String key){
  String value=env.apply(PREFIX+key);
  if(value==null||value.isBlank())throw new IllegalArgumentException("missing configuration");
  return value;
 }

 private String secret(UUID facility,String extension)throws IOException{
  byte[] bytes;
  try(var input=Files.newInputStream(credentials.resolve(facility+extension))){bytes=input.readNBytes(16385);}
  if(bytes.length>16384)throw new IOException("credential size");
  return new String(bytes,StandardCharsets.US_ASCII).strip();
 }
 private RSAPrivateKey signingKey(UUID facility)throws IOException,GeneralSecurityException{
  String pem=secret(facility,".pem"),begin="-----BEGIN PRIVATE KEY-----",end="-----END PRIVATE KEY-----";
  if(!pem.startsWith(begin)||!pem.endsWith(end))throw new GeneralSecurityException("PKCS#8 key required");
  byte[] der=Base64.getMimeDecoder().decode(pem.substring(begin.length(),pem.length()-end.length()));
  var key=(RSAPrivateKey)KeyFactory.getInstance("RSA").generatePrivate(new PKCS8EncodedKeySpec(der));
  if(key.getModulus().bitLength()<2048)throw new GeneralSecurityException("key size");
  return key;
 }

 /**
  * Opens a study in the viewer: first the archive must confirm that the study is there and is the right one, then a signed address for one use is made.
  * Every failure is an "unavailable" answer with a reason, never an error to the reader.
  */
 @Override public Outcome launch(TrustedAccessContext actor,StudyReference study){
  if(actor==null||study==null||!tenant.equals(actor.tenantId()))return Outcome.unavailable("pacs_adapter_not_configured");
  String bearer;RSAPrivateKey key;
  try{
   bearer=secret(actor.facilityId(),".token");
   key=signingKey(actor.facilityId());
   if(!BEARER.matcher(bearer).matches())return Outcome.unavailable("pacs_credential_unavailable");
  }catch(IOException|GeneralSecurityException|RuntimeException e){return Outcome.unavailable("pacs_credential_unavailable");}
  try{
   String refusal=verifyStudy(bearer,study);
   if(refusal!=null)return Outcome.unavailable(refusal);
   String jti=UUID.randomUUID().toString();
   return new Outcome(true,"pacs_launch_ready",Optional.of(viewer+"?requestType=STUDY&studyUID="+study.studyInstanceUid()+"&access_token="+token(actor,study,key,jti)),Optional.of(jti));
  }catch(InterruptedException e){Thread.currentThread().interrupt();return Outcome.unavailable("pacs_unavailable");}
  catch(IOException|GeneralSecurityException|RuntimeException e){return Outcome.unavailable("pacs_unavailable");}
 }

 /** Null when the PACS holds this study for this request and patient. The Patient ID and Accession Number are compared from the answer and never put in the address. */
 private String verifyStudy(String bearer,StudyReference study)throws IOException,InterruptedException{
  String base=dicomweb.toString();
  var request=HttpRequest.newBuilder(URI.create((base.endsWith("/")?base:base+"/")+"studies?StudyInstanceUID="+study.studyInstanceUid()+"&limit=2")).timeout(TIMEOUT)
   .header("Authorization","Bearer "+bearer).header("Accept","application/dicom+json").header("Cache-Control","no-cache").GET().build();
  var response=http.send(request,HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofByteArray(),MAX_BODY));
  if(response.statusCode()==204)return "pacs_study_not_found";
  if(Set.of(401,403).contains(response.statusCode()))return "pacs_credential_refused";
  String type=response.headers().firstValue("Content-Type").orElse("").split(";",2)[0].strip().toLowerCase(Locale.ROOT);
  if(response.statusCode()!=200||!Set.of("application/dicom+json","application/json").contains(type))return "pacs_unavailable";
  var studies=ImagingJson.parseDicomArray(response.body());
  if(studies.isEmpty())return "pacs_study_not_found";
  if(studies.size()!=1||!(studies.get(0) instanceof Map<?,?> found)||!study.studyInstanceUid().equals(value(found,"0020000D"))
     ||!study.accessionNumber().equals(value(found,"00080050"))||!samePatient(study,value(found,"00100020"),value(found,"00100021")))return "pacs_study_mismatch";
  return null;
 }
 /** The Medicuria patient UUID, or the approved identifier of this PACS's issuer. A study that names another issuer is never matched to an approved identifier. */
 private boolean samePatient(StudyReference study,String patientId,String studyIssuer){
  if(study.patientId().toString().equalsIgnoreCase(patientId))return true;
  if(patientIdIssuer==null||!(studyIssuer.isEmpty()||studyIssuer.equals(patientIdIssuer)))return false;
  String approved=study.externalIds().get(patientIdIssuer);
  return approved!=null&&approved.equals(patientId);
 }
 private static String value(Map<?,?> dataset,String tag){
  return dataset.get(tag) instanceof Map<?,?> element&&element.get("Value") instanceof List<?> values&&values.size()==1&&values.get(0) instanceof String s?s.strip():"";
 }

 private String token(TrustedAccessContext actor,StudyReference study,RSAPrivateKey key,String jti)throws GeneralSecurityException{
  long now=clock.instant().getEpochSecond();
  Map<String,Object> header=new LinkedHashMap<>(),claims=new LinkedHashMap<>();
  header.put("alg","RS256");header.put("typ","JWT");header.put("kid",actor.facilityId().toString());
  claims.put("iss",issuer);claims.put("aud",audience);claims.put("sub",actor.actorId().toString());claims.put("jti",jti);
  claims.put("iat",now);claims.put("nbf",now);claims.put("exp",now+launchSeconds);claims.put("scope","invoke-image-display");claims.put("study_uid",study.studyInstanceUid());
  String input=b64(ImagingJson.render(header).getBytes(StandardCharsets.UTF_8))+"."+b64(ImagingJson.render(claims).getBytes(StandardCharsets.UTF_8));
  var signature=Signature.getInstance("SHA256withRSA");signature.initSign(key);signature.update(input.getBytes(StandardCharsets.US_ASCII));
  return input+"."+b64(signature.sign());
 }
 private static String b64(byte[] bytes){return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);}
}
