package org.medicuria.events;

import java.util.*;

/**
 * Every link the clinical service can have to another service. One without a configured connection has no loop, so it was missing from the administrator's
 * list and nobody saw that, for example, laboratory results never reach the health programmes. A new relay adds its line here.
 */
final class KnownLinks{
 /** An aggregate and, where several links share it, one event type that tells them apart. */
 record Link(String aggregate,String event){}
 static final List<Link> ALL=List.of(link("bed"),link("consultation_call"),link("consultation_intent"),link("consultation_takeover"),link("emergency_consent"),link("imaging_critical"),link("lab_critical"),
  link("lab_result"),link("maternity_caesarean"),link("medication_question"),link("nurse_doctor_report"),link("nursing_incident"),link("nursing_task"),link("observation_alert"),
  link("observation_policy"),link("patient_death"),link("theatre_change"),new Link("patient","patient.merged"),link("triage_escalation"));
 private KnownLinks(){}
 private static Link link(String aggregate){return new Link(aggregate,null);}
 /** The links no loop of this process serves. */
 static List<Link> notConnected(List<ClinicalOutboxRunner> runners){
  return ALL.stream().filter(l->runners.stream().noneMatch(r->r.aggregateTypes().contains(l.aggregate())&&(l.event()==null||r.eventTypes()==null||r.eventTypes().contains(l.event())))).toList();
 }
}
