package org.medicuria.registration;
import java.time.*;import java.util.*;
/** P05-B0001: provisional intake, no invented name or birth date required. */
public record RegistrationDraft(String legalName, LocalDate dateOfBirth, Integer estimatedAgeYears,
  BirthInformation birthInformation, String language, boolean duplicateReviewCleared, AdministrativeSex administrativeSex) {
 public enum BirthInformation { KNOWN, ESTIMATED_AGE, UNKNOWN }
 /**
  * Administrative sex: male or female, nothing else (owner decision 2026-12-13: the platform has two sexes). Not yet recorded is not a sex: it is
  * a null {@code administrativeSex}, allowed only where a patient may be registered before their details are known (M03 emergency intake), or
  * where the facility switched off {@code workflowRules.registration.sex_required}. {@link #dicom()} gives the DICOM PatientSex (0010,0040) value.
  */
 public enum AdministrativeSex {
  MALE("male","M"), FEMALE("female","F");
  private final String code,dicom;
  AdministrativeSex(String code,String dicom){this.code=code;this.dicom=dicom;}
  public String code(){return code;}
  public String dicom(){return dicom;}
  /** Null (not recorded) for a null code; any value other than male or female is refused. */
  public static AdministrativeSex fromCode(String code){
   if(code==null)return null;
   for(var v:values())if(v.code.equals(code))return v;
   throw new IllegalArgumentException("Invalid administrative sex");
  }
  /** The stored code, or null when not recorded. */
  public static String codeOf(AdministrativeSex sex){return sex==null?null:sex.code;}
  /** DICOM PatientSex is Type 2: present always, empty when no sex is recorded. */
  public static String dicomOf(AdministrativeSex sex){return sex==null?"":sex.dicom;}
  /** A stored value as read back: male or female, null for no value and for a value an audit row kept from before V505. Never guessed. */
  public static String recordedOrNull(String stored){return "male".equals(stored)||"female".equals(stored)?stored:null;}
 }
 /** Callers that do not capture administrative sex leave it not recorded (null). */
 public RegistrationDraft(String legalName, LocalDate dateOfBirth, Integer estimatedAgeYears, BirthInformation birthInformation, String language, boolean duplicateReviewCleared){
  this(legalName,dateOfBirth,estimatedAgeYears,birthInformation,language,duplicateReviewCleared,null);
 }
 public RegistrationDraft {
  Objects.requireNonNull(birthInformation,"birthInformation");
  if(legalName!=null){if(legalName.codePoints().anyMatch(c->Character.isISOControl(c)))throw new IllegalArgumentException("Invalid name"); legalName=legalName.strip(); if(legalName.length()<1||legalName.length()>200)throw new IllegalArgumentException("Invalid name");}
  // Null = not recorded (M03 emergency intake only; the M01 registration and demographics endpoints still require it). Any other value is refused.
  if(language!=null&&!"en".equals(language)&&!"fr".equals(language))throw new IllegalArgumentException("Invalid language");
  if(birthInformation==BirthInformation.KNOWN && (dateOfBirth==null || estimatedAgeYears!=null))throw new IllegalArgumentException("Known birthdate required");
  if(birthInformation==BirthInformation.ESTIMATED_AGE && (dateOfBirth!=null || estimatedAgeYears==null||estimatedAgeYears<0||estimatedAgeYears>130))throw new IllegalArgumentException("Invalid estimated age");
  if(birthInformation==BirthInformation.UNKNOWN && (dateOfBirth!=null||estimatedAgeYears!=null))throw new IllegalArgumentException("Unknown requires absent birth fields");
 }
 /** Not a clinical age assessment; time validity is assessed at the command boundary. */
 public boolean plausibleAt(LocalDate today){return dateOfBirth==null||(!dateOfBirth.isAfter(today)&&!dateOfBirth.isBefore(today.minusYears(130)));}
}
