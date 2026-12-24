package org.medicuria.http;
import org.medicuria.facility.*;
import org.medicuria.security.TrustedAccessContext;
import java.util.*;
/**
 * Does this hospital belong to the cell this process serves? The cell is set up on the server; a tenant named in a request header is never read. Used by
 * {@link ClinicalHttpGateway}.
 */
public final class CellFacilityGate {
 private final FacilityDirectory facilities;private final UUID cell;
 public CellFacilityGate(FacilityDirectory facilities,UUID cell){this.facilities=Objects.requireNonNull(facilities);this.cell=Objects.requireNonNull(cell);}
 public Optional<FacilityBinding> resolve(TrustedAccessContext trusted){return facilities.findForTrustedContext(trusted,cell);}
}
