package org.medicuria.operations.api;

import java.util.Collection;
import java.util.Map;
import java.util.UUID;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * M37's api for one internal message to many members of staff: everybody, or a group of jobs. It never leaves the hospital (no SMS, no e-mail).
 * The calling module checks its own permission first. Calls inside a transaction join it.
 */
public interface StaffAnnouncements {
 /** The audience that means everybody who works here. */
 String ALL_STAFF="ALL_STAFF";
 /** What went out: the M37 message, and how many people have it in their inbox. */
 record Sent(UUID messageId,int recipients){}
 /** How many people an announcement to this audience reaches now, without the asking person. */
 int reach(OperationWorkflow.Actor viewer,String audience);
 /**
  * Puts the announcement in the inbox of every person of the audience except the sender. The caller sends one command id once: it looks for its own
  * earlier result first. Refuses with audience_has_nobody when no person can be reached.
  */
 Sent announce(OperationWorkflow.Actor sender,String fromModule,UUID commandId,String audience,String title,String body);
 /** The same announcement marked CRITICAL: only for an emergency of the whole hospital. */
 Sent announceUrgently(OperationWorkflow.Actor sender,String fromModule,UUID commandId,String audience,String title,String body);
 /** How many of its recipients opened each message. A message nobody opened is left out. */
 Map<UUID,Integer> readBy(OperationWorkflow.Actor viewer,Collection<UUID> messageIds);
}
