package org.medicuria.operations.api;

import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * OPS-ROOT-owned read of the facility letterhead identity (the drawn universal letterhead, 0-letterhead.html):
 * the M29 facility profile (hospital name, address, telephone, e-mail, seal or logo) and the registered
 * tax-number/authorisation settings. Billing (M19) prints through this reader instead of querying the
 * OPS-ROOT-owned tables itself (module boundaries: a module uses another only through its api/root surface).
 * A failure to read the optional profile or settings never blocks an official copy: every value stays null
 * and the caller's template identity still prints.
 */
public final class FacilityBranding {
 private FacilityBranding(){}

 /** nameFr: the French name of the print settings; null when the hospital has given none. */
 public record Values(String name,String nameFr,String address,String phone,String email,String emblem,String taxNumber,String authorisationNumber){
  /** The name on a copy in this language ("en", "fr"; "bi" has the first name in English). */
  public String nameIn(String locale){return "fr".equals(locale)&&nameFr!=null?nameFr:name;}
 }

 /**
  * The name, address, contacts, seal or logo and official numbers of this hospital for a printed document. The newest profile first, then the
  * settings for a number the profile lacks. What is set nowhere is null. Call inside the scoped transaction.
  */
 public static Values read(JdbcTemplate jdbc,UUID cell,UUID facility){
  String name=null,address=null,phone=null,email=null,emblem=null,tax=null,auth=null;
  try{
   var rows=jdbc.queryForList("SELECT hospital_name,address,phone,email,logo_media_type,logo_base64,seal_media_type,seal_base64,tax_number,authorisation_number FROM medicuria_operations.facility_profile_versions WHERE cell_id=? AND facility_id=? ORDER BY version DESC LIMIT 1",cell,facility);
   if(!rows.isEmpty()){
    var r=rows.getFirst();
    name=txt(r.get("hospital_name"));address=txt(r.get("address"));phone=txt(r.get("phone"));email=txt(r.get("email"));
    tax=txt(r.get("tax_number"));auth=txt(r.get("authorisation_number"));
    emblem=imgUri(r.get("seal_media_type"),r.get("seal_base64"),Set.of("image/png"),88000);
    if(emblem==null)emblem=imgUri(r.get("logo_media_type"),r.get("logo_base64"),Set.of("image/png","image/jpeg"),24000);
   }
  }catch(RuntimeException ignored){ /* no profile readable: the caller's template identity still prints */ }
  try{
   for(var r:jdbc.queryForList("SELECT setting_key,value::text AS v FROM medicuria_operations.facility_settings WHERE cell_id=? AND facility_id=? AND ((module_id='M29' AND setting_key IN('taxNumber','authorisationNumber')) OR (module_id='M19' AND setting_key IN('issuer_tax_id','issuer_authorisation_no')))",cell,facility)){
    String val=jsonText(r.get("v")==null?null:String.valueOf(r.get("v")));
    String k=String.valueOf(r.get("setting_key"));
    if(val!=null&&!val.isBlank()){if("taxNumber".equals(k)||"issuer_tax_id".equals(k)){if(tax==null)tax=val;}else if(auth==null)auth=val;}
   }
  }catch(RuntimeException ignored){ /* settings are optional: the template tax identifier still prints */ }
  String nameFr=null;
  try{
   var rows=jdbc.queryForList("SELECT branding->>'nameFr' AS name_fr FROM medicuria_operations.m31_print_settings WHERE cell_id=? AND facility_id=? ORDER BY settings_version DESC LIMIT 1",cell,facility);
   if(!rows.isEmpty())nameFr=txt(rows.getFirst().get("name_fr"));
  }catch(RuntimeException ignored){ /* print settings are optional: the name of the profile prints */ }
  return new Values(name,nameFr,address,phone,email,emblem,tax,auth);
 }

 private static String txt(Object o){if(o==null)return null;String s=String.valueOf(o).strip();return s.isEmpty()?null:s;}

 /** A data URI for a stored profile image, only for an accepted media type and well-formed base64 within the profile's own size bound. */
 private static String imgUri(Object media,Object data,Set<String> types,int max){
  String m=txt(media),d=txt(data);
  if(m==null||d==null||!types.contains(m)||d.length()>max||!d.matches("[A-Za-z0-9+/]+={0,2}"))return null;
  return "data:"+m+";base64,"+d;
 }

 /** A facility_settings value as stored (JSON text): the string itself, or null for JSON null / blank. */
 private static String jsonText(String v){
  if(v==null)return null;
  String s=v.strip();
  if(s.equals("null")||s.isEmpty())return null;
  if(s.length()>=2&&s.startsWith("\"")&&s.endsWith("\"")){
   StringBuilder b=new StringBuilder();
   for(int i=1;i<s.length()-1;i++){
    char ch=s.charAt(i);
    if(ch=='\\'&&i+1<s.length()-1){char n=s.charAt(++i);b.append(n=='n'?'\n':n);}
    else b.append(ch);
   }
   return b.toString().strip().isEmpty()?null:b.toString();
  }
  return s;
 }
}
