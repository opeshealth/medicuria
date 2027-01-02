package org.medicuria.operations.domain;
/** Redacted public error text, no tenant, patient or database details. */
public final class WorkflowViolation extends RuntimeException {
 private final Integer line;
 public WorkflowViolation(String code){super(code);this.line=null;}
 /** The same refusal, said of one line of a form that holds several (a delivery): the line number is no secret, the person wrote it. */
 public WorkflowViolation(String code,int line){super(code);this.line=line;}
 /** The line the refusal is about, or null. */
 public Integer line(){return line;}
}
