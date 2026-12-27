package org.medicuria.operations.api;

import java.util.UUID;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * M37's api for module-to-module system messages: another operations module tells a staff member something as part of its own
 * transaction (for example governance asking a requester for information on the director's behalf). The calling module checks its own
 * permission first; M37 adds no user permission. The message is recorded as created by the person the module acts for and as sent by
 * the module (routingRef module:&lt;code&gt;), and joins the caller's transaction.
 */
public interface SystemMessages {
 /** An internal message to one staff member; commandId makes a retry replay. Returns the M37 message id. */
 UUID sendToStaff(OperationWorkflow.Actor onBehalfOf,String fromModule,UUID commandId,UUID recipientStaff,String title,String body,String locale);
 /** The same message, opening a page of the staff workspace (/workforce/...). A sender that cannot carry a page still delivers the words. */
 default UUID sendToStaff(OperationWorkflow.Actor onBehalfOf,String fromModule,UUID commandId,UUID recipientStaff,String title,String body,String locale,String page){
  return sendToStaff(onBehalfOf,fromModule,commandId,recipientStaff,title,body,locale);
 }
 /**
  * An urgent (critical) alert to the holders of the jobs the hospital chose for {@code role}, opening a staff page; hospital management is told too
  * while nobody holds one of these jobs. Written in the caller's transaction, once per commandId. Title and text name no patient.
  */
 default void alertRole(OperationWorkflow.Actor onBehalfOf,UUID commandId,String role,String title,String body,String page){
  throw new UnsupportedOperationException("alerts to a role are not connected");
 }
}
