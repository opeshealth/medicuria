package org.medicuria.longitudinal.inboxops;
import java.util.*;
import java.time.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
/**
 * Bounded event schema compatibility and monotonic security version floor. A pure check for reading events from a message broker: it throws when
 * anything is missing or wrong, and the caller supplies trusted facts and the transaction. No broker is connected: only the unit test of this class
 * calls it.
 */
public final class InboxSchemaNegotiation {
 private InboxSchemaNegotiation(){}
 private static void require(boolean condition){if(!condition)throw new SecurityException("clinical event unavailable");}

 public record Contract(int minVersion,int maxVersion,int securityFloor){
  public Contract{require(minVersion>=1&&maxVersion>=minVersion&&maxVersion<=32&&securityFloor>=minVersion&&securityFloor<=maxVersion);}
 }
 public static void admit(Map<String,Contract> registry,String type,int version,int lastAccepted){
  Objects.requireNonNull(registry);Contract c=registry.get(type);require(c!=null&&version>=c.securityFloor()&&version<=c.maxVersion()&&version>=lastAccepted);
 }

}
