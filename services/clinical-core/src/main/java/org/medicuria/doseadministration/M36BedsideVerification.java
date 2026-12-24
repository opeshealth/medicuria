package org.medicuria.doseadministration;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import java.util.regex.*;
import org.medicuria.doseadministration.DoseAdministrationModel.Coded;
import org.medicuria.doseadministration.DoseAdministrationPorts.*;
import org.medicuria.medication.M30Content;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * M09's bedside check over M36. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 * The scan reference is m36:{deviceId}:{readingId}. The reading must be an ACCEPTED product scan from an ACTIVE device (M36 has then checked the device model, the reviewed mapping and the clock), be recent, and belong to a
 * patient-device association that a second person verified and that is still open. That association gives the patient; the scanned GS1 GTIN gives the product and must equal the M30 product code of the ordered entry.
 * Anything missing, old or unreadable is UNKNOWN, which is never a pass. M36 carries no wristband image or text: confirming the wristband when the device is associated is the M36 verifier's act.
 */
final class M36BedsideVerification implements BedsideVerificationPort {
 static final String PREFIX="MEDICURIA_M09_DEVICES_";
 static final Set<String> PERMISSIONS=Set.of("m36:read");
 private static final String API="/api/v1/operations/M36/",U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern SCAN=Pattern.compile("^m36:("+U+"):("+U+")$");
 private static final Duration SKEW=Duration.ofSeconds(60);
 private final ServiceReader reader;private final M30Content content;private final String productCode;private final Duration maxAge;private final Clock clock;
 M36BedsideVerification(ServiceReader reader,M30Content content,String productCode,Duration maxAge,Clock clock){
  if(productCode==null||!productCode.matches("[A-Za-z0-9_.:/-]{1,80}")||maxAge.isNegative()||maxAge.isZero()||maxAge.compareTo(Duration.ofMinutes(15))>0)throw new IllegalArgumentException("bedside settings");
  this.reader=Objects.requireNonNull(reader);this.content=Objects.requireNonNull(content);this.productCode=productCode;this.maxAge=maxAge;this.clock=Objects.requireNonNull(clock);
 }
 /** Empty when no setting is present, or when any is invalid: the composition then keeps the refusing port. */
 static Optional<BedsideVerificationPort> configured(Map<String,String> env,M30Content content,UUID cell,UUID tenant,Clock clock){
  if(env.keySet().stream().noneMatch(k->k.startsWith(PREFIX)))return Optional.empty();
  try{
   return Optional.of(new M36BedsideVerification(new ServiceReader.Https(env,PREFIX,PERMISSIONS,cell,tenant,clock),content,ServiceReader.Https.required(env,PREFIX+"PRODUCT_OBSERVATION_CODE"),
    Duration.ofSeconds(Long.parseLong(ServiceReader.Https.required(env,PREFIX+"MAX_SCAN_AGE_SECONDS"))),clock));
  }catch(IllegalArgumentException|ArithmeticException e){
   System.getLogger(M36BedsideVerification.class.getName()).log(System.Logger.Level.WARNING,"M09 device configuration invalid; bedside verification stays unavailable");
   return Optional.empty();
  }
 }
 @Override public boolean scanIsSingleUse(){return true;}
 /** The order's content version is needed to find the product, so this form cannot decide. */
 @Override public Verdict verify(TrustedAccessContext a,UUID doseId,UUID patientId,String attestationRef,Coded medication){return Verdict.UNKNOWN;}
 @Override public Verdict verify(TrustedAccessContext a,DoseOrder order,String attestationRef){return attest(a,order,attestationRef).verdict();}
 private static final Attestation UNKNOWN=new Attestation(Verdict.UNKNOWN,null);
 /**
  * Accepts only a recent scan from an active device whose link to a patient was checked by a second person. Then it compares first the patient, then the
  * product code. Any doubt or outage is UNKNOWN, never a match.
  */
 @Override public Attestation attest(TrustedAccessContext a,DoseOrder order,String attestationRef){return attest(a,order,attestationRef,null);}
 @Override public Attestation attest(TrustedAccessContext a,DoseOrder order,String attestationRef,Duration facilityAge){
  Duration maxAge=facilityAge==null?this.maxAge:facilityAge;
  try{
   Matcher m=SCAN.matcher(attestationRef);
   if(!m.matches())return UNKNOWN;
   String device=m.group(1),reading=m.group(2);
   if(!"ACTIVE".equals(ContentJson.object(reader.get(a,API+"devices/"+device).orElseThrow()).get("state")))return UNKNOWN;
   var scan=find(a,"readings?status=ACCEPTED&deviceId="+device+"&limit=200","reading_id",reading);
   if(!device.equals(scan.get("device_id"))||!"ACCEPTED".equals(scan.get("status"))||!productCode.equals(scan.get("observation_code")))return UNKNOWN;
   Instant now=clock.instant(),at=Instant.parse((String)scan.get("device_time"));
   if(at.isBefore(now.minus(maxAge))||at.isAfter(now.plus(SKEW)))return UNKNOWN;
   var link=find(a,"associations?deviceId="+device+"&limit=200","association_id",(String)scan.get("association_id"));
   if(!"ACTIVE".equals(link.get("state"))||link.get("ends_at")!=null||link.get("verified_by")==null||link.get("verified_by").equals(link.get("created_by")))return UNKNOWN;
   if(!order.patientId().toString().equals(link.get("patient_ref")))return new Attestation(Verdict.PATIENT_MISMATCH,null);
   String scanned=gtin(((BigDecimal)scan.get("value_num")).toBigIntegerExact().toString());
   String ordered=M30DoseContent.entry(content,a,order.medication(),order.medicationVersion()).map(e->gtin(e.productCode())).orElse(null);
   if(scanned==null||ordered==null)return UNKNOWN;
   return scanned.equals(ordered)?new Attestation(Verdict.MATCH,Duration.between(now,at.plus(maxAge))):new Attestation(Verdict.PRODUCT_MISMATCH,null);
  }catch(RuntimeException e){return UNKNOWN;}
 }
 private Map<String,Object> find(TrustedAccessContext a,String path,String key,String id){
  Objects.requireNonNull(id);
  return ContentJson.objects(reader.get(a,API+path).orElseThrow()).stream().filter(x->id.equals(x.get(key))).findFirst().orElseThrow();
 }
 /** GS1 General Specifications: GTIN-8, -12, -13 and -14 compare as 14 digits, with a modulo-10 check digit. A numeric reading drops leading zeros, so they are restored here. Null when it is not a GTIN. */
 static String gtin(String digits){
  if(digits==null||!digits.matches("[0-9]{1,14}"))return null;
  String g="0".repeat(14-digits.length())+digits;
  int sum=0;
  for(int i=0;i<14;i++)sum+=(g.charAt(i)-'0')*(i%2==0?3:1);
  return sum%10==0&&!g.equals("0".repeat(14))?g:null;
 }
}
