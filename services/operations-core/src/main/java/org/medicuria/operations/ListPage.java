package org.medicuria.operations;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.stream.Collectors;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * One page of a stock or buying list, with the words searched for: a hospital has about 850 items, one call answers at most 200 rows.
 * The query keeps its own order (which must end on a unique column); the search looks in the named columns of the answer, on the server.
 */
public record ListPage(int limit, int offset, String q) {
 static final int MAX_LIMIT = 200, MAX_OFFSET = 100_000, MAX_WORDS = 80;
 public ListPage {
  if (limit < 1 || limit > MAX_LIMIT) throw new WorkflowViolation("invalid_limit");
  if (offset < 0 || offset > MAX_OFFSET) throw new WorkflowViolation("invalid_range");
  if (q != null) q = q.strip();
  if (q != null && q.isEmpty()) q = null;
  if (q != null && q.length() > MAX_WORDS) throw new WorkflowViolation("invalid_range");
 }
 static ListPage first(int limit) { return new ListPage(limit, 0, null); }
 /** From a request: the web proxy may have written the words percent-encoded once more. */
 static ListPage of(int limit, int offset, String q) {
  if (q != null && q.length() > 3 * MAX_WORDS) throw new WorkflowViolation("invalid_range");
  String words = q;
  if (q != null && q.indexOf('%') >= 0) try { words = URLDecoder.decode(q.replace("+", "%2B"), StandardCharsets.UTF_8); } catch (IllegalArgumentException e) { words = q; }
  return new ListPage(limit, offset, words);
 }
 /** The list query (without LIMIT) for this page. Columns are the names of the answer, separated by commas. */
 String sql(String columns, String list) {
  String page = " LIMIT ? OFFSET ?";
  if (q == null) return list + page;
  return "SELECT x.* FROM (" + list + ") x WHERE concat_ws(' '," + Arrays.stream(columns.split(",")).map(c -> "x.\"" + c + "\"").collect(Collectors.joining(",")) + ") ILIKE ?" + page;
 }
 /** The values of the list query followed by those of this page. */
 Object[] args(Object... values) {
  List<Object> all = new ArrayList<>(Arrays.asList(values));
  if (q != null) all.add("%" + q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%");
  all.add(limit); all.add(offset);
  return all.toArray();
 }
}
