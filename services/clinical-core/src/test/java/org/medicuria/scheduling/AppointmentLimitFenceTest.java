package org.medicuria.scheduling;
/** Work is refused once the limit is reached. Plain program with a main method; needs no database. */
public final class AppointmentLimitFenceTest {public static void main(String[]x){AppointmentLimitFence.require(0,1);try{AppointmentLimitFence.require(1,1);throw new AssertionError();}catch(IllegalStateException ok){}}}
