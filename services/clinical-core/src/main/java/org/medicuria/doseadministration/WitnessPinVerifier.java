package org.medicuria.doseadministration;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.CharBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Arrays;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;
import org.medicuria.safety.SafetyRefused;

/**
 * The bedside witness PIN check (nurse drawing, Medication round, 13 December 2026). [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 *
 * <p>M09 never checks a PIN itself. It asks the staff sign-in service (identity deployable, module M33s) over its back channel,
 * POST /internal/verify-witness (contracts/openapi/medicuria-staff-signin-v1.yaml), which uses the SAME verifier, the SAME failure counter and the SAME
 * lockout as PIN sign-in: a wrong PIN here counts toward the witness account's lockout, so this check cannot be used to guess PINs.
 * The answer is the witness's user_ref (the sub of their sessions, which is their actor id here), or a refusal that never says why.
 *
 * <p>The PIN is a char array, wiped after the call; it is never logged, put in an exception, a record, a hash or an audit entry.
 */
public interface WitnessPinVerifier {
 /** The witness's actor id when the staff ID and PIN are theirs; empty for any refusal (unknown ID, wrong PIN, locked account, PIN not set, too many checks). Throws witness_pin_unavailable when the service cannot answer. */
 Optional<UUID> verify(String typedStaffId,char[] pin);

 /** No back channel configured: every bedside witness is refused as unavailable (503), the witness-from-own-queue path still works. */
 WitnessPinVerifier UNCONFIGURED=(id,pin)->{if(pin!=null)Arrays.fill(pin,'\0');throw new SafetyRefused("witness_pin_unavailable");};

 String URL_ENV="MEDICURIA_STAFF_SIGNIN_INTERNAL_URL",SECRET_FILE_ENV="MEDICURIA_M09_WITNESS_SECRET_FILE";

 /** From the deployment: the sign-in service's internal address and the witness secret file (32+ characters). Anything missing or invalid keeps UNCONFIGURED. */
 static WitnessPinVerifier configured(Map<String,String> env){
  String url=env.get(URL_ENV),file=env.get(SECRET_FILE_ENV);
  if(url==null||url.isBlank()||file==null||file.isBlank())return UNCONFIGURED;
  try{
   String secret=Files.readString(Path.of(file),StandardCharsets.UTF_8).strip();
   return new StaffSignin(URI.create(url.replaceAll("/+$","")+"/internal/verify-witness"),secret,HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).followRedirects(HttpClient.Redirect.NEVER).build());
  }catch(IOException|RuntimeException e){
   System.getLogger(WitnessPinVerifier.class.getName()).log(System.Logger.Level.WARNING,"M09 bedside witness check not configured correctly; bedside co-signature stays unavailable");
   return UNCONFIGURED;
  }
 }

 /** The HTTP client of the sign-in back channel. Form-encoded like /internal/unlock; the answer is read as the contract states and nothing else. */
 final class StaffSignin implements WitnessPinVerifier {
  private static final Pattern VERIFIED=Pattern.compile("^\\{\"result\":\"verified\",\"user_ref\":\"([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\"\\}$");
  private final URI target;private final String secret;private final HttpClient http;
  StaffSignin(URI target,String secret,HttpClient http){
   if(target==null||!("https".equals(target.getScheme())||"http".equals(target.getScheme()))||target.getUserInfo()!=null||target.getQuery()!=null||target.getFragment()!=null)throw new IllegalArgumentException("witness url");
   if(secret==null||secret.length()<32)throw new IllegalArgumentException("witness secret");
   this.target=target;this.secret=secret;this.http=http;
  }
  @Override public Optional<UUID> verify(String typedStaffId,char[] pin){
   char[] body=null;byte[] raw=null;
   try{
    if(typedStaffId==null||typedStaffId.length()>40||pin==null||pin.length==0||pin.length>32)return Optional.empty();
    body=form(typedStaffId,pin);
    var req=HttpRequest.newBuilder(target).timeout(Duration.ofSeconds(5)).header("Authorization","Bearer "+secret).header("Content-Type","application/x-www-form-urlencoded")
     .POST(HttpRequest.BodyPublishers.ofByteArray(raw=bytes(body))).build();
    HttpResponse<String> r=http.send(req,HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
    if(r.statusCode()==403)return Optional.empty();
    if(r.statusCode()!=200)throw new SafetyRefused("witness_pin_unavailable");
    var m=VERIFIED.matcher(r.body().strip());
    if(!m.matches())throw new SafetyRefused("witness_pin_unavailable");
    return Optional.of(UUID.fromString(m.group(1).toLowerCase(java.util.Locale.ROOT)));
   }catch(IOException e){throw new SafetyRefused("witness_pin_unavailable");}
   catch(InterruptedException e){Thread.currentThread().interrupt();throw new SafetyRefused("witness_pin_unavailable");}
   finally{Arrays.fill(pin==null?new char[0]:pin,'\0');if(body!=null)Arrays.fill(body,'\0');if(raw!=null)Arrays.fill(raw,(byte)0);}
  }
  /** staff_id=...&pin=... built in a char array so the PIN is never an immutable String here. */
  private static char[] form(String id,char[] pin){
   String head="staff_id="+URLEncoder.encode(id,StandardCharsets.UTF_8)+"&pin=";
   StringBuilder enc=new StringBuilder(pin.length*3);
   for(char c:pin){if((c>='0'&&c<='9')||(c>='A'&&c<='Z')||(c>='a'&&c<='z'))enc.append(c);else{byte[] b=String.valueOf(c).getBytes(StandardCharsets.UTF_8);for(byte x:b)enc.append('%').append(String.format("%02X",x&0xff));}}
   char[] out=new char[head.length()+enc.length()];
   head.getChars(0,head.length(),out,0);enc.getChars(0,enc.length(),out,head.length());
   for(int i=0;i<enc.length();i++)enc.setCharAt(i,'\0');
   return out;
  }
  private static byte[] bytes(char[] c){var bb=StandardCharsets.UTF_8.encode(CharBuffer.wrap(c));byte[] out=new byte[bb.remaining()];bb.get(out);if(bb.hasArray())Arrays.fill(bb.array(),(byte)0);return out;}
 }
}
