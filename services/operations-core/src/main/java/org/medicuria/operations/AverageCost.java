package org.medicuria.operations;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * The weighted average cost of a stock item (stock_item_costs), from accepted goods only (V1954). Goods that wait for the inspection of their delivery are on
 * the shelf and held; they enter the average when they are released, and refused goods never do. Called inside the transaction of the delivery or decision.
 */
final class AverageCost {
 private AverageCost(){}
 /** The quantity of the item (alias b: a row of stock_balances or any row with cell_id, facility_id, item_id) the average stands for. */
 static final String COUNTED="(COALESCE((SELECT sum(x.on_hand) FROM medicuria_operations.stock_balances x WHERE x.cell_id=%1$s.cell_id AND x.facility_id=%1$s.facility_id AND x.item_id=%1$s.item_id),0)"
  +"-COALESCE((SELECT sum(h.quantity) FROM medicuria_operations.stock_intake_holds h WHERE h.cell_id=%1$s.cell_id AND h.facility_id=%1$s.facility_id AND h.stock_item_id=%1$s.item_id AND h.state='HELD' AND NOT h.cost_counted),0))";
 /** One change of an item's average at a time, until the transaction ends: two deliveries of the same item otherwise both start from the old figures. Taken before the balance. */
 static void lock(JdbcTemplate jdbc,UUID cell,UUID facility,UUID item){
  jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,22))::text","m22|average-cost|"+cell+"|"+facility+"|"+item);
 }
 private static BigDecimal counted(JdbcTemplate jdbc,UUID cell,UUID facility,UUID item){
  return jdbc.queryForObject("SELECT "+COUNTED.formatted("b")+"::numeric FROM (SELECT ?::uuid AS cell_id,?::uuid AS facility_id,?::uuid AS item_id) b",BigDecimal.class,cell,facility,item);
 }
 private static BigDecimal average(JdbcTemplate jdbc,UUID cell,UUID facility,UUID item){
  var rows=jdbc.queryForList("SELECT weighted_avg_minor FROM medicuria_operations.stock_item_costs WHERE cell_id=? AND facility_id=? AND item_id=? FOR UPDATE",BigDecimal.class,cell,facility,item);
  return rows.isEmpty()?null:rows.getFirst();
 }
 /** Accepted goods worth {@code worth} in all enter the average. Before the quantity is added to the balance, or while its hold is still not counted. */
 static void add(JdbcTemplate jdbc,UUID cell,UUID facility,UUID item,long quantity,BigDecimal worth,String currency){
  if(quantity<=0)return;
  lock(jdbc,cell,facility,item);
  BigDecimal before=counted(jdbc,cell,facility,item),old=average(jdbc,cell,facility,item),q=BigDecimal.valueOf(quantity);
  BigDecimal now=old==null||before.signum()<=0?worth.divide(q,4,RoundingMode.HALF_UP):old.multiply(before).add(worth).divide(before.add(q),4,RoundingMode.HALF_UP);
  jdbc.update("INSERT INTO medicuria_operations.stock_item_costs (cell_id,facility_id,item_id,weighted_avg_minor,currency,updated_at) "
   +"VALUES (?,?,?,?,?,clock_timestamp()) ON CONFLICT (cell_id,facility_id,item_id) DO UPDATE SET "
   +"weighted_avg_minor=EXCLUDED.weighted_avg_minor,currency=EXCLUDED.currency,updated_at=clock_timestamp()",cell,facility,item,now,currency);
 }
 /** Goods that wait for the inspection: an item with no cost yet shows theirs, so its value is not empty; an average that exists does not move. */
 static void firstSeen(JdbcTemplate jdbc,UUID cell,UUID facility,UUID item,BigDecimal unitCost,String currency){
  jdbc.update("INSERT INTO medicuria_operations.stock_item_costs (cell_id,facility_id,item_id,weighted_avg_minor,currency,updated_at) "
   +"VALUES (?,?,?,?,?,clock_timestamp()) ON CONFLICT (cell_id,facility_id,item_id) DO NOTHING",cell,facility,item,unitCost,currency);
 }
 /** Refused goods that a delivery before V1954 had put in the average leave it again. Before the quantity leaves the balance; the last goods leave the figure as it is. */
 static void takeOut(JdbcTemplate jdbc,UUID cell,UUID facility,UUID item,long quantity,BigDecimal worth){
  lock(jdbc,cell,facility,item);
  BigDecimal before=counted(jdbc,cell,facility,item),old=average(jdbc,cell,facility,item),left=before.subtract(BigDecimal.valueOf(quantity));
  if(old==null||left.signum()<=0)return;
  BigDecimal rest=old.multiply(before).subtract(worth);
  if(rest.signum()<0)return;
  jdbc.update("UPDATE medicuria_operations.stock_item_costs SET weighted_avg_minor=?,updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND item_id=?",
   rest.divide(left,4,RoundingMode.HALF_UP),cell,facility,item);
 }
}
