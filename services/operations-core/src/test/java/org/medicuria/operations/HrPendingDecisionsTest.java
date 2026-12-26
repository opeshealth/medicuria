package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.HttpServer;
import java.math.BigDecimal;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/** What the approvals inbox passes on from HR's waiting items, read from a small local HTTP server. No database. */
final class HrPendingDecisionsTest {
 private static List<Map<String, Object>> read(String body) throws Exception {
  HttpServer server = HttpServer.create(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), 0), 0);
  server.createContext("/api/v1/hr/pending-decisions", x -> {
   byte[] b = body.getBytes(StandardCharsets.UTF_8);
   x.getResponseHeaders().add("Content-Type", "application/json");
   x.sendResponseHeaders(200, b.length); x.getResponseBody().write(b); x.close();
  });
  server.start();
  try {
   return new HrPendingDecisions("http://127.0.0.1:" + server.getAddress().getPort(), JsonMapper.builder().build(), 4000).pending("test-token").orElseThrow();
  } finally { server.stop(0); }
 }

 @Test void theDetailsOfAPayrollRunArriveWithTheirTypes() throws Exception {
  var item = read("{\"items\":[{\"kind\":\"PAYROLL_RUN\",\"id\":\"r1\",\"version\":2,\"requestedBy\":\"p1\",\"requestedByName\":\"Test Person\",\"amount\":1250000,"
    + "\"currency\":\"XAF\",\"reason\":\"November\",\"post\":\"HEAD\",\"record\":\"runs\",\"refusable\":false,\"ownPayUnknown\":true}]}").getFirst();
  assertEquals("p1", item.get("requestedBy")); assertEquals("Test Person", item.get("requestedByName"));
  assertEquals(1250000L, item.get("amount")); assertEquals("XAF", item.get("currency"));
  assertEquals("November", item.get("reason")); assertEquals("HEAD", item.get("post")); assertEquals("runs", item.get("record"));
  assertEquals(Boolean.FALSE, item.get("refusable")); assertEquals(Boolean.TRUE, item.get("ownPayUnknown"));
  assertEquals(2L, item.get("version")); assertEquals("M24", item.get("source"));
 }

 @Test void anAmountWithDecimalsStaysExactAndAMissingFieldStaysMissing() throws Exception {
  var item = read("{\"items\":[{\"kind\":\"LEAVE\",\"id\":\"l1\",\"amount\":10.25,\"reason\":null}]}").getFirst();
  assertEquals(0, new BigDecimal("10.25").compareTo((BigDecimal) item.get("amount")));
  assertEquals(Set.of("kind", "id", "amount", "source"), item.keySet());
 }

 /** The staff register gives names only to the person the token belongs to; someone without a sign-in is left out. */
 @Test void staffNamesAreReadWithThePersonsOwnToken() throws Exception {
  UUID me = UUID.randomUUID(), other = UUID.randomUUID();
  String token = "e30." + Base64.getUrlEncoder().withoutPadding().encodeToString(("{\"sub\":\"" + me + "\"}").getBytes(StandardCharsets.UTF_8)) + ".x";
  HttpServer server = HttpServer.create(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), 0), 0);
  server.createContext("/api/v1/hr/staff-directory", x -> {
   byte[] b = ("{\"items\":[{\"user_ref\":\"" + other + "\",\"display_name\":\"Test Cashier\"},{\"user_ref\":null,\"display_name\":\"No Account\"}]}").getBytes(StandardCharsets.UTF_8);
   x.getResponseHeaders().add("Content-Type", "application/json");
   x.sendResponseHeaders(200, b.length); x.getResponseBody().write(b); x.close();
  });
  server.start();
  try {
   var hr = new HrPendingDecisions("http://127.0.0.1:" + server.getAddress().getPort(), JsonMapper.builder().build(), 4000);
   assertEquals(Map.of(other, "Test Cashier"), hr.staffNames(me, token).orElseThrow());
   assertTrue(hr.staffNames(other, token).isEmpty(), "a token of somebody else is not used");
  } finally { server.stop(0); }
 }
}
