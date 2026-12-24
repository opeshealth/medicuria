package org.medicuria.operations.api;

import java.util.Optional;
import java.util.UUID;

/**
 * Whose record a stored file belongs to, for the line that says who opened it. The document store knows only the owning module and its reference;
 * billing (M19) keeps which patient a stay and an imaging request are for, and answers. Empty when nobody here knows. Call inside the scoped transaction.
 */
@FunctionalInterface
public interface PatientOfFile {
 Optional<UUID> find(UUID cell,UUID facility,String owner,String subject);
 /** Billing is not part of this process: the line is written without a patient. */
 PatientOfFile UNKNOWN=(cell,facility,owner,subject)->Optional.empty();
}
