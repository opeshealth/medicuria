-- The facility settings tables of V008 were created after the M39 cell write fence was attached; attach it to them too.
SELECT medicuria_integration_fence.m39_attach_cell_write_fence();
