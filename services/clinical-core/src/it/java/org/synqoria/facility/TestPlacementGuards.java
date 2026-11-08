package org.synqoria.facility;

/** TEST-ONLY. Production code has no permissive placement guard; tests that exercise bed exclusivity alone state that choice explicitly. */
final class TestPlacementGuards {
 private TestPlacementGuards(){}
 static final BedOccupancyJdbc.PlacementGuard EXCLUSIVITY_ONLY=(c,a,k,w,b,e,p)->{};
}
