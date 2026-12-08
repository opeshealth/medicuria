package org.medicuria.operations.statistics;

/** Redacted statistics refusal: a stable machine code and an HTTP status. Never carries a request value or SQL text. */
public final class StatisticsException extends RuntimeException {
 private final int status;
 private StatisticsException(String code,int status){super(code);this.status=status;}
 public int status(){return status;}
 public static StatisticsException invalidPeriod(){return new StatisticsException("invalid_period",400);}
 public static StatisticsException invalidZone(){return new StatisticsException("invalid_zone",400);}
 public static StatisticsException unknownArea(){return new StatisticsException("unknown_area",404);}
}
