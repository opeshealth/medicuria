package org.medicuria.longitudinal;

/** A refusal of the doctor desk (result reviews and settings) with its stable code; the HTTP status is chosen in {@link DoctorDeskHttpHandler}. */
final class DoctorDeskRefused extends RuntimeException {
 private final String code;
 DoctorDeskRefused(String code){super(code);this.code=code;}
 String code(){return code;}
}
