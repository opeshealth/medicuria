package org.medicuria.operations.billing;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Tells the person who asked for money what was decided: an internal message in their own inbox, English and French in one text because the reader's
 * language is not known here. It names what was asked, the amount and the note, never the patient.
 */
final class AskerNotice {
 private AskerNotice(){}
 private static final System.Logger LOG=System.getLogger(AskerNotice.class.getName());

 /** What was asked, in the words the asker knows. */
 enum Subject {
  DISCOUNT("Discount","Remise"),PAYMENT_REFUND("Refund of a payment","Remboursement d'un paiement"),DEPOSIT_REFUND("Refund of a deposit","Remboursement d'une avance"),
  EXPENSE("Supplier bill","Facture fournisseur"),CREDIT("Credit for a patient","Crédit pour un patient"),EXEMPTION("Fee exemption","Exonération"),
  INVOICE_CANCELLATION("Cancelling an invoice","Annulation d'une facture"),PRICE_CHANGE("Price change","Changement de prix"),
  CREDIT_NOTE("Credit note","Avoir"),CHARGE_REVERSAL("Reversal of a charge","Annulation d'un acte facturé"),
  TREASURY_TRANSFER("Money moved between accounts","Transfert entre comptes"),PAYER_SHARE("Insurer's share","Part de l'assureur");
  final String en,fr;
  Subject(String en,String fr){this.en=en;this.fr=fr;}
 }

 /**
  * Call inside the command that decides, so a repeated command sends nothing again. {@code what} is a short name (the supplier, the service) or null.
  * The message is part of the same transaction, but one that fails is logged and undone alone: the decision itself is always kept, as is its audit.
  */
 static void tell(BillingCore core,Cmd c,Object asker,Subject s,boolean approved,String what,Object amountMinor,Object currency,String note){
  OperationWorkflow.Actor a=c.actor();
  // Nobody is told their own decision, and the service that books on its own reads no messages.
  if(!(asker instanceof UUID who)||who.equals(a.actor())||who.equals(ChargeCaptureService.CAPTURE_PRINCIPAL))return;
  core.messages().ifPresent(m->{
   try{
    core.nested(()->{
     String title=s.en+(approved?": approved":": refused")+" / "+s.fr+(approved?" : demande acceptée":" : demande refusée");
     m.sendToStaff(a,"M19",UUID.nameUUIDFromBytes((c.id()+"|"+who+"|decision").getBytes(StandardCharsets.UTF_8)),who,title,
      text("en",s.en,approved?"approved":"refused",what,amount(core,a,amountMinor,currency,"en"),note)+" / "+
      text("fr",s.fr,approved?"acceptée":"refusée",what,amount(core,a,amountMinor,currency,"fr"),note),"en");
    });
   }catch(RuntimeException e){LOG.log(System.Logger.Level.ERROR,"decision_notice_not_delivered command="+c.id()+" "+e.getClass().getSimpleName());}
  });
 }
 private static String text(String loc,String subject,String decision,String what,String amount,String note){
  boolean fr="fr".equals(loc);
  StringBuilder t=new StringBuilder(fr?"Votre demande a été "+decision+" : "+subject:"Your request was "+decision+": "+subject);
  if(what!=null)t.append(", ").append(what);
  if(amount!=null)t.append(", ").append(amount);
  t.append('.');
  if(note!=null&&!note.isBlank())t.append(fr?" Note : ":" Note: ").append(note);
  return t.toString();
 }
 /** The amount as the hospital writes it: the currency's own decimals and the hospital's name for the currency. Null when nothing was counted. */
 private static String amount(BillingCore core,OperationWorkflow.Actor a,Object minor,Object currency,String loc){
  if(!(minor instanceof Number n)||currency==null)return null;
  String code=currency.toString().trim();
  List<Integer> digits=core.jdbc.queryForList("SELECT minor_digits FROM medicuria_operations.m19_currencies WHERE cell_id=? AND facility_id=? AND code=?",Integer.class,a.cell(),a.facility(),code);
  if(digits.isEmpty())return null;
  return String.format("fr".equals(loc)?Locale.FRENCH:Locale.ENGLISH,"%,."+digits.getFirst()+"f",BigDecimal.valueOf(n.longValue(),digits.getFirst())).replace("fr".equals(loc)?'\u00a0':',','\u202f')
   +" "+BillingConfigService.currencyNames(core,a,loc).getOrDefault(code,code);
 }
}
