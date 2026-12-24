/* A resource of another facility is refused. Plain program with a main method; needs no database. */
package org.medicuria.scheduling;
import java.util.*; public final class AppointmentResourceFenceTest {public static void main(String[]x){UUID f=UUID.randomUUID();AppointmentResourceFence.require(UUID.randomUUID(),f,f);try{AppointmentResourceFence.require(UUID.randomUUID(),f,UUID.randomUUID());throw new AssertionError();}catch(SecurityException ok){}}}
