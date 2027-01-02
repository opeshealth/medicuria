package org.medicuria.reliability;

import static org.medicuria.reliability.Db.m;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.*;
import java.time.format.DateTimeParseException;
import java.util.*;

/**
 * The failures of every service in the last 24 hours, as deploy/synthetic/error-watch.sh wrote them down on the server: kind, place in the program,
 * version, count and time. Never a message or anything about a patient; a line that is not built like that is passed over.
 */
final class ServerErrors {
 static final String FILE="medicuria-errors.status";
 /** The watch looks every 5 minutes; after this long without a look it has stopped. */
 static final Duration STOPPED=Duration.ofHours(1);
 static final int SHOWN=50;
 record Line(String service,String version,String type,String place,long count,Instant first,Instant last){}
 /** checkedAt is null when the file does not say it. */
 record Seen(Instant checkedAt,List<Line> lines){
  /** Failures whose last time is not older than the given one. */
  long since(Instant from){return lines.stream().filter(l->!l.last().isBefore(from)).mapToLong(Line::count).sum();}
 }
 private ServerErrors(){}

 /** Null when nothing watches the failures of this installation, or the file cannot be read. */
 static Seen read(List<Path> places){
  for(Path place:places){
   Path file=place.resolve(FILE);
   if(!Files.isReadable(file))continue;
   try{return parse(Files.readAllLines(file,StandardCharsets.UTF_8));}catch(IOException e){return null;}
  }
  return null;
 }
 static Seen parse(List<String> text){
  Instant checked=null;List<Line> out=new ArrayList<>();
  for(String s:text){
   if(s.startsWith("checked=")){checked=BackupDestinations.time(s.substring(8).strip());continue;}
   String[] p=s.split("\t",-1);
   if(p.length!=8||!p[1].matches("[a-z0-9-]{1,60}")||!p[2].matches("[A-Za-z0-9._-]{1,40}")||!p[3].matches("[A-Za-z0-9_.$ <-]{1,200}")||!p[4].matches("[A-Za-z0-9_.$<>()\\[\\]:/~ -]{1,300}"))continue;
   try{out.add(new Line(p[1],p[2],p[3],p[4],Long.parseLong(p[5]),Instant.parse(p[6]),Instant.parse(p[7])));}
   catch(NumberFormatException|DateTimeParseException e){/* not one of ours */}
  }
  return new Seen(checked,List.copyOf(out));
 }
 /** For the Server page: one row for each kind of failure, the newest first. */
 static Map<String,Object> view(Seen seen,Instant now){
  Instant from=now.minus(Duration.ofHours(24));
  Map<String,Line> sum=new LinkedHashMap<>();
  for(Line l:seen.lines())if(!l.last().isBefore(from))sum.merge(l.service()+"\t"+l.version()+"\t"+l.type()+"\t"+l.place(),l,(a,b)->
   new Line(a.service(),a.version(),a.type(),a.place(),a.count()+b.count(),a.first().isBefore(b.first())?a.first():b.first(),a.last().isAfter(b.last())?a.last():b.last()));
  List<Map<String,Object>> rows=sum.values().stream().sorted(Comparator.comparing(Line::last).reversed()).limit(SHOWN).map(l->
   m("service",l.service(),"version",l.version(),"type",l.type(),"place",l.place(),"count",l.count(),"firstAt",l.first().toString(),"lastAt",l.last().toString())).toList();
  return m("checkedAt",seen.checkedAt()==null?null:seen.checkedAt().toString(),"running",running(seen,now),"count",seen.since(from),"kinds",rows);
 }
 static boolean running(Seen seen,Instant now){return seen.checkedAt()!=null&&seen.checkedAt().isAfter(now.minus(STOPPED));}
}
