package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.medicuria.operations.api.SystemMessages;
import org.medicuria.operations.domain.OperationWorkflow.Actor;

/** The message that tells somebody their request was approved or refused, in English and French, in the transaction of the decision. */
final class DecisionNotices {
 private DecisionNotices(){}
 private static final int TITLE=200,BODY=2000;

 /**
  * cmd is the command of the decision: a caller that replays a decision must not call this again. what names the request in the hospital's own words;
  * note is the reason, or null. Nobody is told about their own decision.
  */
 static void tell(SystemMessages messages,Actor by,String module,UUID cmd,UUID asker,boolean approved,String what,String note){
  String title=approved?"Your request was approved / Votre demande a été approuvée":"Your request was refused / Votre demande a été refusée";
  send(messages,by,module,cmd,asker,title,(what==null||what.isBlank()?title:what)+(note==null||note.isBlank()?"":" · Reason / Motif : "+note));
 }
 /** One internal message to one person. messages is null only where M37 is not wired (tests). */
 static void send(SystemMessages messages,Actor by,String module,UUID cmd,UUID to,String title,String body){
  if(messages==null||to==null||to.equals(by.actor()))return;
  messages.sendToStaff(by,module,UUID.nameUUIDFromBytes((cmd+"|"+to+"|notice").getBytes(StandardCharsets.UTF_8)),to,cut(title,TITLE),cut(body,BODY),"en");
 }
 /** The same message, opening the page where the person acts on it. */
 static void send(SystemMessages messages,Actor by,String module,UUID cmd,UUID to,String title,String body,String page){
  if(messages==null||to==null||to.equals(by.actor()))return;
  messages.sendToStaff(by,module,UUID.nameUUIDFromBytes((cmd+"|"+to+"|notice").getBytes(StandardCharsets.UTF_8)),to,cut(title,TITLE),cut(body,BODY),"en",page);
 }
 static String cut(String s,int max){return s.length()<=max?s:s.substring(0,max-1)+"…";}
}
