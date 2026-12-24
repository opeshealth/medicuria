package org.medicuria.operations.api;

import java.time.LocalDate;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.medicuria.operations.ActingDirector;
import org.medicuria.operations.domain.OperationWorkflow.Actor;

/** OPS-ROOT-owned answer for the other modules: what an acting director may decide today. The rule and its table stay in ActingDirector. */
public final class DirectorDays {
 private DirectorDays(){}
 /** Does this person hold a right that can depend on a delegation? Asked first, so the hospital's time zone is not read for everybody. */
 public static boolean asks(Actor a){return !java.util.Collections.disjoint(a.permissions(),ActingDirector.DECISIONS);}
 /**
  * The person with the rights of today. held is everything their current grant holds, because a module sees only its own rights in the token.
  * Call it inside a transaction that has the person's hospital set.
  */
 public static Actor today(LocalDate today,Actor a,Set<String> held,JdbcTemplate jdbc){
  return ActingDirector.depends(held)?ActingDirector.on(today,a,jdbc):a;
 }
}
