package org.medicuria.operations.domain;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.util.*;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;
import javax.xml.stream.XMLInputFactory;
import javax.xml.stream.XMLStreamConstants;
import javax.xml.stream.XMLStreamException;
import javax.xml.stream.XMLStreamReader;

/**
 * The opening-stock file of the stores (owner, 28 December 2026: "Stock will be loaded via Excel"): the template the hospital downloads, and the
 * reading of the file it sends back. Excel workbooks (.xlsx) are written and read here with the JDK alone (a workbook is a zip of XML parts), so the
 * service needs no spreadsheet library. A file saved from Excel as CSV is read too, with a comma, a semicolon (French Excel) or a tab between the
 * cells, in UTF-8 or in the Windows encoding Excel writes.
 * Refused: a workbook with macros (.xlsm), the old .xls format, a password-protected workbook and any other kind of file. A workbook is read with
 * external entities and DTDs off and with a bound on what it unpacks to. This class holds no hospital rule and reads no database: it turns a file
 * into rows of text, and a list of the hospital's own values into a template. Stable refusals: opening_file_type_refused,
 * opening_file_macros_refused, opening_file_unreadable, opening_file_too_large, opening_file_too_many_rows, opening_file_headings_missing,
 * opening_file_empty.
 */
public final class OpeningStockFile {
 private OpeningStockFile(){}

 /** One column of the file: its key, its heading in English and in French, and whether a line must fill it. */
 public record Column(String key,String en,String fr,boolean required){}
 /** The columns in the order of the template. A file may leave out or reorder the columns that are not required: they are found by their heading. */
 public static final List<Column> COLUMNS=List.of(
  new Column("code","Item code","Code article",true),
  new Column("name","Item name","Nom de l\u2019article",true),
  new Column("nameFr","French name","Nom en fran\u00e7ais",false),
  new Column("category","Category","Cat\u00e9gorie",true),
  new Column("unit","Unit","Unit\u00e9",true),
  new Column("packSize","Pack size","Taille du conditionnement",false),
  new Column("location","Store / location","Magasin / emplacement",true),
  new Column("batch","Batch / lot number","Num\u00e9ro de lot",false),
  new Column("expiry","Expiry date (DD/MM/YYYY)","Date de p\u00e9remption (JJ/MM/AAAA)",false),
  new Column("quantity","Quantity","Quantit\u00e9",true),
  new Column("unitCost","Unit cost","Co\u00fbt unitaire",false),
  new Column("reorderLevel","Reorder level","Seuil de commande",false),
  new Column("minimum","Minimum","Minimum",false),
  new Column("maximum","Maximum","Maximum",false),
  new Column("controlled","Controlled medicine (yes/no)","M\u00e9dicament contr\u00f4l\u00e9 (oui/non)",false),
  new Column("note","Note","Remarque",false));
 /** A line whose item code begins with one of these is the example of the template and is never loaded. */
 static final List<String> EXAMPLE_MARKS=List.of("EXAMPLE","EXEMPLE");
 public static final String EXAMPLE_CODE="EXAMPLE-001";
 public static final String SHEET_NAME="Opening stock";
 public static final String XLSX_TYPE="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
 /** What a workbook may unpack to, whatever its size on disk. */
 private static final long UNPACKED_LIMIT=64L*1024*1024;
 private static final int CELL_LIMIT=2000,COLUMN_LIMIT=64,PART_LIMIT=4000;

 public enum Kind{XLSX,CSV}
 /** One line of the file: its number as Excel shows it, and its cells by the key of their column ("" where the file gives nothing). */
 public record Row(int line,Map<String,String> cells){
  public String get(String key){String v=cells.get(key);return v==null?"":v;}
 }
 /** The file as read. date1904: the workbook counts its dates from 1904 (old Excel for Mac). missing: the columns the file does not have. */
 public record Sheet(Kind kind,List<Row> rows,boolean date1904,List<String> missing){}

 private static WorkflowViolation refused(String code){return new WorkflowViolation(code);}

 // ================================================================ reading
 /**
  * Reads the file. maxRows is the hospital's limit on the lines of one file. The headings are looked for in the first 20 lines, in English or in
  * French; the example line and empty lines are left out; every other line below the headings is a row.
  */
 public static Sheet read(byte[] file,String fileName,int maxRows){
  if(file==null||file.length==0)throw refused("opening_file_empty");
  String name=fileName==null?"":fileName.strip().toLowerCase(Locale.ROOT);
  boolean zip=file.length>=4&&file[0]=='P'&&file[1]=='K'&&file[2]==3&&file[3]==4;
  boolean ole=file.length>=4&&(file[0]&0xff)==0xD0&&(file[1]&0xff)==0xCF&&(file[2]&0xff)==0x11&&(file[3]&0xff)==0xE0;
  if(name.endsWith(".xlsm")||name.endsWith(".xltm")||name.endsWith(".xlsb"))throw refused("opening_file_macros_refused");
  // The old .xls format and a workbook with a password are both this kind of file: neither is read.
  if(ole)throw refused("opening_file_type_refused");
  final List<String[]> grid;final boolean d1904;final Kind kind;
  if(name.endsWith(".xlsx")){
   if(!zip)throw refused("opening_file_type_refused");
   Workbook w=workbook(file,maxRows);grid=w.grid;d1904=w.date1904;kind=Kind.XLSX;
  }else if(name.endsWith(".csv")){
   if(zip)throw refused("opening_file_type_refused");
   grid=csv(file,maxRows);d1904=false;kind=Kind.CSV;
  }else throw refused("opening_file_type_refused");
  return rows(kind,grid,d1904,maxRows);
 }

 /** A heading as it is compared: small letters, no accent, no star, no unit in brackets, one space between words. */
 static String plain(String v){
  if(v==null)return "";
  String t=java.text.Normalizer.normalize(v,java.text.Normalizer.Form.NFD).replaceAll("\\p{M}","").toLowerCase(Locale.ROOT);
  t=t.replace('\u2019','\'').replaceAll("\\([^)]*\\)"," ").replace("*"," ").replaceAll("[\\s\\u00a0\\u202f]+"," ").strip();
  return t;
 }
 /** A word as it is compared with the hospital's lists: small letters, no accent, one space between words. */
 public static String plainText(String v){return plain(v);}
 /** The name of a file without its folder, as one line of at most 200 characters. */
 public static String cleanName(String v){
  String t=clean(v==null?"":v);
  int cut=Math.max(t.lastIndexOf('/'),t.lastIndexOf('\\'));
  if(cut>=0)t=t.substring(cut+1).strip();
  return t.length()>200?t.substring(t.length()-200):t;
 }
 private static final Map<String,String> HEADINGS=headings();
 private static Map<String,String> headings(){
  Map<String,String> m=new HashMap<>();
  for(Column c:COLUMNS){m.put(plain(c.en()),c.key());m.put(plain(c.fr()),c.key());}
  // Words the hospital's own lists often use for the same columns.
  m.put("code","code");m.put("item","name");m.put("article","name");m.put("designation","name");m.put("name","name");m.put("nom","name");
  m.put("category / class","category");m.put("categorie / classe","category");m.put("class","category");m.put("classe","category");
  m.put("store","location");m.put("location","location");m.put("magasin","location");m.put("emplacement","location");
  m.put("batch","batch");m.put("lot","batch");m.put("batch number","batch");m.put("lot number","batch");m.put("numero de lot","batch");
  m.put("expiry date","expiry");m.put("expiry","expiry");m.put("date de peremption","expiry");m.put("peremption","expiry");
  m.put("qty","quantity");m.put("qte","quantity");m.put("unit cost","unitCost");m.put("cout unitaire","unitCost");m.put("prix unitaire","unitCost");
  m.put("controlled","controlled");m.put("controle","controlled");m.put("controlled medicine","controlled");m.put("medicament controle","controlled");
  m.put("notes","note");m.put("remarques","note");m.put("observation","note");
  return Map.copyOf(m);
 }
 private static boolean blank(String[] line){for(String c:line)if(c!=null&&!c.isBlank())return false;return true;}
 /** How many cells of the line are known headings. */
 private static int headingCells(String[] line){int n=0;for(String c:line)if(c!=null&&HEADINGS.containsKey(plain(c)))n++;return n;}

 private static Sheet rows(Kind kind,List<String[]> grid,boolean d1904,int maxRows){
  int head=-1;
  for(int i=0;i<grid.size()&&i<20;i++)if(headingCells(grid.get(i))>=3){head=i;break;}
  if(head<0)throw refused("opening_file_headings_missing");
  String[] titles=grid.get(head);
  Map<String,Integer> at=new LinkedHashMap<>();
  for(int c=0;c<titles.length;c++){String key=HEADINGS.get(plain(titles[c]));if(key!=null)at.putIfAbsent(key,c);}
  List<String> missing=new ArrayList<>();
  for(Column c:COLUMNS)if(c.required()&&!at.containsKey(c.key()))missing.add(c.key());
  List<Row> out=new ArrayList<>();
  for(int i=head+1;i<grid.size();i++){
   String[] line=grid.get(i);
   if(blank(line))continue;
   // The second line of headings (the other language) is not a row.
   if(headingCells(line)>=3)continue;
   Map<String,String> cells=new LinkedHashMap<>();
   for(Column c:COLUMNS){Integer col=at.get(c.key());String v=col==null||col>=line.length||line[col]==null?"":clean(line[col]);cells.put(c.key(),v);}
   String code=cells.get("code").toUpperCase(Locale.ROOT);
   if(EXAMPLE_MARKS.stream().anyMatch(code::startsWith))continue;
   if(out.size()>=maxRows)throw refused("opening_file_too_many_rows");
   out.add(new Row(i+1,Collections.unmodifiableMap(cells)));
  }
  return new Sheet(kind,List.copyOf(out),d1904,List.copyOf(missing));
 }
 /** One cell as text: one line, no control character, no space at the ends. */
 static String clean(String v){
  StringBuilder b=new StringBuilder(v.length());
  for(int i=0;i<v.length();i++){char ch=v.charAt(i);b.append(ch<32||ch==0x7f||ch=='\u00a0'||ch=='\u202f'?' ':ch);}
  String t=b.toString().replaceAll(" {2,}"," ").strip();
  return t.length()>CELL_LIMIT?t.substring(0,CELL_LIMIT):t;
 }

 // ---------------------------------------------------------------- CSV
 static List<String[]> csv(byte[] file,int maxRows){
  for(byte b:file)if(b==0)throw refused("opening_file_type_refused");
  String text;
  try{
   text=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT)
    .decode(ByteBuffer.wrap(file)).toString();
  }catch(CharacterCodingException e){
   // "CSV (separated by semicolons)" of Excel on Windows is written in the Windows encoding, not in UTF-8.
   text=new String(file,Charset.forName("windows-1252"));
  }
  if(text.startsWith("\ufeff"))text=text.substring(1);
  char sep=0;
  // Excel's own first line "sep=;" names the separator.
  if(text.regionMatches(true,0,"sep=",0,4)&&text.length()>4){
   sep=text.charAt(4);int nl=text.indexOf('\n');text=nl<0?"":text.substring(nl+1);
  }
  if(sep==0)sep=separator(text);
  List<String[]> out=new ArrayList<>();
  List<String> line=new ArrayList<>();
  StringBuilder cell=new StringBuilder();
  boolean quoted=false,any=false;
  int limit=maxRows+PART_LIMIT;
  for(int i=0;i<text.length();i++){
   char ch=text.charAt(i);
   if(quoted){
    if(ch=='"'){if(i+1<text.length()&&text.charAt(i+1)=='"'){cell.append('"');i++;}else quoted=false;}
    else cell.append(ch);
    continue;
   }
   if(ch=='"'&&cell.length()==0){quoted=true;any=true;continue;}
   if(ch==sep){line.add(cell.toString());cell.setLength(0);any=true;continue;}
   if(ch=='\r')continue;
   if(ch=='\n'){
    line.add(cell.toString());cell.setLength(0);out.add(line.toArray(String[]::new));line=new ArrayList<>();any=false;
    if(out.size()>limit)throw refused("opening_file_too_many_rows");
    continue;
   }
   cell.append(ch);any=true;
  }
  if(any||cell.length()>0||!line.isEmpty()){line.add(cell.toString());out.add(line.toArray(String[]::new));}
  return out;
 }
 /** The separator of the file: the one of comma, semicolon and tab that the line of headings uses most. */
 private static char separator(String text){
  int best=0;char sep=',';
  int from=0;
  for(int n=0;n<20&&from<text.length();n++){
   int nl=text.indexOf('\n',from);String l=nl<0?text.substring(from):text.substring(from,nl);from=nl<0?text.length():nl+1;
   for(char c:new char[]{';',',','\t'}){
    if(headingCells(l.split(java.util.regex.Pattern.quote(String.valueOf(c)),-1))<3)continue;
    int count=0;boolean q=false;
    for(int i=0;i<l.length();i++){char ch=l.charAt(i);if(ch=='"')q=!q;else if(ch==c&&!q)count++;}
    if(count>best){best=count;sep=c;}
   }
   if(best>0)break;
  }
  return sep;
 }

 // ---------------------------------------------------------------- XLSX
 private record Workbook(List<String[]> grid,boolean date1904){}
 private static XMLInputFactory xml(){
  XMLInputFactory f=XMLInputFactory.newInstance();
  f.setProperty(XMLInputFactory.SUPPORT_DTD,false);
  f.setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES,false);
  f.setProperty(XMLInputFactory.IS_NAMESPACE_AWARE,false);
  f.setProperty(XMLInputFactory.IS_COALESCING,true);
  return f;
 }
 /** The local name of an element, with or without a prefix. */
 private static String local(XMLStreamReader r){String n=r.getLocalName();int i=n.indexOf(':');return i<0?n:n.substring(i+1);}
 private static String attr(XMLStreamReader r,String name){
  for(int i=0;i<r.getAttributeCount();i++){
   String n=r.getAttributeLocalName(i);String p=r.getAttributePrefix(i);
   String full=p==null||p.isEmpty()?n:p+":"+n;
   if(full.equals(name)||n.equals(name))return r.getAttributeValue(i);
  }
  return null;
 }
 private static void skip(XMLStreamReader r)throws XMLStreamException{
  int depth=1;
  while(depth>0&&r.hasNext()){int e=r.next();if(e==XMLStreamConstants.START_ELEMENT)depth++;else if(e==XMLStreamConstants.END_ELEMENT)depth--;}
 }
 private static Workbook workbook(byte[] file,int maxRows){
  Map<String,byte[]> parts=new HashMap<>();
  long total=0;int entries=0;
  try(ZipInputStream zip=new ZipInputStream(new ByteArrayInputStream(file))){
   ZipEntry e;byte[] buf=new byte[8192];
   while((e=zip.getNextEntry())!=null){
    if(++entries>PART_LIMIT)throw refused("opening_file_too_large");
    String n=e.getName().replace('\\','/');
    String low=n.toLowerCase(Locale.ROOT);
    if(low.endsWith("vbaproject.bin")||low.contains("/macrosheets/")||low.contains("/dialogsheets/"))throw refused("opening_file_macros_refused");
    boolean keep=n.equals("[Content_Types].xml")||n.equals("xl/workbook.xml")||n.equals("xl/_rels/workbook.xml.rels")
     ||n.equals("xl/sharedStrings.xml")||(n.startsWith("xl/worksheets/")&&low.endsWith(".xml")&&n.indexOf('/',14)<0);
    ByteArrayOutputStream kept=keep?new ByteArrayOutputStream():null;
    int read;
    // Every part is unpacked here, under the bound, also the ones that are not read: none is left to be skipped unseen.
    while((read=zip.read(buf))>0){
     total+=read;
     if(total>UNPACKED_LIMIT)throw refused("opening_file_too_large");
     if(kept!=null)kept.write(buf,0,read);
    }
    if(kept!=null)parts.put(n,kept.toByteArray());
   }
  }catch(IOException ex){throw refused("opening_file_unreadable");}
  byte[] types=parts.get("[Content_Types].xml"),book=parts.get("xl/workbook.xml");
  if(types==null||book==null)throw refused("opening_file_type_refused");
  String declared=new String(types,StandardCharsets.UTF_8).toLowerCase(Locale.ROOT);
  if(declared.contains("macroenabled")||declared.contains("vbaproject"))throw refused("opening_file_macros_refused");
  if(!declared.contains("spreadsheetml.sheet.main"))throw refused("opening_file_type_refused");
  try{
   // The sheets of the workbook in their order, and where the part of each lies.
   List<String[]> sheets=new ArrayList<>();
   boolean d1904=false;
   XMLStreamReader r=xml().createXMLStreamReader(new ByteArrayInputStream(book));
   while(r.hasNext()){
    if(r.next()!=XMLStreamConstants.START_ELEMENT)continue;
    String el=local(r);
    if(el.equals("workbookPr")){String v=attr(r,"date1904");d1904="1".equals(v)||"true".equalsIgnoreCase(v);}
    else if(el.equals("sheet"))sheets.add(new String[]{attr(r,"name"),attr(r,"r:id")});
   }
   r.close();
   Map<String,String> targets=new HashMap<>();
   byte[] rels=parts.get("xl/_rels/workbook.xml.rels");
   if(rels!=null){
    r=xml().createXMLStreamReader(new ByteArrayInputStream(rels));
    while(r.hasNext()){
     if(r.next()!=XMLStreamConstants.START_ELEMENT||!local(r).equals("Relationship"))continue;
     String id=attr(r,"Id"),target=attr(r,"Target");
     if(id!=null&&target!=null)targets.put(id,target.startsWith("/")?target.substring(1):"xl/"+target);
    }
    r.close();
   }
   // The sheet named as the template names it, else the first sheet of the workbook.
   String part=null;
   for(String[] s:sheets)if(SHEET_NAME.equalsIgnoreCase(s[0])&&parts.containsKey(targets.get(s[1]))){part=targets.get(s[1]);break;}
   if(part==null&&!sheets.isEmpty()&&parts.containsKey(targets.get(sheets.getFirst()[1])))part=targets.get(sheets.getFirst()[1]);
   if(part==null&&parts.containsKey("xl/worksheets/sheet1.xml"))part="xl/worksheets/sheet1.xml";
   if(part==null)throw refused("opening_file_unreadable");
   List<String> shared=parts.containsKey("xl/sharedStrings.xml")?sharedStrings(parts.get("xl/sharedStrings.xml")):List.of();
   return new Workbook(sheet(parts.get(part),shared,maxRows+PART_LIMIT),d1904);
  }catch(XMLStreamException|NumberFormatException|IndexOutOfBoundsException ex){throw refused("opening_file_unreadable");}
 }
 /** The text of one string item: its runs joined, without the phonetic reading some languages add. The reader stands on the opening element. */
 private static String stringItem(XMLStreamReader r,String end)throws XMLStreamException{
  StringBuilder b=new StringBuilder();
  while(r.hasNext()){
   int e=r.next();
   if(e==XMLStreamConstants.START_ELEMENT){
    String el=local(r);
    if(el.equals("rPh")||el.equals("phoneticPr")){skip(r);continue;}
    if(el.equals("t")){if(b.length()<CELL_LIMIT*2)b.append(r.getElementText());else skip(r);}
   }else if(e==XMLStreamConstants.END_ELEMENT&&local(r).equals(end))break;
  }
  return b.toString();
 }
 private static List<String> sharedStrings(byte[] part)throws XMLStreamException{
  List<String> out=new ArrayList<>();
  XMLStreamReader r=xml().createXMLStreamReader(new ByteArrayInputStream(part));
  while(r.hasNext())if(r.next()==XMLStreamConstants.START_ELEMENT&&local(r).equals("si"))out.add(stringItem(r,"si"));
  r.close();
  return out;
 }
 /** The column a cell reference names: A1 is 0, B7 is 1, AA3 is 26. */
 static int columnOf(String ref){
  int n=0,i=0;
  for(;i<ref.length();i++){char ch=ref.charAt(i);if(ch>='A'&&ch<='Z')n=n*26+(ch-'A'+1);else if(ch>='a'&&ch<='z')n=n*26+(ch-'a'+1);else break;}
  if(n<1)throw new NumberFormatException(ref);
  return n-1;
 }
 /** A number as Excel stores it (100, 1.0E3, 12.340000000000001) in plain figures; anything else as it is. */
 static String number(String v){
  try{
   BigDecimal d=new BigDecimal(v.strip()).setScale(6,RoundingMode.HALF_UP).stripTrailingZeros();
   return d.signum()==0?"0":d.toPlainString();
  }catch(NumberFormatException|ArithmeticException e){return v;}
 }
 private static List<String[]> sheet(byte[] part,List<String> shared,int limit)throws XMLStreamException{
  List<String[]> out=new ArrayList<>();
  XMLStreamReader r=xml().createXMLStreamReader(new ByteArrayInputStream(part));
  int rowNo=0;
  while(r.hasNext()){
   if(r.next()!=XMLStreamConstants.START_ELEMENT||!local(r).equals("row"))continue;
   String rAttr=attr(r,"r");
   rowNo=rAttr==null?rowNo+1:Integer.parseInt(rAttr.strip());
   if(rowNo<1||rowNo>1_048_576)throw new NumberFormatException("row");
   String[] cells=new String[COLUMN_LIMIT];
   int col=-1;boolean any=false;
   while(r.hasNext()){
    int e=r.next();
    if(e==XMLStreamConstants.END_ELEMENT&&local(r).equals("row"))break;
    if(e!=XMLStreamConstants.START_ELEMENT)continue;
    if(!local(r).equals("c")){skip(r);continue;}
    String ref=attr(r,"r"),type=attr(r,"t");
    col=ref==null?col+1:columnOf(ref);
    String value=null,inline=null;
    while(r.hasNext()){
     int ce=r.next();
     if(ce==XMLStreamConstants.END_ELEMENT&&local(r).equals("c"))break;
     if(ce!=XMLStreamConstants.START_ELEMENT)continue;
     String el=local(r);
     if(el.equals("v"))value=r.getElementText();
     else if(el.equals("is"))inline=stringItem(r,"is");
     else skip(r);
    }
    if(col>=COLUMN_LIMIT)continue;
    String text;
    if("s".equals(type))text=value==null||value.isBlank()?"":shared.get(Integer.parseInt(value.strip()));
    else if("inlineStr".equals(type))text=inline==null?"":inline;
    else if("b".equals(type))text="1".equals(value)?"yes":"0".equals(value)?"no":value==null?"":value;
    else if("str".equals(type)||"d".equals(type))text=value==null?"":value;
    // A cell that shows an error of a formula (#N/A, #REF!) holds nothing that can be loaded.
    else if("e".equals(type))text=value==null?"":value;
    else text=value==null?"":number(value);
    if(!text.isEmpty()){cells[col]=text;any=true;}
   }
   if(!any)continue;
   // The lines Excel leaves out (empty ones) keep their place, so the number of a row is the number Excel shows.
   while(out.size()<rowNo-1){
    out.add(new String[0]);
    if(out.size()>limit)throw refused("opening_file_too_many_rows");
   }
   if(out.size()==rowNo-1)out.add(cells);else out.set(rowNo-1,cells);
   if(out.size()>limit)throw refused("opening_file_too_many_rows");
  }
  r.close();
  return out;
 }

 // ================================================================ the values of a line
 /** A whole number as a person writes it: 1000, 1 000, 1000.0, 1000,00. Null when the text is not one. */
 public static Long whole(String v){
  BigDecimal d=decimal(v);
  if(d==null)return null;
  try{return d.stripTrailingZeros().scale()>0?null:d.longValueExact();}catch(ArithmeticException e){return null;}
 }
 /**
  * A figure as a person writes it in English or in French: 1250.5, 1 250,5, 1250. A text such as 1,250 or 1.250 may be one thousand two hundred and
  * fifty or one and a quarter: it is not guessed and gives null, as does any text that is not a figure.
  */
 public static BigDecimal decimal(String v){
  if(v==null)return null;
  String t=v.replaceAll("[\\s\\u00a0\\u202f']","");
  if(t.isEmpty()||t.length()>24)return null;
  boolean comma=t.indexOf(',')>=0,dot=t.indexOf('.')>=0;
  if(comma&&dot)return null;
  if(comma){
   if(t.indexOf(',')!=t.lastIndexOf(',')||t.matches(".*,\\d{3}"))return null;
   t=t.replace(',','.');
  }else if(dot&&(t.indexOf('.')!=t.lastIndexOf('.')||t.matches("[1-9]\\d{0,2}\\.\\d{3}")))return null;
  if(!t.matches("-?\\d+(\\.\\d+)?"))return null;
  return new BigDecimal(t);
 }
 /**
  * The expiry date of a line: DD/MM/YYYY as the template asks, also with - or . between the parts, YYYY-MM-DD, or the day number Excel keeps when the
  * cell is a date. Null when the text is not a date.
  */
 public static LocalDate date(String v,boolean date1904){
  if(v==null)return null;
  String t=v.strip();
  try{
   java.util.regex.Matcher m=java.util.regex.Pattern.compile("(\\d{1,2})[/.\\-](\\d{1,2})[/.\\-](\\d{4})").matcher(t);
   if(m.matches())return LocalDate.of(Integer.parseInt(m.group(3)),Integer.parseInt(m.group(2)),Integer.parseInt(m.group(1)));
   m=java.util.regex.Pattern.compile("(\\d{4})-(\\d{2})-(\\d{2})(?:[T ].*)?").matcher(t);
   if(m.matches())return LocalDate.of(Integer.parseInt(m.group(1)),Integer.parseInt(m.group(2)),Integer.parseInt(m.group(3)));
   if(t.matches("\\d{5}(\\.\\d+)?")){
    long days=new BigDecimal(t).longValue();
    // Excel counts from 30 December 1899 (or from 1 January 1904 in a workbook made by old Excel for Mac).
    LocalDate d=(date1904?LocalDate.of(1904,1,1):LocalDate.of(1899,12,30)).plusDays(days);
    return d.getYear()<2000||d.getYear()>2100?null:d;
   }
  }catch(DateTimeException|NumberFormatException e){return null;}
  return null;
 }
 /** Yes or no in either language; an empty cell is no. Null when the text is neither. */
 public static Boolean yesNo(String v){
  String t=plain(v);
  if(t.isEmpty()||t.equals("no")||t.equals("non")||t.equals("n")||t.equals("0")||t.equals("false")||t.equals("faux"))return Boolean.FALSE;
  if(t.equals("yes")||t.equals("oui")||t.equals("y")||t.equals("o")||t.equals("1")||t.equals("true")||t.equals("vrai"))return Boolean.TRUE;
  return null;
 }

 // ================================================================ the template
 /**
  * What the hospital may write in the columns that take a value from a list. categories: code, English, French. units: the units its items already
  * use. locations: the code of each shelf or bin and the store it belongs to (may be empty).
  */
 public record Lists(List<String[]> categories,List<String> units,List<String[]> locations,String currency,int maxRows,boolean expiredAllowed){}

 private static String esc(String v){
  StringBuilder b=new StringBuilder(v.length()+16);
  for(int i=0;i<v.length();i++){
   char ch=v.charAt(i);
   switch(ch){
    case '&' -> b.append("&amp;");
    case '<' -> b.append("&lt;");
    case '>' -> b.append("&gt;");
    case '"' -> b.append("&quot;");
    default -> {if(ch>=32||ch=='\t')b.append(ch);else b.append(' ');}
   }
  }
  return b.toString();
 }
 static String columnName(int index){
  StringBuilder b=new StringBuilder();
  for(int n=index+1;n>0;n=(n-1)/26)b.insert(0,(char)('A'+(n-1)%26));
  return b.toString();
 }
 /** One sheet: the lines with their cells, the lines written in bold, the width of each column, the columns kept as text, the lines frozen on top. */
 private static String sheetXml(List<List<String>> lines,Set<Integer> bold,int[] widths,Set<Integer> textColumns,int frozen,boolean selected){
  StringBuilder b=new StringBuilder(4096);
  b.append("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\">");
  b.append("<sheetViews><sheetView workbookViewId=\"0\"").append(selected?" tabSelected=\"1\"":"").append(">");
  if(frozen>0)b.append("<pane ySplit=\"").append(frozen).append("\" topLeftCell=\"A").append(frozen+1).append("\" activePane=\"bottomLeft\" state=\"frozen\"/>");
  b.append("</sheetView></sheetViews><sheetFormatPr defaultRowHeight=\"15\"/><cols>");
  for(int c=0;c<widths.length;c++)b.append("<col min=\"").append(c+1).append("\" max=\"").append(c+1).append("\" width=\"").append(widths[c])
   .append("\" customWidth=\"1\"").append(textColumns.contains(c)?" style=\"2\"":"").append("/>");
  b.append("</cols><sheetData>");
  for(int r=0;r<lines.size();r++){
   b.append("<row r=\"").append(r+1).append("\">");
   List<String> line=lines.get(r);
   for(int c=0;c<line.size();c++){
    String v=line.get(c);
    if(v==null||v.isEmpty())continue;
    // A figure of the example line is a real number, as Excel keeps what a person types there, not a number stored as text.
    if(frozen==2&&!bold.contains(r)&&!textColumns.contains(c)&&v.matches("[0-9]{1,15}")){
     b.append("<c r=\"").append(columnName(c)).append(r+1).append("\"><v>").append(v).append("</v></c>");continue;}
    int style=bold.contains(r)?1:textColumns.contains(c)?2:0;
    b.append("<c r=\"").append(columnName(c)).append(r+1).append("\" t=\"inlineStr\"").append(style==0?"":" s=\""+style+"\"")
     .append("><is><t xml:space=\"preserve\">").append(esc(v)).append("</t></is></c>");
   }
   b.append("</row>");
  }
  b.append("</sheetData></worksheet>");
  return b.toString();
 }
 private static void part(ZipOutputStream zip,String name,String content)throws IOException{
  ZipEntry e=new ZipEntry(name);
  // A fixed time: the same lists give the same file, byte for byte.
  e.setTime(java.time.LocalDateTime.of(2026,12,28,0,0).atZone(java.time.ZoneOffset.UTC).toInstant().toEpochMilli());
  zip.putNextEntry(e);zip.write(content.getBytes(StandardCharsets.UTF_8));zip.closeEntry();
 }
 /** The headings of the data sheet in one language; a star marks what every line must fill, and the cost names the currency. */
 public static List<String> headings(boolean french,String currency){
  List<String> out=new ArrayList<>();
  for(Column c:COLUMNS){
   String t=french?c.fr():c.en();
   if(c.key().equals("unitCost"))t=t+" ("+currency+")";
   out.add(c.required()?t+"*":t);
  }
  return out;
 }
 /** The example line of the template; reading leaves it out. */
 static List<String> example(Lists l){
  String category=l.categories().isEmpty()?"":l.categories().getFirst()[0];
  String location=l.locations().isEmpty()?"":l.locations().getFirst()[0];
  return List.of(EXAMPLE_CODE,"EXAMPLE, not loaded: examination gloves, medium","EXEMPLE, non charg\u00e9 : gants d\u2019examen, taille M",category,"box","100",
   location,"LOT-2026-01","31/12/2028","40","2500","10","5","80","no","Delete or keep this line: it is ignored / Supprimez ou gardez cette ligne : elle est ignor\u00e9e");
 }
 /** How to fill the file, each sentence in English and in French. */
 static List<String[]> howToFill(Lists l){
  String cur=l.currency();
  return List.of(
   new String[]{"How to fill this file","Comment remplir ce fichier"},
   new String[]{"Write one line for each item, batch and location in the sheet \u201cOpening stock\u201d, under the two lines of headings. Do not change the headings.",
    "\u00c9crivez une ligne par article, lot et emplacement dans la feuille \u00ab Opening stock \u00bb, sous les deux lignes de titres. Ne modifiez pas les titres."},
   new String[]{"The columns with a star (*) must be filled on every line.","Les colonnes marqu\u00e9es d\u2019une \u00e9toile (*) sont obligatoires sur chaque ligne."},
   new String[]{"Item code: the code of the item. A code the stores already know adds stock to that item; a new code creates the item.",
    "Code article : le code de l\u2019article. Un code d\u00e9j\u00e0 connu du magasin ajoute du stock \u00e0 cet article ; un nouveau code cr\u00e9e l\u2019article."},
   new String[]{"Category: one of the codes of the sheet \u201cAllowed values\u201d. Medicines are kept by the pharmacy and are refused here.",
    "Cat\u00e9gorie : un des codes de la feuille \u00ab Allowed values \u00bb. Les m\u00e9dicaments sont tenus par la pharmacie et sont refus\u00e9s ici."},
   new String[]{"Unit: the unit you count and issue in (piece, box, bottle). For an item the stores already know, write its unit as recorded.",
    "Unit\u00e9 : l\u2019unit\u00e9 dans laquelle vous comptez et d\u00e9livrez (pi\u00e8ce, bo\u00eete, flacon). Pour un article d\u00e9j\u00e0 connu, \u00e9crivez son unit\u00e9 telle qu\u2019enregistr\u00e9e."},
   new String[]{"Store / location: the code of a shelf or bin from the sheet \u201cAllowed values\u201d. Add missing ones first in Stores and bins.",
    "Magasin / emplacement : le code d\u2019un rayon ou casier de la feuille \u00ab Allowed values \u00bb. Ajoutez d\u2019abord ceux qui manquent dans Magasins et rayons."},
   new String[]{"Batch / lot number: as printed on the pack. Leave empty for goods without a batch.",
    "Num\u00e9ro de lot : tel qu\u2019imprim\u00e9 sur l\u2019emballage. Laissez vide pour les articles sans lot."},
   new String[]{"Expiry date: day/month/year, for example 31/12/2028. "+(l.expiredAllowed()?"A batch already expired is loaded and shown as expired.":"A batch already expired is refused."),
    "Date de p\u00e9remption : jour/mois/ann\u00e9e, par exemple 31/12/2028. "+(l.expiredAllowed()?"Un lot d\u00e9j\u00e0 p\u00e9rim\u00e9 est charg\u00e9 et affich\u00e9 comme p\u00e9rim\u00e9.":"Un lot d\u00e9j\u00e0 p\u00e9rim\u00e9 est refus\u00e9.")},
   new String[]{"Quantity: a whole number above zero, in the unit of the line.","Quantit\u00e9 : un nombre entier sup\u00e9rieur \u00e0 z\u00e9ro, dans l\u2019unit\u00e9 de la ligne."},
   new String[]{"Unit cost: what one unit cost, in "+cur+", without a currency sign. Leave empty when it is not known: the value of that line is then not counted.",
    "Co\u00fbt unitaire : le co\u00fbt d\u2019une unit\u00e9, en "+cur+", sans symbole mon\u00e9taire. Laissez vide s\u2019il n\u2019est pas connu : la valeur de cette ligne n\u2019est alors pas compt\u00e9e."},
   new String[]{"Minimum, reorder level and maximum: whole numbers, each not below the one before. They are used for a new item only.",
    "Minimum, seuil de commande et maximum : des nombres entiers, chacun au moins \u00e9gal au pr\u00e9c\u00e9dent. Ils ne servent que pour un nouvel article."},
   new String[]{"The same item, batch and location may stand on one line only.","Le m\u00eame article, lot et emplacement ne peut figurer que sur une seule ligne."},
   new String[]{"A file holds at most "+l.maxRows()+" lines. Save it as an Excel workbook (.xlsx) or as CSV, then choose \u201cUpload filled file\u201d.",
    "Un fichier contient au plus "+l.maxRows()+" lignes. Enregistrez-le comme classeur Excel (.xlsx) ou en CSV, puis choisissez \u00ab Envoyer le fichier rempli \u00bb."},
   new String[]{"Nothing is loaded until the check shows no error and the file is applied.","Rien n\u2019est charg\u00e9 tant que la v\u00e9rification signale une erreur et que le fichier n\u2019est pas appliqu\u00e9."});
 }
 /** The template as an Excel workbook: the sheet to fill, the hospital's allowed values, and how to fill it. */
 public static byte[] template(Lists l){
  Objects.requireNonNull(l);
  List<List<String>> data=List.of(headings(false,l.currency()),headings(true,l.currency()),example(l));
  int[] widths=new int[COLUMNS.size()];
  for(int c=0;c<widths.length;c++)widths[c]=switch(COLUMNS.get(c).key()){case "name","nameFr","note" -> 38;case "expiry","controlled","location","packSize" -> 26;default -> 18;};
  Set<Integer> text=new HashSet<>();
  for(int c=0;c<COLUMNS.size();c++)if(Set.of("code","batch","expiry","location","category","unit").contains(COLUMNS.get(c).key()))text.add(c);
  List<List<String>> allowed=new ArrayList<>();
  allowed.add(List.of("Category code / Code de cat\u00e9gorie","Category","Cat\u00e9gorie","","Units in use / Unit\u00e9s utilis\u00e9es","","Location code / Code d\u2019emplacement","Store / Magasin"));
  int n=Math.max(l.categories().size(),Math.max(l.units().size(),l.locations().size()));
  for(int i=0;i<n;i++){
   String[] cat=i<l.categories().size()?l.categories().get(i):null,loc=i<l.locations().size()?l.locations().get(i):null;
   allowed.add(Arrays.asList(cat==null?"":cat[0],cat==null?"":cat[1],cat==null?"":cat[2],"",i<l.units().size()?l.units().get(i):"","",loc==null?"":loc[0],loc==null||loc[1]==null?"":loc[1]));
  }
  List<List<String>> how=new ArrayList<>();
  for(String[] s:howToFill(l)){how.add(List.of(s[0]));how.add(List.of(s[1]));how.add(List.of());}
  String ns="http://schemas.openxmlformats.org/";
  ByteArrayOutputStream out=new ByteArrayOutputStream(16384);
  try(ZipOutputStream zip=new ZipOutputStream(out)){
   part(zip,"[Content_Types].xml","<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<Types xmlns=\""+ns+"package/2006/content-types\">"
    +"<Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/>"
    +"<Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/>"
    +"<Override PartName=\"/xl/worksheets/sheet1.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>"
    +"<Override PartName=\"/xl/worksheets/sheet2.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>"
    +"<Override PartName=\"/xl/worksheets/sheet3.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>"
    +"<Override PartName=\"/xl/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml\"/></Types>");
   part(zip,"_rels/.rels","<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<Relationships xmlns=\""+ns+"package/2006/relationships\">"
    +"<Relationship Id=\"rId1\" Type=\""+ns+"officeDocument/2006/relationships/officeDocument\" Target=\"xl/workbook.xml\"/></Relationships>");
   part(zip,"xl/workbook.xml","<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<workbook xmlns=\""+ns+"spreadsheetml/2006/main\" xmlns:r=\""+ns+"officeDocument/2006/relationships\">"
    +"<bookViews><workbookView activeTab=\"0\"/></bookViews><sheets><sheet name=\""+SHEET_NAME+"\" sheetId=\"1\" r:id=\"rId1\"/><sheet name=\"Allowed values\" sheetId=\"2\" r:id=\"rId2\"/>"
    +"<sheet name=\"How to fill\" sheetId=\"3\" r:id=\"rId3\"/></sheets></workbook>");
   part(zip,"xl/_rels/workbook.xml.rels","<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<Relationships xmlns=\""+ns+"package/2006/relationships\">"
    +"<Relationship Id=\"rId1\" Type=\""+ns+"officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet1.xml\"/>"
    +"<Relationship Id=\"rId2\" Type=\""+ns+"officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet2.xml\"/>"
    +"<Relationship Id=\"rId3\" Type=\""+ns+"officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet3.xml\"/>"
    +"<Relationship Id=\"rId4\" Type=\""+ns+"officeDocument/2006/relationships/styles\" Target=\"styles.xml\"/></Relationships>");
   // Style 0: as Excel shows a cell. Style 1: bold (headings). Style 2: text, so a code keeps its leading zero and a date stays as typed.
   part(zip,"xl/styles.xml","<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<styleSheet xmlns=\""+ns+"spreadsheetml/2006/main\">"
    +"<fonts count=\"2\"><font><sz val=\"11\"/><name val=\"Calibri\"/></font><font><b/><sz val=\"11\"/><name val=\"Calibri\"/></font></fonts>"
    +"<fills count=\"2\"><fill><patternFill patternType=\"none\"/></fill><fill><patternFill patternType=\"gray125\"/></fill></fills>"
    +"<borders count=\"1\"><border><left/><right/><top/><bottom/><diagonal/></border></borders>"
    +"<cellStyleXfs count=\"1\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\"/></cellStyleXfs>"
    +"<cellXfs count=\"3\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\"/>"
    +"<xf numFmtId=\"0\" fontId=\"1\" fillId=\"0\" borderId=\"0\" xfId=\"0\" applyFont=\"1\"/>"
    +"<xf numFmtId=\"49\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\" applyNumberFormat=\"1\"/></cellXfs>"
    +"<cellStyles count=\"1\"><cellStyle name=\"Normal\" xfId=\"0\" builtinId=\"0\"/></cellStyles></styleSheet>");
   part(zip,"xl/worksheets/sheet1.xml",sheetXml(data,Set.of(0,1),widths,text,2,true));
   part(zip,"xl/worksheets/sheet2.xml",sheetXml(allowed,Set.of(0),new int[]{30,34,38,4,30,4,34,34},Set.of(0,4,6),1,false));
   part(zip,"xl/worksheets/sheet3.xml",sheetXml(how,Set.of(0,1),new int[]{150},Set.of(),0,false));
  }catch(IOException e){throw new IllegalStateException("template_not_written",e);}
  return out.toByteArray();
 }
 /** For reading a file given as a stream by a test. */
 static byte[] bytes(InputStream in)throws IOException{return in.readAllBytes();}
}
