package org.medicuria.safety;

import java.time.Duration;
import java.util.Objects;
import java.util.function.LongSupplier;

/**
 * How long answers from other services may be relied on inside one attempt. They are read before the database lock, so waiting for that lock ages them.
 * Immediately before the commit, {@link #require} refuses with evidence_expired when an answer that the decision used is too old. The caller then reads the evidence again, a finite number of times.
 * Time is monotonic, so a clock correction cannot make old evidence look fresh.
 */
public final class EvidenceFreshness {
 /** Engineering bound, not a clinical value: several times the 500 ms lock budget, and short against a human decision. */
 public static final Duration BUDGET=Duration.ofSeconds(5);
 public static final String EXPIRED="evidence_expired";
 private final LongSupplier ticks;private final long start;private long limit=BUDGET.toNanos();private boolean used;
 private EvidenceFreshness(LongSupplier ticks){this.ticks=Objects.requireNonNull(ticks);start=ticks.getAsLong();}
 /** Call before the first remote read of the attempt. */
 public static EvidenceFreshness start(LongSupplier ticks){return new EvidenceFreshness(ticks);}
 public static EvidenceFreshness start(){return start(System::nanoTime);}
 /** The evidence also ends on its own, this long after the attempt started (a scan, or a check). */
 public void within(Duration remaining){limit=Math.min(limit,Math.max(0,remaining.toNanos()));}
 /** The decision relied on the evidence. A replay, or a write that does not use it, is never refused for its age. */
 public void use(){used=true;}
 public void require(){if(used&&ticks.getAsLong()-start>limit)throw new SafetyRefused(EXPIRED);}
 /** A refusal after which the whole attempt, with its remote reads, may run again. */
 public static boolean retryable(String code){return EXPIRED.equals(code)||"lock_timeout".equals(code)||"serialization_conflict".equals(code);}
}
