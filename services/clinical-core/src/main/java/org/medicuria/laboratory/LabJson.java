package org.medicuria.laboratory;

import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.*;

/**
 * Reads the body of a laboratory command: one closed JSON object with texts, true or false, null, small whole numbers and lists of texts. Double names
 * and invalid UTF-8 are refused. A cut-off body throws a RuntimeException; the caller answers 400.
 */
public final class LabJson {
 private LabJson() {}

 public static Map<String, Object> parse(byte[] raw) {
  String s;
  try { s = StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(raw)).toString(); }
  catch (CharacterCodingException e) { throw new IllegalArgumentException("utf8"); }
  int[] i = {0};
  ws(s, i);
  if (i[0] >= s.length() || s.charAt(i[0]) != '{') throw new IllegalArgumentException("object");
  i[0]++;
  Map<String, Object> out = new LinkedHashMap<>();
  ws(s, i);
  if (s.charAt(i[0]) == '}') i[0]++;
  else while (true) {
   ws(s, i);
   String k = str(s, i);
   ws(s, i);
   if (s.charAt(i[0]++) != ':') throw new IllegalArgumentException("colon");
   ws(s, i);
   Object v;
   char c = s.charAt(i[0]);
   if (c == '"') v = str(s, i);
   else if (c == '[') v = array(s, i);
   else if (s.startsWith("true", i[0])) { v = Boolean.TRUE; i[0] += 4; }
   else if (s.startsWith("false", i[0])) { v = Boolean.FALSE; i[0] += 5; }
   else if (s.startsWith("null", i[0])) { v = null; i[0] += 4; }
   else {
    int st = i[0];
    while (i[0] < s.length() && (Character.isDigit(s.charAt(i[0])) || s.charAt(i[0]) == '-')) i[0]++;
    String n = s.substring(st, i[0]);
    if (!n.matches("-?(0|[1-9][0-9]{0,9})")) throw new IllegalArgumentException("number");
    v = Long.parseLong(n);
   }
   if (out.containsKey(k) || out.size() >= 24) throw new IllegalArgumentException("duplicate or too many keys");
   out.put(k, v);
   ws(s, i);
   char d = s.charAt(i[0]++);
   if (d == '}') break;
   if (d != ',') throw new IllegalArgumentException("separator");
  }
  ws(s, i);
  if (i[0] != s.length()) throw new IllegalArgumentException("trailing data");
  return out;
 }

 private static List<String> array(String s, int[] i) {
  i[0]++;
  List<String> out = new ArrayList<>();
  ws(s, i);
  if (s.charAt(i[0]) == ']') { i[0]++; return out; }
  while (true) {
   ws(s, i);
   out.add(str(s, i));
   if (out.size() > 50) throw new IllegalArgumentException("array too long");
   ws(s, i);
   char d = s.charAt(i[0]++);
   if (d == ']') return out;
   if (d != ',') throw new IllegalArgumentException("separator");
  }
 }

 private static void ws(String s, int[] i) {
  while (i[0] < s.length() && (s.charAt(i[0]) == ' ' || s.charAt(i[0]) == '\n' || s.charAt(i[0]) == '\r' || s.charAt(i[0]) == '\t')) i[0]++;
 }

 private static String str(String s, int[] i) {
  if (s.charAt(i[0]++) != '"') throw new IllegalArgumentException("string");
  StringBuilder b = new StringBuilder();
  while (true) {
   char c = s.charAt(i[0]++);
   if (c == '"') return b.toString();
   if (c < 0x20) throw new IllegalArgumentException("control");
   if (c == '\\') {
    char e = s.charAt(i[0]++);
    switch (e) {
     case '"' -> b.append('"');
     case '\\' -> b.append('\\');
     case '/' -> b.append('/');
     case 'n' -> b.append('\n');
     case 't' -> b.append('\t');
     default -> throw new IllegalArgumentException("escape");
    }
   } else b.append(c);
   if (b.length() > 400) throw new IllegalArgumentException("long");
  }
 }
}
