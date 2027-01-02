package org.medicuria.imaging;

import com.sun.net.httpserver.*;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.security.interfaces.RSAPrivateCrtKey;
import java.security.spec.*;
import java.sql.*;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import java.util.function.Function;
import java.util.regex.Pattern;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.security.TrustedAccessContext;

/**
 * The check in front of the study viewer. The viewer gateway (deploy/pacs) sends every viewer request here first and forwards nothing to the viewer or the archive without an accepting answer.
 *   GET /api/v1/imaging/viewer-gate/redeem  the launch address itself: verifies the RS256 launch token of {@link IhePacsViewer}, uses its jti once (V188) and answers 303 with a viewer session cookie
 *   GET /api/v1/imaging/viewer-gate/check   the gateway's sub-request: verifies the cookie against the same row and allows reads of that one study only
 * The session is bound to the staff member, facility, patient and study of the launch, lasts at most 900 seconds and cannot be renewed: a new launch from M12-S05 is needed.
 * Refusals are one opaque 403. Tokens and cookies are never stored or logged. Closed while the module gate is closed.
 */
public final class ImagingViewerGate implements HttpHandler {
 static final String PATH="/api/v1/imaging/viewer-gate/",COOKIE="__Host-medicuria-viewer";
 private static final Pattern UID=Pattern.compile("^[0-9]+(\\.[0-9]+)*$"),SAFE_PATH=Pattern.compile("^/[A-Za-z0-9._~@+=,/-]*$"),UUID_TEXT=Pattern.compile("^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$");
 private final ImagingHttpHandler.ScopedConnections connections;private final ImagingModuleGate module;private final UUID tenant;private final Clock clock;
 private final Path credentials;private final String issuer,audience,viewerPath;private final int sessionSeconds;private final ImagingFacilityConnections facilities;
 private static final class Denied extends RuntimeException {Denied(){super(null,null,false,false);}}

 ImagingViewerGate(Function<String,String> env,ImagingHttpHandler.ScopedConnections connections,ImagingModuleGate module,UUID tenant,Clock clock){
  facilities=new ImagingFacilityConnections(env,connections,tenant,clock);this.connections=connections;this.module=module;this.tenant=tenant;this.clock=clock;
  String dir=env.apply("MEDICURIA_M12_PACS_CREDENTIAL_DIR");issuer=env.apply("MEDICURIA_M12_PACS_LAUNCH_ISSUER");audience=env.apply("MEDICURIA_M12_PACS_LAUNCH_AUDIENCE");
  if(dir==null||issuer==null||audience==null||issuer.isBlank()||audience.isBlank()||!Path.of(dir).isAbsolute())throw new IllegalArgumentException("launch settings");
  credentials=Path.of(dir);
  String path=env.apply("MEDICURIA_M12_PACS_VIEWER_PATH"),seconds=env.apply("MEDICURIA_M12_PACS_SESSION_SECONDS");
  viewerPath=path==null?"/viewer":path;
  if(!viewerPath.matches("/[A-Za-z0-9/_-]{1,60}"))throw new IllegalArgumentException("viewer path");
  sessionSeconds=seconds==null?900:Integer.parseInt(seconds);
  if(sessionSeconds<60||sessionSeconds>900)throw new IllegalArgumentException("session seconds");
 }
 /** Empty unless the launch settings are complete and valid; the route then answers 503 like every unconfigured seam. */
 public static HttpHandler configured(Function<String,String> env,ImagingHttpHandler.ScopedConnections connections,ImagingModuleGate module,UUID tenant,Clock clock){
  try{return new ImagingViewerGate(env,connections,module,tenant,clock);}
  catch(IllegalArgumentException e){org.medicuria.http.FailureLog.logFailure(e);return x->ClinicalResponse.send(x,503,ClinicalResponse.problem(503,module.open()?"pacs_adapter_not_configured":ImagingModuleGate.REFUSAL));}
 }
 public static boolean handles(String path){return path!=null&&path.startsWith(PATH);}

 private record Keys(RSAPrivateCrtKey signing,PublicKey verifying){}
 private Keys keys(UUID facility)throws IOException,GeneralSecurityException{
  String pem;try(var in=Files.newInputStream(credentials.resolve(facility+".pem"))){pem=new String(in.readNBytes(16384),StandardCharsets.US_ASCII).strip();}
  String begin="-----BEGIN PRIVATE KEY-----",end="-----END PRIVATE KEY-----";
  if(!pem.startsWith(begin)||!pem.endsWith(end))throw new Denied();
  var factory=KeyFactory.getInstance("RSA");
  var key=(RSAPrivateCrtKey)factory.generatePrivate(new PKCS8EncodedKeySpec(Base64.getMimeDecoder().decode(pem.substring(begin.length(),pem.length()-end.length()))));
  if(key.getModulus().bitLength()<2048)throw new Denied();
  return new Keys(key,factory.generatePublic(new RSAPublicKeySpec(key.getModulus(),key.getPublicExponent())));
 }
 private record Claims(UUID facility,UUID actor,UUID jti,String study,long issued,long expires){}
 /** Signature first; every claim afterwards. The key is the one of the facility named by kid, which only that facility's key can then prove. */
 private Claims verify(String token,String expectedAudience,String scope,long maxSeconds)throws IOException,GeneralSecurityException{
  if(token==null||token.length()>4096)throw new Denied();
  String[] part=token.split("\\.",-1);
  if(part.length!=3)throw new Denied();
  var header=ImagingJson.parseObject(Base64.getUrlDecoder().decode(part[0]));
  if(!"RS256".equals(header.get("alg"))||!(header.get("kid") instanceof String kid))throw new Denied();
  UUID facility=uuid(kid);
  var check=Signature.getInstance("SHA256withRSA");check.initVerify(keys(facility).verifying());check.update((part[0]+"."+part[1]).getBytes(StandardCharsets.US_ASCII));
  if(!check.verify(Base64.getUrlDecoder().decode(part[2])))throw new Denied();
  var c=ImagingJson.parseObject(Base64.getUrlDecoder().decode(part[1]));
  long now=clock.instant().getEpochSecond();
  if(!issuer.equals(c.get("iss"))||!expectedAudience.equals(c.get("aud"))||!scope.equals(c.get("scope"))||!(c.get("iat") instanceof Long iat)||!(c.get("nbf") instanceof Long nbf)||!(c.get("exp") instanceof Long exp)
     ||nbf>now||iat>now||exp<=now||exp-iat>maxSeconds||!(c.get("study_uid") instanceof String study)||study.length()>64||!UID.matcher(study).matches())throw new Denied();
  return new Claims(facility,uuid(c.get("sub")),uuid(c.get("jti")),study,iat,exp);
 }
 private static UUID uuid(Object v){if(!(v instanceof String s)||!UUID_TEXT.matcher(s).matches())throw new Denied();return UUID.fromString(s);}
 private TrustedAccessContext scope(Claims c){return new TrustedAccessContext(tenant,c.facility(),c.actor(),Set.of(),Set.of());}

 /** The redemption, its ledger entry and the session bound commit together. A second use of the same token finds no unused row. */
 private Claims redeem(String studyUid,String token)throws IOException,GeneralSecurityException,SQLException{
  Claims launch=verify(token,audience,"invoke-image-display",300);
  if(!launch.study().equals(studyUid))throw new Denied();
  Instant now=clock.instant(),until=now.plusSeconds(facilities.sessionSeconds(scope(launch),sessionSeconds));
  try(Connection c=connections.forActor(scope(launch)).open()){
   try{
    UUID request;
    try(var s=c.prepareStatement("UPDATE imaging_viewer_launches SET redeemed_at=?,session_expires_at=? WHERE launch_id=? AND actor_id=? AND study_instance_uid=? AND redeemed_at IS NULL AND expires_at>? AND issued_at<=? RETURNING request_id")){
     s.setTimestamp(1,Timestamp.from(now));s.setTimestamp(2,Timestamp.from(until));s.setObject(3,launch.jti());s.setObject(4,launch.actor());s.setString(5,launch.study());s.setTimestamp(6,Timestamp.from(now));s.setTimestamp(7,Timestamp.from(now.plusSeconds(1)));
     s.setQueryTimeout(5);
     try(var r=s.executeQuery()){if(!r.next())throw new Denied();request=r.getObject(1,UUID.class);}
    }
    ImagingJdbc.viewerOpened(c,scope(launch),module.requireAuthorizationReference(),request,launch.jti(),now);
    c.commit();
   }catch(SQLException|RuntimeException e){c.rollback();throw e;}
  }
  return new Claims(launch.facility(),launch.actor(),launch.jti(),launch.study(),now.getEpochSecond(),until.getEpochSecond());
 }
 /** The signed session kept in the browser: one person, one hospital, one study, until it expires. */
 private String sessionToken(Claims c)throws IOException,GeneralSecurityException{
  Map<String,Object> header=new LinkedHashMap<>(),claims=new LinkedHashMap<>();
  header.put("alg","RS256");header.put("typ","JWT");header.put("kid",c.facility().toString());
  claims.put("iss",issuer);claims.put("aud",audience+"/session");claims.put("sub",c.actor().toString());claims.put("jti",c.jti().toString());claims.put("iat",c.issued());claims.put("nbf",c.issued());claims.put("exp",c.expires());
  claims.put("scope","viewer-session");claims.put("study_uid",c.study());
  var b64=Base64.getUrlEncoder().withoutPadding();
  String input=b64.encodeToString(ImagingJson.render(header).getBytes(StandardCharsets.UTF_8))+"."+b64.encodeToString(ImagingJson.render(claims).getBytes(StandardCharsets.UTF_8));
  var sign=Signature.getInstance("SHA256withRSA");sign.initSign(keys(c.facility()).signing());sign.update(input.getBytes(StandardCharsets.US_ASCII));
  return input+"."+b64.encodeToString(sign.sign());
 }
 private void check(String cookie,String method,String target)throws IOException,GeneralSecurityException,SQLException{
  Claims session=verify(cookie,audience+"/session","viewer-session",900);
  if(!Set.of("GET","HEAD").contains(method==null?"":method)||!allowed(target,session.study()))throw new Denied();
  try(Connection c=connections.forActor(scope(session)).open()){
   try(var s=c.prepareStatement("SELECT 1 FROM imaging_viewer_launches WHERE launch_id=? AND actor_id=? AND study_instance_uid=? AND session_expires_at>?")){
    s.setObject(1,session.jti());s.setObject(2,session.actor());s.setString(3,session.study());s.setTimestamp(4,Timestamp.from(clock.instant()));s.setQueryTimeout(5);
    try(var r=s.executeQuery()){if(!r.next())throw new Denied();}
   }finally{c.rollback();}
  }
 }
 /**
  * Viewer program files are the same for everyone. Archive reads (any spelling of /dicom-web) must name exactly the launched study: in the path, or as the one StudyInstanceUID of a study search.
  * A path with percent-encoding, dot segments or doubled slashes is refused, so the gateway and the archive cannot read it differently from this check.
  */
 static boolean allowed(String target,String study){
  if(target==null||target.length()>4096)return false;
  int q=target.indexOf('?');
  String path=q<0?target:target.substring(0,q),query=q<0?"":target.substring(q+1);
  if(!SAFE_PATH.matcher(path).matches()||path.contains("..")||path.contains("//")||path.contains("/./")||path.endsWith("/."))return false;
  if(!path.toLowerCase(Locale.ROOT).startsWith("/dicom-web"))return true;
  String own="/dicom-web/studies/"+study;
  List<String> named=new ArrayList<>();
  for(String pair:query.isEmpty()?new String[0]:query.split("&",-1)){
   int eq=pair.indexOf('=');String name=eq<0?pair:pair.substring(0,eq);
   // An encoded name could hide a second study parameter; DICOMweb attribute names and keywords never need encoding.
   if(!name.matches("[A-Za-z0-9.]*"))return false;
   if(Set.of("studyinstanceuid","0020000d").contains(name.toLowerCase(Locale.ROOT)))named.add(eq<0?"":pair.substring(eq+1));
  }
  if(path.equals(own)||path.startsWith(own+"/"))return named.isEmpty()||named.equals(List.of(study));
  return path.equals("/dicom-web/studies")&&named.equals(List.of(study));
 }
 private static Map<String,String> query(String raw){
  Map<String,String> out=new HashMap<>();
  for(String pair:raw==null?new String[0]:raw.split("&",-1)){
   int eq=pair.indexOf('=');
   if(eq<1||out.put(pair.substring(0,eq),pair.substring(eq+1))!=null)throw new Denied();
  }
  return out;
 }
 private static String cookie(Headers h){
  List<String> found=new ArrayList<>();
  for(String line:h.getOrDefault("Cookie",List.of()))for(String part:line.split(";")){String p=part.strip();if(p.startsWith(COOKIE+"="))found.add(p.substring(COOKIE.length()+1));}
  if(found.size()!=1)throw new Denied();
  return found.get(0);
 }

 /**
  * Two calls: "redeem" changes the launch address, once, into a session cookie; "check" is asked by the proxy before every request to the archive. Every
  * doubt is a 403.
  */
 @Override public void handle(HttpExchange x)throws IOException{
  if(!module.open()){ClinicalResponse.send(x,503,ClinicalResponse.problem(503,ImagingModuleGate.REFUSAL));return;}
  if(!"GET".equals(x.getRequestMethod())){ClinicalResponse.send(x,405,ClinicalResponse.problem(405,"method_not_allowed"));return;}
  try{
   switch(x.getRequestURI().getRawPath()){
    case PATH+"redeem"->{
     var q=query(x.getRequestURI().getRawQuery());
     if(!q.keySet().equals(Set.of("requestType","studyUID","access_token"))||!"STUDY".equals(q.get("requestType")))throw new Denied();
     var session=redeem(q.get("studyUID"),q.get("access_token"));
     var h=x.getResponseHeaders();
     h.set("Set-Cookie",COOKIE+"="+sessionToken(session)+"; Path=/; Max-Age="+(session.expires()-session.issued())+"; Secure; HttpOnly; SameSite=Lax");
     h.set("Location",viewerPath+"?StudyInstanceUIDs="+session.study());
     ClinicalResponse.send(x,303,"{\"status\":\"viewer_session_open\"}");
    }
    case PATH+"check"->{
     var h=x.getRequestHeaders();
     var uri=h.get("X-Forwarded-Uri");
     if(uri==null||uri.size()!=1)throw new Denied();
     check(cookie(h),h.getFirst("X-Forwarded-Method"),uri.get(0));
     ClinicalResponse.send(x,200,"{\"status\":\"allowed\"}");
    }
    default->ClinicalResponse.send(x,404,ClinicalResponse.problem(404,"not_found"));
   }
  }catch(SQLException e){org.medicuria.http.FailureLog.logFailure(e);ClinicalResponse.send(x,503,ClinicalResponse.problem(503,"unavailable"));}
  catch(IOException|GeneralSecurityException|RuntimeException e){ClinicalResponse.send(x,403,ClinicalResponse.problem(403,"viewer_session_refused"));}
 }
}
