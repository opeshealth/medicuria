package org.medicuria.operations;

import java.time.LocalDate;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.medicuria.operations.domain.OperationWorkflow.Actor;

/**
 * An acting director decides only on the days they are named for (gov_delegations). Their account always carries the director's rights, so the
 * check is here, at every request: a delegation that ends takes the decisions away at once. On the other days they read.
 *
 * <p>Whoever stands in for the director by the one step for every service (services/identity/db/director_stand_in_v1.sql) does not carry
 * {@link #ACTS}: the sign-in gives them the picked decisions for the named days only, so nothing is taken away here.
 */
public final class ActingDirector {
 /** Marks an account whose decision rights depend on a delegation. */
 static final String ACTS="gov:acting";
 /** The director by office. One person can hold both rights, and is then never limited. */
 static final String OFFICE="gov:director";
 /** What the hospital director decides in this service. Everything else the account holds is reading, and stays. */
 public static final Set<String> DECISIONS=Set.of("gov:actions_manage","gov:complaints_manage","gov:budget_manage","gov:account_confirm","m21:approve","m21:second_signature",
  "m22:disposal_approve","m19:price_approve","m19:refund_approve","m19:discount_approve","m19:coverage_approve","m29:review","m29:publish","m29:rollback","m29:emergency_declare");
 private ActingDirector(){}

 static boolean depends(Actor a){return depends(a.permissions());}
 public static boolean depends(Set<String> held){return held.contains(ACTS)&&!held.contains(OFFICE);}
 /** The same person with the rights they have today. Call it inside a transaction that has the person's hospital set. */
 public static Actor on(LocalDate today,Actor a,JdbcTemplate jdbc){
  Long named=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.gov_delegations WHERE cell_id=? AND facility_id=? AND delegate_id=? AND state='ACTIVE' "+
   "AND ?::date BETWEEN starts_on AND ends_on",Long.class,a.cell(),a.facility(),a.actor(),java.sql.Date.valueOf(today));
  if(named!=null&&named>0)return a;
  Set<String> reads=new HashSet<>(a.permissions());reads.removeAll(DECISIONS);
  return new Actor(a.actor(),a.cell(),a.facility(),Set.copyOf(reads));
 }
}
