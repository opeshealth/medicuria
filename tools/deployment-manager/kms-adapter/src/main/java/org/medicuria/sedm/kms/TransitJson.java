package org.medicuria.sedm.kms;

import java.nio.ByteBuffer;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Bounded strict wire decoder for transit responses, never a clinical JSON API. */
final class TransitJson {
    private final String source;
    private int position;
    private TransitJson(String source) { this.source = source; }

    @SuppressWarnings("unchecked")
    static Map<String, Object> decode(byte[] data) {
        try {
            String source = StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(data)).toString();
            TransitJson parser = new TransitJson(source);
            Object result = parser.value(0);
            parser.space();
            if (!(result instanceof Map<?, ?>) || parser.position != source.length()) throw invalid();
            return (Map<String, Object>) result;
        } catch (Exception error) { throw invalid(); }
    }

    private Object value(int depth) {
        if (depth > 12) throw invalid();
        space();
        if (position >= source.length()) throw invalid();
        char character = source.charAt(position);
        if (character == '{') return object(depth + 1);
        if (character == '[') return array(depth + 1);
        if (character == '"') return string();
        if (consume("true")) return Boolean.TRUE;
        if (consume("false")) return Boolean.FALSE;
        if (consume("null")) return null;
        int start = position;
        while (position < source.length() && "-+0123456789.eE".indexOf(source.charAt(position)) >= 0) position++;
        String number = source.substring(start, position);
        if (!number.matches("-?(0|[1-9][0-9]*)(\\.[0-9]+)?([eE][+-]?[0-9]+)?")) throw invalid();
        return new java.math.BigDecimal(number);
    }

    private Map<String, Object> object(int depth) {
        need('{');
        Map<String, Object> result = new LinkedHashMap<>();
        if (take('}')) return result;
        do {
            String name = string();
            need(':');
            Object value = value(depth);
            if (result.containsKey(name)) throw invalid();
            result.put(name, value);
            if (result.size() > 256) throw invalid();
        } while (take(','));
        need('}');
        return result;
    }

    private List<Object> array(int depth) {
        need('[');
        List<Object> result = new ArrayList<>();
        if (take(']')) return result;
        do {
            result.add(value(depth));
            if (result.size() > 256) throw invalid();
        } while (take(','));
        need(']');
        return result;
    }

    private String string() {
        need('"');
        StringBuilder result = new StringBuilder();
        boolean ended = false;
        while (position < source.length()) {
            char character = source.charAt(position++);
            if (character == '"') { ended = true; break; }
            if (character < 32) throw invalid();
            if (character == '\\') {
                if (position >= source.length()) throw invalid();
                character = source.charAt(position++);
                switch (character) {
                    case '"', '\\', '/' -> result.append(character);
                    case 'b' -> result.append('\b');
                    case 'f' -> result.append('\f');
                    case 'n' -> result.append('\n');
                    case 'r' -> result.append('\r');
                    case 't' -> result.append('\t');
                    case 'u' -> {
                        if (position + 4 > source.length()) throw invalid();
                        result.append((char) Integer.parseInt(source.substring(position, position + 4), 16));
                        position += 4;
                    }
                    default -> throw invalid();
                }
            } else result.append(character);
            if (result.length() > 32768) throw invalid();
        }
        if (!ended) throw invalid();
        return result.toString();
    }

    private boolean consume(String value) {
        if (!source.startsWith(value, position)) return false;
        position += value.length();
        return true;
    }
    private void space() { while (position < source.length() && " \r\n\t".indexOf(source.charAt(position)) >= 0) position++; }
    private boolean take(char character) { space(); if (position < source.length() && source.charAt(position) == character) { position++; return true; } return false; }
    private void need(char character) { if (!take(character)) throw invalid(); }
    private static SecurityException invalid() { return new SecurityException("kms_transit_invalid_response"); }
}
