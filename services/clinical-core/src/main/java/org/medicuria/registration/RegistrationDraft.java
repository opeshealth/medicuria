package org.medicuria.registration;
import java.time.*;import java.util.*;
/** P05-B0001: provisional intake, no invented name or birth date required. */
public record RegistrationDraft(String legalName, LocalDate dateOfBirth, Integer estimatedAgeYears,
  BirthInformation birthInformation, String language, boolean duplicateReviewCleared, AdministrativeSex administrativeSex) {
 public enum BirthInformation { KNOWN, ESTIMATED_AGE, UNKNOWN }
 /**
  * Administrative sex as HL7 FHIR AdministrativeGender (male, female, other, unknown); not a clinical or gender-identity statement.
  * UNKNOWN is a valid answer: the registrar is never made to guess. {@link #dicom()} gives the DICOM PatientSex (0010,0040) value.
  */
 public enum AdministrativeSex {
  MALE("male","M"), FEMALE("female","F"), OTHER("other","O"), UNKNOWN("unknown","");
  private final String code,dicom;
  AdministrativeSex(String code,String dicom){this.code=code;this.dicom=dicom;}
  public String code(){return code;}
  /** Empty for UNKNOWN: PatientSex is DICOM Type 2, so an unknown value is sent empty rather than invented. */
  public String dicom(){return dicom;}
  public static AdministrativeSex fromCode(String code){
   if(code==null)return UNKNOWN;
   for(var v:values())if(v.code.equals(code))return v;
   throw new IllegalArgumentException("Invalid administrative sex");
  }
 }
 /** Callers that do not capture administrative sex record it as unknown. */
 public RegistrationDraft(String legalName, LocalDate dateOfBirth, Integer estimatedAgeYears, BirthInformation birthInformation, String language, boolean duplicateReviewCleared){
  this(legalName,dateOfBirth,estimatedAgeYears,birthInformation,language,duplicateReviewCleared,AdministrativeSex.UNKNOWN);
 }
 public RegistrationDraft {
  Objects.requireNonNull(birthInformation,"birthInformation");
  Objects.requireNonNull(administrativeSex,"administrativeSex");
  if(legalName!=null){if(legalName.codePoints().anyMatch(c->Character.isISOControl(c)))throw new IllegalArgumentException("Invalid name"); legalName=legalName.strip(); if(legalName.length()<1||legalName.length()>200)throw new IllegalArgumentException("Invalid name");}
  if(!"en".equals(language)&&!"fr".equals(language))throw new IllegalArgumentException("Invalid language");
  if(birthInformation==BirthInformation.KNOWN && (dateOfBirth==null || estimatedAgeYears!=null))throw new IllegalArgumentException("Known birthdate required");
  if(birthInformation==BirthInformation.ESTIMATED_AGE && (dateOfBirth!=null || estimatedAgeYears==null||estimatedAgeYears<0||estimatedAgeYears>130))throw new IllegalArgumentException("Invalid estimated age");
  if(birthInformation==BirthInformation.UNKNOWN && (dateOfBirth!=null||estimatedAgeYears!=null))throw new IllegalArgumentException("Unknown requires absent birth fields");
 }
 /** Not a clinical age assessment; time validity is assessed at the command boundary. */
 public boolean plausibleAt(LocalDate today){return dateOfBirth==null||(!dateOfBirth.isAfter(today)&&!dateOfBirth.isBefore(today.minusYears(130)));}
}
