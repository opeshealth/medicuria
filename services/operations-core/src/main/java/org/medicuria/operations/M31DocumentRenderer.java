package org.medicuria.operations;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.web.util.HtmlUtils;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Renders a document from its published template definition (validated by M31TemplateDefinitions) and the author's values.
 * {@link #body} is deterministic and is what gets stored, digested and signed. {@link #page} wraps those unchanged stored
 * bytes with the signature and print-control details of one release; it never re-renders signed content.
 */
final class M31DocumentRenderer {
 private M31DocumentRenderer(){}
 private static WorkflowViolation invalid(){return new WorkflowViolation("invalid_document_content");}
 private static String esc(Object value){return HtmlUtils.htmlEscape(String.valueOf(value),"UTF-8");}
 @SuppressWarnings("unchecked") private static Map<String,Object> map(Object v){return (Map<String,Object>)v;}
 @SuppressWarnings("unchecked") private static List<Map<String,Object>> list(Object v){return (List<Map<String,Object>>)v;}
 private static String label(Object bilingual,String language){return String.valueOf(map(bilingual).get(language));}

 /** Bounds regex work: template patterns are authored by staff and could backtrack without limit. */
 private static final class Bounded implements CharSequence {
  private final CharSequence text;private final int[] left;
  Bounded(CharSequence text,int[] left){this.text=text;this.left=left;}
  public int length(){return text.length();}
  public char charAt(int i){if(--left[0]<0)throw invalid();return text.charAt(i);}
  public CharSequence subSequence(int a,int b){return new Bounded(text.subSequence(a,b),left);}
  @Override public String toString(){return text.toString();}
 }
 /** Returns the accepted, sorted values; blank optional values are dropped. Anything outside the template is refused. */
 static TreeMap<String,String> values(Map<String,Object> definition,Map<String,Object> raw){
  if(raw==null)throw invalid();
  var accepted=new TreeMap<String,String>();
  Set<String> known=new HashSet<>();
  for(var section:list(definition.get("sections")))for(var field:list(section.get("fields"))){
   String key=(String)field.get("key"),type=(String)field.get("type");
   known.add(key);
   Object given=raw.get(key);
   if(given!=null&&!(given instanceof String))throw invalid();
   String value=given==null?"":((String)given).replace("\r\n","\n").strip();
   boolean unticked=type.equals("checkbox")&&value.equals("false");
   if(value.isEmpty()||unticked){
    // an unticked required box is a refusal to confirm, so it cannot be submitted
    if(Boolean.TRUE.equals(field.get("required")))throw new WorkflowViolation("required_document_field_missing");
    if(unticked)accepted.put(key,value);
    continue;
   }
   if(value.length()>4000||value.chars().anyMatch(c->c<32&&!(type.equals("textarea")&&(c=='\n'||c=='\t'))))throw invalid();
   Map<String,Object> rule=field.get("validation")==null?Map.of():map(field.get("validation"));
   try{
    switch(type){
     case "number" -> {
      if(!value.matches("-?\\d{1,15}(\\.\\d{1,10})?"))throw invalid();
      var n=new BigDecimal(value);
      if(rule.get("min")!=null&&n.compareTo(new BigDecimal(rule.get("min").toString()))<0)throw invalid();
      if(rule.get("max")!=null&&n.compareTo(new BigDecimal(rule.get("max").toString()))>0)throw invalid();
     }
     case "date" -> LocalDate.parse(value);
     case "datetime" -> LocalDateTime.parse(value);
     case "checkbox" -> {if(!value.equals("true"))throw invalid();}
     case "select" -> {if(list(field.get("options")).stream().noneMatch(o->value.equals(o.get("value"))))throw invalid();}
     default -> {}
    }
    if(rule.get("pattern") instanceof String p&&!p.isEmpty()
     &&!Pattern.compile(p).matcher(new Bounded(value,new int[]{200_000})).matches())throw invalid();
   }catch(java.time.DateTimeException | java.util.regex.PatternSyntaxException | StackOverflowError e){throw invalid();}
   accepted.put(key,value);
  }
  if(!known.containsAll(raw.keySet()))throw invalid();
  return accepted;
 }
 /**
  * The document itself. The same inputs always give the same bytes, because their digest is what is signed: a change here changes every new
  * digest. Every value is escaped.
  */
 static String body(UUID document,String title,String templateTitle,String schemaVersion,String language,
                    Map<String,Object> definition,Map<String,String> values){
  boolean fr=language.equals("fr");
  Object columns=definition.get("layout")==null?null:map(definition.get("layout")).get("columns");
  var h=new StringBuilder("<article lang=\"").append(language).append("\" data-document=\"").append(document)
   .append("\" data-columns=\"").append(esc(columns==null?1:columns)).append("\"><h1>").append(esc(title)).append("</h1><p>")
   .append(esc(templateTitle)).append(fr?" – version du modèle ":" – template version ").append(esc(schemaVersion)).append("</p>");
  for(var section:list(definition.get("sections"))){
   h.append("<section><h2>").append(esc(label(section.get("title"),language))).append("</h2><dl>");
   for(var field:list(section.get("fields"))){
    String value=values.get((String)field.get("key"));
    String shown=value==null?"—":switch((String)field.get("type")){
     case "checkbox" -> value.equals("true")?(fr?"Oui":"Yes"):(fr?"Non":"No");
     case "select" -> list(field.get("options")).stream().filter(o->value.equals(o.get("value"))).findFirst()
      .map(o->label(o.get("label"),language)).orElseThrow(M31DocumentRenderer::invalid);
     default -> value;
    };
    h.append("<div><dt>").append(esc(label(field.get("label"),language))).append("</dt><dd>").append(esc(shown)).append("</dd></div>");
   }
   h.append("</dl></section>");
  }
  return h.append("</article>").toString();
 }
 record Issue(UUID document,UUID printId,long version,String language,String kind,long copy,long sequence,String purpose,
  UUID printedBy,String printedAt,String signatureRef,UUID signedBy,String signedAt,String digest,String retentionCode){}
 private static final String CSS="@page{size:A4;margin:14mm}body{font:11pt/1.4 system-ui,Arial,sans-serif;color:#000;background:#fff;margin:0}"+
  "table{width:100%;border-collapse:collapse;table-layout:fixed}thead{display:table-header-group}tfoot{display:table-footer-group}td{padding:0;text-align:left}"+
  ".strip{font-size:9pt;border-bottom:1px solid #000;padding:0 0 2mm;margin:0 0 4mm;overflow-wrap:anywhere}"+
  "tfoot .strip{border:0;border-top:1px solid #000;padding:2mm 0 0;margin:4mm 0 0}"+
  "h1{font-size:16pt;margin:0 0 2mm}h2{font-size:12pt;margin:5mm 0 2mm;break-after:avoid}dl{margin:0;display:grid;gap:2mm 6mm}"+
  "[data-columns=\"2\"] dl{grid-template-columns:1fr 1fr}dt{font-weight:700}dd{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}"+
  ".control{margin-top:8mm;border:1px solid #000;padding:3mm;font-size:9pt;break-inside:avoid}.control h2{margin-top:0}.control dl{gap:1mm}";
 private static void row(StringBuilder h,String name,Object value){
  h.append("<div><dt>").append(esc(name)).append("</dt><dd>").append(esc(value)).append("</dd></div>");
 }
 /** Letterhead of the facility. It stands outside the signed bytes and names nothing the hospital did not enter. */
 private static String brand(String...lines){
  var h=new StringBuilder();
  for(String l:lines)if(!l.isBlank())h.append("<p class=\"strip\" style=\"white-space:pre-wrap\">").append(esc(l)).append("</p>");
  return h.toString();
 }
 /** The printed page around the stored body: letterhead, copy mark, signature and print details. Never changes the body. */
 static String page(String storedBody,Issue i,SigningSettings.Branding b){
  boolean fr=i.language().equals("fr");
  String kind=switch(i.kind()){
   case "ORIGINAL" -> fr?"PREMIER EXEMPLAIRE":"FIRST PRINT";
   case "COPY" -> fr?"COPIE SUPPLÉMENTAIRE":"ADDITIONAL COPY";
   default -> fr?"RÉIMPRESSION":"REPRINT";
  };
  String mark=kind+(fr?" – exemplaire n° ":" – copy no. ")+i.copy();
  String strip="<p class=\"strip\">"+esc("Document "+i.document()+" – version "+i.version()+" – "+mark)+"</p>";
  var h=new StringBuilder("<!doctype html><html lang=\"").append(i.language()).append("\"><head><meta charset=\"utf-8\"><title>")
   .append(esc(mark)).append("</title><style>").append(CSS).append("</style></head><body data-print-release=\"").append(i.printId())
   .append("\"><table role=\"presentation\"><thead><tr><td>").append(brand(fr?b.nameFr():b.nameEn(),b.address(),b.contact())).append(strip).append("</td></tr></thead><tfoot><tr><td>")
   .append(strip).append(brand(fr?b.footerFr():b.footerEn())).append("</td></tr></tfoot><tbody><tr><td>").append(storedBody).append("<section class=\"control\"><h2>")
   .append(fr?"Signature et contrôle d&#39;impression":"Signature and print control").append("</h2><dl>");
  if(i.signatureRef().startsWith(OperationsStore.NATIVE_SIGNATURE))row(h,fr?"Signature numérique interne":"Internal digital signature",i.signatureRef());
  else row(h,fr?"Référence de signature vérifiée indépendamment":"Independently verified signature reference",i.signatureRef());
  row(h,fr?"Signature enregistrée par":"Signature recorded by",i.signedBy());
  row(h,fr?"Signature enregistrée le":"Signature recorded at",i.signedAt());
  row(h,fr?"Empreinte SHA-256 du contenu signé":"SHA-256 of the signed content",i.digest());
  row(h,fr?"Code de conservation":"Retention code",i.retentionCode());
  row(h,fr?"Numéro d'impression":"Print number",i.sequence()+" ("+i.printId()+")");
  row(h,fr?"Motif d'impression":"Print purpose",i.purpose());
  row(h,fr?"Imprimé par":"Printed by",i.printedBy());
  row(h,fr?"Imprimé le":"Printed at",i.printedAt());
  return h.append("</dl></section></td></tr></tbody></table></body></html>").toString();
 }
}
