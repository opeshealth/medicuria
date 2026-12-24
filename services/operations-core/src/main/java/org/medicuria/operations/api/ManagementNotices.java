package org.medicuria.operations.api;

import java.util.UUID;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * M37's api for a fault that a person must repair: the message goes to the jobs of the setting m37.urgentAlertJobs (the hospital director and the
 * administrator unless the hospital chose others). The calling module speaks for itself, so no user permission is involved.
 */
@FunctionalInterface public interface ManagementNotices {
 /** The same command id is the same message: a repeat adds nothing. Title at most 200 and body at most 2000 characters, English and French in one text. */
 void tellManagement(OperationWorkflow.Actor onBehalfOf,String fromModule,UUID commandId,String title,String body);
 /** A task for whoever gives people their jobs (the IT administrators), with the staff page where it is done. Same rules as above. */
 default void tellAccountAdministrators(OperationWorkflow.Actor onBehalfOf,UUID commandId,String title,String body,String page){}
}
