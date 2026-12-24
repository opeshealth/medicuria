package org.medicuria.longitudinal.inboxops;
import java.util.*;
import java.time.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
/**
 * Broker offset checkpoint ownership with consumer-group epoch and monotonicity. A pure check for reading events from a message broker: it throws when
 * anything is missing or wrong, and the caller supplies trusted facts and the transaction. No broker is connected: only the unit test of this class
 * calls it.
 */
public final class InboxConsumerCheckpointLease {
 private InboxConsumerCheckpointLease(){}
 private static void require(boolean condition){if(!condition)throw new SecurityException("clinical event unavailable");}

 public record Checkpoint(UUID owner,String group,int partition,long offset,long epoch){public Checkpoint{Objects.requireNonNull(owner);require(group!=null&&group.matches("[a-z][a-z0-9_.-]{1,95}")&&partition>=0&&offset>=-1&&epoch>=1);}}
 public static Checkpoint advance(Checkpoint prior,UUID owner,String group,int partition,long epoch,long nextOffset){
  require(prior!=null&&prior.owner().equals(owner)&&prior.group().equals(group)&&prior.partition()==partition&&prior.epoch()==epoch&&nextOffset==prior.offset()+1);
  return new Checkpoint(owner,group,partition,nextOffset,epoch);
 }

}
