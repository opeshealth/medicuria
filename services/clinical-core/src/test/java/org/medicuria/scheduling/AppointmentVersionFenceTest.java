package org.medicuria.scheduling;
/** A change on an old version is refused. Plain program with a main method; needs no database. */
public final class AppointmentVersionFenceTest {public static void main(String[]x){if(AppointmentVersionFence.next(1,1)!=2)throw new AssertionError();try{AppointmentVersionFence.next(1,2);throw new AssertionError();}catch(IllegalStateException ok){}}}
