package org.medicuria.longitudinal.inboxops;
import java.util.*;
import java.time.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
/**
 * Sequence admission with independent per-producer last digest and replay conflict denial. A pure check for reading events from a message broker: it
 * throws when anything is missing or wrong, and the caller supplies trusted facts and the transaction. No broker is connected: only the unit test of
 * this class calls it.
 */
public final class InboxProducerSequence {
 private InboxProducerSequence(){}
 private static void require(boolean condition){if(!condition)throw new SecurityException("clinical event unavailable");}

 public enum Outcome{NEXT,EXACT_REPLAY}
 public static Outcome classify(long committed,String committedDigest,long incoming,String incomingDigest){
  require(committed>=0&&incoming>0&&incoming<=100000000&&incomingDigest!=null&&incomingDigest.matches("[0-9a-f]{64}"));
  if(incoming==committed+1)return Outcome.NEXT;
  if(incoming==committed&&Objects.equals(committedDigest,incomingDigest))return Outcome.EXACT_REPLAY;
  throw new SecurityException("clinical event unavailable");
 }

}
