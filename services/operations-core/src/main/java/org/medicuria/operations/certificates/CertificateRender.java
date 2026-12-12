package org.medicuria.operations.certificates;

import java.util.*;
import static org.medicuria.operations.certificates.CertificateModels.*;

/**
 * Pure rendering of the M27 certificate printouts: escaping and EN/FR structural labels only. Issuer identity, legal notice and footer come
 * from the facility's approved template; no legal wording is written here. The document number and verification code are printed so a
 * paper copy can be checked against the stored copy.
 */
final class CertificateRender {
 private CertificateRender(){}
 static final List<String> DOC_CODES=List.of("M27-MCCD","M27-MEDCERT");
 private static final Map<String,String[]> L=new HashMap<>();
 static{
  put("M27-MCCD","Medical certificate of cause of death","Certificat médical de cause de décès");
  put("M27-MEDCERT","Medical certificate","Certificat médical");
  put("duplicate","DUPLICATE","DUPLICATA");put("documentNo","Document number","Numéro du document");
  put("verification","Verification code","Code de vérification");put("issuer","Issuer","Émetteur");
  put("decedent","Decedent reference","Référence du défunt");put("case","Mortuary case","Dossier mortuaire");
  put("version","Version","Version");put("amendment","Correction of an earlier version","Rectification d'une version antérieure");
  put("amendmentReason","Reason for correction","Motif de la rectification");
  put("deathAt","Date and time of death","Date et heure du décès");put("place","Place of death","Lieu du décès");
  put("placeDetail","Place details","Précisions sur le lieu");
  put("partI","Part I - Disease or condition leading directly to death, and antecedent causes",
   "Partie I - Maladie ou affection ayant directement provoqué le décès, et causes antécédentes");
  put("partII","Part II - Other significant conditions contributing to death","Partie II - Autres affections importantes ayant contribué au décès");
  put("interval","Interval from onset to death","Intervalle entre le début et le décès");put("icd","ICD-10 code","Code CIM-10");
  put("line_a","(a) Direct cause","(a) Cause directe");put("line_b","(b) Due to","(b) Due à");put("line_c","(c) Due to","(c) Due à");
  put("line_d","(d) Due to","(d) Due à");
  put("manner","Manner of death","Circonstances du décès");put("autopsyRequested","Autopsy requested","Autopsie demandée");
  put("autopsyPerformed","Autopsy performed","Autopsie pratiquée");put("pregnancy","Pregnancy status","État de grossesse");
  put("referral","Coroner or police referral required","Signalement au coroner ou à la police requis");
  put("referrals","Referral references","Références de signalement");
  put("certifier","Certifying doctor","Médecin certificateur");put("signedAt","Signed","Signé le");
  put("yes","Yes","Oui");put("no","No","Non");
  put("patient","Patient reference","Référence du patient");put("encounter","Encounter reference","Référence de la consultation");
  put("kind","Certificate","Certificat");put("from","From","Du");put("to","To","Au");put("days","Days","Jours");
  put("extension","Reason for a period over 90 days","Motif d'une durée supérieure à 90 jours");
  put("diagnosis","Diagnosis","Diagnostic");put("diagnosisWithheld","Diagnosis not disclosed","Diagnostic non communiqué");
  put("remarks","Remarks","Observations");put("employerCopy","Employer copy","Exemplaire employeur");put("patientCopy","Patient copy","Exemplaire patient");
  put("legal","Legal notice","Mention légale");
  put("place.HEALTH_FACILITY","Health facility","Établissement de santé");put("place.HOME","Home","Domicile");
  put("place.PUBLIC_PLACE","Public place","Lieu public");put("place.OTHER","Other","Autre");put("place.UNKNOWN","Unknown","Inconnu");
  put("manner.NATURAL","Natural (disease)","Naturelle (maladie)");put("manner.ACCIDENT","Accident","Accident");
  put("manner.SUICIDE","Intentional self-harm","Lésion auto-infligée intentionnelle");put("manner.HOMICIDE","Assault (homicide)","Agression (homicide)");
  put("manner.PENDING_INVESTIGATION","Pending investigation","En attente d'enquête");put("manner.UNKNOWN","Could not be determined","Indéterminée");
  put("pregnancy.NOT_APPLICABLE","Not applicable","Sans objet");put("pregnancy.NOT_PREGNANT","Not pregnant","Pas enceinte");
  put("pregnancy.PREGNANT_AT_DEATH","Pregnant at the time of death","Enceinte au moment du décès");
  put("pregnancy.WITHIN_42_DAYS","Pregnant within 42 days before death","Enceinte dans les 42 jours précédant le décès");
  put("pregnancy.DAYS_43_TO_1_YEAR","Pregnant 43 days to 1 year before death","Enceinte entre 43 jours et 1 an avant le décès");
  put("pregnancy.UNKNOWN","Unknown","Inconnu");
  put("kind.FIT_FOR_WORK","Fit for work","Apte au travail");put("kind.UNFIT_FOR_WORK","Unfit for work (sick leave)","Inapte au travail (arrêt maladie)");
  put("kind.ATTENDANCE","Attendance","Attestation de présence");
 }
 private static void put(String k,String en,String fr){L.put(k,new String[]{en,fr});}
 static String esc(Object o){
  if(o==null)return "";
  String s=String.valueOf(o);StringBuilder b=new StringBuilder(s.length()+8);
  for(char ch:s.toCharArray()){switch(ch){case '&'->b.append("&amp;");case '<'->b.append("&lt;");case '>'->b.append("&gt;");case '"'->b.append("&quot;");
   case '\''->b.append("&#39;");default->b.append(ch);}}
  return b.toString();
 }
 private static String str(Object o){return o==null?null:o.toString();}

 /** Snapshot stored with the printout: exactly what was printed. */
 static Map<String,Object> deathSnapshot(DeathCertificateView c){
  Map<String,Object> s=new LinkedHashMap<>();
  s.put("certificateId",str(c.certificateId()));s.put("caseId",str(c.caseId()));s.put("decedentRef",str(c.decedentRef()));
  s.put("versionNo",c.versionNo());s.put("previousCertificateId",str(c.previousCertificateId()));s.put("amendmentReason",c.amendmentReason());
  s.put("deathAt",str(c.deathAt()));s.put("placeOfDeath",c.placeOfDeath());s.put("placeDetail",c.placeDetail());s.put("manner",c.manner());
  List<Map<String,Object>> lines=new ArrayList<>();
  for(CauseLine l:c.causes()){Map<String,Object> m=new LinkedHashMap<>();m.put("text",l.text());m.put("interval",l.interval());m.put("icd10",l.icd10());lines.add(m);}
  s.put("partI",lines);s.put("partII",c.contributingConditions());
  s.put("autopsyRequested",c.autopsyRequested());s.put("autopsyPerformed",c.autopsyPerformed());s.put("pregnancyStatus",c.pregnancyStatus());
  s.put("referralRequired",c.referralRequired());
  List<String> refs=new ArrayList<>();for(var r:c.referrals())refs.add(r.authorityKind()+" "+r.referralRef());
  s.put("referrals",refs);s.put("certifierId",str(c.certifierId()));s.put("signedAt",str(c.signedAt()));s.put("contentSha256",c.contentSha256());
  return s;
 }
 /** The diagnosis is copied only when it is to be shown (patient copy, or the patient agreed to disclose it to the employer). */
 static Map<String,Object> medicalSnapshot(MedicalCertificateView c,boolean showDiagnosis){
  Map<String,Object> s=new LinkedHashMap<>();
  s.put("certificateId",str(c.certificateId()));s.put("patientRef",str(c.patientRef()));s.put("encounterRef",str(c.encounterRef()));
  s.put("kind",c.kind());s.put("validFrom",str(c.validFrom()));s.put("validTo",str(c.validTo()));s.put("days",c.days());
  s.put("extensionReason",c.extensionReason());s.put("showDiagnosis",showDiagnosis);
  if(showDiagnosis){s.put("diagnosisText",c.diagnosis());s.put("diagnosisIcd10",c.diagnosisIcd10());}
  s.put("remarks",c.remarks());s.put("certifierId",str(c.certifierId()));s.put("signedAt",str(c.signedAt()));s.put("contentSha256",c.contentSha256());
  return s;
 }
 @SuppressWarnings("unchecked")
 static String html(String code,String loc,Map<String,Object> t,Map<String,Object> s,UUID documentId,int copy){
  int i="fr".equals(loc)?1:0;
  java.util.function.Function<String,String> r=k->{String[] v=L.get(k);return v==null?k:v[i];};
  java.util.function.Function<String,String> l=k->esc(r.apply(k));
  StringBuilder h=new StringBuilder();
  h.append("<!doctype html><html lang=\"").append(esc(loc)).append("\"><head><meta charset=\"utf-8\"><title>").append(l.apply(code)).append("</title></head><body>");
  h.append("<article data-doc=\"").append(esc(code)).append("\" data-copy=\"").append(copy).append("\">");
  h.append("<header><p>").append(esc(t.get("issuer_name"))).append("</p>");
  if(t.get("issuer_address")!=null)h.append("<p>").append(esc(t.get("issuer_address"))).append("</p>");
  h.append("</header>");
  if(copy>1)h.append("<p><strong>").append(l.apply("duplicate")).append(" ").append(copy).append("</strong></p>");
  h.append("<h1>").append(l.apply(code)).append("</h1><dl>");
  if("M27-MCCD".equals(code)){
   kv(h,l,"decedent",s.get("decedentRef"));kv(h,l,"case",s.get("caseId"));kv(h,l,"version",s.get("versionNo"));
   if(s.get("previousCertificateId")!=null){kv(h,l,"amendment",s.get("previousCertificateId"));kv(h,l,"amendmentReason",s.get("amendmentReason"));}
   kv(h,l,"deathAt",s.get("deathAt"));kv(h,l,"place",r.apply("place."+s.get("placeOfDeath")));
   if(s.get("placeDetail")!=null)kv(h,l,"placeDetail",s.get("placeDetail"));
   h.append("</dl><h2>").append(l.apply("partI")).append("</h2><table><thead><tr><th></th><th></th><th>").append(l.apply("interval"))
    .append("</th><th>").append(l.apply("icd")).append("</th></tr></thead><tbody>");
   List<Map<String,Object>> lines=(List<Map<String,Object>>)s.get("partI");
   String[] keys={"line_a","line_b","line_c","line_d"};
   for(int n=0;n<lines.size();n++){
    var line=lines.get(n);
    h.append("<tr><th scope=\"row\">").append(l.apply(keys[n])).append("</th><td>").append(esc(line.get("text"))).append("</td><td>")
     .append(esc(line.get("interval"))).append("</td><td>").append(esc(line.get("icd10"))).append("</td></tr>");
   }
   h.append("</tbody></table><h2>").append(l.apply("partII")).append("</h2><p>").append(esc(s.get("partII"))).append("</p><dl>");
   kv(h,l,"manner",r.apply("manner."+s.get("manner")));
   kv(h,l,"autopsyRequested",r.apply(Boolean.TRUE.equals(s.get("autopsyRequested"))?"yes":"no"));
   kv(h,l,"autopsyPerformed",r.apply(Boolean.TRUE.equals(s.get("autopsyPerformed"))?"yes":"no"));
   kv(h,l,"pregnancy",r.apply("pregnancy."+s.get("pregnancyStatus")));
   kv(h,l,"referral",r.apply(Boolean.TRUE.equals(s.get("referralRequired"))?"yes":"no"));
   List<String> refs=(List<String>)s.get("referrals");
   if(refs!=null&&!refs.isEmpty())kv(h,l,"referrals",String.join(", ",refs));
  }else{
   boolean show=Boolean.TRUE.equals(s.get("showDiagnosis"));
   h.append("<p>").append(l.apply(show?"patientCopy":"employerCopy")).append("</p>");
   kv(h,l,"patient",s.get("patientRef"));
   if(s.get("encounterRef")!=null)kv(h,l,"encounter",s.get("encounterRef"));
   kv(h,l,"kind",r.apply("kind."+s.get("kind")));kv(h,l,"from",s.get("validFrom"));
   if(s.get("validTo")!=null){kv(h,l,"to",s.get("validTo"));kv(h,l,"days",s.get("days"));}
   if(s.get("extensionReason")!=null)kv(h,l,"extension",s.get("extensionReason"));
   if(show){
    String d=Objects.toString(s.get("diagnosisText"),"")+(s.get("diagnosisIcd10")==null?"":" ("+s.get("diagnosisIcd10")+")");
    kv(h,l,"diagnosis",d.isBlank()?"":d.strip());
   }else kv(h,l,"diagnosis",r.apply("diagnosisWithheld"));
   if(s.get("remarks")!=null)kv(h,l,"remarks",s.get("remarks"));
  }
  kv(h,l,"certifier",s.get("certifierId"));kv(h,l,"signedAt",s.get("signedAt"));
  h.append("</dl><footer>");
  if(t.get("legal_notice_text")!=null)h.append("<p data-legal=\"true\">").append(esc(t.get("legal_notice_text"))).append("</p>");
  if(t.get("footer_text")!=null)h.append("<p>").append(esc(t.get("footer_text"))).append("</p>");
  h.append("<p>").append(l.apply("documentNo")).append(": ").append(esc(documentId)).append("</p>");
  // the verification code is the first 16 characters of the stored copy's digest, which is only known after rendering: the page carries
  // the document number and the code is printed by the client from the stored copy's verificationCode.
  h.append("<p data-verify=\"").append(esc(documentId)).append("\">").append(l.apply("verification")).append("</p>");
  h.append("</footer></article></body></html>");
  return h.toString();
 }
 private static void kv(StringBuilder h,java.util.function.Function<String,String> l,String k,Object v){
  h.append("<dt>").append(l.apply(k)).append("</dt><dd>").append(esc(v)).append("</dd>");
 }
}
