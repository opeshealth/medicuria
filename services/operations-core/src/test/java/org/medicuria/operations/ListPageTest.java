package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.WorkflowViolation;

/** Search and paging of lists: words are never treated as wildcards, and limits are bounded. Needs no database. */
class ListPageTest {
 @Test void a_page_without_words_only_adds_its_limits() {
  var p = ListPage.of(200, 400, " ");
  assertEquals("SELECT 1 LIMIT ? OFFSET ?", p.sql("sku", "SELECT 1"));
  assertArrayEquals(new Object[]{"c", 200, 400}, p.args("c"));
 }
 @Test void words_are_searched_in_the_named_columns_and_never_act_as_wildcards() {
  var p = ListPage.of(50, 0, "50%25_g");
  assertEquals("SELECT x.* FROM (SELECT 1) x WHERE concat_ws(' ',x.\"sku\",x.\"title\") ILIKE ? LIMIT ? OFFSET ?", p.sql("sku,title", "SELECT 1"));
  assertArrayEquals(new Object[]{"c", "%50\\%\\_g%", 50, 0}, p.args("c"));
 }
 @Test void limits_are_bounded() {
  assertThrows(WorkflowViolation.class, () -> ListPage.of(201, 0, null));
  assertThrows(WorkflowViolation.class, () -> ListPage.of(0, 0, null));
  assertThrows(WorkflowViolation.class, () -> ListPage.of(10, -1, null));
  assertThrows(WorkflowViolation.class, () -> ListPage.of(10, 0, "a".repeat(81)));
 }
}
