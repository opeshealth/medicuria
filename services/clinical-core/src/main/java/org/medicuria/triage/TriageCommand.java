package org.medicuria.triage;
import java.time.Instant;
import java.util.UUID;
/** Server-side command envelope; caller is expected to obtain actor and timestamp from trusted server context. */
public record TriageCommand(UUID commandId,UUID actor,Instant trustedNow,int expectedRevision,String rationale) {
/** trustedNow is normalised to microseconds: PostgreSQL timestamptz stores microseconds, and the audit chain/receipts are compared after a database round trip. */
 public TriageCommand {if(trustedNow!=null)trustedNow=trustedNow.truncatedTo(java.time.temporal.ChronoUnit.MICROS);if(commandId==null||actor==null||trustedNow==null||expectedRevision<0||rationale!=null&&rationale.length()>500)throw new IllegalArgumentException("invalid command envelope");}
}
