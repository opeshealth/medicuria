package org.medicuria.scheduling;
/** A replay must carry the same command as the first try. Plain program with a main method; needs no database. */
public final class AppointmentReplayFenceTest {public static void main(String[]x){AppointmentReplayFence.require("abc","abc");try{AppointmentReplayFence.require("abc","def");throw new AssertionError();}catch(SecurityException ok){}}}
