package org.medicuria.operations.billing;

/**
 * The name of a ledger account as staff read it. The name of an account in force can never be edited, and an installation made before 22 December 2026
 * stores the first five with the set-up marker in front ("SYNTHETIC-DEMO cash drawer"). They are read without it; the stored row and the code stay.
 */
final class LedgerAccountNames {
 private LedgerAccountNames(){}
 /** SQL for the shown name of {@code column} (a fixed column of our own queries, never input). No question mark in it: JDBC counts them. */
 static String shown(String column){
  String plain="regexp_replace("+column+",'^SYNTHETIC(-DEMO|)[ :]+','')";
  return "CASE WHEN "+column+" ~ '^SYNTHETIC(-DEMO|)[ :]+[^ ]' THEN upper(left("+plain+",1))||substr("+plain+",2) ELSE "+column+" END";
 }
}
