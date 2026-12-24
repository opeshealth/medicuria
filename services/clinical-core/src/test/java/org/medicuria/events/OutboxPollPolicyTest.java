package org.medicuria.events;
import java.time.Duration;
import java.util.Map;
/**
 * How often the outbox is read: defaults, doubling when idle, the ceiling, and values set by configuration. Plain
 * program with a main method; needs no database.
 */
public class OutboxPollPolicyTest {
 static int n;static void ok(boolean b,String m){if(!b)throw new AssertionError(m);n++;}
 public static void main(String[] args){
  var d=OutboxPollPolicy.configured(k->null,Duration.ofSeconds(5));
  ok(d.idleMin().equals(Duration.ofSeconds(5)),"busy interval from the caller");
  ok(d.idleMax().equals(Duration.ofSeconds(30)),"default idle ceiling 30 s");
  ok(d.backlogRefresh().equals(Duration.ofSeconds(60)),"default backlog refresh 60 s");
  ok(d.next(Duration.ofSeconds(5)).equals(Duration.ofSeconds(10)),"doubles when idle");
  ok(d.next(Duration.ofSeconds(20)).equals(Duration.ofSeconds(30)),"capped at the ceiling");
  ok(d.idleMax().compareTo(ClinicalOutboxRunner.STALL)<0,"an idle loop never reads as stalled");
  var env=Map.of(OutboxPollPolicy.MIN_MS,"1000",OutboxPollPolicy.MAX_MS,"999999",OutboxPollPolicy.BACKLOG_MS,"x");
  var c=OutboxPollPolicy.configured(env::get,Duration.ofSeconds(5));
  ok(c.idleMin().equals(Duration.ofSeconds(1)),"installation minimum");
  ok(c.idleMax().equals(Duration.ofSeconds(45)),"ceiling clamped under the stall limit");
  ok(c.backlogRefresh().equals(Duration.ofSeconds(60)),"malformed value keeps the default");
  var f=OutboxPollPolicy.fixed(Duration.ofSeconds(5));
  ok(f.next(Duration.ofSeconds(5)).equals(Duration.ofSeconds(5)),"fixed policy never backs off");
  System.out.println("OutboxPollPolicyTest "+n+" checks passed");
 }
}
