package org.medicuria.fleet.edge;

import java.sql.Timestamp;
import java.util.UUID;
import java.util.concurrent.Callable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * PostgreSQL 18.6 cell-side transactional fence and replay store.
 *
 * Deployment MUST use this exact DataSource/TransactionManager for both the
 * clinical state mutation and local fence row. The row remains FOR SHARE locked
 * for the full command. A migration/fence-update process must obtain a
 * conflicting UPDATE lock and wait for in-flight transactions to commit.
 *
 * This does not create or approve routing epoch updates. Only independently
 * authenticated M39 migration workers may update local fence rows.
 */
public final class PgCellFenceLease
    implements CellEpochProof.FencedTransaction,CellEpochProof.DistributedReplayStore {
 private final JdbcTemplate jdbc;
 private final TransactionTemplate tx;
 public PgCellFenceLease(JdbcTemplate jdbc,TransactionTemplate tx){
  this.jdbc=java.util.Objects.requireNonNull(jdbc);
  this.tx=java.util.Objects.requireNonNull(tx);
  if(tx.isReadOnly())throw new IllegalArgumentException("fence_transaction_must_be_write_capable");
 }

 /**
  * Runs a change only while this installation is the active one for the route. The fence row stays locked until the change is saved, so a move cannot
  * switch in between.
  */
 @Override public <T> T withinFence(CellEpochProof.Binding binding,Callable<T> command) {
  try{
   return tx.execute(status->{
    if(status.isRollbackOnly())throw new CellEpochProof.Denied("cell_fence_unavailable");
    var actual=jdbc.query(
     "SELECT cell_id,facility_id,placement_epoch,directory_version,state "+
     "FROM m39_cell_route_fence WHERE route_key=? FOR SHARE",
     (rs,i)->new Row(rs.getObject(1,UUID.class),rs.getObject(2,UUID.class),
      rs.getLong(3),rs.getLong(4),rs.getString(5)),binding.routeKey());
    if(actual.size()!=1)throw new CellEpochProof.Denied("cell_fence_unknown");
    Row row=actual.getFirst();
    if(!binding.cellId().equals(row.cell()) ||
       !binding.facilityId().equals(row.facility()) ||
       binding.placementEpoch()!=row.epoch() ||
       binding.directoryVersion()!=row.version() ||
       !"ACTIVE".equals(row.state()))
     throw new CellEpochProof.Denied("cell_fence_stale");
    try{return command.call();}
    catch(CellEpochProof.Denied d){throw d;}
    catch(Exception e){throw new CellEpochProof.Denied("cell_fenced_command_failed");}
   });
  }catch(CellEpochProof.Denied e){throw e;}
  catch(Exception e){throw new CellEpochProof.Denied("cell_fence_unavailable");}
 }
 private record Row(UUID cell,UUID facility,long epoch,long version,String state){}

 /** Records that a proof was used, in the same transaction as the change. False when it was used before. */
 @Override public boolean markFirst(UUID cellId,String nonce,java.time.Instant expiresAt) {
  if(!TransactionSynchronizationManager.isActualTransactionActive())
   throw new CellEpochProof.Denied("cell_fence_unavailable");
  if(cellId==null||nonce==null||!nonce.matches("[A-Za-z0-9_-]{22}")||
     expiresAt==null)
   throw new CellEpochProof.Denied("invalid_cell_proof");
  return jdbc.update(
   "INSERT INTO m39_cell_proof_replay(cell_id,nonce,expires_at) "+
   "VALUES(?,?,?) ON CONFLICT (cell_id,nonce) DO NOTHING",
   cellId,nonce,Timestamp.from(expiresAt))==1;
 }
}
