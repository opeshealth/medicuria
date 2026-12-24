package org.medicuria.scheduling;
import java.util.UUID;
/**
 * The scope of a request is complete, and another hospital is refused. Plain program with a main method; needs no
 * database.
 */
public class AppointmentTenantContextTest { public static void main(String[] args){ UUID a=UUID.randomUUID(),b=UUID.randomUUID();var c=new AppointmentTenantContext(a,a,a,a);c.requireSameTenant(a);c.requireSamePatient(a);boolean denied=false;try{c.requireSameTenant(b);}catch(SecurityException e){denied=true;}if(!denied)throw new AssertionError("cross-tenant allowed");denied=false;try{new AppointmentTenantContext(a,null,a,a);}catch(IllegalArgumentException e){denied=true;}if(!denied)throw new AssertionError("missing facility allowed");System.out.println("PASS tenant context: 4 assertions");} }
