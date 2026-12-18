package org.medicuria.signin;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * HTML for the sign-in pages. Flat (UI rules section 4): no shadows or gradients, 1px borders, one primary button, an icon on
 * every button and field label. Colours, sizes and spacing are the tokens of apps/web/app/globals.css, copied once into
 * {@link #TOKENS}; nothing below uses a literal colour. Works from 320px wide; dark mode follows the device setting.
 */
final class Pages {
  private Pages() {}

  // Copied from apps/web/app/globals.css (light, and html[data-medicuria-theme="dark"]). Keep in step with that file.
  private static final String TOKENS = """
      :root{--canvas:#F7F5F0;--surface:#FFFFFF;--surface-subtle:#F3F5F7;--text:#172B4D;--muted:#526174;--navy:#073656;--link:#0B4AA2;
      --border:#D9E0E7;--control-border:#64748B;--focus:#1664D4;--selected-bg:#E8F0FE;--selected-fg:#0B4AA2;
      --action:#2563EB;--action-hover:#1D4ED8;--on-action:#FFFFFF;--danger:#B42318;--danger-bg:#FDECEC;--danger-border:#C47B7B;
      --type-page-title:1.75rem;--lh-page-title:2.25rem;--type-page-title-mobile:1.5rem;--lh-page-title-mobile:2rem;
      --type-body:1rem;--lh-body:1.5rem;--type-helper:.875rem;--lh-helper:1.25rem;--weight-title:600;--weight-label:500;
      --space-1:4px;--space-2:8px;--space-3:12px;--space-4:16px;--space-5:24px;--space-6:32px;--space-8:48px;
      --radius-card:8px;--radius-control:6px;--icon-md:20px;--control-height:44px}
      @media (prefers-color-scheme:dark){:root{color-scheme:dark;--canvas:#0B1220;--surface:#131E30;--surface-subtle:#1A273D;--text:#E6EDF6;
      --muted:#9FB1C8;--navy:#D7E5F5;--link:#7AB4FF;--border:#253650;--control-border:#7C8FAB;--focus:#60A5FA;--selected-bg:#1B365D;
      --selected-fg:#DBEAFE;--action:#2563EB;--action-hover:#1D4ED8;--on-action:#FFFFFF;--danger:#F87171;--danger-bg:#3A151B;--danger-border:#991B1B}}
      """;

  private static final String STYLE = TOKENS + """
      *{box-sizing:border-box}
      body{margin:0;background:var(--canvas);color:var(--text);font:var(--type-body)/var(--lh-body) system-ui,-apple-system,"Segoe UI",sans-serif}
      main{max-width:480px;margin:0 auto;padding:var(--space-8) var(--space-4)}
      .card{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-card);padding:var(--space-5)}
      .top{display:flex;justify-content:space-between;align-items:center;gap:var(--space-3);margin-bottom:var(--space-5);flex-wrap:wrap}
      .brand{display:flex;align-items:center;gap:var(--space-2);font-weight:var(--weight-title);color:var(--navy)}
      h1{font-size:var(--type-page-title);line-height:var(--lh-page-title);font-weight:var(--weight-title);margin:0 0 var(--space-2);color:var(--navy)}
      p{margin:0 0 var(--space-4)}
      .muted,.hint{color:var(--muted);font-size:var(--type-helper);line-height:var(--lh-helper)}
      .field{display:flex;flex-direction:column;gap:var(--space-1);margin-bottom:var(--space-4)}
      label,legend{font-weight:var(--weight-label);display:flex;align-items:center;gap:var(--space-2)}
      .req{color:var(--muted);font-weight:400;font-size:var(--type-helper)}
      input[type=text],input[type=password]{height:var(--control-height);width:100%;padding:0 var(--space-3);font:inherit;color:var(--text);
        background:var(--surface);border:1px solid var(--control-border);border-radius:var(--radius-control)}
      input[aria-invalid=true]{border-color:var(--danger)}
      input:focus-visible,button:focus-visible,a:focus-visible,.choice input:focus-visible+span{outline:3px solid var(--focus);outline-offset:2px}
      fieldset{border:0;padding:0;margin:0 0 var(--space-4)}
      .choices{display:flex;gap:var(--space-2);margin-top:var(--space-1)}
      .choice{flex:1;position:relative}
      .choice input{position:absolute;opacity:0;width:1px;height:1px}
      .choice span{display:flex;align-items:center;justify-content:center;gap:var(--space-2);min-height:var(--control-height);padding:0 var(--space-3);
        border:1px solid var(--control-border);border-radius:var(--radius-control);cursor:pointer;background:var(--surface)}
      .choice input:checked+span{background:var(--selected-bg);color:var(--selected-fg);border-color:var(--selected-fg);font-weight:var(--weight-label)}
      button{display:inline-flex;align-items:center;justify-content:center;gap:var(--space-2);width:100%;min-height:var(--control-height);
        padding:0 var(--space-4);font:inherit;font-weight:var(--weight-label);border-radius:var(--radius-control);cursor:pointer;
        background:var(--action);color:var(--on-action);border:1px solid var(--action)}
      button:hover{background:var(--action-hover)}
      a{color:var(--link)}
      .lang{display:inline-flex;align-items:center;gap:var(--space-1);min-height:44px;padding:0 var(--space-2)}
      .alert{border:1px solid var(--danger-border);background:var(--danger-bg);color:var(--text);border-radius:var(--radius-control);
        padding:var(--space-3);margin-bottom:var(--space-4);display:flex;gap:var(--space-2);align-items:flex-start}
      .alert ul{margin:var(--space-1) 0 0;padding-left:var(--space-5)}
      .error{color:var(--danger);font-size:var(--type-helper);line-height:var(--lh-helper);display:flex;gap:var(--space-1);align-items:center}
      svg{width:var(--icon-md);height:var(--icon-md);flex:none;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
      .help{margin:var(--space-4) 0 0}
      @media (max-width:600px){main{padding:var(--space-5) var(--space-3)}h1{font-size:var(--type-page-title-mobile);line-height:var(--lh-page-title-mobile)}.card{padding:var(--space-4)}}
      """;

  // Line icons in the style the web app uses (24px grid, stroke 2).
  private static final String I_ID = "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3\" y=\"4\" width=\"18\" height=\"16\" rx=\"2\"/><circle cx=\"9\" cy=\"11\" r=\"2\"/><path d=\"M15 9h2M15 13h2M6 17c.6-1.8 1.8-2.5 3-2.5s2.4.7 3 2.5\"/></svg>";
  private static final String I_KEY = "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"7.5\" cy=\"15.5\" r=\"4.5\"/><path d=\"m10.7 12.3 8.8-8.8M16 7l3 3M18 5l2 2\"/></svg>";
  private static final String I_PIN = "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\"/><path d=\"M7 8h.01M12 8h.01M17 8h.01M7 12h.01M12 12h.01M17 12h.01M7 16h.01M12 16h.01M17 16h.01\"/></svg>";
  private static final String I_LOCK = "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"4\" y=\"11\" width=\"16\" height=\"10\" rx=\"2\"/><path d=\"M8 11V7a4 4 0 0 1 8 0v4\"/></svg>";
  private static final String I_LOGIN = "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3\"/></svg>";
  private static final String I_CHECK = "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M20 6 9 17l-5-5\"/></svg>";
  private static final String I_ALERT = "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 8v4M12 16h.01\"/></svg>";
  private static final String I_GLOBE = "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18\"/></svg>";
  private static final String I_HELP = "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.7M12 17h.01\"/></svg>";
  private static final String I_BACK = "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M19 12H5M12 19l-7-7 7-7\"/></svg>";
  private static final String I_HOSPITAL = "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 6v4M10 8h4M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16M3 21h18M9 21v-4h6v4\"/></svg>";

  static String signIn(String lang, String state, String csrf, String typedId, String error) {
    var b = shell(lang, Text.t(lang, "title"));
    b.append("<div class=\"top\"><span class=\"brand\">").append(I_HOSPITAL).append("Medicuria</span>")
        .append("<a class=\"lang\" href=\"/start?state=").append(esc(state)).append("&amp;lang=").append("fr".equals(lang) ? "en" : "fr")
        .append("\" lang=\"").append("fr".equals(lang) ? "en" : "fr").append("\">").append(I_GLOBE).append(Text.t(lang, "switch")).append("</a></div>");
    b.append("<div class=\"card\"><h1>").append(Text.t(lang, "title")).append("</h1><p class=\"muted\">").append(Text.t(lang, "intro")).append("</p>");
    if (error != null) b.append("<div class=\"alert\" role=\"alert\" id=\"err\">").append(I_ALERT).append("<span>").append(esc(error)).append("</span></div>");
    b.append("<form method=\"post\" action=\"/signin\" novalidate><input type=\"hidden\" name=\"csrf\" value=\"").append(esc(csrf)).append("\">");
    b.append("<div class=\"field\"><label for=\"staff_id\">").append(I_ID).append(Text.t(lang, "staff_id")).append(req(lang)).append("</label>")
        .append("<input type=\"text\" id=\"staff_id\" name=\"staff_id\" required autocomplete=\"username\" autocapitalize=\"characters\" spellcheck=\"false\" maxlength=\"40\" value=\"")
        .append(esc(typedId)).append("\" aria-describedby=\"staff_id_hint").append(error != null ? " err" : "").append("\"")
        .append(error != null ? " aria-invalid=\"true\" autofocus" : " autofocus").append(">")
        .append("<span class=\"hint\" id=\"staff_id_hint\">").append(Text.t(lang, "staff_id.hint")).append("</span></div>");
    b.append("<fieldset><legend>").append(Text.t(lang, "method")).append("</legend><div class=\"choices\">")
        .append("<label class=\"choice\"><input type=\"radio\" name=\"method\" value=\"PASSWORD\" checked><span>").append(I_KEY).append(Text.t(lang, "method.password")).append("</span></label>")
        .append("<label class=\"choice\"><input type=\"radio\" name=\"method\" value=\"PIN\"><span>").append(I_PIN).append(Text.t(lang, "method.pin")).append("</span></label>")
        .append("</div></fieldset>");
    b.append("<div class=\"field\"><label for=\"secret\">").append(I_LOCK).append(Text.t(lang, "secret")).append(req(lang)).append("</label>")
        .append("<input type=\"password\" id=\"secret\" name=\"secret\" required autocomplete=\"current-password\" maxlength=\"256\"></div>");
    b.append("<button type=\"submit\">").append(I_LOGIN).append(Text.t(lang, "submit")).append("</button></form>");
    b.append("<p class=\"help hint\">").append(Text.t(lang, "help")).append("</p>").append(recoverLink(lang)).append("</div>");
    return close(b);
  }

  static String first(String lang, String csrf, int pinLength, Map<String, String> errors) {
    var fields = new LinkedHashMap<String, String[]>();
    fields.put("current", new String[] {"first.current", null, "password", "current-password", I_KEY});
    fields.put("new_password", new String[] {"new_password", "new_password.hint", "password", "new-password", I_LOCK});
    fields.put("new_password2", new String[] {"new_password2", null, "password", "new-password", I_LOCK});
    fields.put("new_pin", new String[] {"new_pin", "new_pin.hint", "pin", "off", I_PIN});
    fields.put("new_pin2", new String[] {"new_pin2", null, "pin", "off", I_PIN});
    return setPage(lang, "first.title", "first.intro", "/signin/first", csrf, pinLength, fields, errors);
  }

  static String newPin(String lang, String csrf, int pinLength, Map<String, String> errors) {
    var fields = new LinkedHashMap<String, String[]>();
    fields.put("current", new String[] {"pin.current", null, "password", "current-password", I_KEY});
    fields.put("new_pin", new String[] {"new_pin", "new_pin.hint", "pin", "off", I_PIN});
    fields.put("new_pin2", new String[] {"new_pin2", null, "pin", "off", I_PIN});
    return setPage(lang, "pin.title", "pin.intro", "/signin/pin", csrf, pinLength, fields, errors);
  }

  /** Change PIN: staff ID and password, then the new PIN twice. formError is one message for every refusal (it never says which part was wrong). */
  static String changePin(String lang, String csrf, int pinLength, String typedId, Map<String, String> errors) {
    var fields = new LinkedHashMap<String, String[]>();
    fields.put("staff_id", new String[] {"staff_id", "staff_id.hint", "id", "username", I_ID});
    fields.put("current", new String[] {"pin.current", null, "password", "current-password", I_KEY});
    fields.put("new_pin", new String[] {"new_pin", "new_pin.hint", "pin", "off", I_PIN});
    fields.put("new_pin2", new String[] {"new_pin2", null, "pin", "off", I_PIN});
    return setPage(lang, "change.title", "change.intro", "/change-pin", csrf, pinLength, fields, errors, Map.of("staff_id", typedId));
  }

  // ---- account recovery (drawing 22-account-recovery-and-role, G-S02) ---------------------------------------------------------
  // The pages carry the drawing's own markup (header, main, section#v, .row, button.go, p.err, ids sid/how/code/n1/n2) inside
  // <div class="dw-22">, styled by the drawing's own sheet: src/main/resources/drawn-22.css is a byte copy of
  // apps/web/styles/drawn/22-account-recovery-and-role.css (generated by tools/scope-drawing-css.mjs; DrawnSheetTest compares them).
  // Only a small override follows it, for the rules of section 6 the drawing lacks: icons on buttons, a visible focus ring.

  private static final String DRAWN_22 = sheet();
  private static final String DRAWN_22_OVERRIDE = """
      body{margin:0;background:#F3F7F9}
      .dw-22{--focus:#1664D4;min-height:100vh}
      .dw-22 button{display:inline-flex;align-items:center;justify-content:center;gap:8px}
      .dw-22 svg{width:20px;height:20px;flex:none;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
      .dw-22 :is(input,select,button):focus-visible{outline:3px solid var(--focus);outline-offset:2px}
      .dw-22 input[aria-invalid=true]{border-color:var(--danger)}
      .dw-22 header form{margin:0}
      """;

  private static String sheet() {
    try (var in = Pages.class.getResourceAsStream("/drawn-22.css")) {
      if (in == null) throw new IllegalStateException("drawn-22.css is missing from the jar");
      return new String(in.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
    } catch (java.io.IOException e) {
      throw new IllegalStateException(e);
    }
  }

  private static StringBuilder drawn22(String lang, String title, String otherLang, String langAction) {
    var b = new StringBuilder(8192).append("<!DOCTYPE html><html lang=\"").append("fr".equals(lang) ? "fr" : "en")
        .append("\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"robots\" content=\"noindex\"><title>")
        .append(esc(title)).append(" · Medicuria</title><style>").append(DRAWN_22).append(DRAWN_22_OVERRIDE).append("</style></head><body><div class=\"dw-22\"><header><b>MEDICURIA</b>");
    if (otherLang != null)
      b.append("<form method=\"get\" action=\"").append(langAction).append("\"><input type=\"hidden\" name=\"lang\" value=\"").append(otherLang)
          .append("\"><button type=\"submit\" id=\"lang\" lang=\"").append(otherLang).append("\">").append(I_GLOBE).append(Text.t(lang, "switch")).append("</button></form>");
    return b.append("</header><main><section id=\"v\" aria-live=\"polite\">");
  }

  private static String closeDrawn22(StringBuilder b) { return b.append("</section></main></div></body></html>").toString(); }

  private static void field22(StringBuilder b, String lang, String id, String name, String labelKey, String type, String autocomplete, String value, boolean invalid, String hintId) {
    b.append("<label for=\"").append(id).append("\">").append(Text.t(lang, labelKey)).append("</label><input id=\"").append(id).append("\" name=\"").append(name)
        .append("\" type=\"").append(type).append("\" required autocomplete=\"").append(autocomplete).append("\" maxlength=\"256\" value=\"").append(esc(value)).append("\"");
    if (invalid) b.append(" aria-invalid=\"true\"");
    b.append(" aria-describedby=\"").append(hintId != null ? hintId + " " : "").append("err\">");
  }

  private static void error22(StringBuilder b, String message) {
    b.append("<p class=\"err\" role=\"alert\" id=\"err\">").append(message == null ? "" : esc(message)).append("</p>");
  }

  /** Step 1: staff ID and how the person will confirm it is them. The same page and answer whether or not the ID exists. */
  static String recoverStart(String lang, String csrf, java.util.List<String> methods, String typedId, String method, String error) {
    String other = "fr".equals(lang) ? "en" : "fr";
    var b = drawn22(lang, Text.t(lang, "recover.title"), other, "/recover");
    b.append("<h1>").append(Text.t(lang, "recover.title")).append("</h1><p>").append(Text.t(lang, "recover.intro")).append("</p>");
    b.append("<form method=\"post\" action=\"/recover\" novalidate><input type=\"hidden\" name=\"csrf\" value=\"").append(esc(csrf)).append("\">");
    field22(b, lang, "sid", "staff_id", "staff_id", "text", "username", typedId, error != null, null);
    b.append("<label for=\"how\">").append(Text.t(lang, "recover.how")).append("</label><select id=\"how\" name=\"how\" required aria-describedby=\"err\"><option value=\"\">")
        .append(Text.t(lang, "recover.choose")).append("</option>");
    for (String m : methods)
      b.append("<option value=\"").append(esc(m)).append("\"").append(m.equals(method) ? " selected" : "").append(">").append(Text.t(lang, "recover.how." + m)).append("</option>");
    b.append("</select>");
    error22(b, error);
    b.append("<div class=\"row\"><button type=\"submit\" form=\"back\">").append(I_BACK).append(Text.t(lang, "recover.back")).append("</button>")
        .append("<button type=\"submit\" class=\"go\">").append(I_CHECK).append(Text.t(lang, "recover.continue")).append("</button></div></form>")
        .append("<form id=\"back\" method=\"get\" action=\"/login\"><input type=\"hidden\" name=\"lang\" value=\"").append(esc(lang)).append("\"></form>");
    return closeDrawn22(b);
  }

  /** Step 2: the code, then the new PIN or password twice. One message for a wrong or expired code, so nothing says whether the ID exists. */
  static String recoverCode(String lang, String csrf, int pinLength, int codeMinutes, Map<String, String> errors) {
    var b = drawn22(lang, Text.t(lang, "recover.code.title"), null, null);
    b.append("<h1>").append(Text.t(lang, "recover.code.title")).append("</h1><p>").append(Text.t(lang, "recover.code.intro").replace("{m}", String.valueOf(codeMinutes))).append("</p>");
    b.append("<form method=\"post\" action=\"/recover/code\" novalidate><input type=\"hidden\" name=\"csrf\" value=\"").append(esc(csrf)).append("\">");
    field22(b, lang, "code", "code", "recover.code", "text", "off", "", errors.containsKey("code"), null);
    field22(b, lang, "n1", "new_secret", "recover.new", "password", "new-password", "", errors.containsKey("new_secret"), "n1_hint");
    b.append("<p id=\"n1_hint\">").append(Text.t(lang, "recover.new.hint").replace("{n}", String.valueOf(pinLength))).append("</p>");
    field22(b, lang, "n2", "new_secret2", "recover.new2", "password", "new-password", "", errors.containsKey("new_secret2"), null);
    var messages = new StringBuilder();
    for (String name : new String[] {"code", "new_secret", "new_secret2"})
      if (errors.containsKey(name)) messages.append(messages.length() > 0 ? " " : "").append(errors.get(name));
    error22(b, messages.length() == 0 ? null : messages.toString());
    b.append("<div class=\"row\"><button type=\"submit\" form=\"back\">").append(I_BACK).append(Text.t(lang, "recover.back2")).append("</button>")
        .append("<button type=\"submit\" class=\"go\">").append(I_CHECK).append(Text.t(lang, "recover.verify")).append("</button></div></form>")
        .append("<form id=\"back\" method=\"get\" action=\"/recover\"><input type=\"hidden\" name=\"lang\" value=\"").append(esc(lang)).append("\"></form>");
    return closeDrawn22(b);
  }

  static String recoverDone(String lang) {
    var b = drawn22(lang, Text.t(lang, "recover.done.title"), null, null);
    b.append("<h1 class=\"ok\">").append(Text.t(lang, "recover.done.title")).append("</h1><p role=\"status\">").append(Text.t(lang, "recover.done.body")).append("</p>")
        .append("<div class=\"row\"><button type=\"submit\" class=\"go\" form=\"signin\">").append(I_LOGIN).append(Text.t(lang, "recover.done.button")).append("</button></div>")
        .append("<form id=\"signin\" method=\"get\" action=\"/login\"><input type=\"hidden\" name=\"lang\" value=\"").append(esc(lang)).append("\"></form>");
    return closeDrawn22(b);
  }

  /** The small "Forgot your PIN or password?" link under the sign-in form. */
  static String recoverLink(String lang) {
    return "<p class=\"help hint\"><a href=\"/recover?lang=" + esc(lang) + "\">" + Text.t(lang, "recover.link") + "</a></p>";
  }

  /** A short confirmation with a check icon (not an alert). */
  static String done(String lang, String title, String body) {
    var b = shell(lang, title);
    b.append("<div class=\"top\"><span class=\"brand\">").append(I_HOSPITAL).append("Medicuria</span></div>");
    b.append("<div class=\"card\"><h1>").append(esc(title)).append("</h1><p role=\"status\">").append(I_CHECK).append(esc(body)).append("</p></div>");
    return close(b);
  }

  static String message(String lang, String title, String body) {
    var b = shell(lang, title);
    b.append("<div class=\"card\"><h1>").append(esc(title)).append("</h1><div class=\"alert\" role=\"alert\">").append(I_ALERT)
        .append("<span>").append(esc(body)).append("</span></div></div>");
    return close(b);
  }

  /** fields: name → {label key, hint key, kind (password|pin), autocomplete, icon}. */
  private static String setPage(String lang, String titleKey, String introKey, String action, String csrf, int pinLength,
      Map<String, String[]> fields, Map<String, String> errors) {
    return setPage(lang, titleKey, introKey, action, csrf, pinLength, fields, errors, Map.of());
  }

  private static String setPage(String lang, String titleKey, String introKey, String action, String csrf, int pinLength,
      Map<String, String[]> fields, Map<String, String> errors, Map<String, String> values) {
    var b = shell(lang, Text.t(lang, titleKey));
    b.append("<div class=\"top\"><span class=\"brand\">").append(I_HOSPITAL).append("Medicuria</span></div>");
    b.append("<div class=\"card\"><h1>").append(Text.t(lang, titleKey)).append("</h1><p class=\"muted\">").append(Text.t(lang, introKey)).append("</p>");
    if (!errors.isEmpty()) {
      b.append("<div class=\"alert\" role=\"alert\">").append(I_ALERT).append("<div>").append(Text.t(lang, "summary")).append("<ul>");
      for (String name : fields.keySet())
        if (errors.containsKey(name)) b.append("<li><a href=\"#").append(name).append("\">").append(esc(errors.get(name))).append("</a></li>");
      b.append("</ul></div></div>");
    }
    b.append("<form method=\"post\" action=\"").append(action).append("\" novalidate><input type=\"hidden\" name=\"csrf\" value=\"").append(esc(csrf)).append("\">");
    boolean focused = false;
    for (var e : fields.entrySet()) {
      String name = e.getKey(), err = errors.get(name);
      String[] f = e.getValue();
      boolean pin = "pin".equals(f[2]);
      String describedBy = (f[1] != null ? name + "_hint " : "") + (err != null ? name + "_err" : "");
      b.append("<div class=\"field\"><label for=\"").append(name).append("\">").append(f[4]).append(Text.t(lang, f[0])).append(req(lang)).append("</label>");
      boolean text = "id".equals(f[2]);
      b.append("<input type=\"").append(text ? "text" : "password").append("\" id=\"").append(name).append("\" name=\"").append(name).append("\" required autocomplete=\"").append(f[3]).append("\"");
      if (text) b.append(" autocapitalize=\"characters\" spellcheck=\"false\" maxlength=\"40\" value=\"").append(esc(values.getOrDefault(name, ""))).append("\"");
      else if (pin) b.append(" inputmode=\"numeric\" pattern=\"[0-9]*\" maxlength=\"").append(pinLength).append("\"");
      else b.append(" maxlength=\"256\"");
      if (!describedBy.isBlank()) b.append(" aria-describedby=\"").append(describedBy.strip()).append("\"");
      if (err != null) b.append(" aria-invalid=\"true\"");
      if (!focused && (errors.isEmpty() || err != null)) { b.append(" autofocus"); focused = true; }
      b.append(">");
      if (f[1] != null) b.append("<span class=\"hint\" id=\"").append(name).append("_hint\">").append(Text.t(lang, f[1]).replace("{n}", String.valueOf(pinLength))).append("</span>");
      if (err != null) b.append("<span class=\"error\" id=\"").append(name).append("_err\">").append(I_ALERT).append(esc(err)).append("</span>");
      b.append("</div>");
    }
    b.append("<button type=\"submit\">").append(I_CHECK).append(Text.t(lang, "save")).append("</button></form>");
    b.append("<p class=\"help hint\">").append(Text.t(lang, "help")).append("</p></div>");
    return close(b);
  }

  private static String req(String lang) { return " <span class=\"req\">(" + Text.t(lang, "required") + ")</span>"; }

  private static StringBuilder shell(String lang, String title) {
    return new StringBuilder(8192).append("<!DOCTYPE html><html lang=\"").append("fr".equals(lang) ? "fr" : "en")
        .append("\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"robots\" content=\"noindex\"><title>")
        .append(esc(title)).append(" · Medicuria</title><style>").append(STYLE).append("</style></head><body><main>");
  }

  private static String close(StringBuilder b) { return b.append("</main></body></html>").toString(); }

  static String esc(String s) {
    if (s == null) return "";
    StringBuilder o = new StringBuilder(s.length() + 16);
    for (char c : s.toCharArray()) {
      switch (c) {
        case '&' -> o.append("&amp;");
        case '<' -> o.append("&lt;");
        case '>' -> o.append("&gt;");
        case '"' -> o.append("&quot;");
        case '\'' -> o.append("&#39;");
        default -> o.append(c);
      }
    }
    return o.toString();
  }
}
