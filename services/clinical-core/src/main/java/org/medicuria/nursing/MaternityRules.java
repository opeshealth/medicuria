package org.medicuria.nursing;

import java.math.BigDecimal;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.medicuria.nursing.NursingDb.Refused;

/**
 * Pure validation and vocabulary rules for the maternity records (V524). No I/O: unit-tested in MaternityRulesTest.
 * The same limits are CHECK constraints in V524, so the database refuses what this class would refuse.
 */
public final class MaternityRules {
 private MaternityRules(){}
 public static final List<String> BLOOD_GROUPS=List.of("O+","O-","A+","A-","B+","B-","AB+","AB-");
 public static final List<String> HIV=List.of("NEGATIVE","POSITIVE","NOT_TESTED");
 public static final List<String> MEMBRANES=List.of("INTACT","RUPTURED_CLEAR","RUPTURED_MECONIUM");
 public static final List<String> MODES=List.of("NORMAL","ASSISTED","CAESAREAN");
 public static final List<String> OUTCOMES=List.of("LIVE_BIRTH","STILLBIRTH");
 /** Female or male only (owner decision 13 December 2026). */
 public static final List<String> SEXES=List.of("F","M");
 /** Newborn care items as drawn (V900 CHECK constraint holds the same list). */
 public static final List<String> NEWBORN_CARE=List.of("VITAMIN_K","EYE_CARE","BREASTFEEDING","BCG","POLIO_0","HEPATITIS_B");
 private static final Pattern BP=Pattern.compile("^\\s*([0-9]{2,3})\\s*/\\s*([0-9]{2,3})\\s*$");

 /** The value of a closed list, accepting the drawn words ("Live birth") as well as the code. Refuses with the given code. */
 public static String oneOf(String raw,List<String> allowed,String code){
  if(raw==null)throw new Refused(code);
  String v=raw.strip().toUpperCase(Locale.ROOT).replace(' ','_').replace(",","");
  if(allowed.contains(v))return v;
  if(allowed.contains(raw.strip()))return raw.strip();
  throw new Refused(code);
 }
 public static int range(long v,int lo,int hi,String code){if(v<lo||v>hi)throw new Refused(code);return (int)v;}
 /** "120/80" to {systolic, diastolic}; systolic must exceed diastolic. */
 public static int[] bloodPressure(String raw){
  if(raw==null)throw new Refused("invalid_blood_pressure");
  Matcher m=BP.matcher(raw);
  if(!m.matches())throw new Refused("invalid_blood_pressure");
  int s=Integer.parseInt(m.group(1)),d=Integer.parseInt(m.group(2));
  if(s<40||s>300||d<20||d>200||s<=d)throw new Refused("invalid_blood_pressure");
  return new int[]{s,d};
 }
 /** Cervical dilation from 0 to 10 cm, at most one decimal. */
 public static BigDecimal dilation(Number n){
  if(n==null)throw new Refused("invalid_dilation");
  BigDecimal v=new BigDecimal(n.toString());
  if(v.signum()<0||v.compareTo(BigDecimal.TEN)>0||v.scale()>1)throw new Refused("invalid_dilation");
  return v;
 }
 /** A free-text entry that must be present (caesarean indication, check after birth). */
 public static String requiredNote(String raw,int max){
  String t=note(raw,max);
  if(t==null)throw new Refused("invalid_note");
  return t;
 }
 /** Free text without control characters; empty text becomes null. Refuses text that is too long and never cuts it. */
 public static String note(String raw,int max){
  if(raw==null)return null;
  String t=raw.strip();
  if(t.isEmpty())return null;
  if(t.length()>max||t.chars().anyMatch(ch->(ch<0x20&&ch!='\n')||ch==0x7f))throw new Refused("invalid_note");
  return t;
 }
 /** The partograph alert, as V524's guard recomputes it from the settings in force. */
 public static boolean alert(int fetalHeartRate,int contractionsPer10,int fhrLow,int fhrHigh,int maxContractions){
  return fetalHeartRate<fhrLow||fetalHeartRate>fhrHigh||contractionsPer10>maxContractions;
 }
 /** "Check the mother now" (V901 guard recomputes the same): blood loss at or above the facility limit, or an incomplete placenta. */
 public static boolean motherAlert(int bloodLossMl,boolean placentaComplete,int bloodLossAlertMl){
  return motherAlert(bloodLossMl,placentaComplete,true,bloodLossAlertMl);
 }
 /** With several babies: the blood loss of the whole labour, and the placenta only once the last baby is born. */
 public static boolean motherAlert(int labourBloodLossMl,boolean placentaComplete,boolean lastBaby,int bloodLossAlertMl){
  return labourBloodLossMl>=bloodLossAlertMl||(lastBaby&&!placentaComplete);
 }
 /** Blood pressure outside the hospital's limits (V1242 guards recompute the same): below the low limit, or at or above a high one. */
 public static boolean pressureAlert(int systolic,int diastolic,int systolicLow,int systolicHigh,int diastolicHigh){
  return systolic<systolicLow||systolic>=systolicHigh||diastolic>=diastolicHigh;
 }
 public static void pressureSettings(long systolicLow,long systolicHigh,long diastolicHigh){
  range(systolicLow,50,120,"invalid_settings");range(systolicHigh,100,200,"invalid_settings");range(diastolicHigh,60,140,"invalid_settings");
  if(systolicLow>=systolicHigh)throw new Refused("invalid_settings");
 }
 /** Why a labour ends without a birth here (V1242 CHECK constraint holds the same list). */
 public static final List<String> CLOSE_REASONS=List.of("NOT_IN_LABOUR","TRANSFERRED_OUT","LEFT_HOSPITAL","DIED_BEFORE_DELIVERY","OPENED_IN_ERROR");
 /** Why a pregnancy ends without a birth recorded here (V1451 CHECK constraint holds the same list). */
 public static final List<String> PREGNANCY_CLOSE_REASONS=List.of("PREGNANCY_ENDED_EARLY","BORN_ELSEWHERE","FOLLOWED_ELSEWHERE","DIED","OPENED_IN_ERROR");
 /** The real time of something written up later: the given time, or now when none is given; never in the future. */
 public static java.time.Instant happenedAt(java.time.Instant given,java.time.Instant now,String code){
  if(given==null)return now;
  if(given.isAfter(now))throw new Refused(code);
  return given.truncatedTo(java.time.temporal.ChronoUnit.MICROS);
 }
 /** True when a page still shows the birth as first written although it was corrected since: confirming that would undo the correction. */
 static boolean staleNewborn(java.time.Instant bornAt,String sex,long weight,java.time.Instant firstBornAt,String firstSex,long firstWeight,java.time.Instant correctedBornAt,String correctedSex,Long correctedWeight){
  if(correctedBornAt==null)return false;
  boolean asFirst=bornAt.equals(firstBornAt)&&sex.equals(firstSex)&&weight==firstWeight;
  boolean asCorrected=bornAt.equals(correctedBornAt)&&sex.equals(correctedSex)&&weight==correctedWeight;
  return asFirst&&!asCorrected;
 }
 /** Second person (drawn flag "2"): the clerk who confirms is not the one who checked the tag, unless the hospital allows one person. */
 public static boolean secondPersonOk(java.util.UUID actor,java.util.UUID tagCheckedBy,boolean singlePersonAllowed){
  return singlePersonAllowed||!actor.equals(tagCheckedBy);
 }
 public static void settings(int fhrLow,int fhrHigh,int maxContractions){
  if(fhrLow<60||fhrLow>200||fhrHigh<60||fhrHigh>240||fhrLow>=fhrHigh||maxContractions<1||maxContractions>10)throw new Refused("invalid_settings");
 }
 /** Local baby record number, issued by the service, never typed in. */
 public static String recordNo(int year,long sequence){
  if(year<2000||year>9999||sequence<1||sequence>999_999_999L)throw new Refused("invalid_request");
  return "MAT-"+year+"-"+sequence;
 }
 /** A woman whose recorded sex is male cannot have a pregnancy; a sex not yet recorded (emergency arrival) is accepted. */
 public static void motherSex(String administrativeSex){
  if("male".equals(administrativeSex))throw new Refused("patient_not_female");
 }
}
