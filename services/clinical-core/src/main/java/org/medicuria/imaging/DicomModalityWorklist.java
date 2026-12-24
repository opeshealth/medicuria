package org.medicuria.imaging;

import java.io.IOException;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.function.Function;
import java.util.regex.Pattern;
import org.medicuria.security.TrustedAccessContext;

/**
 * Writes one DICOM Modality Worklist entry (PS3.4 Annex K, IHE RAD-5 scheduled procedure step) to the facility's worklist server through the REST interface of the Orthanc worklist
 * plugin 0.9 or later: PUT and DELETE /worklists/{id}. The id is the imaging request id, so a repeated call replaces the same entry and an unanswered call can be repeated safely.
 * The credential ({facility}.worklist-token) is re-read for every call. Missing or malformed settings leave the refusing adapter in place. Nothing here logs an address, credential or patient.
 */
public final class DicomModalityWorklist implements ImagingPorts.ModalityWorklistPort {
 private static final String PREFIX="MEDICURIA_M12_WORKLIST_";
 private static final List<String> KEYS=List.of("URL","CREDENTIAL_DIR","ZONE");
 private static final Duration TIMEOUT=Duration.ofSeconds(4);
 private static final Pattern BEARER=Pattern.compile("^[A-Za-z0-9._~+/-]{16,8192}=*$");
 private static final DateTimeFormatter DATE=DateTimeFormatter.ofPattern("yyyyMMdd"),TIME=DateTimeFormatter.ofPattern("HHmmss");
 private final Map<String,String> stations;
 private final UUID tenant;private final String base,patientIdIssuer;private final Path credentials;private final ZoneId zone;private final HttpClient http;

 DicomModalityWorklist(Function<String,String> env,UUID tenant,HttpClient http){
  this.tenant=Objects.requireNonNull(tenant);this.http=Objects.requireNonNull(http);
  if(http.followRedirects()!=HttpClient.Redirect.NEVER)throw new IllegalArgumentException("redirects");
  String url=M02AppointmentReader.https(required(env,"URL")).toString();
  base=url.endsWith("/")?url:url+"/";
  credentials=Path.of(required(env,"CREDENTIAL_DIR"));
  if(!credentials.isAbsolute())throw new IllegalArgumentException("credential directory");
  try{zone=ZoneId.of(required(env,"ZONE"));}catch(DateTimeException e){throw new IllegalArgumentException("zone");}
  patientIdIssuer=env.apply("MEDICURIA_M12_PACS_PATIENT_ID_ISSUER");
  stations=stations(env.apply(PREFIX+"STATION_AE_TITLES"));
 }
 private static final Pattern STATION=Pattern.compile("([A-Za-z0-9][A-Za-z0-9._:-]{0,79})=([A-Za-z0-9_.-](?:[A-Za-z0-9 _.-]{0,14}[A-Za-z0-9_.-])?)");
 /**
  * The AE title of the scanner at each booked station: "station=AE_TITLE" pairs separated by commas, at most 64 (DICOM PS3.5 AE: 16 characters, no backslash or
  * control character; the subset accepted here also avoids leading and trailing spaces). A station without an entry is sent without one. Throws on a bad value.
  */
 static Map<String,String> stations(String value){
  if(value==null||value.isBlank())return Map.of();
  Map<String,String> out=new LinkedHashMap<>();
  for(String pair:value.split(",",-1)){
   var m=STATION.matcher(pair.strip());
   if(!m.matches()||out.put(m.group(1),m.group(2))!=null||out.size()>64)throw new IllegalArgumentException("station AE titles");
  }
  return Map.copyOf(out);
 }
 public static ImagingPorts.ModalityWorklistPort configured(Function<String,String> env,UUID tenant){
  if(KEYS.stream().allMatch(k->env.apply(PREFIX+k)==null))return new ImagingPorts.RefusingModalityWorklistPort();
  try{return new DicomModalityWorklist(env,tenant,HttpClient.newBuilder().connectTimeout(TIMEOUT).followRedirects(HttpClient.Redirect.NEVER).build());}
  catch(IllegalArgumentException e){
   System.getLogger(DicomModalityWorklist.class.getName()).log(System.Logger.Level.WARNING,"M12 modality worklist configuration invalid; examinations are not sent to the scanners");
   return new ImagingPorts.RefusingModalityWorklistPort();
  }
 }
 private static String required(Function<String,String> env,String key){
  String value=env.apply(PREFIX+key);
  if(value==null||value.isBlank())throw new IllegalArgumentException("missing configuration");
  return value;
 }

 /** One text value: DICOM separators and control characters are replaced, and the value is cut to the length of its VR. */
 static String text(String value,int max){
  var out=new StringBuilder();
  value.strip().codePoints().map(ch->Character.isISOControl(ch)||ch=='\\'||ch=='^'||ch=='='?' ':ch).limit(max).forEach(out::appendCodePoint);
  return out.toString().strip();
 }
 /**
  * The entry a scanner reads. Dates and times are in the hospital's own time zone. The patient number is the external one with its issuer when there is
  * one, else the internal one.
  */
 Map<String,Object> tags(WorklistEntry e){
  var at=e.scheduledAt().atZone(zone);
  Map<String,Object> step=new LinkedHashMap<>(),out=new LinkedHashMap<>();
  step.put("Modality",e.modalityCode());
  step.put("ScheduledProcedureStepStartDate",DATE.format(at));step.put("ScheduledProcedureStepStartTime",TIME.format(at));
  step.put("ScheduledProcedureStepID",e.accessionNumber());
  step.put("ScheduledProcedureStepDescription",text(e.procedureDisplay(),64));
  step.put("ScheduledStationName",text(e.resourceRef(),16));
  String ae=stations.get(e.resourceRef());
  if(ae!=null)step.put("ScheduledStationAETitle",ae);
  out.put("SpecificCharacterSet","ISO_IR 192");
  out.put("AccessionNumber",e.accessionNumber());
  String external=patientIdIssuer==null?null:e.externalIds().get(patientIdIssuer);
  out.put("PatientID",external==null?e.patientId().toString():external);
  if(external!=null)out.put("IssuerOfPatientID",patientIdIssuer);
  // The registered name has no family/given structure, so it is sent as one component of the PN value.
  String name=e.patientName()==null?"":text(e.patientName(),64);
  out.put("PatientName",name.isEmpty()?"UNKNOWN":name);
  out.put("PatientBirthDate",e.birthDate()==null?"":DATE.format(e.birthDate()));
  // DICOM Type 2: present always; M or F, empty when no sex is recorded (never O or another invented value).
  out.put("PatientSex",org.medicuria.registration.RegistrationDraft.AdministrativeSex.dicomOf(e.patientSex()));
  out.put("RequestedProcedureID",e.accessionNumber());
  out.put("RequestedProcedureDescription",text(e.procedureDisplay(),64));
  // The study reference the scanner stores the images under (0020,000D, Type 1 in the Requested Procedure module). Acquisition takes the same value, so nobody types it.
  out.put("StudyInstanceUID",ImagingJdbc.studyUidFor(e.requestId()));
  out.put("ScheduledProcedureStepSequence",List.of(step));
  return out;
 }
 @Override public void publish(TrustedAccessContext actor,WorklistEntry entry){
  byte[] body=ImagingJson.render(Map.of("Tags",tags(entry),"Force",false)).getBytes(StandardCharsets.UTF_8);
  if(send(actor,entry.requestId(),HttpRequest.newBuilder().header("Content-Type","application/json").PUT(HttpRequest.BodyPublishers.ofByteArray(body)))!=200)throw new ImagingRefusal("worklist_unavailable");
 }
 @Override public void withdraw(TrustedAccessContext actor,UUID requestId){
  int status=send(actor,requestId,HttpRequest.newBuilder().DELETE());
  if(status!=200&&status!=404)throw new ImagingRefusal("worklist_unavailable");
 }
 /** The token is read again at every call, so a replaced token works at once. The address of the server never goes to the log. */
 private int send(TrustedAccessContext actor,UUID id,HttpRequest.Builder request){
  if(actor==null||!tenant.equals(actor.tenantId()))throw new ImagingRefusal("worklist_adapter_not_configured");
  String bearer;
  try(var in=Files.newInputStream(credentials.resolve(actor.facilityId()+".worklist-token"))){bearer=new String(in.readNBytes(8193),StandardCharsets.US_ASCII).strip();}
  catch(IOException e){throw new ImagingRefusal("worklist_credential_unavailable");}
  if(!BEARER.matcher(bearer).matches())throw new ImagingRefusal("worklist_credential_unavailable");
  try{
   var answer=http.send(request.uri(URI.create(base+"worklists/"+id)).timeout(TIMEOUT).header("Authorization","Bearer "+bearer).header("Accept","application/json").build(),HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofByteArray(),16384));
   if(answer.statusCode()==401||answer.statusCode()==403)throw new ImagingRefusal("worklist_credential_refused");
   return answer.statusCode();
  }catch(InterruptedException e){Thread.currentThread().interrupt();throw new ImagingRefusal("worklist_unavailable");}
  catch(IOException e){throw new ImagingRefusal("worklist_unavailable");}
 }
}
