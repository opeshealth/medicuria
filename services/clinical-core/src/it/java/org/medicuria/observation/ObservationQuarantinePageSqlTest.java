package org.medicuria.observation;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** Gap register B21: the quarantine page statement carries no literal value; the status is bound. Runs without a database. */
final class ObservationQuarantinePageSqlTest {
 private static long marks(String sql){return sql.chars().filter(c->c=='?').count();}

 @Test void noVariantOfThePageStatementContainsAQuotedLiteral(){
  for(boolean awaiting:new boolean[]{false,true})for(boolean after:new boolean[]{false,true}){
   String sql=ObservationGovernanceJdbc.pageSql(awaiting,after);
   assertFalse(sql.contains("'"),sql);
   assertTrue(sql.contains("WHERE status=?"),sql);
   assertEquals(after?3:2,marks(sql),sql);
   assertEquals(awaiting,sql.contains(" AND reentered_at IS NULL"),sql);
   assertTrue(sql.endsWith(" ORDER BY quarantined_at,quarantine_id LIMIT ?"),sql);
  }
 }
}
