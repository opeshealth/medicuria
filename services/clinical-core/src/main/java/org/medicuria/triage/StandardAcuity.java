package org.medicuria.triage;

import java.util.*;

/**
 * The standard triage priorities, in use until the hospital has confirmed a list of its own (rule triage.standard_levels_until_confirmed, V1670).
 * Five levels with the times after which a waiting patient is looked at again, as published in the Canadian Triage and Acuity Scale: M. Murray,
 * M. Bullard, E. Grafstein, CJEM 2004;6(6):421-427 (doi 10.1017/S1481803500009428). The French names are those of the Ordre des infirmieres et
 * infirmiers du Quebec, "Triage a l'urgence - Lignes directrices", 2nd edition, 2019, table 1. Addresses: the module page of triage.
 * Nobody in the hospital has approved these values: every screen says so, and the medical director confirms or replaces them in the control panel.
 * The nurse always chooses the level; nothing here proposes one.
 */
final class StandardAcuity {
 private StandardAcuity(){}
 static final String SOURCE="Canadian Triage and Acuity Scale (CTAS), CJEM 2004;6(6):421-427; French names: OIIQ, Triage a l'urgence, 2019";
 /** A fixed id, so the audit of a priority names the list it was chosen from. It is never a row of triage_acuity_policy_versions. */
 private static final UUID ID=UUID.fromString("c7a50000-0000-4000-8000-000000000001");
 private static final int MINUTE=60;
 /** Level 1 has no time: such a patient is never left alone, so there is nothing to be reminded of. */
 static final TriageAcuityPolicy POLICY=new TriageAcuityPolicy(ID,1,List.of(
  new TriageAcuityPolicy.Label("P1",1,"Resuscitation","R\u00e9animation",null),
  new TriageAcuityPolicy.Label("P2",2,"Emergent","Tr\u00e8s urgent",15*MINUTE),
  new TriageAcuityPolicy.Label("P3",3,"Urgent","Urgent",30*MINUTE),
  new TriageAcuityPolicy.Label("P4",4,"Less urgent","Moins urgent",60*MINUTE),
  new TriageAcuityPolicy.Label("P5",5,"Non-urgent","Non urgent",120*MINUTE)),true);
}
