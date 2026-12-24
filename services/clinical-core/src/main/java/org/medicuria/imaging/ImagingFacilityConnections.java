package org.medicuria.imaging;

import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.function.Function;
import org.medicuria.security.TrustedAccessContext;

/**
 * The PACS and worklist connection of each facility: the approved PACS_CONNECTION version (V190), read for every call, so an approved change applies without a restart.
 * Without one, the deployment settings apply. Two persons are needed for a change, because the facility's credentials are sent to these addresses.
 * Credentials, the token issuer and the audience are never part of it. The database is released before the PACS or worklist server is called.
 */
public final class ImagingFacilityConnections implements ImagingPorts.PacsViewerPort {
 /** content key, deployment setting */
 private static final Map<String,String> KEYS=Map.of("viewerUrl","MEDICURIA_M12_PACS_VIEWER_URL","dicomwebUrl","MEDICURIA_M12_PACS_DICOMWEB_URL","patientIdIssuer","MEDICURIA_M12_PACS_PATIENT_ID_ISSUER",
  "launchSeconds","MEDICURIA_M12_PACS_LAUNCH_SECONDS","sessionSeconds","MEDICURIA_M12_PACS_SESSION_SECONDS","worklistUrl","MEDICURIA_M12_WORKLIST_URL","worklistZone","MEDICURIA_M12_WORKLIST_ZONE",
  "worklistStationAeTitles","MEDICURIA_M12_WORKLIST_STATION_AE_TITLES");
 private final Function<String,String> env;private final ImagingHttpHandler.ScopedConnections connections;private final UUID tenant;private final Clock clock;private final HttpClient http;

 public ImagingFacilityConnections(Function<String,String> env,ImagingHttpHandler.ScopedConnections connections,UUID tenant,Clock clock){
  this(env,connections,tenant,clock,HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).followRedirects(HttpClient.Redirect.NEVER).build());
 }
 ImagingFacilityConnections(Function<String,String> env,ImagingHttpHandler.ScopedConnections connections,UUID tenant,Clock clock,HttpClient http){
  this.env=env;this.connections=connections;this.tenant=tenant;this.clock=clock;this.http=http;
 }
 /** Checks a proposed set of addresses and times before it is stored: known names only, HTTPS only, and settings that need each other come together. */
 static boolean valid(Map<String,Object> content){
  if(content.isEmpty()||!KEYS.keySet().containsAll(content.keySet()))return false;
  if(content.containsKey("viewerUrl")!=content.containsKey("dicomwebUrl")||content.containsKey("worklistUrl")!=content.containsKey("worklistZone"))return false;
  for(var e:content.entrySet())try{
   switch(e.getKey()){
    case "launchSeconds"->{if(!(e.getValue() instanceof Long n)||n<30||n>300)return false;}
    case "sessionSeconds"->{if(!(e.getValue() instanceof Long n)||n<60||n>900)return false;}
    case "worklistZone"->ZoneId.of((String)e.getValue());
    case "patientIdIssuer"->{if(!((String)e.getValue()).matches("[A-Za-z0-9][A-Za-z0-9 ._:-]{0,63}"))return false;}
    case "worklistStationAeTitles"->{if(!content.containsKey("worklistUrl"))return false;DicomModalityWorklist.stations((String)e.getValue());}
    default->{if(((String)e.getValue()).length()>500)return false;M02AppointmentReader.https((String)e.getValue());}
   }
  }catch(ClassCastException|NullPointerException|DateTimeException|IllegalArgumentException x){return false;}
  return true;
 }
 /** An approved version replaces every connection setting together, so an address it leaves out is off and never falls back to the deployment value. */
 private Function<String,String> settings(TrustedAccessContext a){
  String json=null;
  try(Connection c=connections.forActor(a).open()){
   try(var s=c.prepareStatement("SELECT content::text FROM imaging_config_items WHERE config_kind='PACS_CONNECTION' AND config_key='default' AND status='ACTIVE'")){
    s.setQueryTimeout(5);try(var r=s.executeQuery()){if(r.next())json=r.getString(1);}
   }finally{c.rollback();}
  }catch(SQLException e){throw new ImagingRefusal("connection_settings_unavailable");}
  if(json==null)return env;
  Map<String,Object> content=ImagingJson.parseObject(json.getBytes(StandardCharsets.UTF_8));
  Map<String,String> chosen=new HashMap<>();
  KEYS.forEach((k,name)->chosen.put(name,content.get(k)==null?null:content.get(k).toString()));
  return name->chosen.containsKey(name)?chosen.get(name):env.apply(name);
 }
 int sessionSeconds(TrustedAccessContext a,int deployment){
  String value=settings(a).apply("MEDICURIA_M12_PACS_SESSION_SECONDS");
  return value==null?deployment:Math.clamp(Integer.parseInt(value),60,900);
 }
 @Override public Outcome launch(TrustedAccessContext actor,StudyReference study){
  if(actor==null||!tenant.equals(actor.tenantId()))return Outcome.unavailable("pacs_adapter_not_configured");
  IhePacsViewer viewer;
  try{viewer=new IhePacsViewer(settings(actor),tenant,clock,http);}
  catch(ImagingRefusal e){return Outcome.unavailable(e.code());}
  catch(IllegalArgumentException e){return Outcome.unavailable("pacs_adapter_not_configured");}
  return viewer.launch(actor,study);
 }
 /** Tells the settings screen only whether each secret file is there, never what is in it. */
 @Override public Map<String,Boolean> credentials(TrustedAccessContext a){
  Map<String,Boolean> out=new LinkedHashMap<>();
  String pacs=env.apply("MEDICURIA_M12_PACS_CREDENTIAL_DIR"),worklist=env.apply("MEDICURIA_M12_WORKLIST_CREDENTIAL_DIR");
  out.put("archiveToken",present(pacs,a.facilityId()+".token"));out.put("launchKey",present(pacs,a.facilityId()+".pem"));out.put("worklistToken",present(worklist,a.facilityId()+".worklist-token"));
  return out;
 }
 private static boolean present(String directory,String name){return directory!=null&&Files.isReadable(Path.of(directory).resolve(name));}

 public ImagingPorts.ModalityWorklistPort worklist(){
  return new ImagingPorts.ModalityWorklistPort(){
   private DicomModalityWorklist server(TrustedAccessContext a){
    if(a==null||!tenant.equals(a.tenantId()))throw new ImagingRefusal("worklist_adapter_not_configured");
    try{return new DicomModalityWorklist(settings(a),tenant,http);}catch(IllegalArgumentException e){throw new ImagingRefusal("worklist_adapter_not_configured");}
   }
   @Override public void publish(TrustedAccessContext a,WorklistEntry entry){server(a).publish(a,entry);}
   @Override public void withdraw(TrustedAccessContext a,UUID request){server(a).withdraw(a,request);}
  };
 }
}
