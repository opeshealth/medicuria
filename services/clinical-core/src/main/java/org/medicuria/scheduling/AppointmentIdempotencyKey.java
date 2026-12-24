package org.medicuria.scheduling;
import java.nio.charset.StandardCharsets;
/**
 * The key a client sends with a command so that a retry is recognised: 16 to 128 plain characters.
 * Reference code: nothing in the running service calls it. Appointments are served by the scheduling service (M02).
 */
public final class AppointmentIdempotencyKey {
 private AppointmentIdempotencyKey(){}
 public static String validate(String key){
  if(key==null||key.length()<16||key.length()>128||!key.matches("[A-Za-z0-9_-]+"))throw new IllegalArgumentException("invalid idempotency key");
  if(key.getBytes(StandardCharsets.US_ASCII).length!=key.length())throw new IllegalArgumentException("invalid key encoding");
  return key;
 }
}
