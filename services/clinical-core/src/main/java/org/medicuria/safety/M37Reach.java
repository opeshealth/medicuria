package org.medicuria.safety;

import java.time.Duration;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * Whether a message a relay handed to M37 is in somebody's inbox. Taken by M37 is not the same: a message waits while nobody is in the role, and may be
 * refused. A relay asks this before the sender's screen may say that the doctor has the alert. Needs m37:create only.
 */
public record M37Reach(UUID message,boolean reached){
 private static final String PATH="/api/v1/operations/connectors/M37/reached/";
 private static final M37Reach UNKNOWN=new M37Reach(null,false);
 /** command: the command id the message was sent with. An unknown command, or an answer that cannot be read, is never "reached". */
 public static M37Reach of(ServiceReader m37,TrustedAccessContext sender,UUID command){
  var answer=m37.get(sender,PATH+command).orElse(null);
  if(answer==null)return UNKNOWN;
  var m=ContentJson.object(answer);
  return m.get("itemId") instanceof String id?new M37Reach(UUID.fromString(id),Boolean.TRUE.equals(m.get("reached"))):UNKNOWN;
 }
 /** M37 delivers every few seconds, so the first questions follow quickly: the sender is waiting at the screen. Later ones stay close, so that a new call is not held up. */
 public static Duration askAgain(int attempt){return Duration.ofSeconds(attempt<=10?3:15);}
}
