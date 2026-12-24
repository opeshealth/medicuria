package org.medicuria.scheduling;
/** Release is refused unless every condition is met. Plain program with a main method; needs no database. */
public final class AppointmentReleaseFenceTest {public static void main(String[]x){try{AppointmentReleaseFence.require(false,false,false,false);throw new AssertionError();}catch(SecurityException ok){} AppointmentReleaseFence.require(true,true,true,true);}}
